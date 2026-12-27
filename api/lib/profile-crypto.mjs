import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

function encryptionKey() {
  const value = process.env.PROFILE_ENCRYPTION_KEY?.trim();
  if (!value) throw new Error('Profile encryption is not configured.');
  const key = Buffer.from(value, 'base64');
  if (key.length !== 32) throw new Error('PROFILE_ENCRYPTION_KEY must be a base64-encoded 32-byte key.');
  return key;
}

export function encryptTaxId(plaintext) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString('base64url')}:${tag.toString('base64url')}:${ciphertext.toString('base64url')}`;
}

export function decryptTaxId(envelope) {
  const [marker, version, ivText, tagText, ciphertextText, extra] = String(envelope || '').split(':');
  if (marker !== 'enc' || version !== 'v1' || !ivText || !tagText || !ciphertextText || extra !== undefined) {
    throw new Error('Stored tax ID is not in the supported encrypted format.');
  }
  const iv = Buffer.from(ivText, 'base64url');
  const tag = Buffer.from(tagText, 'base64url');
  const ciphertext = Buffer.from(ciphertextText, 'base64url');
  if (iv.length !== 12 || tag.length !== 16 || ciphertext.length === 0) {
    throw new Error('Stored tax ID envelope is invalid.');
  }
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}
