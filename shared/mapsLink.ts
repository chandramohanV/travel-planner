// Decides whether a pasted link is a Google Maps link the app may open.
export const NOT_A_MAPS_LINK =
  'This is not a Google Maps link. Copy the link from Google Maps and paste it again.';

const HOSTS_FOR_ANY_PATH = new Set(['maps.app.goo.gl', 'maps.google.com']);
/** Country addresses are listed one by one: `google.` as a prefix would also match hosts Google does not own. */
const HOSTS_FOR_MAPS_PATH = new Set([
  'goo.gl',
  'google.com',
  'www.google.com',
  'www.google.nl',
  'www.google.be',
  'www.google.de',
  'www.google.fr',
  'www.google.it',
  'www.google.es',
  'www.google.pt',
  'www.google.at',
  'www.google.ch',
  'www.google.co.uk',
  'www.google.ie',
  'www.google.co.in',
]);

export function isGoogleMapsUrl(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const { protocol, hostname, pathname, port, username, password } = new URL(value);
  if (protocol !== 'https:' || port || username || password) return false;
  if (HOSTS_FOR_ANY_PATH.has(hostname)) return true;
  return HOSTS_FOR_MAPS_PATH.has(hostname) && (pathname === '/maps' || pathname.startsWith('/maps/'));
}
