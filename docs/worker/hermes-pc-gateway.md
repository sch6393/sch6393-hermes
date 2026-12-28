# PC Hermes 게이트웨이 + 터널 (Fly Hermes 앱 대체)

Hermes 에이전트를 Fly 에 따로 띄우지 않고 **실행 PC 에 설치된 Hermes** 를 그대로 게이트웨이로 돌려,
터널을 통해 Hub(`sch6393-hermes`)가 그 Hermes 에 연결하는 구성이다.

```
[Hub: sch6393-hermes (Fly, 256MB x1)]
   ├─ 채팅/오케스트레이터 ──▶ https://<tunnel-host>/p/<profile>/v1/chat/completions   (Hermes API 서버 :8642)
   └─ 프로필·키 동기화   ──▶ https://<tunnel-host>/api/profiles, /api/env?profile=... (Hermes Webapp :9120)
                                     ▲
                        [PC] Tailscale Funnel (또는 Cloudflare Tunnel)
                                     │
                        Hermes gateway (127.0.0.1:8642, 127.0.0.1:9120)
                           + Worker(worker.py) — `hermes` executor 는 PC의 hermes.exe 직접 실행
                           + Hermes 데이터: %LOCALAPPDATA%\hermes (볼륨/비용 불필요)
```

- Fly 의 `sch6393-hermes-agent` 앱·볼륨은 **삭제**했다(다시 쓸 계획이면 [hermes-agent/README.md](../../hermes-agent/README.md)).
- PC 가 꺼져 있으면 Hub 는 자동으로 **직접 호출(사용자 Provider 키)** 로 폴백하므로 채팅/오케스트레이터는 계속 동작한다.
- Hub 가 Hermes 에 연결되지 않은 상태(`HERMES_*` 미설정/무응답)에서도 동일하게 직접 호출로 동작한다.

## 1. Hermes 게이트웨이 설정 (PC, Windows)

```powershell
$hermes = "C:\Users\sch6393\AppData\Local\Programs\Hermes Go\runtime\bin\hermes.exe"

# 관리 REST API(Webapp) + 사용자별 프로필 라우팅
& $hermes config set webapp.enabled true
& $hermes config set webapp.host 127.0.0.1
& $hermes config set webapp.port 9120
& $hermes config set gateway.multiplex_profiles true

# 토큰 2개 생성 (Hub 시크릿과 같은 값을 쓴다)
$apiKey    = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
$dashToken = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')

# OpenAI 호환 API 서버 (:8642) — 토큰은 .env 로 저장된다(UPPER_SNAKE 는 자동으로 .env)
& $hermes config set API_SERVER_ENABLED true
& $hermes config set API_SERVER_HOST 127.0.0.1
& $hermes config set API_SERVER_KEY $apiKey
& $hermes config set HERMES_DASHBOARD_SESSION_TOKEN $dashToken
```

- PC Hermes 를 CLI/Desktop 으로 직접 쓸 때의 모델·Provider 키는 `hermes model` 등으로 설정해 둔다.
  Hub 경유 요청은 요청마다 `provider` + `model` 을 보내고, 그 키는 Hub 가 **프로필별 `.env`** 로 동기화한다.
- `API_SERVER_HOST`/`webapp.host` 는 **127.0.0.1** 로 둔다 — 외부 노출은 터널이 담당한다.

## 2. 게이트웨이를 백그라운드로 실행

```powershell
& $hermes gateway install   # Windows 예약 작업(서비스) 등록
& $hermes gateway start
& $hermes gateway status
```

- 포그라운드로 띄우려면 `& $hermes gateway run`.
- 확인: `curl.exe -s http://127.0.0.1:8642/health` → `{"status":"ok",...}`,
  `curl.exe -s http://127.0.0.1:9120/api/status` → 200(JSON).

## 3. 터널 (Tailscale Funnel 권장)

고정 주소가 필요하므로 **Tailscale Funnel** 을 권장한다 (Cloudflare Tunnel 은 도메인/네임드 터널 필요).

