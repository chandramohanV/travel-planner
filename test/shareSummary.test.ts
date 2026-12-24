// The wording about guests, and reading a guest link's address.
import { describe, expect, it } from 'vitest';
import { guestKeyFromPath, guestLinkUrl, isGuestPath, tokenFromHash } from '../shared/guestLink';
import type { ShareLink } from '../shared/share';
import { closedLinksSummary, guestsWhoAdded, listInWords, sharingSummary } from '../shared/shareSummary';
import type { Trip } from '../shared/trip';

function link(guestName: string, role: ShareLink['role'], status: ShareLink['status'] = 'open'): ShareLink {
  return { id: guestName, tripId: 't', createdAt: '2027-01-01T00:00:00Z', guestName, role, status };
}

describe('sharing summary', () => {
  it('names everyone with an open link and the last day', () => {
    const links = [link('Anna', 'edit'), link('Tom', 'view'), link('Bo', 'view', 'stopped')];
    expect(sharingSummary(links, '2027-04-18')).toBe('Anna can edit, Tom can view, until 18 April');
  });

  it('says nothing when no link is open', () => {
    expect(sharingSummary([link('Anna', 'edit', 'ended')], '2027-04-18')).toBeNull();
    expect(sharingSummary([], '2027-04-18')).toBeNull();
  });

  it.each([
    [[link('Anna', 'edit')], 'The link is closed', 'Anna can no longer open it'],
    [
      [link('Anna', 'edit'), link('Tom', 'view')],
      'Both links are closed',
      'Anna and Tom can no longer open it',
    ],
  ])('describes closed links', (links, title, detail) => {
    expect(closedLinksSummary(links)).toEqual({ title, detail });
  });

  it('has no closed links to describe when the trip was never shared', () => {
    expect(closedLinksSummary([])).toBeNull();
  });

  it('joins names in words', () => {
    expect(listInWords(['Anna', 'Tom', 'Bo'])).toBe('Anna, Tom and Bo');
    expect(listInWords([])).toBe('');
  });

  it('lists each guest who added something once', () => {
    const stops = [
      { addedBy: null, instructions: [{ addedBy: 'Anna' }, { addedBy: null }] },
      { addedBy: 'Anna', instructions: [] },
    ] as unknown as Trip['stops'];
    expect(guestsWhoAdded({ stops })).toEqual(['Anna']);
  });
});

describe('guest link address', () => {
  const token = 'a'.repeat(43);

  it('keeps the token in the fragment', () => {
    const url = new URL(guestLinkUrl('https://example.test', token));
    expect(url.pathname).toBe('/g');
    expect(tokenFromHash(url.hash)).toBe(token);
  });

  it('refuses anything that is not a token', () => {
    expect(tokenFromHash('#short')).toBeNull();
    expect(tokenFromHash(`#${'a'.repeat(42)}\n`)).toBeNull();
  });

  it('tells guest addresses from the owner’s', () => {
    expect(isGuestPath('/g')).toBe(true);
    expect(isGuestPath('/g/0123456789abcdef/today')).toBe(true);
    expect(isGuestPath('/gallery')).toBe(false);
    expect(guestKeyFromPath('/g/0123456789abcdef/today')).toBe('0123456789abcdef');
    expect(guestKeyFromPath('/g/../trips')).toBeNull();
  });
});
