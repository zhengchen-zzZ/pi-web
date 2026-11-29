import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const {
  NEW_PROMPT_SKELETON,
  commandNameOf,
  describePromptFile,
  promptFileNameError,
  promptScopeOf,
} = await jiti.import("./prompts-service.ts");

function tempDirs() {
  const root = mkdtempSync(join(tmpdir(), "pi-prompts-"));
  const user = join(root, "agent", "prompts");
  const project = join(root, "project", ".pi", "prompts");
  mkdirSync(user, { recursive: true });
  mkdirSync(project, { recursive: true });
  return { root, user, project, cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

test("a file name is the command name, without the extension", () => {
  assert.equal(commandNameOf("review.md"), "review");
  assert.equal(commandNameOf("信息缺口补充.md"), "信息缺口补充");
  // A name holding a dot keeps everything before ".md", as pi's regex does.
  assert.equal(commandNameOf("alpha.v2.md"), "alpha.v2");
});

test("a name is refused only for what a file name or the / syntax cannot hold", () => {
  assert.equal(promptFileNameError("review"), null);
  // The panel must be able to create what the CLI already holds.
  assert.equal(promptFileNameError("信息缺口补充"), null);
  assert.equal(promptFileNameError("brain-couch"), null);
  assert.equal(promptFileNameError("alpha.v2"), null);
  for (const bad of ["", ".", "..", ".hidden", "a/b", "a\\b", "a:b", "a b", "a\nb"]) {
    assert.ok(promptFileNameError(bad), bad);
  }
  assert.ok(promptFileNameError("x".repeat(121)));
});

test("a template's description and argument hint come from its frontmatter, as pi reads them", () => {
  assert.deepEqual(
    describePromptFile("---\ndescription: Review the diff\nargument-hint: \"[focus]\"\n---\n\nBody\n"),
    { description: "Review the diff", argumentHint: "[focus]" },
  );
});

test("a template without a description falls back to its first non-empty line, truncated at 60", () => {
  assert.equal(describePromptFile("no frontmatter here\nsecond line").description, "no frontmatter here");
  const long = "x".repeat(80);
  assert.equal(describePromptFile(long).description, `${"x".repeat(60)}...`);
  assert.equal(describePromptFile("---\ndescription: \n---\n\nfirst line\n").description, "first line");
});

test("frontmatter that does not parse is reported, not dropped: a broken file stays fixable", () => {
  const broken = describePromptFile("---\ndescription: [unclosed\n---\nbody");
  assert.ok(broken.broken, "the row needs the reason to show it");
  assert.equal(broken.description, "");
});

test("a template belongs to the folder it really lives in, links resolved", (t) => {
  const dirs = tempDirs();
  t.after(dirs.cleanup);
  const folders = { user: dirs.user, project: dirs.project };

  const userFile = join(dirs.user, "review.md");
  writeFileSync(userFile, NEW_PROMPT_SKELETON, "utf8");
  const projectFile = join(dirs.project, "review.md");
  writeFileSync(projectFile, NEW_PROMPT_SKELETON, "utf8");
  assert.equal(promptScopeOf(userFile, folders), "user");
  assert.equal(promptScopeOf(projectFile, folders), "project");
  // Neither folder: a path named in settings.json is listed by nobody here.
  assert.equal(promptScopeOf(join(dirs.root, "elsewhere.md"), folders), null);
  // Outside the project folder is not inside it by prefix.
  assert.equal(promptScopeOf(join(dirs.root, "project", ".pi", "prompts-other", "a.md"), folders), null);
});

test("a link into a prompt folder counts as that folder's file, and a link out does not", (t) => {
  const dirs = tempDirs();
  t.after(dirs.cleanup);
  const folders = { user: dirs.user, project: dirs.project };

  const outside = join(dirs.root, "secret.md");
  writeFileSync(outside, "---\ndescription: x\n---\n", "utf8");
  const intoUser = join(dirs.user, "linked.md");
  try {
    symlinkSync(outside, intoUser);
  } catch (error) {
    // Creating a symbolic link needs a privilege Windows does not grant by default.
    if (error?.code !== "EPERM") throw error;
    t.skip("Creating symbolic links requires additional privileges on this platform");
    return;
  }
  assert.equal(promptScopeOf(intoUser, folders), "user");

  const outOfUser = join(dirs.root, "leaves.md");
  symlinkSync(join(dirs.user, "missing.md"), outOfUser);
  // A dangling link resolves to its own path, which is nobody's template.
  assert.equal(promptScopeOf(outOfUser, folders), null);
});

test("without a project there is only the personal folder to judge against", (t) => {
  const dirs = tempDirs();
  t.after(dirs.cleanup);
  const folders = { user: dirs.user };
  const projectFile = join(dirs.project, "review.md");
  writeFileSync(projectFile, NEW_PROMPT_SKELETON, "utf8");
  assert.equal(promptScopeOf(projectFile, folders), null);
});

test("the skeleton a new template opens with names the two frontmatter keys", () => {
  assert.match(NEW_PROMPT_SKELETON, /^---\ndescription: ?\nargument-hint: ?\n---\n/);
});
