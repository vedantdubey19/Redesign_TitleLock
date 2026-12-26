import React from 'react';

export function digitsOnly(value, limit) {
  return value.replace(/[^0-9]/g, '').slice(0, limit);
}

export function publicError(message) {
  return message.replace(/\bdemo\s+/gi, '');
}

export function IndianPhoneField({ id, value, onChange, disabled }) {
  return (
    <>
      <label htmlFor={id}>Phone number</label>
      <div className="tl-auth-field">
        <span aria-hidden="true">+91</span>
        <input id={id} type="tel" inputMode="numeric" autoComplete="tel-national"
          pattern="[0-9]{10}" maxLength={10} placeholder="10-digit number"
          required disabled={disabled} value={value}
          onChange={event => onChange(digitsOnly(event.target.value, 10))}/>
      </div>
    </>
  );
}
