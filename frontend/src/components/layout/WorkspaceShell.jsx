import React, { useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { Search } from "lucide-react";
import { Brand } from "../redesign/Brand.jsx";
import { useAuth } from "../../context/AuthContext.jsx";

export function WorkspaceShell({ portal, dashboard, primary, searchUrl, actions, children, footer }) {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const initials = (user?.name || user?.username || portal).trim().split(/\s+/)
    .slice(0, 2).map(word => word[0]).join("").toUpperCase();

  return (
    <div className={"tl-citizen" + (portal === "Registrar" ? " reg-shell" : "")}>
      <div className="tl-citizen-main">
        <header className="tl-citizen-header tl-workspace-header">
          <Link to={dashboard} className="tl-workspace-brand" aria-label={portal + " dashboard"}>
            <Brand subtitle={portal.toUpperCase() + " PORTAL"} />
          </Link>
          {primary && <nav className="tl-workspace-nav" aria-label={portal + " navigation"}>
            {primary.map(([to, label, Icon]) => (
              <NavLink key={to} to={to} end={to === dashboard} title={label} aria-label={label}
                className={({ isActive }) => "tl-citizen-link " + (isActive ? "active" : "")}>
                <Icon size={19} aria-hidden="true" />
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>}
          {searchUrl && <form className="tl-citizen-search" onSubmit={event => {
            event.preventDefault();
            if (search.trim()) navigate(searchUrl + encodeURIComponent(search.trim()));
          }}>
            <Search size={17} />
            <input value={search} onChange={event => setSearch(event.target.value)}
              aria-label="Search ULPIN" placeholder="Search parcel ID (ULPIN)…" />
          </form>}
          <div className="tl-citizen-top-actions">{actions(initials)}</div>
        </header>
        <main className="tl-citizen-content" id="workspace">
          <motion.div key={location.pathname} initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>
            {children}
          </motion.div>
        </main>
        {footer}
      </div>
    </div>
  );
}
