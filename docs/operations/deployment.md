# 운영 · 배포

## 환경 구성

| 환경 | 실행 위치 | DB / Auth | 비고 |
|---|---|---|---|
| 로컬 개발 | `npm run dev` (http://localhost:3000) | Supabase (eu-west-1) | `.env` 사용 |
| 프로덕션 Web | Fly.io `sch6393-hermes` (region `nrt`, 256MB, 1대) | Supabase (eu-west-1) | `fly secrets` 사용 · GitHub Actions 로 배포 |
| Hermes API | Fly.io 별도 앱 `sch6393-hermes-agent` + 볼륨 `/opt/data` | Hermes 자체 SQLite | [hermes-integration](../architecture/hermes-integration.md) · [`hermes-agent/README.md`](../../hermes-agent/README.md) |
| PC Worker | Windows PC (`worker-client/windows/worker.py`) | — | outbound HTTPS만 |

## 로컬 실행

```powershell
cd C:\Users\sch6393\Documents\sch-hermes
npm install
Copy-Item .env.example .env   # Supabase 값 입력 (아래 표)
npx prisma migrate deploy     # DIRECT_URL(세션 풀러 5432) 사용
npm run dev                   # http://localhost:3000
```

1. Supabase Auth → URL Configuration → Redirect URLs에 `http://localhost:3000/auth/callback` 등록.
2. http://localhost:3000/login 에서 이메일 입력 → 메일의 링크 클릭 → 대시보드(첫 사용자 admin).
3. Worker 연결은 [worker-client](../worker/worker-client.md).

### `.env` 작성 (로컬)

| 변수 | 값 |
|---|---|
| `DATABASE_URL` | `postgresql://postgres.<ref>:<pw>@aws-0-<region>.pooler.supabase.com:5432/postgres?connection_limit=1` (Session pooler) |
| `DIRECT_URL` | 같은 세션 풀러 주소 (마이그레이션용) |
| `SUPABASE_URL` | `https://<ref>.supabase.co` |
| `SUPABASE_SECRET_KEY` | `sb_secret_...` (서버 전용, 절대 커밋/노출 금지) |
| `APP_URL` | 비워 두면 요청 origin 사용 (로컬은 비우기, 배포는 `https://sch6393-hermes.fly.dev`) |
| `WORKER_TOKEN_PEPPER` | 임의 64자 hex |
| `WORKER_REGISTRATION_TOKEN` | 임의 토큰 (Worker `config.json`의 `registrationToken`과 동일) |
| `AI_KEY_ENCRYPTION_SECRET` | (선택) 로그인 사용자의 AI Provider API 키 암호화(AES-256-GCM) 키. 비우면 `WORKER_TOKEN_PEPPER`를 사용한다. **한 번 정하면 바꾸지 않는다**(바꾸면 저장된 키 복호화 실패 → 사용자가 다시 입력) |
| `HERMES_API_URL` / `HERMES_DASHBOARD_URL` / `HERMES_DASHBOARD_SESSION_TOKEN` | Hermes 앱(별도 Fly 앱) 연결 — [Hermes 앱 배포](#hermes-앱-배포-선택) |
| `AI_PROVIDER` / `HERMES_API_KEY` | 사용자별 Provider를 `/settings`에서 등록하면 그 설정이 우선한다. 아래 env는 **폴백**(Hermes 배포 전이면 `AI_PROVIDER=openai` + `OPENAI_API_KEY`) |

pooler host/리전은 Supabase Dashboard → **Connect**에 표시된 실제 값이다. 이 프로젝트는 리전 `eu-west-1` → `aws-0-eu-west-1.pooler.supabase.com`.

## Fly.io 배포

**기본 경로는 GitHub Actions** 다. 이 PC 의 Windows 스마트 앱 컨트롤이 서명 없는 `flyctl.exe` 실행을 막기 때문이다
(→ [troubleshooting](troubleshooting.md) 항목 참고). 로컬 Node 는 정상이므로 마이그레이션은 로컬에서 실행한다.

### A. GitHub Actions (기본)

| 워크플로 | 트리거 | 하는 일 |
|---|---|---|
| [`.github/workflows/deploy-hub.yml`](../../.github/workflows/deploy-hub.yml) | `main` push(앱 코드 경로) · 수동 | Hub 앱 `sch6393-hermes` 배포 (`flyctl deploy --remote-only --ha=false`) |
| [`.github/workflows/deploy-hermes-agent.yml`](../../.github/workflows/deploy-hermes-agent.yml) | `main` push(`hermes-agent/**`) · 수동 | Hermes 앱 생성·볼륨·시크릿·배포·Webapp 설정 + Hub 연결 시크릿 |
| [`.github/workflows/hub-secrets.yml`](../../.github/workflows/hub-secrets.yml) | 수동 전용 | 저장소 시크릿에 넣어 둔 Hub 환경변수 값을 Fly 앱 시크릿으로 반영 |

저장소 → **Settings → Secrets and variables → Actions** 에 등록할 시크릿:

| Secret | 값 |
|---|---|
| `FLY_API_TOKEN` | **필수.** Fly.io 대시보드(https://fly.io/user/personal_access_tokens)에서 생성한 토큰(값 전체). `fly tokens create org` 로 만든 토큰도 가능(로컬 flyctl 이 되는 환경에서) |
| `HERMES_API_SERVER_KEY` | Hermes 앱 `API_SERVER_KEY` (임의 64자 hex) |
| `HERMES_DASHBOARD_SESSION_TOKEN` | Hub ↔ Hermes Webapp 관리 API 토큰 (임의 64자 hex) |
| Hub 환경변수 (선택) | `hub-secrets.yml` 로 반영할 때만: `DATABASE_URL`, `DIRECT_URL`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `APP_URL`, `WORKER_TOKEN_PEPPER`, `WORKER_REGISTRATION_TOKEN`, `AI_KEY_ENCRYPTION_SECRET` 등 |

- Actions → **Deploy Hub (sch6393-hermes)** → Run workflow 로 수동 배포할 수 있다. 앱 코드를 push 하면 자동 실행된다.
- **머신은 1대만** 유지한다(`--ha=false`). Runner(lease-reaper·orchestrator·workflow·scheduler)가 프로세스 내 플러그인이라 2대 이상이면 중복 실행된다. `fly.toml`의 `min_machines_running = 1`이 있어 유휴에도 1대가 계속 켜진다.
- 마이그레이션은 배포에 포함되지 않는다. 로컬에서 `npx prisma migrate deploy`로 먼저 적용한다.
- Supabase Auth → URL Configuration → Redirect URLs에 `https://sch6393-hermes.fly.dev/auth/callback` 추가, Site URL도 배포 도메인으로.
- 배포 확인: `curl https://sch6393-hermes.fly.dev/api/health` → `{"status":"ok","database":"connected",...}`

### B. 로컬 flyctl (다른 PC · WSL · 스마트 앱 컨트롤을 끈 경우)

```powershell
iwr https://fly.io/install.ps1 -useb | iex   # PowerShell 5.1 에서는 pwsh 없이 그대로 실행
fly auth login
fly deploy --remote-only --ha=false
```

Hub 앱 시크릿 (`fly secrets set -a sch6393-hermes ...`):

| Secret | 값 |
|---|---|
| `DATABASE_URL` | `.env`의 **Session pooler 5432** URL(`?connection_limit=1`) |
| `DIRECT_URL` | `.env`의 `DIRECT_URL` |
| `SUPABASE_URL` | `.env` 값 |
| `SUPABASE_SECRET_KEY` | `.env` 값 |
| `WORKER_TOKEN_PEPPER` | `.env` 값 (로컬과 같게 두면 기존 Worker 재등록 불필요) |
| `WORKER_REGISTRATION_TOKEN` | `.env` 값 |
| `APP_URL` | `https://sch6393-hermes.fly.dev` |
| `AI_KEY_ENCRYPTION_SECRET` | (권장) 64자 hex. 사용자가 입력한 AI Provider API 키 암호화 키. 생략 시 `WORKER_TOKEN_PEPPER` 사용 |
| AI 폴백 (하나 선택) | 사용자별 Provider를 `/settings`에서 등록하는 것이 기본. 폴백으로 `AI_PROVIDER=openai` + `OPENAI_API_KEY` 또는 `AI_PROVIDER=hermes` + `HERMES_API_URL` + `HERMES_API_KEY` |
| Hermes 앱 연결 | `HERMES_API_URL=http://sch6393-hermes-agent.internal:8642`, `HERMES_DASHBOARD_URL=http://sch6393-hermes-agent.internal:9120`, `HERMES_DASHBOARD_SESSION_TOKEN=<Hermes 앱과 동일>`, `HERMES_API_KEY=<Hermes API_SERVER_KEY>` |

- `WORKER_OWNER_EMAIL`(선택)은 비워도 첫 admin에게 Worker가 귀속된다.
- 확인: `fly secrets list` (이름만 표시). 시크릿 설정 시 머신이 재시작된다.
- **시크릿/키는 `fly.toml`에 쓰지 않는다.**

### `fly.toml` 핵심 값

| 항목 | 값 |
|---|---|
| app / region | `sch6393-hermes` / `nrt` |
| build | `Dockerfile` (node:22-alpine 멀티스테이지: `npm ci` → `prisma generate` → `nuxt build` → `.output` + Prisma 엔진 복사) |
| env | `NODE_ENV=production`, `HOST=0.0.0.0`, `PORT=3000` |
| http_service | internal_port 3000, force_https, auto_stop "stop", auto_start, min_machines_running 1 |
| health check | `GET /api/health` 15초 간격, 5초 타임아웃, grace 10초 |
| vm | `shared-cpu-1x`, 256MB (Fly 비용 절감 — 메모리 부족 시 512MB로 올린다) |

### 리전·지연 메모

- 현재 Fly `nrt`(도쿄) ↔ Supabase `eu-west-1`(아일랜드)로 거리가 멀어 DB 왕복이 수백 ms 수준이다. 느리면 `primary_region`을 `lhr`/`fra`로 바꿔 재배포하면 된다(DB·도메인 변경 없음).
- 커스텀 도메인을 붙이면 `fly certs add <도메인>` + DNS 설정 후 그 도메인 기준으로 `APP_URL`과 Supabase Redirect URL을 함께 추가한다.

## Hermes 연결

**현재: PC 로컬 Hermes 게이트웨이 + 터널** — 절차는 [`docs/worker/hermes-pc-gateway.md`](../worker/hermes-pc-gateway.md).
Fly 앱(`sch6393-hermes-agent`)은 삭제했다(다시 쓸 때만 [`hermes-agent/README.md`](../../hermes-agent/README.md)).

PC 절차 요약:
1. PC Hermes: `webapp.enabled=true`·`webapp.host=127.0.0.1`·`webapp.port=9120`·`gateway.multiplex_profiles=true`,
   `.env` 에 `API_SERVER_ENABLED=true`·`API_SERVER_HOST=127.0.0.1`·`API_SERVER_KEY`·`HERMES_DASHBOARD_SESSION_TOKEN`
2. `hermes gateway install` → `hermes gateway start` (백그라운드)
3. Tailscale Funnel: `tailscale funnel --bg 8642` + `tailscale funnel --set-path /api 9120` → `https://<host>`
4. 저장소 시크릿 `HERMES_API_URL`·`HERMES_DASHBOARD_URL` = `https://<host>`, `HERMES_API_SERVER_KEY`·`HERMES_DASHBOARD_SESSION_TOKEN` = PC Hermes 와 같은 값
5. Actions → **Sync Hub secrets** → Hub 재시작 → `/settings` Hermes 카드 → "지금 동기화"

- Hub 시크릿 이름: `HERMES_API_URL`, `HERMES_DASHBOARD_URL`, `HERMES_API_KEY`(← 저장소의 `HERMES_API_SERVER_KEY`), `HERMES_DASHBOARD_SESSION_TOKEN`.
- 사용자별 프로필 생성·키 동기화는 Hub 가 Webapp 관리 API(`/api/profiles`, `/api/env`)로 자동 수행한다.
- `HERMES_ROUTE_DISABLED=true` 로 라우팅만 끌 수 있고, `HERMES_SYNC_DISABLED=true` 로 동기화 자체를 끌 수 있다.
- 상세 아키텍처: [Hermes 연동 설계](../architecture/hermes-integration.md).

### (보류) Fly Hermes 앱 방식

이전에는 별도 Fly 앱(`sch6393-hermes-agent`, 머신 512MB·볼륨 1GB)으로 배포했다. Fly 무료 플랜에서 새 머신 생성에
결제수단이 필요해(403 `We need your payment information`) PC 통합 방식으로 전환했고, 앱·볼륨은 삭제했다
(워크플로 `delete-hermes-agent.yml`). 다시 쓰려면 `hermes-agent/README.md` + `deploy-hermes-agent.yml`.

## 마이그레이션

```powershell
npx prisma migrate dev --name <name>   # 개발 중 (스키마 변경)
npx prisma migrate deploy              # 적용 (DIRECT_URL)
```

- Supabase pooler에서 `prisma migrate diff`가 P1017로 실패하는 경우가 있어, 마이그레이션 SQL을 수동 작성해 커밋하기도 했다(`20261228091500_orchestrator_runs`).
- 컬럼/테이블 변경 후에는 `npx prisma generate`로 클라이언트를 재생성한다(개발 서버가 실행 중이면 Windows에서 엔진 파일 잠금으로 EPERM이 날 수 있음 → dev 서버 중지 후 실행).

## 관련 문서

- [트러블슈팅](troubleshooting.md)
- [Hermes 연동 설계](../architecture/hermes-integration.md) · [로그인/인증](../auth/login-auth.md)
- [Worker 클라이언트](../worker/worker-client.md)
