import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import { createError } from 'h3'

/** AI API 키 암호화 키: AI_KEY_ENCRYPTION_SECRET(권장) 또는 WORKER_TOKEN_PEPPER에서 파생. */
function getEncryptionKey(): Buffer {
  const secret = process.env.AI_KEY_ENCRYPTION_SECRET || process.env.WORKER_TOKEN_PEPPER
  if (!secret) {
    throw createError({ statusCode: 500, statusMessage: 'AI_KEY_ENCRYPTION_SECRET (or WORKER_TOKEN_PEPPER) is not configured' })
  }
  return createHash('sha256').update(secret).digest()
}

/** AES-256-GCM 암호화. 형식: v1:<iv b64>:<tag b64>:<ciphertext b64> */
export function encryptSecret(plain: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', getEncryptionKey(), iv)
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return `v1:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`
}

export function decryptSecret(payload: string): string {
  const parts = payload.split(':')
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw createError({ statusCode: 500, statusMessage: 'Unsupported encrypted secret format' })
  }
  const [, ivB64, tagB64, dataB64] = parts
  const decipher = createDecipheriv('aes-256-gcm', getEncryptionKey(), Buffer.from(ivB64!, 'base64'))
  decipher.setAuthTag(Buffer.from(tagB64!, 'base64'))
  return Buffer.concat([decipher.update(Buffer.from(dataB64!, 'base64')), decipher.final()]).toString('utf8')
}

/** API 응답에 보여줄 마스킹 힌트(끝 4자리). */
export function secretHint(plain: string): string {
  const cleaned = plain.trim()
  return cleaned.length <= 4 ? '****' : `…${cleaned.slice(-4)}`
}
