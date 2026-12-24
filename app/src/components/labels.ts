// The words shown for the fixed choices of the data model.
import type { Moment, TransportMode } from '../../../shared/trip';

export const MOMENT_LABELS: Record<Moment, string> = {
  before: 'Before you go',
  arrival: 'On arrival',
  stay: 'During your stay',
  leaving: 'Before you leave',
};

export const MODE_LABELS: Record<TransportMode, string> = {
  train: 'Train',
  plane: 'Plane',
  car: 'Car',
  bus: 'Bus',
  boat: 'Boat',
  other: 'Other',
};
