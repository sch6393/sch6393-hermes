# Skill — 백엔드 (Nitro)

상세: [`docs/backend/backend.md`](../../docs/backend/backend.md) · [`api-endpoints.md`](../../docs/backend/api-endpoints.md) · [`backend-database.md`](../../docs/backend/backend-database.md)

## 꼭 기억할 것

- `server/api/**` 경로가 URL. 사용자 API는 `requireUser(event)`, Worker API는 `requireWorker(event)`.
- 입력 검증은 핸들러에서 직접 + `createError`. UUID는 `assertUuid`.
- Task 상태 변경 + `task_events` 기록은 `prisma.$transaction`으로 묶는다.
- **BigInt id**(`task_events`, `audit_logs`, `ai_usage_logs`)는 응답 전에 문자열 변환.
- Runner 플러그인은 프로세스 내 `setInterval` — **Fly 머신 1대 전제**, `RUNNERS_DISABLED`/`SCHEDULER_DISABLED`/`LEASE_REAPER_DISABLED` 존중, 재진입 가드 + `timer.unref()`.
- DB 쿼리 지연이 큰 환경이었다: `DATABASE_URL`은 Session pooler(5432) + `connection_limit=1`. 쿼리 수를 줄여라(예: `syncUser` 단일 SQL upsert).
- AI 호출은 `chatCompletion`(server/utils/ai.ts)만 사용 — 타임아웃·재시도·사용량 기록이 들어 있다. 새 Provider는 `resolveAiConfig`에 분기 추가.
- AI가 제안한 executor/capability를 신뢰하지 않는다 — Tool Registry(`server/utils/tools.ts`)에서 검증·결정.
- 마이그레이션은 `prisma/migrations`에 커밋, 적용은 `npx prisma migrate deploy` (런타임 자동 실행 없음).
