// The guest links of one trip, asked from the server. They are never stored on the device.
import { useCallback, useEffect, useState } from 'react';
import type { ShareLink } from '../../../shared/share';
import type { ApiError } from '../api/client';
import { api } from '../api/endpoints';

export function useShareLinks(tripId: string) {
  const [links, setLinks] = useState<ShareLink[] | null>(null);
  const [error, setError] = useState<ApiError | null>(null);

  const load = useCallback(
    () =>
      api.shareLinks(tripId).then((result) => {
        if (result.ok) setLinks(result.data.links);
        setError(result.ok ? null : result.error);
      }),
    [tripId],
  );
  useEffect(() => void load(), [load]);

  return { links, error, load };
}
