import { useEffect, useState } from "react";

// Keeps the screen awake while `active` is true (e.g. a live clock/projector
// view is on screen), using the Screen Wake Lock API. The browser auto-
// releases the lock whenever the tab is hidden (spec behavior), so it must
// be re-requested on visibilitychange — otherwise the very first time
// someone switches tabs and back, the display is no longer held awake.
// `supported` lets callers show a fallback hint on browsers without the API
// (notably older Safari/iOS), where sleep/screensaver must be disabled at
// the OS level instead.
export function useWakeLock(active) {
  const supported = typeof navigator !== "undefined" && "wakeLock" in navigator;
  const [locked, setLocked] = useState(false);

  useEffect(() => {
    if (!supported || !active) return;

    let sentinel = null;
    let cancelled = false;

    async function acquire() {
      try {
        sentinel = await navigator.wakeLock.request("screen");
        if (cancelled) {
          sentinel.release().catch(() => {});
          return;
        }
        setLocked(true);
        sentinel.addEventListener("release", () => setLocked(false));
      } catch {
        // Denied (e.g. low battery) or tab not visible yet — safe to ignore;
        // the visibilitychange handler below will retry once visible.
      }
    }

    function handleVisibilityChange() {
      if (document.visibilityState === "visible" && !sentinel) acquire();
    }

    acquire();
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      if (sentinel) sentinel.release().catch(() => {});
      setLocked(false);
    };
  }, [supported, active]);

  return { supported, locked };
}
