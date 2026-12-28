# Orchestrator

자연어 요청 → AI 계획 → Task 분배(Worker 실행) → 결과 분석 보고.
`server/utils/orchestrator.ts` + `server/plugins/orchestrator-runner.ts`.

## 흐름

```
POST /api/orchestrator/run { request }
   │
   ├─ OrchestratorRun 생성 (status=planning) + audit orchestrator.run.started
   ├─ chatCompletion(계획 프롬프트) ─▶ Hermes/OpenAI
   │     응답 텍스트에서 JSON 추출(extractJson) → parsePlan
   │     • summary(≤1000자), tasks ≤10개 {title(≤200), executor, prompt(≤4000), priority(0~10)}
   │     • 각 executor를 Tool Registry에서 검증(getTool) — 미등록이면 실패
   │     • requiredCapabilities는 레지스트리 값으로 서버가 결정 (AI 응답의 capability를 신뢰하지 않음)
   ├─ 트랜잭션: run → dispatched + plan 저장, Task 생성(orchestratorRunId) + 이벤트 planned
   └─ 응답 { run } (plan·tasks 포함). 실패 시 run=failed + errorMessage 후 502

[orchestrator-runner 3초 주기] advanceOrchestratorRuns()
   └─ status=dispatched 인데 모든 Task가 terminal(pending/leased/running/retry 아님)이면
        결과(JSON: title·status·result·error)를 chatCompletion(분석 프롬프트) ─▶ Hermes/OpenAI
        → run.status=completed + response (또는 실패 시 failed)
        * updateMany(where id, status=dispatched)로 중복 완료 방지
```

## 프롬프트 요약

- **계획**: "당신은 AI Hub의 Main Agent다 … 응답은 JSON 객체 하나만: `{"summary": "...", "tasks": [{"title","executor","prompt","priority"}]}` … 목록에 없는 executor 금지". Tool 목록은 `toolCatalogText()`로 삽입.
- **분석**: "도구 실행 결과(JSON)를 분석해 최종 결과를 한국어로 간결하게 보고 … 실패한 작업은 원인과 함께".

## 방어 규칙

- AI는 **제안**만 하고, 실행 가능 여부는 서버가 결정한다: Tool Registry 검증 + capability 재산정 + Task 수/길이 상한.
- 실패한 Task가 있어도 분석 단계는 수행된다(결과에 실패가 그대로 포함되어 AI가 원인을 보고).
- `dispatched` 상태로 남은 run은 Worker가 늦게 붙어도 계속 진행된다(PC가 꺼져 있으면 대기).

## API

| Method | Path | 설명 |
|---|---|---|
| POST | `/api/orchestrator/run` | 실행 시작(계획까지 동기, 분석은 비동기) |
| GET | `/api/orchestrator/runs` | 최근 20개(+ tasks 상태) |
| GET | `/api/orchestrator/runs/:id` | 상세 + tasks(workerDevice 포함) |

화면: [`/orchestrator`](../frontend/frontend.md) — 요청 입력 → 2초 폴링(idle→completed/failed) → 계획·Task 결과·최종 보고 표시.

## 데이터

- `orchestrator_runs`: `request`, `status(planning|dispatched|completed|failed)`, `plan`, `response`, `error_message`
- `tasks.orchestrator_run_id` FK(SET NULL)
- `audit_logs`: `orchestrator.run.started`, `orchestrator.run.dispatched`(actor=agent, main-agent), `orchestrator.run.completed`, `orchestrator.run.failed`

## 관련 문서

- [AI Provider](ai-provider.md) · [Worker 프로토콜](worker-protocol.md) · [DB 스키마](backend-database.md)
- [Hermes 연동 설계](../architecture/hermes-integration.md)
