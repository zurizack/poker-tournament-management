import { useEffect, useState } from "react";
import { useLanguage } from "../context/LanguageContext";
import { formatChips } from "../utils/format";

// Mobile-first: 36px tap targets by default, shrinking down on sm+ where a
// mouse pointer makes the extra size unnecessary.
function Counter({ label, value, onIncrement, onDecrement, incrementDisabled, decrementDisabled, hint }) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-900 px-2 py-1 sm:w-auto sm:justify-start sm:gap-1.5 sm:bg-transparent sm:px-0 sm:py-0">
      <span className="text-sm text-slate-400 sm:w-14 sm:text-xs sm:text-slate-500">
        {label}
        {hint && <span className="ms-1 text-slate-600">{hint}</span>}
      </span>
      <div className="flex items-center gap-2 sm:gap-1.5">
        <button
          type="button"
          onClick={onDecrement}
          disabled={value <= 0 || decrementDisabled}
          className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-800 text-base font-bold text-slate-300 hover:bg-slate-700 disabled:opacity-30 sm:h-7 sm:w-7 sm:rounded sm:text-sm"
        >
          −
        </button>
        <span className="w-6 text-center text-base font-semibold text-slate-100 sm:text-sm">{value}</span>
        <button
          type="button"
          onClick={onIncrement}
          disabled={incrementDisabled}
          className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-800 text-base font-bold text-slate-300 hover:bg-slate-700 disabled:opacity-30 sm:h-7 sm:w-7 sm:rounded sm:text-sm"
        >
          +
        </button>
      </div>
    </div>
  );
}

// Read-only — every player gets exactly one buy-in when seated (see
// Tournament.addPlayer) and it can never be incremented afterward; any
// further entry is tracked as a Re-buy instead. Mirrors Counter's layout
// without the +/- controls so the row still lines up with Re-buy/Add-on.
function BuyInBadge({ label, value }) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-900 px-2 py-1 sm:w-auto sm:justify-start sm:gap-1.5 sm:bg-transparent sm:px-0 sm:py-0">
      <span className="text-sm text-slate-400 sm:w-14 sm:text-xs sm:text-slate-500">{label}</span>
      <span className="w-6 text-center text-base font-semibold text-slate-100 sm:text-sm">{value}</span>
    </div>
  );
}

function StartingStackControl({ startingStack, onSetStartingStack }) {
  const { t } = useLanguage();
  const [value, setValue] = useState(startingStack);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    setValue(startingStack);
  }, [startingStack]);

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      await onSetStartingStack(value);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg bg-slate-950 px-3 py-2 text-sm text-slate-400">
      <label htmlFor="startingStack" className="whitespace-nowrap">
        {t("player.chipsPerBuyIn")}
      </label>
      <input
        id="startingStack"
        type="number"
        min="1"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className="w-24 rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-slate-100 outline-none focus:border-emerald-500"
      />
      <button
        type="button"
        onClick={handleSave}
        disabled={saving}
        className="rounded-lg bg-slate-800 px-3 py-2 text-sm font-semibold text-slate-100 hover:bg-slate-700 disabled:opacity-50"
      >
        {saving ? t("common.saving") : t("player.set")}
      </button>
      {error && <span className="text-red-400">{error}</span>}
    </div>
  );
}

