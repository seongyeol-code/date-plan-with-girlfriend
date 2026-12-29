import { useEffect, useState } from 'react';
import type { LoadPhoto } from '../components/EntryPhoto';
import type { DiaryEntry } from '../types';

/** 사진이 있는지는 열어 봐야 알 수 있어서, 이만큼만 찾아보고 그만둔다. */
const TRIES = 8;

export interface Memory {
  entry: DiaryEntry;
  photo: string;
}

function shuffled<T>(list: T[]): T[] {
  return list
    .map((item) => ({ item, order: Math.random() }))
    .sort((a, b) => a.order - b.order)
    .map(({ item }) => item);
}

/** 직접 올린 사진이 있는 기록 하나를 아무거나 고른다. 없으면 null */
export function useMemory(entries: DiaryEntry[], loadPhoto: LoadPhoto): Memory | null {
  const [memory, setMemory] = useState<Memory | null>(null);
  const found = memory !== null;
  useEffect(() => {
    if (found) return;
    let alive = true;
    void (async () => {
      for (const entry of shuffled(entries).slice(0, TRIES)) {
        const photo = await loadPhoto(entry).catch(() => null);
        if (!alive) return;
        if (photo) return setMemory({ entry, photo });
      }
    })();
    return () => {
      alive = false;
    };
  }, [entries, loadPhoto, found]);
  return memory;
}
