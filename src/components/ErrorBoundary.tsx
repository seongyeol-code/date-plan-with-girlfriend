import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): State {
    let readable = '화면을 표시하는 중 일시적인 문제가 발생했습니다.';
    try {
      const parsed = JSON.parse(error.message);
      if (parsed?.error) {
        if (String(parsed.error).includes('Quota exceeded')) {
          readable = '일일 데이터베이스 무료 사용량에 도달했습니다. 내일 다시 이용하거나 업그레이드 후 이용해주세요.';
        } else if (String(parsed.error).includes('Missing or insufficient permissions')) {
          readable = '데이터 접근 권한을 확인하는 중 문제가 발생했습니다. 다시 로그인 후 시도해주세요.';
        } else {
          readable = String(parsed.error);
        }
      }
    } catch {
      if (error.message) {
        readable = error.message;
      }
    }
    return { hasError: true, message: readable };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Uncaught application error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FFFBF6] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#FFFDF9] border border-[#EFE1D4] rounded-3xl p-8 text-center">
            <h2 className="text-xl text-[#3A2823] mb-2">잠시 문제가 생겼어요</h2>
            <p className="text-sm text-[#755E57] leading-relaxed mb-6">{this.state.message}</p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.reload();
              }}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-[#E55B73] rounded-2xl hover:bg-[#D14760] transition-colors"
            >
              새로고침하기
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
