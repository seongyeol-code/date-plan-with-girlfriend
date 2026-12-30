import { useCallback, useEffect, useRef, useState } from 'react';
import { expectedMs, finishMs, KEPT_TIMES, onStops, percentAt, secondsLeft, startPace } from '../utils/aiPace';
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
    let pace = startPace(from, expectedMs(times));
    let firstStopAt = 0;
    /** 답이 온 때와 그때의 퍼센트. 여기서부터 100%까지 고르게 채운다. */
    let finish: { at: number; percent: number; filled: () => void } | null = null;

    const draw = () => {
      const now = Date.now();
      if (finish) {
        const { at, percent, filled } = finish;
        const share = Math.min(1, (now - at) / finishMs(percent));
        setProgress({ percent: percent + (100 - percent) * share, seconds: null, late: false });
        if (share === 1) filled();
        return;
      }
      const seconds = secondsLeft(pace, now);
      setProgress({ percent: percentAt(pace, now), seconds, late: seconds === null });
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
      finish?.filled();
    };
    draw();

    try {
      const result = await work(abort.signal, (stops, of) => {
        const now = Date.now();
        firstStopAt ||= now;
        pace = onStops(pace, now, firstStopAt, stops, of);
      });
      if (stopped) return null;
      const known = Array.isArray(times) ? times : [];
      write(() => window.localStorage, TIMES_KEY, JSON.stringify([...known, Date.now() - from].slice(-KEPT_TIMES)));
      await new Promise<void>((filled) => {
        const at = Date.now();
        finish = { at, percent: percentAt(pace, at), filled };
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
