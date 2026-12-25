// The pictures of one instruction, full screen, in the browser's own modal dialog.
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import type { Attachment } from '../../../shared/attachments';
import { attachmentPath } from '../api/endpoints';
import { useCloseOnSignOut } from '../state/useCloseOnSignOut';
import { useFileSource, type FileSource } from '../state/useFileSource';
import { Icon } from './Icon';

const CANNOT_SHOW = 'This picture cannot be shown here. Save it to open it in another app.';

/** Keyed by the picture, so that each starts out loading. */
function Stage({ source, title }: { source: FileSource; title: string }) {
  const [state, setState] = useState<'loading' | 'shown' | 'broken'>('loading');
  const problem = source.error ?? (state === 'broken' ? CANNOT_SHOW : null);
  if (problem) {
    return (
      <p className="viewer__message" role="alert">
        {problem}
      </p>
    );
  }
  return (
    <>
      {state === 'loading' && (
        <p className="viewer__message" role="status">
          Getting the picture
        </p>
      )}
      {source.url && (
        <img
          className="viewer__image"
          src={source.url}
          alt={title}
          onLoad={() => setState('shown')}
          onError={() => setState('broken')}
        />
      )}
    </>
  );
}

function SaveLink({ url, name }: { url: string | null; name: string }) {
  return (
    // Without an address it is not a link yet, so it cannot be followed.
    <a className="viewer__save" href={url ?? undefined} download={name} aria-disabled={url === null}>
      <Icon name="download" size={20} />
      Save
    </a>
  );
}

function Shown({ tripId, picture, title }: { tripId: string; picture: Attachment; title: string }) {
  const source = useFileSource(attachmentPath(tripId, picture.id), picture.contentType);
  return (
    <>
      <div className="viewer__stage">
        <Stage source={source} title={title} />
      </div>
      <SaveLink url={source.url} name={picture.name} />
    </>
  );
}

type PictureViewerProps = {
  tripId: string;
  /** At least one. */
  pictures: readonly Attachment[];
  title: string;
  startAt?: number;
  onClose: () => void;
};

export function PictureViewer({ tripId, pictures, title, startAt = 0, onClose }: PictureViewerProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const [position, setPosition] = useState(startAt);
  useCloseOnSignOut(onClose);

  useEffect(() => {
    const element = dialog.current;
    const opener = document.activeElement;
    element?.showModal();
    closeButton.current?.focus();
    return () => {
      element?.close();
      // The dialog is removed rather than closed by the browser, so focus is put back here.
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  const count = pictures.length;
  // A picture can disappear while the viewer is open, when someone else deletes it.
  const index = Math.min(position, count - 1);
  const picture = pictures[index];
  const step = (by: number) => setPosition((index + by + count) % count);

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'ArrowLeft') step(-1);
    if (event.key === 'ArrowRight') step(1);
  }

  return (
    // The arrow keys only repeat what the previous and next buttons do.
    <dialog
      ref={dialog}
      className="viewer"
      aria-labelledby={titleId}
      onKeyDown={onKeyDown}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      // Some browsers close it despite that. A dialog that is open again was not closed by them.
      onClose={() => !dialog.current?.open && onClose()}
    >
      <header className="viewer__header">
        <div className="viewer__heading">
          <h2 id={titleId} className="viewer__title">
            {title}
          </h2>
          {count > 1 && (
            <p className="viewer__count" aria-live="polite">
              {index + 1} of {count}
            </p>
          )}
        </div>
        <button
          ref={closeButton}
          type="button"
          className="viewer__round"
          aria-label="Close"
          onClick={onClose}
        >
          <Icon name="close" />
        </button>
      </header>
      {picture && <Shown key={picture.id} tripId={tripId} picture={picture} title={title} />}
      {count > 1 && (
        <>
          <button
            type="button"
            className="viewer__round viewer__previous"
            aria-label="Previous picture"
            onClick={() => step(-1)}
          >
            <Icon name="back" />
          </button>
          <button
            type="button"
            className="viewer__round viewer__next"
            aria-label="Next picture"
            onClick={() => step(1)}
          >
            <Icon name="forward" />
          </button>
        </>
      )}
    </dialog>
  );
}
