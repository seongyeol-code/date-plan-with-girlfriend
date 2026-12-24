export type InstallPlatform = 'ios' | 'android' | 'desktop';

/** 사용자 에이전트와 터치 정보로 설치 안내에 맞는 기기 종류를 판단한다. */
export function detectInstallPlatform(userAgent: string, maxTouchPoints = 0): InstallPlatform {
  const ua = userAgent.toLowerCase();
  const isIOS = /iphone|ipad|ipod/.test(ua) || (ua.includes('macintosh') && maxTouchPoints > 1);
  if (isIOS) return 'ios';
  if (ua.includes('android')) return 'android';
  return 'desktop';
}

/** 카카오톡 등 인앱 브라우저에서는 홈 화면 설치가 막히므로 따로 안내한다. */
export function isInAppBrowser(userAgent: string): boolean {
  return /kakaotalk|instagram|naver|line\/|fban|fbav/i.test(userAgent);
}

/** 홈 화면에서 단독 앱(standalone)으로 열렸는지 확인한다. */
export function isStandaloneDisplay(matchMediaStandalone: boolean, navigatorStandalone?: boolean): boolean {
  return matchMediaStandalone || navigatorStandalone === true;
}
