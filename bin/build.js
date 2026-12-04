/* eslint-disable @typescript-eslint/no-require-imports */
"use strict";

// `npm run build` runs Next's webpack production build, which peaks far above
// Node's default old-space limit (~4 GB on a 64-bit machine) and dies with
// "FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of
// memory" about four minutes in. FORK.md carries the measurements: 8 GB is
// still too little, 20 GB completes. Raising the limit has to happen before
// Node starts, so the wrapper raises it for the child process here instead of
// asking whoever builds to remember NODE_OPTIONS.

const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");

// The size FORK.md records as sufficient for a full build.
const BUILD_HEAP_MB = 20480;

const OLD_SPACE_FLAG = /--max[-_]old[-_]space[-_]size/;

function systemMemoryMb() {
  return Math.floor(os.totalmem() / (1024 * 1024));
}

// V8 only commits what it needs, so a limit above the machine's RAM costs
// nothing; but asking for more than the RAM invites the OS to swap, so stay
// under 60% of it on smaller machines.
function heapLimitMb(totalMb = systemMemoryMb()) {
  return Math.min(BUILD_HEAP_MB, Math.max(4096, Math.floor(totalMb * 0.6)));
}

// A caller who already chose a heap size keeps it.
function withHeapLimit(nodeOptions, limitMb) {
  const options = (nodeOptions ?? "").trim();
  if (OLD_SPACE_FLAG.test(options)) return options;
  const flag = `--max-old-space-size=${limitMb}`;
  return options ? `${flag} ${options}` : flag;
}

function nextBinPath() {
  try {
    return require.resolve("next/dist/bin/next");
  } catch {
    const nextPkg = require.resolve("next/package.json");
    return path.join(path.dirname(nextPkg), "dist", "bin", "next");
  }
}

function build(args = process.argv.slice(2), env = process.env) {
  const limitMb = heapLimitMb();
  const nextArgs = [nextBinPath(), "build", "--webpack", ...args];

  console.log(`Building with a ${Math.round(limitMb / 1024)} GB V8 heap limit.`);

  const child = spawn(process.execPath, nextArgs, {
    stdio: "inherit",
    env: { ...env, NODE_OPTIONS: withHeapLimit(env.NODE_OPTIONS, limitMb) },
  });

  child.on("error", (error) => {
    console.error(error);
    process.exit(1);
  });

  // Mirror the child's outcome: a signal (Ctrl-C) is reported the way the shell
  // running npm expects, so the wrapper never reports success it didn't have.
  child.on("exit", (code, signal) => {
    if (signal) {
      process.kill(process.pid, signal);
      return;
    }
    process.exit(code ?? 1);
  });
}

module.exports = { BUILD_HEAP_MB, build, heapLimitMb, withHeapLimit };

if (require.main === module) build();
