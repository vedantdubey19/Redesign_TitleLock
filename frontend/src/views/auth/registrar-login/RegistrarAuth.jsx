import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, BadgeCheck } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext.jsx';
import { PortalLogin } from '../PortalLogin.jsx';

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
  const [retryAt, setRetryAt] = useState(0);

  const requested = location.state?.from?.pathname;
  const destination = requested?.startsWith('/registrar/') && !/^\/registrar\/login\/?$/.test(requested)
    ? requested
    : '/registrar/dashboard';

  useEffect(() => {
    if (isRegistrar) navigate(destination, { replace: true });
  }, [isRegistrar, destination, navigate]);

  useEffect(() => {
    if (/^[0-9]{6}$/.test(code)) form.current?.requestSubmit();
  }, [code]);

  useEffect(() => {
    if (!retryAt) return;
    const timer = setTimeout(() => setRetryAt(0), Math.max(0, retryAt - Date.now()));
    return () => clearTimeout(timer);
  }, [retryAt]);

  function resetOtp() {
    setRetryAt(0);
    setChallengeId('');
    setDemoCode('');
    setCode('');
    setError('');
  }

  async function requestCode() {
    setBusy(true);
    setError('');
    try {
      const challenge = await apiPost('/auth/registrar/otp/request', { badge: badge.trim() });
      setCode('');
      setChallengeId(challenge.challenge_id);
      setDemoCode(challenge.demo_code || '');
      setRetryAt(Date.now() + 60000);
    } catch (failure) {
      if (failure.retryAfter > 0) setRetryAt(Date.now() + failure.retryAfter * 1000);
      else setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  async function submit(event) {
    event.preventDefault();
    if (busy || !challengeId) return;
    setBusy(true);
    setError('');
    try {
      const result = await loginRegistrarOtp(badge.trim(), code, challengeId);
      if (!result.ok) {
        setCode('');
        setError(result.error || 'Unable to sign in.');
        form.current?.querySelector('#registrar-otp')?.focus();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <PortalLogin portal="Registrar" otpActive={Boolean(challengeId)}
      description="Review transfer petitions, look up parcels and check ownership records for your district.">
      {!challengeId && <div className="tl-demo-info">
        <BadgeCheck size={19} aria-hidden="true" />
        <span>Request a one-time code using your registrar badge.</span>
      </div>}
      <form ref={form} className="tl-auth-form" onSubmit={submit} aria-busy={busy}>
        <label htmlFor="registrar-badge">Registrar badge</label>
        <div className="tl-auth-field">
          <input id="registrar-badge" name="badge" autoComplete="username"
            autoCapitalize="characters" spellCheck={false} placeholder="Badge ID"
            value={badge} onChange={event => { setBadge(event.target.value); resetOtp(); }}
            maxLength={40} disabled={busy} required />
        </div>
        {challengeId && <>
          <label htmlFor="registrar-otp">One-time password</label>
          <OtpField id="registrar-otp" value={code} onChange={setCode} disabled={busy} />
          <p role="status" className="tl-login-help">
            {demoCode ? <>Demo OTP <strong>{demoCode}</strong></> : 'Check the local OTP inbox.'} Codes expire in 5 minutes.
          </p>
        </>}
        {error && <p role="alert" className="tl-auth-error"><AlertCircle size={17} aria-hidden="true" />{error}</p>}
        {retryAt > 0 && <p className="tl-login-help" role="status">
          You can request another code at {new Date(retryAt).toLocaleTimeString()}.
        </p>}
        <button className="tl-demo-toggle" type="button" disabled={busy || !badge.trim() || retryAt > 0} onClick={requestCode}>
          {challengeId ? 'Get a new OTP' : 'Get OTP'}
        </button>
        <button className="tl-gold-button tl-login-submit" disabled={busy || !challengeId || !/^[0-9]{6}$/.test(code)} type="submit">
          {busy ? 'Please wait…' : 'Login'} <ArrowRight size={18} aria-hidden="true" />
        </button>
      </form>
      {!challengeId && <div className="tl-auth-demo">
        <button type="button" className="tl-demo-toggle" disabled={busy} onClick={() => { setBadge(DEMO_BADGE); resetOtp(); }}>
          Use test badge <span>{DEMO_BADGE}</span>
        </button>
      </div>}
    </PortalLogin>
  );
}
