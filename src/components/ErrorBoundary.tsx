import { Component, type ErrorInfo, type ReactNode } from 'react';
import { button } from './ui';

/** 화면이 멈췄을 때 보여준다. 원인은 콘솔에만 남기고 사용자에게는 쉬운 말로 알린다. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Uncaught application error:', error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="min-h-dvh grid place-items-center p-6">
        <div className="flex flex-col gap-4 max-w-sm w-full text-center">
          <h1 className="text-2xl">잠시 문제가 생겼어요</h1>
          <p className="text-base leading-6 text-mocha">저장한 기록은 그대로 있어요. 새로고침하면 다시 열려요.</p>
          <button type="button" onClick={() => window.location.reload()} className={button.primary}>
            새로고침
          </button>
        </div>
      </div>
    );
  }
}
