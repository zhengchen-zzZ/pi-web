#!/usr/bin/env node
"use strict";

/**
 * Bump this fork's version, in the scheme lib/version-scheme.ts describes:
 * `<upstream base>-zc.<fork count>`.
 *
 * `npm run release` runs this instead of `npm version patch`, because `patch`
 * on a prerelease strips the identifier: `npm version patch` on `0.20.0-zc.1`
 * gives `0.20.0` — a plain upstream version number, which this fork must never
 * publish. This script always keeps the `-zc.<n>` shape.
 *
 *   npm run release            count + 1 on the same base: 0.20.0-zc.1 -> -zc.2
 *   npm run release 0.21.0     start again on a new base:   0.21.0-zc.1
 *
 * The base moves when upstream's does: merge upstream, then pass its version.
 * The commit and tag come from `npm version`, which this calls.
 */

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { spawnSync } = require("child_process");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require("fs");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require("path");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { parseForkVersion, FORK_TAG } = require("./version-scheme");

const STABLE = /^(\d+)\.(\d+)\.(\d+)$/;

/**
 * The version `npm run release` should set, given the current one and an
 * optional new upstream base. Null when the request cannot be honoured, so a
 * typo stops here rather than publishing something unintended.
 */
function nextForkVersion(current, base = null) {
  if (base !== null) return STABLE.test(base) ? `${base}-${FORK_TAG}.1` : null;
  const fork = parseForkVersion(current);
  if (fork) return `${fork.base}-${FORK_TAG}.${fork.count + 1}`;
  // A plain upstream version: this fork's first release of it.
  return STABLE.test(current) ? `${current}-${FORK_TAG}.1` : null;
}

function main(argv, { packagePath, run = spawnSync, platform = process.platform }) {
  const current = JSON.parse(fs.readFileSync(packagePath, "utf8")).version;
  const next = nextForkVersion(current, argv[0] ?? null);
  if (!next) {
    console.error(`Cannot work out the next version from "${current}" and "${argv[0] ?? ""}".`);
    return 1;
  }
  console.log(`Releasing ${current} -> ${next}`);
  // The message must reach npm as ONE argument. On Windows `npm` is a `.cmd` shim,
  // so only a shell can run it, and that shell joins the arguments with spaces and
  // quotes nothing: `-m`, `Release`, `v%s` arrived as three arguments and npm read
  // the extras as a usage error (EUSAGE). Quoting is what survives that join —
  // `-m=Release v…` does not, because the value itself holds a space. Windows takes
  // double quotes; POSIX gets none, since it never had this problem and a literal
  // quote would land in the tag message.
  const message = `Release v${next}`;
  const args =
    platform === "win32" ? ["version", next, `-m="${message}"`] : ["version", next, "-m", message];
  const result = run("npm", args, { stdio: "inherit", shell: platform === "win32" });
  return result.status ?? 1;
}

if (require.main === module) {
  process.exit(main(process.argv.slice(2), { packagePath: path.join(__dirname, "..", "package.json") }));
}

module.exports = { nextForkVersion, main };
