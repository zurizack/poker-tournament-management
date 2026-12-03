import { useCallback, useEffect, useRef, useState } from "react";

const MUTE_STORAGE_KEY = "clockSoundMuted";

function getAudioContextCtor() {
  if (typeof window === "undefined") return null;
  return window.AudioContext || window.webkitAudioContext || null;
}

// One AudioContext per tab, created lazily on first real use rather than at
// module load — avoids tripping autoplay restrictions and stays a no-op in
// environments (SSR, older browsers, some test runners) without the API.
let sharedContext;
function getAudioContext() {
  if (sharedContext !== undefined) return sharedContext;
  const Ctor = getAudioContextCtor();
  try {
    sharedContext = Ctor ? new Ctor() : null;
  } catch {
    sharedContext = null;
  }
  return sharedContext;
}

// Browsers only allow resuming a suspended AudioContext from inside a
// user-gesture callback (click/keydown/touch), never on a timer — called
// both from the mute toggle itself and from a generic first-gesture
// listener below, since the player view has no Start/Resume button of its
// own to hang this off of.
function unlockAudio() {
  const ctx = getAudioContext();
  if (ctx && ctx.state === "suspended") {
    ctx.resume().catch(() => {});
  }
}

// Synthesizes one short, clean "tin" chime — a sine tone with a fast attack
// and quick exponential decay — so no audio file or backend asset is needed.
function playTin() {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(1046.5, now);
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.25, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    oscillator.connect(gain);
    gain.connect(ctx.destination);
    oscillator.start(now);
    oscillator.stop(now + 0.2);
  } catch {
    // Never let a synthesis hiccup break the clock itself.
  }
}

// Persisted mute preference for the countdown chime — one browser/device's
// setting (same idea as a TV remote's mute button), so a muted display
// stays muted across refreshes/reconnects.
export function useSoundMuted() {
  const [muted, setMuted] = useState(() => {
    try {
      return localStorage.getItem(MUTE_STORAGE_KEY) === "1";
    } catch {
      return false;
    }
  });

  const toggleMuted = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(MUTE_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // Private browsing / storage disabled — toggle still works for this
        // session, it just won't persist.
      }
      return next;
    });
    // The toggle click is itself a reliable user gesture to unlock audio on.
    unlockAudio();
  }, []);

  return [muted, toggleMuted];
}

// Beeps on the last 3 seconds of a running level (3, 2, 1) — never while
// paused/idle/ended, and never twice for the same second (including across
// a pause/resume that lands back on a second already beeped). `levelKey`
// should change whenever the current level changes, so a new level always
// gets its own fresh 3-2-1 countdown.
export function useLevelEndChime({ status, remainingMs, levelKey, muted }) {
  const lastBeepRef = useRef(null);

  useEffect(() => {
    function handleGesture() {
      unlockAudio();
    }
    window.addEventListener("pointerdown", handleGesture);
    window.addEventListener("keydown", handleGesture);
    return () => {
      window.removeEventListener("pointerdown", handleGesture);
      window.removeEventListener("keydown", handleGesture);
    };
  }, []);

  useEffect(() => {
    lastBeepRef.current = null;
  }, [levelKey]);

  useEffect(() => {
    if (muted || status !== "running") return;
    const secondsLeft = Math.ceil(remainingMs / 1000);
    if (secondsLeft < 1 || secondsLeft > 3) return;
    if (lastBeepRef.current === secondsLeft) return;
    lastBeepRef.current = secondsLeft;
    playTin();
  }, [muted, status, remainingMs]);
}
