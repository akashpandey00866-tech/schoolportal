import { useEffect, useMemo, useState } from 'react';

// jsPDF needs image bytes; a remote URL is usable only when its server allows CORS.
export function useReceiptSchoolSettings(settings) {
  const logoUrl = settings?.logoUrl || '';
  const [loaded, setLoaded] = useState({ source: '', data: '' });
  useEffect(() => {
    if (!logoUrl || /^data:/i.test(logoUrl)) return undefined;
    let source;
    try {
      source = new URL(logoUrl, window.location.origin);
      if (!['http:', 'https:'].includes(source.protocol)) return undefined;
    } catch { return undefined; }
    const controller = new AbortController();
    let active = true;
    (async () => {
      try {
        const response = await fetch(source.href, { signal: controller.signal, credentials: 'omit' });
        if (!response.ok) return;
        const blob = await response.blob();
        if (!/^image\/(png|jpeg|jpg)$/i.test(blob.type) || blob.size > 2 * 1024 * 1024) return;
        const reader = new FileReader();
        reader.onload = () => { if (active && typeof reader.result === 'string') setLoaded({ source: logoUrl, data: reader.result }); };
        reader.readAsDataURL(blob);
      } catch { /* The school name remains visible if the logo cannot be loaded. */ }
    })();
    return () => { active = false; controller.abort(); };
  }, [logoUrl]);
  return useMemo(() => ({ ...settings, logoDataUrl: loaded.source === logoUrl ? loaded.data : settings?.logoDataUrl }), [settings, loaded, logoUrl]);
}
