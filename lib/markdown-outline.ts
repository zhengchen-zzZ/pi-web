/**
 * The file preview's document outline (#1834, a personal fork): the headings a
 * rendered Markdown preview has, in reading order, read off the preview itself.
 *
 * Read from the DOM after render rather than parsed a second time: the preview
 * is the authority on which headings exist, at what level, and what
 * `data-heading-anchor` slug each was given (lib/markdown.ts,
 * `markdownHeadingAnchors`), so the outline and the document cannot disagree —
 * a heading inside a fence is neither in the document nor in its outline, and a
 * slug the outline jumps to is the one the preview wrote.
 */

export interface OutlineEntry {
  /** The heading's level, 1-6. */
  level: number;
  /** Its rendered text, inline markup flattened. */
  text: string;
  /** The slug the outline scrolls to: `data-heading-anchor` on the heading. */
  anchor: string;
}

/** The part of a rendered heading the outline reads. */
export interface HeadingElement {
  tagName: string;
  textContent: string | null;
  getAttribute(name: string): string | null;
}

/**
 * One rendered heading as an outline entry, or null when the outline cannot
 * name it: no anchor (a heading the preview did not mark), or no text at all
 * (an image alone).
 */
export function headingEntryOf(element: HeadingElement): OutlineEntry | null {
  const anchor = element.getAttribute("data-heading-anchor");
  if (!anchor) return null;
  const level = Number(element.tagName.slice(1));
  if (!(level >= 1 && level <= 6)) return null;
  const text = (element.textContent ?? "").replace(/\s+/g, " ").trim();
  if (!text) return null;
  return { level, text, anchor };
}

/**
 * Whether an outline is offered at all: a document with one heading, or none,
 * is its own outline, and a rail beside it would only take width.
 */
export function outlineWorthShowing(entries: readonly OutlineEntry[]): boolean {
  return entries.length >= 2;
}

/**
 * The entry the reader is looking at: the last heading whose top has passed the
 * reading line. Before the first one has, that one; past the last, the last.
 * `positions` is one heading's top offset inside the scrolled content per
 * entry, scroll-independent and in document order.
 */
export function activeOutlineIndex(positions: readonly number[], readingLine: number): number {
  let active = 0;
  for (let index = 0; index < positions.length; index++) {
    if (positions[index] <= readingLine) active = index;
    else break;
  }
  return active;
}

/**
 * The reading line inside a scrolled box: where the reader's eye is, not the
 * box's top edge. A heading counts as current once it reaches the upper part of
 * what is visible, a sixth of the way down — at the very top it would flip on
 * the first pixel of scroll, and at the bottom it would lag a whole screen.
 */
export function readingLineOf(scrollTop: number, clientHeight: number): number {
  return scrollTop + Math.max(0, clientHeight) / 6;
}
