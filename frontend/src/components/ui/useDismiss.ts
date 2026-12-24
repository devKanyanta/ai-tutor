import { useEffect, type RefObject } from 'react';

/** Close a popover on Escape or a press anywhere outside `ref`. */
export function useDismiss(open: boolean, close: () => void, ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    const onPress = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) close(); };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onPress);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('mousedown', onPress); };
  }, [open, close, ref]);
}
