// The route of a trip: destination boards joined by a line, with the transport between them.
import { useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import { plural, formatRange } from '../../../shared/format';
import { scheduleStops, type StopDates } from '../../../shared/dates';
import type { Stop, Trip } from '../../../shared/trip';
import { useMoveStop } from '../state/useMoveStop';
import { DestinationBoard } from './DestinationBoard';
import { Icon } from './Icon';
import { SaveError } from './SaveError';
import { TransportLink } from './TransportLink';

const DRAG_START_PX = 6;

/** The position the dragged stop would take: the number of other stops whose middle is above the pointer. */
function dropIndex(list: HTMLElement, from: number, pointerY: number): number {
  const items = [...list.querySelectorAll('[data-stop]')];
  return items.filter((item, index) => {
    const box = item.getBoundingClientRect();
    return index !== from && box.top + box.height / 2 < pointerY;
  }).length;
}

function useDrag(index: number, onDrop: (to: number) => void) {
  const item = useRef<HTMLDivElement>(null);
  const start = useRef<number | null>(null);
  const hasDragged = useRef(false);

  function finish() {
    start.current = null;
    if (!item.current) return;
    item.current.style.transform = '';
    item.current.classList.remove('route__stop--dragged');
  }

  return {
    item,
    /** True once after a drag, so that the click which follows it is ignored. */
    consumeDrag: () => {
      const dragged = hasDragged.current;
      hasDragged.current = false;
      return dragged;
    },
    handlers: {
      onPointerDown: (event: PointerEvent) => {
        if (event.button !== 0) return;
        start.current = event.clientY;
        hasDragged.current = false;
        event.currentTarget.setPointerCapture(event.pointerId);
      },
      onPointerMove: (event: PointerEvent) => {
        if (start.current === null || !item.current) return;
        const offset = event.clientY - start.current;
        hasDragged.current ||= Math.abs(offset) > DRAG_START_PX;
        if (!hasDragged.current) return;
        item.current.classList.add('route__stop--dragged');
        item.current.style.transform = `translateY(${offset}px)`;
      },
      onPointerUp: (event: PointerEvent) => {
        const list = item.current?.closest('ol');
        const shouldDrop = start.current !== null && hasDragged.current && list;
        finish();
        if (shouldDrop) onDrop(dropIndex(list, index, event.clientY));
      },
      onPointerCancel: finish,
    },
  };
}

type RouteStopProps = {
  tripId: string;
  stop: Stop;
  dates: StopDates;
  index: number;
  count: number;
  busy: boolean;
  onMove: (from: number, to: number) => void;
};

function RouteStop({ tripId, stop, dates, index, count, busy, onMove }: RouteStopProps) {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const { item, consumeDrag, handlers } = useDrag(index, (to) => onMove(index, to));
  const detail = `${formatRange(dates.arrival, dates.departure)}, ${plural(stop.instructions.length, 'instruction')}`;

  return (
    <div className="route__stop" ref={item} data-stop>
      <div className="route__board">
        <Link className="board-link" to={`/trips/${tripId}/stops/${stop.id}`}>
          <DestinationBoard name={stop.name} detail={detail} size="route" heading="h2" />
        </Link>
        <button
          type="button"
          className="icon-button route__handle"
          aria-label={`Move ${stop.name}`}
          aria-expanded={isMenuOpen}
          onClick={() => !consumeDrag() && setIsMenuOpen((open) => !open)}
          {...handlers}
        >
          <Icon name="handle" />
        </button>
      </div>
      {isMenuOpen && (
        <div className="route__moves">
          <button
            type="button"
            className="button button--secondary"
            aria-disabled={busy || index === 0}
            onClick={() => onMove(index, index - 1)}
          >
            Move up
          </button>
          <button
            type="button"
            className="button button--secondary"
            aria-disabled={busy || index === count - 1}
            onClick={() => onMove(index, index + 1)}
          >
            Move down
          </button>
        </div>
      )}
    </div>
  );
}

export function RouteLine({ trip, children }: { trip: Trip; children?: ReactNode }) {
  const { moveStop, busy, error, announcement } = useMoveStop(trip);
  const schedule = scheduleStops(trip.startDate, trip.stops);

  return (
    <div>
      <ol className="list route">
        {trip.stops.map((stop, index) => {
          const next = trip.stops[index + 1];
          const dates = schedule[index];
          if (!dates) return null;
          return (
            <li key={stop.id}>
              <RouteStop
                tripId={trip.id}
                stop={stop}
                dates={dates}
                index={index}
                count={trip.stops.length}
                busy={busy}
                onMove={moveStop}
              />
              {next && <TransportLink trip={trip} from={stop} to={next} departure={dates.departure} />}
            </li>
          );
        })}
      </ol>
      <SaveError error={error} />
      <p className="visually-hidden" aria-live="polite">
        {announcement}
      </p>
      {children}
    </div>
  );
}
