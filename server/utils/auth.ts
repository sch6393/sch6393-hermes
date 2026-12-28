import type { H3Event } from 'h3'
import type { Session, User as SupabaseUser } from '@supabase/supabase-js'
import type { User } from '@prisma/client'
import { createError, deleteCookie, getCookie, getHeader, setCookie } from 'h3'

export const ACCESS_COOKIE = 'sb-access-token'
export const REFRESH_COOKIE = 'sb-refresh-token'

function isProduction() {
  return process.env.NODE_ENV === 'production'
}

export function setAuthCookies(
  event: H3Event,
  session: Pick<Session, 'access_token' | 'refresh_token'> & { expires_in?: number },
) {
  setCookie(event, ACCESS_COOKIE, session.access_token, {
    httpOnly: true,
    secure: isProduction(),
    sameSite: 'lax',
    path: '/',
    maxAge: session.expires_in ?? 3600,
  })
  setCookie(event, REFRESH_COOKIE, session.refresh_token, {
    httpOnly: true,
    secure: isProduction(),
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  })
}

export function clearAuthCookies(event: H3Event) {
  deleteCookie(event, ACCESS_COOKIE, { path: '/' })
  deleteCookie(event, REFRESH_COOKIE, { path: '/' })
}

export function getRefreshToken(event: H3Event): string | null {
  return getCookie(event, REFRESH_COOKIE) ?? null
}

function getAccessToken(event: H3Event): string | null {
  const header = getHeader(event, 'authorization')
  if (header?.startsWith('Bearer ')) return header.slice(7)
  return getCookie(event, ACCESS_COOKIE) ?? null
}

export type PublicUser = Pick<User, 'id' | 'email' | 'name' | 'role'>

export function toPublicUser(user: User): PublicUser {
  return { id: user.id, email: user.email, name: user.name, role: user.role }
}

export async function syncUser(authUser: SupabaseUser): Promise<User> {
  const email = authUser.email ?? `${authUser.id}@users.local`
  const name = (authUser.user_metadata?.name ?? authUser.user_metadata?.full_name ?? null) as string | null

  // 단일 쿼리 upsert: 첫 사용자는 admin, 이후는 member (원격 DB 왕복 최소화).
  const rows = await prisma.$queryRaw<User[]>`
    INSERT INTO users (id, email, name, role, created_at, updated_at)
    VALUES (
      ${authUser.id}::uuid,
      ${email},
      ${name},
      CASE WHEN (SELECT count(*) FROM users) = 0 THEN 'admin' ELSE 'member' END,
      now(),
      now()
    )
    ON CONFLICT (id) DO UPDATE SET
      email = EXCLUDED.email,
      name = COALESCE(${name}::text, users.name),
      updated_at = now()
    RETURNING id, email, name, role, created_at AS "createdAt", updated_at AS "updatedAt"
  `

  return rows[0]!
}

export async function requireUser(event: H3Event): Promise<User> {
  const token = getAccessToken(event)
  if (!token) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  }

  const { data, error } = await getSupabaseAuth().auth.getUser(token)
  if (error || !data.user) {
    throw createError({ statusCode: 401, statusMessage: 'Invalid or expired session' })
  }

  return syncUser(data.user)
}

export function requireAdmin(user: User) {
  if (user.role !== 'admin') {
    throw createError({ statusCode: 403, statusMessage: 'Admin role required' })
  }
}
