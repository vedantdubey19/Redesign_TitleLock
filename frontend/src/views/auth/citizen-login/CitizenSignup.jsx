import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, UserRound } from 'lucide-react';
import { IndianPhoneField, publicError } from './IndianPhoneField.jsx';
import { OtpField } from './OtpField.jsx';
import { apiPost } from '../../../lib/api.js';
import { Brand } from '../../../components/redesign/Brand.jsx';

export function CitizenSignup() {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [phone, setPhone] = useState('');
  const [challengeId, setChallengeId] = useState('');
  const [code, setCode] = useState('');

  const otpForm = useRef(null);
  useEffect(() => {
    if (/^[0-9]{6}$/.test(code)) otpForm.current?.requestSubmit();
  }, [code]);

  function changePhone(value) {
    setPhone(value);
    setChallengeId('');
    setCode('');
    setError('');
  }

  async function requestCode() {
    setBusy(true);
    setError('');
    try {
      const result = await apiPost('/auth/citizen/otp/request', { phone, purpose: 'signup' });
      setChallengeId(result.challenge_id);
      setCode('');
    } catch (failure) {
      setError(publicError(failure.message));
    } finally {
      setBusy(false);
    }
  }

  async function submit(event) {
    event.preventDefault();
    if (!challengeId) {
      await requestCode();
      return;
    }
    setError('');
    setBusy(true);
    try {
      await apiPost('/auth/signup', { challenge_id: challengeId, code });
      navigate('/citizen/login', { replace: true, state: { registeredPhone: phone } });
    } catch (failure) {
      setError(publicError(failure.message));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="tl-login tl-auth-compact tl-signup">
      <div className="tl-login-art" aria-hidden="true"/>
      <div className="tl-login-shade" aria-hidden="true"/>
      <header className="tl-login-top">
        <Link to="/"><Brand subtitle="CITIZEN PORTAL"/></Link>
        <Link className="tl-back-link" to="/citizen/login"><ArrowLeft size={16}/> Citizen login</Link>
      </header>
      <div className="tl-login-grid">
        <section className="tl-login-copy">
          <h1>Create a <em>citizen account.</em></h1>
          <p>Register your phone number to sign in to TitleLock.</p>
        </section>
        <section className="tl-login-card" aria-labelledby="citizen-signup-status">
          <div className="tl-login-card-mark"><UserRound size={25} aria-hidden="true"/></div>
          <h2 id="citizen-signup-status">Account registration</h2>
          <p className="tl-login-subtitle">Use a fictional phone number for this demo. Enter the code from the local OTP inbox.</p>
          <form ref={otpForm} className="tl-auth-form" onSubmit={submit}>
            <IndianPhoneField id="signup-phone" value={phone} onChange={changePhone} disabled={busy}/>
            {challengeId&&<div className="tl-signup-otp">
              <div className="tl-signup-field">
                <label htmlFor="signup-otp">Phone verification OTP</label>
                <OtpField id="signup-otp" value={code} onChange={setCode} disabled={busy}/>
              </div>
              <div className="tl-signup-otp-actions">
                <p role="status">Check the local OTP inbox. Codes expire in 5 minutes.</p>
                <button type="button" disabled={busy} onClick={requestCode}>Get a new OTP</button>
              </div>
            </div>}
            {error && <p className="tl-auth-error" role="alert">{error}</p>}
            <button className="tl-gold-button tl-login-submit" type="submit" disabled={busy || phone.length !== 10 || (challengeId && code.length !== 6)}>
              {busy ? 'Please wait…' : challengeId ? 'Verify OTP and create account' : 'Get OTP'} <ArrowRight size={18} aria-hidden="true"/>
            </button>
            <Link className="tl-official-link tl-existing-user" to="/citizen/login">
              Existing user? <span>Login <ArrowRight size={14}/></span>
            </Link>
          </form>
        </section>
      </div>
    </main>
  );
}
