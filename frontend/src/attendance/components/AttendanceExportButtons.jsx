import React from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';

/**
 * AttendanceExportButtons - Reusable export buttons for attendance
 */
export function AttendanceExportButtons({
  // Data
  attendance = [],
  records = [],
  filters = {},
  
  // Configuration
  formats = ['excel', 'pdf'], // 'excel', 'pdf', 'csv'
  className = '',
  disabled = false,
  loading = false,
  
  // Customization
  showLabels = true,
  size = 'default', // 'default' | 'compact' | 'icon-only'
  variant = 'primary', // 'primary' | 'secondary' | 'outline'
  
  // Callbacks
  onExportStart,
  onExportSuccess,
  onExportError,
  
  // Custom filename
  filenamePrefix = 'attendance',
  filenameSuffix = ''
} = {}) {
  const handleExport = async (format) => {
    if (disabled || loading) return;
    
    try {
      onExportStart?.(format);
      
      // Build query parameters
      const params = new URLSearchParams();
      Object.entries(filters).forEach(([key, value]) => {
        if (value !== '' && value !== null && value !== undefined) {
          params.append(key, value);
        }
      });
      
      // Call API
      const res = await fetch(`/api/attendance/export/${format}?${params.toString()}`, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`,
          'Content-Type': 'application/json'
        }
      });
      
      if (!res.ok) {
        throw new Error('Export failed');
      }
      
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      
      // Generate filename
      const dateStr = new Date().toISOString().split('T')[0];
      const suffix = filenameSuffix ? `_${filenameSuffix}` : '';
      const ext = format === 'excel' ? 'xlsx' : format === 'pdf' ? 'pdf' : 'csv';
      link.setAttribute('download', `${filenamePrefix}_${dateStr}${suffix}.${ext}`);
      
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      
      onExportSuccess?.(format);
    } catch (err) {
      onExportError?.(err.message || 'Export failed');
    }
  };
  
  const formatConfig = {
    excel: { label: 'Excel', icon: FileSpreadsheet, color: 'bg-green-600 hover:bg-green-700', ext: 'xlsx' },
    pdf: { label: 'PDF', icon: FileText, color: 'bg-red-600 hover:bg-red-700', ext: 'pdf' },
    csv: { label: 'CSV', icon: FileText, color: 'bg-blue-600 hover:bg-blue-700', ext: 'csv' }
  };
  
  const configs = {
    default: { btnClass: 'px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1', iconSize: 'w-3.5 h-3.5' },
    compact: { btnClass: 'px-2 py-1 rounded text-xs font-medium flex items-center gap-1', iconSize: 'w-3 h-3' },
    'icon-only': { btnClass: 'p-2 rounded-lg', iconSize: 'w-5 h-5' }
  };
  
  const config = configs[size] || configs.default;
  const variantStyles = {
    primary: 'text-white',
    secondary: 'text-white',
    outline: 'border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300'
  };
  
  if (formats.length === 0) return null;
  
  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`}>
      {formats.map(format => {
        const config = formatConfig[format];
        const Icon = config.icon;
        
        if (size === 'icon-only') {
          return (
            <button
              key={format}
              onClick={() => handleExport(format)}
              disabled={disabled || loading}
              className={`p-2 rounded-lg ${variant === 'outline' 
                ? 'border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800' 
                : 'bg-indigo-600 hover:bg-indigo-700 text-white'} transition-colors disabled:opacity-50 disabled:cursor-not-allowed`}
              aria-label={`Export as ${config.label}`}
            >
              <config.icon className="w-5 h-5" />
            </button>
          );
        }
        
        return (
          <button
            key={format}
            onClick={() => handleExport(format)}
            disabled={disabled || loading}
            className={`${config.btnClass} ${variantStyles[variant] || variantStyles.primary} transition-colors disabled:opacity-50 disabled:cursor-not-allowed`}
          >
            <config.icon className={config.iconSize} />
            {showLabels && <span>{config.label}</span>}
          </button>
        );
      })}
    </div>
  );
};

export default AttendanceExportButtons;