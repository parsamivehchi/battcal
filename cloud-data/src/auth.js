// Constant-time bearer check. Hash both sides so a length mismatch does not
// short-circuit, then compare with timingSafeEqual.

const encoder = new TextEncoder();

export async function bearerMatches(header, expected) {
  if (!expected) return false;
  const raw = String(header || '');
  const m = raw.match(/^Bearer\s+(\S+)\s*$/i);
  if (!m) return false;
  const [providedHash, expectedHash] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(m[1])),
    crypto.subtle.digest('SHA-256', encoder.encode(expected)),
  ]);
  // Workers expose timingSafeEqual; Node's unit-test SubtleCrypto does not.
  if (typeof crypto.subtle.timingSafeEqual === 'function') {
    return crypto.subtle.timingSafeEqual(providedHash, expectedHash);
  }
  const a = new Uint8Array(providedHash);
  const b = new Uint8Array(expectedHash);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}
