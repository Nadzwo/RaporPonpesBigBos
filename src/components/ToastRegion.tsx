'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export interface ToastPayload {
  text: string;
  tone: 'ok' | 'error';
  actionLabel?: string;
  onAction?: () => void;
}

export function useToast(defaultDurationMs = 4500) {
  const [toast, setToast] = useState<ToastPayload | null>(null);
  const timerRef = useRef<number | null>(null);

  const dismiss = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setToast(null);
  }, []);

  const notify = useCallback(
    (
      text: string,
      tone: 'ok' | 'error' = 'ok',
      opts?: { actionLabel?: string; onAction?: () => void; durationMs?: number }
    ) => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      setToast({
        text,
        tone,
        actionLabel: opts?.actionLabel,
        onAction: opts?.onAction
      });
      const duration = opts?.durationMs ?? (opts?.actionLabel ? 6000 : defaultDurationMs);
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        setToast(null);
      }, duration);
    },
    [defaultDurationMs]
  );

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  return { toast, notify, dismiss };
}

export function ToastRegion({
  toast,
  onDismiss
}: {
  toast: ToastPayload | null;
  onDismiss: () => void;
}) {
  return (
    <div aria-live="polite" aria-atomic="true">
      {toast ? (
        <div
          role={toast.tone === 'error' ? 'alert' : 'status'}
          className="toast-banner"
          data-tone={toast.tone}
        >
          <span className="min-w-0 flex-1">{toast.text}</span>
          <div className="flex items-center gap-1.5 shrink-0">
            {toast.actionLabel && toast.onAction ? (
              <button
                type="button"
                onClick={() => {
                  const fn = toast.onAction;
                  onDismiss();
                  fn?.();
                }}
                className="min-h-[44px] px-3 rounded-[6px] bg-white/15 hover:bg-white/25 text-white text-xs font-bold shrink-0"
              >
                {toast.actionLabel}
              </button>
            ) : null}
            <button
              type="button"
              onClick={onDismiss}
              className="min-h-[44px] px-2 text-white underline text-xs font-semibold shrink-0"
            >
              Tutup
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
