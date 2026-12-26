import React, { useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { useAuth } from "../../context/AuthContext.jsx";
import { Home, FileText, ArrowRightLeft, Bell, Search } from "lucide-react";
import { Brand } from "../redesign/Brand.jsx";

export function CitizenShell({ children }) {
  const { user, isDeceased } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");

  const name = user?.name || user?.username || "Citizen";
  const initials = name
    .split(" ")
    .map((n) => n[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const primary = [
    ["/", "Dashboard", Home],
    ["/citizen/my-properties", "My Properties", FileText],
    ["/citizen/transfers", "Transactions", ArrowRightLeft],
  ];

  function item([to, label, Icon]) {
    return (
      <NavLink
        key={to}
        to={to}
        end={to === "/"}
        title={label}
        aria-label={label}
        className={({ isActive }) => "tl-citizen-link " + (isActive ? "active" : "")}
      >
        <Icon size={19} aria-hidden="true" />
        <span>{label}</span>
      </NavLink>
    );
  }

  return (
    <div className="tl-citizen">
      <div className="tl-citizen-main">
        <header className="tl-citizen-header tl-workspace-header">
          <Link to="/" className="tl-workspace-brand" aria-label="TitleLock map dashboard">
            <Brand subtitle="CITIZEN PORTAL" />
          </Link>
          <nav className="tl-workspace-nav" aria-label="Citizen navigation">
            {primary.map(item)}
          </nav>
          <form
            className="tl-citizen-search"
            onSubmit={(e) => {
              e.preventDefault();
              if (search.trim()) navigate("/?ulpin=" + encodeURIComponent(search.trim()));
            }}
          >
            <Search size={17} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search ULPIN"
              placeholder="Search parcel ID (ULPIN)…"
            />
          </form>
          <div className="tl-citizen-top-actions">
            <Link to="/citizen/notifications" title="Notifications" aria-label="Notifications">
              <Bell size={19} />
            </Link>
            <Link
              to="/citizen/account"
              className="tl-user-trigger"
              title="Profile & Identity"
              aria-label="Open profile page"
            >
              <span className="tl-avatar">{initials}</span>
            </Link>
          </div>
        </header>
        <main className="tl-citizen-content" id="workspace">
          {isDeceased && (
            <div className="tl-citizen-warning">
              Deceased account — transfers locked.{" "}
              <Link to="/citizen/succession">View succession case</Link>
            </div>
          )}
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25 }}
          >
            {children}
          </motion.div>
        </main>
        <footer className="tl-citizen-footer">
          <span>© TitleLock · Land records assistance</span>
          <Link to="/">Public map</Link>
        </footer>
      </div>
    </div>
  );
}
