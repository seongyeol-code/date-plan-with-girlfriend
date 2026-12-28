import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { Heart, MapPin, Sun, WifiOff, X } from 'lucide-react';
import { auth, googleProvider } from './firebase';
import { AiView } from './components/AiView';
import { AlertsView } from './components/AlertsView';
import { ConnectView } from './components/ConnectView';
import { CourseDetail } from './components/CourseDetail';
import { CoursesView, NO_FILTER } from './components/CoursesView';
import { EntryView } from './components/EntryView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PWAInstallButton } from './components/PWAInstallButton';
import { RecordView } from './components/RecordView';
import { RouletteView } from './components/RouletteView';
import { TodayView } from './components/TodayView';
import { UsView } from './components/UsView';
import { button } from './components/ui';
import { ALL_COURSES, WEATHER_REGIONS } from './data/courses';
import { useCouple } from './hooks/useCouple';
import { useCoupleData } from './hooks/useCoupleData';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { usePush } from './hooks/usePush';
import { useReactions } from './hooks/useReactions';
import { parse, useRoute, type Tab } from './hooks/useRoute';
import { useWeather } from './hooks/useWeather';
import { byNewest, makeId } from './services/diaryService';
import { announce } from './services/pushService';
import type { Course } from './types';
import { AI_COURSE_ID, courseForDistrict, courseFromPlan, planFromCourse } from './utils/courses';
import { todayIso } from './utils/dates';
import { toggleSaved } from './utils/planner';

const TABS: { view: Tab; label: string; icon: typeof Sun }[] = [
  { view: 'today', label: '오늘', icon: Sun },
  { view: 'courses', label: '코스', icon: MapPin },
  { view: 'us', label: '우리', icon: Heart },
];

const REGION_KEY = 'duvin_weather_region';
const AI_COURSE_KEY = 'duvin_ai_course';

function read(storage: () => Storage, key: string): string | null {
  try {
    return storage().getItem(key);
  } catch {
    return null;
  }
}

function write(storage: () => Storage, key: string, value: string): void {
  try {
    storage().setItem(key, value);
  } catch {
    // 저장이 막힌 브라우저에서는 다음에 열 때 기본값으로 시작한다.
  }
}

function loadAiCourse(): Course | null {
  try {
    return JSON.parse(read(() => window.sessionStorage, AI_COURSE_KEY) ?? 'null') as Course | null;
  } catch {
    return null;
  }
}

