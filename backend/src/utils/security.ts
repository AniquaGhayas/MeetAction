import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { config } from '../config';

// 32-byte master encryption key derived via SHA-256 from TOKEN_ENCRYPTION_KEY / ENCRYPTION_KEY
const MASTER_KEY = crypto
  .createHash('sha256')
  .update(config.encryptionKey || 'meetaction-secret-encryption-master-key')
  .digest();

const BCRYPT_SALT_ROUNDS = 10;

/**
 * AES-256-GCM Encryption for sensitive tokens at rest (FR27)
 * Output format: iv:ciphertext:authTag (all hex)
 */
export function encryptToken(plaintext: string): string {
  if (!plaintext) return '';
  const iv = crypto.randomBytes(12); // 96-bit IV recommended for GCM
  const cipher = crypto.createCipheriv('aes-256-gcm', MASTER_KEY, iv);

  let encrypted = cipher.update(plaintext, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const authTag = cipher.getAuthTag().toString('hex');

  return `${iv.toString('hex')}:${encrypted}:${authTag}`;
}

/**
 * AES-256-GCM Decryption for tokens
 */
export function decryptToken(encryptedString: string): string {
  if (!encryptedString) return '';
  const parts = encryptedString.split(':');
  if (parts.length !== 3) {
    // Unencrypted legacy value fallback
    return encryptedString;
  }

  try {
    const [ivHex, cipherHex, authTagHex] = parts;
    const iv = Buffer.from(ivHex, 'hex');
    const authTag = Buffer.from(authTagHex, 'hex');

    const decipher = crypto.createDecipheriv('aes-256-gcm', MASTER_KEY, iv);
    decipher.setAuthTag(authTag);

    let decrypted = decipher.update(cipherHex, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  } catch (err) {
    console.warn('[Security] Failed to decrypt token, returning raw fallback:', err);
    return encryptedString;
  }
}

/**
 * Bcrypt password hashing
 */
export function hashPassword(password: string): string {
  return bcrypt.hashSync(password, BCRYPT_SALT_ROUNDS);
}

/**
 * Bcrypt password verification
 */
export function verifyPassword(password: string, storedHash: string): boolean {
  if (!password || !storedHash) return false;
  return bcrypt.compareSync(password, storedHash);
}

/**
 * Sign a JSON Web Token (JWT)
 */
export function signJwt(payload: Record<string, any>, expiresInSeconds: number = 7 * 24 * 3600): string {
  return jwt.sign(payload, config.jwtSecret || 'meetaction-default-jwt-secret-key-32ch', {
    expiresIn: expiresInSeconds,
  });
}

/**
 * Verify and decode a JSON Web Token (JWT)
 */
export function verifyJwt<T = any>(token: string): T | null {
  if (!token) return null;
  try {
    return jwt.verify(token, config.jwtSecret || 'meetaction-default-jwt-secret-key-32ch') as T;
  } catch {
    return null;
  }
}
