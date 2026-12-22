import React, { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
import { IconButton } from './Button';

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children?: React.ReactNode;
  /** Buttons, right-aligned at the bottom. */
  actions?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg';
}

/**
 * Modal built on the native <dialog>: focus is trapped and restored by the browser,
 * Escape closes it, and the page behind is inert.
 */
export const Dialog: React.FC<DialogProps> = ({ open, onClose, title, description, children, actions, size = 'md' }) => {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const width = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-2xl' }[size];

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        // Click on the backdrop (the dialog element itself, outside the content) closes.
        if (e.target === ref.current) onClose();
      }}
      className={`vl-dialog m-auto w-[calc(100%-2rem)] ${width} rounded-lg border border-line bg-surface p-0 text-ink`}
    >
      <div className="flex flex-col gap-4 p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h2 id={titleId} className="text-xl font-semibold">
              {title}
            </h2>
            {description && (
              <p id={descId} className="text-sm text-muted">
                {description}
              </p>
            )}
          </div>
          <IconButton label="Close" onClick={onClose} className="-mr-2 -mt-2">
            <X size={20} aria-hidden="true" />
          </IconButton>
        </div>
        {children}
        {actions && <div className="flex flex-wrap justify-end gap-2 pt-1">{actions}</div>}
      </div>
    </dialog>
  );
};
