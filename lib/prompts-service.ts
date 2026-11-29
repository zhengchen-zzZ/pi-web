import {
  CONFIG_DIR_NAME,
  DefaultResourceLoader,
  getAgentDir,
  parseFrontmatter,
} from "@earendil-works/pi-coding-agent";
import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import path from "node:path";
import type { PromptTemplateInfo, PromptsResponse } from "@/lib/api-types";
import { getProjectTrustStatus, projectTrustReloadOptions } from "@/lib/project-trust";

/** `readRegularFileText`'s limit, as `/api/skills/content` uses it. */
export const PROMPT_CONTENT_MAX_BYTES = 1024 * 1024;

/**
 * The two folders the Prompts panel owns: pi loads their direct `.md` children
 * as `/name` commands. Everything else a resource loader finds (package
 * templates, paths named in settings.json) stays out of this panel, since it
 * could be named anywhere and is not this app's file to write.
 */
export interface PromptFolders {
  user: string;
  /** Undefined without a project; the panel then shows the user group alone. */
  project?: string;
}

export function promptFolders(cwd: string | null | undefined): PromptFolders {
  const folders: PromptFolders = { user: path.join(getAgentDir(), "prompts") };
  if (cwd) folders.project = path.resolve(cwd, CONFIG_DIR_NAME, "prompts");
  return folders;
}

function realPathOr(target: string): string {
  try {
    return realpathSync(target);
  } catch {
    return path.resolve(target);
  }
}

