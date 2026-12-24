// A delete action that always asks first.
import { useState } from 'react';
import type { Result } from '../api/client';
import { useCloseOnSignOut } from '../state/useCloseOnSignOut';
import { useSave } from '../state/useSave';
import { ConfirmDialog } from './ConfirmDialog';

type DeleteButtonProps<T> = {
  label: string;
  title: string;
  message: string;
  remove: () => Promise<Result<T>>;
  onRemoved: (data: T) => void;
};

export function DeleteButton<T>({ label, title, message, remove, onRemoved }: DeleteButtonProps<T>) {
  const [isAsking, setIsAsking] = useState(false);
  const { busy, error, setError, save } = useSave();

  function cancel() {
    setIsAsking(false);
    setError(null);
  }
  useCloseOnSignOut(cancel);

  return (
    <>
      <button type="button" className="button button--quiet-danger" onClick={() => setIsAsking(true)}>
        {label}
      </button>
      {isAsking && (
        <ConfirmDialog
          title={title}
          message={message}
          confirmLabel={label}
          busy={busy}
          error={error}
          onConfirm={() => void save(remove, onRemoved)}
          onCancel={cancel}
        />
      )}
    </>
  );
}
