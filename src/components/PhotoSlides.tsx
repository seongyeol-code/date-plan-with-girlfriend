import { useEffect, useRef, useState } from 'react';
import type { DiaryEntry } from '../types';
import { courseIdByName } from '../utils/courses';
import { photoIdsOf } from '../utils/diary';
import type { LoadPhoto } from './EntryPhoto';
import { CoursePhoto } from './ui';

interface Shown {
  src: string;
  /** 가로 ÷ 세로 */
  ratio: number;
}

interface Props {
  entry: DiaryEntry;
  loadPhoto: LoadPhoto;
  /** 사진을 다 읽어서 칸의 높이가 정해졌을 때 */
  onSized: (sized: true) => void;
}

/** 휴대폰으로 세워 찍은 사진의 비율. 사진을 읽기 전에 이만큼 자리를 잡아 둔다. */
const PORTRAIT = 3 / 4;
const COURSE = 4 / 3;
const WIDEST = 16 / 9;

async function measure(src: string): Promise<Shown> {
  const img = new Image();
  img.src = src;
  await img.decode().catch(() => undefined);
  return { src, ratio: img.naturalWidth / img.naturalHeight || PORTRAIT };
}

/**
 * 기록에 붙은 사진을 자르지 않고 보여준다. 칸은 가장 긴 사진에 맞추고, 여러 장이면 옆으로 넘긴다.
 * 대표 사진을 먼저 읽고 나머지를 이어서 읽는다. 직접 올린 사진이 없으면 코스 사진이 나온다.
 */
export function PhotoSlides({ entry, loadPhoto, onSized }: Props) {
  const [photos, setPhotos] = useState<Record<string, Shown | null>>({});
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
        const shown = data ? await measure(data) : null;
        if (alive) setPhotos((now) => ({ ...now, [photoId]: shown }));
      };
      const [cover, ...rest] = key ? key.split(',') : [];
      if (cover) await load(cover);
      await Promise.all(rest.map(load));
      if (alive) onSized(true);
    })();
    return () => {
      alive = false;
    };
  }, [id, ownerId, updatedAtMs, key, loadPhoto, onSized]);

  const count = ids.length;
  const now = Math.min(at, count - 1);
  if (count === 0 || (count === 1 && photos[ids[0]] === null)) {
    return (
      <CoursePhoto
        photoKey={entry.photoKey}
        courseId={courseIdByName(entry.title)}
        decorative
        className="block w-full aspect-[4/3] rounded-3xl"
      />
    );
  }

  const ratios = ids.flatMap((photoId) => photos[photoId]?.ratio ?? []);
  const ratio = ratios.length > 0 ? Math.min(WIDEST, ...ratios) : entry.photoIds ? PORTRAIT : COURSE;

  return (
    <div>
      <div className="relative w-full max-h-[560px] md:max-h-[640px] rounded-3xl bg-soft overflow-hidden" style={{ aspectRatio: ratio }}>
        <div
          ref={strip}
          {...(count > 1 && { role: 'group', tabIndex: 0, 'aria-label': `사진 ${count}장. 옆으로 넘겨 보세요` })}
          onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
          className="absolute inset-0 flex overflow-x-auto overscroll-x-contain snap-x snap-mandatory scroll-smooth motion-reduce:scroll-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden rounded-3xl focus-visible:-outline-offset-4"
        >
          {ids.map((photoId, i) => {
            const photo = photos[photoId];
            return (
              <div key={photoId} className="grid place-items-center size-full shrink-0 snap-center snap-always">
                {photo ? (
                  <img
                    src={photo.src}
                    alt={count > 1 ? `${i + 1}번째 사진` : '올린 사진'}
                    draggable={false}
                    className="size-full min-h-0 object-contain"
                  />
                ) : (
                  <p role="status" className="px-8 text-center text-[15px] leading-6 text-mocha">
                    {photo === null ? '이 사진을 불러오지 못했어요.' : '사진을 불러오고 있어요'}
                  </p>
                )}
              </div>
            );
          })}
        </div>
        {count > 1 && (
          <p
            aria-live="polite"
            className="absolute right-3 bottom-3 px-3 py-1 rounded-full bg-ink/78 text-white text-[15px] leading-[22px] font-semibold pointer-events-none"
          >
            {now + 1}/{count}
          </p>
        )}
      </div>
      {count > 1 && (
        <div className="flex justify-center pt-1.5">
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
      )}
    </div>
  );
}
