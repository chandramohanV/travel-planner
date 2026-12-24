// Runs one save at a time and keeps its error, so a form can stay as typed when saving fails.
import { useRef, useState } from 'react';
import type { ApiError, Result } from '../api/client';

export function useSave() {
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  async function save<T>(action: () => Promise<Result<T>>, onSaved: (data: T) => void) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    const result = await action();
    inFlight.current = false;
    setBusy(false);
    if (result.ok) onSaved(result.data);
    else setError(result.error);
  }

  return { busy, error, setError, save };
}
