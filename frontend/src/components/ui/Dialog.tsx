import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { X } from 'lucide-react';

interface DialogProps {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}

/** A modal on the browser's own <dialog>, which keeps focus inside, closes on Escape and returns focus afterwards. */
export const Dialog: React.FC<DialogProps> = ({ title, onClose, children }) => {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const el = ref.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className="anim-rise m-auto w-[min(26rem,calc(100vw-2rem))] rounded-lg border border-ink-200 bg-surface p-0 text-ink-900 shadow-xl backdrop:bg-ink-900/50"
    >
      <div className="p-6">
        <div className="mb-2 flex items-start justify-between gap-4">
          <h2 id={titleId} className="text-xl">{title}</h2>
          <button type="button" onClick={onClose} className="-mr-2 -mt-1 rounded-md p-1.5 text-ink-500 hover:bg-ink-100" aria-label="Close"><X className="h-4 w-4" /></button>
        </div>
        {children}
      </div>
    </dialog>
  );
};

export interface ConfirmOptions {
  title: string;
  body: string;
  action: string;
  danger?: boolean;
}

/** `const [ask, dialog] = useConfirm()`: `await ask({...})` resolves to true or false. Render `dialog` once in the component. */
// eslint-disable-next-line react-refresh/only-export-components
export function useConfirm(): [(options: ConfirmOptions) => Promise<boolean>, React.ReactNode] {
  const [pending, setPending] = useState<(ConfirmOptions & { resolve: (ok: boolean) => void }) | null>(null);
  const ask = useCallback((options: ConfirmOptions) => new Promise<boolean>((resolve) => setPending({ ...options, resolve })), []);
  const answer = (ok: boolean) => { pending?.resolve(ok); setPending(null); };
  const dialog = pending && (
    <Dialog title={pending.title} onClose={() => answer(false)}>
      <p className="text-sm leading-relaxed text-ink-600">{pending.body}</p>
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <button type="button" onClick={() => answer(false)} className="btn btn-ghost">Cancel</button>
        <button type="button" onClick={() => answer(true)} className={`btn ${pending.danger ? 'btn-danger' : 'btn-primary'}`}>{pending.action}</button>
      </div>
    </Dialog>
  );
  return [ask, dialog];
}
