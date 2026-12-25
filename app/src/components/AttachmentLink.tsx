// The name of a stored file, which opens it.
import { useEffect, useState } from 'react';
import type { Attachment } from '../../../shared/attachments';
import { download, type ApiError } from '../api/client';
import { attachmentPath } from '../api/endpoints';
import { useTrips } from '../state/trips';
import { Icon } from './Icon';
import { NEEDS_CONNECTION } from './fileWords';
import { SaveError } from './SaveError';

/** A guest's file is fetched on the first tap and opened with the second, which no popup blocker stops. */
function GuestFile({ tripId, attachment }: { tripId: string; attachment: Attachment }) {
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);

  async function fetchFile() {
    setBusy(true);
    setError(null);
    const result = await download(attachmentPath(tripId, attachment.id));
    setBusy(false);
    if (!result.ok) return setError(result.error);
    setUrl(URL.createObjectURL(new Blob([result.data], { type: attachment.contentType })));
  }

  if (url) {
    return (
      <span className="file__ready">
        <a className="file__open" href={url} target="_blank" rel="noopener">
          <Icon name="paperclip" size={16} />
          <span>Open {attachment.name}</span>
        </a>
        <a className="file__open" href={url} download={attachment.name}>
          Save<span className="visually-hidden"> {attachment.name}</span>
        </a>
      </span>
    );
  }
  return (
    <>
      <button type="button" className="file__open" disabled={busy} onClick={() => void fetchFile()}>
        <Icon name="paperclip" size={16} />
        <span>{busy ? `Getting ${attachment.name}` : attachment.name}</span>
      </button>
      <SaveError error={error} />
    </>
  );
}

export function AttachmentLink({ tripId, attachment }: { tripId: string; attachment: Attachment }) {
  const { access, isOffline } = useTrips();
  if (isOffline) {
    return (
      <span className="file__open file__open--offline">
        <Icon name="paperclip" size={16} />
        <span>
          {attachment.name}. {NEEDS_CONNECTION}
        </span>
      </span>
    );
  }
  if (access !== 'owner') return <GuestFile tripId={tripId} attachment={attachment} />;
  return (
    <a className="file__open" href={attachmentPath(tripId, attachment.id)} target="_blank" rel="noopener">
      <Icon name="paperclip" size={16} />
      <span>{attachment.name}</span>
    </a>
  );
}
