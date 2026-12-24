// Starts the React app.
import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { isGuestPath, tokenFromHash } from '../../shared/guestLink';
import { App } from './App';
import { GuestApp } from './guest/GuestApp';
import { openGuestIdentity } from './guest/identity';
import './styles/fonts.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';
import './styles/screens.css';

// Only the build has a service worker; during development nothing is cached.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register('/sw.js');
}

const root = document.getElementById('root');
if (!root) throw new Error('index.html has no #root element.');

const app = createRoot(root);
const draw = (content: ReactNode) => app.render(<StrictMode>{content}</StrictMode>);

if (isGuestPath(window.location.pathname)) {
  // Another link pasted over this one changes only the fragment, which does not load the page by itself.
  window.addEventListener('hashchange', () => {
    if (tokenFromHash(window.location.hash)) window.location.reload();
  });
  void openGuestIdentity(window.location).then((identity) => draw(<GuestApp identity={identity} />));
} else {
  draw(<App />);
}
