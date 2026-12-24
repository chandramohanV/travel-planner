// The owner's saved instruction lists, asked from the server by the screens that show them.
import { useCallback, useEffect, useState } from 'react';
import type { InstructionList } from '../../../shared/lists';
import type { ApiError } from '../api/client';
import { api } from '../api/endpoints';

export function useLists() {
  const [lists, setLists] = useState<InstructionList[] | null>(null);
  const [error, setError] = useState<ApiError | null>(null);

  const load = useCallback(
    () =>
      api.lists().then((result) => {
        if (result.ok) setLists(result.data.lists);
        setError(result.ok ? null : result.error);
      }),
    [],
  );
  useEffect(() => void load(), [load]);

  return { lists, error, load };
}
