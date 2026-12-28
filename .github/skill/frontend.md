# Skill — 프론트엔드 (Nuxt 3)

상세: [`docs/frontend/frontend.md`](../../docs/frontend/frontend.md)

## 꼭 기억할 것

- 페이지: `/`(대시보드) · `/login` · `/auth/callback` · `/chat` · `/orchestrator` · `/workflows` · `/settings`.
- 내비게이션은 `components/AppHeader.vue`의 `links`에 추가.
- 상태는 `useAuth()`의 `user`(`useState('auth-user')`). 인증 API는 쿠키 기반이라 별도 토큰 처리 없음.
- 전역 가드 `middleware/auth.global.ts`: `/auth/callback` 통과 → `refresh()` → `/login` 처리 → 미인증 `/login`.
- 폴링: 대시보드 5초, 오케스트레이터 2초, 워크플로우 4초 (`setInterval` + `onBeforeUnmount` 정리).
- 스타일은 scoped CSS만. 상태 배지 클래스(`status-*`)와 시간 표기(`Asia/Seoul`, `ko-KR`) 관례를 따른다.
- 오류 메시지는 서버 `statusMessage`를 그대로 표시.
