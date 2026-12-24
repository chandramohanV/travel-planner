// What belongs to a stop besides its instructions: who added it and where to stay.
import type { Stop } from '../../../shared/trip';
import { Icon } from './Icon';
import { MapButton } from './MapButton';
import { TypedText } from './TypedText';

export function StopAddedBy({ stop }: { stop: Stop }) {
  if (!stop.addedBy) return null;
  return <p className="quiet">Added by {stop.addedBy}</p>;
}

export function StayRow({ stop }: { stop: Stop }) {
  const { stayName, stayNote, stayMapUrl } = stop;
  if (!stayName && !stayNote && !stayMapUrl) return null;
  const name = stayName || 'Place to stay';
  return (
    <div className="stay">
      <Icon name="bed" />
      <div className="stay__text">
        <p className="row__title">{name}</p>
        {stayNote && (
          <p className="row__note">
            <TypedText text={stayNote} />
          </p>
        )}
      </div>
      <MapButton url={stayMapUrl} place={name} />
    </div>
  );
}
