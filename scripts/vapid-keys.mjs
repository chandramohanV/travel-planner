// Prints a new Web Push (VAPID) key pair as JSON. Keep the private key out of Git.
import { webcrypto } from 'node:crypto';
import { Buffer } from 'node:buffer';
import process from 'node:process';

const { publicKey, privateKey } = await webcrypto.subtle.generateKey(
  { name: 'ECDSA', namedCurve: 'P-256' },
  true,
  ['sign', 'verify'],
);
const point = await webcrypto.subtle.exportKey('raw', publicKey);
const { d } = await webcrypto.subtle.exportKey('jwk', privateKey);
process.stdout.write(
  `${JSON.stringify({ publicKey: Buffer.from(point).toString('base64url'), privateKey: d })}\n`,
);
