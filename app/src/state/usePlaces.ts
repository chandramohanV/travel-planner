// Looks up places for a typed destination. The lookup is optional: when it fails there are no matches.
import { useEffect, useState } from 'react';
import { api, type Place } from '../api/endpoints';

const MIN_QUERY_LENGTH = 2;
/** Long enough to be kind to the free services that answer. */
const TYPING_PAUSE_MS = 500;

/** Null until a lookup for this text has finished, so that "no match" is never said too early. */
export function usePlaces(query: string): Place[] | null {
  const [found, setFound] = useState<{ query: string; places: Place[] } | null>(null);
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

  return found?.query === wanted ? found.places : null;
}
