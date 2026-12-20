import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../context/LanguageContext";
import { useTournamentSocket } from "../../hooks/useTournamentSocket";
import { useWakeLock } from "../../hooks/useWakeLock";
import { ClockDisplay } from "../../components/ClockDisplay";
import { ControlPanel } from "../../components/ControlPanel";
import { PlayerManager } from "../../components/PlayerManager";
import { AdminManager } from "../../components/AdminManager";
import { LevelsEditor } from "../../components/LevelsEditor";
import { PrizeConfigEditor } from "../../components/PrizeConfigEditor";
import { PrizePayoutTable } from "../../components/PrizePayoutTable";
import { RebuyPriceEditor } from "../../components/RebuyPriceEditor";
import { MirroredGlyph } from "../../components/MirroredGlyph";
import { LanguageToggle } from "../../components/LanguageToggle";
import { api } from "../../lib/api";
import { formatChips } from "../../utils/format";

function TabBar({ activeTab, onChange }) {
  const { t } = useLanguage();
  const tabs = [
    { id: "clock", label: t("live.tabClock") },
    { id: "players", label: t("live.tabPlayers") },
    { id: "structure", label: t("setup.blindStructure") },
    { id: "prize", label: t("live.tabPrize") },
    { id: "settings", label: t("live.tabSettings") },
  ];

  return (
    <div className="flex gap-1 border-b border-slate-800 px-4 sm:px-6">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          onClick={() => onChange(tab.id)}
          className={`-mb-px border-b-2 px-3 py-3 text-sm font-semibold transition-colors ${
            activeTab === tab.id
              ? "border-emerald-500 text-emerald-400"
              : "border-transparent text-slate-500 hover:text-slate-300"
          }`}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

// One-click ad-hoc break — the common case of requirement #2 ("trigger an
// immediate/ad-hoc break when needed") without leaving the Clock tab. Just
// a thin wrapper around the same manager:insertLevel action the full
// Structure tab's editor uses, always targeting "right after whatever level
// is currently playing" (currentLevelIndex + 1) with a manager-chosen length.
function QuickBreakWidget({ state, sendManagerAction }) {
  const { t } = useLanguage();
  const [minutes, setMinutes] = useState(10);
  const [inserting, setInserting] = useState(false);
  const [message, setMessage] = useState(null);

  async function handleInsert() {
    setInserting(true);
    setMessage(null);
    try {
      await sendManagerAction("manager:insertLevel", {
        index: state.clock.currentLevelIndex + 1,
        level: {
          smallBlind: 0,
          bigBlind: 0,
          ante: 0,
          durationSeconds: Math.max(1, Number(minutes) || 1) * 60,
          isBreak: true,
        },
      });
      setMessage({ type: "success", text: t("live.quickBreakAdded") });
    } catch (err) {
      setMessage({ type: "error", text: err.message });
    } finally {
      setInserting(false);
    }
  }

  return (
    <div className="mb-6 flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
      <span className="text-sm font-semibold text-slate-200">{t("live.quickBreakHeading")}</span>
      <input
        type="number"
        min="1"
        value={minutes}
        onChange={(e) => setMinutes(e.target.value)}
        className="w-20 rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-slate-100"
      />
      <span className="text-sm text-slate-500">{t("live.quickBreakMinutes")}</span>
      <button
        type="button"
        disabled={inserting}
        onClick={handleInsert}
        className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-500 disabled:opacity-50"
      >
        {inserting ? t("common.saving") : t("live.quickBreakButton")}
      </button>
      {message && (
        <span className={`text-sm ${message.type === "error" ? "text-red-400" : "text-emerald-400"}`}>
          {message.text}
        </span>
      )}
    </div>
  );
}

// Every element a manager can hide from the player clock screen — same
// list and order as DEFAULT_CLOCK_DISPLAY_SETTINGS on the backend
// (tournament.js). Each toggle sends only its own key, so a flip never
// clobbers a concurrent change from another manager tab.
const CLOCK_DISPLAY_TOGGLES = [
  { key: "showPlayerCount", labelKey: "clockSettings.playerCount" },
  { key: "showEntriesCount", labelKey: "clockSettings.entriesCount" },
  { key: "showRebuysCount", labelKey: "clockSettings.rebuysCount" },
  { key: "showAddOnsCount", labelKey: "clockSettings.addOnsCount" },
  { key: "showAvgStack", labelKey: "clockSettings.avgStack" },
  { key: "showFirstPlacePrize", labelKey: "clockSettings.firstPlacePrize" },
  { key: "showNextLevel", labelKey: "clockSettings.nextLevel" },
  { key: "showPrizesButton", labelKey: "clockSettings.prizesButton" },
  { key: "showLevelsButton", labelKey: "clockSettings.levelsButton" },
];

function ClockDisplaySettingsPanel({ settings, sendManagerAction }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [savingKey, setSavingKey] = useState(null);
  const [error, setError] = useState(null);

  async function handleToggle(key, value) {
    setSavingKey(key);
    setError(null);
    try {
      await sendManagerAction("manager:updateClockDisplaySettings", {
        clockDisplaySettings: { [key]: value },
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingKey(null);
    }
  }

  async function handleShowAll() {
    setSavingKey("all");
    setError(null);
    try {
      await sendManagerAction("manager:updateClockDisplaySettings", {
        clockDisplaySettings: Object.fromEntries(CLOCK_DISPLAY_TOGGLES.map(({ key }) => [key, true])),
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingKey(null);
    }
  }

  return (
    <div className="mb-6 rounded-xl border border-slate-800 bg-slate-900">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-4 py-3 text-sm font-semibold text-slate-200 sm:px-5"
      >
        <span>{t("clockSettings.heading")}</span>
        <span className="text-slate-500">{open ? "▲" : "▼"}</span>
      </button>

      {open && (
        <div className="border-t border-slate-800 px-4 py-4 sm:px-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-500">{t("clockSettings.note")}</p>
            <button
              type="button"
              onClick={handleShowAll}
              disabled={savingKey !== null}
              className="text-xs font-semibold text-emerald-400 hover:text-emerald-300 disabled:opacity-50"
            >
              {t("clockSettings.showAll")}
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {CLOCK_DISPLAY_TOGGLES.map(({ key, labelKey }) => (
              <label
                key={key}
                className="flex items-center justify-between gap-2 rounded-lg bg-slate-950 px-3 py-2 text-sm text-slate-300"
              >
                {t(labelKey)}
                <input
                  type="checkbox"
                  checked={settings[key] !== false}
                  disabled={savingKey !== null}
                  onChange={(e) => handleToggle(key, e.target.checked)}
                  className="h-5 w-5"
                />
              </label>
            ))}
          </div>

          {error && <p className="mt-3 text-sm text-red-400">{error}</p>}
        </div>
      )}
    </div>
  );
}

function BlindStructureTab({ state, sendManagerAction }) {
  const { t } = useLanguage();
  const [levels, setLevels] = useState(state.clock.levels);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);

  // Resync if another manager tab saved first, or after our own save pushes
  // a fresh broadcast back down.
  useEffect(() => {
    setLevels(state.clock.levels);
  }, [state.clock.levels]);

  async function handleSave() {
    setSaving(true);
    setMessage(null);
    try {
      await sendManagerAction("manager:updateStructure", { levels });
      setMessage({ type: "success", text: t("live.structureSaved") });
    } catch (err) {
      setMessage({ type: "error", text: err.message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
      <h2 className="mb-1 text-lg font-semibold text-slate-100">{t("setup.blindStructure")}</h2>
      <p className="mb-4 text-sm text-slate-500">
        {t("live.structureNote", {
          current: state.clock.currentLevelIndex + 1,
          total: state.clock.totalLevels,
        })}
      </p>

      <LevelsEditor
        levels={levels}
        onChange={setLevels}
        currentLevelIndex={state.clock.currentLevelIndex}
        liveActions={{
          onInsertLevel: (index, level) => sendManagerAction("manager:insertLevel", { index, level }),
          onRemoveLevel: (index) => sendManagerAction("manager:removeLevel", { index }),
          onMoveLevel: (fromIndex, toIndex) => sendManagerAction("manager:moveLevel", { fromIndex, toIndex }),
        }}
      />

      <button
        type="button"
        disabled={saving}
        onClick={handleSave}
        className="mt-3 w-full rounded-lg bg-emerald-600 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 sm:w-auto"
      >
        {saving ? t("common.saving") : t("live.saveStructure")}
      </button>

      {message && (
        <p className={`mt-3 text-sm ${message.type === "error" ? "text-red-400" : "text-emerald-400"}`}>
          {message.text}
        </p>
      )}
    </div>
  );
}

// Live-editable — unlike allowRebuys/rebuyLimitType (setup-only, shown
// read-only in SettingsTab), the per-entry dollar amounts can be set or
// corrected at any point during a running tournament, same as
// StartingStackControl in PlayerManager. This is what actually makes the
// prize pool move: every broadcast already recomputes it from these amounts
// times the live entry/re-buy/add-on counts, so saving here is the only
// "trigger" needed.
function EntryFeesEditor({ state, sendManagerAction }) {
  const { t } = useLanguage();
  const [buyInAmount, setBuyInAmount] = useState(state.buyInAmount);
  const [rebuyAmount, setRebuyAmount] = useState(state.rebuyAmount);
  const [addOnAmount, setAddOnAmount] = useState(state.addOnAmount);
  // null = no cutoff — re-buys stay allowed for the whole tournament.
  const [rebuyCutoffLevel, setRebuyCutoffLevel] = useState(state.rebuyCutoffLevel);
  const [customRebuyPricesEnabled, setCustomRebuyPricesEnabled] = useState(state.customRebuyPricesEnabled);
  const [rebuyPricesByIndex, setRebuyPricesByIndex] = useState(state.rebuyPricesByIndex);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);

  useEffect(() => {
    setBuyInAmount(state.buyInAmount);
    setRebuyAmount(state.rebuyAmount);
    setAddOnAmount(state.addOnAmount);
    setRebuyCutoffLevel(state.rebuyCutoffLevel);
    setCustomRebuyPricesEnabled(state.customRebuyPricesEnabled);
    setRebuyPricesByIndex(state.rebuyPricesByIndex);
  }, [
    state.buyInAmount,
    state.rebuyAmount,
    state.addOnAmount,
    state.rebuyCutoffLevel,
    state.customRebuyPricesEnabled,
    state.rebuyPricesByIndex,
  ]);

  async function handleSave() {
    setSaving(true);
    setMessage(null);
    try {
      await sendManagerAction("manager:updateEntryFees", {
        buyInAmount: Number(buyInAmount) || 0,
        rebuyAmount: Number(rebuyAmount) || 0,
        addOnAmount: Number(addOnAmount) || 0,
        rebuyCutoffLevel: rebuyCutoffLevel == null ? null : Number(rebuyCutoffLevel),
        customRebuyPricesEnabled,
        rebuyPricesByIndex: rebuyPricesByIndex.map((p) => Number(p) || 0),
      });
      setMessage({ type: "success", text: t("prize.entryFeesSaved") });
    } catch (err) {
      setMessage({ type: "error", text: err.message });
    } finally {
      setSaving(false);
    }
  }

  const fieldClass = "w-32 rounded border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100";

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
      <h2 className="mb-4 text-lg font-semibold text-slate-100">{t("prize.amountsHeading")}</h2>
      <div className={`grid grid-cols-1 gap-3 ${state.allowAddOn ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
        <label className="flex flex-col gap-1 text-sm text-slate-400">
          {t("prize.buyInAmountLabel")}
          <input
            type="number"
            min="0"
            value={buyInAmount}
            onChange={(e) => setBuyInAmount(e.target.value)}
            className={fieldClass}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm text-slate-400">
          {t("prize.rebuyAmountLabel")}
          <input
            type="number"
            min="0"
            value={rebuyAmount}
            onChange={(e) => setRebuyAmount(e.target.value)}
            className={fieldClass}
          />
        </label>
        {state.allowAddOn && (
          <label className="flex flex-col gap-1 text-sm text-slate-400">
            {t("prize.addOnAmountLabel")}
            <input
              type="number"
              min="0"
              value={addOnAmount}
              onChange={(e) => setAddOnAmount(e.target.value)}
              className={fieldClass}
            />
          </label>
        )}
      </div>

      {state.rebuyLimitType === "limited" && (
        <div className="mt-4">
          <RebuyPriceEditor
            count={state.maxRebuysPerPlayer || 0}
            fallbackAmount={Number(rebuyAmount) || 0}
            enabled={customRebuyPricesEnabled}
            onToggleEnabled={setCustomRebuyPricesEnabled}
            prices={rebuyPricesByIndex}
            onChangePrices={setRebuyPricesByIndex}
          />
        </div>
      )}

      <div className="mt-4 flex flex-col gap-2">
        <span className="text-sm text-slate-400">{t("setup.rebuyCutoffHeading")}</span>
        <label className="flex items-center gap-2 text-sm text-slate-300">
          <input
            type="radio"
            name="liveRebuyCutoff"
            checked={rebuyCutoffLevel == null}
            onChange={() => setRebuyCutoffLevel(null)}
          />
          {t("setup.noCutoff")}
        </label>
        <label className="flex items-center gap-2 text-sm text-slate-300">
          <input
            type="radio"
            name="liveRebuyCutoff"
            checked={rebuyCutoffLevel != null}
            onChange={() => setRebuyCutoffLevel(rebuyCutoffLevel ?? state.clock.totalLevels)}
          />
          {t("setup.cutoffAtLevel")}
        </label>
        {rebuyCutoffLevel != null && (
          <div className="ms-6">
            <input
              type="number"
              min="1"
              value={rebuyCutoffLevel}
              onChange={(e) => setRebuyCutoffLevel(e.target.value)}
              className="w-20 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-100"
            />
          </div>
        )}
      </div>

      <button
        type="button"
        disabled={saving}
        onClick={handleSave}
        className="mt-4 rounded-lg bg-slate-800 px-4 py-2 text-sm font-semibold text-slate-100 hover:bg-slate-700 disabled:opacity-50"
      >
        {saving ? t("common.saving") : t("prize.saveAmounts")}
      </button>
      {message && (
        <p className={`mt-2 text-sm ${message.type === "error" ? "text-red-400" : "text-emerald-400"}`}>
          {message.text}
        </p>
      )}
    </div>
  );
}

function PrizeTab({ state, sendManagerAction }) {
  const { t } = useLanguage();
  const [config, setConfig] = useState(state.prizeConfig);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);

  // Resync if another manager tab saved first, or after our own save pushes
  // a fresh broadcast back down — same pattern as BlindStructureTab.
  useEffect(() => {
    setConfig(state.prizeConfig);
  }, [state.prizeConfig]);

  async function handleSave() {
    setSaving(true);
    setMessage(null);
    try {
      await sendManagerAction("manager:updatePrizeConfig", { prizeConfig: config });
      setMessage({ type: "success", text: t("prize.saved") });
    } catch (err) {
      setMessage({ type: "error", text: err.message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
        <h2 className="mb-4 text-lg font-semibold text-slate-100">{t("prize.heading")}</h2>
        <PrizePayoutTable prize={state.prize} />
      </div>

      <EntryFeesEditor state={state} sendManagerAction={sendManagerAction} />

      <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
        <PrizeConfigEditor config={config} onChange={setConfig} paidPlaces={state.prize.paidPlaces} />

        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="mt-6 w-full rounded-lg bg-emerald-600 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 sm:w-auto"
        >
          {saving ? t("common.saving") : t("prize.save")}
        </button>

        {message && (
          <p className={`mt-3 text-sm ${message.type === "error" ? "text-red-400" : "text-emerald-400"}`}>
            {message.text}
          </p>
        )}
      </div>
    </div>
  );
}

function SettingsTab({ state, username, ending, onEndTournament }) {
  const { t, locale } = useLanguage();
  const [showAdmins, setShowAdmins] = useState(false);
  const { token } = useAuth();
  const isOwner = state.ownerUsername === username;

  return (
    <div className="flex flex-col gap-6">
      <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
        <h2 className="mb-4 text-lg font-semibold text-slate-100">{t("live.configuration")}</h2>
        <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-slate-500">{t("setup.startingStackLabel")}</dt>
            <dd className="text-slate-200">{formatChips(state.totals.startingStack, locale)}</dd>
          </div>
          <div>
            <dt className="text-slate-500">{t("prize.buyInAmountLabel")}</dt>
            <dd className="text-slate-200">{formatChips(state.buyInAmount, locale)}</dd>
          </div>
          <div>
            <dt className="text-slate-500">{t("prize.rebuyAmountLabel")}</dt>
            <dd className="text-slate-200">{formatChips(state.rebuyAmount, locale)}</dd>
          </div>
          {state.allowRebuys && (
            <div>
              <dt className="text-slate-500">{t("setup.rebuyCutoffHeading")}</dt>
              <dd className="text-slate-200">
                {state.rebuyCutoffLevel == null
                  ? t("player.cutoffRuleNone")
                  : state.clock.currentLevelIndex >= state.rebuyCutoffLevel
                    ? t("player.rebuyCutoffReached", { level: state.rebuyCutoffLevel })
                    : t("player.cutoffRuleUpcoming", { level: state.rebuyCutoffLevel })}
              </dd>
            </div>
          )}
          {state.rebuyLimitType === "limited" && (
            <div>
              <dt className="text-slate-500">{t("live.customRebuyPricingLabel")}</dt>
              <dd className="text-slate-200">
                {state.customRebuyPricesEnabled ? t("live.allowed") : t("live.notAllowed")}
              </dd>
            </div>
          )}
          {state.allowAddOn && (
            <div>
              <dt className="text-slate-500">{t("prize.addOnAmountLabel")}</dt>
              <dd className="text-slate-200">{formatChips(state.addOnAmount, locale)}</dd>
            </div>
          )}
          <div>
            <dt className="text-slate-500">{t("live.rebuysLabel")}</dt>
            <dd className="text-slate-200">
              {!state.allowRebuys
                ? t("live.notAllowed")
                : state.rebuyLimitType === "limited"
                  ? t("live.limitedMax", { max: state.maxRebuysPerPlayer })
                  : t("setup.unlimited")}
            </dd>
          </div>
          {state.allowAddOn && (
            <div>
              <dt className="text-slate-500">{t("live.addOnsLabel")}</dt>
              <dd className="text-slate-200">{t("live.allowed")}</dd>
            </div>
          )}
          <div>
            <dt className="text-slate-500">{t("live.ownerLabel")}</dt>
            <dd className="text-slate-200">{state.ownerUsername}</dd>
          </div>
        </dl>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
        <h2 className="mb-4 text-lg font-semibold text-slate-100">{t("live.management")}</h2>
        <div className="flex flex-wrap gap-3">
          {isOwner && (
            <button
              type="button"
              onClick={() => setShowAdmins(true)}
              className="rounded-lg bg-slate-800 px-4 py-2 text-sm font-semibold text-slate-200 hover:bg-slate-700"
            >
              {t("live.floorManagers")}
            </button>
          )}
          <button
            type="button"
            disabled={ending}
            onClick={onEndTournament}
            className="rounded-lg bg-red-900 px-4 py-2 text-sm font-semibold text-red-200 hover:bg-red-800 disabled:opacity-50"
          >
            {ending ? t("live.ending") : t("live.endTournament")}
          </button>
        </div>
      </div>

      {showAdmins && (
        <AdminManager token={token} tournamentId={state.id} onClose={() => setShowAdmins(false)} />
      )}
    </div>
  );
}

export function TournamentManagerPage() {
  const { tournamentId } = useParams();
  const { token, username } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [ending, setEnding] = useState(false);
  const [activeTab, setActiveTab] = useState("clock");
  const [historyId, setHistoryId] = useState(null);
  const [playerDirectory, setPlayerDirectory] = useState([]);
  const { state, connected, error, connectionIssue, sendManagerAction } = useTournamentSocket({
    tournamentId,
    token,
  });
  const { supported: wakeLockSupported } = useWakeLock(
    activeTab === "clock" && state?.status !== "ended",
  );

  useEffect(() => {
    if (state?.status !== "ended") return;
    api
      .listHistory(token, { tournamentId })
      .then((data) => setHistoryId(data.history[0]?.historyId ?? null))
      .catch(() => setHistoryId(null));
  }, [state?.status, tournamentId, token]);

  // Fetched once for the "+ Add with a name instead" autocomplete — a
  // stale list here just means a returning player's name isn't suggested
  // yet this session, not a correctness issue.
  useEffect(() => {
    api
      .listPlayers(token)
      .then((data) => setPlayerDirectory(data.players.map((p) => p.name)))
      .catch(() => setPlayerDirectory([]));
  }, [token]);

  async function handleEndTournament() {
    const activeCount = state.players.filter((p) => p.status === "active").length;
    const message =
      activeCount > 0 ? t("live.endConfirmActivePlayers", { count: activeCount }) : t("live.endConfirm");
    if (!window.confirm(message)) return;
    setEnding(true);
    try {
      await api.endTournament(token, tournamentId);
      navigate("/manager");
    } catch (err) {
      setEnding(false);
      window.alert(err.message);
    }
  }

  if (error) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-2 bg-slate-950 px-4 text-center text-slate-100">
        <p className="text-xl font-semibold text-red-400">{error}</p>
        <Link to="/manager" className="text-slate-400 hover:text-slate-200">
          <MirroredGlyph>←</MirroredGlyph> {t("nav.dashboard")}
        </Link>
      </div>
    );
  }

  if (connectionIssue && !connected) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-2 bg-slate-950 px-4 text-center text-slate-100">
        <p className="text-xl font-semibold text-amber-400">{connectionIssue}</p>
        <p className="text-slate-500">{t("live.connectionRecover")}</p>
      </div>
    );
  }

  if (!state) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-950 text-xl text-slate-500">
        {t("live.loadingTournament")}
      </div>
    );
  }

  if (state.status === "ended") {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-950 px-4 text-center text-slate-100">
        <p className="text-xl font-semibold text-slate-300">{t("live.ended")}</p>
        {historyId && (
          <Link
            to={`/manager/history/${historyId}`}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500"
          >
            {t("live.viewHistoryReport")} <MirroredGlyph>→</MirroredGlyph>
          </Link>
        )}
        <Link to="/manager" className="text-slate-400 hover:text-slate-200">
          <MirroredGlyph>←</MirroredGlyph> {t("nav.dashboard")}
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-4 py-4 sm:px-6">
        <div>
          <Link to="/manager" className="text-sm text-slate-500 hover:text-slate-300">
            <MirroredGlyph>←</MirroredGlyph> {t("nav.dashboard")}
          </Link>
          <h1 className="text-2xl font-bold text-slate-100">{state.name || t("common.unnamedTournament")}</h1>
          <p className="font-mono text-sm tracking-widest text-slate-500">{tournamentId}</p>
          <p className="text-sm text-slate-400">{t("live.shareIdHint")}</p>
        </div>
        <div className="flex items-center gap-3">
          <LanguageToggle />
          <span
            className={`rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-widest ${
              connected ? "bg-emerald-900 text-emerald-300" : "bg-red-900 text-red-200"
            }`}
          >
            {connected ? t("live.connected") : t("live.disconnected")}
          </span>
        </div>
      </div>

      <TabBar activeTab={activeTab} onChange={setActiveTab} />

      <div className="mx-auto max-w-4xl px-3 py-4 sm:px-6 sm:py-6">
        {activeTab === "clock" && (
          <>
            {!wakeLockSupported && (
              <p className="mb-4 rounded-lg bg-amber-950 px-4 py-2 text-xs text-amber-300">
                {t("clockView.wakeLockUnsupported")}
              </p>
            )}

            <div className="mb-6 overflow-hidden rounded-xl border border-slate-800">
              <ClockDisplay
                clockState={state.clock}
                totals={state.totals}
                prize={state.prize}
                allowAddOn={state.allowAddOn}
                allowRebuys={state.allowRebuys}
                rebuyCutoffLevel={state.rebuyCutoffLevel}
                clockDisplaySettings={state.clockDisplaySettings}
                compact
              />
              <ControlPanel
                status={state.clock.status}
                onStart={() => sendManagerAction("manager:start")}
                onPause={() => sendManagerAction("manager:pause")}
                onReset={() => {
                  if (window.confirm(t("live.resetConfirm"))) sendManagerAction("manager:reset");
                }}
                onSkipLevel={() => {
                  if (window.confirm(t("live.skipLevelConfirm"))) sendManagerAction("manager:skipLevel");
                }}
                onPreviousLevel={() => {
                  if (window.confirm(t("live.previousLevelConfirm"))) sendManagerAction("manager:previousLevel");
                }}
              />
            </div>

            <QuickBreakWidget state={state} sendManagerAction={sendManagerAction} />

            <ClockDisplaySettingsPanel
              settings={state.clockDisplaySettings || {}}
              sendManagerAction={sendManagerAction}
            />
          </>
        )}

        {activeTab === "players" && (
          <PlayerManager
            players={state.players}
            playerDirectory={playerDirectory}
            startingStack={state.totals.startingStack}
            allowRebuys={state.allowRebuys}
            rebuyLimitType={state.rebuyLimitType}
            maxRebuysPerPlayer={state.maxRebuysPerPlayer}
            rebuyCutoffLevel={state.rebuyCutoffLevel}
            currentLevelIndex={state.clock.currentLevelIndex}
            allowAddOn={state.allowAddOn}
            onSetStartingStack={(amount) => sendManagerAction("manager:setStartingStack", { amount })}
            onAddPlayer={(name) => sendManagerAction("manager:addPlayer", { name })}
            onRemovePlayer={(playerId) => sendManagerAction("manager:removePlayer", { playerId })}
            onEliminatePlayer={(playerId) => sendManagerAction("manager:eliminatePlayer", { playerId })}
            onReinstatePlayer={(playerId) => sendManagerAction("manager:reinstatePlayer", { playerId })}
            onRecordRebuy={(playerId) => sendManagerAction("manager:recordRebuy", { playerId })}
            onUndoRebuy={(playerId) => sendManagerAction("manager:undoRebuy", { playerId })}
            onRecordAddOn={(playerId) => sendManagerAction("manager:recordAddOn", { playerId })}
            onUndoAddOn={(playerId) => sendManagerAction("manager:undoAddOn", { playerId })}
          />
        )}

        {activeTab === "structure" && (
          <BlindStructureTab state={state} sendManagerAction={sendManagerAction} />
        )}

        {activeTab === "prize" && <PrizeTab state={state} sendManagerAction={sendManagerAction} />}

        {activeTab === "settings" && (
          <SettingsTab state={state} username={username} ending={ending} onEndTournament={handleEndTournament} />
        )}
      </div>
    </div>
  );
}
