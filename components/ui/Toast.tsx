import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { cx } from '../../lib/cx';

type Tone = 'success' | 'error' | 'info';

interface ToastItem {
  id: number;
  tone: Tone;
  message: string;
  action?: { label: string; onClick: () => void };
}

interface ToastApi {
  show: (message: string, opts?: { tone?: Tone; action?: ToastItem['action'] }) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

export const useToast = () => {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>');
  return ctx;
};

const icons = { success: CheckCircle2, error: AlertCircle, info: Info };
const toneCls = { success: 'text-success', error: 'text-danger', info: 'text-muted' };

/** Short confirmations. Announced politely; errors assertively. Auto-dismiss after 4 s (errors stay 8 s). */
export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => setItems((xs) => xs.filter((x) => x.id !== id)), []);

  const show = useCallback<ToastApi['show']>((message, opts) => {
    const id = nextId.current++;
    setItems((xs) => [...xs.slice(-2), { id, message, tone: opts?.tone ?? 'success', action: opts?.action }]);
  }, []);

  return (
    <ToastContext.Provider value={{ show }}>
      {children}
      <div
        className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex flex-col items-center gap-2 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:items-end"
        aria-live="polite"
        role="status"
      >
        {items.map((t) => (
          <ToastView key={t.id} item={t} onDismiss={() => dismiss(t.id)} />
        ))}
      </div>
    </ToastContext.Provider>
  );
};

const ToastView: React.FC<{ item: ToastItem; onDismiss: () => void }> = ({ item, onDismiss }) => {
  const Icon = icons[item.tone];
  useEffect(() => {
    const t = setTimeout(onDismiss, item.tone === 'error' ? 8000 : 4000);
    return () => clearTimeout(t);
  }, [item.tone, onDismiss]);

  return (
    <div
      role={item.tone === 'error' ? 'alert' : undefined}
      className="pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-md border border-line-strong bg-surface p-3 text-sm text-ink shadow-[0_2px_8px_rgb(0_0_0/0.12)] motion-safe:animate-[vl-toast-in_180ms_ease-out]"
    >
      <Icon size={18} aria-hidden="true" className={cx('mt-0.5 shrink-0', toneCls[item.tone])} />
      <p className="flex-1">{item.message}</p>
      {item.action && (
        <button
          type="button"
          onClick={() => {
            item.action!.onClick();
            onDismiss();
          }}
          className="min-h-8 rounded-sm px-1 font-medium text-primary underline underline-offset-2 hover:no-underline"
        >
          {item.action.label}
        </button>
      )}
      <button type="button" onClick={onDismiss} aria-label="Dismiss" className="-m-1 rounded-sm p-1 text-muted hover:text-ink">
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
};
