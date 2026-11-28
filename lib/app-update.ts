import { getReleaseUrl } from "./package-identity";
import { FORK_TAG, parseForkVersion } from "./version-scheme";

/**
 * A release the update check may report: one of this fork's own
 * (`0.20.0-zc.2`) or an upstream stable one. Nothing else — upstream's own
 * prereleases (`0.20.0-beta.1`) are not the fork's to offer, and reading them
 * as comparable would let one outrank a fork build of the same base.
 */
const COMPARABLE_VERSION_PATTERN = new RegExp(`^(\\d+)\\.(\\d+)\\.(\\d+)(?:-${FORK_TAG}\\.(?:0|[1-9]\\d*))?$`);

function parseComparableVersion(version: string): [number, number, number] | null {
  const match = COMPARABLE_VERSION_PATTERN.exec(version);
  if (!match) return null;

  const parts = match.slice(1, 4).map(Number);
  if (parts.some((part) => !Number.isSafeInteger(part))) return null;
  return parts as [number, number, number];
}

/**
 * Whether `candidate` is a later release than `current`. Both must be releases
 * this fork offers: its own fork versions or upstream stable ones, so that the
 * base numbers decide between them and merging a new upstream base outranks any
 * count on the older one. Equal bases fall through to the fork counts.
 */
export function isNewerStableVersion(candidate: string, current: string): boolean {
  const candidateParts = parseComparableVersion(candidate);
  const currentParts = parseComparableVersion(current);
  if (!candidateParts || !currentParts) return false;

  for (let index = 0; index < candidateParts.length; index += 1) {
    if (candidateParts[index] !== currentParts[index]) {
      return candidateParts[index] > currentParts[index];
    }
  }
  // Equal bases: the fork count decides, and an upstream release (no count) is
  // newer than any fork version built on it, as semver orders a prerelease.
  return (parseForkVersion(candidate)?.count ?? Infinity) > (parseForkVersion(current)?.count ?? Infinity);
}

/** The release notes this fork links for a version, or null for no tag. */export function getPiWebReleaseUrl(version: string): string | null {
  return getReleaseUrl(version);
}
