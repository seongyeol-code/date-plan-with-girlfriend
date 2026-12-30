import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, Heart } from 'lucide-react';
import { PHOTO_ASSETS } from '../data/courses';
import { photoOf, photoUrl } from '../data/photos';
import type { PhotoKey } from '../types';

const MASCOTS = {
  date: { src: '/src/assets/images/mascot_couple_date_1797523232736.jpg', alt: '하트 풍선을 든 곰돌이와 토끼' },
  weather: { src: '/src/assets/images/mascot_couple_weather_1797523233730.jpg', alt: '우산을 함께 쓴 곰돌이와 토끼' },
  diary: { src: '/src/assets/images/mascot_couple_diary_1797523231150.jpg', alt: '함께 다이어리를 쓰는 곰돌이와 토끼' },
};

export function Mascot({ variant, className = '' }: { variant: keyof typeof MASCOTS; className?: string }) {
  const { src, alt } = MASCOTS[variant];
  return <img src={src} alt={alt} className={`object-cover rounded-[28px] shrink-0 ${className}`} />;
}

/** 위키미디어는 한꺼번에 많이 부르면 잠깐 거절한다. 그때 다시 불러 볼 간격(ms) */
const RETRY_AFTER = [5_000, 20_000];

/**
 * 코스의 실제 장소 사진을 보여주고, 사진이 없거나 못 불러오면 photoKey 그림을 보여준다.
 * 옆에 같은 내용의 글이 있을 때는 decorative로 두어 화면 읽기에서 건너뛰게 한다.
 */
export function CoursePhoto({
  photoKey,
  courseId,
  large = false,
  className = '',
  decorative = false,
  onShown,
}: {
  photoKey: PhotoKey;
  courseId?: string;
  large?: boolean;
  className?: string;
  decorative?: boolean;
  /** 실제 사진을 보여주면 true, 그림으로 바꾸면 false */
  onShown?: (real: boolean) => void;
}) {
  const photo = photoOf(courseId);
  if (photo) {
    const src = photoUrl(photo, large ? 960 : 330);
    // 코스가 바뀌면 새로 그려서, 사진이 오는 동안 앞 코스 사진이 남아 있지 않게 한다.
    return <PlacePhotoImage key={src} {...{ src, photoKey, large, className, decorative, onShown }} alt={photo.subject} />;
  }
  return <DrawnPhoto photoKey={photoKey} className={className} decorative={decorative} />;
}

function DrawnPhoto({ photoKey, className, decorative }: { photoKey: PhotoKey; className: string; decorative: boolean }) {
  const asset = PHOTO_ASSETS[photoKey] ?? PHOTO_ASSETS.seongsu;
  return <img src={asset.src} alt={decorative ? '' : asset.alt} className={`object-cover ${className}`} />;
}

