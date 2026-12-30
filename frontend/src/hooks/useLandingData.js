import { useEffect, useState } from 'react';
import { getApiBaseUrl } from '../config';

const endpoints = ['/public', '/public/announcements', '/public-content'];

export function useLandingData() {
  const [data, setData] = useState({});
  const [failedSources, setFailed] = useState([]);
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState(endpoints);

  useEffect(() => {
    let active = true;
    const controllers = endpoints.map(() => new AbortController());
    setFailed([]);
    setPending(endpoints);
    endpoints.forEach(async (path, index) => {
      const controller = controllers[index];
      const timer = setTimeout(() => controller.abort(), 12000);
      try {
        const response = await fetch(getApiBaseUrl() + path, { signal: controller.signal });
        if (!response.ok) throw new Error('Request failed');
        const result = await response.json();
        if (result.success === false || (index ? !Array.isArray(result.data) : !result.data?.school)) {
          throw new Error('Invalid public data');
        }
        if (active) setData(old => ({ ...old, [path]: result.data }));
      } catch {
        if (active) setFailed(old => [...old, path]);
      } finally {
        clearTimeout(timer);
        if (active) setPending(old => old.filter(item => item !== path));
      }
    });
    return () => {
      active = false;
      controllers.forEach(controller => controller.abort());
    };
  }, [attempt]);

  return {
    site: data['/public'] || {},
    announcements: data['/public/announcements'] || [],
    items: (data['/public-content'] || []).filter(item => item.published),
    pending, failedSources, retry: () => setAttempt(value => value + 1),
  };
}
