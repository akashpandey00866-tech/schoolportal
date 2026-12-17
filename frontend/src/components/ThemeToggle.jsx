import React from 'react';
import { useTheme } from '../context/ThemeContext';
import { Sun, Moon } from 'lucide-react';

export default function ThemeToggle() {
  const { isDark, toggleTheme } = useTheme();

  return (
    <button
      onClick={toggleTheme}
      type="button"
      className="erp-icon-btn"
      aria-label={isDark ? 'Switch to light appearance' : 'Switch to dark appearance'}
      title={isDark ? 'Switch to light appearance' : 'Switch to dark appearance'}
    >
      {isDark ? (
        <Sun className="h-4 w-4" style={{ color: 'var(--e-brass-ink)' }} />
      ) : (
        <Moon className="h-4 w-4" />
      )}
    </button>
  );
}
