# AI Provider

`server/utils/ai.ts` — 채팅·Orchestrator가 공통으로 사용하는 Provider 추상화 계층.

## 해석 우선순위 (`resolveAiEndpoint`)

1. **명시적 `providerId`** (채팅에서 모델을 고른 경우): 해당 사용자의 활성 Provider + 지정 모델(없으면 그 Provider의 기본 모델)
2. **사용자 설정의 기본 모델**: `ai_model_configs.is_default = true` & `ai_providers.enabled = true` (없으면 사용자의 첫 모델)
3. **환경변수 폴백** (`resolveEnvAiConfig` — 아래 표)

| 조건 | provider | baseUrl | apiKey | model |
|---|---|---|---|---|
| `AI_PROVIDER=hermes` 또는 (`AI_PROVIDER` 비어 있고 `HERMES_API_URL`+`HERMES_API_KEY` 설정) | `hermes` | `{HERMES_API_URL}/v1` | `HERMES_API_KEY` | `AI_MODEL` 또는 `hermes-agent` |
| 그 외 (`AI_PROVIDER=openai` 등) | `openai` | `OPENAI_BASE_URL` 또는 `https://api.openai.com/v1` | `OPENAI_API_KEY` | `AI_MODEL` 또는 `gpt-4o-mini` |

- `HERMES_API_KEY`가 placeholder(`<API_SERVER_KEY>`)이면 "미설정"으로 본다. 사용자 Provider도 없고 env도 없으면 `createError(503)`.
- `GET /api/ai/status`는 `{configured, source: 'user'|'env'|null, provider, model, baseUrl(프로토콜//호스트)}`를 반환한다. **키는 노출하지 않는다.**

### Hermes 경유 (사용자 프로필)

- 사용자 Provider 가 Hermes 내장 provider 로 매핑되면(openai·anthropic·deepseek·gemini·xai·openrouter) `chatCompletion` 은 먼저 **Hermes 사용자 프로필**로 호출한다:
  `POST {HERMES_API_URL}/p/<profile>/v1/chat/completions` (`Authorization: Bearer <프로필 API_SERVER_KEY>`, 본문에 `provider: <slug>` + `model` 포함).
- Hermes 앱 미구성·호출 실패 시 기존 **직접 호출로 폴백**한다 (가용성 우선). Custom 엔드포인트는 항상 직접 호출.
- 동기화·라우팅 상세는 [Hermes 연동 설계](../architecture/hermes-integration.md) 참고.

### Provider 프리셋 (`PROVIDER_PRESETS`)

openai · anthropic · deepseek · gemini(OpenAI 호환) · xai · openrouter · custom.

## 사용자별 Provider (`ai_providers`)

- `GET /api/ai/providers` → `{ presets, providers }`. `presets`는 UI 템플릿(openai · anthropic · deepseek · gemini · xai · custom)이며, 모델명은 사용자가 수정할 수 있다.
- `POST /api/ai/providers` — 생성/수정. 본문 `{id?, name, kind, baseUrl, apiKey?, model?, makeDefault?}`.
  - `kind`: `openai-compatible` → OpenAI 형식 `/chat/completions`, `anthropic` → Anthropic Messages API `/messages`.
  - `apiKey`는 **AES-256-GCM으로 암호화**해 `api_key_encrypted`에 저장(`server/utils/crypto.ts`), `key_hint`에는 끝 4자리만 저장. 응답 DTO(`toPublicProvider`)는 `hasKey`·`keyHint`만 노출한다.
  - 수정 시 `apiKey`를 비우면 기존 키를 유지한다.
  - `model`을 주면 `ai_model_configs`에 추가(이미 있으면 활성화)하고, `makeDefault`면 사용자의 다른 모델 기본값을 해제한다.
- `POST /api/ai/providers/:id/default` — `{model}`을 사용자 기본 모델로 지정(없으면 추가).
- `DELETE /api/ai/providers/:id` — 삭제. 변경 시 `audit_logs` 기록(`ai.provider.saved|deleted`, `ai.model.default`).

### 키 암호화 (`server/utils/crypto.ts`)

