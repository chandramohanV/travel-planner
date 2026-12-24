// The queue of ticks: saved on the device first, then sent, also after a restart or a lost connection.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { sendTicks, withTick, type PendingTick } from '../../../shared/tickQueue';
import type { Trip } from '../../../shared/trip';
import { api } from '../api/endpoints';
import type { Device } from './device';

const NOT_KEPT = 'The tick could not be saved. Check your connection and try again.';

export function useTicks(device: Device, replaceTrip: (trip: Trip) => void) {
  const [stored, setStored] = useState<PendingTick[]>([]);
  /** Shown at once, but not called "waiting" yet: closing the app now would lose them. */
  const [beingStored, setBeingStored] = useState<PendingTick[]>([]);
  const [tickError, setTickError] = useState<string | null>(null);

  const refresh = useCallback(
    () =>
      // Without device storage there is no queue to show; ticks are then sent straight away.
      device.readTicks().then(setStored, () => undefined),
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
      setBeingStored((current) => withTick(current, tick));
      const settle = () => setBeingStored((current) => current.filter((other) => other !== tick));
      try {
        await device.saveTick(tick);
      } catch {
        const answer = await api.setDone(tick);
        if (answer.ok) replaceTrip(answer.data);
        else setTickError(NOT_KEPT);
        settle();
        return;
      }
      await refresh();
      settle();
      device.tellOtherTabs({ type: 'ticks' });
      await send();
    },
    [device, refresh, replaceTrip, send],
  );

  const forget = useCallback(() => {
    setStored([]);
    setBeingStored([]);
  }, []);

  useEffect(() => {
    void refresh();
    return device.onOtherTab((message) => {
      if (message.type === 'ticks') void refresh();
      if (message.type === 'trip') replaceTrip(message.trip);
      if (message.type === 'signedOut' || message.type === 'closed') forget();
    });
  }, [device, forget, refresh, replaceTrip]);

  const pending = useMemo(() => beingStored.reduce(withTick, stored), [beingStored, stored]);
  return { pending, waitingCount: stored.length, tickError, setDone, send, forget };
}
