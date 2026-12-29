import type { AiPicks } from '../data/aiOptions';
import type { AiRecommendation, WeatherReport } from '../types';

/** message는 화면에 이유로 보여줄 글이다. */
export class AiError extends Error {}

const OFFLINE = '인터넷 연결을 확인해주세요.';
const TOO_LONG = '너무 오래 걸려서 멈췄어요.';

interface Line {
  stops?: number;
  of?: number;
  recommendation?: AiRecommendation;
  error?: string;
}

function toLine(raw: string): Line {
  try {
    return (JSON.parse(raw) ?? {}) as Line;
  } catch {
    return {};
  }
}

/** 장소가 하나 정해질 때마다 onStops를 부르고, 다 되면 코스를 돌려준다. */
export async function recommendCourse(
  ask: { region: string; weather: WeatherReport | null; picks: AiPicks; taste: string },
  signal: AbortSignal,
  onStops: (stops: number, of: number) => void,
): Promise<AiRecommendation> {
  const lost = () => new AiError(signal.aborted ? TOO_LONG : OFFLINE);
  const response = await fetch('/api/ai/recommend', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/x-ndjson' },
    body: JSON.stringify({
      region: ask.region,
      weather: ask.weather?.condition,
      temperatureC: ask.weather?.temperatureC,
      picks: ask.picks,
      preference: ask.taste,
    }),
    signal,
  }).catch(() => Promise.reject(lost()));

  let made: AiRecommendation | undefined;
  let error: string | undefined;
  const take = (raw: string) => {
    const line = toLine(raw);
    if (typeof line.stops === 'number' && typeof line.of === 'number') onStops(line.stops, line.of);
    made = line.recommendation ?? made;
    error = line.error ?? error;
  };

  let rest = '';
  const reader = response.body?.getReader();
  const decoder = new TextDecoder();
  while (reader) {
    const { done, value } = await reader.read().catch(() => Promise.reject(lost()));
    rest += decoder.decode(value, { stream: !done });
    const lines = rest.split('\n');
    rest = done ? '' : (lines.pop() ?? '');
    lines.filter(Boolean).forEach(take);
    if (done) break;
  }

  if (!made?.courseTitle || !made.stops?.length) throw new AiError(error ?? '');
  return made;
}
