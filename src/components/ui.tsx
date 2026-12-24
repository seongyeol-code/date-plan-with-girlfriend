import { useEffect, useRef, type ReactNode } from 'react';
import { ChevronLeft, Heart } from 'lucide-react';
import { PHOTO_ASSETS } from '../data/courses';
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

/** 옆에 같은 내용의 글이 있을 때는 decorative로 두어 화면 읽기에서 건너뛰게 한다. */
export function CoursePhoto({
  photoKey,
  className = '',
  decorative = false,
}: {
  photoKey: PhotoKey;
  className?: string;
  decorative?: boolean;
}) {
  const asset = PHOTO_ASSETS[photoKey] ?? PHOTO_ASSETS.seongsu;
  return <img src={asset.src} alt={decorative ? '' : asset.alt} className={`object-cover ${className}`} />;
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
  onClose,
  children,
}: {
  open: boolean;
  title: string;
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
        if (e.target === ref.current) onClose();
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
