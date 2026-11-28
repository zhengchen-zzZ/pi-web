/**
 * Version scheme for this fork.
 *
 * A release carries the upstream base it was built from plus the fork's own
 * count on that base: `0.20.0-zc.1` is the fork's first release of upstream
 * 0.20.0, `0.20.0-zc.2` its second, and merging upstream 0.21.0 starts again at
 * `0.21.0-zc.1`. The base answers "which upstream is this?", the count "how
 * many fork releases since?".
 *
 * Why the base goes before the dash and not into build metadata
 * (`0.20.0+zc.1`): build metadata is invisible to semver ordering, so
 * `semver.compare("0.20.0+zc.1", "0.20.0+zc.2")` is 0 — the update check every
 * release leans on could never report a newer one. A prerelease identifier
 * sorts, and a fork release is a prerelease of its base in the useful sense:
 * `0.20.0-zc.1 < 0.20.0`, and `0.21.0-zc.1 > 0.20.0-zc.9`.
 *
 * The count is unpadded on purpose (`-zc.10` after `-zc.9`, not `-zc.09`):
 * semver compares numeric identifiers numerically, so padding buys nothing, and
 * `npm version prerelease` itself produces this form.
 *
 * bin/package-identity.js mirrors this file (bin cannot import TypeScript);
 * lib/package-identity.test.mjs asserts they agree.
 */

/** The identifier between the dash and the count, in every fork version. */
export const FORK_TAG = "zc";

/**
 * The npm dist-tag every fork release publishes under, so that the plain
 * install command in the README and the updater's `@latest` both resolve to
 * this fork's newest release. Set explicitly because npm refuses to tag a
 * prerelease version by default.
 */
export const NPM_DIST_TAG = "latest";

/**
 * A fork release, base and count apart: `0.20.0-zc.3` is
 * `{ base: "0.20.0", count: 3 }`. Null for anything that is not one — an
 * upstream release, a tagline such as `-beta.1`, a malformed string.
 */
export function parseForkVersion(version: string): { base: string; count: number } | null {
  const match = new RegExp(`^(\\d+\\.\\d+\\.\\d+)-${FORK_TAG}\\.(0|[1-9]\\d*)$`).exec(version);
  return match ? { base: match[1], count: Number(match[2]) } : null;
}

/**
 * Whether `version` is one of this fork's own release tags. A tag such as
 * `0.20.0-beta.1` is not: upstream's own prereleases are not ours to link.
 */
export function isForkVersion(version: string): boolean {
  return parseForkVersion(version) !== null;
}

/** The fork count of `version`, or null when it is not a fork version. */
export function forkReleaseCount(version: string): number | null {
  return parseForkVersion(version)?.count ?? null;
}
