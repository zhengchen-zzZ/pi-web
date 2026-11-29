import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, {
  jsx: { runtime: "automatic" },
  tsconfigPaths: true,
});
const {
  PROMPT_FILTER_THRESHOLD,
  canApplyToSession,
  characterCount,
  commandsPreview,
  filterPrompts,
  orderPromptsByName,
  renameIsChange,
} = await jiti.import("./PromptsConfig.tsx");

/** A `t()` that renders the params it was given, so a message's presence and values both show. */
const t = (key, params) => (params ? `${key} ${JSON.stringify(params)}` : key);

const row = (name, description = "") => ({ name, description });

test("a name becomes the command it will be, and nothing while the field is empty", () => {
  assert.equal(commandsPreview("review", t), 'prompts.commandPreview {"name":"review"}');
  // The slash is the label's job, never something the file name holds.
  assert.equal(commandsPreview("  brain-couch ", t), 'prompts.commandPreview {"name":"brain-couch"}');
  assert.equal(commandsPreview("   ", t), "");
});

test("the filter matches the command name and the description, ignoring case", () => {
  const rows = [row("review", "Review the diff"), row("信息缺口补充", "补充上下文信息"), row("brain-couch", "聊天")];
  assert.deepEqual(filterPrompts(rows, "").length, 3);
  assert.deepEqual(filterPrompts(rows, "REV").map((r) => r.name), ["review"]);
  assert.deepEqual(filterPrompts(rows, "差异").map((r) => r.name), []);
  assert.deepEqual(filterPrompts(rows, "补充").map((r) => r.name), ["信息缺口补充"]);
  assert.deepEqual(filterPrompts(rows, "聊天").map((r) => r.name), ["brain-couch"]);
  assert.deepEqual(filterPrompts(rows, " nothing "), []);
});

test("rows are ordered by command name, as the slash completion lists them", () => {
  assert.deepEqual(
    orderPromptsByName([row("zulu"), row("alpha"), row("信息"), row("Beta")]).map((r) => r.name),
    // localeCompare is not byte order: it is the order a reader expects.
    [...["zulu", "alpha", "信息", "Beta"]].sort((a, b) => a.localeCompare(b)),
  );
  // The input is left as it was: a group's array is the caller's.
  const rows = [row("b"), row("a")];
  orderPromptsByName(rows);
  assert.deepEqual(rows.map((r) => r.name), ["b", "a"]);
});

test("the filter box appears only once a list is long enough to need it", () => {
  assert.equal(PROMPT_FILTER_THRESHOLD, 10);
});

test("applying to a session needs an open, idle session", () => {
  assert.deepEqual(canApplyToSession(null, false), { enabled: false, reason: "no-session" });
  assert.deepEqual(canApplyToSession("sid", true), { enabled: false, reason: "busy" });
  assert.deepEqual(canApplyToSession("sid", false), { enabled: true, reason: null });
  // A session that is not open cannot be busy in a way that matters.
  assert.deepEqual(canApplyToSession(null, true), { enabled: false, reason: "no-session" });
});

test("the counter counts characters, not UTF-16 units: a Chinese template is not double", () => {
  assert.equal(characterCount("abc"), 3);
  assert.equal(characterCount("信息缺口补充"), 6);
  assert.equal(characterCount("a😀b"), 3);
  assert.equal(characterCount(""), 0);
});

test("a rename is worth a request only when the name actually changed", () => {
  assert.equal(renameIsChange("review", "review"), false);
  assert.equal(renameIsChange("review", " review "), false);
  assert.equal(renameIsChange("review", "  "), false);
  assert.equal(renameIsChange("review", "review2"), true);
  assert.equal(renameIsChange("review", "信息缺口补充"), true);
});
