// Whether reminders reach this device, and the button that turns that on or off.
import { useEffect, useState } from 'react';
import type { ReminderConfig } from '../../../shared/reminders';
import { api } from '../api/endpoints';
import { readPushState, turnPushOff, turnPushOn, type PushState, type PushStatus } from '../offline/push';

const EXPLANATIONS: Record<PushState, string> = {
  on: 'Reminders are on for this device.',
  off: 'Reminders are off for this device.',
  blocked:
    'Notifications are blocked. Allow them for this site in your browser or phone settings, then come back.',
  unsupported: 'This browser cannot show reminders.',
  needsInstall:
    'On an iPhone or iPad, add the app to your home screen first: tap Share, then "Add to Home Screen", and open it from there.',
};

export function DeviceReminders() {
  const [state, setState] = useState<PushState | null>(null);
  const [config, setConfig] = useState<ReminderConfig | null>(null);
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void readPushState().then((status) => {
      setState(status.state);
      if (status.problem) setProblem(status.problem);
    });
    void api.reminderConfig().then((result) => {
      if (result.ok) setConfig(result.data);
      else setProblem(result.error.message);
    });
  }, []);

  async function change(action: () => Promise<PushStatus>) {
    setBusy(true);
    const outcome = await action();
    setBusy(false);
    setState(outcome.state);
    setProblem(outcome.problem);
  }

  async function off() {
    await turnPushOff();
    return readPushState();
  }

  if (!state) return null;
  const serverOff = config && !config.enabled ? config.message : undefined;
  return (
    <div className="device-reminders">
      <p className="quiet" role="status">
        {serverOff ?? EXPLANATIONS[state]}
      </p>
      {!serverOff && state === 'off' && config?.enabled && (
        <button
          type="button"
          className="button button--secondary"
          disabled={busy}
          onClick={() => void change(() => turnPushOn(config.publicKey))}
        >
          Turn on reminders
        </button>
      )}
      {state === 'on' && (
        <button type="button" className="text-link" disabled={busy} onClick={() => void change(off)}>
          Turn off reminders
        </button>
      )}
      {problem && (
        <p className="field__error" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}
