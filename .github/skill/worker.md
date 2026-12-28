# Skill — Worker

상세: [`docs/backend/worker-protocol.md`](../../docs/backend/worker-protocol.md) · [`docs/worker/worker-client.md`](../../docs/worker/worker-client.md)

## 꼭 기억할 것

- pull 모델: PC가 outbound HTTPS로 먼저 연결. PC 포트 개방 금지.
- 상수(서버 `worker-tokens.ts`): heartbeat 20초 · lease 90초 · claim 최대 20초 · offline 60초.
- Worker 토큰은 `sha256(pepper:token)` 해시만 저장. 등록 토큰과 분리, 401이면 클라이언트가 재등록.
- claim은 `FOR UPDATE SKIP LOCKED` + capability 부분집합(`required_capabilities <@ worker.capabilities`) + `scheduled_at <= now()`.
- 멱등성: `complete`는 이미 succeeded면 `idempotent:true`, `cancelled`면 `ignored:true`. Task 소유 확인은 `findTaskForWorker`(workerDeviceId+userId).
- 실패 재시도 backoff: `min(300, 5 * 2^(attempt-1))`초. lease 만료는 lease-reaper(15초 주기)가 같은 규칙으로 복구.
- 취소: Worker는 task heartbeat 응답의 `status === 'cancelled'`를 보고 실행을 멈춘다.
- 클라이언트는 `http.client` keep-alive(재시도 3회). urllib의 `Connection: close`는 간헐 reset이 있었다.
- Hermes CLI가 PATH에 없으면 `hermes_command`에 전체 경로 지정. `echo`는 경로 없이 동작.
