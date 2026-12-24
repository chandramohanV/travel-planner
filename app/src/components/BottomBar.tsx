// The main navigation at the bottom of the screen.
import type { ReactNode } from 'react';
import { NavLink } from 'react-router';
import { Icon } from './Icon';

export function BottomBar({ isTripsSection = true }: { isTripsSection?: boolean }) {
  return (
    <nav className="bar bar--nav" aria-label="Main">
      <NavLink className={`bar__item${isTripsSection ? ' bar__item--here' : ''}`} to="/" end>
        <Icon name="trips" />
        <span>Trips</span>
      </NavLink>
      <NavLink className="bar__item" to="/new">
        <Icon name="plus" />
        <span>New trip</span>
      </NavLink>
      <NavLink className="bar__item" to="/today">
        <Icon name="clock" />
        <span>Today</span>
      </NavLink>
    </nav>
  );
}

export function ActionBar({ children }: { children: ReactNode }) {
  return <footer className="bar bar--action">{children}</footer>;
}
