import { useCallback, useEffect, useState } from 'react';
import type { WeatherReport } from '../types';

const TTL_MS = 10 * 60 * 1000;
const TIMEOUT_MS = 8_000;
const cache = new Map<string, { at: number; report: WeatherReport }>();

function cached(regionKey: string): WeatherReport | null {
  const hit = cache.get(regionKey);
  return hit && Date.now() - hit.at < TTL_MS ? hit.report : null;
}

export async function fetchWeather(regionKey: string): Promise<WeatherReport> {
  const hit = cached(regionKey);
  if (hit) return hit;
  const res = await fetch(`/api/weather?region=${encodeURIComponent(regionKey)}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error('weather unavailable');
  const report = (await res.json()) as WeatherReport;
  cache.set(regionKey, { at: Date.now(), report });
  return report;
}

export type WeatherStatus = 'loading' | 'ready' | 'failed';

export function useWeather(regionKey: string): { status: WeatherStatus; report: WeatherReport | null; retry: () => void } {
  // 어느 동네의 결과인지 함께 적어 둔다. 동네를 바꾼 직후에 이전 동네 날씨가 새 이름으로 보이지 않게 한다.
  const [result, setResult] = useState<{ key: string; report: WeatherReport | null } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    fetchWeather(regionKey).then(
      (report) => alive && setResult({ key: regionKey, report }),
      () => alive && setResult({ key: regionKey, report: null }),
    );
    return () => {
      alive = false;
    };
  }, [regionKey, attempt]);

  const retry = useCallback(() => {
    setResult(null);
    setAttempt((n) => n + 1);
  }, []);

  const mine = result?.key === regionKey ? result : null;
  const report = mine?.report ?? cached(regionKey);
  return { status: report ? 'ready' : mine ? 'failed' : 'loading', report, retry };
}
