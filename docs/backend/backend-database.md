# 데이터베이스 스키마

컨트롤 플레인 DB는 **Supabase PostgreSQL**(Prisma 6.19.3). Hermes의 세션·메모리·스킬은
Hermes 자체 SQLite에 있고 이 DB에 들어오지 않는다 ([hermes-integration](../architecture/hermes-integration.md)).

## Supabase 연결 (중요)

| 주소 | 용도 | 비고 |
|---|---|---|
| `postgresql://postgres.<ref>:<pw>@aws-0-<region>.pooler.supabase.com:5432/postgres?connection_limit=1` | `DATABASE_URL`(런타임) · `DIRECT_URL`(마이그레이션) | **Session pooler**. 장기 실행 Node 서버 + Prisma에 적합 |
| `...pooler.supabase.com:6543/postgres?pgbouncer=true&connection_limit=1` | — (미사용) | Transaction pooler. 이 네트워크에서 쿼리당 4~6초로 느려 로그인이 멈추는 원인이었다 → [troubleshooting](../operations/troubleshooting.md) |
| `db.<ref>.supabase.co:5432` | — (미사용) | 직접 연결. IPv6 전용이라 IPv4 환경에서 접속 불가 |

- `prisma/schema.prisma`의 `datasource`는 `url = env("DATABASE_URL")`, `directUrl = env("DIRECT_URL")`.
- 마이그레이션 적용은 `npx prisma migrate deploy` (로컬 또는 배포 전 수동 실행). Fly 앱은 런타임에 마이그레이션을 실행하지 않는다.
- 이 프로젝트의 Supabase 리전은 `eu-west-1`(아일랜드)이라 pooler host가 `aws-0-eu-west-1.pooler.supabase.com`이다. 리전/pooler host는 Supabase Dashboard → Connect의 실제 값으로 채운다.

## 마이그레이션

| 폴더 | 내용 |
|---|---|
| `prisma/migrations/20261228000000_init` | 초기 전체 스키마(users, agents, worker_devices, worker_tokens, tasks, task_events, workflows, workflow_executions, schedules, ai_providers, ai_model_configs, ai_usage_logs, audit_logs) |
| `prisma/migrations/20261228091500_orchestrator_runs` | `orchestrator_runs` 테이블 + `tasks.orchestrator_run_id`(FK `SET NULL`, 인덱스) |
| `prisma/migrations/20261228100000_providers_chat_layers` | `ai_providers.api_key_encrypted`·`key_hint` 추가 + `chat_sessions`·`chat_messages`·`user_layers` 테이블 |
| `prisma/migrations/20261228110000_hermes_profiles` | `hermes_profiles` 테이블 (사용자별 Hermes 프로필 매핑·프로필 API 키) |

- 마이그레이션 SQL은 오프라인으로 작성해 커밋했다(`prisma migrate diff`는 pooler에서 P1017로 실패 → 수동 작성).
- 스키마 변경 시: `schema.prisma` 수정 → 마이그레이션 추가 → `npx prisma migrate deploy` → `npx prisma generate`.

## Enum

| Enum | 값 |
|---|---|
| `task_status` | `pending`, `leased`, `running`, `retry`, `succeeded`, `failed`, `cancelled` |
| `workflow_execution_status` | `pending`, `running`, `succeeded`, `failed`, `cancelled` |

## 테이블

컬럼 이름은 snake_case(`@map`), PK는 대부분 `UUID`(`@default(uuid())`), 시간은 `TIMESTAMP(3)`.

### users
- `id` UUID PK — **Supabase `auth.users.id`와 동일**. `email` unique, `name?`, `role`(`admin`|`member`).
- `syncUser`가 로그인 시 단일 SQL upsert: 행이 없으면 `(SELECT count(*) FROM users) = 0`일 때만 `admin`, 이후 `member`.

### orchestrator_runs
- `id` UUID PK, `user_id` FK→users(CASCADE), `request` TEXT, `status`(`planning`|`dispatched`|`completed`|`failed`), `plan` JSONB, `response` TEXT, `error_message` TEXT.
- 인덱스: `(user_id, created_at)`, `(status)`.
- `plan` = `{ summary, tasks: [{title, executor, prompt, priority, requiredCapabilities}] }` (서버가 검증·보강한 값).

