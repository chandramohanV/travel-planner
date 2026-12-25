// A delete action that always asks first.
import { useState } from 'react';
import type { Result } from '../api/client';
import { useCloseOnSignOut } from '../state/useCloseOnSignOut';
import { useSave } from '../state/useSave';
import { ConfirmDialog } from './ConfirmDialog';
import { Icon, type IconName } from './Icon';

type DeleteButtonProps<T> = {
  label: string;
  /** Says more than the label, for a screen reader, when there are several buttons alike. */
  accessibleName?: string;
  title: string;
  message: string;
  /** Shows this icon instead of the label, which then only confirms; needs an `accessibleName`. */
  icon?: IconName;
  remove: () => Promise<Result<T>>;
  onRemoved: (data: T) => void;
};

export function DeleteButton<T>({
  label,
  accessibleName,
  title,
  message,
  icon,
  remove,
  onRemoved,
}: DeleteButtonProps<T>) {
  const [isAsking, setIsAsking] = useState(false);
  const { busy, error, setError, save } = useSave();

  function cancel() {
    setIsAsking(false);
    setError(null);
  }
  useCloseOnSignOut(cancel);

  return (
    <>
      <button
        type="button"
        className={icon ? 'icon-button quiet' : 'button button--quiet-danger'}
        aria-label={accessibleName}
        onClick={() => setIsAsking(true)}
      >
        {icon ? <Icon name={icon} size={20} /> : label}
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
