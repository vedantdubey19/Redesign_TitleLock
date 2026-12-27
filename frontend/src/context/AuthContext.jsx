import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { apiPost, currentSession, logout as apiLogout, setUnauthorizedHandler } from "../lib/api.js";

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
  const [loading, setLoading] = useState(true);
  const [logoutError, setLogoutError] = useState("");

  useEffect(() => {
    let active = true;
    localStorage.removeItem("land_registry_token");
    setUnauthorizedHandler(() => setUser(null));
    currentSession()
      .then(session => { if (active) setUser(sessionUser(session)); })
      .catch(() => { if (active) setUser(null); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; setUnauthorizedHandler(null); };
  }, []);

  async function startSession(authenticate) {
    try {
      const liveUser = sessionUser(await authenticate());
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
      user, loading, isAuthenticated: Boolean(user), roles,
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
      signup: unsupported,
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
  }, [user, loading]);

  return <AuthContext.Provider value={value}>{logoutError && <p role="alert">{logoutError}</p>}{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within an AuthProvider");
  return context;
}
