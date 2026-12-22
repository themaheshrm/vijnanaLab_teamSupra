import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { cx } from '../../lib/cx';

export interface Column<R> {
  key: string;
  header: React.ReactNode;
  /** Cell content. Defaults to String(row[key]). */
  render?: (row: R, index: number) => React.ReactNode;
  /** Return a sortable value to make the column sortable. */
  sortValue?: (row: R) => string | number;
  align?: 'left' | 'right' | 'center';
  /** Numbers: monospaced tabular digits, right-aligned by default. */
  numeric?: boolean;
  className?: string;
}

export interface DataTableProps<R> {
  columns: Column<R>[];
  rows: R[];
  rowKey: (row: R, index: number) => string;
  caption: string;
  hideCaption?: boolean;
  /** Shown in place of the body when there are no rows. */
  empty?: React.ReactNode;
  /** Highlight a single cell (e.g. the cell the next reading will go into). */
  activeCell?: { row: number; key: string } | null;
  dense?: boolean;
  className?: string;
}

type Sort = { key: string; dir: 'asc' | 'desc' } | null;

/** Plain HTML table: scrolls horizontally inside itself, never the page. */
export function DataTable<R>({
  columns,
  rows,
  rowKey,
  caption,
  hideCaption,
  empty,
  activeCell,
  dense,
  className,
}: DataTableProps<R>) {
  const [sort, setSort] = useState<Sort>(null);

  const sorted = useMemo(() => {
    if (!sort) return rows.map((r, i) => ({ r, i }));
    const col = columns.find((c) => c.key === sort.key);
    if (!col?.sortValue) return rows.map((r, i) => ({ r, i }));
    const out = rows.map((r, i) => ({ r, i }));
    out.sort((a, b) => {
      const x = col.sortValue!(a.r);
      const y = col.sortValue!(b.r);
      const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
      return sort.dir === 'asc' ? c : -c;
    });
    return out;
  }, [rows, sort, columns]);

  const toggleSort = (key: string) =>
    setSort((s) => (s?.key !== key ? { key, dir: 'asc' } : s.dir === 'asc' ? { key, dir: 'desc' } : null));

  const pad = dense ? 'px-2 py-1.5 sm:px-3' : 'px-3 py-2.5';
  const alignOf = (c: Column<R>) => c.align ?? (c.numeric ? 'right' : 'left');
  const alignCls = { left: 'text-left', right: 'text-right', center: 'text-center' };

  return (
    <div className={cx('relative overflow-x-auto rounded-md border border-line bg-surface', className)}>
      <table className="w-full border-collapse text-sm">
        <caption className={cx('px-3 py-2 text-left text-sm font-medium text-ink', hideCaption && 'sr-only')}>{caption}</caption>
        <thead className="bg-sunken">
          <tr>
            {columns.map((c) => {
              const active = sort?.key === c.key;
              return (
                <th
                  key={c.key}
                  scope="col"
                  aria-sort={active ? (sort!.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                  className={cx(pad, 'border-b border-line font-medium text-muted', alignCls[alignOf(c)], c.className)}
                >
                  {c.sortValue ? (
                    <button
                      type="button"
                      onClick={() => toggleSort(c.key)}
                      className="inline-flex min-h-8 items-center gap-1 rounded-sm hover:text-ink"
                    >
                      {c.header}
                      {active ? (
                        sort!.dir === 'asc' ? <ArrowUp size={14} aria-hidden="true" /> : <ArrowDown size={14} aria-hidden="true" />
                      ) : (
                        <ArrowUpDown size={14} aria-hidden="true" className="opacity-60" />
                      )}
                    </button>
                  ) : (
                    c.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.length === 0 && empty ? (
            <tr>
              <td colSpan={columns.length} className="p-0">
                {empty}
              </td>
            </tr>
          ) : (
            sorted.map(({ r, i }) => (
              <tr key={rowKey(r, i)} className="border-b border-line last:border-b-0">
                {columns.map((c) => {
                  const isActive = activeCell?.row === i && activeCell.key === c.key;
                  return (
                    <td
                      key={c.key}
                      className={cx(
                        pad,
                        alignCls[alignOf(c)],
                        c.numeric && 'reading',
                        'text-ink',
                        // Current step: the cell the next reading goes into.
                        isActive && 'bg-accent-soft shadow-[inset_0_0_0_2px_var(--accent)]',
                        c.className
                      )}
                    >
                      {c.render ? c.render(r, i) : String((r as Record<string, unknown>)[c.key] ?? '')}
                    </td>
                  );
                })}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
