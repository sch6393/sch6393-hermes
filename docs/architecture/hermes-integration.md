# Hermes 연동 설계

AI Hub는 **Hermes(Nous Research `hermes-agent`)를 에이전트 런타임**으로 두고, Hermes가 다루지 않는
멀티유저·작업큐·감사 영역만 Hub가 소유한다.

> 참고: Hermes 자체에도 Desktop/Webapp UI가 있지만 **단일 사용자(로컬/게이트웨이)용**이다.
> 여기서 만드는 **멀티유저 웹 관리 대시보드**는 Hub(`sch-hermes`)이며, Hermes는 그 뒤의 에이전트 런타임이다.

## 역할 분담

| 요구사항 | 담당 | 비고 |
|---|---|---|
| AI 추론 / 계획 / 결과 분석 | **Hermes API Server** (사용자 프로필 경유) 또는 사용자 AI Provider 직접 호출 | `server/utils/ai.ts`, `server/utils/hermes.ts` |
| 에이전트 세션·메모리·스킬·cron | Hermes **사용자별 프로필**(`profiles/u<userId>/`) | Hub DB에 저장하지 않음 |
| 사용자별 AI Provider 키 관리 | **Hub** (`ai_providers`) → Hermes 프로필 `.env` 로 동기화 | [ai-provider](../backend/ai-provider.md) |
| Tool Registry / 권한 검증 | **Hub** (`server/utils/tools.ts`) | AI가 제안한 executor를 서버가 검증, capability는 서버가 결정 |
| 사용자 인증 / 멀티유저 데이터 분리 | **Hub** (Supabase Auth + Postgres) | 매직링크, `users` 행 |
| 작업 큐 (Lease·재시도·멱등) | **Hub** (Postgres `tasks` + Worker 프로토콜) | `backend/worker-protocol.md` |
| Worker 제어 (PC가 꺼져도 대기) | **Hub + PC Worker** | PC는 outbound HTTPS만, 포트 개방 없음 |
| Workflow / 반복 실행 | **Hub** (`workflows` · `schedules` + Runner 플러그인) | Hermes cron과 별개 |
| 감사 로그 / 사용량 | **Hub** (`audit_logs`, `ai_usage_logs`) | |

> Hermes의 저장소는 SQLite 단일 백엔드다 (`persistence/sqlite`). PostgreSQL 백엔드는 공식 지원이 없다.
> 그래서 Supabase Postgres는 "Hermes의 DB"가 아니라 **Hub의 컨트롤 플레인 DB**다.

## Hermes 실행 위치

Hermes(게이트웨이 + API 서버 + Webapp)는 두 가지 형태로 돌릴 수 있고, **현재는 (B) PC 통합 + 터널**을 쓴다.

| | (A) Fly 별도 앱 `sch6393-hermes-agent` | (B) PC 로컬 게이트웨이 + 터널 ← **채택** |
|---|---|---|
| 실행 위치 | Fly 머신(1대) + 볼륨 `/opt/data` | 실행 PC의 `hermes gateway` (데이터 `%LOCALAPPDATA%\hermes`) |
| Hub → Hermes | 6PN 사설망 `http://sch6393-hermes-agent.internal:8642` | `https://<tunnel-host>` (Tailscale Funnel: `/`→8642, `/api/*`→9120) |
| 비용 | 머신+볼륨 과금 (Free 플랜은 카드 필요) | 0 (PC가 켜져 있을 때만) |
| 상태 | 삭제됨 (다시 쓸 때: [hermes-agent/README.md](../../hermes-agent/README.md)) | [hermes-pc-gateway.md](../worker/hermes-pc-gateway.md) |

- PC 가 꺼져 있거나 `HERMES_*` 연결이 없으면 Hub 는 자동으로 **사용자 Provider 직접 호출로 폴백**한다.
- 게이트웨이 설정(공통): `API_SERVER_ENABLED=true` + `API_SERVER_KEY`, `webapp.enabled: true` + `HERMES_DASHBOARD_SESSION_TOKEN`,
  `gateway.multiplex_profiles: true`.

## 사용자별 프로필 (에이전트 격리)

한 게이트웨이 프로세스가 여러 Hermes **agent(profile)** 를 멀티플렉싱한다(`gateway.multiplex_profiles`).
프로필마다 `config.yaml`·`.env`·메모리·세션·스킬이 완전히 분리된다.

```
profiles/u<userId 앞 12자>/
├── .env            # 사용자의 Provider API 키 + 프로필 전용 API_SERVER_KEY
├── config.yaml
└── ... (memory, sessions, skills)
```

