# 운영 · 배포

## 환경 구성

| 환경 | 실행 위치 | DB / Auth | 비고 |
|---|---|---|---|
| 로컬 개발 | `npm run dev` (http://localhost:3000) | Supabase (eu-west-1) | `.env` 사용 |
| 프로덕션 Web | Fly.io `sch6393-hermes` (region `nrt`, 512MB, 1대) | Supabase (eu-west-1) | `fly secrets` 사용 |
| Hermes API (예정) | Fly.io 별도 앱 + 볼륨 `/opt/data` | Hermes 자체 SQLite | [hermes-integration](../architecture/hermes-integration.md) |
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

### 1. flyctl 설치·로그인

```powershell
iwr https://fly.io/install.ps1 -useb | iex
fly auth login
```

### 2. 앱 생성

`fly.toml`은 `app = "sch6393-hermes"`, `primary_region = "nrt"`로 맞춰져 있다.

```powershell
fly apps create sch6393-hermes --org <org>
```

### 3. Secrets 설정 (`fly secrets set`)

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
| AI 폴백 (하나 선택) | 사용자별 Provider를 `/settings`에서 등록하는 것이 기본. 폴백으로 `AI_PROVIDER=openai` + `OPENAI_API_KEY` 또는 Hermes 앱 배포 후 `AI_PROVIDER=hermes` + `HERMES_API_URL=http://<hermes-app>.internal:8642` + `HERMES_API_KEY` |
| Hermes 앱 연결 (선택) | `HERMES_API_URL=http://sch6393-hermes-agent.internal:8642`, `HERMES_DASHBOARD_URL=http://sch6393-hermes-agent.internal:9120`, `HERMES_DASHBOARD_SESSION_TOKEN=<Hermes 앱과 동일>`, `HERMES_API_KEY=<Hermes API_SERVER_KEY>` |

- `WORKER_OWNER_EMAIL`(선택)은 비워도 첫 admin에게 Worker가 귀속된다.
- 확인: `fly secrets list` (이름만 표시). 시크릿 설정 시 머신이 재시작된다.
- **시크릿/키는 `fly.toml`에 쓰지 않는다.**

### 4. 배포·확인

```powershell
fly deploy
fly status
fly logs
curl https://sch6393-hermes.fly.dev/api/health    # → {"status":"ok","database":"connected",...}
```

- **머신은 1대만** 유지한다(`fly scale count 1`). Runner(lease-reaper·orchestrator·workflow·scheduler)가 프로세스 내 플러그인이라 2대 이상이면 중복 실행된다. `fly.toml`의 `min_machines_running = 1`이 있어 유휴에도 1대가 계속 켜진다.
- 마이그레이션은 배포에 포함되지 않는다. 로컬에서 `npx prisma migrate deploy`로 먼저 적용한다.
- Supabase Auth → URL Configuration → Redirect URLs에 `https://sch6393-hermes.fly.dev/auth/callback` 추가, Site URL도 배포 도메인으로.

### `fly.toml` 핵심 값

| 항목 | 값 |
|---|---|
| app / region | `sch6393-hermes` / `nrt` |
| build | `Dockerfile` (node:22-alpine 멀티스테이지: `npm ci` → `prisma generate` → `nuxt build` → `.output` + Prisma 엔진 복사) |
| env | `NODE_ENV=production`, `HOST=0.0.0.0`, `PORT=3000` |
| http_service | internal_port 3000, force_https, auto_stop "stop", auto_start, min_machines_running 1 |
| health check | `GET /api/health` 15초 간격, 5초 타임아웃, grace 10초 |
| vm | `shared-cpu-1x`, 512MB |

### 리전·지연 메모

- 현재 Fly `nrt`(도쿄) ↔ Supabase `eu-west-1`(아일랜드)로 거리가 멀어 DB 왕복이 수백 ms 수준이다. 느리면 `primary_region`을 `lhr`/`fra`로 바꿔 재배포하면 된다(DB·도메인 변경 없음).
- 커스텀 도메인을 붙이면 `fly certs add <도메인>` + DNS 설정 후 그 도메인 기준으로 `APP_URL`과 Supabase Redirect URL을 함께 추가한다.

## Hermes 앱 배포 (선택)

Hermes 에이전트 런타임을 별도 Fly 앱(`sch6393-hermes-agent`)으로 띄워 Hub 의 AI 호출을 사용자별 Hermes 프로필로 라우팅한다.
전체 절차·명령은 [`hermes-agent/README.md`](../../hermes-agent/README.md) 에 있다.

요약:
1. `fly apps create sch6393-hermes-agent --org <org>` + `fly volumes create hermes_data -a sch6393-hermes-agent -r nrt -s 1` (공개 IP는 만들지 않음)
2. Hermes 앱 시크릿: `API_SERVER_KEY`, `HERMES_DASHBOARD_SESSION_TOKEN`
3. `fly deploy -a sch6393-hermes-agent -c hermes-agent/fly.toml`
4. 최초 1회 `fly ssh console` 로 `webapp.enabled=true` / `webapp.host=0.0.0.0` / `webapp.port=9120` 설정 후 재시작
5. Hub 시크릿: `HERMES_API_URL=http://sch6393-hermes-agent.internal:8642`, `HERMES_DASHBOARD_URL=http://sch6393-hermes-agent.internal:9120`, `HERMES_DASHBOARD_SESSION_TOKEN=<같은 값>`, `HERMES_API_KEY=<API_SERVER_KEY>`

- 사용자별 프로필 생성·키 동기화는 Hub 가 Webapp 관리 API(`:9120`)로 자동 수행한다 (`/settings` → "지금 동기화").
- `HERMES_ROUTE_DISABLED=true` 로 라우팅만 끌 수 있고, `HERMES_SYNC_DISABLED=true` 로 동기화 자체를 끌 수 있다.
- 상세 아키텍처: [Hermes 연동 설계](../architecture/hermes-integration.md).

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
