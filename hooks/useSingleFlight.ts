import { useCallback, useRef } from 'react';

/**
 * Lets one wrapped handler run at a time on a screen, decided synchronously.
 *
 * `disabled={saving}` only takes effect once React has re-rendered. When the
 * phone is busy, a second tap lands before that, runs the handler again, and
 * the record is created twice. The ref is set before the first await, so the
 * second tap sees it and does nothing. Wrap every handler that creates a
 * record with the same guard, so "Save" and "Save & mark" exclude each other.
 */
export function useSingleFlight() {
  const busy = useRef(false);
  return useCallback(
    <A extends unknown[]>(fn: (...args: A) => Promise<unknown>) =>
      async (...args: A): Promise<void> => {
        if (busy.current) return;
        busy.current = true;
        try {
          await fn(...args);
        } finally {
          busy.current = false;
        }
      },
    [],
  );
}
