// Decides between sign-in and the app, and keeps the trips the screens show.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { BrowserRouter } from 'react-router';
import type { Trip } from '../../shared/trip';
import { withTrip } from '../../shared/tripView';
import { onSignedOut, type ApiError } from './api/client';
import { api } from './api/endpoints';
import { Page, PageTitle } from './components/Page';
import { SaveError } from './components/SaveError';
import { SignIn } from './screens/SignIn';
import { TripsContext } from './state/trips';
import { TripRoutes } from './TripRoutes';

type Session =
  | { status: 'loading' }
  | { status: 'signedOut' }
  | { status: 'signedIn'; trips: Trip[]; isExpired: boolean }
  | { status: 'failed'; error: ApiError };

async function loadSession(): Promise<Session> {
  const session = await api.session();
  if (!session.ok) return { status: 'failed', error: session.error };
  if (!session.data.signedIn) return { status: 'signedOut' };
  const trips = await api.trips();
  if (!trips.ok) return { status: 'failed', error: trips.error };
  return { status: 'signedIn', trips: trips.data.trips, isExpired: false };
}

export function App() {
  const [session, setSession] = useState<Session>({ status: 'loading' });
  const apply = useCallback((loaded: Session) => {
    // A reload that fails must not throw away a screen with typed text behind the sign-in.
    setSession((current) =>
      current.status === 'signedIn' && loaded.status !== 'signedIn' ? current : loaded,
    );
  }, []);
  const load = useCallback(() => void loadSession().then(apply), [apply]);

  useEffect(load, [load]);
  // A session that ends while the app is open keeps the screens mounted, so nothing typed is lost.
  useEffect(
    () =>
      onSignedOut(() =>
        setSession((current) =>
          current.status === 'signedIn' ? { ...current, isExpired: true } : { status: 'signedOut' },
        ),
      ),
    [],
  );

  const updateTrips = useCallback((update: (trips: Trip[]) => Trip[]) => {
    setSession((current) =>
      current.status === 'signedIn' ? { ...current, trips: update(current.trips) } : current,
    );
  }, []);

  const actions = useMemo(
    () => ({
      replaceTrip: (trip: Trip) => updateTrips((trips) => withTrip(trips, trip)),
      removeTrip: (tripId: string) => updateTrips((trips) => trips.filter((t) => t.id !== tripId)),
      signOut: async () => {
        const result = await api.signOut();
        if (result.ok) setSession({ status: 'signedOut' });
        else setSession({ status: 'failed', error: result.error });
      },
    }),
    [updateTrips],
  );

  if (session.status === 'signedOut') return <SignIn onSignedIn={load} />;
  if (session.status === 'loading') {
    return (
      <Page title="Loading">
        <p role="status">Loading your trips.</p>
      </Page>
    );
  }
  if (session.status === 'failed') {
    return (
      <Page title="Not loaded">
        <PageTitle>Your trips did not load</PageTitle>
        <SaveError error={session.error} />
        <button type="button" className="button" onClick={load}>
          Try again
        </button>
      </Page>
    );
  }
  const { trips, isExpired } = session;
  return (
    <>
      {isExpired && <SignIn onSignedIn={load} />}
      <TripsContext.Provider value={{ trips, ...actions }}>
        <BrowserRouter>
          <div hidden={isExpired} inert={isExpired}>
            <TripRoutes />
          </div>
        </BrowserRouter>
      </TripsContext.Provider>
    </>
  );
}
