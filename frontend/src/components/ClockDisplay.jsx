import { useEffect, useState } from "react";
import { useLanguage } from "../context/LanguageContext";
import { formatChips, formatClock } from "../utils/format";
import { PrizePayoutTable } from "./PrizePayoutTable";
import { LevelsTable } from "./LevelsTable";
import { playTestSound, useLevelEndChime, useSoundMuted } from "../hooks/useLevelEndChime";
import { useAnchoredRemainingMs } from "../hooks/useAnchoredRemainingMs";

function BlindPair({ currentLevel, compact }) {
  const { t, locale } = useLanguage();

  if (currentLevel.isBreak) {
    return (
      <div
        className={`font-bold uppercase tracking-wide text-amber-400 ${
          compact ? "text-4xl" : "text-[clamp(2.5rem,13vw,6rem)]"
        }`}
      >
        {t("clock.break")}
      </div>
    );
  }

  return (
    // dir="ltr" pinned: small/big blind order is numeric data, not prose —
    // a flex row's child order reverses under the page's RTL direction,
    // which would otherwise visually swap small and big blind on screen.
    <div
      dir="ltr"
      className={`flex items-baseline justify-center ${compact ? "gap-3" : "gap-3 sm:gap-6 md:gap-10"}`}
    >
      <span
        className={`font-bold tabular-nums text-white ${compact ? "text-4xl" : "text-[clamp(2.5rem,13vw,6rem)]"}`}
      >
        {formatChips(currentLevel.smallBlind, locale)}
      </span>
      <span className={`font-light text-slate-500 ${compact ? "text-2xl" : "text-[clamp(1.5rem,7vw,3.5rem)]"}`}>
        /
      </span>
      <span
        className={`font-bold tabular-nums text-white ${compact ? "text-4xl" : "text-[clamp(2.5rem,13vw,6rem)]"}`}
      >
        {formatChips(currentLevel.bigBlind, locale)}
      </span>
    </div>
  );
}

function NextLevelPreview({ nextLevel }) {
  const { t, locale } = useLanguage();

  if (!nextLevel) {
    return <span className="text-slate-400">{t("clock.finalLevel")}</span>;
  }

  if (nextLevel.isBreak) {
    return <span className="text-amber-400">{t("clock.break")}</span>;
  }

  return (
    <span className="text-slate-200">
      {formatChips(nextLevel.smallBlind, locale)} / {formatChips(nextLevel.bigBlind, locale)}
      {nextLevel.ante > 0 && (
        <span className="text-slate-400"> ({t("clock.ante").toLowerCase()} {formatChips(nextLevel.ante, locale)})</span>
      )}
    </span>
  );
}

// Mirrors backend's DEFAULT_CLOCK_DISPLAY_SETTINGS (tournament.js) — a
// fallback for the brief window before the first socket state arrives, or
// for any caller that doesn't pass clockDisplaySettings at all.
const DEFAULT_CLOCK_DISPLAY_SETTINGS = {
  showPlayerCount: true,
  showEntriesCount: true,
  showRebuysCount: true,
  showAddOnsCount: true,
  showAvgStack: true,
  showFirstPlacePrize: true,
  showNextLevel: true,
  showPrizesButton: true,
  showLevelsButton: true,
};

