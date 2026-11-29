import assert from "node:assert/strict";
import test from "node:test";
import { displayPathBelow, displayPathWithin, pathSeparator, shortenPath } from "./display-path.ts";

test("shows a macOS or Linux home folder as ~", () => {
  assert.equal(shortenPath("/Users/alex/repo/a.md"), "~/repo/a.md");
  assert.equal(shortenPath("/home/alex"), "~");
  assert.equal(shortenPath("/opt/repo"), "/opt/repo");
  // Only a leading home folder counts.
  assert.equal(shortenPath("/srv/Users/alex"), "/srv/Users/alex");
});

test("shows a Windows home folder as ~ too, keeping its backslashes", () => {
  assert.equal(shortenPath("C:\\Users\\alex\\repo\\a.md"), "~\\repo\\a.md");
  assert.equal(shortenPath("C:\\Users\\吴晨\\.pi\\agent"), "~\\.pi\\agent");
  // A drive that is not the home folder, and a folder merely named Users.
  assert.equal(shortenPath("D:\\workspace\\repo"), "D:\\workspace\\repo");
  assert.equal(shortenPath("C:\\srv\\Users\\alex"), "C:\\srv\\Users\\alex");
});

test("a folder below another keeps the parent's separator style", () => {
  // The bug this guards: joining a Windows path with a hard-coded `/`.
  assert.equal(displayPathBelow("D:\\workspace\\project\\pi-web", ".pi/prompts"), "D:\\workspace\\project\\pi-web\\.pi\\prompts");
  assert.equal(displayPathBelow("~/repo", ".pi/prompts"), "~/repo/.pi/prompts");
  assert.equal(displayPathBelow("/Users/alex/repo/", ".pi/skills"), "/Users/alex/repo/.pi/skills");
  // A subpath already written with either separator comes out as the parent's.
  assert.equal(displayPathBelow("~\\repo", ".pi\\skills"), "~\\repo\\.pi\\skills");
  assert.equal(displayPathBelow("D:\\repo", ".pi\\{npm,git}"), "D:\\repo\\.pi\\{npm,git}");
});

test("a separator is chosen from the path itself, never guessed", () => {
  assert.equal(pathSeparator("D:\\repo"), "\\");
  assert.equal(pathSeparator("/Users/alex"), "/");
  assert.equal(pathSeparator("~"), "/");
  // A path holding both (a Windows path with a forward slash) reads as POSIX.
  assert.equal(pathSeparator("D:/repo"), "/");
});

test("shows a path inside the root relative to it", () => {
  assert.equal(displayPathWithin("/Users/alex/repo/.pi/skills/a/SKILL.md", "/Users/alex/repo"), "./.pi/skills/a/SKILL.md");
  assert.equal(displayPathWithin("/Users/alex/repo/x", "/Users/alex/repo/"), "./x");
  assert.equal(displayPathWithin("C:\\repo\\x\\SKILL.md", "C:\\repo"), "./x\\SKILL.md");
});

test("a sibling folder that shares the root's prefix is not inside it", () => {
  assert.equal(displayPathWithin("/Users/alex/repo-other/x", "/Users/alex/repo"), "~/repo-other/x");
  assert.equal(displayPathWithin("/opt/elsewhere/x", "/Users/alex/repo"), "/opt/elsewhere/x");
  assert.equal(displayPathWithin("/Users/alex/x", ""), "~/x");
});
