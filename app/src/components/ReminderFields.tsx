// "Remind me" on an instruction, with whether this device will actually be told.
import type { RefObject } from 'react';
import { REMINDER_KINDS, type ReminderKind } from '../../../shared/reminders';
import { DeviceReminders } from './DeviceReminders';
import { Field } from './Field';
import { isPartlyFilled, PARTIAL_DATE_TIME } from './partialDateTime';

const LABELS: Record<ReminderKind, string> = {
  arrival: 'When I arrive',
  day_before: 'The day before',
  at: 'At a set time',
  none: 'Never',
};
const ORDER: ReminderKind[] = ['arrival', 'day_before', 'at', 'none'];

export function reminderProblem(kind: ReminderKind, at: string, input: HTMLInputElement | null) {
  if (kind !== 'at') return undefined;
  if (isPartlyFilled(input)) return PARTIAL_DATE_TIME;
  return at ? undefined : 'Choose when to be reminded.';
}

type ReminderFieldsProps = {
  kind: ReminderKind;
  at: string;
  error?: string;
  input: RefObject<HTMLInputElement | null>;
  onKind: (kind: ReminderKind) => void;
  onAt: (at: string) => void;
};

export function ReminderFields({ kind, at, error, input, onKind, onAt }: ReminderFieldsProps) {
  return (
    <>
      <Field label="Remind me">
        {(props) => (
          <select
            {...props}
            value={kind}
            onChange={(event) =>
              onKind(REMINDER_KINDS.find((choice) => choice === event.target.value) ?? 'none')
            }
          >
            {ORDER.map((choice) => (
              <option key={choice} value={choice}>
                {LABELS[choice]}
              </option>
            ))}
          </select>
        )}
      </Field>
      {kind === 'at' && (
        <Field label="Remind me at" error={error}>
          {(props) => (
            <input
              {...props}
              type="datetime-local"
              ref={input}
              value={at}
              onChange={(event) => onAt(event.target.value)}
            />
          )}
        </Field>
      )}
      {kind !== 'none' && <DeviceReminders />}
    </>
  );
}
