const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function encode4(val: number): string {
  let out = '';
  let v = val >>> 0;
  for (let i = 0; i < 4; i++) {
    out = ALPHABET[v & 31] + out;
    v >>>= 5;
  }
  return out;
}

export function generateUniversalId(uid: string): string {
  const clean = uid.trim();
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch + (i << 3);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `ALS-${encode4(h1)}-${encode4(h2)}`;
}
