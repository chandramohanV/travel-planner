// The frame of every screen: header, content and the bar at the bottom. It sets the title and moves focus.
import { useEffect, useRef, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Icon } from './Icon';

const APP_NAME = 'Travel planner';

type PageProps = { title: string; header?: ReactNode; footer?: ReactNode; children: ReactNode };

export function Page({ title, header, footer, children }: PageProps) {
  const main = useRef<HTMLElement>(null);

  useEffect(() => {
    const previous = document.title;
    document.title = `${title} - ${APP_NAME}`;
    // Sign-in can cover a screen for a while; the screen's own title comes back after it.
    return () => {
      document.title = previous;
    };
  }, [title]);

  useEffect(() => {
    window.scrollTo(0, 0);
    main.current?.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
  }, []);

  return (
    <div className="page">
      {header && <header className="page__header">{header}</header>}
      <main className="page__main" ref={main}>
        {children}
      </main>
      {footer}
    </div>
  );
}

export function PageTitle({ children, isLarge }: { children: ReactNode; isLarge?: boolean }) {
  return (
    <h1 className={isLarge ? 'page-title page-title--large' : 'page-title'} tabIndex={-1}>
      {children}
    </h1>
  );
}

export function BackLink({ to, label }: { to: string; label: string }) {
  return (
    <Link className="header-link header-link--back" to={to}>
      <Icon name="back" />
      <span>{label}</span>
    </Link>
  );
}
