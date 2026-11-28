/**
 * Package identity for this fork.
 *
 * Upstream (agegr/pi-web) hardcodes its own npm name and GitHub URLs in
 * several places. The fork publishes under a different name, so those strings
 * live here instead: change this file, not the call sites.
 *
 * bin/*.js cannot import TypeScript, so bin/package-identity.js mirrors this
 * file. Keep the two in sync — lib/package-identity.test.mjs asserts they match.
 */

import { isForkVersion } from "./version-scheme";

/** npm package name, as published. Also the `name` in package.json. */
export const PACKAGE_NAME = "@zhengchen-zzz/pi-web";

/** The CLI command the package installs (`bin/<CLI_NAME>`). */
export const CLI_NAME = "pi-web-zc";

/** GitHub repository (owner/repo) this fork lives in. */
export const REPOSITORY = "zhengchen-zzZ/pi-web";

/** URL-encoded package name for the npm registry API. */
export const NPM_PACKAGE_PATH = PACKAGE_NAME.replace("/", "%2F");

/** Registry endpoint returning the latest published version. */
export const NPM_LATEST_URL = `https://registry.npmjs.org/${NPM_PACKAGE_PATH}/latest`;

/** Manual install command, shown in update errors. */
export const MANUAL_INSTALL_COMMAND = `npm install -g ${PACKAGE_NAME}@latest`;

/**
 * Link to one release tag, or null for a version that is not one of this
 * fork's releases. Both shapes a release takes here are tags on this
 * repository: a fork version (`v0.20.0-zc.1`) and an upstream one this fork
 * could still be running (`v0.20.0`).
 */
export function getReleaseUrl(version: string): string | null {
  if (!isForkVersion(version) && !/^\d+\.\d+\.\d+$/.test(version)) return null;
  return `https://github.com/${REPOSITORY}/releases/tag/v${version}`;
}
