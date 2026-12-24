// The queue of ticks: saved on the device first, then sent, also after a restart or a lost connection.
import { useCallback, useEffect, useState } from 'react';
import { sendTicks, withTick, type PendingTick } from '../../../shared/tickQueue';
import type { Trip } from '../../../shared/trip';
import { api } from '../api/endpoints';
import { readTicks, removeTick, saveTick } from './store';
import { onOtherTab, tellOtherTabs } from './tabs';

/** Only one tab sends at a time, so no tick is sent twice side by side. */
const SEND_LOCK = 'travel-planner-ticks';

const NOT_KEPT = 'The tick could not be saved. Check your connection and try again.';

export function useTicks(replaceTrip: (trip: Trip) => void) {
  const [pending, setPending] = useState<PendingTick[]>([]);
  const [tickError, setTickError] = useState<string | null>(null);

  const refresh = useCallback(
    () =>
      // Without device storage there is no queue to show; ticks are then sent straight away.
      readTicks().then(setPending, () => undefined),
    [],
  );

  const send = useCallback(async () => {
    const onSent = (trip: Trip) => {
      replaceTrip(trip);
      tellOtherTabs({ type: 'trip', trip });
    };
    const remove = async (tick: PendingTick) => {
      await removeTick(tick);
      await refresh();
      tellOtherTabs({ type: 'ticks' });
    };
    try {
      await navigator.locks.request(SEND_LOCK, () =>
        sendTicks({ read: readTicks, remove, send: api.setDone, onSent }),
      );
    } catch {
      // Device storage failed. What is queued stays there for the next attempt.
    }
  }, [refresh, replaceTrip]);

  const setDone = useCallback(
    async (tripId: string, instructionId: string, done: boolean) => {
      const tick = { tripId, instructionId, done, changedAt: new Date().toISOString() };
      setTickError(null);
      setPending((current) => withTick(current, tick));
      try {
        await saveTick(tick);
      } catch {
        const answer = await api.setDone(tick);
        if (answer.ok) replaceTrip(answer.data);
        else setTickError(NOT_KEPT);
        setPending((current) => current.filter((other) => other !== tick));
        return;
      }
      tellOtherTabs({ type: 'ticks' });
      await send();
    },
    [replaceTrip, send],
  );

  useEffect(() => {
    void refresh();
    return onOtherTab((message) => {
      if (message.type === 'ticks') void refresh();
      if (message.type === 'trip') replaceTrip(message.trip);
      if (message.type === 'signedOut') setPending([]);
    });
  }, [refresh, replaceTrip]);

  return { pending, tickError, setDone, send, forget: useCallback(() => setPending([]), []) };
}
