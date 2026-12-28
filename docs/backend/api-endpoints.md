# API 엔드포인트

모든 응답은 JSON. 오류는 h3 기본 형식이다:

```json
{ "error": true, "url": "/api/...", "statusCode": 401, "statusMessage": "Unauthorized", "message": "Unauthorized" }
```

## 인증 방식

| 대상 | 방법 |
|---|---|
| 사용자 API (`/api/tasks`, `/api/orchestrator`, `/api/workflows`, `/api/schedules`, `/api/ai`, `/api/layers`, `/api/chat`, `/api/workers`, `/api/auth/me`) | httpOnly 쿠키 `sb-access-token` 또는 `Authorization: Bearer <Supabase access token>` → `requireUser` → `users` 행 upsert |
| Worker 프로토콜 (`/api/v1/worker/*`) | `Authorization: Bearer <Worker Token>` → `requireWorker` (해시 조회, 해지·만료 검사) |
| Worker 등록 (`POST /api/v1/worker/register`) | 본문 `registrationToken` = `WORKER_REGISTRATION_TOKEN` |

## 시스템

| Method | Path | 인증 | 설명 |
|---|---|---|---|
| GET | `/api/health` | 없음 | `{ status:"ok", service:"ai-hub", database:"connected"\|"unavailable", timestamp }`. DB 실패해도 200 (상태 필드로 표시) |

## 인증 (`/api/auth`)

| Method | Path | 인증 | 설명 |
|---|---|---|---|
| POST | `/api/auth/magic-link` | 없음 | `{email}` → Supabase `signInWithOtp`(신규 사용자 자동 생성, redirect `<APP_URL or origin>/auth/callback`). IP당 10분 5회 제한(429), 이메일 형식 400, 발송 실패 502. 응답 `{ok:true}` → [login-auth](../auth/login-auth.md) |
| POST | `/api/auth/session` | 없음(토큰 본문) | `{accessToken, refreshToken, expiresIn?}` → Supabase `getUser` 검증 → httpOnly 쿠키 설정 + 사용자 동기화 → `{user}`. 토큰 무효 401 |
| GET | `/api/auth/me` | 사용자 | `{user:{id,email,name,role}}` |
| POST | `/api/auth/logout` | 없음 | 쿠키 삭제 → `{ok:true}` |
| POST | `/api/auth/refresh` | refresh 쿠키 | `refresh_token`으로 세션 갱신 → 새 쿠키. 실패 시 쿠키 삭제 + 401 |
| POST | `/api/auth/login` | 없음 | `{email,password}` 비밀번호 로그인(선택 API — UI 미사용) → 쿠키 + `{user}` |

## Task (`/api/tasks`) — 사용자 인증

| Method | Path | 설명 |
|---|---|---|
| GET | `/api/tasks` | 내 Task 최근 50개 (`workerDevice{id,name}` 포함) |
| POST | `/api/tasks` | 생성. 본문 `{title(1-200), input?(객체), priority?(정수), maxAttempts?(1-10, 기본3), requiredCapabilities?(문자열[]), agentId?(내 에이전트만), scheduledAt?(ISO), idempotencyKey?}`. `idempotencyKey` 중복이면 기존 Task 반환(`idempotent:true`), 타 사용자 키면 409 |
| GET | `/api/tasks/:id` | 상세 + `workerDevice` + `events`(최근 100, `id`는 문자열) |
| POST | `/api/tasks/:id/cancel` | `pending/retry/leased/running`만 가능(아니면 409). `cancelled` + `finishedAt` + 이벤트 `cancelled` |
| POST | `/api/tasks/:id/retry` | `failed/cancelled`만 가능. `pending`으로 초기화(`attempt=0`, worker·lease·result·error 초기화) + 이벤트 `retried` |

Task 생성 시 `input`은 자유 JSON이며 UI가 보내는 형태는 `{ "executor": "echo"|"hermes", "prompt": "..." }` (Worker 클라이언트가 해석).

## Worker 장치 (`/api/workers`) — 사용자 인증

| Method | Path | 설명 |
|---|---|---|
| GET | `/api/workers` | 내 Worker 장치 목록. `online` = heartbeat 60초 이내 & 미해지 |

## Worker 프로토콜 (`/api/v1/worker`) — Worker 토큰

