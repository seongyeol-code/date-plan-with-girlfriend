import { useEffect, useState } from 'react';
import { Check, Copy, Lock, Share2 } from 'lucide-react';
import type { CoupleStatus } from '../hooks/useCouple';
import type { Couple, Invite } from '../services/coupleService';
import { CODE_LENGTH, cleanCode, givenName, NAME_MAX, showCode, withAnd } from '../utils/couple';
import { longDate, toIso } from '../utils/dates';
import { BackButton, button, Mascot } from './ui';

const INVITE_MS = 24 * 3_600_000;

interface Props {
  signedIn: boolean;
  accountName: string;
  status: CoupleStatus;
  couple: Couple | null;
  myName: string;
  partnerName: string;
  /** 초대 링크로 들어왔으면 주소에 있던 코드 */
  codeFromLink: string;
  onAuth: () => void;
  onInvite: (name: string) => Promise<void>;
  onFindInvite: (code: string) => Promise<Invite>;
  onAccept: (name: string, invite: Invite) => Promise<void>;
  onRename: (name: string) => Promise<void>;
  onLeave: () => Promise<void>;
  onBack: () => void;
}

const field = 'w-full h-13 px-4 rounded-2xl border border-line bg-white text-base';

/** 누르기 전에 무엇이 보이게 되는지 알려준다. 예전 기록도 함께 보인다는 점이 중요하다. */
function WhatIsShared() {
  return (
    <div className="flex flex-col gap-3 p-[18px] rounded-3xl bg-soft text-[15px] leading-[23px]">
      <p className="flex gap-2.5">
        <Check aria-hidden="true" className="size-5 mt-0.5 shrink-0 text-rose" strokeWidth={2.4} />
        <span>
          <b className="font-semibold">함께 보여요:</b> 두 사람이 쓴 다이어리와 사진(예전 것도 모두), 잡아 둔 일정, 처음 만난 날, 좋아요와 댓글
        </span>
      </p>
      <p className="flex gap-2.5">
        <Lock aria-hidden="true" className="size-5 mt-0.5 shrink-0 text-mocha" strokeWidth={2} />
        <span>
          <b className="font-semibold">나만 봐요:</b> 찜, 취향, 룰렛 후보
        </span>
      </p>
    </div>
  );
}

function ErrorText({ children }: { children: string | null }) {
  if (!children) return null;
  return (
    <p role="alert" className="px-4 py-3 rounded-2xl bg-blush text-[15px] leading-[22px] text-rosewood">
      {children}
    </p>
  );
}

function expiryLabel(createdAtMs: number): string {
  const until = new Date(createdAtMs + INVITE_MS);
  const time = until.toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' });
  return `${longDate(toIso(until))} ${time}까지 쓸 수 있어요`;
}

export function ConnectView(props: Props) {
  const { signedIn, status, couple, partnerName, onAuth, onBack } = props;
  return (
    <div className="flex flex-col gap-6 max-w-[480px] mx-auto pb-6">
      <header className="flex flex-col gap-3 -mt-1">
        <BackButton onClick={onBack} className="-ml-2.5" />
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-[30px] leading-[38px]">
            {status === 'active' ? (
              <>
                {withAnd(partnerName)}
                <br />
                연결돼 있어요
              </>
            ) : (
              <>
                둘이
                <br />
                연결하기
              </>
            )}
          </h1>
          <Mascot variant="date" className="size-28" />
        </div>
      </header>

      {!signedIn ? (
        <>
          <p className="text-base leading-6">
            {props.codeFromLink
              ? '초대가 도착했어요! 내 Google 계정으로 로그인하면 누가 보냈는지 볼 수 있어요.'
              : '두 사람이 각자 자기 Google 계정으로 로그인해야 연결할 수 있어요.'}
          </p>
          <button type="button" onClick={onAuth} className={button.primary}>
            Google 로그인
          </button>
        </>
      ) : status === 'loading' ? (
        <p role="status" className="py-10 text-center text-base text-mocha">
          연결을 확인하고 있어요
          <br />
          오래 걸리면 인터넷 연결을 확인해주세요
        </p>
      ) : status === 'denied' ? (
        <ErrorText>아직 연결 기능을 쓸 수 없어요. 앱의 보안 규칙(firestore.rules)을 배포하면 바로 쓸 수 있어요.</ErrorText>
      ) : status === 'failed' ? (
        <>
          <ErrorText>연결 상태를 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해주세요.</ErrorText>
          <button type="button" onClick={() => window.location.reload()} className={button.soft}>
            새로고침
          </button>
        </>
      ) : status === 'none' ? (
        <NotConnected {...props} />
      ) : status === 'waiting' && couple ? (
        <Waiting couple={couple} onLeave={props.onLeave} />
      ) : (
        <>
          <MyName name={props.myName} partnerName={partnerName} onRename={props.onRename} />
          <WhatIsShared />
          <Disconnect partnerName={partnerName} onLeave={props.onLeave} />
        </>
      )}

      {signedIn && (
        <button type="button" onClick={onAuth} className={`${button.text} self-center`}>
          로그아웃
        </button>
      )}
    </div>
  );
}

