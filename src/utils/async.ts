const CLOUD_TIMEOUT_MS = 12_000;

/** 인터넷이 끊기면 Firestore 저장은 끝나지 않고 기다리기만 하므로 시간을 정해 둔다. */
export function withTimeout<T>(work: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('timeout')), CLOUD_TIMEOUT_MS);
    work.then(resolve, reject).finally(() => window.clearTimeout(timer));
  });
}
