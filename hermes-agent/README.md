# Hermes Agent 앱 (Fly.io) — 배포 가이드

> **현재 상태 (보류·삭제됨)**: Fly 앱 `sch6393-hermes-agent` 는 결제수단 요구(403) 때문에 삭제했고,
> 지금은 **PC 로컬 Hermes 게이트웨이 + 터널** 방식으로 연결한다 → [`docs/worker/hermes-pc-gateway.md`](../docs/worker/hermes-pc-gateway.md).
> 이 문서는 다시 Fly 앱으로 돌아갈 때의 절차다.

AI Hub(`sch6393-hermes`)의 **에이전트 런타임**을 별도 Fly 앱으로 배포한다.
공식 이미지 `nousresearch/hermes-agent:stable` 를 그대로 쓰고, Web 앱과 6PN 사설망으로만 통신한다. **공개 IP 는 만들지 않는다.**

```
[sch-hermes 웹앱] ──6PN──▶ sch6393-hermes-agent (gateway)
   관리:  http://sch6393-hermes-agent.internal:9120  (Webapp REST API, X-Hermes-Session-Token)
   추론:  http://sch6393-hermes-agent.internal:8642/p/<profile>/v1  (프로필별 API_SERVER_KEY)
```

핵심 구조:
- **웹 대시보드에서 사용자가 등록한 Provider 키**가 Hermes 의 **사용자 전용 에이전트(profile)** 로 동기화된다.
  - `POST {webapp}/api/profiles` → `profiles/u<userId>` 생성 (`mirror_credentials: false`)
  - `PUT {webapp}/api/env?profile=...` → `OPENAI_API_KEY`·`ANTHROPIC_API_KEY`·`DEEPSEEK_API_KEY`·`GEMINI_API_KEY`·`XAI_API_KEY`·`OPENROUTER_API_KEY` + 프로필 전용 `API_SERVER_KEY`
- Hub 의 AI 호출은 `{api}/p/<profile>/v1/chat/completions` 로 `model` + `provider` 를 함께 보내고, Hermes 가 그 프로필의 키로 해당 프로바이더를 호출한다. 실패하면 Hub 가 직접 호출로 폴백한다.
- 프로필마다 메모리·세션·스킬·설정이 완전히 분리된다.

## 배포 = GitHub Actions (flyctl 로컬 실행 불필요)

`flyctl.exe` 는 코드 서명이 없어 Windows 스마트 앱 컨트롤이 로컬 실행을 막는다.
그래서 배포는 GitHub Actions 러너에서 실행한다: [`.github/workflows/deploy-hermes-agent.yml`](../.github/workflows/deploy-hermes-agent.yml).

### 1. GitHub 저장소 시크릿 3개 등록

저장소 → **Settings → Secrets and variables → Actions → New repository secret**