### 키 동기화 (Hub → Hermes)

Hub는 게이트웨이 Webapp의 관리 REST API(`:9120`)를 세션 토큰으로 호출해 프로필과 키를 기록한다.

| 단계 | 호출 |
|---|---|
| 프로필 생성(이미 있으면 409/중복 허용) | `POST /api/profiles` `{ name, mirror_credentials: false }` |
| 프로필 전용 API 키 | `PUT /api/env?profile=<name>` `{ key: "API_SERVER_KEY", value: <랜덤 64 hex> }` |
| Provider 키 | `PUT /api/env?profile=<name>` `{ key: "OPENAI_API_KEY" \| "ANTHROPIC_API_KEY" \| ... }` |
| 없어진 Provider 정리 | `DELETE /api/env?profile=<name>` `{ key }` |

- 트리거: Provider 생성/수정/삭제 시 자동(`syncUserHermesProfileQuietly`), 수동 `POST /api/hermes/sync`.
- 프로필의 API_SERVER_KEY 는 `hermes_profiles.api_server_key_encrypted` 에 암호화 보관한다.
- 게이트웨이는 **매 턴 시작 시 `.env` 를 다시 읽으므로** 키 변경에 재시작이 필요 없다.

### 프로바이더 매핑

| Hub Provider (이름 또는 호스트) | Hermes provider slug | Hermes `.env` |
|---|---|---|
| openai (`api.openai.com`) | `openai-api` | `OPENAI_API_KEY` |
| anthropic (`api.anthropic.com`) | `anthropic` | `ANTHROPIC_API_KEY` |
| deepseek (`api.deepseek.com`) | `deepseek` | `DEEPSEEK_API_KEY` |
| gemini (`generativelanguage.googleapis.com`) | `gemini` | `GEMINI_API_KEY` |
| xai (`api.x.ai`) | `xai` | `XAI_API_KEY` |
| openrouter (`openrouter.ai`) | `openrouter` | `OPENROUTER_API_KEY` |

- Custom 엔드포인트는 Hermes 로 동기화하지 않고 Hub 가 직접 호출한다.
- Nous Portal 은 OAuth(`hermes auth add nous`)가 필요해 API 키 동기화 대상이 아니다.

## AI 호출 경로

```
Hub chatCompletion(userId)
  ├─(1) Hermes 경유 시도:  POST {HERMES_API_URL}/p/<profile>/v1/chat/completions
  │        Authorization: Bearer <프로필 API_SERVER_KEY>
  │        body: { model, provider: <slug>, messages, temperature }
  │        → Hermes 가 그 프로필의 .env 키로 프로바이더 호출 (도구·메모리·스킬 사용)
  └─(2) 실패/미구성 시 폴백: 사용자 Provider 직접 호출 (기존 경로, protocol openai/anthropic)
```

- `HERMES_API_URL` + `HERMES_DASHBOARD_SESSION_TOKEN` 이 설정되고, 사용자 Provider 가 위 표에 매핑될 때만 (1)을 시도한다.
- Hermes 경유가 실패하면 경고 로그를 남기고 (2)로 폴백한다 (가용성 우선).
- `HERMES_ROUTE_DISABLED=true` → (1) 비활성(동기화만 수행). `HERMES_SYNC_DISABLED=true` → 동기화 자체를 끔.
- 환경변수 폴백(`AI_PROVIDER=hermes`) 경로는 기본 에이전트(`{HERMES_API_URL}/v1`, `HERMES_API_KEY`)를 사용한다.

## 확장 예정

- `hub.dispatch_task` 등을 MCP 도구로 노출해 Hermes가 직접 Task를 분배하는 구조 (MCP 서버를 Hermes 쪽에 연결).
- `agents` 테이블의 논리 Agent(Main/Web/PC/Server/Dev)를 Hermes 프로필과 매핑.
- (완료) `ai_providers` / `ai_model_configs` 관리 UI로 Provider 선택·기본 모델 지정 — [AI Provider](../backend/ai-provider.md).
- (완료) 사용자별 Hermes 프로필 + 키 동기화 + 프로필 경유 라우팅.

## 관련 문서

- [프로젝트 구조](project-structure.md)
- [AI Provider](../backend/ai-provider.md) · [Orchestrator](../backend/orchestrator.md)
- [배포/운영](../operations/deployment.md) · [`hermes-agent/README.md`](../../hermes-agent/README.md)