/** 자정이 지나거나 다시 열었을 때 날짜가 어제로 남지 않게 한다. */
function useToday(): string {
  const [today, setToday] = useState(todayIso);
  useEffect(() => {
    const refresh = () => setToday(todayIso());
    const timer = window.setInterval(refresh, 60_000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  return today;
}

function AppShell() {
  const { route, go, back } = useRoute();
  const today = useToday();
  const isOnline = useOnlineStatus();
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [regionKey, setRegionKey] = useState(() => {
    const saved = read(() => window.localStorage, REGION_KEY);
    return WEATHER_REGIONS.some((r) => r.key === saved) ? (saved as string) : WEATHER_REGIONS[0].key;
  });
  const [filter, setFilter] = useState(NO_FILTER);
  /** 오늘 화면에서 "다른 코스"를 누른 횟수. 날짜나 동네가 바뀌면 처음으로 돌아간다. */
  const [turn, setTurn] = useState({ key: '', count: 0 });
  const [aiCourse, setAiCourse] = useState<Course | null>(loadAiCourse);

  const weather = useWeather(regionKey);
  const data = useCoupleData(user, authReady);
  const { planner, updatePlanner } = data;
  const couple = useCouple({ user, authReady, ready: !data.loading, planner, updatePlanner });
  const reactions = useReactions({ uid: user?.uid ?? null, coupleStatus: couple.status, coupleId: couple.couple?.id ?? null });
  const allEntries = useMemo(
    () => [...data.entries, ...couple.partnerEntries].sort(byNewest),
    [data.entries, couple.partnerEntries],
  );
  const push = usePush({
    uid: user?.uid ?? null,
    authReady,
    myName: couple.myName,
    coupleStatus: couple.status,
    coupleId: couple.couple?.id ?? null,
    today,
    ready: couple.plansLoaded && !data.loading,
    plans: couple.plans,
    entries: allEntries,
    firstMetDate: couple.firstMetDate,
  });

  // 앱이 열려 있을 때 알림을 누르면 새로 열지 않고 그 화면으로 옮긴다. (public/push-sw.js)
  useEffect(() => {
    const worker = navigator.serviceWorker;
    if (!worker) return;
    const onMessage = ({ data: message }: MessageEvent) => {
      if (message?.type === 'open' && typeof message.hash === 'string') go(parse(message.hash));
    };
    worker.addEventListener('message', onMessage);
    return () => worker.removeEventListener('message', onMessage);
  }, [go]);

  useEffect(
    () =>
      onAuthStateChanged(auth, (next) => {
        setUser(next);
        setAuthReady(true);
      }),
    [],
  );

  const onToggleSaved = useCallback((id: string) => updatePlanner((s) => toggleSaved(s, id)), [updatePlanner]);

  async function handleAuth() {
    setAuthNotice(null);
    try {
      if (user) await signOut(auth);
      else await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string }).code ?? '';
      if (!code.includes('popup-closed-by-user') && !code.includes('cancelled-popup-request')) {
        setAuthNotice('로그인 창을 열지 못했어요. 브라우저의 팝업 차단을 풀고 다시 눌러주세요.');
      }
    }
  }

  function findCourse(id: string): Course | null {
    if (id === AI_COURSE_ID) return aiCourse;
    const known = ALL_COURSES.find((c) => c.id === id);
    if (known) return known;
    const custom = /^custom-(서울|경기)-(.+)$/.exec(id);
    return custom ? courseForDistrict(ALL_COURSES, custom[1] as '서울' | '경기', custom[2]) : null;
  }

  function renderView() {
    switch (route.view) {
      case 'today': {
        const turnKey = `${today} ${regionKey}`;
        const count = turn.key === turnKey ? turn.count : 0;
        return (
          <TodayView
            today={today}
            turn={count}
            onTurn={() => setTurn({ key: turnKey, count: count + 1 })}
            been={data.loading ? null : [...allEntries, ...couple.plans]}
            regionKey={regionKey}
            onRegionChange={(key) => {
              setRegionKey(key);
              write(() => window.localStorage, REGION_KEY, key);
            }}
            weather={weather}
            savedIds={planner.savedCourseIds}
            onToggleSaved={onToggleSaved}
            go={go}
          />
        );
      }
      case 'courses':
        return (
          <CoursesView filter={filter} onFilter={setFilter} savedIds={planner.savedCourseIds} onToggleSaved={onToggleSaved} go={go} />
        );
      case 'us':
        return (
          <UsView
            key={user?.uid ?? 'guest'}
            today={today}
            uid={user?.uid ?? null}
            coupleStatus={couple.status}
            partnerId={couple.partnerId}
            partnerName={couple.partnerName}
            loading={data.loading}
            plans={couple.plans}
            entries={allEntries}
            firstMetDate={couple.firstMetDate}
            onFirstMetDate={couple.setFirstMet}
            onAuth={handleAuth}
            loadPhoto={data.loadPhoto}
            photoVersion={data.photoVersion}
            feedbackOf={reactions.of}
            isNew={reactions.isNew}
            push={push}
            go={go}
          />
        );
      case 'roulette':
        return (
          <RouletteView
            pools={planner.roulette}
            onPoolChange={(region, labels) =>
              updatePlanner((s) => ({ ...s, roulette: { ...s.roulette, [region]: labels } }))
            }
            onOpenCourse={(course) => go({ view: 'course', id: course.id })}
            onBack={() => back({ view: 'today' })}
          />
        );
      case 'ai':
        return (
          <AiView
            key={data.loading ? 'loading' : 'ready'}
            regionKey={regionKey}
            taste={planner.taste}
            onTaste={(taste) => {
              if (taste !== planner.taste) updatePlanner((s) => ({ ...s, taste }));
            }}
            onCourse={(course) => {
              setAiCourse(course);
              write(() => window.sessionStorage, AI_COURSE_KEY, JSON.stringify(course));
              go({ view: 'course', id: AI_COURSE_ID });
            }}
            onBack={() => back({ view: 'today' })}
          />
        );
      case 'connect':
        return (
          <ConnectView
            key={user?.uid ?? 'guest'}
            signedIn={Boolean(user)}
            accountName={user?.displayName ?? ''}
            status={couple.status}
            couple={couple.couple}
            myName={couple.myName}
            partnerName={couple.partnerName}
            codeFromLink={route.id === 'start' ? '' : route.id}
            onAuth={handleAuth}
            onInvite={couple.invite}
            onFindInvite={couple.findInvite}
            onAccept={couple.accept}
            onRename={couple.rename}
            onLeave={async () => {
              await push.leave();
              await couple.leave();
            }}
            onBack={() => back({ view: 'us' })}
          />
        );
      case 'alerts':
        return (
          <AlertsView
            push={push}
            partnerName={couple.partnerName}
            onConnect={() => go({ view: 'connect', id: 'start' })}
            onBack={() => back({ view: 'us' })}
          />
        );
      case 'course':
      case 'plan': {
        const plan = route.view === 'plan' ? couple.plans.find((p) => p.id === route.id) : undefined;
        const course = plan ? courseFromPlan(plan) : route.view === 'course' ? findCourse(route.id) : null;
        if (!course) return <Missing loading={data.loading} onBack={() => go({ view: 'courses' })} />;
        const canSave = ALL_COURSES.some((c) => c.id === course.id);
        return (
          <CourseDetail
            key={`${route.view}-${route.id}`}
            course={course}
            today={today}
            plannedDate={plan?.date ?? null}
            saved={planner.savedCourseIds.includes(course.id)}
            onToggleSaved={canSave ? () => onToggleSaved(course.id) : null}
            onPickDate={(date) => {
              if (plan) couple.movePlan(plan.id, date);
              else couple.addPlan(planFromCourse(course, date, makeId('plan')));
              go({ view: 'us' });
            }}
            onCancelPlan={() => {
              if (plan) couple.removePlan(plan.id);
              go({ view: 'us' });
            }}
            onBack={() => back({ view: plan ? 'us' : 'courses' })}
          />
        );
      }
      case 'entry': {
        const entry = allEntries.find((e) => e.id === route.id);
        if (!entry) return <Missing loading={data.loading} onBack={() => go({ view: 'us' })} />;
        const mine = data.entries.includes(entry);
        return (
          <EntryView
            key={entry.id}
            entry={entry}
            onEdit={mine ? () => go({ view: 'edit', id: entry.id }) : null}
            uid={user?.uid ?? null}
            myName={couple.myName}
            partnerName={couple.partnerName}
            status={reactions.status}
            feedback={reactions.of(entry.id)}
            onSeen={reactions.markSeen}
            onReact={(emoji) => reactions.toggle(entry, emoji)}
            onComment={(text, replyTo) => reactions.addComment(entry, text, replyTo)}
            onLikeComment={reactions.likeComment}
            onDeleteComment={reactions.removeComment}
            onConnect={() => go({ view: 'connect', id: 'start' })}
            toComments={route.part === 'comments'}
            loadPhoto={data.loadPhoto}
            photoVersion={data.photoVersion}
            onBack={() => back({ view: 'us' })}
          />
        );
      }
      case 'record':
      case 'edit': {
        const entry = route.view === 'edit' ? data.entries.find((e) => e.id === route.id) : undefined;
        const plan = route.view === 'record' ? couple.plans.find((p) => p.id === route.id) : undefined;
        if (route.view === 'edit' && !entry) return <Missing loading={data.loading} onBack={() => go({ view: 'us' })} />;
        return (
          <RecordView
            key={`${route.view}-${route.id}-${data.loading}`}
            today={today}
            entry={entry ?? null}
            plan={plan ?? null}
            weather={weather.report?.condition ?? null}
            loadPhoto={data.loadPhoto}
            onSave={async (draft, photo) => {
              const added = await data.saveEntry(draft, entry?.id ?? null, photo);
              if (added && couple.partnerId && couple.couple) announce(couple.couple.id, 'entries', added);
              // 기록을 남긴 일정은 예정 목록에서 뺀다.
              if (plan) couple.removePlan(plan.id);
              go(entry ? { view: 'entry', id: entry.id } : { view: 'us' });
            }}
            onDelete={async () => {
              if (entry) {
                await data.deleteEntry(entry.id);
                void reactions.clear(entry.id);
              }
              go({ view: 'us' });
            }}
            onBack={() => back(entry ? { view: 'entry', id: entry.id } : { view: 'us' })}
          />
        );
      }
    }
  }

  const usHasNews = allEntries.some((e) => reactions.isNew(e.id));
  const isTab = TABS.some((t) => t.view === route.view);
  const notices = [
    authNotice && { text: authNotice, close: () => setAuthNotice(null) },
    data.notice && { text: data.notice, close: data.dismissNotice },
    couple.notice && { text: couple.notice, close: couple.dismissNotice },
  ].filter((n): n is { text: string; close: () => void } => Boolean(n));

  return (
    <div className="min-h-dvh flex flex-col">
      <header className="hidden md:block border-b border-line">
        <div className="flex items-center justify-between max-w-[960px] mx-auto px-6 h-16">
          <button type="button" onClick={() => go({ view: 'today' })} className="font-title text-2xl min-h-11">
            두빈전용앱
          </button>
          <div className="flex items-center gap-2">
            <nav aria-label="주요 메뉴" className="flex gap-2">
              {TABS.map((tab) => (
                <button
                  key={tab.view}
                  type="button"
                  aria-current={route.view === tab.view ? 'page' : undefined}
                  onClick={() => go({ view: tab.view })}
                  className={`min-h-11 px-4 rounded-full text-base font-semibold ${
                    route.view === tab.view ? 'bg-blush text-rosewood' : 'text-mocha hover:text-ink'
                  }`}
                >
                  {tab.label}
                  {tab.view === 'us' && usHasNews && <NewsDot className="inline-block ml-1.5 align-middle" />}
                </button>
              ))}
            </nav>
            <PWAInstallButton variant="header" />
          </div>
        </div>
      </header>

      <main
        className={`flex-1 w-full max-w-[960px] mx-auto px-5 pt-5 md:px-6 md:py-10 ${
          isTab ? 'pb-[calc(100px+env(safe-area-inset-bottom))]' : 'pb-6'
        }`}
      >
        {!isOnline && (
          <div role="status" className="flex items-center gap-2.5 mb-4 px-4 py-3 rounded-2xl bg-blush text-[15px] leading-[22px] text-rosewood">
            <WifiOff aria-hidden="true" className="size-4 shrink-0" />
            <span>오프라인 상태예요. 저장해 둔 코스와 기록은 계속 볼 수 있어요.</span>
          </div>
        )}
        {notices.map((notice) => (
          <div key={notice.text} role="status" className="flex items-center gap-2 mb-4 pl-4 pr-1 py-1.5 rounded-2xl bg-blush">
            <p className="flex-1 py-1.5 text-[15px] leading-[22px] text-rosewood">{notice.text}</p>
            <button type="button" onClick={notice.close} aria-label="알림 닫기" className="grid place-items-center size-11 text-rosewood">
              <X aria-hidden="true" className="size-5" />
            </button>
          </div>
        ))}
        {renderView()}
      </main>

      {isTab && (
        <nav aria-label="주요 메뉴" className="md:hidden fixed inset-x-0 bottom-0 z-20 bg-white border-t border-line">
          <div className="grid grid-cols-3 max-w-[480px] mx-auto px-5 pt-2 pb-[calc(12px+env(safe-area-inset-bottom))]">
            {TABS.map(({ view, label, icon: Icon }) => {
              const on = route.view === view;
              return (
                <button
                  key={view}
                  type="button"
                  aria-current={on ? 'page' : undefined}
                  onClick={() => go({ view })}
                  className={`flex flex-col items-center justify-center gap-0.5 min-h-13 text-sm ${
                    on ? 'text-rose font-semibold' : 'text-mocha font-medium'
                  }`}
                >
                  <span className="relative">
                    <Icon aria-hidden="true" className="size-6" strokeWidth={on ? 2.1 : 1.8} />
                    {view === 'us' && usHasNews && <NewsDot className="absolute -right-1.5 -top-0.5" />}
                  </span>
                  {label}
                </button>
              );
            })}
          </div>
        </nav>
      )}
    </div>
  );
}

function NewsDot({ className }: { className: string }) {
  return (
    <span className={`size-2.5 rounded-full bg-rose ${className}`}>
      <span className="sr-only">새 소식</span>
    </span>
  );
}

function Missing({ loading, onBack }: { loading: boolean; onBack: () => void }) {
  return (
    <div className="flex flex-col items-center gap-4 py-24 text-center">
      <p className="text-base">{loading ? '불러오고 있어요' : '찾는 내용이 없어요.'}</p>
      {!loading && (
        <button type="button" onClick={onBack} className={button.pill}>
          돌아가기
        </button>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}
