# 버전 이력 · AI Hub (sch-hermes)

앱 변경 이력 (최신순). **Git 태그 1개 = 1 버전**으로, 그 릴리스에 포함된 변경을 모아 둔다.

## 이 파일의 관리 방법

- 버전의 정본은 **Git 태그(`v*`)** 다. 사용자가 태그를 만들 때 릴리스가 된다.
- 태그가 없는 변경은 맨 위 `## 미릴리스` 아래 날짜별 `### <주제> (<YYYY-MM-DD>)` 그룹으로 기록한다.
- AI/에이전트는 **다음 버전 번호를 추측하지 않는다.** `## <태그>` 섹션을 새로 만들거나 `package.json` 버전을 올리지 않는다.
- 릴리스가 생기면 `## 미릴리스` 내용을 `## <태그> (<YYYY-MM-DD>) · <짧은 해시>` 섹션으로 옮긴다(태그 이름은 Git에 있는 그대로).
  released 기준은 파일이 아니라 Git 태그에서 읽는다:
  `git for-each-ref --sort=-v:refname --format='%(refname:short) | %(creatordate:short) | %(objectname:short)' refs/tags`
- 이 파일은 **한국어**로 쓴다. 규칙: [`.github/rule/documentation.md`](.github/rule/documentation.md).

---

## 미릴리스 (2026-12-28)

### Hermes 를 PC 게이트웨이 + 터널로 전환 · Fly Hermes 앱 삭제 (2026-12-28)

- **배경**: Fly 무료 플랜에서 새 앱 머신 생성에 결제수단이 필요해(403 `We need your payment information`) Fly Hermes 앱 배포가 막혔다.
  Hermes 는 PC 에 이미 설치되어 있고 데이터(메모리·스킬·프로필)도 PC 디스크에 두는 게 자연스러워 **PC 게이트웨이 + 터널**로 전환.
- **정리**: 워크플로 `delete-hermes-agent.yml`(confirm=`destroy` 가드) 추가 후 실행 → Fly 앱 `sch6393-hermes-agent`(+볼륨 `hermes_data`) 삭제 확인.
  상태 확인용 읽기 전용 `fly-status.yml` 도 추가.
- **전환 준비**: `hub-secrets.yml` 이 `HERMES_API_URL`·`HERMES_DASHBOARD_URL`·`HERMES_API_KEY`(← `HERMES_API_SERVER_KEY`)·`HERMES_DASHBOARD_SESSION_TOKEN` 도 Hub 시크릿으로 반영하도록 확장.
- **문서**: [`docs/worker/hermes-pc-gateway.md`](docs/worker/hermes-pc-gateway.md) 신설(PC 게이트웨이 설정·백그라운드 실행·Tailscale Funnel·저장소 시크릿·트러블슈팅),
  `hermes-integration`·`deployment`·`hermes-agent/README`·`README`·`docs/README`·`.github/copilot-instructions.md` 갱신.
- **검증(로컬 실제 Hermes v1.0.7)**: `webapp.host=127.0.0.1` + `HERMES_DASHBOARD_SESSION_TOKEN` 로 `:9120` 의 `/api/status`·`PUT /api/env`·프로필 생성이 동작함을 확인
  (터널은 로컬에서 127.0.0.1 로 접속하므로 loopback 바인딩으로 충분).

### Fly 머신 크기 축소 — Hub 256MB 1대 · Hermes 512MB 1대 (2026-12-28)

- **배경**: Fly 무료 플랜(카드 등록 시 월 $5 사용량) 안에서 두 앱을 돌리기 위해 머신 크기를 낮췄다.
- **변경**: `fly.toml` Hub `[[vm]] memory` 512mb → **256mb**, `hermes-agent/fly.toml` 1gb → **512mb**.
  머신은 둘 다 `shared-cpu-1x` 1대(`deploy` 워크플로의 `--ha=false`).
- **참고**: 256MB Hub는 Nitro 프로덕션 서버에 빠듯할 수 있어 OOM 시 512MB로 되돌린다. Hermes 볼륨은 1GB(Fly 무료 한도).
- **문서**: `README.md` · `docs/operations/deployment.md` · `docs/architecture/project-structure.md` · `hermes-agent/README.md`.

### GitHub Actions 배포 워크플로 — 로컬 flyctl 차단 대응 (2026-12-28)

