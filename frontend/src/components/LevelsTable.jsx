import { useLanguage } from "../context/LanguageContext";
import { formatChips } from "../utils/format";

// Read-only — fed directly by the live clockState.levels broadcast (or a
// TournamentHistory's frozen levels snapshot). Mirrors LevelsEditor's
// column set and "now playing" highlight, minus every editing control.
export function LevelsTable({ levels, currentLevelIndex }) {
  const { t, locale } = useLanguage();

  if (!levels || levels.length === 0) {
    return null;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[420px] text-sm">
        <thead>
          <tr className="text-start text-slate-500">
            <th className="px-2 py-1">#</th>
            <th className="px-2 py-1">{t("levels.colSmallBlind")}</th>
            <th className="px-2 py-1">{t("levels.colBigBlind")}</th>
            <th className="px-2 py-1">{t("levels.colAnte")}</th>
            <th className="px-2 py-1">{t("levels.colMinutes")}</th>
            <th className="px-2 py-1">{t("levels.colBreak")}</th>
          </tr>
        </thead>
        <tbody>
          {levels.map((level, index) => {
            const isCurrent = currentLevelIndex === index;
            return (
              <tr
                key={index}
                className={`border-t border-slate-800 ${isCurrent ? "bg-sky-950/50" : ""}`}
              >
                <td className="px-2 py-2 text-slate-300">
                  {index + 1}
                  {isCurrent && (
                    <span className="ms-1 text-xs font-semibold text-sky-400">{t("levels.nowPlaying")}</span>
                  )}
                </td>
                <td className="px-2 py-2 text-slate-300">
                  {level.isBreak ? "—" : formatChips(level.smallBlind, locale)}
                </td>
                <td className="px-2 py-2 text-slate-300">
                  {level.isBreak ? "—" : formatChips(level.bigBlind, locale)}
                </td>
                <td className="px-2 py-2 text-slate-300">
                  {level.isBreak || !level.ante ? "—" : formatChips(level.ante, locale)}
                </td>
                <td className="px-2 py-2 font-semibold text-slate-100">
                  {Math.round(level.durationSeconds / 60)}
                </td>
                <td className="px-2 py-2 text-slate-300">{level.isBreak ? t("clock.break") : "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
