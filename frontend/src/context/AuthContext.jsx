import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { apiPost, logout as apiLogout, recordActivity, refreshIfActive, setSession, setUnauthorizedHandler } from "../lib/api.js";

const AuthContext = createContext(null);
function sessionUser(user) {
  return { ...user, roles: [user.role], active_role: user.role };
}

const unsupported = async () => ({ ok: false, error: "Use phone or registrar OTP sign-in." });

function errorResult(error) {
  return { ok: false, error: error?.message || "Authentication failed. Please try again." };
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [logoutError, setLogoutError] = useState("");

  useEffect(() => {
    setUnauthorizedHandler(() => setUser(null));
    const activity = () => {
      recordActivity();
      refreshIfActive().catch(() => {});
    };
    window.addEventListener("pointerdown", activity);
    window.addEventListener("keydown", activity);
    window.addEventListener("scroll", activity, true);
    const timer = window.setInterval(() => refreshIfActive().catch(() => {}), 15_000);
    return () => {
      setUnauthorizedHandler(null);
      window.removeEventListener("pointerdown", activity);
      window.removeEventListener("keydown", activity);
      window.removeEventListener("scroll", activity, true);
      window.clearInterval(timer);
    };
  }, []);

  async function startSession(authenticate) {
    try {
      const response = await authenticate();
      setSession(response);
      const liveUser = sessionUser(response.user);
      setLogoutError("");
      setUser(liveUser);
      return { ok: true, user: liveUser };
    } catch (error) {
      return errorResult(error);
    }
  }


  const value = useMemo(() => {
    const roles = user?.roles || [];
    return {
      user, loading: false, isAuthenticated: Boolean(user), roles,
      activeRole: user?.active_role || user?.role,
      isCitizen: roles.some((role) => ["CITIZEN", "OWNER", "BUYER", "NOMINEE"].includes(role)),
      isRegistrar: roles.includes("REGISTRAR"), isAuditor: roles.includes("AUDITOR"), isBank: roles.includes("BANK"),
      isDeceased: false, isRestricted: false,
      loginCitizenOtp: (phone, code, challenge_id) => startSession(() =>
        apiPost("/auth/citizen/otp/verify", { phone, code, challenge_id })),
      loginRegistrarOtp: (badge, code, challenge_id) => startSession(() =>
        apiPost("/auth/registrar/otp/verify", { badge, code, challenge_id })),
      loginCitizen: unsupported, loginRegistrar: unsupported, loginAuditor: unsupported,
      loginBank: unsupported, loginDigiLocker: unsupported, switchWorkspace: unsupported,
      signup: (challenge_id, code, full_name) => startSession(() => apiPost("/auth/signup", { challenge_id, code, full_name })),
      logout: async () => {
        try {
          await apiLogout();
          setUser(null);
          setLogoutError("");
        } catch {
          setLogoutError("Sign out failed. Please retry before leaving this device.");
        }
      },
      resetDemoData: () => {},
    };
  }, [user]);

  return <AuthContext.Provider value={value}>{logoutError && <p role="alert">{logoutError}</p>}{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within an AuthProvider");
  return context;
}
