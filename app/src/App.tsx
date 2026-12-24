// Decides between sign-in and the app, and hands the screens their trips.
import { useCallback, useEffect, useMemo } from 'react';
import { BrowserRouter } from 'react-router';
import { overlayTicks } from '../../shared/tickQueue';
import type { ApiError } from './api/client';
import { api } from './api/endpoints';
import { ConnectionNotice } from './components/ConnectionNotice';
import { Page, PageTitle } from './components/Page';
import { SaveError } from './components/SaveError';
import { clearDevice } from './offline/store';
import { tellOtherTabs } from './offline/tabs';
import { useRetry } from './offline/useRetry';
import { useTicks } from './offline/useTicks';
import { SignIn } from './screens/SignIn';
import { TripsContext, type TripsStore } from './state/trips';
import { useIsOnline, useSavedCopy } from './state/useDevice';
import { useSession } from './state/useSession';
import { TripRoutes } from './TripRoutes';

function LoadProblem({ error, onRetry }: { error: ApiError; onRetry: () => void }) {
  const isOffline = error.code === 'unreachable';
  return (
    <Page title="Not loaded">
      <PageTitle>Your trips did not load</PageTitle>
      {isOffline ? (
        <p>
          There is no connection and nothing is saved on this phone yet. Open the app once with a connection
          to keep your trips here.
        </p>
      ) : (
        <SaveError error={error} />
      )}
      <button type="button" className="button" onClick={onRetry}>
        Try again
      </button>
    </Page>
  );
}

/** Sends waiting ticks and fetches the trips again when a connection may be back. */
function useReconnect(send: () => Promise<void>, load: () => Promise<void>, isUnreachable: boolean) {
  useEffect(() => {
    const reconnect = async () => {
      if (document.visibilityState !== 'visible') return;
      await send();
      if (isUnreachable) await load();
    };
    const listener = () => void reconnect();
    window.addEventListener('online', listener);
    document.addEventListener('visibilitychange', listener);
    return () => {
      window.removeEventListener('online', listener);
      document.removeEventListener('visibilitychange', listener);
    };
  }, [send, load, isUnreachable]);
}

export function App() {
  const { session, load, replaceTrip, removeTrip, endSession } = useSession();
  const { pending, tickError, setDone, send, forget } = useTicks(replaceTrip);
  const current = session.status === 'signedIn' ? session : null;
  const isOnline = useIsOnline();
  const isSavedOnPhone = useSavedCopy(current?.trips ?? null, current?.fromPhone ?? null);
  const loads = current?.loads;
  const trips = useMemo(() => overlayTicks(current?.trips ?? [], pending), [current?.trips, pending]);

  useReconnect(send, load, current?.isUnreachable ?? false);
  useRetry(send, current !== null && !current.isExpired && pending.length > 0);
  useEffect(() => {
    if (loads !== undefined) void send();
  }, [loads, send]);

  const signOut = useCallback(async () => {
    const result = await api.signOut();
    if (!result.ok) return result;
    endSession();
    forget();
    // Clearing only fails where storage does not work, and then nothing was stored.
    await clearDevice().catch(() => undefined);
    tellOtherTabs({ type: 'signedOut' });
    return result;
  }, [endSession, forget]);

  if (session.status === 'signedOut') return <SignIn onSignedIn={() => void load()} />;
  if (session.status === 'loading') {
    return (
      <Page title="Loading">
        <p role="status">Loading your trips.</p>
      </Page>
    );
  }
  if (session.status === 'failed') return <LoadProblem error={session.error} onRetry={() => void load()} />;

  const { isExpired, isUnreachable } = session;
  const store: TripsStore = {
    trips,
    replaceTrip,
    removeTrip,
    signOut,
    setDone: (tripId, instructionId, done) => void setDone(tripId, instructionId, done),
    unsentTicks: pending.length,
    isOffline: !isOnline || isUnreachable,
    isSavedOnPhone,
  };
  return (
    <>
      {isExpired && <SignIn onSignedIn={() => void load()} />}
      <TripsContext.Provider value={store}>
        <BrowserRouter>
          <div hidden={isExpired} inert={isExpired}>
            <ConnectionNotice tickError={tickError} />
            <TripRoutes />
          </div>
        </BrowserRouter>
      </TripsContext.Provider>
    </>
  );
}
