// A small set of choices shown as large buttons. Underneath they are radio buttons.
import { useId } from 'react';

type ChoiceGroupProps<T extends string> = {
  legend: string;
  choices: Record<T, string>;
  value: T;
  onChange: (value: T) => void;
};

export function ChoiceGroup<T extends string>({ legend, choices, value, onChange }: ChoiceGroupProps<T>) {
  const name = useId();
  return (
    <fieldset className="choices">
      <legend>{legend}</legend>
      <div className="choices__grid">
        {(Object.keys(choices) as T[]).map((choice) => (
          <label key={choice} className="choice">
            <input
              type="radio"
              name={name}
              checked={choice === value}
              onChange={() => onChange(choice)}
              className="visually-hidden"
            />
            <span>{choices[choice]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
