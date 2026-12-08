import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface InsightDrawerProps {
  title: string;
  sub?: string;
  onClose: () => void;
  children: React.ReactNode;
}

/**
 * Side sheet used by the over summary so long detail cards don't stack the page
 * into one very tall column. Renders into <body>; Esc or the backdrop closes it.
 */
export default function InsightDrawer({ title, sub, onClose, children }: InsightDrawerProps) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const restoreRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    restoreRef.current = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
      restoreRef.current?.focus?.();
    };
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="absolute inset-y-0 right-0 flex w-full max-w-[560px] flex-col border-l border-hairline bg-ink shadow-raised"
      >
        <div className="flex items-center justify-between gap-3 border-b border-hairline px-4 py-3">
          <div className="min-w-0">
            <p className="label">Detailed insight</p>
            <h2 className="mt-0.5 truncate text-sm font-bold text-slate-100">{title}</h2>
            {sub ? <p className="mt-0.5 truncate text-[11px] text-slate-400">{sub}</p> : null}
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close insights"
            className="btn btn-ghost btn-sm shrink-0"
          >
            <X size={13} />
          </button>
        </div>
        <div className="min-w-0 flex-1 overflow-y-auto p-4">{children}</div>
      </div>
    </div>,
    document.body
  );
}
