import { useCallback, useEffect, useState } from 'react';
import type { WeatherReport } from '../types';

const TTL_MS = 10 * 60 * 1000;
const cache = new Map<string, { at: number; report: WeatherReport }>();

export async function fetchWeather(regionKey: string): Promise<WeatherReport> {
  const hit = cache.get(regionKey);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.report;
  const res = await fetch(`/api/weather?region=${encodeURIComponent(regionKey)}`);
  if (!res.ok) throw new Error('weather unavailable');
  const report = (await res.json()) as WeatherReport;
  cache.set(regionKey, { at: Date.now(), report });
  return report;
}

export type WeatherStatus = 'loading' | 'ready' | 'failed';

export function useWeather(regionKey: string) {
  const [state, setState] = useState<{ status: WeatherStatus; report: WeatherReport | null }>({
    status: 'loading',
    report: null,
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setState({ status: 'loading', report: null });
    fetchWeather(regionKey).then(
      (report) => alive && setState({ status: 'ready', report }),
      () => alive && setState({ status: 'failed', report: null }),
    );
    return () => {
      alive = false;
    };
  }, [regionKey, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...state, retry };
}
