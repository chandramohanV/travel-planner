// Finding instructions and stops in the trips on this device, also without a connection.
import { useState } from 'react';
import { Link } from 'react-router';
import { searchTrips, type SearchResult } from '../../../shared/search';
import type { Trip } from '../../../shared/trip';
import { SpeechInput } from './SpeechField';

const MAX_QUERY_LENGTH = 200;

function Result({ trip, stop, instruction }: SearchResult) {
  const stopPath = `/trips/${trip.id}/stops/${stop.id}`;
  const path = instruction ? `${stopPath}/instructions/${instruction.id}` : stopPath;
  const where = instruction ? `${stop.name}, ${trip.name}` : `Stop in ${trip.name}`;
  return (
    <li className="row">
      <Link className="row__text" to={path}>
        <span className="row__title">{instruction?.text ?? stop.name}</span>
        {instruction?.detail && <span className="row__note">{instruction.detail}</span>}
        <span className="row__note">{where}</span>
      </Link>
    </li>
  );
}

export function Search({ trips, label }: { trips: Trip[]; label: string }) {
  const [query, setQuery] = useState('');
  const { results, isCapped } = searchTrips(trips, query);
  const count = isCapped ? `First ${results.length} results` : `${results.length} found`;
  return (
    <search className="group">
      <SpeechInput
        type="search"
        aria-label={label}
        placeholder={label}
        speechLabel="search"
        maxLength={MAX_QUERY_LENGTH}
        replaces
        value={query}
        onValue={setQuery}
      />
      {query.trim() && (
        <>
          <p className="quiet" role="status">
            {results.length === 0 ? 'Nothing found.' : count}
          </p>
          <ul className="list" aria-label="Search results">
            {results.map((result) => (
              <Result key={result.instruction?.id ?? result.stop.id} {...result} />
            ))}
          </ul>
        </>
      )}
    </search>
  );
}
