// Where an <img> or a link finds a stored file: the address itself for the owner, a blob for a guest.
import { useEffect, useState } from 'react';
import { download } from '../api/client';
import { useTrips } from './trips';

/** `url` is null while it is on the way; `error` says why it will not come. */
export type FileSource = { url: string | null; error: string | null };

const WAITING: FileSource = { url: null, error: null };

export function useFileSource(path: string, contentType: string, isWanted = true): FileSource {
  // Only a guest's request needs a header, which an <img> or a link cannot send.
  const isFetched = useTrips().access !== 'owner';
  const [fetched, setFetched] = useState({ path: '', ...WAITING });

  useEffect(() => {
    if (!isFetched || !isWanted) return;
    let url: string | null = null;
    let isStale = false;
    void download(path).then((result) => {
      if (isStale) return;
      if (!result.ok) return setFetched({ path, url: null, error: result.error.message });
      url = URL.createObjectURL(new Blob([result.data], { type: contentType }));
      setFetched({ path, url, error: null });
    });
    return () => {
      isStale = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [path, contentType, isFetched, isWanted]);

  if (!isWanted) return WAITING;
  if (!isFetched) return { url: path, error: null };
  return fetched.path === path ? fetched : WAITING;
}
