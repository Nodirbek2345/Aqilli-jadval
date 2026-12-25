import React from 'react';
import { AlertTriangle, RotateCcw, Home } from 'lucide-react';
import { flushStateNow, reportClientError } from '../lib/persistenceBridge';

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, errorMessage: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error?.message || "Kutilmagan interfeys xatoligi yuz berdi.",
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    void reportClientError('ReactErrorBoundary', `${error.message}\n${info.componentStack || ''}`);
    void flushStateNow(false);
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleGoHome = () => {
    this.setState({ hasError: false, errorMessage: '' });
    window.history.pushState({}, '', '/');
    window.dispatchEvent(new PopStateEvent('popstate'));
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen w-full app-glass-canvas flex items-center justify-center p-6">
        <div className="glass-modal max-w-md w-full rounded-2xl p-6 text-center space-y-4">
          <div className="w-12 h-12 mx-auto rounded-xl bg-amber-500/20 text-amber-500 flex items-center justify-center border border-amber-400/40">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900 dark:text-white">
              Sahifada xatolik yuz berdi
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5">
              Ma&apos;lumotlaringiz avtomatik saqlangan. Dasturni qayta yuklash yoki bosh sahifaga qaytish orqali davom etishingiz mumkin.
            </p>
            {this.state.errorMessage && (
              <p className="mt-3 text-[11px] font-mono bg-black/5 dark:bg-white/10 rounded-lg p-2.5 text-left break-words text-slate-700 dark:text-slate-200">
                {this.state.errorMessage}
              </p>
            )}
          </div>
          <div className="flex items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={this.handleGoHome}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-border/70 bg-white/60 dark:bg-white/10 text-xs font-semibold text-slate-800 dark:text-white hover:bg-white/80 dark:hover:bg-white/20"
            >
              <Home className="w-3.5 h-3.5" /> Bosh sahifa
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-xs font-bold text-white"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Qayta yuklash
            </button>
          </div>
        </div>
      </div>
    );
  }
}
