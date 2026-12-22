import React, { useRef } from 'react';
import { cx } from '../../lib/cx';

export interface TabItem<T extends string> {
  id: T;
  label: React.ReactNode;
  /** Short text shown in front of the label, e.g. a step number. */
  prefix?: React.ReactNode;
  disabled?: boolean;
}

export interface TabsProps<T extends string> {
  items: TabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  /** Accessible name for the tab list. */
  label: string;
  /** `stages` shows numbered steps with chevrons between them. */
  variant?: 'underline' | 'stages';
  /** Prefix for the panel ids: tab `x` controls `${idBase}-panel-x`. */
  idBase: string;
  className?: string;
}

/**
 * WAI-ARIA tabs with automatic activation and roving tabindex:
 * Left/Right (and Home/End) move between tabs; only the active tab is in the Tab order.
 */
export function Tabs<T extends string>({ items, value, onChange, label, variant = 'underline', idBase, className }: TabsProps<T>) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const enabled = items.filter((i) => !i.disabled);

  const move = (dir: 1 | -1 | 'first' | 'last') => {
    const idx = enabled.findIndex((i) => i.id === value);
    let next: TabItem<T> | undefined;
    if (dir === 'first') next = enabled[0];
    else if (dir === 'last') next = enabled[enabled.length - 1];
    else next = enabled[(idx + dir + enabled.length) % enabled.length];
    if (next) {
      onChange(next.id);
      refs.current[next.id]?.focus();
    }
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const map: Record<string, 1 | -1 | 'first' | 'last'> = { ArrowRight: 1, ArrowLeft: -1, Home: 'first', End: 'last' };
    const dir = map[e.key];
    if (dir !== undefined) {
      e.preventDefault();
      move(dir);
    }
  };

  return (
    <div
      role="tablist"
      aria-label={label}
      onKeyDown={onKeyDown}
      className={cx('flex items-stretch overflow-x-auto scrollbar-none', className)}
    >
      {items.map((item, i) => {
        const selected = item.id === value;
        return (
          <React.Fragment key={item.id}>
            {variant === 'stages' && i > 0 && (
              <span aria-hidden="true" className="hidden items-center px-0.5 text-line-strong select-none sm:flex">
                ›
              </span>
            )}
            <button
              ref={(el) => {
                refs.current[item.id] = el;
              }}
              role="tab"
              type="button"
              id={`${idBase}-tab-${item.id}`}
              aria-selected={selected}
              aria-controls={`${idBase}-panel-${item.id}`}
              tabIndex={selected ? 0 : -1}
              disabled={item.disabled}
              onClick={() => onChange(item.id)}
              className={cx(
                'relative flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap px-2 text-sm font-medium sm:gap-2 sm:px-3 transition-colors duration-150',
                'disabled:opacity-50 disabled:cursor-not-allowed',
                'focus-visible:outline-offset-[-2px]',
                selected ? 'text-ink' : 'text-muted hover:text-ink',
                // Current stage: pink rule under the label.
                selected &&
                  "after:absolute after:inset-x-2 after:bottom-0 after:h-[3px] after:rounded-sm after:bg-accent after:content-['']"
              )}
            >
              {item.prefix !== undefined && (
                <span
                  aria-hidden="true"
                  className={cx(
                    'reading hidden size-5 items-center justify-center rounded-sm border text-xs sm:inline-flex',
                    selected ? 'border-accent bg-accent text-on-accent' : 'border-line-strong text-muted'
                  )}
                >
                  {item.prefix}
                </span>
              )}
              {item.label}
            </button>
          </React.Fragment>
        );
      })}
    </div>
  );
}

export const TabPanel: React.FC<{ idBase: string; id: string; active: boolean; className?: string; children: React.ReactNode }> = ({
  idBase,
  id,
  active,
  className,
  children,
}) => (
  <div
    role="tabpanel"
    id={`${idBase}-panel-${id}`}
    aria-labelledby={`${idBase}-tab-${id}`}
    hidden={!active}
    tabIndex={-1}
    className={className}
  >
    {active ? children : null}
  </div>
);
