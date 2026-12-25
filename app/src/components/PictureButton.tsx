// The small square of a saved picture, which opens it. It loads once it is near the screen.
import type { ReactNode } from 'react';
import type { Attachment } from '../../../shared/attachments';
import { PREVIEW_TYPE } from '../../../shared/attachments';
import { attachmentPath, previewPath } from '../api/endpoints';
import { useFileSource } from '../state/useFileSource';
import { useNearScreen } from '../state/useNearScreen';
import { useTrips } from '../state/trips';
import { PictureFrame } from './PictureFrame';

type PictureButtonProps = {
  tripId: string;
  picture: Attachment;
  label: string;
  onOpen: () => void;
  children?: ReactNode;
};

export function PictureButton({ tripId, picture, label, onOpen, children }: PictureButtonProps) {
  const { isOffline } = useTrips();
  const { isNear, watch } = useNearScreen();
  // An older picture has no preview, so the file itself is shown.
  const path = picture.hasPreview ? previewPath(tripId, picture.id) : attachmentPath(tripId, picture.id);
  const contentType = picture.hasPreview ? PREVIEW_TYPE : picture.contentType;
  const { url, error } = useFileSource(path, contentType, isNear && !isOffline);
  return (
    <span ref={watch} className="picture">
      {/* Kept out of the button, whose name would otherwise have to repeat "Photo" and the count. */}
      <span aria-hidden="true">
        <PictureFrame url={url} isUnavailable={isOffline || error !== null} />
        {children}
      </span>
      {isOffline ? (
        <span className="visually-hidden">{label.replace(/^Open /, '')}</span>
      ) : (
        <button type="button" className="picture__open" aria-label={label} onClick={onOpen} />
      )}
    </span>
  );
}
