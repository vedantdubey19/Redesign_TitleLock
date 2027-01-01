import React from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowLeft, Layers3, MapPin, ShieldCheck } from "lucide-react";
import { Brand } from "../../components/redesign/Brand.jsx";

const entrance = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0, transition: { duration: .5, ease: [.22, 1, .36, 1] } },
};

export function PortalLogin({ portal, otpActive, description, children }) {
  return (
    <main className={"tl-login tl-auth-compact" + (otpActive ? " tl-auth-otp-active" : "")}>
      <div className="tl-login-art" aria-hidden="true" />
      <div className="tl-login-shade" aria-hidden="true" />
      <motion.header className="tl-login-top" initial={{ opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }}>
        <Link to="/"><Brand subtitle={portal.toUpperCase() + " PORTAL"} /></Link>
        <Link className="tl-back-link" to="/"><ArrowLeft size={16} />Back to explorer</Link>
      </motion.header>
      <div className="tl-login-grid">
        <motion.section className="tl-login-copy" variants={{ hidden: {}, visible: { transition: { staggerChildren: .11 } } }}
          initial="hidden" animate="visible">
          <motion.div variants={entrance} className="tl-login-kicker">
            <span className="tl-kicker-line" /><MapPin size={15} /> LAND RECORDS & TITLES
          </motion.div>
          <motion.h1 variants={entrance}>Your land.<br /> Your rights.<br /> <em>Protected.</em></motion.h1>
          <motion.p variants={entrance}>{description}</motion.p>
          <motion.div variants={entrance} className="tl-login-benefits">
            <span><ShieldCheck size={19} /> Role-based access</span><span><Layers3 size={19} /> Registry records</span>
          </motion.div>
        </motion.section>
        <motion.section className="tl-login-card" aria-label={portal + " sign in"}
          initial={{ opacity: 0, y: 26, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: .55, delay: .13, ease: [.22, 1, .36, 1] }}>
          <h2>Welcome back.</h2>
          <p className="tl-login-subtitle">Sign in to your {portal.toLowerCase()} workspace.</p>
          {children}
        </motion.section>
      </div>
    </main>
  );
}
