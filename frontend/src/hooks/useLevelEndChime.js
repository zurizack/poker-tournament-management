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

// A brickwall-ish limiter sitting between every tone and the speakers —
// lets each pulse be driven hard (loud, cuts through music/room noise)
// without the summed dual-oscillator signal clipping/distorting. One
// instance per AudioContext, created lazily alongside it.
let sharedCompressor;
function getLimiter(ctx) {
  if (sharedCompressor !== undefined) return sharedCompressor;
  try {
    const compressor = ctx.createDynamicsCompressor();
    const now = ctx.currentTime;
    compressor.threshold.setValueAtTime(-20, now);
    compressor.knee.setValueAtTime(10, now);
    compressor.ratio.setValueAtTime(16, now);
    compressor.attack.setValueAtTime(0.001, now);
    compressor.release.setValueAtTime(0.2, now);
    compressor.connect(ctx.destination);
    sharedCompressor = compressor;
  } catch {
    sharedCompressor = null;
  }
  return sharedCompressor;
}

// One tone = two oscillators of the same type/frequency, detuned a few cents
// apart and summed into one gain envelope — the slight beat between them is
// what makes a synthesized tone read as "thick/loud" instead of a thin sine
// beep. `freq` may itself be a [from, to] pair for a rising sweep.
function scheduleTone(ctx, destination, { startTime, duration, freq, type, peakGain, detuneCents = 10 }) {
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, startTime);
  gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.012);
  gain.gain.setValueAtTime(peakGain, Math.max(startTime + 0.012, startTime + duration - 0.05));
  gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
  gain.connect(destination);

  const [fromFreq, toFreq] = Array.isArray(freq) ? freq : [freq, freq];
  for (const sign of [-1, 1]) {
    const oscillator = ctx.createOscillator();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(fromFreq, startTime);
    if (toFreq !== fromFreq) {
      oscillator.frequency.exponentialRampToValueAtTime(toFreq, startTime + duration * 0.85);
    }
    oscillator.detune.setValueAtTime(sign * detuneCents, startTime);
    oscillator.connect(gain);
    oscillator.start(startTime);
    oscillator.stop(startTime + duration + 0.05);
  }
}

// Seconds 3 and 2: a sharp, punchy warning pulse — square wave (buzzier/
// louder-reading than a sine) in the low-mid range so it sits above music.
function scheduleWarningPulse(ctx, destination, startTime) {
  scheduleTone(ctx, destination, {
    startTime,
    duration: 0.16,
    freq: 330,
    type: "square",
    peakGain: 0.8,
    detuneCents: 12,
  });
}

// The final second: a longer, deeper, rising two-tone buzzer (220Hz sweeping
// up to 440Hz) — deliberately more dramatic than the 3/2 pulses so a level
// ending is unmistakable even over background noise.
function scheduleFinalBuzzer(ctx, destination, startTime) {
  scheduleTone(ctx, destination, {
    startTime,
    duration: 0.55,
    freq: [220, 440],
    type: "sawtooth",
    peakGain: 0.85,
    detuneCents: 10,
  });
}

function withAudioContext(fn) {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    fn(ctx, getLimiter(ctx) || ctx.destination);
  } catch {
    // Never let a synthesis hiccup break the clock itself.
  }
}

function playWarningPulse() {
  withAudioContext((ctx, destination) => scheduleWarningPulse(ctx, destination, ctx.currentTime));
}

function playFinalBuzzer() {
  withAudioContext((ctx, destination) => scheduleFinalBuzzer(ctx, destination, ctx.currentTime));
}

// Plays the full 3-2-1 sequence back-to-back (compressed into ~1.3s) so a
// tournament director can hear and calibrate real playback volume — on the
// actual sound system, before players are in the room — without waiting
// for a live level to end. The click itself also serves as the user
// gesture needed to unlock a suspended AudioContext.
export function playTestSound() {
  unlockAudio();
  withAudioContext((ctx, destination) => {
    const now = ctx.currentTime;
    scheduleWarningPulse(ctx, destination, now);
    scheduleWarningPulse(ctx, destination, now + 0.35);
    scheduleFinalBuzzer(ctx, destination, now + 0.7);
  });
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
//
// Returns `audioUnlocked`: browsers start every AudioContext "suspended" and
// only allow resuming it from inside a user-gesture handler (click/tap/key).
// On a manager's phone that's never an issue — starting/pausing the clock is
// itself a gesture, so audio unlocks the moment they touch the controls. A
// read-only projector/PlayerView tab that nobody ever taps has no such
// gesture, so its AudioContext can stay suspended for the entire tournament
// and every scheduled tone silently produces no sound. Callers use this flag
// to surface a one-time "tap to enable sound" prompt instead of failing
// silently.
export function useLevelEndChime({ status, remainingMs, levelKey, muted }) {
  const lastBeepRef = useRef(null);
  const [audioUnlocked, setAudioUnlocked] = useState(() => {
    const ctx = getAudioContext();
    return ctx ? ctx.state === "running" : true;
  });

  useEffect(() => {
    const ctx = getAudioContext();
    if (!ctx) return;
    function handleStateChange() {
      setAudioUnlocked(ctx.state === "running");
    }
    ctx.addEventListener("statechange", handleStateChange);
    handleStateChange();
    return () => ctx.removeEventListener("statechange", handleStateChange);
  }, []);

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
    if (secondsLeft === 1) {
      playFinalBuzzer();
    } else {
      playWarningPulse();
    }
  }, [muted, status, remainingMs]);

  return { audioUnlocked };
}