function NotConnected({ accountName, codeFromLink, onInvite, onFindInvite, onAccept }: Props) {
  const [name, setName] = useState(() => givenName(accountName));
  const [code, setCode] = useState(() => cleanCode(codeFromLink));
  const [found, setFound] = useState<Invite | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (err) {
      setError(err instanceof Error ? err.message : '다시 눌러주세요.');
    } finally {
      setBusy(false);
    }
  }

  const find = () => run(async () => setFound(await onFindInvite(cleanCode(code))));

  // 초대 링크로 들어왔으면 코드를 바로 확인한다.
  useEffect(() => {
    if (codeFromLink) void find();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const shown = name.trim();
  const nameField = (
    <label className="flex flex-col gap-2">
      <span className="text-[17px] font-semibold">상대에게 보일 내 이름</span>
      <input value={name} maxLength={NAME_MAX} onChange={(e) => setName(e.target.value)} placeholder="예: 성열" className={field} />
    </label>
  );

  if (found) {
    return (
      <>
        <p className="font-title text-[23px] leading-[30px]">{found.ownerName}님이 보낸 초대예요</p>
        <WhatIsShared />
        {nameField}
        <ErrorText>{error}</ErrorText>
        <div className="flex flex-col gap-2.5">
          <button type="button" disabled={busy || !shown} onClick={() => run(() => onAccept(shown, found))} className={button.primary}>
            {busy ? '연결하는 중' : `${withAnd(found.ownerName)} 연결하기`}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setFound(null);
              setCode('');
              setError(null);
            }}
            className={`${button.text} self-center`}
          >
            다른 코드 넣기
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <WhatIsShared />
      <ErrorText>{error}</ErrorText>
      <section aria-labelledby="invite-title" className="flex flex-col gap-4 p-[18px] rounded-3xl border border-line bg-white">
        <h2 id="invite-title" className="font-title text-[23px] leading-[30px]">
          내가 초대하기
        </h2>
        {nameField}
        <button type="button" disabled={busy || !shown} onClick={() => run(() => onInvite(shown))} className={button.primary}>
          {busy ? '잠깐만요' : '초대 코드 만들기'}
        </button>
      </section>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void find();
        }}
        className="flex flex-col gap-4 p-[18px] rounded-3xl border border-line bg-white"
      >
        <h2 className="font-title text-[23px] leading-[30px]">초대받았어요</h2>
        <label>
          <span className="sr-only">받은 초대 코드</span>
          <input
            value={code}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => setCode(e.target.value.toUpperCase().slice(0, 12))}
            placeholder="받은 코드 여덟 글자"
            className={`${field} tracking-wide`}
          />
        </label>
        <button type="submit" disabled={busy || cleanCode(code).length < CODE_LENGTH} className={button.soft}>
          코드 확인하기
        </button>
      </form>
    </>
  );
}

