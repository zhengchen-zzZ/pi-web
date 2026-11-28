"use client";

import { useCallback, useEffect, useRef } from "react";
import { useI18n } from "@/hooks/useI18n";
import { CloseIcon } from "./SidebarIcons";
import type { MarkdownOutlineState } from "@/hooks/useMarkdownOutline";
import type { OutlineEntry } from "@/lib/markdown-outline";

interface Props {
  outline: MarkdownOutlineState;
  /**
   * A column beside the document, or the list the toolbar's button opens over
   * it. The button itself lives in the viewer's toolbar.
   */
  part: "rail" | "sheet";
  /** The sheet's state; the rail reads only `outline`. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

/**
 * The list both layouts of the Markdown preview's outline draw (#1834, a
 * personal fork): a column pinned beside the document, or the sheet a narrow
 * box opens. One list, so a row, its indent, and its mark are the same in both.
 *
 * The rail sticks against the viewer's scrolling box and scrolls its own list,
 * keeping the current row in view. The sheet closes after a jump, on Escape
 * (before the page's own Escape stops the agent), and on a press outside it.
 */
export function MarkdownOutline({ outline, part, open = false, onOpenChange }: Props) {
  const { t } = useI18n();
  const listRef = useRef<HTMLOListElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const { entries, activeIndex, jumpTo } = outline;
  const close = useCallback(() => onOpenChange?.(false), [onOpenChange]);

  // A long outline follows the reader: the current row stays in its own box.
  useEffect(() => {
    const list = listRef.current;
    const item = list?.children[activeIndex] as HTMLElement | undefined;
    if (!list || !item) return;
    const listBox = list.getBoundingClientRect();
    const itemBox = item.getBoundingClientRect();
    if (itemBox.top < listBox.top) list.scrollTop -= listBox.top - itemBox.top;
    else if (itemBox.bottom > listBox.bottom) list.scrollTop += itemBox.bottom - listBox.bottom;
  }, [activeIndex, entries]);

  useEffect(() => {
    if (!open || part !== "sheet") return;
    const handlePointerDown = (event: PointerEvent) => {
      if (sheetRef.current && event.composedPath().includes(sheetRef.current)) return;
      close();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      close();
    };
    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [close, open, part]);

  if (!outline.available) return null;

  const list = (
    <ol className="markdown-outline-list" ref={listRef}>
      {entries.map((entry: OutlineEntry, index: number) => (
        <li key={`${entry.anchor}-${index}`} className="markdown-outline-item" data-level={entry.level}>
          <button
            type="button"
            className="markdown-outline-entry"
            data-active={index === activeIndex ? "true" : undefined}
            aria-current={index === activeIndex ? "true" : undefined}
            title={entry.text}
            onClick={() => {
              jumpTo(entry.anchor);
              close();
            }}
          >
            {entry.text}
          </button>
        </li>
      ))}
    </ol>
  );

  if (part === "rail") {
    return (
      <nav className="markdown-outline" aria-label={t("files.outline")}>
        <div className="markdown-outline-title">{t("files.outline")}</div>
        {list}
      </nav>
    );
  }

  if (!open) return null;
  return (
    <div className="markdown-outline-sheet" ref={sheetRef} role="dialog" aria-label={t("files.outline")}>
      <div className="markdown-outline-title">
        <span>{t("files.outline")}</span>
        <button
          type="button"
          className="markdown-outline-close"
          aria-label={t("chat.close")}
          title={t("chat.close")}
          onClick={close}
        >
          <CloseIcon size={11} />
        </button>
      </div>
      {list}
    </div>
  );
}
