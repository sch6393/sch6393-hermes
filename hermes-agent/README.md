# Hermes Agent 앱 (Fly.io) — 배포 가이드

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

## 1. 앱·볼륨 생성

```powershell
fly apps create sch6393-hermes-agent --org son-changhan
fly volumes create hermes_data -a sch6393-hermes-agent -r nrt -s 1
```

> 공개 IP 는 만들지 않는다 (`fly ips allocate` 금지).

## 2. Hermes 앱 시크릿

```powershell
$API_KEY = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
$SESSION_TOKEN = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
fly secrets set -a sch6393-hermes-agent API_SERVER_KEY=$API_KEY HERMES_DASHBOARD_SESSION_TOKEN=$SESSION_TOKEN
```

- `API_SERVER_KEY`: 기본 에이전트용 키(32바이트 hex 이상). Hub 의 `HERMES_API_KEY` 와 같은 값으로 맞춘다.
- `HERMES_DASHBOARD_SESSION_TOKEN`: Hub 가 Webapp 관리 API(`/api/profiles`, `/api/env`)를 호출할 때 쓰는 토큰. Hub 시크릿에도 같은 값.

## 3. 배포

저장소 루트에서:

```powershell
fly deploy -a sch6393-hermes-agent -c hermes-agent/fly.toml
```

## 4. Webapp(관리 API) 활성화 — 최초 1회

API(8642)는 env 로 켜지지만, 관리 REST API를 제공하는 Webapp(9120)은 `config.yaml` 의 `webapp` 설정으로 켜진다.

```powershell
fly ssh console -a sch6393-hermes-agent -C "hermes config set webapp.enabled true"
fly ssh console -a sch6393-hermes-agent -C "hermes config set webapp.host 0.0.0.0"
fly ssh console -a sch6393-hermes-agent -C "hermes config set webapp.port 9120"
fly apps restart sch6393-hermes-agent
```

확인(컨테이너 안에서):

```powershell
fly ssh console -a sch6393-hermes-agent -C "curl -s -o /dev/null -w %{http_code} localhost:8642/health"
fly ssh console -a sch6393-hermes-agent -C "curl -s -o /dev/null -w %{http_code} localhost:9120/api/status"
```

- `9120/api/status` 는 세션 토큰 없이 `auth_required: true, auth_providers: ["session-token"]` 를 보여주면 정상이다.
- 멀티 에이전트 라우팅(`gateway.multiplex_profiles`)은 프로필이 2개 이상일 때 자동으로 켜진다. 프로필이 1개여도 `/p/<profile>/` 라우트를 쓰려면 한 번 명시해 둔다:
  `fly ssh console -a sch6393-hermes-agent -C "hermes config set gateway.multiplex_profiles true"` 후 `fly apps restart sch6393-hermes-agent`.

## 5. Hub(`sch6393-hermes`)에 연결 시크릿

```powershell
fly secrets set -a sch6393-hermes `
  HERMES_API_URL="http://sch6393-hermes-agent.internal:8642" `
  HERMES_DASHBOARD_URL="http://sch6393-hermes-agent.internal:9120" `
  HERMES_DASHBOARD_SESSION_TOKEN="<Hermes 앱과 같은 SESSION_TOKEN>" `
  HERMES_API_KEY="<Hermes 앱 API_SERVER_KEY>"
```

선택:
- `HERMES_ROUTE_DISABLED=true` — 키 동기화만 하고 Hub 호출은 Hermes 를 거치지 않게 한다.
- `HERMES_SYNC_DISABLED=true` — 동기화 자체를 끈다(둘 다 off → 완전히 독립).

로컬 `.env` 도 같은 이름으로 채우면 로컬에서도 동일하게 동작한다 (`http://127.0.0.1:8642` / `http://127.0.0.1:9120`).

## 6. 사용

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
- **Nous Portal** 은 OAuth(`hermes auth add nous` / `hermes setup --portal`)가 필요해 API 키 동기화 대상에서 제외한다. 컨테이너에서 브라우저 로그인이 어려우므로 필요하면 `fly ssh console -a sch6393-hermes-agent` 로 들어가 device-code 흐름을 진행한다.

## 트러블슈팅

- `hermes` 프로필 생성이 401/403 → `HERMES_DASHBOARD_SESSION_TOKEN` 불일치, 또는 `webapp` 미활성(4단계).
- `/api/hermes/sync` 가 502 → Hermes 앱 로그 확인: `fly logs -a sch6393-hermes-agent`.
- API 라우트가 404 `profile_not_served` → 프로필 생성 여부 및 `gateway.multiplex_profiles` 확인.
- 메모리 부족(OOM) → `fly scale vm shared-cpu-1x --memory 2048 -a sch6393-hermes-agent`.
