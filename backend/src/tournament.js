import { randomUUID } from "crypto";
import { TournamentClock } from "./tournamentClock.js";
import { cloneLevels, defaultLevels } from "./levels.js";
import { DEFAULT_PRIZE_CONFIG, DEFAULT_ENTRY_FEES, computePrizePool, assertValidPrizeConfig } from "./prizePool.js";

// Every toggle a manager can flip to hide/show an element on the player
// clock screen — all on by default so a tournament created before this
// feature existed (or one with no explicit preference yet) looks exactly
// like it always has.
export const DEFAULT_CLOCK_DISPLAY_SETTINGS = {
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

export class Tournament {
  constructor(id, ownerUsername) {
    this.id = id;
    this.ownerUsername = ownerUsername;
    this.createdAt = Date.now();
    this.clock = new TournamentClock(cloneLevels(defaultLevels));
    this.players = [];
    this._quickPlayerCounter = 0;
    this.startingStack = 1000;
    this.templateId = null;
    this.status = "active";
    this.admins = [];
    this.pendingAdmins = [];
    this.name = "";
    this.allowRebuys = true;
    this.rebuyLimitType = "unlimited";
    this.maxRebuysPerPlayer = null;
    this.allowAddOn = false;
    this.buyInAmount = DEFAULT_ENTRY_FEES.buyInAmount;
    this.rebuyAmount = DEFAULT_ENTRY_FEES.rebuyAmount;
    this.addOnAmount = DEFAULT_ENTRY_FEES.addOnAmount;
    this.customRebuyPricesEnabled = DEFAULT_ENTRY_FEES.customRebuyPricesEnabled;
    this.rebuyPricesByIndex = [...DEFAULT_ENTRY_FEES.rebuyPricesByIndex];
    this.rebuyCutoffLevel = DEFAULT_ENTRY_FEES.rebuyCutoffLevel;
    this.prizeConfig = { ...DEFAULT_PRIZE_CONFIG };
    this.clockDisplaySettings = { ...DEFAULT_CLOCK_DISPLAY_SETTINGS };
    // Runtime audit trail — clock/admin interventions only (buy-ins/rebuys
    // are already captured in each player's totals, so logging them here
    // too would just duplicate that data as timeline noise). Archived
    // verbatim into TournamentHistory when the tournament ends.
    this.events = [];
    this.startedAt = null;
  }

  _logEvent(type, data = {}) {
    this.events.push({ type, timestamp: Date.now(), ...data });
  }

  // Clock control wrappers — index.js calls these instead of this.clock.*
  // directly so every intervention lands in the audit trail in one place.
  start() {
    const wasPaused = this.clock.status === "paused";
    this.clock.start();
    if (!this.startedAt) this.startedAt = Date.now();
    this._logEvent(wasPaused ? "resumed" : "started");
  }

  pause() {
    this.clock.pause();
    this._logEvent("paused");
  }

  reset() {
    this.clock.reset();
    this._logEvent("reset");
  }

  skipLevel() {
    const fromLevelIndex = this.clock.currentLevelIndex;
    this.clock.skipLevel();
    this._logEvent("level_skipped", { fromLevelIndex, toLevelIndex: this.clock.currentLevelIndex });
  }

  previousLevel() {
    const fromLevelIndex = this.clock.currentLevelIndex;
    this.clock.previousLevel();
    this._logEvent("level_reversed", { fromLevelIndex, toLevelIndex: this.clock.currentLevelIndex });
  }

  // Single permission check reused by every gameplay action and by end() —
  // owner or any accepted admin may manage the tournament. A pending
  // invitation grants no access until it's accepted.
  isManagedBy(username) {
    return username === this.ownerUsername || this.admins.includes(username);
  }

  // Owner grants access by email; this starts an invitation rather than
  // granting it outright — see acceptInvitation()/declineInvitation().
  inviteAdmin(username) {
    if (username === this.ownerUsername) {
      throw new Error("Owner is already a manager");
    }
    if (this.admins.includes(username)) {
      throw new Error("Already an admin");
    }
    if (this.pendingAdmins.includes(username)) {
      throw new Error("Already invited");
    }
    this.pendingAdmins.push(username);
  }

  acceptInvitation(username) {
    if (!this.pendingAdmins.includes(username)) {
      throw new Error("No pending invitation");
    }
    this.pendingAdmins = this.pendingAdmins.filter((admin) => admin !== username);
    this.admins.push(username);
  }

  // Idempotent — declining a non-existent invitation is a no-op, not an error.
  declineInvitation(username) {
    this.pendingAdmins = this.pendingAdmins.filter((admin) => admin !== username);
  }

  // Owner-only revoke — covers both an already-accepted admin and a
  // still-pending invitation, since from the owner's side "remove this
  // person" means the same thing either way. Idempotent either way too.
  removeAdmin(username) {
    this.admins = this.admins.filter((admin) => admin !== username);
    this.pendingAdmins = this.pendingAdmins.filter((admin) => admin !== username);
  }

  // Terminal — once ended, requireOwnedTournament() in index.js rejects
  // further manager actions and the tick loop/dashboard list stop
  // considering this tournament. Pausing first keeps the persisted clock
  // snapshot from looking like it's still counting down.
  end() {
    if (this.clock.status === "running") {
      this.clock.pause();
    }
    this.status = "ended";
    this._logEvent("tournament_ended");
  }

  // Chips granted per buy-in/rebuy/add-on, used to estimate the average
  // stack still in play. Same amount for every entry — home games rarely
  // vary this per player.
  setStartingStack(amount) {
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      throw new Error("Starting stack must be a positive number");
    }
    const previousValue = this.startingStack;
    this.startingStack = Math.round(value);
    if (this.startingStack !== previousValue) {
      this._logEvent("starting_stack_updated", { previousValue, newValue: this.startingStack });
    }
  }

  // rebuyCutoffLevel is 1-indexed ("allowed through level X"); clock's
  // currentLevelIndex is 0-indexed, so level X is index X-1 — entries/re-buys
  // are blocked once the index reaches X (i.e. level X+1 or later). Shared by
  // addPlayer/recordRebuy/undoRebuy so the same late-registration window
  // governs new entries and re-buys together.
  _rebuyCutoffReached() {
    return this.rebuyCutoffLevel != null && this.clock.currentLevelIndex >= this.rebuyCutoffLevel;
  }

  // Name is optional so a manager can seat a player with a single click
  // ("Quick Add") instead of typing a name every time. buyIns is always
  // exactly 1 and stays that way for the player's lifetime — there's no
  // recordBuyIn/undoBuyIn — any further entry/reload is a re-buy instead.
  addPlayer(name) {
    if (this._rebuyCutoffReached()) {
      throw new Error(`New entries are closed past level ${this.rebuyCutoffLevel}`);
    }
    const trimmed = (name || "").trim();
    const finalName = trimmed || `Player ${++this._quickPlayerCounter}`;
    const player = {
      id: randomUUID(),
      name: finalName,
      status: "active",
      buyIns: 1,
      rebuys: 0,
      addOns: 0,
      finishPosition: null,
      eliminatedAt: null,
    };
    this.players.push(player);
    return player;
  }

  // Hard delete — only for correcting a mistaken add. Use eliminatePlayer()
  // to mark someone out of chips without losing their buy-in/rebuy history.
  removePlayer(playerId) {
    this.players = this.players.filter((player) => player.id !== playerId);
  }

  _findPlayer(playerId) {
    const player = this.players.find((p) => p.id === playerId);
    if (!player) {
      throw new Error("Player not found");
    }
    return player;
  }

  // finishPosition is the count of still-active players at the moment this
  // one busts (including themselves) — the earlier someone goes out, the
  // more players were still active, the worse (higher) their place number.
  // The last player standing never goes through here (they're never
  // "eliminated"), so _assignWinnerIfLastActive is what gives them 1st.
  eliminatePlayer(playerId) {
    const player = this._findPlayer(playerId);
    const activeBefore = this.players.filter((p) => p.status === "active").length;
    player.status = "eliminated";
    player.finishPosition = activeBefore;
    player.eliminatedAt = Date.now();
    this._assignWinnerIfLastActive();
  }

  _assignWinnerIfLastActive() {
    const active = this.players.filter((p) => p.status === "active");
    if (active.length === 1) {
      active[0].finishPosition = 1;
      active[0].eliminatedAt = Date.now();
    }
  }

  // Undoes a mistaken elimination. Also un-clinches 1st place if this
  // reinstatement brings the field back up to 2+ active — the player who'd
  // been auto-assigned the win (see _assignWinnerIfLastActive) no longer has
  // one, since the tournament isn't decided anymore.
  reinstatePlayer(playerId) {
    const player = this._findPlayer(playerId);
    player.status = "active";
    player.finishPosition = null;
    player.eliminatedAt = null;
    const active = this.players.filter((p) => p.status === "active");
    if (active.length >= 2) {
      for (const p of active) {
        if (p.finishPosition != null) {
          p.finishPosition = null;
          p.eliminatedAt = null;
        }
      }
    }
  }

  _adjustCount(playerId, field, delta) {
    const player = this._findPlayer(playerId);
    player[field] = Math.max(0, player[field] + delta);
  }

  recordRebuy(playerId) {
    if (!this.allowRebuys) {
      throw new Error("Rebuys are not allowed for this tournament");
    }
    if (this._rebuyCutoffReached()) {
      throw new Error(`Rebuys are no longer allowed past level ${this.rebuyCutoffLevel}`);
    }
    if (this.rebuyLimitType === "limited" && this._findPlayer(playerId).rebuys >= this.maxRebuysPerPlayer) {
      throw new Error("Rebuy limit reached");
    }
    this._adjustCount(playerId, "rebuys", 1);
  }

  // Normally allowed even past the per-player limit — correcting a mistaken
  // entry shouldn't be blocked by the same limit that stopped it going up.
  // But once the cutoff level has passed, the count is frozen in both
  // directions: letting a manager decrement here would leave no way back up
  // again (recordRebuy is blocked), silently losing a real re-buy from the pool.
  undoRebuy(playerId) {
    if (this._rebuyCutoffReached()) {
      throw new Error(`Rebuys are locked past level ${this.rebuyCutoffLevel} and can't be adjusted`);
    }
    this._adjustCount(playerId, "rebuys", -1);
  }

  recordAddOn(playerId) {
    if (!this.allowAddOn) {
      throw new Error("Add-ons are not allowed for this tournament");
    }
    this._adjustCount(playerId, "addOns", 1);
  }

  undoAddOn(playerId) {
    this._adjustCount(playerId, "addOns", -1);
  }

  updateStructure(levels) {
    const previousLevelCount = this.clock.levels.length;
    this.clock.setLevels(levels);
    this._logEvent("structure_updated", { previousLevelCount, newLevelCount: this.clock.levels.length });
  }

  // Structural edits (insert/remove/move a single level) go through these
  // dedicated actions instead of updateStructure's bulk replace whenever the
  // tournament is live — unlike a bulk replace, each one knows exactly what
  // changed, so it can correctly keep currentLevelIndex pointing at the same
  // still-running level even when rows are added/removed/reordered around it
  // (see TournamentClock.insertLevel/removeLevelAt/moveLevel for the index
  // math). Field-only edits — blinds, ante, duration, the break toggle —
  // still go through updateStructure, since a same-length same-order replace
  // is already position-safe.
  insertLevel(index, level) {
    const previousLevelCount = this.clock.levels.length;
    this.clock.insertLevel(index, level);
    this._logEvent("level_inserted", { toLevelIndex: index, previousLevelCount, newLevelCount: this.clock.levels.length });
  }

  removeLevel(index) {
    const previousLevelCount = this.clock.levels.length;
    this.clock.removeLevelAt(index);
    this._logEvent("level_removed", { fromLevelIndex: index, previousLevelCount, newLevelCount: this.clock.levels.length });
  }

  moveLevel(fromIndex, toIndex) {
    this.clock.moveLevel(fromIndex, toIndex);
    this._logEvent("level_moved", { fromLevelIndex: fromIndex, toLevelIndex: toIndex });
  }

  // `updates` is already field-validated by prizePool.parsePrizeConfigFields
  // (see index.js) — this only merges it onto the live config and re-checks
  // cross-field integrity (the custom-percentages-sum-to-100 rule), since
  // that depends on the merged result, not any single field in isolation.
  updatePrizeConfig(updates) {
    const merged = { ...this.prizeConfig, ...updates };
    assertValidPrizeConfig(merged);
    const changed = JSON.stringify(merged) !== JSON.stringify(this.prizeConfig);
    this.prizeConfig = merged;
    if (changed) this._logEvent("prize_config_updated");
  }

  // Whitelists boolean toggles only — any unknown key or non-boolean value
  // in `updates` is silently ignored rather than erroring, so a stray/extra
  // field from an older client can never break a live broadcast. Purely a
  // display preference (what the player clock screen shows), so unlike
  // updatePrizeConfig/updateStructure this doesn't log an audit event.
  updateClockDisplaySettings(updates) {
    const next = { ...this.clockDisplaySettings };
    for (const key of Object.keys(DEFAULT_CLOCK_DISPLAY_SETTINGS)) {
      if (typeof updates?.[key] === "boolean") {
        next[key] = updates[key];
      }
    }
    this.clockDisplaySettings = next;
  }

  // Live-editable (unlike allowRebuys/rebuyLimitType, which are setup-only) —
  // a manager can set or correct the buy-in/re-buy/add-on dollar amounts at
  // any point during a running tournament, same as setStartingStack. This is
  // what actually makes the prize pool move: getState() always multiplies
  // these against the live entry/re-buy/add-on counts on every broadcast, so
  // there's nothing else to "trigger" — the next broadcast already reflects it.
  updateEntryFees(updates) {
    if (updates.buyInAmount !== undefined) this.buyInAmount = updates.buyInAmount;
    if (updates.rebuyAmount !== undefined) this.rebuyAmount = updates.rebuyAmount;
    if (updates.addOnAmount !== undefined) this.addOnAmount = updates.addOnAmount;
    if (updates.customRebuyPricesEnabled !== undefined) {
      this.customRebuyPricesEnabled = updates.customRebuyPricesEnabled;
    }
    if (updates.rebuyPricesByIndex !== undefined) this.rebuyPricesByIndex = updates.rebuyPricesByIndex;
    if (updates.rebuyCutoffLevel !== undefined) this.rebuyCutoffLevel = updates.rebuyCutoffLevel;
    if (Object.keys(updates).length > 0) this._logEvent("entry_fees_updated");
  }

  getState() {
    const totalBuyIns = this.players.reduce((sum, p) => sum + p.buyIns, 0);
    const totalRebuys = this.players.reduce((sum, p) => sum + p.rebuys, 0);
    const totalAddOns = this.players.reduce((sum, p) => sum + p.addOns, 0);
    const activePlayerCount = this.players.filter((p) => p.status === "active").length;
    const totalChips = (totalBuyIns + totalRebuys + totalAddOns) * this.startingStack;
    const totals = {
      playerCount: this.players.length,
      activePlayerCount,
      totalBuyIns,
      totalRebuys,
      totalAddOns,
      startingStack: this.startingStack,
      totalChips,
      averageStack: activePlayerCount > 0 ? Math.round(totalChips / activePlayerCount) : 0,
    };

    return {
      id: this.id,
      name: this.name,
      status: this.status,
      ownerUsername: this.ownerUsername,
      admins: [...this.admins],
      pendingAdmins: [...this.pendingAdmins],
      allowRebuys: this.allowRebuys,
      rebuyLimitType: this.rebuyLimitType,
      maxRebuysPerPlayer: this.maxRebuysPerPlayer,
      allowAddOn: this.allowAddOn,
      buyInAmount: this.buyInAmount,
      rebuyAmount: this.rebuyAmount,
      addOnAmount: this.addOnAmount,
      customRebuyPricesEnabled: this.customRebuyPricesEnabled,
      rebuyPricesByIndex: [...this.rebuyPricesByIndex],
      rebuyCutoffLevel: this.rebuyCutoffLevel,
      prizeConfig: { ...this.prizeConfig },
      clockDisplaySettings: { ...this.clockDisplaySettings },
      clock: this.clock.getState(),
      players: this.players,
      totals,
      prize: computePrizePool({
        totals,
        entryFees: {
          buyInAmount: this.buyInAmount,
          rebuyAmount: this.rebuyAmount,
          addOnAmount: this.addOnAmount,
          customRebuyPricesEnabled: this.customRebuyPricesEnabled,
          rebuyPricesByIndex: this.rebuyPricesByIndex,
        },
        prizeConfig: this.prizeConfig,
        players: this.players,
      }),
    };
  }

  toPersistableState() {
    return {
      _id: this.id,
      ownerUsername: this.ownerUsername,
      createdAt: this.createdAt,
      startingStack: this.startingStack,
      templateId: this.templateId,
      status: this.status,
      admins: [...this.admins],
      pendingAdmins: [...this.pendingAdmins],
      name: this.name,
      allowRebuys: this.allowRebuys,
      rebuyLimitType: this.rebuyLimitType,
      maxRebuysPerPlayer: this.maxRebuysPerPlayer,
      allowAddOn: this.allowAddOn,
      buyInAmount: this.buyInAmount,
      rebuyAmount: this.rebuyAmount,
      addOnAmount: this.addOnAmount,
      customRebuyPricesEnabled: this.customRebuyPricesEnabled,
      rebuyPricesByIndex: [...this.rebuyPricesByIndex],
      rebuyCutoffLevel: this.rebuyCutoffLevel,
      prizeConfig: { ...this.prizeConfig },
      clockDisplaySettings: { ...this.clockDisplaySettings },
      quickPlayerCounter: this._quickPlayerCounter,
      clock: this.clock.toPersistableState(),
      players: this.players.map((player) => ({ ...player })),
      events: this.events.map((event) => ({ ...event })),
      startedAt: this.startedAt,
    };
  }

  static fromPersistedState(doc) {
    const tournament = new Tournament(doc._id, doc.ownerUsername);
    tournament.createdAt = doc.createdAt;
    tournament.startingStack = doc.startingStack;
    tournament.templateId = doc.templateId ?? null;
    tournament.status = doc.status ?? "active";
    tournament.admins = doc.admins ?? [];
    tournament.pendingAdmins = doc.pendingAdmins ?? [];
    tournament.name = doc.name ?? "";
    tournament.allowRebuys = doc.allowRebuys ?? true;
    tournament.rebuyLimitType = doc.rebuyLimitType ?? "unlimited";
    tournament.maxRebuysPerPlayer = doc.maxRebuysPerPlayer ?? null;
    tournament.allowAddOn = doc.allowAddOn ?? false;
    tournament.buyInAmount = doc.buyInAmount ?? DEFAULT_ENTRY_FEES.buyInAmount;
    tournament.rebuyAmount = doc.rebuyAmount ?? DEFAULT_ENTRY_FEES.rebuyAmount;
    tournament.addOnAmount = doc.addOnAmount ?? DEFAULT_ENTRY_FEES.addOnAmount;
    tournament.customRebuyPricesEnabled = doc.customRebuyPricesEnabled ?? DEFAULT_ENTRY_FEES.customRebuyPricesEnabled;
    tournament.rebuyPricesByIndex = doc.rebuyPricesByIndex ?? [...DEFAULT_ENTRY_FEES.rebuyPricesByIndex];
    tournament.rebuyCutoffLevel = doc.rebuyCutoffLevel ?? DEFAULT_ENTRY_FEES.rebuyCutoffLevel;
    tournament.prizeConfig = { ...DEFAULT_PRIZE_CONFIG, ...(doc.prizeConfig ?? {}) };
    tournament.clockDisplaySettings = { ...DEFAULT_CLOCK_DISPLAY_SETTINGS, ...(doc.clockDisplaySettings ?? {}) };
    tournament._quickPlayerCounter = doc.quickPlayerCounter ?? 0;
    tournament.players = doc.players.map((player) => ({ ...player }));
    tournament.clock = TournamentClock.fromPersistedState(doc.clock);
    tournament.events = (doc.events ?? []).map((event) => ({ ...event }));
    tournament.startedAt = doc.startedAt ?? null;
    return tournament;
  }
}
