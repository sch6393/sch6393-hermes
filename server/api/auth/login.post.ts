import { createError, readBody } from 'h3'

export default defineEventHandler(async (event) => {
  const body = await readBody(event)
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
  const password = typeof body?.password === 'string' ? body.password : ''

  if (!email || !email.includes('@') || !password) {
    throw createError({ statusCode: 400, statusMessage: 'Email and password are required' })
  }

  const { data, error } = await getSupabaseAuth().auth.signInWithPassword({ email, password })

  if (error || !data.session || !data.user) {
    throw createError({ statusCode: 401, statusMessage: 'Invalid email or password' })
  }

  setAuthCookies(event, data.session)
  const user = await syncUser(data.user)

  return { user: toPublicUser(user) }
})
