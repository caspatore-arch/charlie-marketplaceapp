/**
 * Lets the process exit even while a background timer is still scheduled.
 *
 * The backend's dispatchers and sweepers must not keep a script or test run
 * alive. Node's timers have `unref()` for that, but this repo is type-checked
 * with React Native's and the DOM's typings loaded too, where `setInterval`
 * returns a number, and which declaration TypeScript picks changes with
 * package versions. Taking `unknown` here keeps the callers out of that.
 */
export function unrefTimer(handle: unknown): void {
  (handle as { unref?: () => void } | null)?.unref?.();
}
