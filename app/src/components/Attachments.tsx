// The photos and files of an instruction while it is edited: choosing, opening and deleting them.
import { useRef, useState } from 'react';
import {
  ATTACHMENT_TYPES,
  isPicture,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS_PER_INSTRUCTION,
  type Attachment,
} from '../../../shared/attachments';
import type { Trip } from '../../../shared/trip';
import { api } from '../api/endpoints';
import { useTrips } from '../state/trips';
import { ChosenRow, isChosenPicture, SavedRow } from './AttachmentRows';
import { DeleteButton } from './DeleteButton';
import { NEEDS_CONNECTION } from './fileWords';
import { Icon } from './Icon';
import { PictureViewer } from './PictureViewer';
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

type AttachmentsProps = {
  tripId: string;
  /** The text of the instruction, above its pictures when one is opened. */
  title: string;
  saved: readonly Attachment[];
  /** Chosen, but not sent until the instruction is saved. */
  chosen: File[];
  onChoose: (files: File[]) => void;
  onDeleted: (trip: Trip) => void;
  sending: Upload | null;
};

export function Attachments(props: AttachmentsProps) {
  const { tripId, title, saved, chosen, onChoose, onDeleted, sending } = props;
  const { access, isOffline } = useTrips();
  const input = useRef<HTMLInputElement>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [openedAt, setOpenedAt] = useState<number | null>(null);
  const savedPictures = saved.filter(({ contentType }) => isPicture(contentType));
  const chosenPictures = chosen.filter(isChosenPicture);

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
      <h2 className="section-heading">Photos and files</h2>
      {(saved.length > 0 || chosen.length > 0) && (
        <ul className="list">
          {saved.map((attachment) => {
            const position = savedPictures.indexOf(attachment);
            const pictureNumber = position < 0 ? null : position + 1;
            const name = pictureNumber === null ? attachment.name : `Picture ${pictureNumber}`;
            return (
              <SavedRow
                key={attachment.id}
                tripId={tripId}
                attachment={attachment}
                pictureNumber={pictureNumber}
                onOpen={() => setOpenedAt(position)}
              >
                {!isOffline && (access === 'owner' || attachment.isMine) && (
                  <DeleteButton
                    label="Delete file"
                    icon="close"
                    accessibleName={`Delete ${name}`}
                    title="Delete this file?"
                    message={attachment.name}
                    remove={() => api.deleteAttachment(tripId, attachment.id)}
                    onRemoved={onDeleted}
                  />
                )}
              </SavedRow>
            );
          })}
          {chosen.map((file, index) => {
            const position = chosenPictures.indexOf(file);
            return (
              <ChosenRow
                key={`${file.name}-${index}`}
                file={file}
                pictureNumber={position < 0 ? null : savedPictures.length + position + 1}
                onRemove={() => onChoose(chosen.filter((other) => other !== file))}
              />
            );
          })}
        </ul>
      )}
      {openedAt !== null && savedPictures.length > 0 && (
        <PictureViewer
          tripId={tripId}
          pictures={savedPictures}
          title={title}
          startAt={openedAt}
          onClose={() => setOpenedAt(null)}
        />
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
