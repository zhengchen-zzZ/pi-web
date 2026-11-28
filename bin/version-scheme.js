"use strict";

/**
 * Version scheme for this fork — the CommonJS mirror of lib/version-scheme.ts
 * (bin cannot import TypeScript).
 *
 * lib/package-identity.test.mjs asserts the two files agree.
 */

/** The identifier between the dash and the count, in every fork version. */
const FORK_TAG = "zc";

/**
 * The npm dist-tag every fork release publishes under, so that the plain
 * install command in the README and the updater's `@latest` both resolve to
 * this fork's newest release. Set explicitly because npm refuses to tag a
 * prerelease version by default.
 */
const NPM_DIST_TAG = "latest";

/** `0.20.0-zc.3` -> `{ base: "0.20.0", count: 3 }`, else null. */
function parseForkVersion(version) {
  const match = new RegExp(`^(\\d+\\.\\d+\\.\\d+)-${FORK_TAG}\\.(0|[1-9]\\d*)$`).exec(version);
  return match ? { base: match[1], count: Number(match[2]) } : null;
}

/** Whether `version` is one of this fork's own release tags. */
function isForkVersion(version) {
  return parseForkVersion(version) !== null;
}

/** The fork count of `version`, or null when it is not a fork version. */
function forkReleaseCount(version) {
  const parsed = parseForkVersion(version);
  return parsed ? parsed.count : null;
}

module.exports = {
  FORK_TAG,
  NPM_DIST_TAG,
  parseForkVersion,
  isForkVersion,
  forkReleaseCount,
};
