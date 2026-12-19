import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorOverlayProps {
  message: string;
  onRetry: () => void;
}

export function ErrorOverlay({ message, onRetry }: ErrorOverlayProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D1520]/90 p-4"
      role="alert"
    >
      <div className="glass-panel max-w-md rounded-2xl p-6 text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-red-500/15 text-red-400">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <h2 className="text-lg font-semibold text-slate-100">
          Unable to Initialize Globe
        </h2>
        <p className="mt-2 text-sm text-slate-300">{message}</p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-5 inline-flex items-center gap-2 rounded-lg bg-geoxis-cyan px-4 py-2 text-sm font-semibold text-[#0D1520] transition hover:bg-sky-300"
        >
          <RotateCcw className="h-4 w-4" />
          Retry
        </button>
      </div>
    </div>
  );
}
