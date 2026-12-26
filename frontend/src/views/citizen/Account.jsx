import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { useAuth } from "../../context/AuthContext.jsx";
import {
  CheckCircle2,
  Wallet,
  LogOut,
  Copy,
  Check,
  KeyRound,
  Building2,
  ArrowRight,
  Bell,
  ShieldCheck,
  X,
} from "lucide-react";

const PREFS_KEY = "titlelock_profile_prefs_v1";

export function Account() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [confirmLogout, setConfirmLogout] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [copiedWallet, setCopiedWallet] = useState(false);
  const [savedNotice, setSavedNotice] = useState("");

  const [prefs, setPrefs] = useState(() => {
    try {
      const stored = localStorage.getItem(PREFS_KEY);
      if (stored) return JSON.parse(stored);
    } catch {
      // Ignore storage read error
    }
    return {
      transferAlerts: true,
      encumbranceAlerts: true,
      successionNotices: true,
    };
  });

  useEffect(() => {
    if (!confirmLogout) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape" && !signingOut) setConfirmLogout(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [confirmLogout, signingOut]);

  const walletAddress = user?.wallet || "0x742d35Cc6634C0532925a3b844Bc454e4438f44e";
  const initials = (user?.name || user?.username || "CZ")
    .split(" ")
    .map((n) => n[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  function copyWallet() {
    navigator.clipboard?.writeText(walletAddress);
    setCopiedWallet(true);
    setTimeout(() => setCopiedWallet(false), 2000);
  }

  function togglePref(key) {
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      setSavedNotice("Preferences saved");
      setTimeout(() => setSavedNotice(""), 2000);
    } catch {
      // Ignore storage write error
    }
  }

  async function handleConfirmLogout() {
    setSigningOut(true);
    try {
      await logout();
    } finally {
      setConfirmLogout(false);
      setSigningOut(false);
      navigate("/citizen/login", { replace: true });
    }
  }

  return (
    <div className="space-y-6 text-left">
      {/* Header */}
      <header className="tl-prop-header">
        <div>
          <h1>Profile & identity</h1>
          <p>Authenticated identity, sovereign title wallet, alert preferences, and session controls.</p>
        </div>
        <div className="tl-prop-header-actions">
          <button
            type="button"
            onClick={() => setConfirmLogout(true)}
            className="tl-btn-danger"
          >
            <LogOut size={15} />
            <span>Log out</span>
          </button>
        </div>
      </header>

      {/* Identity Card */}
      <section className="rounded-xl border border-[#dfd9ca] bg-[#fffdf9] p-6 shadow-sm space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#ebe6d9] pb-5">
          <div className="flex items-center gap-4">
            <div className="h-14 w-14 rounded-xl bg-[#1b3b2f] text-[#f4dfab] flex items-center justify-center font-bold text-lg">
              {initials}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-lg font-bold text-[#18201d]">{user?.name || "Citizen"}</h2>
                <span className="inline-flex items-center gap-1 rounded-md bg-[#eff5f1] border border-[#cde0d3] text-[#1b5e43] px-2 py-0.5 text-[10px] font-bold uppercase">
                  <ShieldCheck size={11} />
                  {user?.identity_status || "VERIFIED"}
                </span>
              </div>
              <p className="text-xs text-[#5d6661] mt-0.5">
                {user?.organization || "Independent Citizen Landholder"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link to="/citizen/my-properties" className="tl-btn-secondary">
              <Building2 size={14} />
              <span>My properties</span>
            </Link>
            <Link to="/citizen/key-recovery" className="tl-btn-secondary">
              <KeyRound size={14} />
              <span>Key recovery</span>
            </Link>
          </div>
        </div>

        {/* Profile Attributes */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="p-3.5 bg-[#f6f3ea] rounded-lg border border-[#e6e0d2]">
            <span className="text-[#5d6661] block">Citizen ID</span>
            <span className="font-mono font-bold text-[#18201d] mt-1 block">{user?.id || "—"}</span>
          </div>
          <div className="p-3.5 bg-[#f6f3ea] rounded-lg border border-[#e6e0d2]">
            <span className="text-[#5d6661] block">Registered Email</span>
            <span className="font-semibold text-[#18201d] mt-1 block break-all">{user?.email || "—"}</span>
          </div>
          <div className="p-3.5 bg-[#f6f3ea] rounded-lg border border-[#e6e0d2]">
            <span className="text-[#5d6661] block">Phone Number</span>
            <span className="font-mono font-semibold text-[#18201d] mt-1 block">
              {user?.phone ? `+91 ${user.phone}` : "Verified session"}
            </span>
          </div>
          <div className="p-3.5 bg-[#f6f3ea] rounded-lg border border-[#e6e0d2]">
            <span className="text-[#5d6661] block">Account Status</span>
            <span
              className={`font-bold mt-1 block ${
                user?.account_status === "DECEASED" ? "text-[#b42318]" : "text-[#1b5e43]"
              }`}
            >
              {user?.account_status || "ACTIVE"}
            </span>
          </div>
        </div>

        {/* Assigned Roles */}
        <div>
          <span className="text-xs font-bold text-[#18201d] block mb-2">Assigned Portal Roles</span>
          <div className="flex flex-wrap gap-2">
            {(user?.roles || ["OWNER"]).map((r) => (
              <span
                key={r}
                className="px-2.5 py-1 rounded-md bg-[#f5f1e6] text-[#1b3b2f] border border-[#dcd5c5] text-xs font-bold font-mono"
              >
                {r}
              </span>
            ))}
          </div>
        </div>

        {/* Sovereign Title Wallet */}
        <div className="p-4 bg-[#f6f3ea] rounded-xl border border-[#e6e0d2] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-xs text-[#18201d]">
              <Wallet className="h-4 w-4 text-[#8c6229]" />
              <span>Cryptographic Title Wallet</span>
            </div>
            <button
              type="button"
              onClick={copyWallet}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#dcd5c5] bg-[#fffdf9] text-[11px] font-semibold text-[#18201d] hover:bg-[#efeadd]"
            >
              {copiedWallet ? <Check size={12} className="text-[#1b5e43]" /> : <Copy size={12} />}
              <span>{copiedWallet ? "Copied" : "Copy address"}</span>
            </button>
          </div>
          <div className="font-mono text-xs text-[#18201d] bg-[#fffdf9] p-2.5 rounded-lg border border-[#e2ddd0] break-all">
            {walletAddress}
          </div>
          <p className="text-[11px] text-[#5d6661]">
            Sovereign credential used for signing statutory deed petitions and verifying on-chain title receipts.
          </p>
        </div>

        {/* Registry Alert Preferences */}
        <div className="border-t border-[#ebe6d9] pt-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold text-[#18201d]">
              <Bell size={14} className="text-[#8c6229]" />
              <span>Registry Alert Preferences</span>
            </div>
            {savedNotice && <span className="text-[11px] font-semibold text-[#1b5e43]">{savedNotice}</span>}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            {[
              ["transferAlerts", "Deed transfer petitions", "Notify on buyer/owner requests"],
              ["encumbranceAlerts", "Lien & mortgage updates", "Alert when bank charges change"],
              ["successionNotices", "Succession & nominee status", "Statutory heir verification notices"],
            ].map(([key, title, desc]) => (
              <label
                key={key}
                className="flex items-start gap-2.5 p-3 rounded-lg border border-[#e2ddd0] bg-[#fcfaf4] cursor-pointer hover:border-[#bfb59e]"
              >
                <input
                  type="checkbox"
                  checked={Boolean(prefs[key])}
                  onChange={() => togglePref(key)}
                  className="mt-0.5 accent-[#1b3b2f]"
                />
                <span>
                  <strong className="block text-[#18201d]">{title}</strong>
                  <small className="text-[#5d6661] text-[11px]">{desc}</small>
                </span>
              </label>
            ))}
          </div>
        </div>

        {/* Statutory Permissions */}
        <div className="border-t border-[#ebe6d9] pt-5">
          <span className="text-xs font-bold text-[#18201d] block mb-2.5">Statutory Permissions</span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            {(user?.permissions && user.permissions.length > 0
              ? user.permissions
              : [
                  "CAN_VIEW_OWNED_TITLES",
                  "CAN_ISSUE_SELL_TOKENS",
                  "CAN_APPROVE_TRANSFERS",
                  "CAN_RECEIVE_DEED_NOTICES",
                ]
            ).map((perm, idx) => (
              <div
                key={idx}
                className="p-2.5 rounded-lg border border-[#e6e0d2] bg-[#fcfaf4] flex items-center gap-2"
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-[#1b5e43]" />
                <span className="font-mono text-[11px] text-[#18201d]">{perm}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Session Footer with Logout */}
        <div className="border-t border-[#ebe6d9] pt-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <Link to="/citizen/notifications" className="inline-flex items-center gap-1 font-semibold text-[#1b3b2f] hover:underline">
              <span>Notifications</span>
              <ArrowRight size={13} />
            </Link>
            <Link to="/citizen/transfers" className="inline-flex items-center gap-1 font-semibold text-[#1b3b2f] hover:underline">
              <span>Transactions</span>
              <ArrowRight size={13} />
            </Link>
          </div>
          <button
            type="button"
            onClick={() => setConfirmLogout(true)}
            className="tl-btn-danger"
          >
            <LogOut size={15} />
            <span>Log out</span>
          </button>
        </div>
      </section>

      {/* Logout Confirmation Modal */}
      <AnimatePresence>
        {confirmLogout && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="tl-modal-backdrop"
            onClick={() => {
              if (!signingOut) setConfirmLogout(false);
            }}
          >
            <motion.div
              initial={{ opacity: 0, y: 12, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.97 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="w-full max-w-md rounded-2xl border border-[#dcd5c5] bg-[#fffdf9] p-6 shadow-2xl space-y-4"
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-labelledby="logout-confirm-title"
              aria-describedby="logout-confirm-desc"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-xl bg-[#fef2f2] border border-[#fecaca] text-[#b42318] flex items-center justify-center shrink-0">
                    <LogOut size={18} />
                  </div>
                  <div>
                    <h3 id="logout-confirm-title" className="text-base font-bold text-[#18201d]">
                      Sign out of TitleLock?
                    </h3>
                    <p id="logout-confirm-desc" className="text-xs text-[#5d6661] mt-1">
                      You will need to sign in again with your phone OTP to access your citizen workspace.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={signingOut}
                  onClick={() => setConfirmLogout(false)}
                  className="p-1.5 rounded-lg text-[#5d6661] hover:bg-[#f2eee4]"
                  aria-label="Close confirmation"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={signingOut}
                  onClick={() => setConfirmLogout(false)}
                  className="tl-btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={signingOut}
                  onClick={handleConfirmLogout}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#b42318] px-4 py-2 text-xs font-semibold text-white hover:bg-[#991b1b] disabled:opacity-60"
                >
                  <LogOut size={14} />
                  <span>{signingOut ? "Signing out…" : "Confirm log out"}</span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default Account;