function isWithin(target: string, root: string): boolean {
  const relative = path.relative(root, target);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

/**
 * Which of the two folders a path belongs to, after resolving links. A file
 * outside both is one the panel may list but never writes or deletes: the
 * comparison runs on real paths, so a link into `~/.pi/agent/prompts` still
 * counts as that folder's own file, and a link out of it does not.
 */
export function promptScopeOf(filePath: string, folders: PromptFolders): "user" | "project" | null {
  const real = realPathOr(filePath);
  if (isWithin(real, realPathOr(folders.user))) return "user";
  if (folders.project && isWithin(real, realPathOr(folders.project))) return "project";
  return null;
}

/** The command name a file name gives: pi's `basename(filePath).replace(/\.md$/, "")`. */
export function commandNameOf(fileName: string): string {
  return fileName.replace(/\.md$/, "");
}

/**
 * A new template's file name, or the reason it cannot be one. pi reads the file
 * name as the command, so every character a file name can carry is allowed —
 * the Chinese names already in `~/.pi/agent/prompts` included. Only what the
 * filesystem or the `/` syntax cannot hold is refused.
 */
export function promptFileNameError(name: string): string | null {
  if (!name) return "Name required";
  if (name === "." || name === "..") return "Name cannot be . or ..";
  if (/[/\\:\0]/.test(name)) return "Name cannot contain a path separator";
  if (/\s/.test(name)) return "Name cannot contain spaces";
  if (name.startsWith(".")) return "Name cannot start with .";
  if (name.length > 120) return "Name is too long";
  return null;
}

/** The frontmatter a new template opens with, so the two keys need no looking up. */
export const NEW_PROMPT_SKELETON = "---\ndescription: \nargument-hint: \n---\n\n";

/**
 * Every `.md` directly in the two folders — including the ones pi refuses to
 * load, since a broken template is exactly what one opens this panel to fix.
 * `loadPromptTemplates` reports only what it parsed, so the listing reads the
 * folders itself and parses each file for what its row shows.
 */function listPromptFiles(folders: PromptFolders): { fileName: string; filePath: string; scope: "user" | "project" }[] {
  const files: { fileName: string; filePath: string; scope: "user" | "project" }[] = [];
  const dirs: { dir: string; scope: "user" | "project" }[] = [{ dir: folders.user, scope: "user" }];
  if (folders.project) dirs.push({ dir: folders.project, scope: "project" });
  for (const { dir, scope } of dirs) {
    let entries: string[];
    try {
      entries = readdirSync(dir);
    } catch {
      continue;
    }
    for (const fileName of entries.sort()) {
      if (!fileName.endsWith(".md")) continue;
      const filePath = path.join(dir, fileName);
      try {
        // A link counts when it reaches a file, as pi's own loader treats it.
        if (!statSync(filePath).isFile()) continue;
      } catch {
        continue;
      }
      files.push({ fileName, filePath, scope });
    }
  }
  return files;
}

/**
 * Reads one template's frontmatter the way pi does, so a row shows the same
 * description and `argument-hint` the `/` completion does. A file whose
 * frontmatter does not parse is `broken`: pi would drop it silently, which on
 * this panel would read as a deleted file.
 */
export function describePromptFile(content: string): Pick<PromptTemplateInfo, "description" | "argumentHint" | "broken"> {
  let frontmatter: Record<string, unknown>;
  let body: string;
  try {
    ({ frontmatter, body } = parseFrontmatter(content));
  } catch (error) {
    return { description: "", broken: error instanceof Error ? error.message : "Could not parse frontmatter" };
  }
  let description = typeof frontmatter.description === "string" ? frontmatter.description : "";
  if (!description) {
    const firstLine = body.split("\n").find((line) => line.trim());
    if (firstLine) description = firstLine.slice(0, 60) + (firstLine.length > 60 ? "..." : "");
  }
  const hint = frontmatter["argument-hint"];
  return { description, argumentHint: typeof hint === "string" ? hint : undefined };
}

export type PromptTarget = { filePath: string; scope: "user" | "project" };

/**
 * The file a request names, once it is known to live in one of the two folders.
 * A body path arrives verbatim, so links are resolved before the check: a link
 * out of the folders is refused as pointing elsewhere, and a link between them
 * counts as the folder it lands in. Both routes that touch a single template go
 * through here, so neither can be the one that forgot the check.
 */
export function resolvePromptTarget(
  cwd: string | null | undefined,
  filePath: unknown,
): { target: PromptTarget } | { status: number; error: string } {
  if (typeof filePath !== "string" || !filePath) return { status: 400, error: "filePath required" };
  if (path.extname(filePath).toLowerCase() !== ".md") return { status: 400, error: "Not a template file" };
  if (!existsSync(filePath)) return { status: 404, error: "Template not found" };
  const scope = promptScopeOf(filePath, promptFolders(cwd));
  if (!scope) return { status: 403, error: "Access denied" };
  // A directory or a FIFO would hang the read; only a regular file is a template.
  let stats;
  try {
    stats = statSync(filePath);
  } catch {
    return { status: 404, error: "Template not found" };
  }
  if (!stats.isFile()) return { status: 400, error: "Not a template file" };
  return { target: { filePath, scope } };
}

/**
 * The templates pi itself would load, through the same loader a session uses, so
 * "which file wins" is pi's own answer rather than a re-implementation of it.
 * Extensions stay unloaded: they add prompts only at `session_start`, which a
 * listing never runs (the reason `lib/skills-service.ts` sets `noExtensions`).
 */
async function loadLoadedTemplates(cwd: string | null | undefined, agentDir: string) {
  const workdir = cwd ?? process.cwd();
  const loader = new DefaultResourceLoader({ cwd: workdir, agentDir, noExtensions: true });
  await loader.reload(projectTrustReloadOptions(workdir, agentDir));
  return loader.getPrompts().prompts;
}

/**
 * The panel's list. Names are unique per folder, and a project file shadows the
 * user file of the same name — `dedupePrompts()` settles that in favour of
 * whichever the loader kept, which is the project's. The shadowed file is still
 * listed and still editable: its row says which file a `/name` actually reaches.
 */
export async function loadPrompts(cwd: string | null | undefined): Promise<PromptsResponse> {
  const folders = promptFolders(cwd);
  const agentDir = getAgentDir();
  const projectResourcesLoaded = cwd ? getProjectTrustStatus(cwd, agentDir).trusted : false;
  // Which file wins is only pi's answer for the folders it actually loaded. An
  // untrusted project's `.pi/prompts` is not among them: its files sit on disk
  // unloaded, and a user file of the same name is the one in force — calling
  // that project file "shadowed" would name the wrong file as the winner.
  const winners = projectResourcesLoaded
    ? new Map((await loadLoadedTemplates(cwd, agentDir)).map((template) => [template.name, template.filePath]))
    : new Map<string, string>();
  const prompts: PromptTemplateInfo[] = listPromptFiles(folders).map((file) => {
    const name = commandNameOf(file.fileName);
    let content: string;
    try {
      content = readFileSync(file.filePath, "utf8");
    } catch (error) {
      return {
        name,
        description: "",
        filePath: file.filePath,
        scope: file.scope,
        broken: error instanceof Error ? error.message : "Could not read the file",
      };
    }
    const winner = winners.get(name);
    const shadowedBy = winner && realPathOr(winner) !== realPathOr(file.filePath) ? winner : undefined;
    return {
      name,
      ...describePromptFile(content),
      filePath: file.filePath,
      scope: file.scope,
      ...(shadowedBy ? { shadowedBy } : {}),
    };
  });
  return { prompts, projectResourcesLoaded };
}
