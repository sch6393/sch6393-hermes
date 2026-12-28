# AI Hub (Hermes 기반)

Fly.io + Supabase PostgreSQL + Hermes Agent 조합의 AI 통합 관리센터.

## 구성 요약

| 계층 | 내용 |
|---|---|
| Web (Fly `sch6393-hermes`) | Nuxt 3 Dashboard + Nitro API |
| DB (Supabase) | 컨트롤 플레인 (users, agents, tasks, worker_devices, orchestrator_runs, audit_logs ...) |
| Auth (Supabase Auth) | 로그인/세션. Nitro가 secret key로 검증, httpOnly 쿠키 보관 |
| AI (Hermes API Server) | Hermes OpenAI 호환 API(:8642)를 Orchestrator가 호출. 없으면 OpenAI 호환 직접 호출 |
| PC Worker (Windows) | `worker-client/windows` + Hermes Desktop |

## 구현 현황

### Phase 1 — 프로젝트 기반
- Nuxt 3 + TypeScript, Prisma + Supabase PostgreSQL, `/api/health`, Dockerfile, `fly.toml` (nrt, 512MB)

### Phase 2 — 사용자 및 인증
- **매직링크 로그인**: `POST /api/auth/magic-link` (Supabase `signInWithOtp`, 신규 사용자 자동 생성) → 이메일 링크 → `/auth/callback` → `POST /api/auth/session` 으로 httpOnly 쿠키 세션 설정
- `POST /api/auth/login|logout|refresh`, `GET /api/auth/me` (Supabase Auth + httpOnly 쿠키)
- 첫 로그인 사용자 자동 `admin`, 전역 미들웨어 보호, `/login` 페이지

### Phase 3 — Worker 시스템
- `/api/v1/worker/register|heartbeat|tasks/claim|tasks/{id}/start|heartbeat|complete|fail|cancelled`
- Worker Token(해시 저장), Lease 90초 + Lease Reaper(15초 주기, exponential backoff)
- `worker-client/windows/worker.py` (keep-alive HTTP, executor: `echo`, `hermes`)

### Phase 4 — Task 관리
- `GET/POST /api/tasks`, `GET /api/tasks/{id}`, `POST /api/tasks/{id}/cancel|retry`
- Dashboard(`/`): 시스템 상태, Worker 목록, 작업 생성/상세/이벤트 로그/취소/재시도

### Phase 5 — AI Provider
- `server/utils/ai.ts`: Provider 추상화 (`AI_PROVIDER=hermes` → Hermes `/v1/chat/completions`, `openai` → OpenAI 호환 직접 호출)
- 타임아웃/재시도(429/5xx backoff), 오류 처리, `ai_usage_logs` 기록 (토큰/지연/오류)
- `GET /api/ai/status`, `GET /api/ai/usage`, 설정 페이지(`/settings`)

### Phase 6 — Orchestrator
- `POST /api/orchestrator/run` → AI 계획(JSON) 생성 → Task 등록 → Worker 실행 → 결과 분석 보고
- Tool Registry(`server/utils/tools.ts`): AI가 제안한 executor는 레지스트리 검증, capability는 서버가 결정
- `GET /api/orchestrator/runs`, `GET /api/orchestrator/runs/{id}`, `/orchestrator` 페이지
- 결과 분석은 Orchestrator Runner(3초 주기 플러그인)가 자동 수행

### Phase 7 — Workflow & Scheduler
- Workflow: `{ "steps": [{ "name", "executor", "prompt", "priority?" }] }` 순차 실행
  - `GET/POST /api/workflows`, `GET /api/workflows/{id}`, `POST /api/workflows/{id}/run`
  - Workflow Runner 플러그인이 단계별 Task 생성·완료 감시·실패 처리
- Scheduler: cron(`croner`, timezone 지원) 기반
  - `GET/POST /api/schedules`, `POST /api/schedules/{id}/toggle`, `DELETE /api/schedules/{id}`
  - `workflowId` 또는 `taskTemplate`으로 실행, Scheduler 플러그인(30초 주기)이 due 항목 처리
- `/workflows` 페이지 (워크플로우/스케줄 관리)

