import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';

interface SceneErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class SceneErrorBoundary extends Component<
  { children: ReactNode },
  SceneErrorBoundaryState
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): SceneErrorBoundaryState {
    return { hasError: true, message: error.message || '3D 場景載入異常' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('3D 場景異常:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-full w-full flex-col items-center justify-center bg-[#03110c] px-6 text-center text-[#f4e4bd]">
          <div className="rounded-xl border border-[#d4af37]/40 bg-[#061e15]/80 p-6 backdrop-blur-md">
            <p className="text-base font-medium tracking-wider">3D 聖誕樹場景暫時無法顯示</p>
            <p className="mt-2 text-xs text-[#c7b999]">{this.state.message}</p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="mt-4 rounded-full border border-[#d4af37]/60 px-5 py-2 text-xs tracking-wider text-[#f4e4bd] transition hover:bg-[#d4af37]/20"
            >
              重新載入
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}