// The pictures of one row of the list: the first as a small square, which opens them all.
import { useState } from 'react';
import type { Attachment } from '../../../shared/attachments';
import { PictureButton } from './PictureButton';
import { PictureViewer } from './PictureViewer';

type InstructionPicturesProps = {
  tripId: string;
  /** At least one. */
  pictures: readonly [Attachment, ...Attachment[]];
  title: string;
};

export function InstructionPictures({ tripId, pictures, title }: InstructionPicturesProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [first] = pictures;
  const more = pictures.length - 1;
  const label = more ? `Open ${pictures.length} pictures of ${title}` : `Open picture of ${title}`;
  return (
    <div className="row__picture">
      <PictureButton tripId={tripId} picture={first} label={label} onOpen={() => setIsOpen(true)}>
        {more > 0 && <span className="picture__more">+{more}</span>}
      </PictureButton>
      {isOpen && (
        <PictureViewer tripId={tripId} pictures={pictures} title={title} onClose={() => setIsOpen(false)} />
      )}
    </div>
  );
}
