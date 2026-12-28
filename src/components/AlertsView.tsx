import { useState, type ReactNode } from 'react';
import { WEATHER_REGIONS } from '../data/courses';
import type { Push, PushStatus } from '../hooks/usePush';
import { PushError } from '../services/pushService';
import { withSubject } from '../utils/couple';
import type { PushPrefs } from '../utils/push';
import { detectInstallPlatform } from '../utils/pwa';
import { BackButton, button } from './ui';

interface Props {
  push: Push;
  partnerName: string;
  onConnect: () => void;
  onBack: () => void;
}

const card = 'flex flex-col px-4 py-1 rounded-[22px] border border-line bg-white';
const isIOS = () => detectInstallPlatform(window.navigator.userAgent, window.navigator.maxTouchPoints) === 'ios';

/** 켤 수 없는 까닭과, 그때 할 일 */
const CANNOT: Partial<Record<PushStatus, string>> = {
  loading: '알림 설정을 불러오고 있어요',
  alone: '둘이 연결하면 서로의 소식을 알림으로 받을 수 있어요.',
  install: '아이폰은 홈 화면에 추가한 앱에서만 알림을 켤 수 있어요. 홈 화면의 두빈전용앱 아이콘을 눌러서 열어주세요.',
  unsupported: '이 브라우저에서는 알림을 쓸 수 없어요. 홈 화면에 설치한 앱이나 Chrome으로 열어주세요.',
  unset: '알림을 보낼 준비가 아직 안 됐어요. AI Studio의 Secrets에 PUSH_SECRET을 넣고 다시 배포하면 바로 켤 수 있어요.',
  denied: '아직 알림을 켤 수 없어요. 앱의 보안 규칙(firestore.rules)을 배포하면 바로 켤 수 있어요.',
  failed: '알림 설정에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 눌러주세요.',
};

function Switch({ label, sub, on, disabled, onChange }: { label: string; sub?: string; on: boolean; disabled?: boolean; onChange: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={disabled}
      onClick={onChange}
      className="flex items-center justify-between gap-3 w-full min-h-[54px] py-1 text-left"
    >
      <span className="flex flex-col">
        <span className="text-base font-medium">{label}</span>
        {sub && <span className="text-sm leading-5 text-mocha">{sub}</span>}
      </span>
      <span aria-hidden="true" className={`flex shrink-0 w-13 h-8 p-[3px] rounded-full transition-colors ${on ? 'bg-rose' : 'bg-[#a08a80]'}`}>
        <span className={`size-[26px] rounded-full bg-white transition-transform motion-reduce:transition-none ${on ? 'translate-x-5' : ''}`} />
      </span>
    </button>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-title text-[21px] leading-7">{title}</h2>
      <div className={`${card} divide-y divide-line`}>{children}</div>
    </section>
  );
}

