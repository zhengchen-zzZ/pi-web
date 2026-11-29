import { NextResponse } from "next/server";
import { readRegularFileText } from "@/lib/regular-file";
import { PROMPT_CONTENT_MAX_BYTES, resolvePromptTarget } from "@/lib/prompts-service";
import { errorMessage } from "@/lib/errors";
import { statSync } from "node:fs";

export const dynamic = "force-dynamic";

// GET /api/prompts/content?cwd=<path>&filePath=<template file>
// The two prompt folders are the allow-list: accepting any readable Markdown
// path would turn the Prompts panel into a general filesystem reader. The reply
// carries the file's mtime, which the save sends back to refuse overwriting a
// change made elsewhere.
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const cwd = searchParams.get("cwd");
  try {
    const resolved = resolvePromptTarget(cwd, searchParams.get("filePath"));
    if ("error" in resolved) return NextResponse.json({ error: resolved.error }, { status: resolved.status });
    const { filePath } = resolved.target;
    const stats = statSync(filePath);
    if (stats.size > PROMPT_CONTENT_MAX_BYTES) {
      return NextResponse.json({ error: "Template is larger than 1 MiB" }, { status: 413 });
    }
    const content = readRegularFileText(filePath, PROMPT_CONTENT_MAX_BYTES);
    if (content === undefined) return NextResponse.json({ error: "Template not found" }, { status: 404 });
    return NextResponse.json({ content, mtimeMs: stats.mtimeMs });
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error) }, { status: 500 });
  }
}
