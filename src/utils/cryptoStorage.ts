import CryptoJS from 'crypto-js';

/**
 * Client-side AES-256 encryption helpers for sensitive localStorage state
 * and exported Google Drive JSON backups, with 100% transparent backward
 * compatibility for legacy unencrypted JSON data.
 */

const ENVELOPE_FORMAT = 'concert-seat-aes-v1';

// Obfuscated key derivation fragments (combined at runtime with SHA-256)
const KEY_PARTS = [
  'v1p-st4nd4rd',
  'c0nc3rt-s34t',
  'b00k1ng-v4ult',
  '2026-th-s3cur3',
];
const KEY_SALT = 'c0nc3rt::aes256::salt::9f3a';

let cachedDerivedKey: string | null = null;

function getEncryptionKey(): string {
  if (cachedDerivedKey) return cachedDerivedKey;
  const rawMaterial = KEY_PARTS.join('::');
  cachedDerivedKey = CryptoJS.SHA256(`${rawMaterial}#${KEY_SALT}`).toString(CryptoJS.enc.Hex);
  return cachedDerivedKey;
}

export interface EncryptedJsonEnvelope {
  __encrypted: true;
  format: typeof ENVELOPE_FORMAT;
  v: 1;
  alg: 'AES-256';
  updatedAt: string;
  payload: string;
}

export function isEncryptedEnvelope(value: unknown): value is EncryptedJsonEnvelope {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const obj = value as Record<string, unknown>;
  return (
    obj.__encrypted === true &&
    typeof obj.payload === 'string' &&
    obj.payload.length > 0
  );
}

/**
 * Encrypts any JSON-serializable object into an AES-encrypted envelope object.
 */
export function encryptToEnvelope(data: unknown): EncryptedJsonEnvelope {
  const plaintext = JSON.stringify(data);
  const cipher = CryptoJS.AES.encrypt(plaintext, getEncryptionKey()).toString();
  return {
    __encrypted: true,
    format: ENVELOPE_FORMAT,
    v: 1,
    alg: 'AES-256',
    updatedAt: new Date().toISOString(),
    payload: cipher,
  };
}

/**
 * Encrypts a JSON-serializable object into a JSON string envelope suitable
 * for localStorage or Google Drive .json backup uploads.
 */
export function encryptJsonPayload(data: unknown): string {
  return JSON.stringify(encryptToEnvelope(data));
}

/**
 * Decrypts either:
 * - An EncryptedJsonEnvelope object (or JSON string containing one)
 * - Or passes through legacy unencrypted JSON objects/strings untouched for 100% backward compatibility.
 */
export function decryptJsonPayload<T = unknown>(
  rawInput: unknown
): { data: T; wasEncrypted: boolean } {
  let parsed: unknown = rawInput;

  if (typeof rawInput === 'string') {
    const trimmed = rawInput.trim();
    if (!trimmed) {
      throw new Error('ข้อมูลว่างเปล่า ไม่สามารถถอดรหัสได้');
    }
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      // Fallback: handle raw AES ciphertext string if stored directly
      try {
        const bytes = CryptoJS.AES.decrypt(trimmed, getEncryptionKey());
        const decoded = bytes.toString(CryptoJS.enc.Utf8);
        if (decoded) {
          return { data: JSON.parse(decoded) as T, wasEncrypted: true };
        }
      } catch {
        // fall through to throw
      }
      throw new Error('รูปแบบข้อมูล JSON ไม่ถูกต้องหรือไม่สามารถถอดรหัสได้');
    }
  }

  if (isEncryptedEnvelope(parsed)) {
    try {
      const bytes = CryptoJS.AES.decrypt(parsed.payload, getEncryptionKey());
      const decoded = bytes.toString(CryptoJS.enc.Utf8);
      if (!decoded) {
        throw new Error('Decrypted payload is empty');
      }
      return {
        data: JSON.parse(decoded) as T,
        wasEncrypted: true,
      };
    } catch {
      throw new Error(
        'ไม่สามารถถอดรหัสข้อมูลได้ (ข้อมูลอาจเสียหายหรือถูกเข้ารหัสด้วยคีย์อื่น)'
      );
    }
  }

  return {
    data: parsed as T,
    wasEncrypted: false,
  };
}

/**
 * Encrypts and stores any value in localStorage under the given key.
 */
export function setEncryptedStorageItem(key: string, value: unknown): void {
  const serialized = encryptJsonPayload(value);
  localStorage.setItem(key, serialized);
}

/**
 * Reads a value from localStorage, transparently decrypting encrypted envelopes
 * OR seamlessly reading legacy unencrypted JSON/plain strings for zero data loss.
 */
export function getEncryptedStorageItem<T = unknown>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null || raw === '') return null;

    const trimmed = raw.trim();
    if (!trimmed || trimmed === 'null' || trimmed === 'undefined' || trimmed === 'NaN') {
      return null;
    }

    // Fast path for legacy plain-string identifiers (e.g., activeConcertId saved before encryption)
    if (
      !trimmed.startsWith('{') &&
      !trimmed.startsWith('[') &&
      !trimmed.startsWith('"') &&
      !trimmed.startsWith('U2FsdGVkX1')
    ) {
      // Reject boolean/numeric/corrupted-delimiter primitives that cannot be legacy IDs
      if (trimmed === 'true' || trimmed === 'false' || /[\r\n]/.test(trimmed)) {
        return null;
      }
      return trimmed as unknown as T;
    }

    const { data } = decryptJsonPayload<T>(trimmed);
    return data ?? null;
  } catch (err) {
    console.error(`Failed to read/decrypt localStorage key "${key}":`, err);
    return null;
  }
}
