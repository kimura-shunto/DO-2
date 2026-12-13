import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

interface ConfirmOpts {
  okLabel?: string;
  danger?: boolean;
}
interface DialogApi {
  confirm(message: string, opts?: ConfirmOpts): Promise<boolean>;
  toast(message: string, kind?: 'ok' | 'error' | 'info'): void;
}

const Ctx = createContext<DialogApi | null>(null);
export const useDialogs = () => useContext(Ctx)!;

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    ref.current?.querySelector<HTMLElement>('input,textarea,select,button')?.focus({ preventScroll: true });
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" aria-label="閉じる" onClick={onClose}>×</button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

export function DialogProvider({ children }: { children: ReactNode }) {
  const [confirmState, setConfirm] = useState<{ message: string; opts: ConfirmOpts; resolve: (v: boolean) => void } | null>(null);
  const [toasts, setToasts] = useState<{ id: number; message: string; kind: string }[]>([]);
  const confirm = useCallback(
    (message: string, opts: ConfirmOpts = {}) => new Promise<boolean>((resolve) => setConfirm({ message, opts, resolve })),
    [],
  );
  const toast = useCallback((message: string, kind: 'ok' | 'error' | 'info' = 'ok') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, message, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 6000 : 3000);
  }, []);
  const close = (v: boolean) => {
    confirmState?.resolve(v);
    setConfirm(null);
  };
  return (
    <Ctx.Provider value={{ confirm, toast }}>
      {children}
      {confirmState && (
        <div className="modal-backdrop confirm-backdrop">
          <div className="modal confirm" role="alertdialog" aria-modal="true">
            <p className="confirm-msg">{confirmState.message}</p>
            <div className="row-end">
              <button className="btn" onClick={() => close(false)} autoFocus>キャンセル</button>
              <button className={`btn ${confirmState.opts.danger === false ? 'primary' : 'danger'}`} onClick={() => close(true)}>
                {confirmState.opts.okLabel ?? '削除する'}
              </button>
            </div>
          </div>
        </div>
      )}
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`}>{t.message}</div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
