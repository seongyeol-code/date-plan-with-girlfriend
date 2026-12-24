import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export type Tab = 'today' | 'courses' | 'us';
export type Route =
  | { view: Tab | 'roulette' | 'ai' }
  | { view: 'course' | 'plan' | 'record' | 'entry' | 'connect'; id: string };

function parse(hash: string): Route {
  const [view = '', rawId = ''] = hash.replace(/^#\/?/, '').split('/');
  let id = '';
  try {
    id = decodeURIComponent(rawId);
  } catch {
    return { view: 'today' };
  }
  switch (view) {
    case 'courses':
    case 'us':
    case 'roulette':
    case 'ai':
      return { view };
    case 'course':
    case 'plan':
    case 'entry':
      return id ? { view, id } : { view: 'today' };
    case 'connect':
      return { view, id: id || 'start' };
    case 'record':
      return { view, id: id || 'new' };
    default:
      return { view: 'today' };
  }
}

export function pathOf(route: Route): string {
  return 'id' in route ? `#/${route.view}/${encodeURIComponent(route.id)}` : `#/${route.view}`;
}

/** 주소의 # 뒤로 화면을 나눈다. 휴대폰의 뒤로 가기가 그대로 동작하고, 돌아오면 보던 위치로 간다. */
export function useRoute() {
  const [route, setRoute] = useState<Route>(() => parse(window.location.hash));
  const shown = useRef(pathOf(route));
  const scrollByPath = useRef(new Map<string, number>());
  const depth = useRef(0);
  const forward = useRef(false);

  useEffect(() => {
    window.history.scrollRestoration = 'manual';
    const onChange = () => {
      const next = parse(window.location.hash);
      if (pathOf(next) === shown.current) return; // go()가 이미 바꿔 둔 화면
      depth.current = Math.max(0, depth.current - 1);
      shown.current = pathOf(next);
      setRoute(next);
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  useLayoutEffect(() => {
    window.scrollTo(0, forward.current ? 0 : (scrollByPath.current.get(pathOf(route)) ?? 0));
    forward.current = false;
  }, [route]);

  const go = useCallback((next: Route, options?: { replace?: boolean }) => {
    const target = pathOf(next);
    if (target === shown.current) return;
    scrollByPath.current.set(shown.current, window.scrollY);
    forward.current = true;
    shown.current = target;
    if (options?.replace) {
      window.location.replace(target);
    } else {
      depth.current += 1;
      window.location.hash = target;
    }
    setRoute(next);
  }, []);

  /** 앱 안에서 넘어온 화면이면 뒤로, 주소로 바로 열었으면 정해진 화면으로 간다. */
  const back = useCallback(
    (fallback: Route) => {
      if (depth.current > 0) window.history.back();
      else go(fallback, { replace: true });
    },
    [go],
  );

  return { route, go, back };
}
