import crypto from 'node:crypto';
import { env } from '../config/env.js';

const key = Buffer.from(env.ENCRYPTION_KEY, 'hex');

/** AES-256-GCM 암호화 (FR-017). 결과: iv.tag.cipher (base64) */
export function encrypt(plain: string): string {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString('base64')).join('.');
}
export function decrypt(token: string): string {
  const [iv, tag, enc] = token.split('.').map((s) => Buffer.from(s, 'base64'));
  const d = crypto.createDecipheriv('aes-256-gcm', key, iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString('utf8');
}
export function emailHash(email: string): string {
  return crypto.createHmac('sha256', key).update(email.trim().toLowerCase()).digest('hex');
}
/** C7 마스킹: 도메인 최상위만 노출 */
export function maskEmail(email: string): string {
  const tld = email.split('.').pop();
  return `***@***.${tld}`;
}
