# Hermes 연동 설계

AI Hub는 **Hermes(Nous Research `hermes-agent`)를 중심**으로 두고, Hermes가 다루지 않는
멀티유저·작업큐·감사 영역만 Hub가 소유한다.

## 역할 분담

| 요구사항 | 담당 | 비고 |
|---|---|---|
| AI 추론 / 계획 / 결과 분석 | **Hermes API Server** (OpenAI 호환 `/v1/chat/completions`) 또는 OpenAI 호환 엔드포인트 | `server/utils/ai.ts`, `AI_PROVIDER`로 선택 |
| 에이전트 세션·메모리·스킬·cron | Hermes (자체 SQLite, `~/.hermes` 또는 `/opt/data`) | Hub DB에 저장하지 않음 |
| Tool Registry / 권한 검증 | **Hub** (`server/utils/tools.ts`) | AI가 제안한 executor를 서버가 검증, capability는 서버가 결정 |
| 사용자 인증 / 멀티유저 데이터 분리 | **Hub** (Supabase Auth + Postgres) | 매직링크, `users` 행 |
| 작업 큐 (Lease·재시도·멱등) | **Hub** (Postgres `tasks` + Worker 프로토콜) | `backend/worker-protocol.md` |
| Worker 제어 (PC가 꺼져도 대기) | **Hub + PC Worker** | PC는 outbound HTTPS만, 포트 개방 없음 |
| Workflow / 반복 실행 | **Hub** (`workflows` · `schedules` + Runner 플러그인) | Hermes cron과 별개 |
| 감사 로그 / 사용량 | **Hub** (`audit_logs`, `ai_usage_logs`) | |

> 참고: Hermes의 저장소는 SQLite 단일 백엔드다 (`persistence/sqlite`). PostgreSQL 백엔드는 공식 지원이 없다.
> 그래서 Supabase Postgres는 "Hermes의 DB"가 아니라 **Hub의 컨트롤 플레인 DB**다.

## AI 호출 경로

```
Hub Orchestrator/Runner ──POST {HERMES_API_URL}/v1/chat/completions──▶ Hermes API Server
   (model: AI_MODEL=hermes-agent)                                      (Hermes가 Provider/도구/메모리 담당)
```

- `AI_PROVIDER=hermes` + `HERMES_API_URL`/`HERMES_API_KEY` → Hermes API Server 사용
- `AI_PROVIDER=openai` + `OPENAI_API_KEY`(+`OPENAI_BASE_URL`) → OpenAI 호환 엔드포인트 직접 호출
- 설정값이 비어 있으면 `HERMES_API_KEY`가 placeholder(`<API_SERVER_KEY>`)인 경우와 같아 "not configured"로 표시된다 (`/settings`, `GET /api/ai/status`).

## Hermes 앱 배포 계획 (Fly.io)

Web 앱(`sch6393-hermes`)과 **별도 Fly 앱**으로 공식 이미지를 실행한다.

| 항목 | 값 |
|---|---|
| 앱 이름(예정) | `sch6393-hermes-agent` |
| 이미지 | `nousresearch/hermes-agent` (Docker Tier 1, gateway는 s6로 자동 재시작) |
| 볼륨 | `/opt/data` (Hermes의 세션·메모리·스킬·cron 보존) |
| 실행 | `gateway run` (API Server :8642 내장) — 내부 전용, **공개 HTTP 서비스 없음** |
| 시크릿 | `API_SERVER_ENABLED=true`, `API_SERVER_KEY=<랜덤 토큰>`, 모델 Provider 키(예: `OPENAI_API_KEY` 등) |

- Web 앱 시크릿: `AI_PROVIDER=hermes`, `HERMES_API_URL=http://<hermes-app>.internal:8642`, `HERMES_API_KEY=<API_SERVER_KEY>`.
- Hermes API Server의 세부 규격은 Hermes 공식 문서(API Server, OpenAI 호환 `/v1`)를 따른다.
- 위험 명령 승인은 Hermes의 `approvals` 정책(`unattended_mode` 등)을 사용하고, Hub는 결과만 기록한다.

## 확장 예정

- `hub.dispatch_task` 등을 MCP 도구로 노출해 Hermes가 직접 Task를 분배하는 구조 (MCP 서버를 Hermes 쪽에 연결).
- `agents` 테이블의 논리 Agent(Main/Web/PC/Server/Dev)를 Hermes 프로필과 매핑.
- (완료) `ai_providers` / `ai_model_configs` 관리 UI로 Provider 선택·기본 모델 지정 — [AI Provider](../backend/ai-provider.md).

## 관련 문서

- [프로젝트 구조](project-structure.md)
- [AI Provider](../backend/ai-provider.md) · [Orchestrator](../backend/orchestrator.md)
- [운영/배포](../operations/deployment.md)
