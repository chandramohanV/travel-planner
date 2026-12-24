// The files of an instruction: opening, adding, and deleting them.
import { useEffect, useRef, useState } from 'react';
import {
  ATTACHMENT_TYPES,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS_PER_INSTRUCTION,
  type Attachment,
} from '../../../shared/attachments';
import type { Trip } from '../../../shared/trip';
import { download, type ApiError } from '../api/client';
import { api, attachmentPath } from '../api/endpoints';
import { useTrips } from '../state/trips';
import { DeleteButton } from './DeleteButton';
import { Icon } from './Icon';
import { SaveError } from './SaveError';

const NEEDS_CONNECTION = 'Files need a connection.';
const BYTES_PER_MB = 1024 * 1024;

export type Upload = { name: string; share: number };

/** Why this file cannot be added, in words for the person choosing it. */
function refusal(file: File): string | null {
  // Some browsers give a HEIC photo no type at all; the server looks at the content.
  if (file.type && !ATTACHMENT_TYPES.some((type) => type === file.type)) {
    return `${file.name} was not added. Choose a PDF or a photo (JPEG, PNG, WebP or HEIC).`;
  }
  if (file.size > MAX_ATTACHMENT_BYTES) {
    return `${file.name} was not added. Choose a file of at most ${MAX_ATTACHMENT_BYTES / BYTES_PER_MB} MB.`;
  }
  return null;
}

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

type AttachmentsProps = {
  tripId: string;
  saved: readonly Attachment[];
  /** Chosen, but not sent until the instruction is saved. */
  chosen: File[];
  onChoose: (files: File[]) => void;
  onDeleted: (trip: Trip) => void;
  sending: Upload | null;
};

export function Attachments({ tripId, saved, chosen, onChoose, onDeleted, sending }: AttachmentsProps) {
  const { access, isOffline } = useTrips();
  const input = useRef<HTMLInputElement>(null);
  const [problems, setProblems] = useState<string[]>([]);

  function choose(files: File[]) {
    const accepted = files.filter((file) => !refusal(file));
    const room = MAX_ATTACHMENTS_PER_INSTRUCTION - saved.length - chosen.length;
    const messages = files.map(refusal).filter((message) => message !== null);
    if (accepted.length > room) {
      messages.push(`An instruction can have at most ${MAX_ATTACHMENTS_PER_INSTRUCTION} files.`);
    }
    setProblems(messages);
    onChoose([...chosen, ...accepted.slice(0, Math.max(0, room))]);
  }

  return (
    <section className="group" aria-label="Photos and files">
      {(saved.length > 0 || chosen.length > 0) && (
        <ul className="list">
          {saved.map((attachment) => (
            <li key={attachment.id} className="file">
              <AttachmentLink tripId={tripId} attachment={attachment} />
              {!isOffline && (access === 'owner' || attachment.isMine) && (
                <DeleteButton
                  label="Delete file"
                  accessibleName={`Delete ${attachment.name}`}
                  title="Delete this file?"
                  message={attachment.name}
                  remove={() => api.deleteAttachment(tripId, attachment.id)}
                  onRemoved={onDeleted}
                />
              )}
            </li>
          ))}
          {chosen.map((file, index) => (
            <li key={`${file.name}-${index}`} className="file">
              <span>
                <span className="row__title">{file.name}</span>
                <span className="row__note">Added when you save</span>
              </span>
              <button
                type="button"
                className="icon-button quiet"
                aria-label={`Do not add ${file.name}`}
                onClick={() => onChoose(chosen.filter((other) => other !== file))}
              >
                <Icon name="close" size={18} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <button
        type="button"
        className="button button--secondary"
        disabled={isOffline}
        onClick={() => input.current?.click()}
      >
        <Icon name="paperclip" size={22} />
        <span>Attach a photo or file</span>
      </button>
      <input
        ref={input}
        type="file"
        hidden
        multiple
        accept={ATTACHMENT_TYPES.join(',')}
        aria-label="Choose photos or files"
        onChange={(event) => {
          choose([...(event.target.files ?? [])]);
          event.target.value = '';
        }}
      />
      {isOffline && <p className="quiet">{NEEDS_CONNECTION}</p>}
      {sending && (
        <label className="upload">
          Adding {sending.name}
          <progress value={sending.share} max={1} />
        </label>
      )}
      <div role="alert">
        {problems.map((problem) => (
          <p key={problem} className="field__error">
            {problem}
          </p>
        ))}
      </div>
    </section>
  );
}
