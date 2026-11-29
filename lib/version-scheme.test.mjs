/**
 * The fork's version scheme (lib/version-scheme.ts): `<upstream base>-zc.<n>`.
 *
 * The two facts these tests defend: a fork release always sorts after the
 * previous one on the same base (or else the built-in update check can never
 * offer it), and a new upstream base outranks any count on the old one.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import test from "node:test";
import { createJiti } from "jiti";
import semver from "semver";

const require = createRequire(import.meta.url);
const cjs = require("../bin/version-scheme.js");
const ts = await createJiti(import.meta.url).import("./version-scheme.ts");
const { nextForkVersion, main } = require("../bin/bump-fork-version.js");
const { isNewerStableVersion } = await createJiti(import.meta.url).import("./app-update.ts");

test("the CommonJS and TypeScript version modules agree", () => {
  assert.equal(ts.FORK_TAG, cjs.FORK_TAG);
  assert.equal(ts.NPM_DIST_TAG, cjs.NPM_DIST_TAG);
  for (const version of ["0.20.0-zc.1", "0.20.0-zc.10", "0.21.0-zc.1", "0.20.0", "0.20.0-beta.1", "junk"]) {
    assert.deepEqual(ts.parseForkVersion(version), cjs.parseForkVersion(version), version);
    assert.equal(ts.isForkVersion(version), cjs.isForkVersion(version), version);
    assert.equal(ts.forkReleaseCount(version), cjs.forkReleaseCount(version), version);
  }
});

test("a fork version is its upstream base and this fork's count", () => {
  assert.deepEqual(ts.parseForkVersion("0.20.0-zc.1"), { base: "0.20.0", count: 1 });
  assert.deepEqual(ts.parseForkVersion("0.20.0-zc.10"), { base: "0.20.0", count: 10 });
  // An upstream release is not a fork version, and neither is upstream's own
  // prerelease or a zero-padded count.
  assert.equal(ts.parseForkVersion("0.20.0"), null);
  assert.equal(ts.parseForkVersion("0.20.0-beta.1"), null);
  assert.equal(ts.parseForkVersion("0.20.0-zc.01"), null);
  assert.equal(ts.parseForkVersion("0.20.0-zc"), null);
  assert.equal(ts.parseForkVersion("garbage"), null);
});

test("fork versions sort in release order, which build metadata could not", () => {
  // The whole reason the count is a prerelease identifier: this ordering is
  // what lib/app-update.ts reports updates from.
  assert.ok(semver.lt("0.20.0-zc.1", "0.20.0-zc.2"));
  assert.ok(semver.lt("0.20.0-zc.9", "0.20.0-zc.10"), "two digits follow nine, as npm version makes it");
  assert.ok(semver.lt("0.20.0-zc.9", "0.21.0-zc.1"), "a new base outranks the old base's count");
  assert.ok(semver.lt("0.20.0-zc.1", "0.20.0"), "the upstream release itself is newer than a fork build of it");
  // What build metadata would have done: no ordering at all.
  assert.equal(semver.compare("0.20.0+zc.1", "0.20.0+zc.2"), 0);
});

test("releasing counts up on the same base and restarts on a new one", () => {
  assert.equal(nextForkVersion("0.20.0-zc.1"), "0.20.0-zc.2");
  assert.equal(nextForkVersion("0.20.0-zc.9"), "0.20.0-zc.10");
  // A plain upstream version (a fresh merge, or the first fork release).
  assert.equal(nextForkVersion("0.20.0"), "0.20.0-zc.1");
  assert.equal(nextForkVersion("0.20.0-zc.7", "0.21.0"), "0.21.0-zc.1");
  // A typo stops the release instead of publishing something unintended.
  assert.equal(nextForkVersion("0.20.0-zc.7", "0.21"), null);
  assert.equal(nextForkVersion("garbage"), null);
});

test("`npm version patch` would strip the fork identifier, which is why it is not used", () => {
  // Pinned because the failure is silent: it produces a plain upstream version
  // number, which this fork must never publish.
  assert.equal(semver.inc("0.20.0-zc.1", "patch"), "0.20.0");
  assert.equal(semver.inc("0.20.0-zc.1", "prerelease", "zc"), "0.20.0-zc.2");
});

test("the update check offers a newer fork count and a newer base, but not upstream's prereleases", () => {
  assert.equal(isNewerStableVersion("0.20.0-zc.2", "0.20.0-zc.1"), true);
  assert.equal(isNewerStableVersion("0.20.0-zc.10", "0.20.0-zc.9"), true);
  assert.equal(isNewerStableVersion("0.21.0-zc.1", "0.20.0-zc.4"), true);
  assert.equal(isNewerStableVersion("0.20.0", "0.20.0-zc.1"), true);
  assert.equal(isNewerStableVersion("0.20.0-zc.1", "0.20.0-zc.1"), false);
  assert.equal(isNewerStableVersion("0.20.0-zc.1", "0.20.0-zc.2"), false);
  assert.equal(isNewerStableVersion("0.20.0-zc.1", "0.21.0-zc.1"), false);
  assert.equal(isNewerStableVersion("0.20.0-beta.1", "0.20.0-zc.1"), false);
});

test("the release URL covers both tags a release can be", async () => {
  const { getPiWebReleaseUrl } = await createJiti(import.meta.url).import("./app-update.ts");
  const { REPOSITORY } = await createJiti(import.meta.url).import("./package-identity.ts");
  assert.equal(
    getPiWebReleaseUrl("0.20.0-zc.1"),
    `https://github.com/${REPOSITORY}/releases/tag/v0.20.0-zc.1`,
  );
  assert.equal(
    getPiWebReleaseUrl("0.20.0"),
    `https://github.com/${REPOSITORY}/releases/tag/v0.20.0`,
  );
  assert.equal(getPiWebReleaseUrl("0.20.0-beta.1"), null);
  assert.equal(getPiWebReleaseUrl("junk"), null);
});

// `main` is where the shell-quoting bug lived: on Windows `npm` is a `.cmd` shim,
// so only a shell can run it, and that shell joins the arguments with spaces and
// quotes nothing. `-m`, `Release`, `v%s` therefore arrived as three arguments and
// npm answered EUSAGE instead of bumping the version.

/** A `run` that records its call, so the arguments npm would receive are the assertion. */
function recordingRun() {
  const calls = [];
  const run = (command, args, options) => {
    calls.push({ command, args, options });
    return { status: 0 };
  };
  return { calls, run };
}

