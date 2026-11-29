/**
 * Runs before every test file (`node --import ./test/preload.mjs`), which is the
 * only place that can act early enough: a module reads these variables while it
 * imports, and a test file that imported it can no longer change what it read.
 *
 * pi-web's own process may run with these set — `PI_WEB_IDLE_TIMEOUT_MS=0`
 * disables idle shutdown, which is a sensible way to run the server — and a test
 * process inherits its parent's environment. That made the suite's result depend
 * on how the developer happened to start the app: eleven tests about the idle
 * timer failed only because the shell that started them had turned it off.
 *
 * The variables below change behaviour a test asserts on, so the suite deletes
 * them and each test sets the value it means to test (see
 * `lib/rpc-manager-idle-timeout.test.mjs`, which does exactly that). Behavior a
 * test never asserts on stays inherited.
 */
const BEHAVIOUR_CHANGING_VARIABLES = [
  // Idle shutdown: 0 disables it, a number changes every deadline a test waits for.
  "PI_WEB_IDLE_TIMEOUT_MS",
  // The shutdown deadline after Stop.
  "PI_WEB_SHUTDOWN_DEADLINE_MS",
];

for (const name of BEHAVIOUR_CHANGING_VARIABLES) delete process.env[name];
