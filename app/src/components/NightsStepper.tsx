// Chooses the number of nights with a minus and a plus button.
import { plural } from '../../../shared/format';
import { MAX_NIGHTS } from '../../../shared/trip';

type NightsStepperProps = { place: string; nights: number; onChange: (nights: number) => void };

export function NightsStepper({ place, nights, onChange }: NightsStepperProps) {
  return (
    <div className="stepper" role="group" aria-label={`Nights in ${place}`}>
      <button
        type="button"
        className="icon-button stepper__button"
        aria-label={`One night less in ${place}`}
        disabled={nights <= 1}
        onClick={() => onChange(nights - 1)}
      >
        −
      </button>
      <output className="stepper__value" aria-live="polite">
        {plural(nights, 'night')}
      </output>
      <button
        type="button"
        className="icon-button stepper__button"
        aria-label={`One night more in ${place}`}
        disabled={nights >= MAX_NIGHTS}
        onClick={() => onChange(nights + 1)}
      >
        +
      </button>
    </div>
  );
}