### agents (예약 — CRUD API 없음)
- `id`, `user_id`, `name`(사용자 내 unique), `kind`(기본 `main`; main/web/pc/server/dev), `description?`, `system_prompt?`, `allowed_tools` JSONB, `model_config_id?` FK→ai_model_configs(SET NULL), `enabled`.
- 현재는 `POST /api/tasks`의 `agentId`로 소유자 소유 여부만 검증한다.

### worker_devices
- `id`, `user_id`, `name`(사용자 내 unique), `hostname?`, `os?`, `arch?`, `capabilities` TEXT[], `hermes_version?`, `last_heartbeat_at?`, `revoked_at?`.
- online = `revoked_at IS NULL` && `now - last_heartbeat_at <= 60s` (DB에 저장하지 않고 조회 시 계산).
- 인덱스: (`last_heartbeat_at`).

### worker_tokens
- `id`, `device_id` FK→worker_devices(CASCADE), `token_hash` unique, `token_prefix?`, `expires_at?`, `revoked_at?`, `last_used_at?`.
- **원문 토큰은 저장하지 않는다.** `token_hash = sha256(WORKER_TOKEN_PEPPER + ":" + token)`. 요청마다 `last_used_at` 갱신.

### tasks
- `id`, `user_id` FK(CASCADE), `agent_id?` FK(SET NULL), `worker_device_id?` FK(SET NULL), `workflow_execution_id?` FK(SET NULL), `orchestrator_run_id?` FK(SET NULL), `parent_task_id?` FK(self, SET NULL).
- `title`, `input` JSONB(필수), `status` `task_status` 기본 `pending`, `required_capabilities` TEXT[] 기본 `[]`, `priority` INT 기본 0, `attempt` INT 0, `max_attempts` INT 3, `idempotency_key?` unique, `scheduled_at?`, `lease_expires_at?`, `started_at?`, `finished_at?`, `result` JSONB, `error_message?`.
- 인덱스: `(status, priority, created_at)`, `(status, lease_expires_at)`, `(user_id, created_at)`, `(orchestrator_run_id)`.
- `input`의 관례: `{ executor: "echo"|"hermes", prompt, workflowExecutionId?/orchestratorRunId? }`.
- 클레임은 `status IN ('pending','retry') AND (scheduled_at IS NULL OR scheduled_at <= now()) AND required_capabilities <@ workerCapabilities` + `FOR UPDATE SKIP LOCKED` → [worker-protocol](worker-protocol.md).

### task_events
- `id` BIGSERIAL, `task_id` FK(CASCADE), `type` TEXT, `message?`, `data` JSONB, `created_at`.
- 이벤트 타입: `created`, `planned`, `workflow_step`, `scheduled`, `leased`, `started`, `retry`, `retried`, `succeeded`, `failed`, `cancelled`, `lease_expired`.
- **BigInt id** — API 응답에서는 문자열로 변환한다.

### workflows
- `id`, `user_id` FK(CASCADE), `name`(사용자 내 unique), `description?`, `definition` JSONB(필수), `enabled` 기본 true.
- `definition` = `{ steps: [{ name, executor, prompt, priority? }] }` (1~20단계).

### workflow_executions
- `id`, `workflow_id` FK(CASCADE), `user_id` FK(CASCADE), `status` `workflow_execution_status`, `context` JSONB(완료 시 `{results:[{title,status,result}]}`), `error_message?`, `started_at?`, `finished_at?`.
- 인덱스: `(workflow_id, created_at)`.

### schedules
- `id`, `user_id` FK(CASCADE), `workflow_id?` FK(SET NULL), `name`, `cron_expression`, `timezone` 기본 `Asia/Seoul`, `task_template?` JSONB, `enabled` 기본 true, `next_run_at?`, `last_run_at?`.
- 인덱스: `(enabled, next_run_at)`. `task_template` = `{ title?, input?, requiredCapabilities?, priority? }`.