| Method | Path | 설명 |
|---|---|---|
| POST | `/api/v1/worker/register` | `{registrationToken, name(1-100), hostname?, os?, arch?, capabilities?, hermesVersion?}` → 장치 upsert + 새 Worker Token 발급. 소유자 = `WORKER_OWNER_EMAIL` 또는 첫 admin(없으면 409). 응답 `{device, workerToken, heartbeatIntervalSeconds:20, leaseSeconds:90}` |
| POST | `/api/v1/worker/heartbeat` | `lastHeartbeatAt` 갱신(선택 `capabilities`) → `{serverTime, heartbeatIntervalSeconds, leaseSeconds}` |
| POST | `/api/v1/worker/tasks/claim` | `{waitSeconds?(0~20, 기본20), capabilities?(장치 capability와 교집합)}` → long-poll(500ms 간격) 후 `{task}` 또는 `{task:null}` |
| POST | `/api/v1/worker/tasks/:id/start` | `leased → running`, lease 연장. 이미 running이면 200, 그 외 409 |
| POST | `/api/v1/worker/tasks/:id/heartbeat` | lease 90초 연장 → `{status, leaseExpiresAt}` (Worker가 `cancelled` 확인용) |
| POST | `/api/v1/worker/tasks/:id/complete` | `{result?}` → `succeeded`(+`finishedAt`). 이미 `succeeded`면 `idempotent:true`, `cancelled`면 `ignored:true`, 그 외 409 |
| POST | `/api/v1/worker/tasks/:id/fail` | `{error?, retryable?}` → `attempt < maxAttempts`이고 retryable이면 `retry` + backoff `scheduledAt`, 아니면 `failed` |
| POST | `/api/v1/worker/tasks/:id/cancelled` | 취소 확인 → `cancelled` (이미 cancelled면 `idempotent:true`) |

세부 흐름·상태 기계·토큰 해시는 [worker-protocol](worker-protocol.md) 참고. `:id`가 이 Worker의 Task가 아니면 404.

## Orchestrator (`/api/orchestrator`) — 사용자 인증

| Method | Path | 설명 |
|---|---|---|
| POST | `/api/orchestrator/run` | `{request(1-4000)}` → 계획 생성 + Task 등록 후 `{run}`(plan·tasks 포함). 계획 실패 시 run을 `failed`로 저장하고 502 |
| GET | `/api/orchestrator/runs` | 내 실행 최근 20개 (+ tasks `{id,title,status}`) |
| GET | `/api/orchestrator/runs/:id` | 상세 + tasks(workerDevice 포함) |

결과 분석은 Orchestrator Runner가 비동기로 수행한다 → [orchestrator](orchestrator.md)

## Workflow (`/api/workflows`) — 사용자 인증

| Method | Path | 설명 |
|---|---|---|
| GET | `/api/workflows` | 목록 + 최근 execution 3개(tasks `{id,title,status}`) |
| POST | `/api/workflows` | `{name(1-100, 사용자 내 유니크), description?, definition}`. `definition` 형식은 [workflow-scheduler](workflow-scheduler.md). 이름 중복 409 |
| GET | `/api/workflows/:id` | 상세 + 최근 execution 10개(작업 + workerDevice) |
| POST | `/api/workflows/:id/run` | 실행(execution `pending` 생성). 비활성 워크플로우 409 |

## Schedule (`/api/schedules`) — 사용자 인증

| Method | Path | 설명 |
|---|---|---|
| GET | `/api/schedules` | 목록 (`workflow{id,name}` 포함) |
| POST | `/api/schedules` | `{name, cronExpression, timezone?(기본 Asia/Seoul), workflowId? \| taskTemplate?}`. cron 검증(400), `taskTemplate.input.executor`가 있으면 Tool Registry 검증, `workflowId`·`taskTemplate` 둘 다 없으면 400. `nextRunAt` 자동 계산 |
| POST | `/api/schedules/:id/toggle` | `{enabled?}`(생략 시 반전). 활성화 시 `nextRunAt` 재계산 |
| DELETE | `/api/schedules/:id` | 삭제 |

## AI (`/api/ai`) — 사용자 인증

| Method | Path | 설명 |
|---|---|---|
| GET | `/api/ai/status` | `{configured, source: 'user'\|'env'\|null, provider, model, baseUrl(프로토콜//호스트)}` — 키 값은 노출하지 않음 |
| GET | `/api/ai/usage` | 최근 사용 로그 50개(`id`는 문자열) + 요약 `{calls, inputTokens, outputTokens, errors}` |
| GET | `/api/ai/providers` | `{presets, providers}`. presets = UI 템플릿(openai·anthropic·deepseek·gemini·xai·custom), providers = 내 Provider + 모델 목록(키는 `hasKey`·`keyHint`만) |
| POST | `/api/ai/providers` | `{id?, name, kind('openai-compatible'\|'anthropic'), baseUrl, apiKey?, model?, makeDefault?}` 생성/수정. 키는 암호화 저장, 수정 시 apiKey 생략하면 기존 키 유지. 이름 중복 409 |
| POST | `/api/ai/providers/:id/default` | `{model}`을 내 기본 모델로 지정(없으면 모델 추가) |
| DELETE | `/api/ai/providers/:id` | 삭제 |

## 사용자 레이어 (`/api/layers`) — 사용자 인증

| Method | Path | 설명 |
|---|---|---|
| GET | `/api/layers` | 내 레이어 목록(생성순) |
| POST | `/api/layers` | `{id?, name(1-50), content(필수), enabled?}` 생성/수정(토글 포함). 이름 중복 409 |
| DELETE | `/api/layers/:id` | 삭제 |

활성 레이어는 채팅·오케스트레이터(계획/분석) 시스템 프롬프트에 주입된다 → [chat-layers](chat-layers.md)

## 채팅 (`/api/chat`) — 사용자 인증

