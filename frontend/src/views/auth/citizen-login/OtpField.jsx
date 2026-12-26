import React, { useRef } from 'react';
import { digitsOnly } from './IndianPhoneField.jsx';

const OTP_LENGTH = 6;

export function OtpField({ id, value, onChange, disabled }) {
  const inputs = useRef([]);

  function focusBox(index) {
    const input = inputs.current[Math.max(0, Math.min(index, OTP_LENGTH - 1))];
    input?.focus();
    input?.select();
  }

  function replaceDigits(index, digits) {
    const boxes = value.padEnd(OTP_LENGTH, ' ').split('');
    boxes.splice(index, digits.length, ...digits);
    onChange(boxes.join('').trimEnd());
  }

  function enterDigits(index, text) {
    const digits = digitsOnly(text, OTP_LENGTH);
    if (!digits) return;
    const start = digits.length === OTP_LENGTH ? 0 : index;
    const entered = digits.slice(0, OTP_LENGTH - start);
    replaceDigits(start, entered);
    focusBox(start + entered.length);
  }

  function handleKeyDown(event, index) {
    if (event.key === 'Backspace') {
      event.preventDefault();
      const previous = Math.max(0, index - 1);
      replaceDigits(value[index]?.trim() ? index : previous, ' ');
      focusBox(previous);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      focusBox(index + (event.key === 'ArrowLeft' ? -1 : 1));
    }
  }

  return (
    <div className="tl-otp-boxes" role="group" aria-label="Six-digit verification code">
      {Array.from({ length: OTP_LENGTH }, (_, index) => (
        <input
          key={index}
          id={index === 0 ? id : undefined}
          ref={element => { inputs.current[index] = element; }}
          aria-label={index === 0 ? undefined : `OTP digit ${index + 1}`}
          type="text"
          inputMode="numeric"
          autoComplete={index === 0 ? 'one-time-code' : 'off'}
          pattern="[0-9]"
          required
          disabled={disabled}
          value={value[index]?.trim() || ''}
          onFocus={event => event.currentTarget.select()}
          onChange={event => {
            if (event.target.value) enterDigits(index, event.target.value);
            else replaceDigits(index, ' ');
          }}
          onKeyDown={event => handleKeyDown(event, index)}
          onPaste={event => {
            event.preventDefault();
            enterDigits(index, event.clipboardData.getData('text'));
          }}
        />
      ))}
    </div>
  );
}
