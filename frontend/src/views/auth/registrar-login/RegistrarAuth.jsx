import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { AlertCircle, ArrowLeft, ArrowRight, BadgeCheck } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext.jsx';
import { Brand } from '../../../components/redesign/Brand.jsx';

import { apiPost } from '../../../lib/api.js';
import { OtpField } from '../citizen-login/OtpField.jsx';

const DEMO_BADGE = 'GOV-REG-0182';

export function RegistrarAuth() {
  const { loginRegistrarOtp, isRegistrar } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [badge, setBadge] = useState('');
  const [challengeId, setChallengeId] = useState('');
  const [demoCode, setDemoCode] = useState('');
  const [code, setCode] = useState('');
  const form = useRef(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const requested = location.state?.from?.pathname;
  const destination = requested?.startsWith('/registrar/') && !/^\/registrar\/login\/?$/.test(requested)
    ? requested
    : '/registrar/transfer-desk';

  useEffect(() => {
    if (isRegistrar) navigate(destination, { replace: true });
  }, [isRegistrar, destination, navigate]);

  useEffect(() => {
    if (/^[0-9]{6}$/.test(code)) form.current?.requestSubmit();
  }, [code]);

  function resetOtp() {
    setChallengeId('');
    setDemoCode('');
    setCode('');
    setError('');
  }

  async function requestCode() {
    setBusy(true);
    setError('');
    try {
      const challenge = await apiPost('/auth/registrar/otp/request', { badge });
      setCode('');
      setChallengeId(challenge.challenge_id);
      setDemoCode(challenge.demo_code || '');
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    if (!challengeId) {
      await requestCode();
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await loginRegistrarOtp(badge, code, challengeId);
      if (!result.ok) setError(result.error || 'Unable to sign in.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="tl-login tl-auth-compact tl-registrar-login">
      <div className="tl-login-art" aria-hidden="true"/>
      <div className="tl-login-shade" aria-hidden="true"/>
      <header className="tl-login-top">
        <Link to="/"><Brand subtitle="REGISTRAR PORTAL"/></Link>
        <Link className="tl-back-link" to="/"><ArrowLeft size={16} aria-hidden="true"/> Public map</Link>
      </header>
      <div className="tl-login-grid">
        <motion.section
          className="tl-login-card"
          aria-labelledby="registrar-login-title"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: .3, ease: [.22, 1, .36, 1] }}
        >
          <h1 id="registrar-login-title">Registrar sign in</h1>
          <p className="tl-login-subtitle">Enter your assigned badge to request an OTP for its registered phone number.</p>
          {!challengeId&&<div className="tl-demo-info">
            <BadgeCheck size={18} aria-hidden="true"/>
            <span>Use an enrolled test badge and check the local OTP inbox.</span>
          </div>}
          <form ref={form} className="tl-auth-form" onSubmit={submit} aria-busy={busy}>
            <label htmlFor="registrar-badge">Registrar badge</label>
            <div className="tl-auth-field">
              <input id="registrar-badge" name="badge" autoComplete="username"
                autoCapitalize="characters" spellCheck={false} placeholder={DEMO_BADGE}
                value={badge} onChange={event => { setBadge(event.target.value); resetOtp(); }}
                maxLength={40} disabled={busy} required/>
            </div>
            {challengeId&&<div className="tl-registrar-otp">
              <label htmlFor="registrar-otp">One-time password</label>
              <OtpField id="registrar-otp" value={code} onChange={setCode} disabled={busy}/>
              <div className="tl-signup-otp-actions">
                <p role="status">Check the local OTP inbox. Codes expire in 5 minutes.{demoCode ? <> Demo OTP: <strong>{demoCode}</strong></> : null}</p>
                <button type="button" disabled={busy} onClick={requestCode}>Get a new OTP</button>
              </div>
            </div>}
            {error && <p role="alert" className="tl-auth-error"><AlertCircle size={17} aria-hidden="true"/>{error}</p>}
            <button className="tl-gold-button tl-login-submit" disabled={busy || Boolean(challengeId&&!/^[0-9]{6}$/.test(code))} type="submit">
              {busy ? 'Please wait…' : challengeId ? 'Sign in' : 'Get OTP'} <ArrowRight size={18} aria-hidden="true"/>
            </button>
          </form>
          {!challengeId&&<div className="tl-auth-demo">
            <button type="button" className="tl-demo-toggle" disabled={busy} onClick={() => { setBadge(DEMO_BADGE); resetOtp(); }}>
              Use test badge <span>{DEMO_BADGE}</span>
            </button>
          </div>}
        </motion.section>
      </div>
    </main>
  );
}
