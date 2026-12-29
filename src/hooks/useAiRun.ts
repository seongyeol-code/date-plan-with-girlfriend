import { useCallback, useEffect, useRef, useState } from 'react';
import { expectedMs, KEPT_TIMES, onStops, percentAt, secondsLeft, startPace } from '../utils/aiPace';
import { readJson, write } from '../utils/storage';

const TIMES_KEY = 'duvin_ai_times';
const TICK_MS = 100;
/** 이보다 오래 걸리면 그만두고 다시 누르게 한다. */
const GIVE_UP_MS = 60_000;
/** 100%와 "다 됐두!"를 보여주는 시간 */
const DONE_MS = 500;

export interface AiProgress {
  percent: number;
  /** 어림한 시간이 지났거나 다 됐으면 null */
  seconds: number | null;
  late: boolean;
}

type Work<T> = (signal: AbortSignal, onStops: (stops: number, of: number) => void) => Promise<T>;

/** 오래 걸리는 일을 하면서 얼마나 됐는지 알려준다. 화면을 떠나면 하던 일도 멈춘다. */
export function useAiRun() {
  const [progress, setProgress] = useState<AiProgress | null>(null);
  const stop = useRef<(() => void) | null>(null);

  const cancel = useCallback(() => {
    stop.current?.();
    stop.current = null;
    setProgress(null);
  }, []);

  useEffect(
    () => () => {
      stop.current?.();
      stop.current = null;
    },
    [],
  );

  /** 끝까지 다 되면 결과를, 그만두면 null을 돌려준다. 실패하면 던진다. */
  const run = useCallback(async <T>(work: Work<T>): Promise<T | null> => {
    if (stop.current) return null;
    const abort = new AbortController();
    const from = Date.now();
    const times = readJson(() => window.localStorage, TIMES_KEY);
    const expected = expectedMs(times);
    let pace = startPace(from, expected);
    let shown = 0;
    let finish: (() => void) | null = null;

    const draw = () => {
      const now = Date.now();
      const target = finish ? 100 : percentAt(pace, now);
      // 한 번에 껑충 뛰지 않게 따라간다.
      shown = target - shown < 1 ? target : shown + (target - shown) * (finish ? 0.6 : 0.3);
      const seconds = finish ? null : secondsLeft(pace, now);
      setProgress({ percent: shown, seconds, late: !finish && seconds === null });
      if (shown >= 100) finish?.();
    };
    const timer = window.setInterval(draw, TICK_MS);
    const limit = window.setTimeout(() => abort.abort(), GIVE_UP_MS);
    let stopped = false;
    const clear = () => {
      window.clearInterval(timer);
      window.clearTimeout(limit);
    };
    stop.current = () => {
      stopped = true;
      clear();
      abort.abort();
      finish?.();
    };
    draw();

    try {
      const result = await work(abort.signal, (stops, of) => {
        pace = onStops(pace, Date.now(), expected, stops, of);
      });
      if (stopped) return null;
      const known = Array.isArray(times) ? times : [];
      write(() => window.localStorage, TIMES_KEY, JSON.stringify([...known, Date.now() - from].slice(-KEPT_TIMES)));
      await new Promise<void>((resolve) => {
        finish = resolve;
      });
      clear();
      if (!stopped) await new Promise((resolve) => window.setTimeout(resolve, DONE_MS));
      return stopped ? null : result;
    } catch (error) {
      if (stopped) return null;
      stop.current = null;
      setProgress(null);
      throw error;
    } finally {
      clear();
    }
  }, []);

  return { progress, run, cancel };
}
