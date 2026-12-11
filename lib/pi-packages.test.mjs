import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const packageJson = require("../package.json");
const packageLock = require("../package-lock.json");

// pi's packages up to 1.2.0 depend on each other with `^` ranges (1.3.0 pins
// them exactly), and an install of the published pi-web resolves them afresh:
// package-lock.json is not published. So every pi package in the tree is a
// direct dependency at the exact version locked here, which npm reuses for the
// SDK's own ranges. pi-web 0.12.0 pinned only four of them, and installs after
// pi 1.2.0 came out paired pi-coding-agent 1.1.0 with pi-codemode 1.2.0, which
// it cannot load.
const PI_SCOPE = "@earendil-works/";

test("every pi package in the tree is a direct dependency pinned to its locked version", () => {
  const nameOf = (path) => path.slice(path.lastIndexOf("node_modules/") + "node_modules/".length);
  const locked = Object.entries(packageLock.packages).filter(([path]) => nameOf(path).startsWith(PI_SCOPE));
  assert.ok(locked.length > 0, "the lockfile holds pi packages");
  for (const [path, entry] of locked) {
    const name = nameOf(path);
    assert.equal(path, `node_modules/${name}`, `${path}: a second copy of ${name}`);
    assert.equal(packageJson.dependencies[name], entry.version, `${name} must be a dependency pinned to ${entry.version}: install every @earendil-works/* package in the tree with npm install --save-exact`);
  }
  for (const [name, version] of Object.entries(packageJson.dependencies)) {
    if (!name.startsWith(PI_SCOPE)) continue;
    assert.equal(packageLock.packages[`node_modules/${name}`]?.version, version, `${name} is pinned but not locked at ${version}`);
  }
});

test("the published package carries no build traces", () => {
  // Next writes one `.nft.json` per route listing every file the tracer reached.
  // The routes that read the pi agent directory follow pi's homedir() call into
  // the whole user profile: on Windows, ~1.15M entries each (`AppData`,
  // `.conda`, every `C:/Program Files/WindowsApps` package), 869MB across five
  // files against a 36.5MB upstream package built on Linux. The routes' real
  // dependencies are ~2,900 node_modules entries in every case.
  //
  // `outputFileTracingExcludes` does not help: Next matches its globs against
  // absolute paths joined onto the project root, and these files live under
  // C:/Users. `next start` reads .next/server directly and never opens a trace,
  // so the traces are kept out of the package instead. Verified by installing
  // the packed tarball and starting it: Ready in 202ms, HTTP 200.
  const files = packageJson.files;
  for (const excluded of ["!.next/**/*.nft.json", "!.next/trace", "!.next/trace-build"]) {
    assert.ok(files.includes(excluded), `package.json files must exclude ${excluded}`);
  }
  // The build output itself still ships: `next start` needs .next/server.
  assert.ok(files.includes(".next"), "the build output still ships");
  assert.ok(!files.some((entry) => /^!\.next$/.test(entry)), "the whole build output is not excluded");
});