- 키: `sha256(AI_KEY_ENCRYPTION_SECRET || WORKER_TOKEN_PEPPER)`. **`AI_KEY_ENCRYPTION_SECRET`을 바꾸면 기존 저장 키를 복호화할 수 없다.**
- 저장 형식: `v1:<iv>:<tag>:<ciphertext>` (base64 각각).
- 복호화 실패 시 `console.error` 후 키 없음으로 처리한다.
- `secretRef`가 있으면 `apiKey` 대신 `process.env[secretRef]`를 사용할 수 있다(선택).

## 프로토콜

### OpenAI 호환 (`callOpenAiCompatible`)

- `POST {baseUrl}/chat/completions` (`Authorization: Bearer <key>`), 본문 `{model, messages, temperature: 0.2}`.
- 응답 `choices[0].message.content`, `usage.prompt_tokens/completion_tokens`.
- DeepSeek(`https://api.deepseek.com/v1`), Gemini OpenAI 호환(`https://generativelanguage.googleapis.com/v1beta/openai`), xAI(`https://api.x.ai/v1`), Hermes API Server가 이 형식을 쓴다.

### Anthropic (`callAnthropic`)

- `POST {baseUrl}/messages`, 헤더 `x-api-key`, `anthropic-version: 2023-06-01`.
- `system` 메시지는 최상위 `system` 필드로 모아 보내고, 나머지는 `messages`로 전달. `max_tokens = AI_MAX_TOKENS`(기본 2048).
- 응답 `content[type=text].text`, `usage.input_tokens/output_tokens`.

## `chatCompletion(messages, options)`

- `options`: `{ userId?, taskId?, temperature?, timeoutMs?, providerId?, model? }`.
- **타임아웃**: `AI_TIMEOUT_MS` (기본 60초), `AbortController`.
- **재시도**: 최대 2회 시도(1차 + 재시도 1회). 대상은 `429`, `5xx`, 네트워크 오류, 타임아웃. 재시도 전 `1초 × 시도번호` 대기. 4xx(429 제외)는 즉시 실패.
- **응답**: `{ content, provider, model, usage: { inputTokens, outputTokens } }`.
- **실패**: `createError(502, "AI request failed: ...")`.

## 사용량 기록 (`ai_usage_logs`)

성공·실패 모두 1행 기록(`logUsage`, 실패해도 요청에 영향 없음):

| 컬럼 | 값 |
|---|---|
| `user_id` | 호출한 사용자 |
| `provider_id` / `model_config_id` | 사용한 사용자 Provider/모델 (env 폴백이면 null) |
| `model` | 실제 사용 모델명 |
| `input_tokens` / `output_tokens` | 응답 usage (실패 시 0) |
| `latency_ms` | 호출 시작~종료 (재시도 포함) |
| `status` | `ok` \| `error` |
| `error_message` | 실패 사유 |

`GET /api/ai/usage`가 내 최근 50행 + 합계(`calls`, `inputTokens`, `outputTokens`, `errors`)를 반환하고, `/settings` 페이지가 이를 표시한다.

## 사용처

| 호출 지점 | 프롬프트 성격 |
|---|---|
| `POST /api/chat/sessions/:id/messages` | 채팅: 기본 시스템 프롬프트 + 활성 사용자 레이어 + 최근 30개 메시지 → [chat-layers](chat-layers.md) |
| `startOrchestratorRun` | 계획(planning): 시스템 프롬프트에 Tool Registry 목록 + JSON 형식 강제 + 활성 사용자 레이어 |
| `advanceOrchestratorRuns` | 결과 분석(analysis): 요청 + Task 실행 결과 JSON + 활성 사용자 레이어 → 최종 보고 |

## 관련 문서

- [채팅 세션 · 사용자 레이어](chat-layers.md)
- [Hermes 연동 설계](../architecture/hermes-integration.md) · [Orchestrator](orchestrator.md)
- [Hermes 연동 설계](../architecture/hermes-integration.md)
- [API 엔드포인트](api-endpoints.md) · [설정 화면](../frontend/frontend.md)
