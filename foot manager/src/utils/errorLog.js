/**
 * errorLog.js — in-memory record of recent errors (render errors caught by
 * the error boundaries, reducer actions that threw, uncaught JS errors) so the
 * recovery screen can show and copy them. Listeners are told about errors
 * that need the recovery screen (uncaught errors outside React rendering).
 */
const MAX = 20;
const entries = [];
const listeners = new Set();

const text = (e) => {
  if (!e) return "Unknown error";
  if (typeof e === "string") return e;
  return `${e.name || "Error"}: ${e.message || String(e)}`;
};

/** Record an error. source: "render" | "reducer" | "global" | … */
export function logError(source, error, extra) {
  const entry = {
    source,
    message: text(error),
    stack: String(error?.stack || "").split("\n").slice(0, 12).join("\n"),
    extra: extra == null ? undefined : String(extra).slice(0, 2000),
    at: new Date().toISOString(),
  };
  entries.unshift(entry);
  if (entries.length > MAX) entries.length = MAX;
  try {
    console.warn(`[${source}] ${entry.message}`);
  } catch {
    // logging must never throw
  }
  return entry;
}

export const getErrorLog = () => entries.slice();

/** Plain-text report of an error plus the recent log, for copying/sharing. */
export function errorReport(error, info) {
  const lines = [`Error: ${text(error)}`];
  if (error?.stack) lines.push(String(error.stack).split("\n").slice(0, 15).join("\n"));
  if (info?.componentStack) lines.push("Component stack:" + String(info.componentStack).split("\n").slice(0, 15).join("\n"));
  const recent = entries.slice(0, 8);
  if (recent.length) {
    lines.push("", "Recent errors:");
    recent.forEach((e) => lines.push(`- ${e.at} [${e.source}] ${e.message}${e.extra ? ` (${e.extra})` : ""}`));
  }
  return lines.join("\n");
}

/** Listen for errors that should open the recovery screen. Returns unsubscribe. */
export function onFatalError(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function raiseFatal(error) {
  listeners.forEach((fn) => {
    try {
      fn(error);
    } catch {
      // ignore listener failures
    }
  });
}

let installed = false;
/**
 * Route uncaught JS errors (timers, event handlers, animation callbacks) to
 * the recovery screen instead of the default handler, which closes a release
 * build. In development the default red box is kept as well.
 */
export function installGlobalErrorHandler() {
  if (installed) return;
  installed = true;
  const EU = typeof global !== "undefined" ? global.ErrorUtils : undefined;
  if (!EU?.setGlobalHandler) return;
  const previous = EU.getGlobalHandler?.();
  EU.setGlobalHandler((error, isFatal) => {
    logError(isFatal ? "fatal" : "global", error);
    if (typeof __DEV__ !== "undefined" && __DEV__ && previous) {
      previous(error, isFatal);
      return;
    }
    if (listeners.size) raiseFatal(error);
    else if (previous) previous(error, isFatal);
  });
}

/**
 * Reducer wrapper: an exception in one action is logged and the previous
 * state is kept, so a single bad action can't take the whole app down.
 */
export function safeReducer(reducer) {
  return (state, action) => {
    try {
      return reducer(state, action);
    } catch (e) {
      logError("reducer", e, action?.type);
      return state;
    }
  };
}
