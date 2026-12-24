// Looks up places for a typed destination. The lookup is optional: when it fails there are no matches.
import { useEffect, useState } from 'react';
import { api, type Place } from '../api/endpoints';

const MIN_QUERY_LENGTH = 2;
const TYPING_PAUSE_MS = 300;

export function usePlaces(query: string): Place[] {
  const [found, setFound] = useState<{ query: string; places: Place[] }>({ query: '', places: [] });
  const wanted = query.trim();

  useEffect(() => {
    if (wanted.length < MIN_QUERY_LENGTH) return;
    let isStale = false;
    const timer = setTimeout(async () => {
      const result = await api.places(wanted);
      if (!isStale && result.ok) setFound({ query: wanted, places: result.data.places });
    }, TYPING_PAUSE_MS);
    return () => {
      isStale = true;
      clearTimeout(timer);
    };
  }, [wanted]);

  return found.query === wanted ? found.places : [];
}
