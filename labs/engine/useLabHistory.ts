import { useCallback, useRef, useState } from 'react';
import { useStoredState } from '../shared/hooks';

/**
 * Lab state saved to localStorage, with an undo history kept in memory for this visit.
 * - commit: a discrete action (a drop, a recorded reading); undoable.
 * - checkpoint + set: a continuous change (dragging a slider): call checkpoint once when it starts.
 */
export function useLabHistory<S>(key: string, initial: () => S, isValid?: (v: unknown) => v is S) {
  const [state, setState] = useStoredState<S>(key, initial, isValid);
  const current = useRef(state);
  current.current = state;
  const past = useRef<S[]>([]);
  const [depth, setDepth] = useState(0);

  const push = useCallback((s: S) => {
    past.current.push(s);
    if (past.current.length > 80) past.current.shift();
    setDepth(past.current.length);
  }, []);

  const commit = useCallback(
    (next: S | ((s: S) => S)) => {
      const prev = current.current;
      const n = typeof next === 'function' ? (next as (s: S) => S)(prev) : next;
      if (n === prev) return;
      push(prev);
      current.current = n;
      setState(n);
    },
    [push, setState]
  );

  const set = useCallback(
    (next: S | ((s: S) => S)) => {
      const prev = current.current;
      const n = typeof next === 'function' ? (next as (s: S) => S)(prev) : next;
      current.current = n;
      setState(n);
    },
    [setState]
  );

  const checkpoint = useCallback(() => push(current.current), [push]);

  const undo = useCallback(() => {
    const p = past.current.pop();
    setDepth(past.current.length);
    if (p === undefined) return;
    current.current = p;
    setState(p);
  }, [setState]);

  const reset = useCallback(() => {
    past.current = [];
    setDepth(0);
    const n = initial();
    current.current = n;
    setState(n);
  }, [initial, setState]);

  /** Start over from a given state, with no undo history (e.g. switching to exam mode). */
  const replace = useCallback(
    (n: S) => {
      past.current = [];
      setDepth(0);
      current.current = n;
      setState(n);
    },
    [setState]
  );

  return { state, commit, set, checkpoint, undo, canUndo: depth > 0, reset, replace };
}
