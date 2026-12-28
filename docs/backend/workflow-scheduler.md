# Workflow & Scheduler

Workflow = 여러 Task를 **순서대로** 실행하는 정의. Schedule = cron으로 Workflow(또는 단일 Task)를 반복 실행.
`server/utils/workflow.ts` · `server/utils/scheduler.ts` + Runner 플러그인 2개.

## Workflow 정의 형식

```json
{
  "steps": [
    { "name": "1. 테스트 메시지", "executor": "echo", "prompt": "hello" },
    { "name": "2. Hermes 실행", "executor": "hermes", "prompt": "방금 받은 메시지를 요약해줘" }
  ]
}
```

- 검증(`parseWorkflowDefinition`): 1~20단계, `executor` 필수 + Tool Registry에 존재, `name`(≤200, 기본 `Step N`), `prompt`(≤4000), `priority`(0~10).
- capability는 Tool Registry에서 결정 ([worker-protocol](worker-protocol.md)).

## 실행 흐름

```
POST /api/workflows/:id/run
  └─ WorkflowExecution 생성 (status=pending) + audit workflow.execution.started

[workflow-runner 3초 주기] advanceWorkflowExecutions()  (pending/running 최대 20개)
  ├─ 실패/취소된 Task 존재 → execution failed (errorMessage: "Step \"...\" failed: ...")
  ├─ 진행 중 Task(pending/leased/running/retry) 있음 → (pending이면 running + started_at) 대기
  ├─ 생성된 Task 수 >= 단계 수 → execution succeeded + context.results 저장
  └─ 다음 단계 Task 생성 (트랜잭션: execution running + task(workflowExecutionId) + 이벤트 workflow_step)
```

- 단계는 **직전 단계가 성공해야** 다음 Task가 생성된다. 결과 전달은 Task 단위로 DB에 남고(`result` JSON), `context.results`에 요약된다.
- 실행/완료 감사 로그: `workflow.created`, `workflow.execution.started`, `workflow.execution.succeeded|failed`.

## Scheduler

- cron 계산은 `croner`. `computeNextRun(cronExpression, timezone, from?)` → 없으면 400.
- 스케줄 생성(`POST /api/schedules`): `cronExpression` 필수, `timezone` 기본 `Asia/Seoul`. 대상은 **둘 중 하나**:
  - `workflowId` (내 워크플로우) → 트리거 시 `WorkflowExecution` 생성
  - `taskTemplate` = `{ title?, input?, requiredCapabilities?, priority? }` → 트리거 시 단일 Task 생성(이벤트 `scheduled`). `input.executor`가 있으면 Tool Registry 검증.
- `nextRunAt`을 저장하고 `[scheduler 30초 주기]` `processDueSchedules()`가 `enabled && nextRunAt <= now`인 항목을 처리:
  - 트리거 → `lastRunAt=now`, `nextRunAt=다음 발생 시각`, audit `schedule.triggered`
  - 워크플로우가 없거나 비활성 등으로 실패 → `lastRunAt`/`nextRunAt`은 갱신하고 audit `schedule.failed` (같은 항목이 무한 재시도되지 않게)
- 토글(`POST /api/schedules/:id/toggle`)은 활성화 시 `nextRunAt`을 다시 계산한다.

## 환경변수

| 변수 | 기본 | 설명 |
|---|---|---|
| `WORKFLOW_RUNNER_INTERVAL_MS` | 3000 | workflow runner 주기 |
| `SCHEDULER_INTERVAL_MS` | 30000 | scheduler 주기 |
| `SCHEDULER_DISABLED` | — | `true`면 scheduler 플러그인만 끔 |
| `RUNNERS_DISABLED` | — | `true`면 orchestrator/workflow/scheduler 플러그인 모두 끔 (lease-reaper는 별도) |

## API

| Method | Path | 설명 |
|---|---|---|
| GET | `/api/workflows` | 목록 + 최근 execution 3개 |
| POST | `/api/workflows` | 생성 (이름 중복 409) |
| GET | `/api/workflows/:id` | 상세 + 최근 execution 10개 |
| POST | `/api/workflows/:id/run` | 실행 |
| GET / POST | `/api/schedules` | 목록 / 생성 |
| POST | `/api/schedules/:id/toggle` | 활성/비활성 |
| DELETE | `/api/schedules/:id` | 삭제 |

화면: [`/workflows`](../frontend/frontend.md) (워크플로우 정의 JSON 생성·실행·실행 목록, 스케줄 생성·토글·삭제, 4초 폴링).

## 관련 문서

- [API 엔드포인트](api-endpoints.md) · [DB 스키마](backend-database.md) · [Worker 프로토콜](worker-protocol.md)
- [프론트엔드](../frontend/frontend.md)
