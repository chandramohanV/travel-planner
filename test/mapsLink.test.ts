// Which pasted links may be opened.
import { describe, expect, it } from 'vitest';
import { isGoogleMapsUrl } from '../shared/mapsLink';

describe('isGoogleMapsUrl', () => {
  it.each([
    'https://maps.app.goo.gl/abc123',
    'https://goo.gl/maps/abc',
    'https://maps.google.com/?q=Rome',
    'https://google.com/maps/place/Rome',
    'https://www.google.com/maps',
    ...['nl', 'be', 'de', 'fr', 'it', 'es', 'pt', 'at', 'ch', 'co.uk', 'ie', 'co.in'].map(
      (country) => `https://www.google.${country}/maps/place/x`,
    ),
  ])('accepts %s', (url) => {
    expect(isGoogleMapsUrl(url)).toBe(true);
  });

  it.each([
    'http://maps.google.com/',
    'https://google.com.evil.com/maps',
    'https://maps.google.com.evil.com/',
    'https://www.google.evil/maps',
    'https://evilgoogle.com/maps',
    'https://goo.gl/abc',
    'https://www.google.com/url?q=https://evil.com',
    'https://www.google.com/mapsevil',
    'https://user:pass@maps.google.com/',
    'https://maps.google.com@evil.com/',
    'https://maps.google.com:8443/',
    'javascript:alert(1)',
    'not a link',
    '',
  ])('rejects %s', (url) => {
    expect(isGoogleMapsUrl(url)).toBe(false);
  });
});
