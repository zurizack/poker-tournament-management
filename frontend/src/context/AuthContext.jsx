import { createContext, useContext, useEffect, useState } from "react";
import { api } from "../lib/api";
import { setUnauthorizedHandler } from "../lib/authEvents";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [auth, setAuth] = useState(() => {
    const token = localStorage.getItem("managerToken");
    const username = localStorage.getItem("managerUsername");
    return token && username ? { token, username } : null;
  });

  useEffect(() => {
    if (auth) {
      localStorage.setItem("managerToken", auth.token);
      localStorage.setItem("managerUsername", auth.username);
    } else {
      localStorage.removeItem("managerToken");
      localStorage.removeItem("managerUsername");
    }
  }, [auth]);

  // A missing/invalid/expired token surfaces from api.js (any REST 401) or
  // useTournamentSocket.js (a manager action rejected as UNAUTHENTICATED) —
  // neither can reach React context directly, so they call this instead.
  // Clears storage synchronously (not via the effect above, which would
  // race the navigation below) and hard-navigates so every open tab/socket
  // gets a clean slate rather than silently failing in place.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      localStorage.removeItem("managerToken");
      localStorage.removeItem("managerUsername");
      window.location.assign("/manager/login?expired=1");
    });
  }, []);

  async function login(username, password) {
    const { token } = await api.login(username, password);
    setAuth({ token, username });
  }

  async function signup(username, password) {
    const { token } = await api.signup(username, password);
    setAuth({ token, username });
  }

  // Used by the Google OAuth callback page, which already has a signed
  // token/username pair from the backend redirect.
  function loginWithToken(token, username) {
    setAuth({ token, username });
  }

  function logout() {
    setAuth(null);
  }

  return (
    <AuthContext.Provider
      value={{
        token: auth?.token ?? null,
        username: auth?.username ?? null,
        isAuthenticated: Boolean(auth),
        login,
        signup,
        loginWithToken,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}