export function PlayerManager({
  players,
  playerDirectory,
  startingStack,
  allowRebuys,
  rebuyLimitType,
  maxRebuysPerPlayer,
  rebuyCutoffLevel,
  currentLevelIndex,
  allowAddOn,
  onSetStartingStack,
  onAddPlayer,
  onRemovePlayer,
  onEliminatePlayer,
  onReinstatePlayer,
  onRecordRebuy,
  onUndoRebuy,
  onRecordAddOn,
  onUndoAddOn,
}) {
  const { t, locale } = useLanguage();
  const [namedMode, setNamedMode] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState(null);
  const [search, setSearch] = useState("");
  // Per-player transient toast ({ [playerId]: { type, text } }) so a manager
  // searching for one specific player during a live game gets instant
  // confirmation a re-buy landed, without hunting for a global message.
  const [rebuyFeedback, setRebuyFeedback] = useState({});
  // rebuyCutoffLevel is 1-indexed ("allowed through level X"); currentLevelIndex
  // is 0-indexed — mirrors Tournament.recordRebuy's own check on the backend.
  const rebuyCutoffReached = rebuyCutoffLevel != null && currentLevelIndex >= rebuyCutoffLevel;

  const trimmedSearch = search.trim();
  const filteredPlayers = trimmedSearch
    ? players.filter((player) => player.name.toLowerCase().includes(trimmedSearch.toLowerCase()))
    : players;

  function showRebuyFeedback(playerId, type, text) {
    setRebuyFeedback((prev) => ({ ...prev, [playerId]: { type, text } }));
    setTimeout(() => {
      setRebuyFeedback((prev) => {
        if (prev[playerId]?.text !== text) return prev;
        const next = { ...prev };
        delete next[playerId];
        return next;
      });
    }, 2000);
  }

  async function handleRebuy(player) {
    try {
      await onRecordRebuy(player.id);
      showRebuyFeedback(player.id, "success", t("player.rebuyAdded"));
    } catch (err) {
      showRebuyFeedback(player.id, "error", err.message);
    }
  }

  async function handleUndoRebuy(player) {
    try {
      await onUndoRebuy(player.id);
      showRebuyFeedback(player.id, "success", t("player.rebuyUndone"));
    } catch (err) {
      showRebuyFeedback(player.id, "error", err.message);
    }
  }

  async function handleAddNamed(event) {
    event.preventDefault();
    try {
      await onAddPlayer(name);
      setName("");
      setError(null);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleQuickAdd() {
    try {
      await onAddPlayer();
      setError(null);
    } catch (err) {
      setError(err.message);
    }
  }

  function handleDelete(player) {
    if (window.confirm(t("player.deleteConfirm", { name: player.name }))) {
      onRemovePlayer(player.id);
    }
  }

  function handleEliminate(player) {
    if (window.confirm(t("player.eliminateConfirm", { name: player.name }))) {
      onEliminatePlayer(player.id);
    }
  }

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
      <h2 className="mb-4 text-lg font-semibold text-slate-100">{t("player.heading")}</h2>

      {/* Always visible, not just once the cutoff is actually reached — a
          manager should know the rule going in, not just when it bites. */}
      {rebuyCutoffLevel == null ? (
        <p className="mb-4 text-sm text-slate-500">{t("player.cutoffRuleNone")}</p>
      ) : rebuyCutoffReached ? (
        <p className="mb-4 text-sm font-semibold text-amber-400">
          {t("player.rebuyCutoffReached", { level: rebuyCutoffLevel })}
        </p>
      ) : (
        <p className="mb-4 text-sm text-slate-500">{t("player.cutoffRuleUpcoming", { level: rebuyCutoffLevel })}</p>
      )}

      <StartingStackControl startingStack={startingStack} onSetStartingStack={onSetStartingStack} />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
        <button
          type="button"
          disabled={rebuyCutoffReached}
          onClick={handleQuickAdd}
          className="w-full rounded-lg bg-emerald-600 px-4 py-3 text-base font-bold text-white hover:bg-emerald-500 disabled:opacity-40 sm:w-auto sm:py-2 sm:text-sm sm:font-semibold"
        >
          {t("player.quickAdd")}
        </button>
        <button
          type="button"
          onClick={() => setNamedMode((v) => !v)}
          className="text-sm text-slate-500 hover:text-slate-300"
        >
          {namedMode ? t("player.cancelNamedAdd") : t("player.addWithName")}
        </button>
      </div>

      {namedMode && (
        <form onSubmit={handleAddNamed} className="mb-4 flex gap-2">
          <input
            type="text"
            placeholder={t("player.namePlaceholder")}
            autoFocus
            list="player-directory-options"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-3 text-slate-100 outline-none focus:border-emerald-500 sm:py-2"
          />
          {playerDirectory && playerDirectory.length > 0 && (
            <datalist id="player-directory-options">
              {playerDirectory.map((directoryName) => (
                <option key={directoryName} value={directoryName} />
              ))}
            </datalist>
          )}
          <button
            type="submit"
            disabled={rebuyCutoffReached}
            className="rounded-lg bg-slate-800 px-4 py-3 text-sm font-semibold text-slate-100 hover:bg-slate-700 disabled:opacity-40 sm:py-2"
          >
            {t("common.add")}
          </button>
        </form>
      )}

      {error && <p className="mb-3 text-sm text-red-400">{error}</p>}

      {players.length > 0 && (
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
            placeholder={t("player.searchPlaceholder")}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-3 pe-10 text-slate-100 outline-none focus:border-emerald-500 sm:py-2"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              title={t("player.clearSearch")}
              aria-label={t("player.clearSearch")}
              className="absolute inset-y-0 end-0 flex w-10 items-center justify-center text-slate-500 hover:text-slate-200"
            >
              ✕
            </button>
          )}
        </div>
      )}

      {players.length === 0 ? (
        <p className="text-sm text-slate-500">{t("player.noneYet")}</p>
      ) : filteredPlayers.length === 0 ? (
        <p className="text-sm text-slate-500">{t("player.noMatches", { query: trimmedSearch })}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {filteredPlayers.map((player) => {
            const isOut = player.status === "eliminated";
            return (
              <li
                key={player.id}
                className={`flex flex-col gap-3 rounded-lg border px-4 py-3 ${
                  isOut ? "border-slate-800 bg-slate-950/50 opacity-60" : "border-slate-800 bg-slate-950"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className={`font-semibold ${isOut ? "text-slate-500 line-through" : "text-slate-100"}`}>
                      {player.name}
                    </span>
                    {isOut && (
                      <span className="rounded-full bg-red-900/60 px-2 py-0.5 text-xs font-semibold uppercase text-red-300">
                        {t("player.eliminatedBadge")}
                      </span>
                    )}
                  </div>
                  <span className="text-xs text-slate-500">
                    {t("player.stackApprox", {
                      amount: formatChips((player.buyIns + player.rebuys + player.addOns) * startingStack, locale),
                    })}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-row sm:items-center sm:gap-4">
                  <BuyInBadge label={t("player.buyIn")} value={player.buyIns} />
                  {allowRebuys && (
                    <Counter
                      label={t("player.rebuy")}
                      value={player.rebuys}
                      hint={rebuyLimitType === "limited" ? `/${maxRebuysPerPlayer}` : null}
                      incrementDisabled={
                        (rebuyLimitType === "limited" && player.rebuys >= maxRebuysPerPlayer) || rebuyCutoffReached
                      }
                      decrementDisabled={rebuyCutoffReached}
                      onIncrement={() => handleRebuy(player)}
                      onDecrement={() => handleUndoRebuy(player)}
                    />
                  )}
                  {allowAddOn && (
                    <Counter
                      label={t("player.addOn")}
                      value={player.addOns}
                      onIncrement={() => onRecordAddOn(player.id)}
                      onDecrement={() => onUndoAddOn(player.id)}
                    />
                  )}
                </div>

                {rebuyFeedback[player.id] && (
                  <p
                    className={`text-xs font-semibold ${
                      rebuyFeedback[player.id].type === "error" ? "text-red-400" : "text-emerald-400"
                    }`}
                  >
                    {rebuyFeedback[player.id].text}
                  </p>
                )}

                <div className="grid grid-cols-2 gap-2 sm:flex sm:w-auto">
                  {isOut ? (
                    <button
                      type="button"
                      onClick={() => onReinstatePlayer(player.id)}
                      className="rounded-lg bg-slate-800 px-3 py-2.5 text-sm font-semibold text-emerald-400 hover:bg-slate-700 sm:py-1.5"
                    >
                      {t("player.reinstate")}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleEliminate(player)}
                      className="rounded-lg bg-slate-800 px-3 py-2.5 text-sm font-semibold text-amber-400 hover:bg-slate-700 sm:py-1.5"
                    >
                      {t("player.eliminate")}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDelete(player)}
                    className="rounded-lg bg-slate-800 px-3 py-2.5 text-sm font-semibold text-red-400 hover:bg-slate-700 sm:py-1.5"
                  >
                    {t("common.delete")}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