function PlacePhotoImage({
  src,
  alt,
  photoKey,
  large,
  className,
  decorative,
  onShown,
}: {
  src: string;
  alt: string;
  photoKey: PhotoKey;
  large: boolean;
  className: string;
  decorative: boolean;
  onShown?: (real: boolean) => void;
}) {
  const spot = useRef<HTMLSpanElement>(null);
  const [near, setNear] = useState(large);
  const [failed, setFailed] = useState(false);

  // 브라우저의 loading="lazy"는 화면 밖 수십 장까지 미리 불러서, 곧 보일 것만 직접 고른다.
  useEffect(() => {
    if (near || !spot.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setNear(true);
      },
      { rootMargin: '200px 0px' },
    );
    observer.observe(spot.current);
    return () => observer.disconnect();
  }, [near]);

  useEffect(() => {
    if (!failed) return;
    let timer = 0;
    let alive = true;
    const retry = (turn: number) => {
      if (turn >= RETRY_AFTER.length) return;
      timer = window.setTimeout(() => {
        const probe = new Image();
        probe.onload = () => {
          if (!alive) return;
          setFailed(false);
          onShown?.(true);
        };
        probe.onerror = () => {
          if (alive) retry(turn + 1);
        };
        probe.src = src;
      }, RETRY_AFTER[turn]);
    };
    retry(0);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
    // onShown은 부모가 그릴 때마다 새로 만들어져서 넣으면 기다리던 시간이 처음으로 돌아간다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [failed, src]);

  if (!near) return <span ref={spot} aria-hidden="true" className={`block bg-soft ${className}`} />;
  if (failed) return <DrawnPhoto photoKey={photoKey} className={className} decorative={decorative} />;
  return (
    <img
      src={src}
      alt={decorative ? '' : alt}
      decoding="async"
      onError={() => {
        setFailed(true);
        onShown?.(false);
      }}
      className={`object-cover bg-soft ${className}`}
    />
  );
}

export const button = {
  primary:
    'flex items-center justify-center w-full min-h-14 px-4 rounded-[18px] bg-rose text-white text-lg font-semibold hover:bg-rosewood transition-colors disabled:opacity-60',
  soft: 'flex items-center justify-center w-full min-h-12 px-4 rounded-2xl bg-soft text-ink text-base font-semibold hover:bg-line transition-colors disabled:opacity-60',
  pill: 'inline-flex items-center justify-center gap-1.5 min-h-11 px-4 rounded-full border border-line bg-white text-ink text-[15px] font-semibold hover:bg-soft transition-colors',
  text: 'inline-flex items-center justify-center min-h-11 px-3 text-[15px] font-medium text-mocha underline underline-offset-4 hover:text-ink',
};

export function choice(on: boolean): string {
  return on ? 'bg-ink border-ink text-white' : 'bg-white border-line text-ink hover:bg-soft';
}

export function SaveButton({
  saved,
  name,
  onToggle,
  className = '',
}: {
  saved: boolean;
  name: string;
  onToggle: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={saved}
      aria-label={`${name} 찜하기`}
      className={`grid place-items-center size-11 rounded-full text-rose ${className}`}
    >
      <Heart aria-hidden="true" className="size-6" strokeWidth={1.9} fill={saved ? 'currentColor' : 'none'} />
    </button>
  );
}

export function BackButton({ onClick, className = '' }: { onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="뒤로"
      className={`grid place-items-center size-11 rounded-full text-ink ${className}`}
    >
      <ChevronLeft aria-hidden="true" className="size-7" strokeWidth={2} />
    </button>
  );
}

/** 이름 첫 글자로 만든 프로필 동그라미 */
export function Avatar({ name, mine, className = 'size-9 text-base' }: { name: string; mine: boolean; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`grid place-items-center shrink-0 rounded-full font-title ${
        mine ? 'bg-blush text-rosewood' : 'bg-line text-ink'
      } ${className}`}
    >
      {Array.from(name.trim())[0] ?? '나'}
    </span>
  );
}

/** 화면 아래에 붙어 있는 큰 버튼 자리 */
export function BottomBar({ children }: { children: ReactNode }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-20 bg-white border-t border-line md:static md:bg-transparent md:border-0">
      <div className="max-w-[480px] mx-auto px-5 pt-3 pb-[calc(16px+env(safe-area-inset-bottom))] md:px-0">{children}</div>
    </div>
  );
}

/** 아래에서 올라오는 창. 브라우저 기본 dialog라 Esc와 초점 이동이 그대로 동작한다. */
export function Sheet({
  open,
  title,
  steady = false,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  /** 바깥을 눌러도 닫지 않는다. 사진을 끌다가 손이 창 밖으로 나가도 그대로 있어야 할 때 쓴다. */
  steady?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-label={title}
      onClose={onClose}
      onClick={(e) => {
        if (!steady && e.target === ref.current) onClose();
      }}
    >
      {open && (
        <div className="flex flex-col gap-5">
          <h2 className="font-title text-2xl">{title}</h2>
          {children}
        </div>
      )}
    </dialog>
  );
}
