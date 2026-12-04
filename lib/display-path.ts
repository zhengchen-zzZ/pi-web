/**
 * Display-only path shortening for the settings panels and tool card headers.
 * Nothing reads these strings back: authorization and API calls always use the full path.
 */

/**
 * A path with a home folder shown as `~`: `~/repo/a.md` on macOS and Linux, and
 * the same on Windows, where the home folder is `C:\Users\<name>`.
 */
export function shortenPath(path: string): string {
  return path
    .replace(/^\/(?:Users|home)\/[^/]+/, "~")
    .replace(/^[A-Za-z]:\\Users\\[^\\]+/i, "~");
}

/** The separator a path is written with, so a display never mixes the two. */
export function pathSeparator(path: string): "/" | "\\" {
  return path.includes("\\") && !path.includes("/") ? "\\" : "/";
}

/**
 * A folder below another, written in the parent's own separator style: joining
 * a Windows path with a hard-coded `/` produced `D:\repo/.pi/prompts/`.
 * A trailing separator on `subpath` is kept.
 */
export function displayPathBelow(parent: string, subpath: string): string {
  const separator = pathSeparator(parent);
  const base = parent.replace(/[/\\]+$/, "");
  const below = subpath.replace(/^[/\\]+/, "").replace(/[/\\]/g, separator);
  return `${base}${separator}${below}`;
}

/**
 * A path inside `root` as `./relative`, anything else as `shortenPath()`.
 * Only a whole leading folder counts, so `/repo-other/x` is not inside `/repo`.
 */
export function displayPathWithin(path: string, root: string): string {
  const base = root.replace(/[/\\]+$/, "");
  if (base && (path === base || path.startsWith(`${base}/`) || path.startsWith(`${base}\\`))) {
    return `./${path.slice(base.length).replace(/^[/\\]/, "")}`;
  }
  return shortenPath(path);
}
