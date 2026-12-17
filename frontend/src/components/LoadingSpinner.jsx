import React from 'react';
import { Loader2 } from 'lucide-react';

export default function LoadingSpinner({ label = 'Loading' }) {
  return (
    <div className="flex items-center justify-center py-10" role="status">
      <Loader2
        className="h-6 w-6 animate-spin"
        style={{ color: 'var(--e-pine)' }}
        aria-label={label}
      />
    </div>
  );
}