function packageAt(t, version) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-fork-version-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const packagePath = path.join(dir, "package.json");
  fs.writeFileSync(packagePath, `${JSON.stringify({ name: "probe", version }, null, 2)}\n`, "utf8");
  return packagePath;
}

test("on Windows the release message reaches npm as one quoted argument", (t) => {
  const packagePath = packageAt(t, "0.20.0-zc.1");
  const { calls, run } = recordingRun();

  assert.equal(main([], { packagePath, run, platform: "win32" }), 0);

  const [{ command, args, options }] = calls;
  assert.equal(command, "npm");
  // The shell joins these with spaces; the quotes are what keep the message whole.
  assert.deepEqual(args, ["version", "0.20.0-zc.2", '-m="Release v0.20.0-zc.2"']);
  assert.equal(options.shell, true);
});

test("on POSIX the message is a separate argument, with no literal quote", (t) => {
  const packagePath = packageAt(t, "0.20.0-zc.1");
  const { calls, run } = recordingRun();

  assert.equal(main([], { packagePath, run, platform: "linux" }), 0);

  const [{ args, options }] = calls;
  assert.deepEqual(args, ["version", "0.20.0-zc.2", "-m", "Release v0.20.0-zc.2"]);
  assert.equal(options.shell, false);
});

test("the tag message names the version being released, not a literal %s", (t) => {
  const packagePath = packageAt(t, "0.20.0-zc.1");
  const { calls, run } = recordingRun();
  main([], { packagePath, run, platform: "linux" });
  // npm expands `%s` itself, but the message we hand it should already be right.
  assert.ok(!calls[0].args.join(" ").includes("%s"));
});

test("a version it cannot work out stops before running npm", (t) => {
  const packagePath = packageAt(t, "0.20.0-zc.1");
  const { calls, run } = recordingRun();
  assert.equal(main(["not-a-version"], { packagePath, run, platform: "win32" }), 1);
  assert.deepEqual(calls, []);
});
