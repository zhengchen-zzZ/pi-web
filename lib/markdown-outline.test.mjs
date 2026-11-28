import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  activeOutlineIndex,
  headingEntryOf,
  outlineWorthShowing,
  readingLineOf,
} from "./markdown-outline.ts";

/** The outline's half of a rendered heading, as the preview's DOM offers it. */
function heading(tagName, textContent, anchor) {
  return {
    tagName,
    textContent,
    getAttribute: (name) => (name === "data-heading-anchor" ? anchor : null),
  };
}

test("reads a heading's level, text and anchor off the rendered preview", () => {
  assert.deepEqual(headingEntryOf(heading("H2", "  Setup   guide ", "setup-guide")), {
    level: 2,
    text: "Setup guide",
    anchor: "setup-guide",
  });
  // A heading with no anchor was not marked by the preview: the outline cannot
  // jump to it, so a row for it would do nothing.
  assert.equal(headingEntryOf(heading("H2", "Setup", null)), null);
  // Nor can it name a heading with no text at all (an image alone).
  assert.equal(headingEntryOf(heading("H3", "   ", "x")), null);
});

test("offers an outline only for a document with two headings", () => {
  const entry = { level: 2, text: "Section", anchor: "section-1" };
  assert.equal(outlineWorthShowing([]), false);
  assert.equal(outlineWorthShowing([entry]), false);
  assert.equal(outlineWorthShowing([entry, { ...entry, anchor: "section-2" }]), true);
});

test("marks the last heading that has passed the reading line", () => {
  const positions = [0, 400, 900, 1600];
  // Above the first heading's own top (a heading after a taller lead-in) it is
  // still the first one, never none.
  assert.equal(activeOutlineIndex(positions, -50), 0);
  assert.equal(activeOutlineIndex(positions, 0), 0);
  assert.equal(activeOutlineIndex(positions, 399), 0);
  assert.equal(activeOutlineIndex(positions, 400), 1);
  assert.equal(activeOutlineIndex(positions, 1200), 2);
  // Past the last heading, the last one stays current.
  assert.equal(activeOutlineIndex(positions, 9000), 3);
});

test("a reading line sits in the upper part of the visible box", () => {
  assert.equal(readingLineOf(1000, 600), 1100);
  // A box with no measured height is its own top.
  assert.equal(readingLineOf(240, 0), 240);
});

test("a rendered preview's headings are what the outline reads, not the source", () => {
  // The anchors come from markdownHeadingAnchors (lib/markdown.ts), so a
  // heading inside a fence, a repeated heading and an inline-code heading are
  // exactly what the preview shows. Pinned where the preview writes them.
  assert.match(
    readFileSync(new URL("./markdown.ts", import.meta.url), "utf8"),
    /child\.properties\.dataHeadingAnchor = slug;/,
  );
});
