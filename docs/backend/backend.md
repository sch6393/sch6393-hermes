# 백엔드 개요 (Nitro API)

Nuxt 3의 Nitro 서버(`server/`)가 API와 백그라운드 Runner를 모두 담당한다.
파일 경로가 그대로 URL이 된다 (`server/api/tasks/index.get.ts` → `GET /api/tasks`).

## 레이어

```
server/api/**       라우트 핸들러 (입력 검증 → utils 호출 → 응답)
server/utils/**     자동 import 되는 공용 로직 (Prisma·인증·도메인)
server/plugins/**   Nitro 시작 시 등록되는 주기 작업 (setInterval)
prisma/**           스키마·마이그레이션
```

## `server/utils` 역할

| 파일 | 역할 |
|---|---|
| `prisma.ts` | `PrismaClient` 싱글턴 (`globalThis` 캐시, dev HMR 대비) |
| `supabase.ts` | 서버용 Supabase Auth 클라이언트 (`SUPABASE_URL` + `SUPABASE_SECRET_KEY`, 세션 저장 비활성) |
| `auth.ts` | 쿠키 상수·설정/삭제, `requireUser`, `syncUser`(단일 SQL upsert — 첫 사용자 admin), `toPublicUser`, `requireAdmin` |
| `worker-tokens.ts` | Worker 토큰 생성/해시(`sha256(pepper:token)`), 등록 토큰 비교(timing-safe), `requireWorker`, `isWorkerOnline`(60초), 상수(heartbeat 20s · lease 90s · claim 최대 20s) |
| `tasks.ts` | `assertUuid`, `claimNextTask`(`FOR UPDATE SKIP LOCKED`), `findTaskForWorker`, `retryBackoffSeconds`, `toWorkerTask` |
| `lease.ts` | `reapExpiredLeases` — 만료된 lease를 retry/failed로 복구 |
| `ai.ts` | `PROVIDER_PRESETS`, `resolveUserAiConfig`(사용자 Provider/기본 모델), `resolveEnvAiConfig`(env 폴백), `resolveAiEndpoint`, `chatCompletion`(OpenAI 호환/Anthropic 호출·타임아웃·재시도·사용량 기록), `isAiConfigured` |
| `crypto.ts` | `encryptSecret`/`decryptSecret`(AES-256-GCM), `secretHint` — 사용자 AI Provider 키 암호화 |
| `ai-providers.ts` | `toPublicProvider` — 키를 제외한 Provider DTO |
| `hermes.ts` | Hermes 앱 관리 API 클라이언트 — 사용자 프로필 생성·키 동기화(`syncUserHermesProfile`), 프로필 경유 라우트(`resolveHermesRoute`), Provider→Hermes slug 매핑 |
| `layers.ts` | `getEnabledLayersText` — 활성 사용자 레이어를 프롬프트 텍스트로 |
| `tools.ts` | `TOOL_REGISTRY`(echo · hermes) · `getTool` · `toolCatalogText` |
| `orchestrator.ts` | `startOrchestratorRun`(계획→Task 등록), `advanceOrchestratorRuns`(결과 분석), `extractJson`/`parsePlan` |
| `workflow.ts` | `parseWorkflowDefinition`(검증), `startWorkflowExecution`, `advanceWorkflowExecutions` |
| `scheduler.ts` | `computeNextRun`(croner), `processDueSchedules` |
| `audit.ts` | `writeAudit` — 실패해도 본 요청에 영향을 주지 않음 |

## `server/plugins` (백그라운드 Runner)

모두 `setInterval` + 재진입 가드(`running`) + `timer.unref()` 구조다. **프로세스 내 실행이므로 Fly 머신은 1대만** 유지한다(2대 이상이면 중복 실행).

| 플러그인 | 주기(기본) | 환경변수 | 하는 일 |
|---|---|---|---|
| `lease-reaper.ts` | 15초 | `LEASE_REAPER_DISABLED`, `LEASE_REAPER_INTERVAL_MS` | lease 만료 Task 복구 → [worker-protocol](worker-protocol.md) |
| `orchestrator-runner.ts` | 3초 | `RUNNERS_DISABLED`, `ORCHESTRATOR_RUNNER_INTERVAL_MS` | 모든 Task가 종료된 `dispatched` run을 결과 분석 → completed/failed → [orchestrator](orchestrator.md) |
| `workflow-runner.ts` | 3초 | `RUNNERS_DISABLED`, `WORKFLOW_RUNNER_INTERVAL_MS` | workflow 실행 진행(다음 단계 Task 생성·완료 판정) → [workflow-scheduler](workflow-scheduler.md) |
| `scheduler.ts` | 30초 | `SCHEDULER_DISABLED`, `SCHEDULER_INTERVAL_MS` (또는 `RUNNERS_DISABLED`) | `nextRunAt <= now` 스케줄 처리 → [workflow-scheduler](workflow-scheduler.md) |

> `RUNNERS_DISABLED=true`는 orchestrator/workflow/scheduler 플러그인만 끈다. lease-reaper는 `LEASE_REAPER_DISABLED`로 따로 끈다.

## 공통 규칙

- **인증**: 사용자 API는 `requireUser(event)`(쿠키 `sb-access-token` 또는 `Authorization: Bearer`), Worker API는 `requireWorker(event)`, Worker 등록만 등록 토큰.
- **입력 검증**: 별도 스키마 라이브러리 없이 핸들러에서 직접 검사하고 `createError({ statusCode, statusMessage })`로 거절. UUID는 `assertUuid`.
- **트랜잭션**: Task 상태 변경 + `task_events` 기록처럼 함께 의미가 있어야 하는 변경은 `prisma.$transaction`.
- **감사 로그**: 주요 상태 변화(오케스트레이터·워크플로우·스케줄·작업·워커)는 `writeAudit`로 `audit_logs`에 남긴다 (실패해도 요청은 진행).
- **BigInt 직렬화**: `task_events.id`, `audit_logs.id`, `ai_usage_logs.id`는 BigInt이므로 응답에 포함할 때 문자열로 변환한다 (예: `GET /api/tasks/:id`, `GET /api/ai/usage`).
- **소유권 검사**: 사용자 API는 항상 `userId = user.id`로 한정, Worker API는 `workerDeviceId + userId`까지 확인(`findTaskForWorker`).

## 관련 문서

- [API 엔드포인트](api-endpoints.md)
- [DB 스키마](backend-database.md)
- [Worker 프로토콜](worker-protocol.md)
- [AI Provider](ai-provider.md) · [채팅 세션 · 사용자 레이어](chat-layers.md) · [Orchestrator](orchestrator.md) · [Workflow/Scheduler](workflow-scheduler.md)
