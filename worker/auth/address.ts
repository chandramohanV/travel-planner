// Which addresses count as the same guesser.
const GROUPS = 8;
/** One IPv6 customer usually holds a whole /64, so only its first four groups identify them. */
const PREFIX_GROUPS = 4;
const IPV4_MAPPED_PREFIX = '0,0,0,0,0,ffff';

function ipv4ToGroups(address: string): number[] {
  const [a = 0, b = 0, c = 0, d = 0] = address.split('.').map(Number);
  return [a * 256 + b, c * 256 + d];
}

function parseGroups(part: string): number[] {
  if (!part) return [];
  return part
    .split(':')
    .flatMap((group) => (group.includes('.') ? ipv4ToGroups(group) : [parseInt(group, 16)]));
}

/** The eight groups of an IPv6 address, with `::` filled in. */
function expandIpv6(address: string): number[] {
  const [head = '', tail] = address.split('::');
  const start = parseGroups(head);
  if (tail === undefined) return start;
  const end = parseGroups(tail);
  return [...start, ...Array<number>(GROUPS - start.length - end.length).fill(0), ...end];
}

export function rateLimitKey(address: string): string {
  if (!address.includes(':')) return address;
  const groups = expandIpv6(address);
  if (
    groups
      .slice(0, 6)
      .map((group) => group.toString(16))
      .join() === IPV4_MAPPED_PREFIX
  ) {
    return groups
      .slice(6)
      .flatMap((group) => [group >> 8, group & 0xff])
      .join('.');
  }
  return `${groups
    .slice(0, PREFIX_GROUPS)
    .map((group) => group.toString(16))
    .join(':')}::/64`;
}
