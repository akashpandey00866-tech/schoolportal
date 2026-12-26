import React from 'react';
import { Badge } from './erp/ErpUI';

const STATUS_TONES = {
  SUCCESS: 'positive',
  SUCCESSFUL: 'positive',
  COMPLETED: 'positive',
  PUBLISHED: 'positive',
  ACTIVE: 'positive',
  APPROVED: 'positive',
  PASS: 'positive',
  CREATED: 'info',
  VERIFIED: 'info',
  PENDING: 'warning',
  PROCESSING: 'warning',
  SUBMITTED: 'warning',
  REFUNDED: 'warning',
  UNSUCCESSFUL: 'negative',
  FAILED: 'negative',
  REJECTED: 'negative',
  FAIL: 'negative',
  ABSENT: 'brass',
  CANCELLED: 'neutral',
  INACTIVE: 'neutral',
  DRAFT: 'neutral',
};

export default function StatusBadge({ status }) {
  if (!status) return null;
  const label = String(status).toUpperCase();
  return (
    <Badge tone={STATUS_TONES[label] || 'neutral'}>
      {label}
    </Badge>
  );
}
