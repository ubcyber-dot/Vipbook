import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  errorStack: string;
  confirmReset: boolean;
}

const APP_STORAGE_KEYS_TO_RESET = [
  'seat_lookup_concerts_v1',
  'seat_lookup_active_concert_v1',
  'seat_lookup_categories_v1',
  'seat_lookup_categories_v2',
  'seat_lookup_categories_v3',
  'seat_lookup_categories_v4',
  'seat_lookup_spreadsheet_id_v1',
  'seat_lookup_spreadsheet_id_v2',
  'seat_lookup_template_snapshot_v1',
  'seat_lookup_expenses_v1',
  'seat_lookup_incomes_v1',
  'seat_lookup_gdrive_session_v1',
  'seat_lookup_gdrive_files_v1',
  'seat_lookup_gdrive_image_folders_v1',
];

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      errorStack: '',
      confirmReset: false,
    };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return {
      hasError: true,
      errorMessage:
        error?.message || 'เกิดข้อผิดพลาดที่ไม่คาดคิดในการแสดงผลหน้าจอ',
      errorStack: error?.stack || '',
    };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('AppErrorBoundary caught error:', error, errorInfo);
    if (errorInfo?.componentStack) {
      this.setState((prev) => ({
        errorStack: prev.errorStack
          ? `${prev.errorStack}\n\nComponent Stack:${errorInfo.componentStack}`
          : errorInfo.componentStack || '',
      }));
    }
  }

  handleSoftReload = () => {
    this.setState({ hasError: false, errorMessage: '', errorStack: '', confirmReset: false });
    window.location.reload();
  };

  handleHardResetAndReload = () => {
    if (!this.state.confirmReset) {
      this.setState({ confirmReset: true });
      return;
    }
    try {
      for (const key of APP_STORAGE_KEYS_TO_RESET) {
        localStorage.removeItem(key);
      }
    } catch {
      // ignore storage errors
    }
    this.setState({ hasError: false, errorMessage: '', errorStack: '', confirmReset: false });
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4 sm:p-6">
          <div className="max-w-lg w-full bg-white border-2 border-red-200 rounded-2xl p-6 sm:p-8 space-y-5 shadow-lg">
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-red-100 text-red-700 flex items-center justify-center font-extrabold text-xl shrink-0">
                !
              </div>
              <div className="space-y-1 min-w-0">
                <h1 className="text-lg font-extrabold text-slate-900">
                  เกิดข้อผิดพลาดในการแสดงผลระบบ
                </h1>
                <p className="text-xs text-slate-600 leading-relaxed">
                  ระบบตรวจพบข้อผิดพลาดที่ไม่คาดคิดขณะทำงาน ข้อมูลของคุณยังคงปลอดภัยในเครื่อง คุณสามารถกดโหลดหน้าจอใหม่ หรือรีเซ็ตค่าเริ่มต้นได้ด้านล่าง
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 space-y-1.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-red-800">
                รายละเอียดข้อผิดพลาด (Error Message)
              </p>
              <p className="text-xs font-mono font-semibold text-red-900 break-words">
                {this.state.errorMessage}
              </p>
              {this.state.errorStack && (
                <details className="pt-1">
                  <summary className="text-[11px] font-semibold text-red-700 cursor-pointer hover:underline">
                    ดูข้อมูลทางเทคนิคเพิ่มเติม (Stack Trace)
                  </summary>
                  <pre className="mt-2 p-2.5 rounded-lg bg-white/80 border border-red-200 text-[10px] font-mono text-slate-700 overflow-x-auto max-h-40 whitespace-pre-wrap break-all">
                    {this.state.errorStack}
                  </pre>
                </details>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={this.handleHardResetAndReload}
                className={`px-4 py-2.5 text-xs font-bold rounded-xl border-2 transition-colors cursor-pointer ${
                  this.state.confirmReset
                    ? 'bg-red-600 hover:bg-red-700 text-white border-red-700'
                    : 'bg-white hover:bg-red-50 text-red-700 border-red-300'
                }`}
              >
                {this.state.confirmReset
                  ? 'ยืนยันรีเซ็ตข้อมูลในเครื่องแล้วเริ่มใหม่?'
                  : 'รีเซ็ตข้อมูลในเครื่อง (Reset App)'}
              </button>
              <button
                type="button"
                onClick={this.handleSoftReload}
                className="px-5 py-2.5 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-xl shadow-xs transition-colors cursor-pointer"
              >
                โหลดหน้าจอใหม่ (Reload)
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>
);
