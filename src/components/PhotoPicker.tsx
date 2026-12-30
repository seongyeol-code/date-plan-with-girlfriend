import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Camera, ImageOff, Plus, Trash2 } from 'lucide-react';
import { makeId } from '../services/diaryService';
import { shrinkPhoto } from '../services/photoService';
import type { DiaryEntry, PickedPhoto } from '../types';
import { DIARY_LIMITS, photoIdsOf } from '../utils/diary';
import type { LoadPhoto } from './EntryPhoto';

const MAX = DIARY_LIMITS.PHOTOS;

interface Props {
  /** 고치는 기록. 새로 쓰는 중이면 null */
  entry: DiaryEntry | null;
  /** 고른 사진. 아직 손대지 않았으면 null */
  photos: PickedPhoto[] | null;
  loadPhoto: LoadPhoto;
  onChange: (photos: PickedPhoto[]) => void;
  /** 고른 사진을 줄이는 동안 저장하지 못하게 한다. */
  packing: boolean;
  onPacking: (packing: boolean) => void;
}

export function PhotoPicker({ entry, photos, loadPhoto, onChange, packing, onPacking }: Props) {
  const [stored, setStored] = useState<Record<string, string | null>>({});
  const [at, setAt] = useState(0);
  const [problems, setProblems] = useState<string[]>([]);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!entry) return;
    let alive = true;
    for (const id of photoIdsOf(entry)) {
      void loadPhoto(entry, id).then((data) => {
        if (alive) setStored((now) => ({ ...now, [id]: data }));
      });
    }
    return () => {
      alive = false;
    };
  }, [entry, loadPhoto]);

  // 예전 기록은 사진이 있는지 열어 봐야 안다.
  const checking = Boolean(entry && !entry.photoIds && !(entry.id in stored));
  const saved = entry ? photoIdsOf(entry).filter((id) => entry.photoIds || stored[id]) : [];
  const list = photos ?? saved.map((id): PickedPhoto => ({ id, data: null }));
  const now = Math.min(at, list.length - 1);
  const pictureOf = (photo: PickedPhoto) => photo.data ?? stored[photo.id];

  async function add(e: React.ChangeEvent<HTMLInputElement>) {
    const files = [...(e.target.files ?? [])];
    e.target.value = '';
    if (files.length === 0) return;
    onPacking(true);
    setProblems([]);
    let next = list;
    let broken = 0;
    while (files.length > 0 && next.length < MAX) {
      try {
        next = [...next, { id: makeId('photo'), data: await shrinkPhoto(files.shift()!) }];
        onChange(next);
        if (next.length === list.length + 1) setAt(list.length);
      } catch {
        broken += 1;
      }
    }
    setProblems([
      ...(files.length > 0 ? ['5장까지라고 했지 윤두빈.'] : []),
      ...(broken > 0 ? [`열 수 없는 사진 ${broken}장은 빼고 담았두.`] : []),
    ]);
    onPacking(false);
  }

  function move(step: number) {
    const next = [...list];
    [next[now], next[now + step]] = [next[now + step], next[now]];
    onChange(next);
    setAt(now + step);
    setProblems([]);
  }

  function drop() {
    onChange(list.filter((_, i) => i !== now));
    setAt(Math.max(0, Math.min(now, list.length - 2)));
    setProblems([]);
  }

  const control =
    'inline-flex items-center justify-center gap-1.5 min-h-11 px-2 rounded-full border border-line bg-white text-[15px] font-semibold hover:bg-soft transition-colors disabled:text-ink/40 disabled:hover:bg-white';

  return (
    <section aria-label="우리 사진" className="flex flex-col gap-2.5">
      <div className="flex items-baseline justify-between">
        <h2 className="text-[17px] leading-6 font-semibold">우리 사진</h2>
        <p className="text-[15px] text-mocha">
          {list.length}/{MAX}장
        </p>
      </div>
      <div role="status" className="text-[15px] leading-[22px] font-semibold text-rosewood empty:hidden">
        {problems.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
      <input ref={input} type="file" accept="image/*" multiple onChange={add} className="hidden" aria-hidden="true" tabIndex={-1} />
      {list.length > 0 ? (
        <>
          <Picture src={pictureOf(list[now])} alt={`${now + 1}번째 사진`} className="w-full aspect-[4/3] rounded-[22px]" />
          <ul className="grid grid-cols-5 gap-2">
            {list.map((photo, i) => (
              <li key={photo.id}>
                <button
                  type="button"
                  aria-pressed={i === now}
                  aria-label={`${i + 1}번째 사진${i === 0 ? ', 대표 사진' : ''}`}
                  onClick={() => setAt(i)}
                  className={`relative block w-full h-16 overflow-hidden rounded-2xl border-[3px] ${i === now ? 'border-rose' : 'border-cream'}`}
                >
                  <Picture src={pictureOf(photo)} alt="" className="size-full rounded-xl" />
                  {i === 0 && (
                    <span className="absolute inset-x-0 bottom-0 pt-px pb-0.5 bg-ink/78 text-white text-[13px] leading-[18px] font-semibold text-center">
                      대표
                    </span>
                  )}
                </button>
              </li>
            ))}
            {list.length < MAX && (
              <li>
                <button
                  type="button"
                  aria-label="사진 더 넣기"
                  disabled={packing}
                  onClick={() => input.current?.click()}
                  className="grid place-items-center w-full h-16 rounded-2xl border-[1.5px] border-dashed border-mocha bg-white text-rose disabled:opacity-60"
                >
                  <Plus aria-hidden="true" className="size-6" strokeWidth={2.2} />
                </button>
              </li>
            )}
          </ul>
          <div className="grid grid-cols-3 gap-2">
            <button type="button" disabled={packing || now === 0} onClick={() => move(-1)} className={control}>
              <ArrowLeft aria-hidden="true" className="size-[18px]" strokeWidth={2.2} />
              앞으로
            </button>
            <button type="button" disabled={packing || now === list.length - 1} onClick={() => move(1)} className={control}>
              뒤로
              <ArrowRight aria-hidden="true" className="size-[18px]" strokeWidth={2.2} />
            </button>
            <button type="button" disabled={packing} onClick={drop} className={`${control} text-rosewood`}>
              <Trash2 aria-hidden="true" className="size-[18px]" strokeWidth={2.2} />
              빼기
            </button>
          </div>
          <p className="text-sm text-mocha">{packing ? '사진 담는 두' : '맨 앞 사진이 대표 사진이야.'}</p>
        </>
      ) : (
        <button
          type="button"
          disabled={packing || checking}
          onClick={() => input.current?.click()}
          className="flex flex-col items-center justify-center gap-1.5 h-52 rounded-[22px] border-[1.5px] border-dashed border-mocha bg-white text-base font-semibold"
        >
          <Camera aria-hidden="true" className="size-[30px] text-rose" strokeWidth={1.8} />
          {packing ? (
            '사진 담는 두'
          ) : (
            <>
              사진 올리세요.
              <span className="text-sm font-normal text-mocha">한 번에 5장까지 !</span>
            </>
          )}
        </button>
      )}
    </section>
  );
}

function Picture({ src, alt, className }: { src: string | null | undefined; alt: string; className: string }) {
  if (src) return <img src={src} alt={alt} className={`object-cover ${className}`} />;
  return (
    <span role={alt ? 'img' : undefined} aria-label={alt || undefined} className={`grid place-items-center bg-soft text-mocha ${className}`}>
      {src === null && <ImageOff aria-hidden="true" className="size-6" strokeWidth={1.8} />}
    </span>
  );
}
