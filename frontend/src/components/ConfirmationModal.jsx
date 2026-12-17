import React, { useState } from 'react';
import { AlertTriangle, CheckCircle, X, HelpCircle } from 'lucide-react';

const ICONS = {
  primary: HelpCircle,
  danger: AlertTriangle,
  success: CheckCircle,
};

const TONES = {
  primary: { color: 'var(--e-pine)', background: 'var(--e-pine-soft)' },
  danger: { color: 'var(--e-negative)', background: 'var(--e-negative-soft)' },
  success: { color: 'var(--e-positive)', background: 'var(--e-positive-soft)' },
};

export default function ConfirmationModal({
  isOpen,
  title,
  message,
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  confirmVariant = 'primary',
  requireReason = false,
  reasonPlaceholder = 'Please specify a mandatory reason...',
  onConfirm,
  onClose
}) {
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState('');

  if (!isOpen) return null;

  const handleConfirm = () => {
    if (requireReason && !reason.trim()) {
      setReasonError('Reason is required to proceed.');
      return;
    }
    onConfirm(requireReason ? reason.trim() : undefined);
    setReason('');
    setReasonError('');
  };

  const Icon = ICONS[confirmVariant] || ICONS.primary;
  const tone = TONES[confirmVariant] || TONES.primary;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(10, 20, 16, 0.55)', backdropFilter: 'blur(3px)' }}
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose?.();
      }}
    >
      <div
        className="erp relative w-full max-w-md overflow-hidden rounded-xl border p-6 shadow-xl"
        style={{ background: 'var(--e-surface)', borderColor: 'var(--e-rule)' }}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span
              className="grid h-9 w-9 shrink-0 place-items-center rounded-lg"
              style={tone}
            >
              <Icon className="h-4 w-4" strokeWidth={1.7} />
            </span>
            <div>
              <h2 className="text-base" style={{ color: 'var(--e-ink)' }}>
                {title}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="erp-icon-btn -mr-1 -mt-1"
            aria-label="Close dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 pl-12 text-[12.5px] leading-6" style={{ color: 'var(--e-ink-soft)' }}>
          {message}
        </p>

        {requireReason && (
          <div className="mt-5">
            <label className="erp-label" htmlFor="confirmation-reason">
              Reason <span style={{ color: 'var(--e-negative)' }}>*</span>
            </label>
            <textarea
              id="confirmation-reason"
              value={reason}
              onChange={(event) => {
                setReason(event.target.value);
                if (reasonError) setReasonError('');
              }}
              placeholder={reasonPlaceholder}
              rows={3}
              className="erp-input resize-y"
            />
            {reasonError && (
              <p className="mt-1.5 text-[11px] font-medium" style={{ color: 'var(--e-negative)' }}>
                {reasonError}
              </p>
            )}
          </div>
        )}

        <div className="mt-6 flex items-center justify-end gap-2">
          <button type="button" onClick={onClose} className="erp-btn erp-btn-ghost">
            {cancelText}
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            className={`erp-btn ${
              confirmVariant === 'danger'
                ? 'erp-btn-danger'
                : confirmVariant === 'success'
                  ? 'erp-btn-primary'
                  : 'erp-btn-primary'
            }`}
          >
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}
