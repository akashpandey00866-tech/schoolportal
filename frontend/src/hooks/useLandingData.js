import { useCallback, useEffect, useState } from 'react';
import { getApiBaseUrl } from '../config';

const emptySite = { school: {}, classes: [], session: null };
const endpoints = ['/public', '/public/announcements', '/public-content'];

export function useLandingData() {
  const [site, setSite] = useState(emptySite);
  const [announcements, setAnnouncements] = useState([]);
  const [facilities, setFacilities] = useState([]);
  const [gallery, setGallery] = useState([]);
  const [loading, setLoading] = useState(true);
  const [failedSources, setFailedSources] = useState([]);
  const [retryCount, setRetryCount] = useState(0);
  const retry = useCallback(() => setRetryCount(count => count + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      setLoading(true);
      const results = await Promise.allSettled(endpoints.map(async endpoint => {
        const response = await fetch(`${getApiBaseUrl()}${endpoint}`, { signal: controller.signal });
        if (!response.ok) throw new Error('Could not load public information');
        const payload = await response.json();
        if (payload.success === false) throw new Error('Could not load public information');
        return payload;
      }));
      if (controller.signal.aborted) return;
      const [profile, notices, content] = results;
      setSite(profile.status === 'fulfilled' ? profile.value.data || emptySite : emptySite);
      setAnnouncements(notices.status === 'fulfilled' && Array.isArray(notices.value.data) ? notices.value.data : []);
      const items = content.status === 'fulfilled' && Array.isArray(content.value.data) ? content.value.data : [];
      setFacilities(items.filter(item => item.type === 'facility' && item.published));
      setGallery(items.filter(item => item.type === 'gallery' && item.published && item.imageUrl));
      setFailedSources(results.flatMap((result, index) => result.status === 'rejected' ? [endpoints[index]] : []));
      setLoading(false);
    };
    load();
    return () => controller.abort();
  }, [retryCount]);

  return { site, announcements, facilities, gallery, loading, failedSources, retry };
}
