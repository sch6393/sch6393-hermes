export default defineNuxtRouteMiddleware(async (to) => {
  const { user, refresh } = useAuth()
  await refresh()

  if (to.path === '/login') {
    if (user.value) return navigateTo('/')
    return
  }

  if (!user.value) {
    return navigateTo('/login')
  }
})
