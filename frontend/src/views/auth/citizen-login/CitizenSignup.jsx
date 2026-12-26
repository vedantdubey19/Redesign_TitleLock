import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, UserRound } from 'lucide-react';
import { IndianPhoneField, digitsOnly, publicError } from './IndianPhoneField.jsx';
import { OtpField } from './OtpField.jsx';
import { apiPost } from '../../../lib/api.js';
import { Brand } from '../../../components/redesign/Brand.jsx';

export function CitizenSignup() {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [phone, setPhone] = useState('');
  const [aadhaar, setAadhaar] = useState('');
  const [demoCode, setDemoCode] = useState('');
  const [code, setCode] = useState('');

  const otpForm = useRef(null);
  useEffect(() => {
    if (/^[0-9]{6}$/.test(code)) otpForm.current?.requestSubmit();
  }, [code]);

  function changePhone(value) {
    setPhone(value);
    setDemoCode('');
    setCode('');
    setError('');
  }

  async function requestCode() {
    setBusy(true);
    setError('');
    try {
      const result = await apiPost('/auth/citizen/otp/request', { phone, purpose: 'signup' });
      setDemoCode(result.demo_code);
      setCode('');
    } catch (failure) {
      setError(publicError(failure.message));
    } finally {
      setBusy(false);
    }
  }

  async function submit(event) {
    event.preventDefault();
    if (!demoCode) {
      await requestCode();
      return;
    }
    const form = new FormData(event.currentTarget);
    setError('');
    const password = form.get('password');
    if (password !== form.get('confirmPassword')) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const account = await apiPost('/auth/signup', {
        full_name: form.get('fullName'),
        aadhaar_number: aadhaar,
        phone,
        code,
        password,
      });
      navigate('/citizen/login', { replace: true, state: { demoPhone: account.phone } });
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
          <p>A citizen account gives you access to your registered parcels and transfers.</p>
        </section>
        <section className="tl-login-card" aria-labelledby="citizen-signup-status">
          <div className="tl-login-card-mark"><UserRound size={25} aria-hidden="true"/></div>
          <h2 id="citizen-signup-status">Account registration</h2>
          <p className="tl-login-subtitle">Use fictional details. Only the last four Aadhaar digits are kept. Sign in with your phone number and OTP.</p>
          <form ref={otpForm} className="tl-auth-form" onSubmit={submit}>
            <div className="tl-signup-fields">
              <div className="tl-signup-field tl-signup-name">
                <label htmlFor="signup-name">Full name</label>
                <div className="tl-auth-field"><input id="signup-name" name="fullName" autoComplete="name" minLength={2} maxLength={100} required /></div>
              </div>
              <div className="tl-signup-field">
                <label htmlFor="signup-aadhaar">Aadhaar number</label>
                <div className="tl-auth-field"><input id="signup-aadhaar" name="aadhaarNumber" inputMode="numeric" autoComplete="off" pattern="[0-9]{4}-[0-9]{4}-[0-9]{4}" maxLength={14} placeholder="1234-5678-9012" value={aadhaar.match(/.{1,4}/g)?.join('-') || ''} onChange={e=>setAadhaar(digitsOnly(e.target.value, 12))} required /></div>
              </div>
              <div className="tl-signup-field">
                <IndianPhoneField id="signup-phone" value={phone} onChange={changePhone} disabled={busy}/>
              </div>
              <div className="tl-signup-field">
                <label htmlFor="signup-password">Password</label>
                <div className="tl-auth-field"><input id="signup-password" name="password" type="password" autoComplete="new-password" minLength={8} maxLength={128} required /></div>
              </div>
              <div className="tl-signup-field">
                <label htmlFor="signup-confirm-password">Confirm password</label>
                <div className="tl-auth-field"><input id="signup-confirm-password" name="confirmPassword" type="password" autoComplete="new-password" minLength={8} maxLength={128} required /></div>
              </div>
            </div>
            {demoCode&&<div className="tl-signup-otp">
              <div className="tl-signup-field">
                <label htmlFor="signup-otp">Phone verification OTP</label>
                <OtpField id="signup-otp" value={code} onChange={setCode} disabled={busy}/>
              </div>
              <div className="tl-signup-otp-actions">
                <p role="status">OTP <strong>{demoCode}</strong> · Valid for 5 minutes</p>
                <button type="button" disabled={busy} onClick={requestCode}>Get a new OTP</button>
              </div>
            </div>}
            {error && <p className="tl-auth-error" role="alert">{error}</p>}
            <button className="tl-gold-button tl-login-submit" type="submit" disabled={busy}>
              {busy ? 'Please wait…' : demoCode ? 'Verify OTP and create account' : 'Get OTP'} <ArrowRight size={18} aria-hidden="true"/>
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
