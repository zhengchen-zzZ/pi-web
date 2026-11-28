/**
 * The fork's package identity lives in two files because bin/ cannot import
 * TypeScript. This test keeps them from drifting.
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { createJiti } from "jiti";

const require = createRequire(import.meta.url);
const identity = require("../bin/package-identity.js");
const ts = await createJiti(import.meta.url).import("./package-identity.ts");
const packageJson = require("../package.json");
const { NPM_DIST_TAG } = require("../bin/version-scheme.js");

test("the CommonJS and TypeScript identity modules agree", () => {
  assert.equal(ts.PACKAGE_NAME, identity.PACKAGE_NAME);
  assert.equal(ts.CLI_NAME, identity.CLI_NAME);
  assert.equal(ts.REPOSITORY, identity.REPOSITORY);
  assert.equal(ts.NPM_LATEST_URL, identity.NPM_LATEST_URL);
  assert.equal(ts.MANUAL_INSTALL_COMMAND, identity.MANUAL_INSTALL_COMMAND);
});

test("package.json publishes this fork, under its own command name", () => {
  assert.equal(packageJson.name, identity.PACKAGE_NAME);
  assert.equal(packageJson.name, packageJson.name.toLowerCase(), "npm names are lowercase");
  assert.deepEqual(Object.keys(packageJson.bin), [identity.CLI_NAME]);
  assert.equal(packageJson.repository.url, `git+https://github.com/${identity.REPOSITORY}.git`);
});

test("the script files a global install resolves are the ones shipped", async () => {
  // bin/<CLI_NAME> must be reachable, or a global install has no command.
  assert.equal(packageJson.bin[identity.CLI_NAME], "bin/pi-web.js");
  await readFile(new URL("../bin/pi-web.js", import.meta.url), "utf8");
  // Scoped packages resolve as <root>/<scope>/<dir>; both halves drive installKind().
  assert.equal(identity.PACKAGE_SCOPE, identity.PACKAGE_NAME.split("/")[0]);
  assert.equal(identity.PACKAGE_DIR, identity.PACKAGE_NAME.split("/")[1]);
  assert.equal(identity.NPM_PACKAGE_PATH, identity.PACKAGE_NAME.replace("/", "%2F"));
});

test("no source file still points at the upstream package", async () => {
  // Guard against a half-finished rebrand: bin/ and lib/ may talk about the
  // upstream project in comments, but must not install, query or link to it.
  const files = ["../bin/pi-web-update.js", "../bin/pi-web-options.js", "../bin/run-records.js", "../app/api/app-update/route.ts"];
  for (const file of files) {
    const source = await readFile(new URL(file, import.meta.url), "utf8");
    const code = source
      .split("\n")
      .filter((line) => !line.trim().startsWith("//") && !line.trim().startsWith("*"))
      .join("\n");
    assert.doesNotMatch(code, /@agegr\/pi-web/, `${path.basename(file)} still names the upstream package`);
  }
});

test("the fork's version scheme is wired into the identity both languages read", async () => {
  // app-update.ts (TypeScript) and bin/pi-web-update.js (CommonJS) each carry a
  // copy of the release comparison; both must accept the fork's versions, or
  // the update check rejects every release this fork publishes.
  const versionScheme = await readFile(new URL("../bin/version-scheme.js", import.meta.url), "utf8");
  assert.match(versionScheme, /const FORK_TAG = "zc";/);
  for (const file of ["../lib/app-update.ts", "../bin/pi-web-update.js"]) {
    const source = await readFile(new URL(file, import.meta.url), "utf8");
    assert.match(source, /FORK_TAG/, `${path.basename(file)} must build its pattern from the fork tag`);
    assert.doesNotMatch(
      source,
      /\^\(\d\+\)\\.\(\d\+\)\\.\(\d\+\)\$/,
      `${path.basename(file)} still compares plain upstream versions only`,
    );
  }
  assert.equal(packageJson.publishConfig.access, "public");
  // npm refuses a prerelease version without an explicit tag; `latest` is what
  // makes `npm install -g @zhengchen-zzz/pi-web@latest` resolve to a fork release.
  assert.equal(packageJson.publishConfig.tag, NPM_DIST_TAG);
});
