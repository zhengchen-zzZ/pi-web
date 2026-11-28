"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { prefersReducedMotion } from "@/hooks/useSidebarMotion";
import {
  activeOutlineIndex,
  headingEntryOf,
  outlineWorthShowing,
  readingLineOf,
  type OutlineEntry,
} from "@/lib/markdown-outline";

const OUTLINE_HEADINGS = "h1,h2,h3,h4,h5,h6";
/** Where a jumped-to heading lands: a little below the box's top edge. */
const OUTLINE_JUMP_INSET = 8;

export interface MarkdownOutlineState {
  /** The document's headings, in reading order; empty while it has none to offer. */
  entries: OutlineEntry[];
  /** Whether the document has an outline worth a rail or a button at all. */
  available: boolean;
  /** The row the reader is on. */
  activeIndex: number;
  /** Bring a heading into view inside the box, and mark it current at once. */
  jumpTo: (anchor: string) => void;
}

interface Measured {
  entries: OutlineEntry[];
  /** Each heading's top inside the scrolled content, scroll-independent. */
  positions: number[];
}

function measure(scroller: HTMLElement): Measured {
  const body = scroller.querySelector<HTMLElement>(".markdown-body");
  if (!body) return { entries: [], positions: [] };
  const entries: OutlineEntry[] = [];
  const positions: number[] = [];
  const box = scroller.getBoundingClientRect();
  for (const element of body.querySelectorAll<HTMLElement>(OUTLINE_HEADINGS)) {
    const entry = headingEntryOf(element);
    if (!entry) continue;
    entries.push(entry);
    positions.push(element.getBoundingClientRect().top - box.top + scroller.scrollTop);
  }
  return { entries, positions };
}

function sameEntries(a: readonly OutlineEntry[], b: readonly OutlineEntry[]): boolean {
  return a.length === b.length && a.every((entry, index) => (
    entry.anchor === b[index].anchor && entry.text === b[index].text && entry.level === b[index].level
  ));
}

/**
 * The Markdown preview's document outline (#1834, a personal fork): its
 * headings read off the rendered preview, which one the reader is looking at,
 * and the jump to one.
 *
 * `markdown` is what the document changed to: a new one is measured again, and
 * so is a document that reflows around itself (an image finishing a load, the
 * file panel dragged wider). The headings are the preview's own, so a heading
 * inside a fence is not one, and the anchor a row jumps to is the slug the
 * preview wrote.
 */
export function useMarkdownOutline(
  scrollRef: RefObject<HTMLElement | null>,
  markdown: string,
  /** Whether the preview is on screen at all: its headings are read off it. */
  active = true,
): MarkdownOutlineState {
  const [entries, setEntries] = useState<OutlineEntry[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const positionsRef = useRef<number[]>([]);

  const remeasure = useCallback(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const measured = active ? measure(scroller) : { entries: [], positions: [] };
    positionsRef.current = measured.positions;
    setEntries((current) => (sameEntries(current, measured.entries) ? current : measured.entries));
  }, [active, scrollRef]);

  // Read off the preview React has just written: its headings are the DOM's
  // only after the commit that renders it, and the commit's parents ran before
  // it.
  useLayoutEffect(() => {
    remeasure();
    setActiveIndex(0);
  }, [markdown, remeasure]);

  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller || !active) return;
    const update = () => setActiveIndex(activeOutlineIndex(
      positionsRef.current,
      readingLineOf(scroller.scrollTop, scroller.clientHeight),
    ));
    update();
    scroller.addEventListener("scroll", update, { passive: true });
    const body = scroller.querySelector<HTMLElement>(".markdown-body");
    const observer = typeof ResizeObserver === "undefined" || !body
      ? null
      : new ResizeObserver(() => {
        remeasure();
        update();
      });
    if (body) observer?.observe(body);
    return () => {
      scroller.removeEventListener("scroll", update);
      observer?.disconnect();
    };
  }, [active, markdown, remeasure, scrollRef]);

  const jumpTo = useCallback((anchor: string) => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const heading = scroller.querySelector<HTMLElement>(`[data-heading-anchor="${CSS.escape(anchor)}"]`);
    if (!heading) return;
    const top = heading.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
    scroller.scrollTo({
      top: Math.max(0, top - OUTLINE_JUMP_INSET),
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    });
    // The row is the reader's from here: a smooth scroll reports its in-between
    // positions, and the last heading passed would flip the mark backwards
    // before the document arrives.
    const index = entries.findIndex((entry) => entry.anchor === anchor);
    if (index >= 0) setActiveIndex(index);
  }, [entries, scrollRef]);

  return { entries, available: outlineWorthShowing(entries), activeIndex, jumpTo };
}
