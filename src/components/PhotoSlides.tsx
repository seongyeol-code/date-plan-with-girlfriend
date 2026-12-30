import { useEffect, useRef, useState } from 'react';
import type { DiaryEntry } from '../types';
import { photoIdsOf } from '../utils/diary';
import type { LoadPhoto } from './EntryPhoto';

const HEIGHT = 'h-[clamp(240px,44vh,420px)]';

/** 옆으로 넘겨 보는 기록 사진. 대표 사진을 먼저 읽고 나머지를 이어서 읽는다. */
export function PhotoSlides({ entry, loadPhoto }: { entry: DiaryEntry; loadPhoto: LoadPhoto }) {
  const [photos, setPhotos] = useState<Record<string, string | null>>({});
  const [at, setAt] = useState(0);
  const strip = useRef<HTMLDivElement>(null);
  const { id, ownerId, updatedAtMs } = entry;
  const ids = photoIdsOf(entry);
  const key = ids.join();
  useEffect(() => {
    let alive = true;
    void (async () => {
      const load = async (photoId: string) => {
        const data = await loadPhoto({ id, ownerId, updatedAtMs }, photoId);
        if (alive) setPhotos((now) => ({ ...now, [photoId]: data }));
      };
      const [cover, ...rest] = key.split(',');
      await load(cover);
      await Promise.all(rest.map(load));
    })();
    return () => {
      alive = false;
    };
  }, [id, ownerId, updatedAtMs, key, loadPhoto]);

  const count = ids.length;
  const now = Math.min(at, count - 1);

  return (
    <div>
      <div className="relative">
        <div
          ref={strip}
          role="group"
          aria-label={`사진 ${count}장. 옆으로 넘겨 보세요`}
          tabIndex={0}
          onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
          className={`flex ${HEIGHT} overflow-x-auto overscroll-x-contain snap-x snap-mandatory scroll-smooth motion-reduce:scroll-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden bg-soft md:rounded-3xl focus-visible:-outline-offset-4`}
        >
          {ids.map((photoId, i) => {
            const photo = photos[photoId];
            return (
              <div key={photoId} className="grid place-items-center w-full shrink-0 snap-center snap-always">
                {photo ? (
                  <img src={photo} alt={`${i + 1}번째 사진`} draggable={false} className={`w-full ${HEIGHT} object-cover`} />
                ) : (
                  <p role="status" className="px-8 text-center text-[15px] leading-6 text-mocha">
                    {photo === null ? '이 사진을 불러오지 못했어요.' : '사진을 불러오고 있어요'}
                  </p>
                )}
              </div>
            );
          })}
        </div>
        <p
          aria-live="polite"
          className="absolute right-4 bottom-4 px-3 py-1 rounded-full bg-ink/78 text-white text-[15px] leading-[22px] font-semibold pointer-events-none"
        >
          {now + 1}/{count}
        </p>
      </div>
      <div className="flex justify-center pt-1">
        {ids.map((photoId, i) => (
          <button
            key={photoId}
            type="button"
            aria-label={`${i + 1}번째 사진 보기`}
            aria-current={i === now}
            onClick={() => strip.current?.scrollTo({ left: i * strip.current.clientWidth })}
            className="grid place-items-center size-6"
          >
            <span className={`rounded-full ${i === now ? 'size-2.5 bg-rose' : 'size-2 bg-mocha/35'}`} />
          </button>
        ))}
      </div>
    </div>
  );
}
