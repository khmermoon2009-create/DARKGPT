import crypto from 'node:crypto';
import path from 'node:path';

/**
 * Cryptographic & security utility module for DarkRed Terminal.
 * Handles scrypt password hashing, HMAC-SHA256 session tokens,
 * AES-256-GCM at-rest secret encryption, RFC 6238 TOTP 2FA,
 * SSRF URL validation, and confined filesystem path resolution.
 */

// Ephemeral fallback if SESSION_SECRET is unset; read strictly from server env
const RUNTIME_SIGNING_KEY =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

// Derive a stable 32-byte key for AES-256-GCM at-rest encryption
const DATA_ENCRYPTION_KEY = crypto
  .createHash('sha256')
  .update(process.env.DARKRED_MASTER_KEY || RUNTIME_SIGNING_KEY)
  .digest();

/**
 * Hashes a user password with a random 16-byte salt using Node's scrypt KDF.
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

/**
 * Verifies a password against a stored scrypt salt:hash string in constant time.
 */
export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export interface SessionPayload {
  uid: string;
  email: string;
  role: string;
  iat: number;
  exp: number | null;
  noExpiry?: boolean;
}

/**
 * Issues a signed Bearer session token.
 * Short-lived (10m) for pending 2FA challenges; perpetual (no expiration) for authenticated operator sessions.
 */
export function signSessionToken(payload: Omit<SessionPayload, 'iat' | 'exp' | 'noExpiry'>): string {
  const now = Math.floor(Date.now() / 1000);
  const isChallenge = payload.role.startsWith('2fa_pending:');
  const fullPayload: SessionPayload = {
    ...payload,
    iat: now,
    exp: isChallenge ? now + 60 * 10 : null,
    noExpiry: !isChallenge,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', RUNTIME_SIGNING_KEY)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

/**
 * Verifies an HMAC-SHA256 Bearer token and checks expiration when applicable.
 */
export function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', RUNTIME_SIGNING_KEY)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!decoded.uid) return null;
    if (decoded.noExpiry === true && decoded.exp === null && !String(decoded.role || '').startsWith('2fa_pending:')) {
      return decoded;
    }
    if (typeof decoded.exp !== 'number') return null;
    if (decoded.exp < Math.floor(Date.now() / 1000)) return null;
    return decoded;
  } catch {
    return null;
  }
}

/**
 * Encrypts sensitive strings (OAuth tokens, env secrets, TOTP secrets) using AES-256-GCM.
 */
export function encryptSecret(plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', DATA_ENCRYPTION_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

/**
 * Decrypts AES-256-GCM encrypted strings.
 */
export function decryptSecret(ciphertext: string): string {
  const parts = ciphertext.split(':');
  if (parts.length !== 3) throw new Error('Malformed encrypted payload');
  const [ivHex, tagHex, dataHex] = parts;
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    DATA_ENCRYPTION_KEY,
    Buffer.from(ivHex, 'hex')
  );
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

// ============================================================================
// RFC 6238 TOTP Two-Factor Authentication
// ============================================================================

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function generateTotpSecret(byteLength = 20): string {
  const bytes = crypto.randomBytes(byteLength);
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function decodeBase32(input: string): Buffer {
  const cleaned = input.toUpperCase().replace(/=+$/, '').replace(/\s+/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(char);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function computeHotp(secretBase32: string, counter: number): string {
  const key = decodeBase32(secretBase32);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, '0');
}

/**
 * Verifies a 6-digit TOTP token within +/- 1 30-second window.
 */
export function verifyTotpCode(secretBase32: string, code: string, window = 1): boolean {
  const normalized = code.trim();
  if (!/^\d{6}$/.test(normalized)) return false;
  const currentCounter = Math.floor(Date.now() / 1000 / 30);
  const codeBuf = Buffer.from(normalized);

  for (let delta = -window; delta <= window; delta++) {
    const expected = computeHotp(secretBase32, currentCounter + delta);
    const expectedBuf = Buffer.from(expected);
    if (crypto.timingSafeEqual(codeBuf, expectedBuf)) {
      return true;
    }
  }
  return false;
}

export function buildOtpAuthUri(email: string, issuer: string, secretBase32: string): string {
  const label = encodeURIComponent(`${issuer}:${email}`);
  const params = new URLSearchParams({
    secret: secretBase32,
    issuer,
    algorithm: 'SHA1',
    digits: '6',
    period: '30',
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

export function generateBackupCodes(count = 6): string[] {
  const codes: string[] = [];
  for (let i = 0; i < count; i++) {
    const raw = crypto.randomBytes(4).toString('hex').toUpperCase();
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4, 8)}`);
  }
  return codes;
}

export function hashBackupCode(code: string): string {
  return crypto.createHash('sha256').update(code.trim().toUpperCase()).digest('hex');
}

// ============================================================================
// Path Confinement & SSRF Protections
// ============================================================================

/**
 * Ensures any extracted or requested file path remains strictly inside baseDir.
 */
export function resolveConfinedPath(baseDir: string, untrustedRelPath: string): string | null {
  const cleanRel = untrustedRelPath.replace(/^[/\\]+/, '');
  if (!cleanRel || cleanRel.includes('\0')) return null;
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, cleanRel);
  if (resolvedTarget === resolvedBase) return resolvedTarget;
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    return null;
  }
  return resolvedTarget;
}

const ALLOWED_GIT_HOSTS = new Set([
  'github.com',
  'api.github.com',
  'codeload.github.com',
  'gitlab.com',
]);

/**
 * Validates outbound repository inspection URLs against allowlisted Git hosts
 * and rejects private/loopback/link-local addresses.
 */
export function validateGitApiUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return null;
    }
    if (!ALLOWED_GIT_HOSTS.has(host)) return null;
    return parsed;
  } catch {
    return null;
  }
}