export function AlertsView({ push, partnerName, onConnect, onBack }: Props) {
  const { status, prefs, region } = push;
  const [message, setMessage] = useState<{ text: string; bad: boolean; why?: string } | null>(null);
  const partner = partnerName || '상대';
  const [testing, setTesting] = useState(false);

  async function change(next: Parameters<Push['change']>[0]) {
    setMessage(null);
    try {
      await push.change(next);
    } catch (error) {
      setMessage({ text: (error as Error).message, bad: true });
    }
  }

  async function test() {
    setTesting(true);
    setMessage(null);
    try {
      const timed = await push.test();
      setMessage({
        text: timed ? '보냈어요. 다만 데이트 전날, 다녀온 날, 기념일 알림은 아직 보낼 수 없어요.' : '보냈어요. 잠시 뒤 알림이 와요.',
        bad: false,
        why: timed,
      });
    } catch (error) {
      setMessage({ text: '보내지 못했어요. 알림을 껐다가 다시 켜고 눌러주세요.', bad: true, why: error instanceof PushError ? error.why : '' });
    } finally {
      setTesting(false);
    }
  }

  const pick = (key: keyof PushPrefs, label: string, sub?: string) => (
    <Switch label={label} sub={sub} on={prefs[key]} onChange={() => change({ prefs: { ...prefs, [key]: !prefs[key] } })} />
  );

  return (
    <div className="flex flex-col gap-5 max-w-[480px] mx-auto pb-6">
      <header className="flex items-center gap-1 -mt-1 -ml-2.5">
        <BackButton onClick={onBack} />
        <h1 className="text-[30px] leading-[38px]">알림</h1>
      </header>

      {CANNOT[status] ? (
        <div className="flex flex-col items-start gap-3">
          <p role="status" className="w-full px-4 py-3.5 rounded-2xl bg-blush text-base leading-6 text-rosewood">
            {CANNOT[status]}
          </p>
          {status === 'alone' && (
            <button type="button" onClick={onConnect} className={button.pill}>
              둘이 연결하기
            </button>
          )}
          {status === 'failed' && (
            <button type="button" onClick={push.retry} className={button.pill}>
              다시 연결하기
            </button>
          )}
        </div>
      ) : status === 'blocked' ? (
        <div className="flex flex-col gap-2 px-4 py-3.5 rounded-2xl bg-blush text-base leading-6">
          <p className="font-semibold text-rosewood">휴대폰에서 이 앱의 알림이 꺼져 있어요.</p>
          <p>
            {isIOS()
              ? '아이폰 설정 → 알림 → 두빈전용앱에서 알림 허용을 켜고 돌아와 주세요.'
              : '휴대폰 설정 → 애플리케이션 → 두빈전용앱 → 알림을 켜고 돌아와 주세요. 앱이 목록에 없으면 Chrome 설정의 사이트 설정 → 알림에서 켤 수 있어요.'}
          </p>
        </div>
      ) : (
        <>
          <div className="px-4 py-2 rounded-[22px] bg-blush">
            <Switch
              label="이 휴대폰에서 받기"
              sub={`${withSubject(partner)} 받을 알림은 ${partner} 휴대폰에서 켜요`}
              on={status === 'on'}
              disabled={push.busy}
              onChange={status === 'on' ? push.turnOff : push.turnOn}
            />
          </div>
          {status === 'on' && (
            <>
              <Group title="둘 사이 소식">
                {pick('comments', '댓글과 답글')}
                {prefs.comments && pick('showText', '댓글 내용까지 보기', prefs.showText ? undefined : '꺼 두면 "댓글보셈"만 떠요')}
                {pick('reactions', '좋아요와 이모지')}
                {pick('entries', '새 기록')}
                {pick('plans', '새 일정')}
              </Group>
              {prefs.comments && prefs.showText && (
                <p className="-mt-2 px-4 py-3.5 rounded-2xl bg-soft text-[15px] leading-[23px]">
                  <b className="font-semibold">잠금 화면에서는 내용을 가리려면</b>
                  <br />
                  {isIOS()
                    ? '아이폰 설정 → 알림 → 두빈전용앱 → 미리보기 표시에서 "잠겨 있지 않을 때"를 골라주세요.'
                    : '휴대폰 설정 → 알림 → "잠겨 있을 때 알림 내용 숨기기"를 켜주세요. 다른 앱의 알림에도 함께 적용돼요.'}
                </p>
              )}
              <Group title="잊지 않게">
                {pick('eve', '데이트 전날', '저녁 8시')}
                {prefs.eve && (
                  <label className="flex items-center justify-between gap-3 min-h-[54px] py-1">
                    <span className="flex flex-col">
                      <span className="text-base font-medium">날씨 지역</span>
                      <span className="text-sm leading-5 text-mocha">전날 알림에 나오는 날씨</span>
                    </span>
                    <select
                      value={region}
                      onChange={(e) => change({ region: e.target.value })}
                      className="min-h-11 px-3 rounded-xl border border-line bg-white text-base font-semibold text-rosewood"
                    >
                      {(['서울', '경기'] as const).map((group) => (
                        <optgroup key={group} label={group}>
                          {WEATHER_REGIONS.filter((r) => r.group === group).map((r) => (
                            <option key={r.key} value={r.key}>
                              {r.district}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                  </label>
                )}
                {pick('after', '다녀온 날 기록하기', '밤 11시')}
                {pick('anniversary', '기념일 당일', '밤 12시')}
              </Group>
              <button type="button" disabled={testing} onClick={test} className={button.soft}>
                {testing ? '보내는 중' : '시험 알림 보내보기'}
              </button>
            </>
          )}
          {message && (
            <p
              role={message.bad ? 'alert' : 'status'}
              className={`px-4 py-3 rounded-2xl text-[15px] leading-[22px] ${message.bad ? 'bg-blush text-rosewood' : 'bg-soft'}`}
            >
              {message.text}
              {message.why && <span className="block mt-1 text-sm leading-5 wrap-anywhere">이유: {message.why}</span>}
            </p>
          )}
        </>
      )}
    </div>
  );
}
