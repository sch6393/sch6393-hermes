export default defineNuxtRouteMiddleware(async (to) => {
  // 매직링크 콜백 페이지는 세션이 생기기 전에 실행되어야 한다.
  if (to.path === '/auth/callback') {
    return
  }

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
