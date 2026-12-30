import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Camera, ImageOff, Plus, Trash2, ZoomIn } from 'lucide-react';
import { makeId } from '../services/diaryService';
import { shrinkPhoto } from '../services/photoService';
import type { DiaryEntry, PickedPhoto } from '../types';
import { isWhole, type Crop, type CropView } from '../utils/crop';
import { DIARY_LIMITS, photoIdsOf } from '../utils/diary';
import type { LoadPhoto } from './EntryPhoto';
import { PhotoZoom } from './PhotoZoom';
import { button, Sheet } from './ui';

const MAX = DIARY_LIMITS.PHOTOS;

/** 확대하기 전의 사진. 기록을 저장하기 전에는 언제든 다시 맞출 수 있다. */
interface Source {
  /** 갤러리에서 고른 원본. 이미 저장한 사진이면 null */
  file: File | null;
  whole: string;
  /** 이미 저장한 사진의 id */
  savedId: string | null;
  view: CropView | null;
}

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
  const [zooming, setZooming] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const sources = useRef(new Map<string, Source>());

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
  const sourceOf = (photo: PickedPhoto): Source =>
    sources.current.get(photo.id) ?? { file: null, whole: pictureOf(photo) ?? '', savedId: photo.id, view: null };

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
        const file = files.shift()!;
        const photo = { id: makeId('photo'), data: await shrinkPhoto(file) };
        sources.current.set(photo.id, { file, whole: photo.data, savedId: null, view: null });
        next = [...next, photo];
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

  async function zoom(view: CropView, crop: Crop) {
    const photo = list[now];
    const source = sourceOf(photo);
    setZooming(false);
    setProblems([]);
    onPacking(true);
    try {
      let next: PickedPhoto;
      if (isWhole(crop)) {
        next = source.savedId ? { id: source.savedId, data: null } : { id: photo.id, data: source.whole };
      } else {
        // 원본에서 잘라야 확대해도 흐리지 않다. 원본을 다시 못 읽으면 줄여 둔 사진에서 자른다.
        const data = await shrinkPhoto(source.file ?? source.whole, crop).catch(() => shrinkPhoto(source.whole, crop));
        // 저장한 사진은 그대로 두고 새 사진으로 바꿔 넣는다. 예전 사진은 기록을 저장할 때 지워진다.
        next = { id: photo.id === source.savedId ? makeId('photo') : photo.id, data };
      }
      sources.current.set(next.id, { ...source, view });
      onChange(list.map((p, i) => (i === now ? next : p)));
    } catch {
      setProblems(['사진을 확대하지 못했어요. 다시 해주세요.']);
    }
    onPacking(false);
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
          <div className="relative">
            <Picture src={pictureOf(list[now])} alt={`${now + 1}번째 사진`} fit="object-contain bg-soft" className="w-full aspect-square rounded-[22px]" />
            <button
              type="button"
              disabled={packing || !pictureOf(list[now])}
              onClick={() => setZooming(true)}
              className={`${button.pill} absolute right-3 bottom-3 disabled:opacity-60`}
            >
              <ZoomIn aria-hidden="true" className="size-[18px]" strokeWidth={2.2} />
              확대하기
            </button>
          </div>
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
          <Sheet open={zooming} title="사진 확대하기" steady onClose={() => setZooming(false)}>
            <PhotoZoom
              src={sourceOf(list[now]).whole}
              view={sourceOf(list[now]).view}
              onApply={(view, crop) => void zoom(view, crop)}
              onCancel={() => setZooming(false)}
            />
          </Sheet>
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

function Picture({
  src,
  alt,
  fit = 'object-cover',
  className,
}: {
  src: string | null | undefined;
  alt: string;
  fit?: string;
  className: string;
}) {
  if (src) return <img src={src} alt={alt} className={`${fit} ${className}`} />;
  return (
    <span role={alt ? 'img' : undefined} aria-label={alt || undefined} className={`grid place-items-center bg-soft text-mocha ${className}`}>
      {src === null && <ImageOff aria-hidden="true" className="size-6" strokeWidth={1.8} />}
    </span>
  );
}
