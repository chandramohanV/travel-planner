// Asks before something is deleted, using the browser's own modal dialog.
import { useEffect, useId, useRef } from 'react';
import type { ApiError } from '../api/client';
import { SaveError } from './SaveError';

type ConfirmDialogProps = {
  title: string;
  message: string;
  confirmLabel: string;
  busy: boolean;
  error: ApiError | null;
  onConfirm: () => void;
  onCancel: () => void;
};

export function ConfirmDialog(props: ConfirmDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const titleId = useId();

  useEffect(() => {
    const element = dialog.current;
    const opener = document.activeElement;
    element?.showModal();
    cancelButton.current?.focus();
    return () => {
      element?.close();
      // The dialog is removed rather than closed by the browser, so focus is put back here.
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  return (
    <dialog
      ref={dialog}
      className="dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        // Escape: the owner of the dialog decides when it goes away.
        event.preventDefault();
        if (!props.busy) props.onCancel();
      }}
    >
      <h2 id={titleId}>{props.title}</h2>
      <p>{props.message}</p>
      <SaveError error={props.error} />
      <button type="button" className="button button--danger" disabled={props.busy} onClick={props.onConfirm}>
        {props.confirmLabel}
      </button>
      <button
        ref={cancelButton}
        type="button"
        className="button button--secondary"
        disabled={props.busy}
        onClick={props.onCancel}
      >
        Cancel
      </button>
    </dialog>
  );
}
