# TODO

Priorities: **P0** = critical/blocking, **P1** = important, **P2** = nice-to-have. Ranked in execution order within each tier. Subject to reprioritization.

## P0 — Critical (fix first, in this exact order)

1. [x] **[P0 · Bugs & Stability] Projector / Laptop sleep & stale clock/entries after wake** — **Completed**
   During live tournaments, the laptop sleeps/turns off the display, causing the projector to drop to a blue/idle screen. Waking it requires moving the mouse, and the clock + entries count stayed stale until a manual page refresh.
   - **Root cause:** the backend clock was already server-authoritative and correct (`backend/src/tournamentClock.js` tracks an absolute `levelEndTimestamp`; `backend/src/index.js` ticks + broadcasts every second regardless of connections). The bug was client-side in `frontend/src/hooks/useTournamentSocket.js`: `tournament:join` (which joins the Socket.IO room) only ran once, in the mount effect. When the laptop slept, the socket disconnected; on wake, socket.io auto-reconnected with a **new** socket id, but the code never re-joined the room on that reconnect — so the client silently stopped receiving any further `tournament:state` broadcasts (clock, entries, everything) until a full page reload remounted the hook.
   - **Fix:**
     - `useTournamentSocket.js` now re-emits `tournament:join` on every `connect` event (covers initial connect *and* every reconnect), plus a belt-and-suspenders resync on `visibilitychange`/`focus` in case socket.io's own reconnect bookkeeping lags behind.
     - Added `frontend/src/hooks/useAnchoredRemainingMs.js`: anchors the last broadcast's `(status, remainingMs)` to a `performance.now()` reading and interpolates locally between broadcasts, so the on-screen countdown ticks smoothly through brief drops instead of visibly freezing; every new broadcast resets the anchor. Wired into `ClockDisplay.jsx`.
     - Added `frontend/src/hooks/useWakeLock.js` (Screen Wake Lock API, re-acquires on `visibilitychange` since the browser auto-releases it when a tab is hidden) and wired it into `PlayerView.jsx` (projector) and `TournamentManagerPage.jsx` (manager's Clock tab). Unsupported browsers show a fallback hint (new `clockView.wakeLockUnsupported` key in `en.js`/`he.js`) to disable device sleep/screensaver manually.
   - **Operational note (still applies as defense-in-depth):** keep Windows power/sleep settings in mind for projector setups — Wake Lock keeps the *display* on but isn't a substitute for sane OS power settings on every browser/OS combo.

2. [x] **[P0 · Bugs & Stability] Level-up chime / buzzer doesn't play on Player/Projector view** — **Completed**
   Sound played correctly on the manager's phone, but did NOT play on a friend's screen / projector connected via tournament PIN (`/play/:tournamentId`).
   - **Root cause:** not a detection or role-based bug — `ClockDisplay.jsx` and `useLevelEndChime.js` run identically for the manager and player/projector views, and the backend sends the same `tournament.getState()` to every socket in the room (confirmed no role-based filtering in `backend/src/index.js`). The real cause is the Web Audio autoplay policy: every `AudioContext` starts `"suspended"` and browsers only allow resuming it from inside a user-gesture handler (click/tap/key). A manager's phone always gets a gesture almost immediately (tapping Start/Pause/Skip is itself a gesture, unlocking audio for that tab), but a read-only projector/PlayerView tab that nobody ever touches has no such gesture — its `AudioContext` can stay `"suspended"` for the entire tournament, so every scheduled tone silently produces no sound.
   - **Fix:** `useLevelEndChime.js` now tracks and returns `audioUnlocked` (via the `AudioContext`'s `statechange` event). `ClockDisplay.jsx` shows a small, auto-dismissing "🔈 Tap to enable the level-end sound on this screen" prompt (new `clock.enableSoundPrompt` key in `en.js`/`he.js`) whenever sound isn't muted and the context is still locked; tapping it calls the existing `playTestSound()`, which unlocks the context and plays an audible confirmation tone, and the prompt disappears automatically once unlocked. No change was needed to level-transition/chime-timing logic — it was already correct and already worked once audio was unlocked.
   - **Verification:** ran the app live (real backend + frontend, a fresh test tournament). A freshly opened `/play/:id` tab (zero prior interaction, simulating an untouched projector) showed the enable-sound prompt; tapping it made the prompt disappear and confirmed (via `AudioContext.state`) that the context moved to `"running"`. The manager's Clock tab showed the same prompt on first load and it disappeared the instant "Start" was clicked — reproducing the exact asymmetry from the bug report and confirming the fix addresses it on both sides. `oxlint` and `npm run build` clean on touched files.

3. **[P0 · Bugs & Stability] Prize pool & payout calculation audit**
   Verify that Total Prize Pool and payout calculations include ALL entries (initial buy-ins, re-buys, and add-ons), not just initial entries, and that totals stay accurate after live edits mid-tournament.

## P1 — Important (next up, in execution order)

4. **[P1 · UX & Parity] Manager vs. Player UI & behavior parity**
   Keep the clock screen experience consistent between Manager and Player views; differences should be limited to admin controls/permissions, not core display/behavior.

5. **[P1 · Tech/Infra] Persist manager accounts beyond server restarts/redeploys**
   Currently in-memory (per README — confirmed still accurate as of this writing); needs durable persistence. Independent infra work, low risk to parallelize with other items.

6. **[P1 · Features] Tournament setup economics & defaults**
   - Separate Buy-in from Fee (house/rake) with clear Prize Pool vs. Fee visibility.
   - Currency / unit selector (e.g., ₪ / $ / €) and consistent number formatting.
   - Explicit Re-buy chips, Add-on chips, Add-on price, and Add-on availability level/break.
   - Sane defaults and validation/warnings before Launch Tournament Now (e.g., when Buy-in/Re-buy is 0).
   - Directly reinforces the P0 #3 payout audit — same money-correctness surface, do shortly after.

7. **[P1 · Features] Two-tier player management modes**
   - Casual / Home-game mode: quick entry & re-buy counts without requiring named player profiles.
   - Pro / CRM mode: player profiles (name, phone, optional address) with tournament history, total buy-in/spend, total winnings/cashes, and lifetime net balance.
   - Larger foundational feature; several P2 items (payouts/deals, table management) read more naturally once this exists.

## P2 — Nice-to-have (later, in execution order)

8. **[P2 · UX & Parity] Setup UX & scheduling clarity**
   - Clarify Save as Template vs. Launch Tournament Now (especially given auto-save on launch).
   - Scheduled start time, recurring break cadence (every N levels), and estimated late-reg end time.
   - Natural follow-on to #6 (same setup-flow screens).

9. **[P2 · Features] Blind structure builder upgrades**
   - Quick presets (Turbo / Standard / Deepstack) and auto-multiplier generator (e.g., x1.5 / x2).
   - Modern BB Ante support and live Average Stack vs. Blinds display.

10. **[P2 · Features] Payouts, deals & non-cash rewards**
    - Chop / Deal / ICM adjustment flow at the end of a tournament without breaking history.
    - Non-cash / ticket rewards and tournament entry tickets.

11. **[P2 · Features] Tournament formats & Bounty modes**
    Support tournament format variants including Standard Freezeout/Rebuy, Bounty (KO / PKO), Mystery Bounty, and Satellite/Ticket events (tracking bounty pools, knockouts, and payouts).

12. **[P2 · Features] Table management & balancing**
    View all tables and their seated players, move players between tables, open or close tables, and auto-balance / break tables by distributing players evenly across active tables.

---

_Last updated: 2026-12-20 (P0 #1, P0 #2 completed)_
