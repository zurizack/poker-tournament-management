import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../context/LanguageContext";
import { api } from "../../lib/api";
import { MirroredGlyph } from "../../components/MirroredGlyph";
import { formatDuration, formatDateTime } from "../../utils/format";

export function HistoryPage() {
  const { token } = useAuth();
  const { t, locale } = useLanguage();
  const navigate = useNavigate();
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState("");

  useEffect(() => {
    api
      .listHistory(token)
      .then((data) => setHistory(data.history))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [token]);

  const trimmedSearch = search.trim();
  const filteredHistory = trimmedSearch
    ? history.filter((h) => (h.name || "").toLowerCase().includes(trimmedSearch.toLowerCase()))
    : history;

  async function handleDelete(entry) {
    if (!window.confirm(t("history.removeConfirm", { name: entry.name || t("common.unnamedTournament") }))) return;
    setError(null);
    try {
      await api.deleteHistory(token, entry.historyId);
      setHistory((prev) => prev.filter((h) => h.historyId !== entry.historyId));
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="min-h-screen bg-slate-950 px-6 py-10 text-slate-100">
      <div className="mx-auto max-w-4xl">
        <Link to="/manager" className="text-sm text-slate-500 hover:text-slate-300">
          <MirroredGlyph>←</MirroredGlyph> {t("nav.dashboard")}
        </Link>
        <h1 className="mb-6 mt-2 text-2xl font-bold">{t("nav.history")}</h1>

        {error && <p className="mb-4 text-sm text-red-400">{error}</p>}

        {!loading && history.length > 0 && (
          <div className="relative mb-4">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape" && search) {
                  e.stopPropagation();
                  setSearch("");
                }
              }}
              placeholder={t("history.searchPlaceholder")}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-3 pe-10 text-slate-100 outline-none focus:border-emerald-500 sm:py-2"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                title={t("history.clearSearch")}
                aria-label={t("history.clearSearch")}
                className="absolute inset-y-0 end-0 flex w-10 items-center justify-center text-slate-500 hover:text-slate-200"
              >
                ✕
              </button>
            )}
          </div>
        )}

        {loading ? (
          <p className="text-center text-slate-500">{t("history.loading")}</p>
        ) : history.length === 0 ? (
          <p className="text-sm text-slate-500">{t("history.noneYet")}</p>
        ) : filteredHistory.length === 0 ? (
          <p className="text-sm text-slate-500">{t("history.noMatches", { query: trimmedSearch })}</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {filteredHistory.map((h) => (
              <li
                key={h.historyId}
                className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-5 py-4 hover:border-emerald-600"
              >
                <button
                  type="button"
                  onClick={() => navigate(`/manager/history/${h.historyId}`)}
                  className="flex flex-1 items-center justify-between gap-3 text-start"
                >
                  <div>
                    <div className="text-lg font-semibold text-slate-100">
                      {h.name || t("common.unnamedTournament")}
                    </div>
                    <div className="text-sm text-slate-500">{formatDateTime(h.endedAt, locale)}</div>
                    <div className="text-sm text-slate-500">
                      {t("history.playedSuffix", { duration: formatDuration(h.activeDurationMs, t) })} ·{" "}
                      {h.uniquePlayers} {h.uniquePlayers === 1 ? t("common.player") : t("common.playersPlural")} ·{" "}
                      {t("history.finalLevel", { level: h.finalLevelIndex + 1 })}
                    </div>
                  </div>
                  <span className="text-slate-500">
                    {t("history.viewReport")} <MirroredGlyph>→</MirroredGlyph>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(h)}
                  className="rounded-lg bg-slate-800 px-3 py-2 text-sm font-semibold text-red-400 hover:bg-slate-700"
                >
                  {t("common.delete")}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
