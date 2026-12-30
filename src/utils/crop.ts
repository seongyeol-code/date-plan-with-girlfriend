/** 사진에서 남길 부분. 전체를 1로 본 비율이다. */
export interface Crop {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type CropShape = 'whole' | 'square' | 'tall' | 'wide';

/** 확대 창에서 보고 있는 모습. x와 y는 칸 한가운데에 온 사진 속 자리(0~1)다. */
export interface CropView {
  shape: CropShape;
  zoom: number;
  x: number;
  y: number;
}

export const WHOLE: Crop = { x: 0, y: 0, width: 1, height: 1 };
export const START_VIEW: CropView = { shape: 'whole', zoom: 1, x: 0.5, y: 0.5 };
export const MAX_ZOOM = 5;

const between = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** 칸의 가로 ÷ 세로. 원래 모양이면 사진과 같다. */
export function shapeRatio(shape: CropShape, photoRatio: number): number {
  return { whole: photoRatio, square: 1, tall: 3 / 4, wide: 4 / 3 }[shape];
}

/** 확대하지 않았을 때는 사진이 칸을 빈틈없이 채우는 가장 넓은 부분이 보인다. */
export function cropOf(view: CropView, photoRatio: number): Crop {
  const wider = shapeRatio(view.shape, photoRatio) / photoRatio;
  const width = Math.min(1, wider) / view.zoom;
  const height = Math.min(1, 1 / wider) / view.zoom;
  return { x: view.x - width / 2, y: view.y - height / 2, width, height };
}

/** 칸 안에 사진이 없는 자리가 생기지 않게 한다. */
export function settle(view: CropView, photoRatio: number): CropView {
  const zoomed = { ...view, zoom: between(view.zoom, 1, MAX_ZOOM) };
  const { width, height } = cropOf(zoomed, photoRatio);
  return {
    ...zoomed,
    x: between(view.x, width / 2, 1 - width / 2),
    y: between(view.y, height / 2, 1 - height / 2),
  };
}

/** 손가락 밑에 있던 사진 속 자리가 손가락을 따라오게 옮기고 확대한다. from과 to는 칸 안의 자리(0~1)다. */
export function follow(
  view: CropView,
  photoRatio: number,
  zoom: number,
  from: [x: number, y: number],
  to: [x: number, y: number],
): CropView {
  const before = cropOf(view, photoRatio);
  const next = { ...view, zoom: between(zoom, 1, MAX_ZOOM) };
  const { width, height } = cropOf(next, photoRatio);
  return settle(
    {
      ...next,
      x: before.x + from[0] * before.width + (0.5 - to[0]) * width,
      y: before.y + from[1] * before.height + (0.5 - to[1]) * height,
    },
    photoRatio,
  );
}

export function isWhole(crop: Crop): boolean {
  return crop.width > 0.999 && crop.height > 0.999;
}
