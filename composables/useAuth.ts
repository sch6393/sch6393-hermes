export interface AuthUser {
  id: string
  email: string
  name: string | null
  role: string
}

export function useAuth() {
  const user = useState<AuthUser | null>('auth-user', () => null)

  async function refresh(): Promise<AuthUser | null> {
    try {
      const response = await $fetch<{ user: AuthUser }>('/api/auth/me', {
        headers: useRequestHeaders(['cookie']),
      })
      user.value = response.user
    }
    catch {
      user.value = null
    }
    return user.value
  }

  async function login(email: string, password: string): Promise<AuthUser> {
    const response = await $fetch<{ user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: { email, password },
    })
    user.value = response.user
    return response.user
  }

  async function logout() {
    await $fetch('/api/auth/logout', { method: 'POST' })
    user.value = null
  }

  return { user, refresh, login, logout }
}
