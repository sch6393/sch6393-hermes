# sch-hermes — AI Hub (Hermes 기반)

Hermes(Nous Research 오픈소스 에이전트)를 중심으로, **Fly.io 중앙 관리센터 + Windows PC Worker**로
여러 AI 작업을 계획·분배·실행·기록하는 AI 통합 관리센터.

## 아키텍처

```
[브라우저] ── Nuxt 3 Dashboard (Fly: sch6393-hermes)
                ├─ Nitro API (인증 · Task · Worker 프로토콜 · Orchestrator · Workflow · Schedule · AI)
                ├─ 백그라운드 Runner (lease-reaper · orchestrator · workflow · scheduler)
                ├─ Supabase Auth (매직링크) + Supabase Postgres (Prisma, 컨트롤 플레인)
                └─ 사용자별 AI Provider(OpenAI·Anthropic·DeepSeek·Gemini·Grok 등) 또는 Hermes API Server
[Windows PC Worker] ── outbound HTTPS만 ──┘  (heartbeat 20s · claim long-poll 20s · lease 90s)
```

- **AI**: 로그인 사용자가 `/settings`에서 Provider와 API 키를 등록해 모델을 선택한다(키는 AES-256-GCM 암호화). 설정이 없으면 `AI_PROVIDER=hermes`(Hermes `/v1/chat/completions`) 또는 `openai` 환경변수로 폴백.
- **채팅 · 레이어**: `/chat`에서 세션별 대화 이력을 보존하고, 사용자별 페르소나·지식 레이어를 켜고 꺼서 프롬프트에 주입한다.
- **Worker**: PC는 포트를 열지 않는다. 작업은 Hub의 Postgres `tasks`에서 `FOR UPDATE SKIP LOCKED`로 당겨간다.
- **데이터**: Hub 상태는 Supabase Postgres, Hermes의 세션·메모리·스킬은 Hermes 자체 SQLite (`~/.hermes` / `/opt/data`).

## 문서

**전체 문서 인덱스: [`docs/README.md`](docs/README.md)** — 카테고리 폴더(`architecture/` · `backend/` · `auth/` · `frontend/` · `worker/` · `operations/`)별 목록.

| 문서 | 내용 |
|---|---|
| [`docs/architecture/project-structure.md`](docs/architecture/project-structure.md) | 전체 구조, 저장소 트리, 기술 스택, 구현 현황 |
| [`docs/architecture/hermes-integration.md`](docs/architecture/hermes-integration.md) | Hermes 연동 설계 (역할 분담·사용자별 프로필·키 동기화·라우팅) |
| [`hermes-agent/README.md`](hermes-agent/README.md) | Hermes 에이전트 앱 Fly 배포 절차 |
| [`docs/backend/backend.md`](docs/backend/backend.md) | Nitro 서버 개요, utils/plugins, 공통 규칙 |
| [`docs/backend/api-endpoints.md`](docs/backend/api-endpoints.md) | 전체 API + 인증 방식 + 환경변수 |
| [`docs/backend/backend-database.md`](docs/backend/backend-database.md) | Prisma 스키마, 마이그레이션, Supabase pooler |
| [`docs/backend/worker-protocol.md`](docs/backend/worker-protocol.md) | Worker 프로토콜 (토큰·claim·lease·재시도) |
| [`docs/backend/ai-provider.md`](docs/backend/ai-provider.md) · [`chat-layers.md`](docs/backend/chat-layers.md) · [`orchestrator.md`](docs/backend/orchestrator.md) · [`workflow-scheduler.md`](docs/backend/workflow-scheduler.md) | AI Provider · 채팅 세션/사용자 레이어 · 오케스트레이터 · 워크플로우/스케줄러 |
| [`docs/auth/login-auth.md`](docs/auth/login-auth.md) | 매직링크 로그인, 세션 쿠키, Supabase Auth 설정 |
| [`docs/frontend/frontend.md`](docs/frontend/frontend.md) | Nuxt 페이지·컴포넌트·미들웨어 |
| [`docs/worker/worker-client.md`](docs/worker/worker-client.md) | Windows Worker 클라이언트 |
| [`docs/operations/deployment.md`](docs/operations/deployment.md) · [`troubleshooting.md`](docs/operations/troubleshooting.md) | 로컬 실행 / Fly.io 배포 / 트러블슈팅 |
| [`VERSION_HISTORY.md`](VERSION_HISTORY.md) | 변경 이력 (한국어, 최신순) |

문서 규칙(한국어, 동기화 순서, 링크 규칙)은 [`.github/rule/documentation.md`](.github/rule/documentation.md),
에이전트 허브는 [`.github/copilot-instructions.md`](.github/copilot-instructions.md).

