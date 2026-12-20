import { useCallback, useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import { SERVER_URL } from "../lib/api";
import { notifyUnauthorized } from "../lib/authEvents";

// Connects to one tournament's room. Pass a token for manager pages (enables
// manager:* actions); omit it for the anonymous, read-only player view.
export function useTournamentSocket({ tournamentId, token }) {
  const [state, setState] = useState(null);
  const [connected, setConnected] = useState(false);
  // `error`: terminal — the server rejected the join (bad PIN, no such
  // tournament). `connectionIssue`: transient — the socket itself can't
  // reach the server (wrong SERVER_URL, a CORS rejection, a sleeping Render
  // instance); socket.io keeps auto-retrying, so this clears on reconnect.
  const [error, setError] = useState(null);
  const [connectionIssue, setConnectionIssue] = useState(null);
  const socketRef = useRef(null);

  useEffect(() => {
    if (!tournamentId) return;

    setState(null);
    setError(null);
    setConnectionIssue(null);

    const socket = io(SERVER_URL, { auth: token ? { token } : undefined });
    socketRef.current = socket;

    // Re-joins the tournament's room and pulls a fresh snapshot. Must run on
    // every "connect" — not just the first one — because socket.io assigns a
    // new socket id on each automatic reconnect (e.g. after the laptop/tab
    // was asleep or the network blipped), and room membership from the old
    // id doesn't carry over. Without re-joining here, the socket silently
    // stops receiving "tournament:state" broadcasts after reconnecting, and
    // the clock/entries on screen go stale until a manual page refresh.
    function joinRoom() {
      socket.emit("tournament:join", { tournamentId }, (ack) => {
        if (!ack?.ok) {
          setError(ack?.error || "Unable to join tournament");
          return;
        }
        setState(ack.state);
      });
    }

    socket.on("connect", () => {
      setConnected(true);
      setConnectionIssue(null);
      joinRoom();
    });
    socket.on("disconnect", () => setConnected(false));
    // Without this, a socket that never connects leaves the UI stuck on
    // "Connecting..." forever — the join ack below is the only other place
    // state gets set here, and it never fires if the connection itself fails.
    socket.on("connect_error", (err) => {
      setConnectionIssue(`Couldn't reach the tournament server (${err.message}). Retrying...`);
    });
    socket.on("tournament:state", setState);

    // Belt-and-suspenders resync: some sleep/wake cycles leave socket.io
    // reporting itself as still "connected" (the disconnect event is slow to
    // fire, or never does) even though the room's broadcasts stopped
    // reaching this tab while it was hidden/suspended. Re-joining whenever
    // the tab regains visibility/focus guarantees a fresh snapshot either
    // way, independent of socket.io's own reconnect bookkeeping.
    function handleResync() {
      if (document.visibilityState === "hidden") return;
      if (socket.connected) joinRoom();
    }
    document.addEventListener("visibilitychange", handleResync);
    window.addEventListener("focus", handleResync);

    return () => {
      document.removeEventListener("visibilitychange", handleResync);
      window.removeEventListener("focus", handleResync);
      socket.disconnect();
      socketRef.current = null;
    };
  }, [tournamentId, token]);

  const sendManagerAction = useCallback(
    (event, payload = {}) =>
      new Promise((resolve, reject) => {
        const socket = socketRef.current;
        if (!socket) {
          reject(new Error("Not connected"));
          return;
        }
        socket.emit(event, { tournamentId, ...payload }, (ack) => {
          if (!ack?.ok) {
            // The manager's token is missing/invalid/expired (distinct from
            // "signed in but not an admin of this tournament", which stays a
            // plain in-page error) — force a clean re-login instead of
            // leaving every tab silently failing "Unauthorized".
            if (ack?.code === "UNAUTHENTICATED") notifyUnauthorized();
            reject(new Error(ack?.error || "Action failed"));
            return;
          }
          resolve(ack);
        });
      }),
    [tournamentId],
  );

  return { state, connected, error, connectionIssue, sendManagerAction };
}
