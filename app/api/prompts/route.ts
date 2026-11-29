import { NextResponse } from "next/server";
import { existsSync, mkdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { cwdAccessRefusal } from "@/lib/file-access";
import {
  NEW_PROMPT_SKELETON,
  PROMPT_CONTENT_MAX_BYTES,
  loadPrompts,
  promptFileNameError,
  promptFolders,
  resolvePromptTarget,
} from "@/lib/prompts-service";
import { errorMessage } from "@/lib/errors";

export const dynamic = "force-dynamic";

/**
 * The Prompts panel: pi's `/name` templates in `~/.pi/agent/prompts` and the
 * project's `.pi/prompts`. A route of its own rather than `/api/files`: the
 * agent directory is not in the general allow-list, and adding it there would
 * hand the file API `auth.json` and the rest of `~/.pi/agent` with it. These two
 * folders are the only ones this route reads or writes.
 */

function refusal(status: number, error: string) {
  return NextResponse.json({ error }, { status });
}

/** GET /api/prompts?cwd=<path> — the panel's list, user and project templates alike. */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const cwd = searchParams.get("cwd") || null;
  try {
    if (cwd) {
      const refused = await cwdAccessRefusal(cwd);
      if (refused) return refused;
    }
    return NextResponse.json(await loadPrompts(cwd));
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error) }, { status: 500 });
  }
}

/**
 * POST /api/prompts — create, rename or delete. Body:
 * `{ cwd, action: "create", scope, name }` (the new file opens on the skeleton),
 * `{ cwd, action: "rename", filePath, name }`, or `{ cwd, action: "delete", filePath }`.
 */
export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const cwd = typeof body.cwd === "string" && body.cwd ? body.cwd : null;
  try {
    if (cwd) {
      const refused = await cwdAccessRefusal(cwd);
      if (refused) return refused;
    }
    const action = body.action;

    if (action === "create") {
      const folders = promptFolders(cwd);
      const scope = body.scope === "project" ? "project" : "user";
      const dir = scope === "project" ? folders.project : folders.user;
      if (!dir) return NextResponse.json({ error: "Open a project to create a project template" }, { status: 400 });
      const nameError = promptFileNameError(typeof body.name === "string" ? body.name.trim() : "");
      if (nameError) return NextResponse.json({ error: nameError }, { status: 400 });
      const target = path.join(dir, `${(body.name as string).trim()}.md`);
      if (existsSync(target)) {
        return NextResponse.json({ error: `A template named /${(body.name as string).trim()} already exists` }, { status: 409 });
      }
      mkdirSync(dir, { recursive: true });
      // `wx` fails on an existing file rather than overwriting one created between
      // the check above and this write.
      writeFileSync(target, NEW_PROMPT_SKELETON, { encoding: "utf8", flag: "wx" });
      return NextResponse.json({ name: (body.name as string).trim(), filePath: target, scope });
    }

    if (action !== "rename" && action !== "delete") {
      return NextResponse.json({ error: "Unknown action" }, { status: 400 });
    }
    const resolved = resolvePromptTarget(cwd, body.filePath);
    if ("error" in resolved) return refusal(resolved.status, resolved.error);
    const target = resolved.target;

    if (action === "delete") {
      // `rmSync` unlinks the entry itself, never what a link points to.
      rmSync(target.filePath);
      return NextResponse.json({ success: true });
    }

    const nameError = promptFileNameError(typeof body.name === "string" ? body.name.trim() : "");
    if (nameError) return NextResponse.json({ error: nameError }, { status: 400 });
    const name = (body.name as string).trim();
    const folders = promptFolders(cwd);
    const dir = target.scope === "project" ? folders.project! : folders.user;
    const renamed = path.join(dir, `${name}.md`);
    // A case-only rename names this same file: on a case-insensitive filesystem
    // the target "exists" as the source, and a plain `renameSync` is right.
    if (renamed !== target.filePath && existsSync(renamed)) {
      return NextResponse.json({ error: `A template named /${name} already exists` }, { status: 409 });
    }
    if (renamed === target.filePath) return NextResponse.json({ success: true, name, filePath: renamed });
    renameSync(target.filePath, renamed);
    return NextResponse.json({ success: true, name, filePath: renamed });
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error) }, { status: 500 });
  }
}

/**
 * PUT /api/prompts — save one template's text. Body: `{ cwd, filePath, content, mtimeMs }`.
 * `mtimeMs` is the value the read returned; a file changed since then is
 * refused instead of overwritten, so an edit made in an editor elsewhere is
 * never lost by a stale panel.
 */
export async function PUT(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const cwd = typeof body.cwd === "string" && body.cwd ? body.cwd : null;
  try {
    if (cwd) {
      const refused = await cwdAccessRefusal(cwd);
      if (refused) return refused;
    }
    const resolved = resolvePromptTarget(cwd, body.filePath);
    if ("error" in resolved) return refusal(resolved.status, resolved.error);
    if (typeof body.content !== "string") {
      return NextResponse.json({ error: "content required" }, { status: 400 });
    }
    if (Buffer.byteLength(body.content, "utf8") > PROMPT_CONTENT_MAX_BYTES) {
      return NextResponse.json({ error: "Template is larger than 1 MiB" }, { status: 413 });
    }
    if (typeof body.mtimeMs !== "number") {
      return NextResponse.json({ error: "mtimeMs required" }, { status: 400 });
    }
    const current = statSync(resolved.target.filePath).mtimeMs;
    if (current !== body.mtimeMs) {
      return NextResponse.json(
        { error: "This template changed on disk since it was opened", mtimeMs: current },
        { status: 409 },
      );
    }
    writeFileSync(resolved.target.filePath, body.content, "utf8");
    return NextResponse.json({ success: true, mtimeMs: statSync(resolved.target.filePath).mtimeMs });
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error) }, { status: 500 });
  }
}