### Phase 8 — 안정화(진행 중)
- `audit_logs` 기록: orchestrator/workflow/schedule/작업/워커 등 주요 액션
- Lease 만료 복구, 재시도 backoff, 멱등 완료 처리, runner 예외 격리
- 남은 것: 로그 정리, 성능/보안 검증, 백업·복구 테스트, Fly.io 배포

## Dashboard 페이지

| 경로 | 내용 |
|---|---|
| `/` | 대시보드 (상태, Worker, Task 생성/조회/취소/재시도/이벤트) |
| `/orchestrator` | 자연어 요청 → 계획 → 실행 → 최종 보고 |
| `/workflows` | 워크플로우/스케줄 관리 |
| `/settings` | AI Provider 상태, 사용량 |

## 로컬 실행

```powershell
npm install
Copy-Item .env.example .env   # Supabase 값 입력 (pooler host/리전은 Connect 화면 값)
npx prisma migrate deploy
npm run dev                   # http://localhost:3000
```

로그인은 **이메일 매직링크** 방식이다 (비밀번호 불필요, 첫 로그인 시 사용자 자동 생성). 설정:
- Supabase Dashboard → Authentication → **URL Configuration** → Redirect URLs에
  `http://localhost:3000/auth/callback` (배포 시 `https://sch6393-hermes.fly.dev/auth/callback`) 추가
- Authentication → Sign In / Providers → **Allow new users to sign up** 가 켜져 있어야 자동 생성됨
- 첫 로그인 사용자가 admin. 메일 발송은 Supabase 기본 SMTP(시간당 발송 제한 있음) — 운영 시 커스텀 SMTP 권장

## 주요 환경변수

| 이름 | 용도 |
|---|---|
| `DATABASE_URL` | Supabase Session pooler (5432, `?connection_limit=1`). 장기 실행 서버에 적합 (6543 트랜잭션 풀러는 서버리스용) |
| `DIRECT_URL` | 마이그레이션 전용 Session pooler (5432). 직접 연결은 IPv6 전용이라 사용 불가 |
| `SUPABASE_URL` / `SUPABASE_SECRET_KEY` | Auth 서버 호출 (secret key는 서버 전용) |
| `APP_URL` | 매직링크 redirect 기준 주소 (비우면 요청 origin 사용) |
| `WORKER_TOKEN_PEPPER` / `WORKER_REGISTRATION_TOKEN` | Worker 토큰 해시 / 최초 등록 토큰 |
| `WORKER_OWNER_EMAIL` | Worker 소유자(선택, 비우면 첫 admin) |
| `AI_PROVIDER` | `hermes` \| `openai` (비우면 HERMES 설정 시 hermes) |
| `HERMES_API_URL` / `HERMES_API_KEY` | Hermes API Server (예: `http://sch6393-hermes-agent.internal:8642`) |
| `OPENAI_API_KEY` / `OPENAI_BASE_URL` | `AI_PROVIDER=openai`일 때 사용 |
| `AI_MODEL` / `AI_TIMEOUT_MS` | 모델명 / 요청 타임아웃 |
| `ORCHESTRATOR_RUNNER_INTERVAL_MS` 등 | runner 주기 조정 (`RUNNERS_DISABLED=true`로 전체 비활성화) |

> Supabase는 `anon`/`service_role` 키 대신 `publishable`/`secret` 키를 사용한다.
> 서버 경유 인증 구조에서는 서버용 `SUPABASE_SECRET_KEY`만 있으면 된다.

## 마이그레이션

```powershell
npx prisma migrate dev --name <name>   # 스키마 변경 시 (직접 세션 필요)
npx prisma migrate deploy             # 적용 (DIRECT_URL 사용)
```

## Fly.io 배포

```powershell
fly apps create sch6393-hermes
fly secrets set DATABASE_URL="..." DIRECT_URL="..." SUPABASE_URL="..." SUPABASE_SECRET_KEY="..." `
  WORKER_TOKEN_PEPPER="..." WORKER_REGISTRATION_TOKEN="..." AI_PROVIDER="hermes" `
  HERMES_API_URL="http://sch6393-hermes-agent.internal:8642" HERMES_API_KEY="..."
fly deploy
fly logs
```

Health 확인: `https://sch6393-hermes.fly.dev/api/health` → `{"status":"ok","database":"connected",...}`