## 빠른 시작 (로컬)

```powershell
npm install
Copy-Item .env.example .env   # Supabase 값 입력 (아래 표)
npx prisma migrate deploy     # Supabase에 마이그레이션 적용
npm run dev                   # http://localhost:3000
```

- 로그인: http://localhost:3000/login → 이메일 입력 → 매직링크 클릭 (첫 사용자가 자동 admin).
- Supabase Auth → URL Configuration → Redirect URLs에 `http://localhost:3000/auth/callback` 필요.
- Worker 연결: [`docs/worker/worker-client.md`](docs/worker/worker-client.md).

### 주요 환경변수 (상세: [docs/backend/api-endpoints.md](docs/backend/api-endpoints.md))

| 이름 | 용도 |
|---|---|
| `DATABASE_URL` / `DIRECT_URL` | Supabase **Session pooler**(5432, `?connection_limit=1`) — 런타임 / 마이그레이션 |
| `SUPABASE_URL` / `SUPABASE_SECRET_KEY` | Supabase Auth (secret key는 서버 전용, `sb_secret_...`) |
| `APP_URL` | 매직링크 redirect 기준 주소 (배포: `https://sch6393-hermes.fly.dev`) |
| `WORKER_TOKEN_PEPPER` / `WORKER_REGISTRATION_TOKEN` | Worker 토큰 해시 pepper / 최초 등록 토큰 |
| `AI_KEY_ENCRYPTION_SECRET` | 사용자 AI Provider API 키 암호화(AES-256-GCM). 비우면 `WORKER_TOKEN_PEPPER` 사용 |
| `HERMES_API_URL` / `HERMES_DASHBOARD_URL` / `HERMES_DASHBOARD_SESSION_TOKEN` | Hermes 앱(별도 Fly 앱) 연결 — 사용자별 프로필 동기화·라우팅 |
| `AI_PROVIDER` + `HERMES_API_URL`·`HERMES_API_KEY` 또는 `OPENAI_API_KEY` | AI 폴백 설정 (사용자 Provider가 있으면 그쪽 우선) |
| `AI_MODEL`, `AI_TIMEOUT_MS`, `AI_MAX_TOKENS`, `*_RUNNER_INTERVAL_MS`, `RUNNERS_DISABLED` 등 | 선택 설정 |

## 스크립트

| 명령 | 설명 |
|---|---|
| `npm run dev` / `build` / `typecheck` | 개발 서버 / 프로덕션 빌드 / 타입 검사 |
| `npm run db:deploy` (`prisma migrate deploy`) | 마이그레이션 적용 |
| `npm run db:migrate` / `db:generate` / `db:validate` | 마이그레이션 생성 / 클라이언트 생성 / 스키마 검증 |

## 배포 (Fly.io · GitHub Actions)

`fly.toml`은 `app = "sch6393-hermes"`, `primary_region = "nrt"`, 256MB, `/api/health` 체크, 1대 유지로 설정되어 있다.
배포는 **GitHub Actions** 로 한다 (이 PC 의 스마트 앱 컨트롤이 서명 없는 `flyctl.exe` 를 막기 때문):

| 워크플로 | 트리거 |
|---|---|
| `.github/workflows/deploy-hub.yml` | `main` push(앱 코드) · 수동 → Hub 앱 배포 (머신 1대 유지) |
| `.github/workflows/hub-secrets.yml` | 수동 → 저장소 시크릿 값을 Hub Fly 시크릿으로 반영 (`HERMES_*` 포함) |
| `.github/workflows/fly-status.yml` | 수동 → 앱·머신·볼륨 상태 읽기 전용 출력 |
| `.github/workflows/deploy-hermes-agent.yml` · `delete-hermes-agent.yml` | (보류) Fly Hermes 앱 배포/삭제 — 현재는 PC 게이트웨이 사용 |

저장소 시크릿에 `FLY_API_TOKEN` 이 필요하다. Hermes 는 **PC 로컬 게이트웨이 + 터널**로 연결한다 →
[`docs/worker/hermes-pc-gateway.md`](docs/worker/hermes-pc-gateway.md). 배포 절차는 [`docs/operations/deployment.md`](docs/operations/deployment.md).

## 구현 현황 요약

Phase 1(기반) · 2(인증) · 3(Worker) · 4(Task) · 5(AI Provider) · 6(Orchestrator) · 7(Workflow/Scheduler) · 9(사용자별 Provider·채팅·레이어) · 10(Hermes 앱·사용자별 프로필) 완료,
Phase 8(안정화) 진행 중 — 백업/복구·성능·보안 검증이 남아 있다.
자세한 내용은 [`docs/architecture/project-structure.md`](docs/architecture/project-structure.md)를 본다.
