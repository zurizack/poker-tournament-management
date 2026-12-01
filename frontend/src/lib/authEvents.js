// Tiny pub/sub so plain modules (api.js, useTournamentSocket.js) can signal
// "the manager's session is no longer valid" without importing AuthContext
// directly — AuthContext itself imports api.js, so a direct import the other
// way would be circular. AuthContext registers the one real handler on
// mount; everything else just calls notifyUnauthorized().
let handler = null;

export function setUnauthorizedHandler(fn) {
  handler = fn;
}

export function notifyUnauthorized() {
  handler?.();
}
