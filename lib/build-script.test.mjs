import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const packageJson = require("../package.json");
const { BUILD_HEAP_MB, heapLimitMb, withHeapLimit } = require("../bin/build.js");

// `npm run build` runs Next's webpack build, whose peak heap is several times
// Node's default limit. The wrapper that raises it is the only reason a plain
// `npm run build` finishes, so both the wiring and the arithmetic are pinned.
test("npm run build goes through the heap-raising wrapper", () => {
  assert.equal(packageJson.scripts.build, "node bin/build.js");
});

test("the build heap limit leaves the default limit behind", () => {
  const defaultLimitMb = 4096;
  const onThisProject = heapLimitMb(32768);
  assert.ok(onThisProject > defaultLimitMb, `${onThisProject} MB is not above the default`);
  assert.ok(onThisProject <= BUILD_HEAP_MB, "never above the recorded working size");
});

test("a machine smaller than the recorded working size gets 60% of its RAM", () => {
  assert.equal(heapLimitMb(16384), 9830);
  // A tiny machine still gets a usable floor rather than a limit below the default.
  assert.equal(heapLimitMb(2048), 4096);
});

test("a heap size the caller already chose is kept", () => {
  assert.equal(withHeapLimit("--max-old-space-size=8192", 20480), "--max-old-space-size=8192");
  assert.equal(withHeapLimit("--max_old_space_size=8192", 20480), "--max_old_space_size=8192");
  assert.equal(withHeapLimit(undefined, 20480), "--max-old-space-size=20480");
  assert.equal(withHeapLimit("--trace-gc", 20480), "--max-old-space-size=20480 --trace-gc");
});
