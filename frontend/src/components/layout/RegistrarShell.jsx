import React, { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { AlertTriangle, ArrowRightLeft, FileCheck2, FileText, History, Home, Lock, LogOut, Menu, UserRound } from "lucide-react";
import { useAuth } from "../../context/AuthContext.jsx";
import { WorkspaceShell } from "./WorkspaceShell.jsx";
import { registrarPhoto } from "../../views/registrar/RegistrarAccount.jsx";
import "./registrar.css";

const navigation = [
  ["/registrar/dashboard", "Dashboard", Home],
  ["/registrar/parcels", "Parcel Explorer", FileText],
  ["/registrar/transfers", "Transfer Petitions", ArrowRightLeft],
  ["/registrar/succession", "Succession Reviews", FileCheck2],
  ["/registrar/risk-review", "Risk Reviews", AlertTriangle],
  ["/registrar/frozen-parcels", "Frozen Parcels", Lock],
  ["/registrar/audit", "Immutable Audit Log", History],
];

function RegistrarActions({ initials }) {
  const { user, logout } = useAuth();
  const photo = registrarPhoto(user);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const actions = useRef(null);
  const [open, setOpen] = useState(null);

  useEffect(() => {
    setOpen(null);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    function dismiss(event) {
      if (!actions.current?.contains(event.target)) setOpen(null);
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);

  return (
    <div className="tl-workspace-profile reg-header-actions" ref={actions}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(null); }}
      onKeyDown={event => {
        if (event.key === "Escape" && open) {
          actions.current.querySelector('[aria-expanded="true"]').focus();
          setOpen(null);
        }
      }}>
      <button type="button" className="tl-citizen-link" aria-label="Registrar navigation"
        aria-expanded={open === "navigation"} onClick={() => setOpen(open === "navigation" ? null : "navigation")}>
        <Menu size={20} aria-hidden="true" />
      </button>
      {open === "navigation" && <nav className="tl-account-menu" aria-label="Registrar pages">
        {navigation.map(([to, label, Icon]) => (
          <NavLink key={to} to={to} onClick={() => setOpen(null)}>
            <Icon aria-hidden="true" />{label}
          </NavLink>
        ))}
      </nav>}
      <button className="tl-user-trigger" aria-label={user.name + " profile"} aria-expanded={open === "profile"}
        title={user.name} onClick={() => setOpen(open === "profile" ? null : "profile")}>
        <span className="tl-avatar">{photo ? <img src={photo} alt="" /> : initials}</span>
      </button>
      {open === "profile" && <div className="tl-account-menu">
        <div className="tl-account-identity"><strong>{user.name}</strong><small>{user.badge}</small></div>
        <Link to="/registrar/account" onClick={() => setOpen(null)}><UserRound size={17} />My profile</Link>
        <button className="tl-logout" onClick={async () => {
          await logout();
          navigate("/registrar/login", { replace: true });
        }}><LogOut size={17} />Sign out</button>
      </div>}
    </div>
  );
}

export function RegistrarShell({ children }) {
  return (
    <WorkspaceShell portal="Registrar" dashboard="/registrar/dashboard"
      actions={initials => <RegistrarActions initials={initials} />}>
      {children}
    </WorkspaceShell>
  );
}