- **배경**: 이 PC 의 Windows 11 **스마트 앱 컨트롤**이 서명 없는 `flyctl.exe` 실행을 막아(`An Application Control policy has blocked this file`) 로컬에서 Fly 배포를 할 수 없었다(항목 1의 oxc 차단과 같은 원인).
- **구현**: Fly 배포를 GitHub Actions 로 옮겼다.
  - `.github/workflows/deploy-hub.yml` — `main` push(앱 코드 경로) · 수동 → Hub 앱(`sch6393-hermes`) 배포 (`flyctl deploy --remote-only --ha=false`).
  - `.github/workflows/deploy-hermes-agent.yml` — `main` push(`hermes-agent/**`) · 수동 → Hermes 앱 생성·볼륨(`hermes_data` 5GB)·시크릿·이미지 배포, `flyctl machine exec` 로 게이트웨이 Webapp 설정(`webapp.enabled/host/port`, `gateway.multiplex_profiles`) 후 재시작, `:8642`/`:9120` 준비 대기, Hub 연결 시크릿 설정.
  - `.github/workflows/hub-secrets.yml` — 수동 전용, 저장소 시크릿에 넣은 Hub 환경변수 값을 Fly 앱 시크릿으로 반영.
  - `hermes-agent/fly.toml` health check `grace_period` 30s → 90s.
- **검증**: 워크플로 YAML 파싱 + 13개 `run` 스크립트 `bash -n` 통과. 실제 실행은 저장소 시크릿(`FLY_API_TOKEN`, `HERMES_API_SERVER_KEY`, `HERMES_DASHBOARD_SESSION_TOKEN`) 등록 후 사용자가 트리거한다.
- **문서**: [`docs/operations/deployment.md`](docs/operations/deployment.md)("Fly.io 배포 → A. GitHub Actions"), [`docs/operations/troubleshooting.md`](docs/operations/troubleshooting.md) 항목 12, [`hermes-agent/README.md`](hermes-agent/README.md) 재작성, `README.md` · `.github/copilot-instructions.md` · `.github/rule/behavior.md` 배포 규칙 추가.

### Hermes 에이전트 앱 + 사용자별 프로필·키 동기화·라우팅 (2026-12-28)

- **배경**: Fly에 Hermes 에이전트 앱을 추가로 배포하고, 웹 대시보드에서 사용자가 등록한 AI Provider 키를
  Hermes에도 적용하되 **사용자마다 별도(격리)** 로 쓰도록 해야 했다.
- **구현**:
  - 스키마: `hermes_profiles`(user 1:1, `profile_name`, `api_server_key_encrypted`, `synced_at`, `sync_error`)
    — `prisma/migrations/20261228110000_hermes_profiles` (Supabase 적용 완료).
  - `server/utils/hermes.ts`: Hermes Webapp 관리 API(`:9120`, `X-Hermes-Session-Token`) 클라이언트 —
    `POST /api/profiles` + `PUT/DELETE /api/env?profile=...` 로 사용자별 프로필/키 동기화,
    `resolveHermesRoute` 로 `/p/<profile>/v1` 경로·프로필 API 키 조회. Provider→Hermes slug/env 매핑
    (openai→openai-api, anthropic, deepseek, gemini, xai, openrouter; custom 은 직접 호출).
  - `server/utils/ai.ts`: Provider 프리셋에 openrouter 추가. Hermes 구성 시 `chatCompletion` 이
    **Hermes 프로필 경유**로 먼저 호출(`provider`+`model` 전달)하고, 실패하면 기존 직접 호출로 폴백.
  - API: `GET /api/hermes/status`, `POST /api/hermes/sync`. Provider 저장/삭제 시 자동 동기화(실패해도 저장은 성공).
  - 배포 산출물: `hermes-agent/fly.toml`(앱 `sch6393-hermes-agent`, 공식 이미지, 내부 전용) + `hermes-agent/README.md`.
  - UI: `/settings` 에 Hermes 에이전트 카드(상태·프로필·Provider 매핑·지금 동기화).
  - 환경변수: `HERMES_DASHBOARD_URL`, `HERMES_DASHBOARD_SESSION_TOKEN`, `HERMES_ROUTE_DISABLED`, `HERMES_SYNC_DISABLED`.
- **검증**: typecheck·build 통과. PGlite + mock Supabase/Provider/Hermes E2E 39개 시나리오 통과.
  추가로 **로컬 실제 Hermes v1.0.7 게이트웨이**를 임시 `HERMES_HOME` 으로 띄워
  `POST /api/profiles`·`PUT /api/env?profile=`·`/p/<profile>/v1/chat/completions`(프로필 키 인증, 프로필 `.env`의
  프로바이더 키·모델 사용)가 실제로 동작함을 확인.
- **문서**: `docs/architecture/hermes-integration.md` 재작성, `hermes-agent/README.md` 신설,
  api-endpoints·ai-provider·backend-database·backend·frontend·deployment·project-structure·README·docs/README·`.env.example` 갱신.

### 사용자별 AI Provider · 채팅 세션 · 사용자 레이어 (2026-12-28)

