// Types a destination. Matching places may be picked to also set the time zone, but never have to be.
import { usePlaces } from '../state/usePlaces';

export type Destination = { name: string; timeZone?: string };

type PlaceInputProps = {
  value: string;
  onChange: (value: string) => void;
  onPick: (destination: Destination) => void;
  /** When given, an Add button and the Enter key add the typed name as it is. */
  onAdd?: () => void;
  label: string;
  placeholder: string;
};

export function PlaceInput({ value, onChange, onPick, onAdd, label, placeholder }: PlaceInputProps) {
  const places = usePlaces(value);

  return (
    <div className="place-input">
      <div className="place-input__row">
        <input
          type="text"
          aria-label={label}
          placeholder={placeholder}
          value={value}
          maxLength={200}
          autoComplete="off"
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || !onAdd) return;
            event.preventDefault();
            onAdd();
          }}
        />
        {onAdd && (
          <button type="button" className="button button--secondary place-input__add" onClick={onAdd}>
            Add
          </button>
        )}
      </div>
      {places.length > 0 && (
        <ul className="list matches" aria-label="Matching places">
          {places.map((place) => (
            <li key={`${place.name}-${place.region}-${place.country}-${place.timeZone}`}>
              <button type="button" className="match" onClick={() => onPick(place)}>
                <span className="row__title">{place.name}</span>
                <span className="row__note">{[place.region, place.country].filter(Boolean).join(', ')}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