function Waiting({ couple, onLeave }: { couple: Couple; onLeave: () => Promise<void> }) {
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const expired = couple.createdAtMs > 0 && Date.now() > couple.createdAtMs + INVITE_MS;
  const code = showCode(couple.inviteCode);
  const link = `${window.location.href.split('#')[0]}#/connect/${couple.inviteCode}`;
  const message = `두빈전용앱에서 연결하자!\n초대 코드: ${code}\n${link}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setError('복사하지 못했어요. 코드를 직접 알려주세요.');
    }
  }

  async function share() {
    try {
      await navigator.share({ text: message });
    } catch (err) {
      if ((err as DOMException).name !== 'AbortError') await copy();
    }
  }

  async function cancel() {
    setBusy(true);
    setError(null);
    try {
      await onLeave();
    } catch (err) {
      setError(err instanceof Error ? err.message : '다시 눌러주세요.');
      setBusy(false);
    }
  }

  return (
    <>
      <section aria-label="초대 코드" className="flex flex-col items-center gap-2 px-4 py-7 rounded-3xl bg-blush text-center">
        <p className="text-[15px] text-rosewood font-semibold">{expired ? '하루가 지나 쓸 수 없는 코드예요' : '상대에게 이 코드를 알려주세요'}</p>
        <p className={`text-[34px] leading-[44px] font-semibold tracking-wider tabular-nums ${expired ? 'line-through text-mocha' : ''}`}>{code}</p>
        {!expired && couple.createdAtMs > 0 && <p className="text-[15px] text-mocha">{expiryLabel(couple.createdAtMs)}</p>}
      </section>
      <ErrorText>{error}</ErrorText>
      {!expired && (
        <div className="flex flex-col gap-2.5">
          {'share' in navigator && (
            <button type="button" onClick={share} className={`${button.primary} gap-2`}>
              <Share2 aria-hidden="true" className="size-5" />
              초대 보내기
            </button>
          )}
          <button type="button" onClick={copy} className={`${button.soft} gap-2`}>
            <Copy aria-hidden="true" className="size-[18px]" />
            <span aria-live="polite">{copied ? '복사했어요' : '초대 문구 복사하기'}</span>
          </button>
          <p className="text-center text-[15px] leading-[23px] text-mocha">
            상대가 코드를 넣으면 이 화면이 저절로 바뀌어요.
            <br />
            받은 코드를 넣으려면 이 초대를 취소해주세요.
          </p>
        </div>
      )}
      <button type="button" disabled={busy} onClick={cancel} className={expired ? button.primary : `${button.text} self-center`}>
        {expired ? '새 코드 만들러 가기' : '초대 취소하기'}
      </button>
    </>
  );
}

function MyName({ name, partnerName, onRename }: { name: string; partnerName: string; onRename: (name: string) => Promise<void> }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const next = draft?.trim() ?? '';

  async function save() {
    if (busy || !next) return;
    setBusy(true);
    setError(null);
    try {
      if (next !== name) await onRename(next);
      setDraft(null);
      setDone(next !== name);
    } catch (err) {
      setError(err instanceof Error ? err.message : '다시 눌러주세요.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="my-name" className="flex flex-col gap-3 p-[18px] rounded-3xl border border-line bg-white">
      {draft === null ? (
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-col gap-0.5 min-w-0">
            <h2 id="my-name" className="text-[15px] text-mocha">
              {partnerName}에게 보이는 내 이름
            </h2>
            <p className="font-title text-[23px] leading-[30px] break-words">{name}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setDraft(name);
              setDone(false);
            }}
            className={`${button.pill} shrink-0`}
          >
            바꾸기
          </button>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
          className="flex flex-col gap-3"
        >
          <label className="flex flex-col gap-2">
            <span id="my-name" className="text-[17px] font-semibold">
              새 이름
            </span>
            {/* 바꾸기를 누른 사람은 바로 쓰려는 것이라 초점을 옮긴다. */}
            <input value={draft} maxLength={NAME_MAX} autoFocus onChange={(e) => setDraft(e.target.value)} className={field} />
          </label>
          <ErrorText>{error}</ErrorText>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setDraft(null);
                setError(null);
              }}
              className={button.soft}
            >
              그대로 두기
            </button>
            <button type="submit" disabled={busy || !next} className={`${button.primary} min-h-12! rounded-2xl! text-base!`}>
              {busy ? '바꾸는 중' : '저장하기'}
            </button>
          </div>
        </form>
      )}
      <p role="status" className={done ? 'text-[15px] leading-[22px] text-mocha' : 'sr-only'}>
        {done ? '바꿨어요. 예전에 쓴 댓글에도 새 이름이 나와요.' : ''}
      </p>
    </section>
  );
}

function Disconnect({ partnerName, onLeave }: { partnerName: string; onLeave: () => Promise<void> }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function leave() {
    setBusy(true);
    setError(null);
    try {
      await onLeave();
    } catch (err) {
      setError(err instanceof Error ? err.message : '다시 눌러주세요.');
      setBusy(false);
    }
  }

  if (!asking) {
    return (
      <button type="button" onClick={() => setAsking(true)} className={`${button.text} self-center`}>
        연결 끊기
      </button>
    );
  }
  return (
    <div className="flex flex-col gap-3 p-[18px] rounded-3xl bg-blush">
      <p className="text-base leading-6">
        {withAnd(partnerName)} 연결을 끊을까요? 서로의 다이어리와 주고받은 좋아요, 댓글이 바로 안 보이게 돼요. 내가 쓴 기록은 그대로
        남고, 잡아 둔 일정은 각자 가져가요. 다시 연결해도 지난 좋아요와 댓글은 돌아오지 않아요.
      </p>
      <ErrorText>{error}</ErrorText>
      <div className="grid grid-cols-2 gap-2.5">
        <button type="button" disabled={busy} onClick={() => setAsking(false)} className={`${button.soft} bg-white!`}>
          그대로 두기
        </button>
        <button type="button" disabled={busy} onClick={leave} className={`${button.primary} min-h-12! rounded-2xl! text-base!`}>
          끊기
        </button>
      </div>
    </div>
  );
}