| Method | Path | 설명 |
|---|---|---|
| GET | `/api/chat/sessions` | 내 최근 세션 50개 (`messageCount` 포함) |
| POST | `/api/chat/sessions` | 새 세션 생성(`title = '새 대화'`) |
| GET | `/api/chat/sessions/:id` | 세션 + 메시지 전체(시간순, provider/model/tokens 포함) |
| DELETE | `/api/chat/sessions/:id` | 세션 삭제(메시지 CASCADE) |
| POST | `/api/chat/sessions/:id/messages` | `{content(1-8000), providerId?, model?}` → 메시지 저장 → AI 호출(히스토리 30개 + 활성 레이어) → 응답 저장 → `{message, session}` |

## Hermes (`/api/hermes`) — 사용자 인증

| Method | Path | 설명 |
|---|---|---|
| GET | `/api/hermes/status` | `{configured, routing, apiBaseUrl, dashboardUrl, profile{name,syncedAt,syncError}, providers[{name,hermesProvider}]}` |
| POST | `/api/hermes/sync` | 내 AI Provider 키를 Hermes 앱의 내 프로필로 지금 동기화. 미구성 503, 실패 502 |

## 환경변수

| 이름 | 필수 | 용도 |
|---|---|---|
| `DATABASE_URL` | 필수 | Supabase **Session pooler(5432)** + `?connection_limit=1` — [backend-database](backend-database.md) |
| `DIRECT_URL` | 필수 | 마이그레이션용 (Session pooler 5432). `prisma migrate deploy`가 사용 |
| `SUPABASE_URL` / `SUPABASE_SECRET_KEY` | 필수 | Supabase Auth 서버 호출 (secret key는 서버 전용) |
| `SUPABASE_PUBLISHABLE_KEY` | 선택 | 현재 미사용(서버 경유 인증) |
| `APP_URL` | 선택 | 매직링크 redirect 기준 주소. 비우면 요청 origin 사용 |
| `WORKER_TOKEN_PEPPER` | 필수 | Worker 토큰 해시 pepper |
| `WORKER_REGISTRATION_TOKEN` | 필수 | Worker 최초 등록 토큰 |
| `WORKER_OWNER_EMAIL` | 선택 | 등록 Worker 소유자. 비우면 첫 admin |
| `AI_PROVIDER` | 선택 | `hermes` \| `openai`. 비우면 HERMES 설정 여부로 결정. **사용자 Provider가 우선**이며 env는 폴백 |
| `HERMES_API_URL` / `HERMES_API_KEY` | 조건부 | Hermes API Server (예: `http://sch6393-hermes-agent.internal:8642`). 프로필 라우팅 시 `{HERMES_API_URL}/p/<profile>/v1` 사용 |
| `HERMES_DASHBOARD_URL` | 선택 | Hermes Webapp 관리 API 주소 (`http://sch6393-hermes-agent.internal:9120`). 비우면 `HERMES_API_URL` 호스트:9120 |
| `HERMES_DASHBOARD_SESSION_TOKEN` | 선택 | Hermes 앱 `HERMES_DASHBOARD_SESSION_TOKEN` 과 같은 값. 설정 시 사용자별 프로필 동기화·프로필 경유 라우팅 활성 |
| `HERMES_ROUTE_DISABLED` / `HERMES_SYNC_DISABLED` | 선택 | `true` 면 각각 라우팅만/동기화 자체를 끔 |
| `OPENAI_API_KEY` / `OPENAI_BASE_URL` | 조건부 | `AI_PROVIDER=openai`일 때 |
| `AI_MODEL` / `AI_TIMEOUT_MS` / `AI_MAX_TOKENS` | 선택 | 기본 `hermes-agent`(hermes) / `gpt-4o-mini`(openai) · 60000ms · 2048(Anthropic) |
| `AI_KEY_ENCRYPTION_SECRET` | 선택 | 사용자 AI Provider API 키 암호화(AES-256-GCM). 비우면 `WORKER_TOKEN_PEPPER` 사용. 바꾸면 기존 키 복호화 불가 |
| `LEASE_REAPER_DISABLED` / `LEASE_REAPER_INTERVAL_MS` | 선택 | lease reaper |
| `RUNNERS_DISABLED` | 선택 | orchestrator/workflow/scheduler 플러그인 전체 비활성화 |
| `ORCHESTRATOR_RUNNER_INTERVAL_MS` / `WORKFLOW_RUNNER_INTERVAL_MS` | 선택 | 각 Runner 주기 (기본 3000) |
| `SCHEDULER_DISABLED` / `SCHEDULER_INTERVAL_MS` | 선택 | 스케줄러 (기본 30000) |
| `NODE_ENV` / `HOST` / `PORT` | 선택 | `fly.toml`의 `[env]`에 설정 (3000) |

전체 템플릿은 [`.env.example`](../../.env.example).

## 관련 문서

- [백엔드 개요](backend.md) · [DB 스키마](backend-database.md) · [Worker 프로토콜](worker-protocol.md)
- [로그인/인증](../auth/login-auth.md) · [배포/운영](../operations/deployment.md)