```powershell
winget install --id Tailscale.Tailscale --source winget
tailscale up          # 브라우저 로그인(처음 1회)

# 루트 → Hermes API(8642), /api/* → Hermes Webapp(9120)
tailscale funnel --bg 8642
tailscale funnel --set-path /api 9120
tailscale funnel status
```

- 출력되는 주소는 `https://<pc-name>.<tailnet>.ts.net` 형태다. 이 주소를 `<host>` 로 쓴다.
- 처음 실행 시 HTTPS/Funnel 활성화 안내 링크가 나오면 브라우저에서 허용한다.
- 라우팅 근거: Hub 는 API 서버를 `/p/<profile>/v1/...`·`/health` 로, Webapp 을 `/api/...` 로만 호출한다.
- Cloudflare Tunnel 대안(도메인이 있을 때): 네임드 터널 ingress 를 이렇게 둔다.

```yaml
ingress:
  - hostname: hermes-aihub.example.com
    path: /api/*
    service: http://127.0.0.1:9120
  - hostname: hermes-aihub.example.com
    service: http://127.0.0.1:8642
  - service: http_status:404
```

## 4. GitHub 저장소 시크릿 → Hub 반영

저장소 → **Settings → Secrets and variables → Actions**:

| Secret | 값 |
|---|---|
| `HERMES_API_URL` | `https://<host>` |
| `HERMES_DASHBOARD_URL` | `https://<host>` |
| `HERMES_API_SERVER_KEY` | 위 `$apiKey` (기존 값 덮어쓰기) |
| `HERMES_DASHBOARD_SESSION_TOKEN` | 위 `$dashToken` (기존 값 덮어쓰기) |

그 다음 Actions → **Sync Hub secrets (sch6393-hermes)** → Run workflow.
→ Hub 에 `HERMES_API_URL`·`HERMES_DASHBOARD_URL`·`HERMES_API_KEY`·`HERMES_DASHBOARD_SESSION_TOKEN` 이 설정되고 머신이 재시작된다.

## 5. 동작 확인

1. Hub 로그인 → `/settings` → **Hermes 에이전트 (사용자별 프로필)** 카드가 `Hermes 연결됨` / `Hermes 경유 라우팅` 으로 표시
2. **지금 동기화** → PC Hermes 에 `profiles/u<userId>` 가 만들어지고 Provider 키가 기록됨
3. `/chat` 에서 대화 → 응답이 Hermes 프로필을 거쳐 생성됨 (실패하면 Hub 가 직접 호출로 폴백)

## 보안 주의

- Hermes API 서버는 **PC 의 터미널·파일 도구까지 접근 권한**을 준다. 터널로 공개되는 주소와 토큰은 비밀번호처럼 다룬다
  (토큰은 32바이트 이상 랜덤, 저장소/문서에 커밋 금지). 필요 없을 때는 터널을 내려 둔다(`tailscale funnel status` 로 확인 후 설정 해제).
- Hermes 위험 명령 승인은 Hermes `approvals` 정책을 따른다(`hermes config`).
- PC 가 절전/종료되면 Hermes 경유는 자동으로 폴백된다.

## 트러블슈팅

| 증상 | 확인 |
|---|---|
| Hub `/api/hermes/sync` 502 / 401 | PC Hermes `.env` 의 `HERMES_DASHBOARD_SESSION_TOKEN` 과 저장소 시크릿이 같은지, `webapp.enabled=true` 후 게이트웨이 재시작했는지 |
| `/api/profiles` 404 `profile_not_served` | `gateway.multiplex_profiles=true` + 게이트웨이 재시작 |
| 채팅은 되는데 Hermes 를 안 탐 | `/settings` Hermes 카드의 `routing` 상태 확인 (`HERMES_ROUTE_DISABLED` 가 `true` 아닌지) |
| 프로필 생성이 오래 걸림 | 첫 생성 때 스킬 시딩으로 20초 이상 걸릴 수 있음(타임아웃 넉넉히) |

## 관련 문서

- [Hermes 연동 설계](../architecture/hermes-integration.md)
- [Worker 클라이언트](worker-client.md) · [AI Provider](../backend/ai-provider.md) · [배포/운영](../operations/deployment.md)
