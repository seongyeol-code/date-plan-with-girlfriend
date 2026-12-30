import { useEffect, useState } from 'react';
import type { LoadPhoto } from '../components/EntryPhoto';
import type { DiaryEntry } from '../types';
import { photoIdsOf } from '../utils/diary';

/** 예전 기록은 사진이 있는지 열어 봐야 알 수 있어서, 이만큼만 찾아보고 그만둔다. */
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

/** 직접 올린 사진 한 장을 아무거나 고른다. 대표 사진이 아닌 것도 나온다. 없으면 null */
export function useMemory(entries: DiaryEntry[], loadPhoto: LoadPhoto): Memory | null {
  const [memory, setMemory] = useState<Memory | null>(null);
  const found = memory !== null;
  useEffect(() => {
    if (found) return;
    let alive = true;
    void (async () => {
      const all = entries.flatMap((entry) => photoIdsOf(entry).map((photoId) => ({ entry, photoId })));
      for (const { entry, photoId } of shuffled(all).slice(0, TRIES)) {
        const photo = await loadPhoto(entry, photoId).catch(() => null);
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
