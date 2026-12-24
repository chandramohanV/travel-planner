// The app as a guest has it: one trip, what their link allows, and nothing of the owner's.
import { useEffect, useMemo } from 'react';
import { BrowserRouter, MemoryRouter } from 'react-router';
import { overlayTicks } from '../../../shared/tickQueue';
import { ConnectionNotice } from '../components/ConnectionNotice';
import { Page, PageTitle } from '../components/Page';
import { SaveError } from '../components/SaveError';
import { useReconnect } from '../offline/useReconnect';
import { useRetry } from '../offline/useRetry';
import { useTicks } from '../offline/useTicks';
import { LinkClosedScreen } from '../screens/LinkClosedScreen';
import { TripsContext, type TripsStore } from '../state/trips';
import { useIsOnline, useNow, useSavedCopy } from '../state/useDevice';
import { GuestRoutes } from './GuestRoutes';
import type { GuestIdentity } from './identity';
import { useGuestSession, type ReadyGuest } from './useGuestSession';

type Session = ReturnType<typeof useGuestSession>;
type GuestTripProps = Omit<Session, 'state'> & { identity: GuestIdentity; state: ReadyGuest };

/** A trip is only removed by changes to it, which a guest cannot make. */
const keepTrip = () => undefined;

function GuestTrip({ identity, state, load, replaceTrip, saveView }: GuestTripProps) {
  const { view, fromPhone, isUnreachable, loads } = state;
  const { pending, waitingCount, tickError, setDone, send } = useTicks(identity.device, replaceTrip);
  const isOnline = useIsOnline();
  const isSavedOnPhone = useSavedCopy(view, fromPhone, saveView);
  const trips = useMemo(() => overlayTicks([view.trip], pending), [view.trip, pending]);
  const isPastClosing = useNow().getTime() >= Date.parse(view.closesAt);

  useReconnect(send, load, true);
  useRetry(send, waitingCount > 0);
  useEffect(() => void send(), [loads, send]);
  // The server decides whether the link is closed, so it is asked as soon as the time has passed.
  useEffect(() => {
    if (isPastClosing) void load();
  }, [isPastClosing, load]);

  const isOffline = !isOnline || isUnreachable;
  // Without the server the device's own clock is all there is: a trip past its closing time is not shown.
  if (isPastClosing && isOffline) return <LinkClosedScreen reason="ended" />;

  const store: TripsStore = {
    access: view.role,
    trips,
    replaceTrip,
    removeTrip: keepTrip,
    setDone: (tripId, instructionId, done) => void setDone(tripId, instructionId, done),
    unsentTicks: waitingCount,
    isOffline,
    isSavedOnPhone,
  };
  const routes = <GuestRoutes view={view} />;
  return (
    <TripsContext.Provider value={store}>
      <ConnectionNotice tickError={tickError} />
      {identity.basename ? (
        <BrowserRouter basename={identity.basename}>{routes}</BrowserRouter>
      ) : (
        <MemoryRouter>{routes}</MemoryRouter>
      )}
    </TripsContext.Provider>
  );
}

export function GuestApp({ identity }: { identity: GuestIdentity }) {
  const { state, ...session } = useGuestSession(identity);

  if (state.status === 'closed') return <LinkClosedScreen reason={state.reason} />;
  if (state.status === 'loading') {
    return (
      <Page title="Loading">
        <p role="status">Loading the trip.</p>
      </Page>
    );
  }
  if (state.status === 'failed') {
    return (
      <Page title="Not loaded">
        <PageTitle>The trip did not load</PageTitle>
        <SaveError error={state.error} />
        <button type="button" className="button" onClick={() => void session.load()}>
          Try again
        </button>
      </Page>
    );
  }
  return <GuestTrip identity={identity} state={state} {...session} />;
}
