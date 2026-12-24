// A link that was just made. This is the only time it can be shown.
import { useEffect, useId, useRef, useState } from 'react';

type NewLinkProps = { guestName: string; url: string; until: string; tripName: string; onDone: () => void };

const COPIED = 'Link copied.';
const NOT_COPIED = 'Copying did not work. Select the link and copy it yourself.';

export function NewLink({ guestName, url, until, tripName, onDone }: NewLinkProps) {
  const [copyNote, setCopyNote] = useState('');
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const canShare = typeof navigator.share === 'function';

  useEffect(() => heading.current?.focus(), []);

  function copy() {
    // The clipboard is missing outside a secure page; asking for it then throws as well.
    Promise.resolve()
      .then(() => navigator.clipboard.writeText(url))
      .then(
        () => setCopyNote(COPIED),
        () => setCopyNote(NOT_COPIED),
      );
  }

  function share() {
    // Closing the share sheet rejects; there is nothing to say then.
    void navigator.share({ title: tripName, url }).catch(() => undefined);
  }

  return (
    <section className="card new-link" aria-labelledby={headingId}>
      <h2 id={headingId} className="group__title" tabIndex={-1} ref={heading}>
        Link for {guestName}
      </h2>
      <p>
        Send it now: it cannot be shown again. Anyone who gets this link can open the trip until it closes at
        the end of {until}.
      </p>
      <input
        type="text"
        readOnly
        aria-label={`Link for ${guestName}`}
        value={url}
        onFocus={(event) => event.target.select()}
      />
      <button type="button" className="button" onClick={copy}>
        Copy link
      </button>
      {canShare && (
        <button type="button" className="button button--secondary" onClick={share}>
          Share link
        </button>
      )}
      <p role="status" className="quiet">
        {copyNote}
      </p>
      <button type="button" className="text-link" onClick={onDone}>
        Done, hide the link
      </button>
    </section>
  );
}