### ai_providers / ai_model_configs
- `ai_providers`: `user_id`, `name`(unique/사용자), `kind`(기본 `openai-compatible`; `anthropic`은 Messages API), `base_url?`, `secret_ref?`(환경변수/시크릿 이름), `api_key_encrypted?`(AES-256-GCM 암호문), `key_hint?`(끝 4자리), `enabled`.
- `ai_model_configs`: `provider_id` FK(CASCADE), `model`, `display_name?`, `context_length?`, `is_default`, `input_cost_per_million?`, `output_cost_per_million?`(Decimal 12,6), `enabled`. `(provider_id, model)` unique.
- 사용자별 Provider 관리 API(`/api/ai/providers`)가 있으며, 설정이 없으면 환경변수(`AI_PROVIDER`, `HERMES_API_*`, `OPENAI_*`)로 폴백한다 — [ai-provider](ai-provider.md).

### chat_sessions / chat_messages
- `chat_sessions`: `user_id` FK(CASCADE), `title` 기본 `새 대화`, `created_at`, `updated_at`. 인덱스 `(user_id, updated_at)`.
- `chat_messages`: `session_id` FK(CASCADE), `role`(`user`|`assistant`), `content`, `provider_name?`, `model?`, `input_tokens?`, `output_tokens?`, `latency_ms?`, `error_message?`. 인덱스 `(session_id, created_at)`.
- 대화 이력은 세션별로 보존되며 삭제는 세션 단위(CASCADE) — [chat-layers](chat-layers.md).

### user_layers
- `user_id` FK(CASCADE), `name`(사용자 내 unique, 50자), `content`, `enabled` 기본 true. `(user_id, name)` unique.
- 활성 레이어는 채팅·오케스트레이터 프롬프트에 주입된다 — [chat-layers](chat-layers.md).

### hermes_profiles
- `user_id` unique FK(CASCADE), `profile_name` unique(`u<userId 앞 12자>`), `api_server_key_encrypted`(프로필 API_SERVER_KEY, AES-256-GCM), `synced_at?`, `sync_error?`.
- Hermes 앱의 사용자 전용 프로필과 1:1 매핑 — [Hermes 연동 설계](../architecture/hermes-integration.md).

### ai_usage_logs
- `id` BIGSERIAL, `user_id?`(SET NULL), `provider_id?`, `model_config_id?`, `task_id?`, `model`, `input_tokens`, `output_tokens`, `cached_tokens`, `cost?` Decimal, `latency_ms?`, `status`(`ok`|`error`), `error_message?`.
- `chatCompletion`이 호출마다 1행 기록(성공·실패 모두). 인덱스 `(user_id, created_at)`.

### audit_logs
- `id` BIGSERIAL, `user_id?`(SET NULL), `actor_type`(`user`|`agent`|`worker`|`system`), `actor_id?`, `action`, `target_type?`, `target_id?`, `metadata` JSONB, `ip_address?`.
- 기록 예: `orchestrator.run.started|dispatched|completed|failed`, `workflow.created`, `workflow.execution.started|succeeded|failed`, `schedule.created|enabled|disabled|deleted|triggered|failed`, `ai.provider.saved|deleted`, `ai.model.default`, `layer.created|updated|deleted`.
- 인덱스 `(user_id, created_at)`, `(action, created_at)`.

## 관계 요약

```
users 1─n tasks, worker_devices, workflows, workflow_executions, schedules, orchestrator_runs, agents, ai_providers, chat_sessions, user_layers, audit_logs
worker_devices 1─n worker_tokens, tasks
tasks 1─n task_events, ai_usage_logs ; tasks 1─n tasks(parent_task_id)
workflows 1─n workflow_executions, schedules
workflow_executions 1─n tasks
orchestrator_runs 1─n tasks
ai_providers 1─n ai_model_configs, ai_usage_logs ; ai_model_configs 1─n agents, ai_usage_logs
chat_sessions 1─n chat_messages
users 1─1 hermes_profiles
```

## 관련 문서

- [백엔드 개요](backend.md) · [Worker 프로토콜](worker-protocol.md) · [API 엔드포인트](api-endpoints.md)
- [운영/배포](../operations/deployment.md) · [트러블슈팅](../operations/troubleshooting.md)
