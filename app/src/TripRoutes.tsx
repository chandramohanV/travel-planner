// Maps addresses to screens. An id that matches nothing shows "Not found".
import type { ReactNode } from 'react';
import { Route, Routes, useLocation, useParams } from 'react-router';
import type { Stop, Trip } from '../../shared/trip';
import { tripTiming } from '../../shared/tripView';
import { CopyTripScreen } from './screens/CopyTripScreen';
import { ListEditScreen } from './screens/ListEditScreen';
import { ListsScreen } from './screens/ListsScreen';
import { StopListsScreen } from './screens/StopListsScreen';
import { AddStopScreen } from './screens/AddStopScreen';
import { BookingImportScreen } from './screens/BookingImportScreen';
import { EditStopScreen } from './screens/EditStopScreen';
import { EditTripScreen } from './screens/EditTripScreen';
import { InstructionScreen } from './screens/InstructionScreen';
import { NewTripScreen } from './screens/NewTripScreen';
import { NotFound } from './screens/NotFound';
import { ShareScreen } from './screens/ShareScreen';
import { StopScreen } from './screens/StopScreen';
import { TodayScreen } from './screens/TodayScreen';
import { TransportScreen } from './screens/TransportScreen';
import { TripScreen } from './screens/TripScreen';
import { TripsScreen } from './screens/TripsScreen';
import { useTrips } from './state/trips';

function WithTrip({ children }: { children: (trip: Trip) => ReactNode }) {
  const { tripId } = useParams();
  const trip = useTrips().trips.find((t) => t.id === tripId);
  return trip ? children(trip) : <NotFound />;
}

function WithStop({ children }: { children: (trip: Trip, stop: Stop) => ReactNode }) {
  const { stopId } = useParams();
  return (
    <WithTrip>
      {(trip) => {
        const stop = trip.stops.find((s) => s.id === stopId);
        return stop ? children(trip, stop) : <NotFound />;
      }}
    </WithTrip>
  );
}

function EditInstruction() {
  const { instructionId } = useParams();
  return (
    <WithStop>
      {(trip, stop) => {
        const instruction = stop.instructions.find((i) => i.id === instructionId);
        return instruction ? (
          <InstructionScreen trip={trip} stop={stop} instruction={instruction} />
        ) : (
          <NotFound />
        );
      }}
    </WithStop>
  );
}

function Transport() {
  const { fromStopId, toStopId } = useParams();
  return (
    <WithTrip>
      {(trip) => {
        const from = trip.stops.find((s) => s.id === fromStopId);
        const to = trip.stops.find((s) => s.id === toStopId);
        return from && to ? <TransportScreen trip={trip} from={from} to={to} /> : <NotFound />;
      }}
    </WithTrip>
  );
}

/** A finished trip has nothing left to import. */
function importBooking(trip: Trip) {
  if (tripTiming(trip, new Date()) === 'finished') return <NotFound />;
  return <BookingImportScreen trip={trip} />;
}

/** What the owner and every guest can open. */
export const readingRoutes = (
  <>
    <Route path="/today" element={<TodayScreen />} />
    <Route
      path="/trips/:tripId/stops/:stopId"
      element={<WithStop>{(trip, stop) => <StopScreen trip={trip} stop={stop} />}</WithStop>}
    />
  </>
);

/** The screens that change a trip; a guest gets them only with a link that may edit. */
export const editingRoutes = (
  <>
    <Route
      path="/trips/:tripId/add-stop"
      element={<WithTrip>{(trip) => <AddStopScreen trip={trip} />}</WithTrip>}
    />
    <Route
      path="/trips/:tripId/stops/:stopId/edit"
      element={<WithStop>{(trip, stop) => <EditStopScreen trip={trip} stop={stop} />}</WithStop>}
    />
    <Route
      path="/trips/:tripId/stops/:stopId/instructions/new"
      element={<WithStop>{(trip, stop) => <InstructionScreen trip={trip} stop={stop} />}</WithStop>}
    />
    <Route path="/trips/:tripId/stops/:stopId/instructions/:instructionId" element={<EditInstruction />} />
    <Route path="/trips/:tripId/transport/:fromStopId/:toStopId" element={<Transport />} />
  </>
);

export function TripRoutes() {
  const { pathname } = useLocation();
  // Keyed by address, so every screen starts fresh and takes focus.
  return (
    <Routes key={pathname}>
      <Route path="/" element={<TripsScreen />} />
      <Route path="/new" element={<NewTripScreen />} />
      <Route path="/lists" element={<ListsScreen />} />
      <Route path="/lists/:listId" element={<ListEditScreen />} />
      <Route
        path="/trips/:tripId/copy"
        element={<WithTrip>{(trip) => <CopyTripScreen trip={trip} />}</WithTrip>}
      />
      <Route
        path="/trips/:tripId/stops/:stopId/lists"
        element={<WithStop>{(trip, stop) => <StopListsScreen trip={trip} stop={stop} />}</WithStop>}
      />
      <Route path="/trips/:tripId" element={<WithTrip>{(trip) => <TripScreen trip={trip} />}</WithTrip>} />
      <Route
        path="/trips/:tripId/edit"
        element={<WithTrip>{(trip) => <EditTripScreen trip={trip} />}</WithTrip>}
      />
      <Route
        path="/trips/:tripId/share"
        element={<WithTrip>{(trip) => <ShareScreen trip={trip} />}</WithTrip>}
      />
      <Route path="/trips/:tripId/booking-import" element={<WithTrip>{importBooking}</WithTrip>} />
      {readingRoutes}
      {editingRoutes}
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
