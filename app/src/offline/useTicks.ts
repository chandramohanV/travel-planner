// The queue of ticks: saved on the device first, then sent, also after a restart or a lost connection.
import { useCallback, useEffect, useState } from 'react';
import { sendTicks, withTick, type PendingTick } from '../../../shared/tickQueue';
import type { Trip } from '../../../shared/trip';
import { api } from '../api/endpoints';
import type { Device } from './device';

const NOT_KEPT = 'The tick could not be saved. Check your connection and try again.';

export function useTicks(device: Device, replaceTrip: (trip: Trip) => void) {
  const [pending, setPending] = useState<PendingTick[]>([]);
  const [tickError, setTickError] = useState<string | null>(null);

  const refresh = useCallback(
    () =>
      // Without device storage there is no queue to show; ticks are then sent straight away.
      device.readTicks().then(setPending, () => undefined),
    [device],
  );

  const send = useCallback(async () => {
    const onSent = (trip: Trip) => {
      replaceTrip(trip);
      device.tellOtherTabs({ type: 'trip', trip });
    };
    const remove = async (tick: PendingTick) => {
      await device.removeTick(tick);
      await refresh();
      device.tellOtherTabs({ type: 'ticks' });
    };
    try {
      // Only one tab sends at a time, so no tick is sent twice side by side.
      await navigator.locks.request(`${device.name}-ticks`, () =>
        sendTicks({ read: device.readTicks, remove, send: api.setDone, onSent }),
      );
    } catch {
      // Device storage failed. What is queued stays there for the next attempt.
    }
  }, [device, refresh, replaceTrip]);

  const setDone = useCallback(
    async (tripId: string, instructionId: string, done: boolean) => {
      const tick = { tripId, instructionId, done, changedAt: new Date().toISOString() };
      setTickError(null);
      setPending((current) => withTick(current, tick));
      try {
        await device.saveTick(tick);
      } catch {
        const answer = await api.setDone(tick);
        if (answer.ok) replaceTrip(answer.data);
        else setTickError(NOT_KEPT);
        setPending((current) => current.filter((other) => other !== tick));
        return;
      }
      device.tellOtherTabs({ type: 'ticks' });
      await send();
    },
    [device, replaceTrip, send],
  );

  useEffect(() => {
    void refresh();
    return device.onOtherTab((message) => {
      if (message.type === 'ticks') void refresh();
      if (message.type === 'trip') replaceTrip(message.trip);
      if (message.type === 'signedOut' || message.type === 'closed') setPending([]);
    });
  }, [device, refresh, replaceTrip]);

  return { pending, tickError, setDone, send, forget: useCallback(() => setPending([]), []) };
}
