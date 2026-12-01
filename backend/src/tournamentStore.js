import { randomInt } from "crypto";
import { Tournament } from "./tournament.js";
import { ActiveTournament } from "./models/ActiveTournament.js";

// In-memory tournament registry, keyed by a 6-digit PIN. This stays the
// hot-path source of truth for the life of the process; Mongo is a durable
// backing store that's rehydrated into this Map once at boot (see
// loadActiveTournamentsFromDB) and kept in sync on every mutating action
// (best-effort — see persistTournament's callers in index.js).
//
// Ended tournaments are deliberately NOT rehydrated into this Map (see
// loadActiveTournamentsFromDB) — once a tournament ends, its full player
// list/event log/level history will almost never be read again, so keeping
// it out of memory keeps boot time and RAM flat as the all-time tournament
// count grows, instead of re-loading every tournament this server has ever
// hosted on every single restart. getTournamentOrArchived() below is the
// fallback for the one case that still needs an ended tournament's data: a
// player opening an old /play/:id link after a restart.
const tournaments = new Map();

function generatePin() {
  let pin;
  do {
    pin = String(randomInt(100000, 1000000));
  } while (tournaments.has(pin));
  return pin;
}

// Single upsert primitive reused by every write path (initial create,
// manager actions, tick-driven level advances, post-rehydrate catch-up).
export async function persistTournament(tournament) {
  await ActiveTournament.findOneAndUpdate(
    { _id: tournament.id },
    { $set: tournament.toPersistableState() },
    { upsert: true },
  );
}

export async function createTournament(ownerUsername, seed = {}) {
  const id = generatePin();
  const tournament = new Tournament(id, ownerUsername);
  if (seed.levels) tournament.clock.setLevels(seed.levels);
  if (seed.startingStack) tournament.setStartingStack(seed.startingStack);
  if (seed.templateId) tournament.templateId = seed.templateId;
  if (seed.name !== undefined) tournament.name = seed.name;
  if (seed.allowRebuys !== undefined) tournament.allowRebuys = seed.allowRebuys;
  if (seed.rebuyLimitType !== undefined) tournament.rebuyLimitType = seed.rebuyLimitType;
  if (seed.maxRebuysPerPlayer !== undefined) tournament.maxRebuysPerPlayer = seed.maxRebuysPerPlayer;
  if (seed.allowAddOn !== undefined) tournament.allowAddOn = seed.allowAddOn;
  if (seed.buyInAmount !== undefined) tournament.buyInAmount = seed.buyInAmount;
  if (seed.rebuyAmount !== undefined) tournament.rebuyAmount = seed.rebuyAmount;
  if (seed.addOnAmount !== undefined) tournament.addOnAmount = seed.addOnAmount;
  if (seed.customRebuyPricesEnabled !== undefined) tournament.customRebuyPricesEnabled = seed.customRebuyPricesEnabled;
  if (seed.rebuyPricesByIndex !== undefined) tournament.rebuyPricesByIndex = seed.rebuyPricesByIndex;
  if (seed.rebuyCutoffLevel !== undefined) tournament.rebuyCutoffLevel = seed.rebuyCutoffLevel;
  if (seed.prizeConfig !== undefined) tournament.updatePrizeConfig(seed.prizeConfig);

  tournaments.set(id, tournament);
  try {
    await persistTournament(tournament);
  } catch (err) {
    console.error(`[persist] initial save failed for tournament ${id}:`, err);
  }
  return tournament;
}

// Called once at boot, after connectDB() and before the server accepts
// traffic, so generatePin()'s in-memory collision check is always correct
// without an extra Mongo round-trip per PIN generation. Only non-ended
// tournaments are loaded — see the Map's own comment above for why.
export async function loadActiveTournamentsFromDB() {
  const docs = await ActiveTournament.find({ status: { $ne: "ended" } }).lean();
  for (const doc of docs) {
    const tournament = Tournament.fromPersistedState(doc);
    if (tournament.clock.catchUp()) {
      persistTournament(tournament).catch((err) =>
        console.error(`[persist] catch-up save failed for tournament ${tournament.id}:`, err),
      );
    }
    tournaments.set(tournament.id, tournament);
  }
  console.log(`[db] Rehydrated ${docs.length} active tournament(s)`);
}

export function getTournament(id) {
  return tournaments.get(id);
}

// Fallback for when a PIN isn't in the in-memory Map — either it's a
// genuinely unknown PIN, or it's an ended tournament that was deliberately
// left out of boot-time rehydration (see loadActiveTournamentsFromDB).
// Reads straight from Mongo and reconstructs a throwaway Tournament
// instance (never cached into the Map — an ended tournament's clock is
// always paused, so there's no tick drift to catch up and nothing more to
// persist) purely to answer this one lookup. Used by the player-facing
// tournament:join handler so a stale /play/:id link still resolves to a
// graceful "ended" state instead of "not found" after a server restart.
export async function getTournamentOrArchived(id) {
  const existing = tournaments.get(id);
  if (existing) return existing;
  try {
    const doc = await ActiveTournament.findById(id).lean();
    return doc ? Tournament.fromPersistedState(doc) : null;
  } catch {
    return null; // malformed id -> treat as not-found, not a 500
  }
}

// Ended tournaments are excluded from all three queries below (dashboard
// sections) and from allTournaments() (tick loop) — they're not even in the
// Map in the first place once rehydration filters them out (see above), so
// this is now mostly a safety net for the current process's own just-ended
// tournaments, which do stay in the Map (never evicted) until restart. Split
// into three focused queries (rather than one combined list) so the
// dashboard can render distinct My/Pending/Managed sections.
function notEnded(t) {
  return t.status !== "ended";
}

export function listOwnedTournaments(username) {
  return Array.from(tournaments.values()).filter((t) => t.ownerUsername === username && notEnded(t));
}

export function listPendingInvitations(username) {
  return Array.from(tournaments.values()).filter((t) => t.pendingAdmins.includes(username) && notEnded(t));
}

export function listManagedTournaments(username) {
  return Array.from(tournaments.values()).filter((t) => t.admins.includes(username) && notEnded(t));
}

export function allTournaments() {
  return Array.from(tournaments.values()).filter((t) => t.status !== "ended");
}
