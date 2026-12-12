/**
 * Adapter call hook with cancellation and stale-response rejection
 * (NFR-012): a response is applied only if it belongs to the latest call and
 * the demo reset generation has not changed.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ServiceError } from '@/contracts/domain';
import { toServiceError } from '@/services/errors';
import { currentResetGeneration } from '@/stores/reset';

export type AsyncState<T> =
  | { status: 'idle'; data: null; error: null }
  | { status: 'loading'; data: T | null; error: null }
  | { status: 'success'; data: T; error: null }
  | { status: 'error'; data: T | null; error: ServiceError };

export function useAsync<T>(fn: (signal: AbortSignal) => Promise<T>, deps: unknown[], enabled = true) {
  const [state, setState] = useState<AsyncState<T>>({ status: 'idle', data: null, error: null });
  const callId = useRef(0);
  const ctrl = useRef<AbortController | null>(null);

  const run = useCallback(() => {
    ctrl.current?.abort();
    const c = new AbortController();
    ctrl.current = c;
    const id = ++callId.current;
    const gen = currentResetGeneration();
    setState((s) => ({ status: 'loading', data: s.data, error: null }));
    fn(c.signal).then(
      (data) => {
        if (id === callId.current && gen === currentResetGeneration() && !c.signal.aborted) setState({ status: 'success', data, error: null });
      },
      (e) => {
        if (id !== callId.current || c.signal.aborted) return;
        setState((s) => ({ status: 'error', data: s.data, error: toServiceError(e) }));
      },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => {
    if (enabled) run();
    return () => ctrl.current?.abort();
  }, [run, enabled]);

  return { ...state, reload: run };
}
