import { useEffect, useRef, useState } from 'react';
import { ZoomIn, ZoomOut } from 'lucide-react';
import { cropOf, follow, MAX_ZOOM, settle, shapeRatio, START_VIEW, type Crop, type CropShape, type CropView } from '../utils/crop';
import { button, choice } from './ui';

const SHAPES: [CropShape, string][] = [
  ['whole', '원래'],
  ['square', '정사각'],
  ['tall', '세로'],
  ['wide', '가로'],
];
/** 사진 칸이 쓸 수 있는 높이. 작은 휴대폰에서도 아래 버튼까지 한 화면에 들어온다. */
const ROOM = 'clamp(180px, 88dvh - 318px - env(safe-area-inset-bottom), 440px)';

interface Props {
  src: string;
  /** 지난번에 확대한 모습. 처음이면 null */
  view: CropView | null;
  onApply: (view: CropView, crop: Crop) => void;
  onCancel: () => void;
}

/** 두 손가락이나 막대로 사진을 확대하고, 칸 안에 보이는 부분만 남긴다. */
export function PhotoZoom({ src, view: last, onApply, onCancel }: Props) {
  const [view, setView] = useState<CropView>(last ?? START_VIEW);
  const [ratio, setRatio] = useState<number | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  const fingers = useRef(new Map<number, [x: number, y: number]>());

  const spot = (x: number, y: number): [number, number] => {
    const box = frame.current!.getBoundingClientRect();
    return [(x - box.left) / box.width, (y - box.top) / box.height];
  };

  // 휠로 확대할 때 뒤의 창이 같이 움직이지 않게 하려면 직접 달아야 한다.
  useEffect(() => {
    const box = frame.current;
    if (!box || !ratio) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const at = spot(e.clientX, e.clientY);
      setView((now) => follow(now, ratio, now.zoom * Math.exp(-e.deltaY / 400), at, at));
    };
    box.addEventListener('wheel', onWheel, { passive: false });
    return () => box.removeEventListener('wheel', onWheel);
  }, [ratio]);

  function middle(): { at: [number, number]; apart: number } {
    const [a, b = a] = [...fingers.current.values()];
    return { at: spot((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), apart: Math.hypot(a[0] - b[0], a[1] - b[1]) };
  }

  function press(e: React.PointerEvent) {
    if (fingers.current.size >= 2) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    fingers.current.set(e.pointerId, [e.clientX, e.clientY]);
  }

  function drag(e: React.PointerEvent) {
    if (!ratio || !fingers.current.has(e.pointerId)) return;
    const before = middle();
    fingers.current.set(e.pointerId, [e.clientX, e.clientY]);
    const after = middle();
    const stretch = before.apart > 0 ? after.apart / before.apart : 1;
    setView((now) => follow(now, ratio, now.zoom * stretch, before.at, after.at));
  }

  const release = (e: React.PointerEvent) => fingers.current.delete(e.pointerId);

  function nudge(e: React.KeyboardEvent) {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!step || !ratio) return;
    e.preventDefault();
    const { width, height } = cropOf(view, ratio);
    setView(settle({ ...view, x: view.x + step[0] * width * 0.1, y: view.y + step[1] * height * 0.1 }, ratio));
  }

  const crop = ratio ? cropOf(view, ratio) : null;
  const frameRatio = shapeRatio(view.shape, ratio ?? 1);

  return (
    <div className="flex flex-col gap-4">
      <p className="-mt-3 text-[15px] leading-[22px] text-mocha">두 손가락으로 벌려서 보여줄 부분만 남겨요.</p>
      <div className="grid place-items-center" style={{ height: ROOM }}>
        <div
          ref={frame}
          role="group"
          tabIndex={0}
          aria-label="보여줄 부분. 화살표 키로 옮길 수 있어요"
          onPointerDown={press}
          onPointerMove={drag}
          onPointerUp={release}
          onPointerCancel={release}
          onKeyDown={nudge}
          className="relative overflow-hidden rounded-[22px] bg-soft touch-none select-none cursor-grab active:cursor-grabbing"
          style={{ aspectRatio: frameRatio, width: `min(100%, calc(${ROOM} * ${frameRatio}))` }}
        >
          <img
            src={src}
            alt=""
            draggable={false}
            onLoad={(e) => setRatio(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)}
            className={`absolute left-0 top-0 max-w-none origin-top-left ${crop ? '' : 'invisible'}`}
            style={
              crop
                ? {
                    width: `${100 / crop.width}%`,
                    height: `${100 / crop.height}%`,
                    transform: `translate(${-crop.x * 100}%, ${-crop.y * 100}%)`,
                  }
                : undefined
            }
          />
        </div>
      </div>

      <div className="flex items-center gap-3">
        <ZoomOut aria-hidden="true" className="size-6 shrink-0 text-mocha" strokeWidth={1.9} />
        <input
          type="range"
          aria-label="확대"
          aria-valuetext={`${view.zoom.toFixed(1)}배`}
          min={1}
          max={MAX_ZOOM}
          step={0.01}
          value={view.zoom}
          disabled={!ratio}
          onChange={(e) => ratio && setView(settle({ ...view, zoom: Number(e.target.value) }, ratio))}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.preventDefault();
          }}
          className="flex-1 min-w-0 h-11 accent-rose"
        />
        <ZoomIn aria-hidden="true" className="size-6 shrink-0 text-mocha" strokeWidth={1.9} />
      </div>

      <div role="radiogroup" aria-label="사진 모양" className="grid grid-cols-4 gap-2">
        {SHAPES.map(([shape, name]) => (
          <button
            key={shape}
            type="button"
            role="radio"
            aria-checked={shape === view.shape}
            disabled={!ratio}
            onClick={() => ratio && setView(settle({ ...view, shape }, ratio))}
            className={`min-h-11 rounded-2xl border text-[15px] font-semibold ${choice(shape === view.shape)}`}
          >
            {name}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-[1fr_2fr] gap-2.5">
        <button type="button" onClick={onCancel} className={`${button.soft} min-h-14! rounded-[18px]!`}>
          취소
        </button>
        <button type="button" disabled={!crop} onClick={() => crop && onApply(view, crop)} className={button.primary}>
          이대로 넣기
        </button>
      </div>
    </div>
  );
}