| Secret | 값 |
|---|---|
| `FLY_API_TOKEN` | Fly.io 대시보드(https://fly.io/user/personal_access_tokens)에서 생성한 토큰. 값 전체(`FlyV1 ` 포함)를 그대로 붙여넣는다 |
| `HERMES_API_SERVER_KEY` | Hermes 기본 에이전트 API 키 (임의 64자 hex) |
| `HERMES_DASHBOARD_SESSION_TOKEN` | Hub ↔ Hermes Webapp 관리 API 용 토큰 (임의 64자 hex) |

임의의 64자 hex 2개 생성 (PowerShell):

```powershell
1..2 | ForEach-Object { [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N') }
```

> Hub 의 다른 시크릿(`DATABASE_URL` 등)을 GitHub 에서 Fly 로 처음 올려야 한다면 [`.github/workflows/hub-secrets.yml`](../.github/workflows/hub-secrets.yml) 를 사용한다.
> 같은 이름의 저장소 시크릿을 등록하고 **Actions → Sync Hub secrets → Run workflow**. (비어 있는 시크릿은 건너뛴다.)

### 2. 워크플로 실행

**Actions → Deploy Hermes Agent (sch6393-hermes-agent) → Run workflow** (`hermes-agent/**` 를 수정해 push 하면 자동 실행된다).

워크플로가 멱등하게 처리하는 것:
1. Fly 앱 `sch6393-hermes-agent` 생성 (Hub 앱과 같은 org)
2. 볼륨 `hermes_data` 생성 (`nrt`, 1GB — Fly 무료 플랜 한도) → 컨테이너 `/opt/data`
3. Hermes 앱 시크릿 설정: `API_SERVER_KEY`, `HERMES_DASHBOARD_SESSION_TOKEN`
4. `flyctl deploy -a sch6393-hermes-agent --config hermes-agent/fly.toml`
5. 게이트웨이 API 서버(`:8642`) 준비 대기 (`flyctl machine exec` + container 안 `curl /health`)
6. `hermes config set` 으로 Webapp(관리 REST API) 활성화 후 재시작
   - `webapp.enabled true`, `webapp.host 0.0.0.0`, `webapp.port 9120`, `gateway.multiplex_profiles true`
7. `:9120/api/status` 200 확인
8. Hub 앱 시크릿 설정: `HERMES_API_URL`, `HERMES_DASHBOARD_URL`, `HERMES_DASHBOARD_SESSION_TOKEN`, `HERMES_API_KEY`

> `deploy-hermes-agent` 은 Hub 앱 시크릿을 즉시 set 하며, Hub 머신이 한 번 재시작된다.

### 3. 직접 확인 (선택)

로컬에서 flyctl 을 못 쓰는 환경이면 Fly 대시보드 또는 Actions 로그로 확인한다.
`hermes config set` 이 적용됐는지는 워크플로 7단계(`:9120/api/status` 200)가 통과하는지로 판단한다.

## Hub(`sch6393-hermes`) 연결 값 (워크플로가 설정)

| Secret | 값 |
|---|---|
| `HERMES_API_URL` | `http://sch6393-hermes-agent.internal:8642` |
| `HERMES_DASHBOARD_URL` | `http://sch6393-hermes-agent.internal:9120` |
| `HERMES_DASHBOARD_SESSION_TOKEN` | Hermes 앱과 같은 값 |
| `HERMES_API_KEY` | Hermes 앱의 `API_SERVER_KEY` 와 같은 값 |

선택(저장소 시크릿 → `Sync Hub secrets` 로 반영):
- `HERMES_ROUTE_DISABLED=true` — 키 동기화만 하고 Hub 호출은 Hermes 를 거치지 않게 한다.
- `HERMES_SYNC_DISABLED=true` — 동기화 자체를 끈다(둘 다 off → 완전히 독립).

로컬 `.env` 도 같은 이름으로 채우면 로컬에서도 동일하게 동작한다 (`http://127.0.0.1:8642` / `http://127.0.0.1:9120`).

## 4. 사용

1. Hub 로그인 → `/settings` → **Hermes 에이전트 (사용자별 프로필)** 카드 → `지금 동기화`.
   - 각 사용자의 첫 동기화 때 `profiles/u<userId>` 가 만들어지고 키가 기록된다.
2. Provider를 추가/수정/삭제하면 자동으로 다시 동기화된다.
3. `/chat`에서 모델을 고르면 Hub가 Hermes 프로필 경유로 호출한다(실패 시 직접 호출 폴백).

## 프로바이더 매핑

| Hub Provider (호스트/이름) | Hermes provider slug | Hermes .env 변수 |
|---|---|---|
| openai (`api.openai.com`) | `openai-api` | `OPENAI_API_KEY` |
| anthropic (`api.anthropic.com`) | `anthropic` | `ANTHROPIC_API_KEY` |
| deepseek (`api.deepseek.com`) | `deepseek` | `DEEPSEEK_API_KEY` |
| gemini (`generativelanguage.googleapis.com`) | `gemini` | `GEMINI_API_KEY` |
| xai (`api.x.ai`) | `xai` | `XAI_API_KEY` |
| openrouter (`openrouter.ai`) | `openrouter` | `OPENROUTER_API_KEY` |

- 그 외 **Custom 엔드포인트**는 Hermes 로 동기화하지 않고 Hub 가 직접 호출한다.
- **Nous Portal** 은 OAuth(`hermes auth add nous` / `hermes setup --portal`)가 필요해 API 키 동기화 대상에서 제외한다.

## 수동 flyctl 로 배포하는 경우 (다른 PC / WSL / CI 밖에서)

```powershell
fly apps create sch6393-hermes-agent --org <org>
fly volumes create hermes_data -a sch6393-hermes-agent -r nrt -s 1
fly secrets set -a sch6393-hermes-agent API_SERVER_KEY=<64-hex> HERMES_DASHBOARD_SESSION_TOKEN=<64-hex>
fly deploy -a sch6393-hermes-agent -c hermes-agent/fly.toml
fly ssh console -a sch6393-hermes-agent -C "hermes config set webapp.enabled true"
fly ssh console -a sch6393-hermes-agent -C "hermes config set webapp.host 0.0.0.0"
fly ssh console -a sch6393-hermes-agent -C "hermes config set webapp.port 9120"
fly ssh console -a sch6393-hermes-agent -C "hermes config set gateway.multiplex_profiles true"
fly apps restart sch6393-hermes-agent
fly secrets set -a sch6393-hermes `
  HERMES_API_URL="http://sch6393-hermes-agent.internal:8642" `
  HERMES_DASHBOARD_URL="http://sch6393-hermes-agent.internal:9120" `
  HERMES_DASHBOARD_SESSION_TOKEN="<같은 값>" `
  HERMES_API_KEY="<API_SERVER_KEY>"
```

## 트러블슈팅

- `hermes` 프로필 생성이 401/403 → `HERMES_DASHBOARD_SESSION_TOKEN` 불일치, 또는 `webapp` 미활성(워크플로 6단계 확인).
- `/api/hermes/sync` 가 502 → Actions 로그 또는 `flyctl logs -a sch6393-hermes-agent`.
- API 라우트가 404 `profile_not_served` → 프로필 생성 여부 및 `gateway.multiplex_profiles` 확인.
- 메모리 부족(OOM) → `hermes-agent/fly.toml`의 `memory`를 올리고(512mb → 1gb) 다시 배포한다.
- 배포 실패 시 워크플로 로그에 `flyctl logs -a sch6393-hermes-agent` 안내가 뜬다.
