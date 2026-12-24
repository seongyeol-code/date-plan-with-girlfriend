/**
 * 룰렛 각도 계산. 조각 i는 회전값이 0일 때 12시 방향부터 시계 방향으로
 * [i * 조각각도, (i + 1) * 조각각도)를 차지하고, 바늘은 12시에 고정되어 있다.
 */
export function winningIndex(rotationDeg: number, sliceCount: number): number {
  if (sliceCount <= 0) return -1;
  const angleUnderPointer = (((-rotationDeg % 360) + 360) % 360);
  return Math.min(sliceCount - 1, Math.floor(angleUnderPointer / (360 / sliceCount)));
}

/** 지금 각도에서 여러 바퀴를 더 돌아 target 조각 안쪽에 멈추는 각도를 구한다. position은 조각 안의 위치(0~1). */
export function spinTo(currentDeg: number, sliceCount: number, target: number, turns = 6, position = 0.5): number {
  if (sliceCount <= 0) return currentDeg;
  const slice = 360 / sliceCount;
  const inside = Math.max(0.2, Math.min(0.8, position)); // 조각 경계에 걸치지 않게 한다
  const desired = (360 - (target + inside) * slice + 360) % 360;
  const current = ((currentDeg % 360) + 360) % 360;
  return currentDeg + turns * 360 + ((desired - current + 360) % 360);
}
