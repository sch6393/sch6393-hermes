# 프론트엔드 (Nuxt 3)

Nuxt 3 SSR 앱. UI 라이브러리 없이 **scoped CSS**만 사용하고, 인증 상태는 `useAuth`의 `useState`로 관리한다.

## 구조

```
app.vue                     <NuxtPage />
components/AppHeader.vue    상단바: 로고 · 내비(대시보드/채팅/오케스트레이터/워크플로우/설정) · 사용자 이메일/역할 · 로그아웃
composables/useAuth.ts      user 상태, refresh(), login(email,password), logout()
middleware/auth.global.ts   전역 인증 가드
pages/                      화면 (아래)
nuxt.config.ts              compatibilityDate 2026-01-01, devtools off, typescript strict
```

## 페이지

| 경로 | 파일 | 기능 |
|---|---|---|
| `/` | `pages/index.vue` | 대시보드: 시스템(health)·오버뷰·Worker 장치 목록(online/offline) · 작업 생성 폼(제목/executor/prompt) · 작업 목록(상태·시도·취소/재시도) · 작업 상세(Input/Result/Error + Events 타임라인). **5초 폴링** |
| `/login` | `pages/login.vue` | 이메일 입력 → `POST /api/auth/magic-link` → "매직링크를 보냈습니다" 안내(재시도 버튼) |
| `/auth/callback` | `pages/auth/callback.vue` | URL hash 토큰 추출 → `POST /api/auth/session`(30초 타임아웃) → `navigateTo('/')`. 실패 시 메시지 + `/login` 링크 |
| `/chat` | `pages/chat.vue` | 채팅: 세션 목록(새 대화·삭제) · 메시지 버블(provider/model 표시) · 모델 선택(내 Provider의 모델, `providerId::model`) · Enter 전송(Shift+Enter 줄바꿈) |
| `/orchestrator` | `pages/orchestrator.vue` | 자연어 요청 → `POST /api/orchestrator/run` → **2초 폴링**으로 `planning/dispatched` 추적 → 계획 요약·Task 표·최종 보고·최근 실행 목록 |
| `/workflows` | `pages/workflows.vue` | 워크플로우 생성(이름 + definition JSON) · 목록(단계·실행 버튼·최근 실행 3개/작업 상태) · 스케줄 생성(이름·cron·워크플로우)·토글·삭제. **4초 폴링** |
| `/settings` | `pages/settings.vue` | AI Provider 관리(템플릿 선택 → 이름·kind·baseUrl·apiKey·모델 저장/수정/삭제, 모델 기본 지정, 키는 끝 4자리만 표시) · 사용자 레이어 편집(이름·내용·켜기/끄기·수정·삭제) · Hermes 에이전트 카드(연결 상태·프로필·Provider 매핑·지금 동기화) · AI 사용량 요약과 최근 로그 |

- 새 페이지를 추가하려면 `components/AppHeader.vue`의 `links` 배열에 메뉴를 추가한다.
- 모든 인증 API 호출은 쿠키 기반이므로 별도 토큰 처리가 필요 없다(`useFetch`가 SSR에서 쿠키를 전달).

## 인증 (`useAuth` + 미들웨어)

- `useAuth()`: `user = useState<AuthUser|null>('auth-user')`, `refresh()`(`GET /api/auth/me`), `login(email,password)`(`POST /api/auth/login`), `logout()`(`POST /api/auth/logout`).
- `middleware/auth.global.ts`:
  1. `to.path === '/auth/callback'` → 통과 (세션 생성 전에 실행되어야 함)
  2. `refresh()` 호출
  3. `/login` → 로그인 상태면 `/`로
  4. 그 외 → 미인증이면 `/login`으로

## 상태 표시 규칙

- 상태 배지: `succeeded`/`completed`(초록), `failed`(빨강), `running`/`leased`/`dispatched`/`planning`/`pending`(파랑), `retry`(노랑), `cancelled`(회색).
- 시간은 `Asia/Seoul` 기준 `toLocaleString('ko-KR')`.
- 오류 메시지는 h3 응답의 `statusMessage`를 그대로 표시.

## 관련 문서

- [프로젝트 구조](../architecture/project-structure.md) · [API 엔드포인트](../backend/api-endpoints.md)
- [로그인/인증](../auth/login-auth.md) · [AI Provider](../backend/ai-provider.md) · [채팅 세션 · 사용자 레이어](../backend/chat-layers.md)
- [Orchestrator](../backend/orchestrator.md) · [Workflow/Scheduler](../backend/workflow-scheduler.md)
