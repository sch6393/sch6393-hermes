# sch-hermes (AI Hub) — Copilot Instructions (Hub)

이 파일은 이 저장소의 에이전트 가이드 **진입점**이다. 상세 지침은 `.github/` 아래 네 폴더로 나뉜다.

| 폴더 | 내용 | 언제 읽나 |
|---|---|---|
| [`role/`](role/README.md) | 에이전트 정체성·책임·경계 | 항상 |
| [`rule/`](rule/README.md) | 행동·문서 규칙 (`documentation.md`, `behavior.md`) | 항상 |
| [`skill/`](skill/README.md) | 도메인 지식 (`backend`, `auth`, `worker`, `frontend`) | 해당 영역을 만지기 전에 |
| [`workflow/`](workflow/README.md) | 절차 (`feature-dev`, `doc-sync`) | 기능·문서 작업을 시작할 때 |

## 프로젝트 한눈에

- **sch-hermes** — Hermes(Nous Research `hermes-agent`)를 중심으로 한 AI 통합 관리센터 (AI Hub).
- **Web/API** — Nuxt 3 (`pages/` + `server/`), Fly.io 앱 `sch6393-hermes` (region `nrt`, 512MB, **1대만**).
- **DB** — Supabase Postgres(Prisma) 컨트롤 플레인. `DATABASE_URL`/`DIRECT_URL`은 **Session pooler(5432)** + `connection_limit=1` (Transaction pooler 6543은 이 네트워크에서 느려 로그인 멈춤의 원인이었다).
- **Auth** — Supabase 매직링크. secret key(`sb_secret_...`)는 서버 전용. 첫 로그인 사용자가 admin.
- **AI** — 로그인 사용자가 `/settings`에서 Provider(OpenAI·Anthropic·DeepSeek·Gemini·Grok·OpenRouter 등)와 API 키를 등록(키는 AES-256-GCM 암호화, `AI_KEY_ENCRYPTION_SECRET`)해 모델을 선택. **PC 로컬 Hermes 게이트웨이**(`hermes gateway` + 터널, [docs/worker/hermes-pc-gateway.md](../docs/worker/hermes-pc-gateway.md))가 `HERMES_API_URL`/`HERMES_DASHBOARD_URL` 로 연결되면 사용자별 Hermes 프로필로 키를 동기화하고 호출을 `{HERMES_API_URL}/p/<profile>/v1` 로 라우팅(실패/미연결 시 직접 호출 폴백). Fly Hermes 앱(`sch6393-hermes-agent`)은 결제 문제로 삭제(보류). 채팅 이력(세션)과 사용자 레이어(페르소나·지식)는 `/chat` · `/settings` — [docs/architecture/hermes-integration.md](../docs/architecture/hermes-integration.md) · [docs/backend/chat-layers.md](../docs/backend/chat-layers.md).
- **백그라운드 Runner** — `server/plugins/`의 lease-reaper(15s)·orchestrator-runner(3s)·workflow-runner(3s)·scheduler(30s). 프로세스 내 실행 → 머신 2대 이상이면 중복 실행.
- **배포** — GitHub Actions(`.github/workflows/deploy-hub.yml`·`deploy-hermes-agent.yml`·`hub-secrets.yml`). 이 PC 는 스마트 앱 컨트롤이 `flyctl.exe` 를 막으므로 로컬 flyctl 대신 Actions 를 쓴다. 마이그레이션만 로컬 `npx prisma migrate deploy`.
- **Worker** — Windows PC의 `worker-client/windows/worker.py` (Python 표준 라이브러리만, outbound HTTPS pull). executor: `echo`, `hermes`.
- **문서** — `docs/` 한국어, 카테고리 폴더. 인덱스 [`docs/README.md`](../docs/README.md). 변경 이력 [`VERSION_HISTORY.md`](../VERSION_HISTORY.md) (한국어, 최신순, 버전은 git 태그가 정본).
- **트러블슈팅 요약** — Windows Smart App Control이 oxc 네이티브 바이너리를 차단 → `@oxc-transform/binding-wasm32-wasi` devDependency로 폴백; pooler 리전(`eu-west-1`)·직접 연결 IPv6 전용 → [docs/operations/troubleshooting.md](../docs/operations/troubleshooting.md).

## 항상 적용되는 규칙

- **문서 동기화** — 소스 → `docs/<카테고리>/<문서>.md`(새 문서면 `docs/README.md` 인덱스) → `README.md` → `VERSION_HISTORY.md`(`## 미릴리스`에만) → `.github/` 허브·폴더. [`rule/documentation.md`](rule/documentation.md).
- **버전 추측 금지** — `VERSION_HISTORY.md`에 다음 버전 번호를 만들지 않는다. 사용자가 `v*` 태그로 릴리스한다.
- **커밋/푸시는 요청 시에만, 항상 `main`에 직접** — 별도 브랜치를 만들지 않고 `main`에 커밋 후 `git push origin main`. 메시지는 `feat:|fix:|chore:|docs:` + `Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>` 트레일러.
- **비밀값 금지** — `.env`, `worker-client/windows/config.json`·`state.json` 커밋 금지, 문서·`fly.toml`에 키 하드코딩 금지.
- **검증** — 코드 변경 후 `npm run typecheck` (필요 시 `npm run build`), Python 변경 후 `py -3 -m py_compile`. 실행하지 않은 검증을 통과했다고 하지 않는다.
- **작업 범위** — 요청에 필요한 만큼 정확하게. 관련 없는 기존 문제는 건드리지 않되 내 변경이 만든 버그는 고친다.

## 읽는 순서

1. [`role/README.md`](role/README.md)
2. [`rule/README.md`](rule/README.md)
3. 변경할 영역의 [`skill/*.md`](skill/README.md)
4. 기능·문서 작업이면 [`workflow/README.md`](workflow/README.md)
5. 상세 동작은 [`docs/README.md`](../docs/README.md) 인덱스에서 해당 문서
