import React, { useEffect, useState } from 'react';
import { Download, Trash2 } from 'lucide-react';
import { Button, DataTable, IconButton } from '../../components/ui';
import type { Column } from '../../components/ui';
import { cx } from '../../lib/cx';
import { downloadCsv } from './hooks';

export type CellValue = number | string | null;

export interface ObsRow {
  id: string;
  values: Record<string, CellValue>;
}

export interface ObsColumn {
  key: string;
  header: string;
  /** Shown in the CSV header and the caption, e.g. "cm". */
  unit?: string;
  decimals?: number;
  /** Students can correct this value in place. */
  editable?: boolean;
  /** Derived from the other cells; never stored. */
  compute?: (row: ObsRow, index: number, all: ObsRow[]) => CellValue | undefined;
  /** Text columns are not monospaced. */
  text?: boolean;
  align?: 'left' | 'right' | 'center';
}

interface Props {
  title?: string;
  caption: string;
  columns: ObsColumn[];
  rows: ObsRow[];
  onChange: (rows: ObsRow[]) => void;
  filename: string;
  /** Extra lines appended to the CSV (results). */
  csvFooter?: string[][];
  note?: React.ReactNode;
  emptyText?: string;
  /** Row id that just received a reading: briefly outlined. */
  highlightId?: string | null;
}

const fmt = (v: CellValue | undefined, d?: number) =>
  v === null || v === undefined || v === '' ? '' : typeof v === 'number' ? (d !== undefined ? v.toFixed(d) : String(v)) : v;

const NumberCell: React.FC<{ value: CellValue; decimals?: number; label: string; onCommit: (v: number | null) => void }> = ({
  value,
  decimals,
  label,
  onCommit,
}) => {
  const [text, setText] = useState(fmt(value, decimals));
  const [invalid, setInvalid] = useState(false);
  useEffect(() => {
    setText(fmt(value, decimals));
    setInvalid(false);
  }, [value, decimals]);
  const commit = () => {
    const t = text.trim();
    if (t === '') return onCommit(null);
    const n = Number(t.replace(',', '.'));
    if (!Number.isFinite(n)) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    onCommit(n);
  };
  return (
    <input
      inputMode="decimal"
      aria-label={label}
      aria-invalid={invalid || undefined}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()}
      className={cx(
        'reading min-h-9 w-[7ch] min-w-16 rounded-sm border bg-transparent px-1.5 text-right text-sm text-ink',
        'hover:border-line-strong focus:border-line-strong',
        invalid ? 'border-danger' : 'border-transparent'
      )}
    />
  );
};

/** Observation table: recorded values are editable in place, rows can be removed, and it downloads as CSV. */
export const ObservationTable: React.FC<Props> = ({
  title = 'Observations',
  caption,
  columns,
  rows,
  onChange,
  filename,
  csvFooter,
  note,
  emptyText = 'Readings you record appear here.',
  highlightId,
}) => {
  const valueOf = (c: ObsColumn, r: ObsRow, i: number) => (c.compute ? c.compute(r, i, rows) : r.values[c.key]);

  const setCell = (id: string, key: string, v: CellValue) =>
    onChange(rows.map((r) => (r.id === id ? { ...r, values: { ...r.values, [key]: v } } : r)));

  type R = ObsRow & { n: number };
  const cols: Column<R>[] = [
    { key: '#', header: <abbr title="Reading number" className="no-underline">#</abbr>, numeric: true, align: 'left', render: (r) => r.n },
    ...columns.map((c): Column<R> => ({
      key: c.key,
      header: c.header,
      numeric: !c.text,
      align: c.align,
      render: (r) => {
        const v = valueOf(c, r, r.n - 1);
        if (c.editable && !c.compute && !c.text) {
          return <NumberCell value={r.values[c.key] ?? null} decimals={c.decimals} label={`${c.header}, reading ${r.n}`} onCommit={(nv) => setCell(r.id, c.key, nv)} />;
        }
        return fmt(v, c.decimals);
      },
    })),
    {
      key: 'del',
      header: <span className="sr-only">Remove</span>,
      align: 'right',
      render: (r) => (
        <IconButton label={`Remove reading ${r.n}`} className="size-9" onClick={() => onChange(rows.filter((x) => x.id !== r.id))}>
          <Trash2 size={16} aria-hidden="true" />
        </IconButton>
      ),
    },
  ];

  const download = () =>
    downloadCsv(
      filename,
      columns.map((c) => (c.unit ? `${c.header} (${c.unit})` : c.header)),
      rows.map((r, i) => columns.map((c) => fmt(valueOf(c, r, i), c.decimals))),
      csvFooter
    );

  return (
    <section aria-labelledby={`${filename}-h`} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={`${filename}-h`} className="text-base font-semibold text-ink">
          {title}
        </h2>
        <Button size="sm" variant="ghost" icon={<Download size={16} aria-hidden="true" />} onClick={download} disabled={!rows.length}>
          CSV
        </Button>
      </div>
      <DataTable
        caption={caption}
        hideCaption
        dense
        columns={cols}
        rows={rows.map((r, i) => ({ ...r, n: i + 1 }))}
        rowKey={(r) => r.id}
        activeCell={highlightId ? { row: rows.findIndex((r) => r.id === highlightId), key: '#' } : null}
        empty={<p className="px-3 py-4 text-sm text-muted">{emptyText}</p>}
      />
      {note && <div className="text-xs text-muted">{note}</div>}
    </section>
  );
};

export const newRowId = () => Math.random().toString(36).slice(2, 9);

export const isRowList = (v: unknown): v is ObsRow[] => Array.isArray(v) && v.every((r) => r && typeof r.id === 'string' && typeof r.values === 'object');
