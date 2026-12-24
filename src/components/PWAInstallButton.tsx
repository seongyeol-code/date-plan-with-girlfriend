import { useState } from 'react';
import { Download, Smartphone } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { button, Sheet } from './ui';

interface Props {
  /** header: 데스크톱 상단바용 작은 버튼, card: 우리 탭 하단 설치 안내 카드 */
  variant?: 'header' | 'card';
}

export function PWAInstallButton({ variant = 'card' }: Props) {
  const { isInstallable, isInstalled, isIOS, isAndroid, inApp, install } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);

  if (isInstalled) return null;

  async function handleAction() {
    if (isInstallable) {
      await install();
      return;
    }
    setGuideOpen(true);
  }

  if (variant === 'header') {
    if (!isInstallable && !isIOS) return null;
    return (
      <>
        <button type="button" onClick={handleAction} className={`${button.pill} shrink-0`}>
          <Download aria-hidden="true" className="size-4 text-rose" strokeWidth={2.2} />
          앱 설치
        </button>
        <InstallGuideSheet open={guideOpen} isIOS={isIOS} isAndroid={isAndroid} inApp={inApp} onClose={() => setGuideOpen(false)} />
      </>
    );
  }

  return (
    <>
      <section
        aria-label="홈 화면에 앱 설치"
        className="flex items-center justify-between gap-3.5 p-[18px] rounded-3xl border border-line bg-white"
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <img
            src="/pwa-192x192.png"
            alt=""
            className="size-12 rounded-[14px] border border-line shrink-0 object-cover"
          />
          <div className="flex flex-col gap-0.5 min-w-0">
            <h2 className="text-base leading-[22px] font-semibold">앱으로 설치하기</h2>
            <p className="text-sm leading-5 text-mocha">
              {isInstallable ? '주소창 없이 바로 열어요' : '홈 화면에서 바로 열어요'}
            </p>
          </div>
        </div>
        <button type="button" onClick={handleAction} className={`${button.pill} shrink-0`}>
          {isInstallable ? (
            <>
              <Download aria-hidden="true" className="size-4 text-rose" strokeWidth={2.2} />
              설치
            </>
          ) : (
            <>
              <Smartphone aria-hidden="true" className="size-4 text-rose" strokeWidth={2.2} />
              설치 방법
            </>
          )}
        </button>
      </section>

      <InstallGuideSheet open={guideOpen} isIOS={isIOS} isAndroid={isAndroid} inApp={inApp} onClose={() => setGuideOpen(false)} />
    </>
  );
}

function InstallGuideSheet({
  open,
  isIOS,
  isAndroid,
  inApp,
  onClose,
}: {
  open: boolean;
  isIOS: boolean;
  isAndroid: boolean;
  inApp: boolean;
  onClose: () => void;
}) {
  const iosSteps = (
    <div className="flex flex-col gap-2 p-4 rounded-2xl bg-soft text-[15px] leading-[23px]">
      <p className="font-semibold text-ink">아이폰 (Safari)</p>
      <ol className="flex flex-col gap-1 list-decimal pl-5 text-ink">
        <li>
          Safari 아래쪽 <b className="font-semibold">공유 버튼(□↑)</b>을 눌러요.
        </li>
        <li>
          아래로 내려 <b className="font-semibold">홈 화면에 추가</b>를 눌러요.
        </li>
        <li>
          오른쪽 위 <b className="font-semibold">추가</b>를 누르면 끝!
        </li>
      </ol>
    </div>
  );

  const androidSteps = (
    <div className="flex flex-col gap-2 p-4 rounded-2xl bg-soft text-[15px] leading-[23px]">
      <p className="font-semibold text-ink">안드로이드 (Chrome)</p>
      <ol className="flex flex-col gap-1 list-decimal pl-5 text-ink">
        <li>
          Chrome 오른쪽 위 <b className="font-semibold">점 세 개(⋮)</b>를 눌러요.
        </li>
        <li>
          <b className="font-semibold">앱 설치</b> 또는 <b className="font-semibold">홈 화면에 추가</b>를 눌러요.
        </li>
        <li>
          <b className="font-semibold">설치</b>를 누르면 홈 화면에 아이콘이 생겨요.
        </li>
      </ol>
    </div>
  );

  return (
    <Sheet open={open} title="홈 화면에 앱 설치" onClose={onClose}>
      <div className="flex items-center gap-3">
        <img src="/pwa-192x192.png" alt="두빈전용앱 아이콘" className="size-14 rounded-2xl border border-line shrink-0" />
        <p className="text-[15px] leading-[22px] text-mocha">
          스토어 없이 홈 화면에 아이콘을 두고, 주소창 없는 전체 화면으로 바로 열 수 있어요.
        </p>
      </div>

      {inApp && (
        <p role="note" className="px-4 py-3 rounded-2xl bg-blush text-[15px] leading-[22px] text-rosewood">
          카카오톡 등 앱 안에서 열었다면 먼저 오른쪽 아래 메뉴에서 <b className="font-semibold">Safari</b> 또는{' '}
          <b className="font-semibold">Chrome으로 열기</b>를 눌러주세요.
        </p>
      )}

      {isIOS ? (
        <>
          {iosSteps}
          {androidSteps}
        </>
      ) : isAndroid ? (
        <>
          {androidSteps}
          {iosSteps}
        </>
      ) : (
        <>
          {iosSteps}
          {androidSteps}
        </>
      )}

      <button type="button" onClick={onClose} className={button.primary}>
        알겠어요
      </button>
    </Sheet>
  );
}
