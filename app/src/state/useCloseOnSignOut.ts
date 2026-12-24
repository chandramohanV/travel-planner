// A modal dialog blocks the whole page, so it must close before sign-in can be used.
import { useEffect, useRef } from 'react';
import { onSignedOut } from '../api/client';

export function useCloseOnSignOut(close: () => void): void {
  const latest = useRef(close);
  useEffect(() => {
    latest.current = close;
  });
  useEffect(() => onSignedOut(() => latest.current()), []);
}
