import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown from "react-markdown";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, {
  jsx: { runtime: "automatic" },
  tsconfigPaths: true,
});
const { MarkdownOutline } = await jiti.import("./MarkdownOutline.tsx");
const { I18nProvider } = await jiti.import("@/hooks/useI18n");
const { markdownPreviewRehypePlugins, markdownPreviewRemarkPlugins } = await jiti.import("@/lib/markdown.ts");

function renderPreview(markdown) {
  return renderToStaticMarkup(React.createElement(ReactMarkdown, {
    remarkPlugins: markdownPreviewRemarkPlugins,
    rehypePlugins: markdownPreviewRehypePlugins,
  }, markdown));
}

function renderOutline(outline, part, open = false) {
  return renderToStaticMarkup(
    React.createElement(I18nProvider, null, React.createElement(MarkdownOutline, {
      outline,
      part,
      open,
      onOpenChange() {},
    })),
  );
}

const outline = {
  entries: [
    { level: 1, text: "Setup", anchor: "setup" },
    { level: 2, text: "Install", anchor: "install" },
    { level: 3, text: "Windows", anchor: "windows" },
  ],
  available: true,
  activeIndex: 1,
  jumpTo() {},
};

test("the file preview's headings carry the slugs its outline jumps to", () => {
  const html = renderPreview("# Setup\n\n## Install\n\n## Install\n\n```md\n# not a heading\n```\n\n## 中文 标题\n\n## `code` & punctuation.");
  const anchors = [...html.matchAll(/data-heading-anchor="([^"]*)"/g)].map((match) => match[1]);
  // Same github-slugger numbering as the Skills document reader, and a fence's
  // `#` is not a heading.
  assert.deepEqual(anchors, ["setup", "install", "install-1", "中文-标题", "code--punctuation"]);
  // A slug is a data attribute, never an id: two rendered documents can share a page.
  assert.doesNotMatch(html, /\sid="/);
});

test("the preview's hand-written anchors and footnotes still land", () => {
  const html = renderPreview('<a id="s2"></a>\n\n[S2](#s2)\n\ntext[^1]\n\n[^1]: the note');
  const hrefs = [...html.matchAll(/href="#([^"]+)"/g)].map((match) => match[1]);
  const ids = new Set([...html.matchAll(/id="([^"]+)"/g)].map((match) => match[1]));
  assert.ok(hrefs.length >= 2, html);
  for (const href of hrefs) assert.ok(ids.has(href), `#${href} has no element in ${html}`);
});

test("the rail lists every heading, indented by level, with the reader's row marked", () => {
  const html = renderOutline(outline, "rail");
  assert.match(html, /class="markdown-outline"/);
  assert.match(html, />Outline</);
  const levels = [...html.matchAll(/data-level="(\d)"/g)].map((match) => Number(match[1]));
  assert.deepEqual(levels, [1, 2, 3]);
  assert.deepEqual([...html.matchAll(/<button[^>]*class="markdown-outline-entry"[^>]*>([^<]*)</g)].map((match) => match[1]), ["Setup", "Install", "Windows"]);
  assert.equal((html.match(/data-active="true"/g) ?? []).length, 1);
  assert.match(html, /aria-current="true"/);
  // The sheet's button is never part of the rail.
  assert.doesNotMatch(html, /markdown-outline-sheet/);
});

test("a document with no outline renders nothing at all", () => {
  assert.equal(renderOutline({ ...outline, available: false }, "rail"), "");
  assert.equal(renderOutline({ ...outline, available: false }, "sheet", true), "");
});

test("the sheet exists only while open, and closes on its own button", () => {
  assert.equal(renderOutline(outline, "sheet", false), "");
  const open = renderOutline(outline, "sheet", true);
  assert.match(open, /role="dialog"/);
  assert.match(open, /aria-label="Outline"/);
  assert.match(open, /markdown-outline-close/);
  assert.equal((open.match(/data-active="true"/g) ?? []).length, 1);
});
