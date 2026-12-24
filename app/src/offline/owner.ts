// The owner's own data on this device.
import type { Trip } from '../../../shared/trip';
import { createDevice } from './device';

const TRIPS_KEY = 'trips';

export const ownerDevice = createDevice('travel-planner');

export const readSavedTrips = () => ownerDevice.read<Trip[]>(TRIPS_KEY);

export const saveTrips = (trips: Trip[]) => ownerDevice.write(TRIPS_KEY, trips);
