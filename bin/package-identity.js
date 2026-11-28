"use strict";

/**
 * Package identity for this fork — the CommonJS mirror of
 * lib/package-identity.ts (bin cannot import TypeScript).
 *
 * lib/package-identity.test.mjs asserts the two files agree.
 */

const PACKAGE_NAME = "@zhengchen-zzz/pi-web";
const CLI_NAME = "pi-web-zc";
const REPOSITORY = "zhengchen-zzZ/pi-web";

// installKind() walks an npm global tree: <root>/<scope>/<dir>. Split the
// package name instead of hardcoding the two halves again.
const [PACKAGE_SCOPE, PACKAGE_DIR] = PACKAGE_NAME.split("/");

const NPM_PACKAGE_PATH = PACKAGE_NAME.replace("/", "%2F");
const NPM_LATEST_URL = `https://registry.npmjs.org/${NPM_PACKAGE_PATH}/latest`;
const MANUAL_INSTALL_COMMAND = `npm install -g ${PACKAGE_NAME}@latest`;

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { isForkVersion } = require("./version-scheme");

/**
 * Link to one release tag, or null for a version that is not one of this
 * fork's releases. Both shapes a release takes here are tags on this
 * repository: a fork version (`v0.20.0-zc.1`) and an upstream one this fork
 * could still be running (`v0.20.0`).
 */
function getReleaseUrl(version) {
  if (!isForkVersion(version) && !/^\d+\.\d+\.\d+$/.test(version)) return null;
  return `https://github.com/${REPOSITORY}/releases/tag/v${version}`;
}

module.exports = {
  PACKAGE_NAME,
  CLI_NAME,
  REPOSITORY,
  PACKAGE_SCOPE,
  PACKAGE_DIR,
  NPM_PACKAGE_PATH,
  NPM_LATEST_URL,
  MANUAL_INSTALL_COMMAND,
  getReleaseUrl,
};
