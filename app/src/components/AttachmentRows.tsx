// The rows of "Photos and files" while an instruction is edited: what is saved and what was just chosen.
import type { ReactNode } from 'react';
import { isPicture, type Attachment } from '../../../shared/attachments';
import { AttachmentLink } from './AttachmentLink';
import { Icon } from './Icon';
import { PictureButton } from './PictureButton';
import { ChosenPicture } from './PictureFrame';

const SAVED = 'Saved';
const NOT_YET_SAVED = 'Added when you save';

/** A browser may give a HEIC photo no type at all. */
export const isChosenPicture = (file: File) => isPicture(file.type) || /\.hei[cf]$/i.test(file.name);

function FileRow({ lead, name, note, children }: FileRowProps) {
  return (
    <li className="file">
      <span className="file__lead">{lead}</span>
      <span className="file__body">
        <span className="row__title">{name}</span>
        <span className="row__note">{note}</span>
      </span>
      {children}
    </li>
  );
}

type FileRowProps = { lead: ReactNode; name: ReactNode; note: string; children?: ReactNode };

type SavedRowProps = {
  tripId: string;
  attachment: Attachment;
  /** Its number among the pictures; null for a document. */
  pictureNumber: number | null;
  onOpen: () => void;
  /** The delete button, for those who may delete it. */
  children?: ReactNode;
};

export function SavedRow({ tripId, attachment, pictureNumber, onOpen, children }: SavedRowProps) {
  if (pictureNumber === null) {
    return (
      <FileRow
        lead={<Icon name="paperclip" size={22} />}
        name={<AttachmentLink tripId={tripId} attachment={attachment} />}
        note={SAVED}
      >
        {children}
      </FileRow>
    );
  }
  const lead = (
    <PictureButton
      tripId={tripId}
      picture={attachment}
      label={`Open picture ${pictureNumber}`}
      onOpen={onOpen}
    />
  );
  return (
    <FileRow lead={lead} name={`Picture ${pictureNumber}`} note={SAVED}>
      {children}
    </FileRow>
  );
}

type ChosenRowProps = { file: File; pictureNumber: number | null; onRemove: () => void };

export function ChosenRow({ file, pictureNumber, onRemove }: ChosenRowProps) {
  const name = pictureNumber === null ? file.name : `Picture ${pictureNumber}`;
  const lead =
    pictureNumber === null ? (
      <Icon name="paperclip" size={22} />
    ) : (
      <span className="picture picture--chosen">
        <ChosenPicture file={file} />
      </span>
    );
  return (
    <FileRow lead={lead} name={name} note={NOT_YET_SAVED}>
      <button
        type="button"
        className="icon-button quiet"
        aria-label={`Do not add ${name}`}
        onClick={onRemove}
      >
        <Icon name="close" size={20} />
      </button>
    </FileRow>
  );
}
