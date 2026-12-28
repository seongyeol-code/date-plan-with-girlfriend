import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export type Tab = 'today' | 'courses' | 'us';
export type Route =
  | { view: Tab | 'roulette' | 'ai' | 'alerts' }
  | { view: 'course' | 'plan' | 'record' | 'edit' | 'connect'; id: string }
  /** comments면 댓글이 있는 곳까지 내려가서 연다. 댓글 알림을 눌렀을 때 쓴다. */
  | { view: 'entry'; id: string; part?: 'comments' };

export function parse(hash: string): Route {
  const [view = '', rawId = '', part = ''] = hash.replace(/^#\/?/, '').split('/');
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
    case 'alerts':
      return { view };
    case 'entry':
      if (!id) return { view: 'today' };
      return part === 'comments' ? { view, id, part } : { view, id };
    case 'course':
    case 'plan':
    case 'edit':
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

const HOME = '#/today';
/** 오늘 화면 바로 위에만 놓이는 화면 */
const BRANCHES: Route['view'][] = ['courses', 'us', 'roulette', 'ai'];

/**
 * 다음 화면으로 갔을 때 남아 있어야 할 뒤로 가기 순서. 마지막이 지금 화면이다.
 * 탭을 아무리 옮겨도 [오늘, 탭, 상세]보다 깊어지지 않아서 뒤로 가기 두세 번이면 앱 밖으로 나간다.
 * 기록 고치기만 보던 기록 위에 한 칸 더 놓여서, 뒤로 가면 그 기록으로 돌아간다.
 */
export function stackFor(stack: string[], next: Route): string[] {
  const path = pathOf(next);
  if (path === HOME) return [HOME];
  if (BRANCHES.includes(next.view)) return [HOME, path];
  if (next.view === 'edit') return [...stackFor(stack, { view: 'entry', id: next.id }), path];
  const at = stack.indexOf(path);
  if (at >= 0) return stack.slice(0, at + 1);
  // 상세 위에 다른 상세를 쌓지 않고 바꿔 놓는다.
  return [...stack.filter((p) => p === HOME || BRANCHES.includes(parse(p).view)), path];
}

/** 브라우저 기록 한 칸마다 거기까지의 순서를 적어 두면, 새로 고침이나 앞으로 가기 뒤에도 이어진다. */
function savedStack(state: unknown): string[] | null {
  const stack = (state as { stack?: unknown } | null)?.stack;
  const ok = Array.isArray(stack) && stack.length > 0 && stack.every((s) => typeof s === 'string');
  return ok && stack.at(-1) === pathOf(parse(window.location.hash)) ? (stack as string[]) : null;
}

/** 뒤로 옮겨 달라고 했는데 브라우저가 답하지 않을 때 기다리는 시간(ms) */
const TRAVEL_TIMEOUT = 1_000;

/** 주소의 # 뒤로 화면을 나눈다. 휴대폰의 뒤로 가기가 그대로 동작하고, 돌아오면 보던 위치로 간다. */
export function useRoute() {
  const [route, setRoute] = useState<Route>(() => parse(window.location.hash));
  const shown = useRef(pathOf(route));
  const scrollByPath = useRef(new Map<string, number>());
  const forward = useRef(false);
  /** 브라우저에 실제로 쌓여 있는 순서 */
  const stack = useRef<string[]>([shown.current]);
  /** 만들려는 순서. 뒤로 옮기는 동안 또 눌러도 마지막에 누른 곳으로 맞춘다. */
  const wanted = useRef<string[] | null>(null);
  const travel = useRef<{ to: number; timer: number } | null>(null);

  /** 브라우저 기록을 wanted와 같게 만든다. 줄여야 하면 먼저 뒤로 옮기고, 도착한 뒤 이어서 쓴다. */
  const sync = useCallback(() => {
    const target = wanted.current;
    if (!target || travel.current) return;
    const now = stack.current;
    let same = 0;
    while (same < now.length && same < target.length && now[same] === target[same]) same += 1;
    const from = Math.min(same, target.length - 1);
    const distance = from - (now.length - 1);
    if (distance < 0) {
      const timer = window.setTimeout(() => {
        // 옮겨지지 않았으면 지금 칸이 바닥이라고 보고 여기서부터 쓴다.
        travel.current = null;
        stack.current = [now[now.length - 1]];
        sync();
      }, TRAVEL_TIMEOUT);
      travel.current = { to: from, timer };
      window.history.go(distance);
      return;
    }
    for (let i = from; i < target.length; i += 1) {
      const state = { stack: target.slice(0, i + 1) };
      if (i < now.length) window.history.replaceState(state, '', target[i]);
      else window.history.pushState(state, '', target[i]);
    }
    stack.current = target;
    wanted.current = null;
  }, []);

  useEffect(() => {
    window.history.scrollRestoration = 'manual';
    stack.current = savedStack(window.history.state) ?? [shown.current];
    window.history.replaceState({ stack: stack.current }, '');
    const onPop = () => {
      if (travel.current) {
        window.clearTimeout(travel.current.timer);
        stack.current = stack.current.slice(0, travel.current.to + 1);
        travel.current = null;
        sync();
        return;
      }
      const next = parse(window.location.hash);
      const path = pathOf(next);
      stack.current = savedStack(window.history.state) ?? [path];
      window.history.replaceState({ stack: stack.current }, '');
      if (path === shown.current) return;
      shown.current = path;
      setRoute(next);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [sync]);

  useLayoutEffect(() => {
    window.scrollTo(0, forward.current ? 0 : (scrollByPath.current.get(pathOf(route)) ?? 0));
    forward.current = false;
  }, [route]);

  const go = useCallback(
    (next: Route) => {
      const path = pathOf(next);
      if (path === shown.current) return;
      scrollByPath.current.set(shown.current, window.scrollY);
      forward.current = true;
      shown.current = path;
      wanted.current = stackFor(wanted.current ?? stack.current, next);
      sync();
      setRoute(next);
    },
    [sync],
  );

  /** 앱 안에서 넘어온 화면이면 뒤로, 주소로 바로 열었으면 정해진 화면으로 간다. */
  const back = useCallback(
    (fallback: Route) => {
      if (!wanted.current && stack.current.length > 1) window.history.back();
      else go(fallback);
    },
    [go],
  );

  return { route, go, back };
}
