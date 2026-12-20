import { useEffect, useRef, useState } from "react";

const TICK_MS = 250;

// The server pushes a fresh `remainingMs` roughly once a second via
// "tournament:state" broadcasts; rendering that value directly makes the
// displayed countdown visibly freeze for the whole gap whenever a broadcast
// is late or missed (a brief Socket.IO drop, a throttled background tab).
// This anchors the last-received (remainingMs, status) pair to a monotonic
// clock reading and interpolates locally between broadcasts, so the display
// keeps ticking smoothly. Every new broadcast resets the anchor, so it can
// never drift more than one broadcast interval out of sync with the server.
export function useAnchoredRemainingMs(status, remainingMs) {
  const anchorRef = useRef({ remainingMs, capturedAt: performance.now() });
  const [displayMs, setDisplayMs] = useState(remainingMs);

  useEffect(() => {
    anchorRef.current = { remainingMs, capturedAt: performance.now() };
    setDisplayMs(remainingMs);
  }, [remainingMs, status]);

  useEffect(() => {
    if (status !== "running") return;
    const id = setInterval(() => {
      const { remainingMs: anchoredMs, capturedAt } = anchorRef.current;
      setDisplayMs(Math.max(0, anchoredMs - (performance.now() - capturedAt)));
    }, TICK_MS);
    return () => clearInterval(id);
  }, [status]);

  return displayMs;
}
