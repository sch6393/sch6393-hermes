<script setup lang="ts">
const { user, logout } = useAuth()
const route = useRoute()

const links = [
  { to: '/', label: '대시보드' },
  { to: '/chat', label: '채팅' },
  { to: '/orchestrator', label: '오케스트레이터' },
  { to: '/workflows', label: '워크플로우' },
  { to: '/settings', label: '설정' },
]

async function onLogout() {
  await logout()
  await navigateTo('/login')
}
</script>

<template>
  <header class="topbar">
    <div class="brand">
      <h1>AI Hub</h1>
      <span class="muted small">Hermes 기반</span>
    </div>
    <nav class="nav">
      <NuxtLink
        v-for="link in links"
        :key="link.to"
        :to="link.to"
        class="nav-link"
        :class="{ active: route.path === link.to }"
      >
        {{ link.label }}
      </NuxtLink>
    </nav>
    <div v-if="user" class="user">
      <span>{{ user.email }}</span>
      <span class="role">{{ user.role }}</span>
      <button class="ghost" @click="onLogout">
        로그아웃
      </button>
    </div>
  </header>
</template>

<style scoped>
.topbar {
  display: flex;
  align-items: center;
  gap: 1.5rem;
  padding: 0.75rem 2rem;
  background: #fff;
  border-bottom: 1px solid #e5e7eb;
  font-family: system-ui, sans-serif;
}

.brand {
  display: flex;
  align-items: baseline;
  gap: 0.5rem;
}

.brand h1 {
  margin: 0;
  font-size: 1.15rem;
  color: #1f2937;
}

.muted {
  color: #6b7280;
}

.small {
  font-size: 0.75rem;
}

.nav {
  display: flex;
  gap: 0.25rem;
  flex: 1;
}

.nav-link {
  padding: 0.35rem 0.7rem;
  border-radius: 6px;
  color: #374151;
  text-decoration: none;
  font-size: 0.9rem;
}

.nav-link:hover {
  background: #f3f4f6;
}

.nav-link.active {
  background: #111827;
  color: #fff;
}

.user {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  font-size: 0.88rem;
  color: #1f2937;
}

.role {
  padding: 0.1rem 0.45rem;
  border-radius: 999px;
  background: #e5e7eb;
  font-size: 0.75rem;
}

.ghost {
  padding: 0.3rem 0.7rem;
  border: 1px solid #d1d5db;
  background: #fff;
  border-radius: 6px;
  cursor: pointer;
  font-size: 0.85rem;
}
</style>
