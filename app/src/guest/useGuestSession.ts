// The one trip a guest sees: from the server, or from the device without a connection, until it closes.
import { useCallback, useEffect, useRef, useState } from 'react';
import { TRIP_ENDED_MESSAGE } from '../../../shared/guestLink';
import type { GuestView } from '../../../shared/share';
import type { Trip } from '../../../shared/trip';
import { withTrip } from '../../../shared/tripView';
import { onLinkClosed, type ApiError } from '../api/client';
import { api } from '../api/endpoints';
import type { ClosedReason, GuestIdentity } from './identity';

const VIEW_KEY = 'view';

export type ReadyGuest = {
  status: 'ready';
  view: GuestView;
  /** The view as it was read from the device, when that is where it first came from. */
  fromPhone: GuestView | null;
  isUnreachable: boolean;
  /** Counts the answers of the server, so that waiting ticks are sent after each one. */
  loads: number;
};

export type GuestState =
  | { status: 'loading' }
  | { status: 'closed'; reason: ClosedReason }
  | { status: 'failed'; error: ApiError }
  | ReadyGuest;

/** A change saved while the view was on its way is newer than the view. */
function keepNewer(current: GuestState, view: GuestView): GuestView {
  if (current.status !== 'ready' || current.view.trip.updatedAt <= view.trip.updatedAt) return view;
  return { ...view, trip: current.view.trip };
}

export function useGuestSession({ device, closed }: GuestIdentity) {
  const [state, setState] = useState<GuestState>(
    closed ? { status: 'closed', reason: closed } : { status: 'loading' },
  );
  const isClosed = useRef(closed !== null);

  const close = useCallback(
    async (reason: ClosedReason) => {
      isClosed.current = true;
      // The copy is removed before the closed page appears, so the page can be believed.
      await device.close(reason).catch(() => undefined);
      device.tellOtherTabs({ type: 'closed' });
      setState({ status: 'closed', reason });
    },
    [device],
  );

  const load = useCallback(async () => {
    if (isClosed.current) return;
    const result = await api.guestView();
    // A closed link is handled by the listener, whichever request reports it.
    const saved = result.ok ? null : await device.read<GuestView>(VIEW_KEY).catch(() => null);
    if (isClosed.current) return;
    setState((current) => {
      if (result.ok) {
        const loads = current.status === 'ready' ? current.loads + 1 : 1;
        const view = keepNewer(current, result.data);
        return { status: 'ready', view, fromPhone: null, isUnreachable: false, loads };
      }
      if (current.status === 'ready') return { ...current, isUnreachable: true };
      if (!saved) return { status: 'failed', error: result.error };
      return { status: 'ready', view: saved, fromPhone: saved, isUnreachable: true, loads: 0 };
    });
  }, [device]);

  useEffect(() => {
    const stopListening = onLinkClosed(
      (error) => void close(error.message === TRIP_ENDED_MESSAGE ? 'ended' : 'gone'),
    );
    void load();
    const stopHearing = device.onOtherTab((message) => {
      if (message.type !== 'closed') return;
      isClosed.current = true;
      void device.readClosed<ClosedReason>().then((reason) => {
        setState({ status: 'closed', reason: reason ?? 'gone' });
      });
    });
    return () => {
      stopListening();
      stopHearing();
    };
  }, [close, device, load]);

  const replaceTrip = useCallback((trip: Trip) => {
    setState((current) => {
      if (current.status !== 'ready') return current;
      const [newest = trip] = withTrip([current.view.trip], trip);
      return { ...current, view: { ...current.view, trip: newest } };
    });
  }, []);

  const saveView = useCallback((view: GuestView) => device.write(VIEW_KEY, view), [device]);

  return { state, load, replaceTrip, saveView };
}
