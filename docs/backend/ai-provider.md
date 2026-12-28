# AI Provider

`server/utils/ai.ts` — Orchestrator의 계획·분석 호출이 사용하는 Provider 추상화 계층.

## Provider 선택 (`resolveAiConfig`)

| 조건 | provider | baseUrl | apiKey | model |
|---|---|---|---|---|
| `AI_PROVIDER=hermes` 또는 (`AI_PROVIDER` 비어 있고 `HERMES_API_URL`+`HERMES_API_KEY` 설정) | `hermes` | `{HERMES_API_URL}/v1` | `HERMES_API_KEY` | `AI_MODEL` 또는 `hermes-agent` |
| 그 외 (`AI_PROVIDER=openai` 등) | `openai` | `OPENAI_BASE_URL` 또는 `https://api.openai.com/v1` | `OPENAI_API_KEY` | `AI_MODEL` 또는 `gpt-4o-mini` |

- `HERMES_API_KEY`가 placeholder(`<API_SERVER_KEY>`)이면 "미설정"으로 본다. 설정이 없으면 `createError(503)`.
- `GET /api/ai/status`는 `configured`·`provider`·`model`·`baseUrl`(프로토콜//호스트만)을 노출한다. **키는 노출하지 않는다.**
- 새 Provider(예: Anthropic 네이티브)는 `resolveAiConfig`에 분기를 추가하는 것이 확장 지점이다.
- DB 테이블 `ai_providers` / `ai_model_configs`는 예약(관리 UI 없음) — 현재 설정은 환경변수 기반.

## `chatCompletion(messages, options)`

- `POST {baseUrl}/chat/completions` (OpenAI 형식 요청: `{model, messages, temperature: 0.2}`).
- **타임아웃**: `AI_TIMEOUT_MS` (기본 60초), `AbortController`.
- **재시도**: 최대 2회 시도(1차 + 재시도 1회). 대상은 `429`, `5xx`, 네트워크 오류, 타임아웃. 재시도 전 `1초 × 시도번호` 대기. 4xx(429 제외)는 즉시 실패.
- **응답**: `{ content, provider, model, usage: { inputTokens, outputTokens } }` (`data.choices[0].message.content`, `data.usage.prompt_tokens/completion_tokens`).
- **실패**: `createError(502, "AI request failed: ...")`.

## 사용량 기록 (`ai_usage_logs`)

성공·실패 모두 1행 기록(`logUsage`, 실패해도 요청에 영향 없음):

| 컬럼 | 값 |
|---|---|
| `user_id` | 호출한 사용자 |
| `model` | 실제 사용 모델명 |
| `input_tokens` / `output_tokens` | 응답 usage (실패 시 0) |
| `latency_ms` | 호출 시작~종료 (재시도 포함) |
| `status` | `ok` \| `error` |
| `error_message` | 실패 사유 |

`GET /api/ai/usage`가 내 최근 50행 + 합계(`calls`, `inputTokens`, `outputTokens`, `errors`)를 반환하고, `/settings` 페이지가 이를 표시한다.

## 사용처

| 호출 지점 | 프롬프트 성격 |
|---|---|
| `startOrchestratorRun` | 계획(planning): 시스템 프롬프트에 Tool Registry 목록 + JSON 형식 강제 |
| `advanceOrchestratorRuns` | 결과 분석(analysis): 요청 + Task 실행 결과 JSON → 최종 보고 |

## 관련 문서

- [Orchestrator](orchestrator.md)
- [Hermes 연동 설계](../architecture/hermes-integration.md)
- [API 엔드포인트](api-endpoints.md) · [설정 화면](../frontend/frontend.md)