// `clockState` is the clock sub-object from a tournament snapshot
// ({ status, currentLevel, nextLevel, remainingMs, totalLevels }).
// `totals` (playerCount, totalRebuys, totalAddOns, averageStack, ...) is
// optional — pass it on the player view; omit it for a compact manager-side
// preview. Font sizes use clamp() so the display scales smoothly between a
// phone held at arm's length and a desktop monitor, rather than jumping at
// fixed breakpoints. `clockDisplaySettings` toggles are applied identically
// regardless of `compact`, since the manager's embedded preview is meant to
// be a live WYSIWYG of what players see.
export function ClockDisplay({
  clockState,
  totals,
  prize,
  allowAddOn = true,
  allowRebuys,
  rebuyCutoffLevel,
  clockDisplaySettings,
  compact = false,
}) {
  const { t, locale } = useLanguage();
  const { status, currentLevel, nextLevel, remainingMs, totalLevels } = clockState;
  const isPaused = status === "paused";
  const displayRemainingMs = useAnchoredRemainingMs(status, remainingMs);
  const [showPrizes, setShowPrizes] = useState(false);
  const [showLevels, setShowLevels] = useState(false);
  const settings = { ...DEFAULT_CLOCK_DISPLAY_SETTINGS, ...clockDisplaySettings };
  // Safe fallback: hide anything prize-related (the stats-bar tile, the
  // toggle button) rather than show a broken "$NaN" or an empty modal,
  // until the server has actually computed at least one paid place.
  const hasPrizes = Boolean(prize && prize.paidPlaces > 0 && prize.payouts?.length > 0);
  const firstPlace = hasPrizes ? prize.payouts[0] : null;

  const [soundMuted, toggleSoundMuted] = useSoundMuted();
  const { audioUnlocked } = useLevelEndChime({
    status,
    remainingMs,
    levelKey: clockState.currentLevelIndex,
    muted: soundMuted,
  });
  const showEnableSoundPrompt = !soundMuted && !audioUnlocked;

  useEffect(() => {
    if (!showPrizes && !showLevels) return;
    function handleKeyDown(event) {
      if (event.key === "Escape") {
        setShowPrizes(false);
        setShowLevels(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showPrizes, showLevels]);

  return (
    <div
      className={`flex w-full flex-1 flex-col items-center justify-center overflow-hidden bg-slate-950 text-center ${
        compact ? "gap-3 px-4 py-6" : "gap-5 px-3 py-6 sm:gap-8 sm:px-6 sm:py-10"
      }`}
    >
      <div className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-400 sm:text-lg md:text-xl">
        {t("clock.level")} {currentLevel.level} <span className="text-slate-600">/ {totalLevels}</span>
      </div>

      <BlindPair currentLevel={currentLevel} compact={compact} />

      {!currentLevel.isBreak && currentLevel.ante > 0 && (
        <div className={`font-medium text-slate-400 ${compact ? "text-lg" : "text-[clamp(1.1rem,4vw,1.75rem)]"}`}>
          {t("clock.ante")} <span className="text-slate-200">{formatChips(currentLevel.ante, locale)}</span>
        </div>
      )}

      <div
        className={`font-mono font-extrabold tabular-nums ${
          compact ? "text-6xl" : "text-[clamp(4rem,24vw,10rem)]"
        } ${isPaused ? "text-slate-500" : "text-emerald-400"}`}
      >
        {formatClock(displayRemainingMs)}
      </div>

      {showEnableSoundPrompt && (
        <button
          type="button"
          onClick={playTestSound}
          className="rounded-full bg-amber-950 px-4 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-900 sm:text-sm"
        >
          {t("clock.enableSoundPrompt")}
        </button>
      )}

      {isPaused && (
        <div className="text-base font-semibold uppercase tracking-widest text-slate-500 sm:text-xl">
          {t("clock.paused")}
        </div>
      )}

      {settings.showNextLevel && (
        <div className="text-base text-slate-400 sm:text-xl">
          {t("clock.next")} <NextLevelPreview nextLevel={nextLevel} />
        </div>
      )}

      {totals && (
        <div className="grid w-full max-w-md grid-cols-2 gap-3 text-sm text-slate-400 sm:flex sm:max-w-none sm:flex-wrap sm:justify-center sm:gap-8 sm:text-lg">
          {settings.showPlayerCount && (
            <div className="rounded-lg bg-slate-900/60 py-2 sm:bg-transparent sm:py-0">
              {t("clock.players")}{" "}
              <span className="font-semibold text-slate-100">
                {totals.activePlayerCount}/{totals.playerCount}
              </span>
            </div>
          )}
          {settings.showEntriesCount && (
            <div className="rounded-lg bg-slate-900/60 py-2 sm:bg-transparent sm:py-0">
              {t("clock.entries")}{" "}
              <span className="font-semibold text-slate-100">{totals.totalBuyIns}</span>
            </div>
          )}
          {settings.showAvgStack && (
            <div className="rounded-lg bg-slate-900/60 py-2 sm:bg-transparent sm:py-0">
              {t("clock.avgStack")}{" "}
              <span className="font-semibold text-slate-100">{formatChips(totals.averageStack, locale)}</span>
            </div>
          )}
          {settings.showRebuysCount && (
            <div className="rounded-lg bg-slate-900/60 py-2 sm:bg-transparent sm:py-0">
              {t("clock.rebuys")} <span className="font-semibold text-slate-100">{totals.totalRebuys}</span>
            </div>
          )}
          {allowAddOn && settings.showAddOnsCount && (
            <div className="rounded-lg bg-slate-900/60 py-2 sm:bg-transparent sm:py-0">
              {t("clock.addOns")} <span className="font-semibold text-slate-100">{totals.totalAddOns}</span>
            </div>
          )}
          {hasPrizes && settings.showFirstPlacePrize && (
            <div className="rounded-lg bg-slate-900/60 py-2 sm:bg-transparent sm:py-0">
              {t("clock.firstPlacePrize")}{" "}
              <span className="font-semibold text-amber-400">{formatChips(firstPlace.amount, locale)}</span>
            </div>
          )}
        </div>
      )}

      {allowRebuys && (
        <div
          className={`text-xs sm:text-sm ${
            rebuyCutoffLevel != null && clockState.currentLevelIndex >= rebuyCutoffLevel
              ? "font-semibold text-amber-400"
              : "text-slate-500"
          }`}
        >
          {rebuyCutoffLevel == null
            ? t("player.cutoffRuleNone")
            : clockState.currentLevelIndex >= rebuyCutoffLevel
              ? t("player.rebuyCutoffReached", { level: rebuyCutoffLevel })
              : t("player.cutoffRuleUpcoming", { level: rebuyCutoffLevel })}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-center gap-3">
        {settings.showLevelsButton && (
          <button
            type="button"
            onClick={() => setShowLevels(true)}
            className="rounded-lg bg-slate-900/60 px-5 py-2.5 text-sm font-semibold text-sky-400 hover:bg-slate-800 sm:text-base"
          >
            {t("clock.levelsButton")}
          </button>
        )}

        {hasPrizes && settings.showPrizesButton && (
          <button
            type="button"
            onClick={() => setShowPrizes(true)}
            className="rounded-lg bg-slate-900/60 px-5 py-2.5 text-sm font-semibold text-amber-400 hover:bg-slate-800 sm:text-base"
          >
            {t("clock.prizesButton")}
          </button>
        )}

        <button
          type="button"
          onClick={toggleSoundMuted}
          className="rounded-lg bg-slate-900/60 px-5 py-2.5 text-sm font-semibold text-slate-300 hover:bg-slate-800 sm:text-base"
        >
          {soundMuted ? t("clock.unmuteSound") : t("clock.muteSound")}
        </button>

        <button
          type="button"
          onClick={playTestSound}
          className="rounded-lg bg-slate-900/60 px-5 py-2.5 text-sm font-semibold text-slate-300 hover:bg-slate-800 sm:text-base"
        >
          {t("clock.testSound")}
        </button>
      </div>

      {showPrizes && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4"
          onClick={() => setShowPrizes(false)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-slate-800 bg-slate-900 p-5 text-start"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-slate-100">{t("prize.heading")}</h2>
              <button
                type="button"
                onClick={() => setShowPrizes(false)}
                className="text-slate-500 hover:text-slate-200"
              >
                ✕
              </button>
            </div>
            <PrizePayoutTable prize={prize} />
          </div>
        </div>
      )}

      {showLevels && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4"
          onClick={() => setShowLevels(false)}
        >
          <div
            className="max-h-[80vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-800 bg-slate-900 p-5 text-start"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-slate-100">{t("setup.blindStructure")}</h2>
              <button
                type="button"
                onClick={() => setShowLevels(false)}
                className="text-slate-500 hover:text-slate-200"
              >
                ✕
              </button>
            </div>
            <LevelsTable levels={clockState.levels} currentLevelIndex={clockState.currentLevelIndex} />
          </div>
        </div>
      )}
    </div>
  );
}