- **배경**: AI 모델을 사용자별로 고르고(DeepSeek·Gemini·Claude·ChatGPT·Grok 등) 각자 API 키로 호출해야 했고,
  채팅 이력을 세션별로 보존하며 프롬프트를 사용자별로 커스터마이즈(페르소나·지식)할 수 있어야 했다.
- **구현**:
  - 스키마: `ai_providers.api_key_encrypted`·`key_hint` 추가, `chat_sessions`·`chat_messages`·`user_layers` 신설
    (`prisma/migrations/20261228100000_providers_chat_layers`).
  - `server/utils/ai.ts` 재작성: `PROVIDER_PRESETS`(openai·anthropic·deepseek·gemini·xai·custom), OpenAI 호환/Anthropic Messages 두 프로토콜,
    `resolveUserAiConfig`(명시 Provider → 사용자 기본 모델 → env 폴백), `chatCompletion`에 `userId`·`providerId`·`model` 추가, 사용 로그에 provider/modelConfig 기록.
  - `server/utils/crypto.ts`(AES-256-GCM, `AI_KEY_ENCRYPTION_SECRET` 또는 `WORKER_TOKEN_PEPPER`), `ai-providers.ts`(공개 DTO), `layers.ts`(활성 레이어 텍스트).
  - API: `GET/POST /api/ai/providers`, `POST /api/ai/providers/:id/default`, `DELETE /api/ai/providers/:id`,
    `GET/POST /api/layers`, `DELETE /api/layers/:id`,
    `GET/POST /api/chat/sessions`, `GET/DELETE /api/chat/sessions/:id`, `POST /api/chat/sessions/:id/messages`
    (히스토리 30개 + 활성 레이어 주입 + 토큰/지연 저장 + 첫 메시지 자동 제목).
  - Orchestrator 계획·분석 프롬프트에 활성 사용자 레이어 주입, 사용자 Provider 사용.
  - UI: `pages/chat.vue` 신설(세션 목록·모델 선택·전송), `components/AppHeader.vue`에 채팅 메뉴,
    `pages/settings.vue`를 Provider 관리 + 레이어 편집 + 사용량으로 재작성.
  - `GET /api/ai/status`에 `source: 'user'|'env'` 추가.
- **검증**: typecheck·build 통과. PGlite + mock Supabase/AI(OpenAI·Anthropic) E2E 54개 시나리오 통과
  (프로바이더 생성/수정/삭제·키 비노출·기본 모델 전환·레이어 주입/토글·채팅 이력·Anthropic 헤더/본문·오케스트레이터 연동·사용량 기록).
- **문서**: [`docs/backend/ai-provider.md`](docs/backend/ai-provider.md) 재작성, [`docs/backend/chat-layers.md`](docs/backend/chat-layers.md) 신설,
  api-endpoints · backend-database · frontend · project-structure · deployment · docs/README · `.env.example` 갱신.

### Docker 빌드 `npm ci` 실패 수정 — package-lock 재생성 (2026-12-28)

- **배경**: Fly(Depot) 빌드에서 `npm ci`가 `Missing: magicast@0.3.5 from lock file`로 실패.
- **원인**: lock이 일관되지 않아 `@prisma/config → c12@3.1.0 → magicast@^0.3.5`가 루트 `magicast@0.5.5`로 잘못 dedupe됨(로컬 npm 11에서는 드러나지 않음, 컨테이너의 npm 10.9.9에서 검증 실패).
- **구현**: npm 10.9.9로 `package-lock.json` 재생성(중첩 `magicast@0.3.5` 포함). `npm ci --dry-run`이 npm 10·11 모두 통과.
- **문서**: [`docs/operations/troubleshooting.md`](docs/operations/troubleshooting.md) 항목 11.

### 문서 체계 정비 — docs 카테고리·인덱스·에이전트 가이드 (2026-12-28)

- **배경**: 코드·운영 지식이 README와 코드에만 흩어져 있었다. jtc-tax-refund와 같은 방식의 문서 체계가 필요했다.
- **구현**: `docs/`를 카테고리 폴더로 구성하고 [`docs/README.md`](docs/README.md)를 인덱스로 둠.
  - `architecture/`(project-structure, hermes-integration) · `backend/`(backend, api-endpoints, backend-database, worker-protocol, ai-provider, orchestrator, workflow-scheduler) ·
    `auth/`(login-auth) · `frontend/`(frontend) · `worker/`(worker-client) · `operations/`(deployment, troubleshooting)
  - `.github/` 가이드: 허브([`copilot-instructions.md`](.github/copilot-instructions.md)), `rule/`(documentation, behavior), `workflow/`(doc-sync, feature-dev), `skill/`(backend, auth, worker, frontend), `role/`
  - 루트 [`README.md`](README.md)를 진입점으로 재작성, [`VERSION_HISTORY.md`](VERSION_HISTORY.md) 신설 (한국어, 미릴리스 방식)
