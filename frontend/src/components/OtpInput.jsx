import React, { useRef, useState, useEffect } from 'react';

/**
 * Accessible 6-digit OTP input component with smooth cursor navigation,
 * paste/autofill distribution, mobile numeric keyboard, and single auto-submit.
 */
export default function OtpInput({
  value = ['', '', '', '', '', ''],
  onChange,
  onComplete,
  disabled = false,
  autoFocus = true,
  hasError = false,
}) {
  const inputRefs = useRef([]);
  const [focusedIndex, setFocusedIndex] = useState(0);

  const digits = Array.from({ length: 6 }, (_, i) => String(value[i] || '').replace(/\D/g, '').slice(-1));

  useEffect(() => {
    if (autoFocus && !disabled) {
      const firstEmpty = digits.findIndex((d) => !d);
      const targetIndex = firstEmpty === -1 ? 5 : firstEmpty;
      const timer = setTimeout(() => {
        inputRefs.current[targetIndex]?.focus();
        setFocusedIndex(targetIndex);
      }, 50);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [autoFocus]);

  const focusBox = (index) => {
    const clamped = Math.max(0, Math.min(5, index));
    setFocusedIndex(clamped);
    const el = inputRefs.current[clamped];
    if (el) {
      el.focus();
      if (typeof el.select === 'function') {
        el.select();
      }
    }
  };

  const commitDigits = (nextDigits, nextFocusIndex) => {
    onChange(nextDigits);
    if (typeof nextFocusIndex === 'number') {
      requestAnimationFrame(() => focusBox(nextFocusIndex));
    }
    if (nextDigits.every((d) => /^\d$/.test(d))) {
      const code = nextDigits.join('');
      if (onComplete) {
        onComplete(code);
      }
    }
  };

  const handleChange = (index, rawValue) => {
    if (disabled) return;
    const cleaned = String(rawValue || '').replace(/\D/g, '');

    // Multi-digit entry (paste fallback or mobile SMS one-time-code autofill)
    if (cleaned.length > 1) {
      const nextDigits = [...digits];
      if (cleaned.length >= 6) {
        for (let i = 0; i < 6; i += 1) {
          nextDigits[i] = cleaned[i] || '';
        }
        commitDigits(nextDigits, 5);
      } else {
        let cursor = index;
        for (let i = 0; i < cleaned.length && cursor < 6; i += 1, cursor += 1) {
          nextDigits[cursor] = cleaned[i];
        }
        commitDigits(nextDigits, Math.min(5, cursor));
      }
      return;
    }

    const nextDigits = [...digits];
    if (cleaned.length === 1) {
      nextDigits[index] = cleaned;
      commitDigits(nextDigits, index < 5 ? index + 1 : 5);
    } else {
      // Deleting the current digit keeps cursor in the current box
      nextDigits[index] = '';
      commitDigits(nextDigits, index);
    }
  };

  const handleKeyDown = (index, e) => {
    if (disabled) return;

    if (e.key === 'Backspace') {
      if (digits[index]) {
        e.preventDefault();
        const nextDigits = [...digits];
        nextDigits[index] = '';
        commitDigits(nextDigits, index);
      } else if (index > 0) {
        e.preventDefault();
        const nextDigits = [...digits];
        nextDigits[index - 1] = '';
        commitDigits(nextDigits, index - 1);
      }
      return;
    }

    if (e.key === 'Delete') {
      if (digits[index]) {
        e.preventDefault();
        const nextDigits = [...digits];
        nextDigits[index] = '';
        commitDigits(nextDigits, index);
      }
      return;
    }

    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      if (index > 0) focusBox(index - 1);
      return;
    }

    if (e.key === 'ArrowRight') {
      e.preventDefault();
      if (index < 5) focusBox(index + 1);
      return;
    }

    if (e.key === 'Home') {
      e.preventDefault();
      focusBox(0);
      return;
    }

    if (e.key === 'End') {
      e.preventDefault();
      focusBox(5);
      return;
    }

    // Block non-digit single character keys while preserving modifiers/navigation/Enter/Tab
    if (
      e.key.length === 1 &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      !/^\d$/.test(e.key)
    ) {
      e.preventDefault();
    }
  };

  const handlePaste = (index, e) => {
    if (disabled) return;
    e.preventDefault();
    const raw = (e.clipboardData || window.clipboardData)?.getData('text') || '';
    const cleaned = raw.replace(/\D/g, '');
    if (!cleaned) return;

    const nextDigits = [...digits];
    if (cleaned.length >= 6) {
      for (let i = 0; i < 6; i += 1) {
        nextDigits[i] = cleaned[i] || '';
      }
      commitDigits(nextDigits, 5);
    } else {
      let cursor = index;
      for (let i = 0; i < cleaned.length && cursor < 6; i += 1, cursor += 1) {
        nextDigits[cursor] = cleaned[i];
      }
      commitDigits(nextDigits, Math.min(5, cursor));
    }
  };

  return (
    <div className="flex items-center justify-center gap-1.5 sm:gap-2">
      {digits.map((digit, index) => (
        <input
          key={index}
          ref={(el) => {
            inputRefs.current[index] = el;
          }}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={6}
          disabled={disabled}
          value={digit}
          onChange={(e) => handleChange(index, e.target.value)}
          onKeyDown={(e) => handleKeyDown(index, e)}
          onPaste={(e) => handlePaste(index, e)}
          onFocus={(e) => {
            setFocusedIndex(index);
            e.target.select?.();
          }}
          autoComplete={index === 0 ? 'one-time-code' : 'off'}
          aria-label={`OTP digit ${index + 1}`}
          className={`w-10 h-12 sm:w-11 sm:h-12 text-center text-lg sm:text-xl font-bold rounded-lg border-2 transition-all focus:outline-none disabled:opacity-60 ${
            hasError
              ? 'bg-rose-50 border-rose-400 text-rose-800 dark:bg-rose-950/40 dark:text-rose-200'
              : digit
              ? 'bg-emerald-50 border-emerald-400 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
              : index === focusedIndex
              ? 'bg-indigo-50 border-indigo-500 text-slate-900 dark:bg-indigo-950/40 dark:text-white'
              : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100'
          }`}
        />
      ))}
    </div>
  );
}
