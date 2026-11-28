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

module.exports = {
  PACKAGE_NAME,
  CLI_NAME,
  REPOSITORY,
  PACKAGE_SCOPE,
  PACKAGE_DIR,
  NPM_PACKAGE_PATH,
  NPM_LATEST_URL,
  MANUAL_INSTALL_COMMAND,
};