- **문서**: 이 항목 포함 전부.

### 로그인 지연 수정 — 세션 풀러 + 단일 쿼리 사용자 동기화 (2026-12-28)

- **배경**: 매직링크 로그인 후 `/auth/callback`이 "로그인 확인 중…"에서 멈춤. `POST /api/auth/session`이 20초 이상 걸리고 첫 시도는 500.
- **원인**: Transaction pooler(6543) TCP 연결이 이 네트워크에서 5.4초, Prisma 쿼리당 4~6초 → 사용자 동기화(3쿼리)에 ~20초.
  Session pooler(5432)는 첫 쿼리 ~2.9초 후 ~0.3초.
- **구현**: `DATABASE_URL`을 Session pooler(5432, `?connection_limit=1`)로 변경, `syncUser`를 단일 SQL upsert로 변경(3쿼리 → 1쿼리, 첫 사용자 admin 로직 유지),
  콜백 `fetch` 30초 타임아웃, `history.replaceState` 제거.
- **검증**: `/api/health` 4.5~6.7s → 0.4~0.8s. 실제 매직링크(관리자 generate_link)로 브라우저 로그인 → 대시보드 정상 진입 확인.
- **문서**: [`docs/operations/troubleshooting.md`](docs/operations/troubleshooting.md) 항목 4, [`docs/backend/backend-database.md`](docs/backend/backend-database.md), [`docs/auth/login-auth.md`](docs/auth/login-auth.md).

### 매직링크 로그인 전환 (2026-12-28)

- **배경**: 비밀번호 로그인은 사용자를 Supabase Dashboard에서 일일이 등록해야 했다.
- **구현**: `POST /api/auth/magic-link`(Supabase `signInWithOtp`, 신규 사용자 자동 생성, IP당 10분 5회 제한),
  `POST /api/auth/session`(콜백 토큰 → httpOnly 쿠키 + 사용자 동기화), `/login` 매직링크 폼, `/auth/callback` 콜백 페이지,
  인증 미들웨어가 `/auth/callback`을 통과.
- **검증**: mock Supabase + PGlite E2E(otp 호출 인자, 400/429, 세션 교환·쿠키·`/api/auth/me`, 브라우저 콜백 흐름) 및 실제 Supabase 매직링크 로그인 확인.
- **문서**: [`docs/auth/login-auth.md`](docs/auth/login-auth.md).

### Windows Smart App Control 대응 — oxc-transform WASM 폴백 (2026-12-28)

- **배경**: `npm run dev`가 `Cannot find native binding`으로 실패. 실제 원인은 Smart App Control의 파일 차단(CodeIntegrity 3077/3118).
- **구현**: devDependency `@oxc-transform/binding-wasm32-wasi@0.143.0` 추가(네이티브 차단 시 WASM 폴백). Linux/Docker 빌드는 기존 네이티브 사용.
- **검증**: `npm run dev`·`npm run build` 정상(기동 시 WASI ExperimentalWarning만 출력).
- **문서**: [`docs/operations/troubleshooting.md`](docs/operations/troubleshooting.md) 항목 1.

### Fly 앱 이름 정리 (2026-12-28)

- `fly.toml`의 `app`을 `sch6393-hermes`, `primary_region`을 `nrt`로 통일하고 README/.env.example의 참조를 정리.

### Phase 1~8 구현 (2026-12-28)

- **구현**: Nuxt 3 + Prisma(Supabase) 기반 AI Hub —
  Supabase Auth, Worker 프로토콜(register/heartbeat/claim/start/complete/fail/cancel + lease reaper), Windows Python Worker 클라이언트,
  Task 관리, AI Provider 추상화(Hermes/OpenAI 호환 + 재시도 + 사용량 기록), Orchestrator(계획→분배→분석, Tool Registry),
  Workflow 엔진 + cron 스케줄러, 감사 로그, 대시보드 페이지(대시보드/오케스트레이터/워크플로우/설정).
- **검증**: PGlite + mock Supabase + mock Hermes로 실제 빌드 서버 E2E(작업 실행, lease 만료 복구·최대 시도 실패, 실행 중 취소, 오케스트레이터 완주, 워크플로우 2단계, 스케줄 트리거, AI 사용량 기록), `npm run typecheck`·`build`.
- **문서**: `docs/` 전체.

### 프로젝트 초기화 (2026-12-28)

- `first commit` — 프로젝트 README 초기본.

## 릴리스

아직 없음 (Git 태그 없음).
