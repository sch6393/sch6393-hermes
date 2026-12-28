# Worker 프로토콜

PC Worker가 Fly의 Hub에 **먼저 outbound HTTPS로 연결**해 작업을 가져가는 pull 모델.
PC에는 어떤 포트도 열지 않는다.

## 흐름

```
Worker                                          Hub
  │ POST /api/v1/worker/register (등록 토큰)      │ 장치 upsert + Worker Token 발급(해시 저장)
  │◀────────────── { workerToken, device } ──────│
  │                                               │
  │ [20초마다] POST /api/v1/worker/heartbeat      │ last_heartbeat_at 갱신 (60초 초과 = offline)
  │                                               │
  │ POST /api/v1/worker/tasks/claim (long-poll)   │ FOR UPDATE SKIP LOCKED 로 1건 leased
  │◀────────────────── { task } ──────────────────│ attempt+1, lease_expires_at = now+90s, 이벤트 leased
  │ POST /api/v1/worker/tasks/:id/start           │ leased → running, 이벤트 started
  │ ... 실행 중 15초마다 tasks/:id/heartbeat       │ lease 연장, 응답 status로 취소 감지
  │ POST /api/v1/worker/tasks/:id/complete|fail|cancelled
  │                                               │ terminal 상태 + 이벤트 기록
```

## 인증·토큰

- **등록 토큰** (`WORKER_REGISTRATION_TOKEN`): `register` 본문의 `registrationToken`. 길이·`timingSafeEqual` 비교(상수시간).
- **Worker 토큰**: `wkr_` + 32바이트 hex. DB에는 `sha256(WORKER_TOKEN_PEPPER + ":" + token)`만 저장(`worker_tokens.token_hash`), 표시용 `token_prefix`(앞 12자)만 함께 저장.
- 요청 헤더 `Authorization: Bearer <workerToken>` → `requireWorker`: 해시 조회 → 토큰/장치 해지(`revoked_at`)·만료(`expires_at`) 검사 → `last_used_at` 갱신 → `{ device, tokenId }`.
- `register`는 장치 `(userId, name)` upsert 후 **매번 새 토큰 발급**. 401을 받은 Worker는 등록 토큰으로 재등록하면 된다.
- Worker 소유자: `WORKER_OWNER_EMAIL`(있으면) 또는 첫 admin. 후보가 없으면 register가 409.

## 상수 (서버 `worker-tokens.ts`)

| 상수 | 값 |
|---|---|
| `WORKER_HEARTBEAT_SECONDS` | 20 |
| `TASK_LEASE_SECONDS` | 90 |
| `CLAIM_MAX_WAIT_SECONDS` | 20 |
| `WORKER_OFFLINE_SECONDS` | 60 (online 판정) |

## 상태 기계

```
pending ──⊳ leased ──⊳ running ──⊳ succeeded
   ▲            │            │
   │            │            ├─⊳ failed (재시도 불가/한도 초과)
   │            ├─⊳ retry (lease 만료 · fail retryable)
   └────────────┘  (retry → 다시 claim 가능, scheduled_at 이후)
   (pending/retry/leased/running) ─ 사용자 취소 → cancelled
```

## Claim (`POST /api/v1/worker/tasks/claim`)

- 요청: `{ waitSeconds?(0~20, 기본 20), capabilities?(Worker가 주장하는 capability와 장치 capability의 교집합) }`
- 최대 `waitSeconds` 동안 **500ms 간격으로 재시도**하는 long-poll. 없으면 `{ task: null }`.
- 한 건 클레임은 `prisma.$transaction` 안에서:
  ```sql
  SELECT id FROM tasks
  WHERE user_id = <device.userId> AND status IN ('pending', 'retry')
    AND (scheduled_at IS NULL OR scheduled_at <= now())
    AND required_capabilities <@ string_to_array(<capabilities>, ',')::text[]
  ORDER BY priority DESC, created_at ASC
  LIMIT 1
  FOR UPDATE SKIP LOCKED
  ```
  → `status='leased'`, `worker_device_id`, `attempt+1`, `lease_expires_at=now+90s`, `scheduled_at=null`, 이벤트 `leased`.
- capability 부분집합 매칭: Task가 요구하는 capability를 Worker가 **모두** 가져야 클레임된다 (빈 배열은 누구나).

## 완료·실패·취소 (멱등성)

| 엔드포인트 | 규칙 |
|---|---|
| `start` | `leased → running`(이미 running은 200, 그 외 409). `started_at` 최초 1회. |
| `heartbeat` (task) | `leased`/`running`이면 lease 연장 후 `{status, leaseExpiresAt}`. Worker는 `status === 'cancelled'`면 실행 중단. |
| `complete` | 이미 `succeeded` → `idempotent:true`; `cancelled` → `ignored:true`(취소가 이김); 그 외 `running`/`leased`만 200, 아니면 409. |
| `fail` | terminal이면 `ignored:true`. `retryable !== false && attempt < maxAttempts` → `retry` + `worker_device_id=null` + `lease=null` + `scheduled_at=now+backoff`; 아니면 `failed` + `finished_at`. |
| `cancelled` | 이미 `cancelled` → `idempotent:true`; 그 외 `cancelled` + `finished_at`. |

- `:id`는 항상 `findTaskForWorker`로 `id + workerDeviceId + userId`를 확인(아니면 404).
- `retryBackoffSeconds(attempt) = min(300, 5 * 2^(attempt-1))` → 5s → 10s → 20s …

## Lease 만료 복구 (Lease Reaper)

`server/plugins/lease-reaper.ts`가 기본 15초마다 `reapExpiredLeases()` 실행:

- 대상: `status IN ('leased','running') AND lease_expires_at < now()` (최대 100건)
- `attempt < maxAttempts` → `retry`, worker/lease 해제, `error_message='Worker lease expired'`, `scheduled_at = now + backoff`, 이벤트 `lease_expired`
- 아니면 → `failed`, `finished_at`, 이벤트 `lease_expired`("max attempts reached")
- `updateMany`의 `status IN ('leased','running')` 조건으로 Worker의 `complete`와 경쟁해도 한쪽만 이긴다.

## Capability / Tool Registry

`server/utils/tools.ts`가 단일 출처다. Task의 `requiredCapabilities`는 클라이언트 입력이 아니라 Tool Registry에서 결정한다(오케스트레이터·워크플로우 경로).

| executor | 설명 | requiredCapabilities |
|---|---|---|
| `echo` | 연결 테스트 — 입력 메시지를 그대로 반환 | `["echo"]` |
| `hermes` | Worker PC의 Hermes CLI로 프롬프트 실행 | `["hermes"]` |

Worker 클라이언트는 `config.json`의 `capabilities`에 자신이 실행할 수 있는 executor를 등록한다 → [worker-client](../worker/worker-client.md).

## 관련 문서

- [API 엔드포인트](api-endpoints.md) · [DB 스키마](backend-database.md)
- [Worker 클라이언트](../worker/worker-client.md) · [Orchestrator](orchestrator.md) · [Workflow/Scheduler](workflow-scheduler.md)
