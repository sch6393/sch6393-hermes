# 채팅 세션 · 사용자 레이어

`/chat` 페이지의 대화 기능과, 로그인 사용자별로 프롬프트를 커스터마이즈하는 **레이어**를 다룬다.

## 채팅 세션

- 테이블: `chat_sessions`(사용자별 대화) · `chat_messages`(대화 메시지). 사용자별 최근 50개 세션, 세션 상세는 메시지 전체를 시간순으로 반환한다.
- `POST /api/chat/sessions` → 빈 세션 생성(`title = '새 대화'`).
- `POST /api/chat/sessions/:id/messages` — `{content(1-8000), providerId?, model?}`:

  1. 사용자 메시지 저장 (`role = 'user'`)
  2. `errorMessage = null`인 최근 30개 메시지를 오래된 순으로 조회 (직전 실패 응답은 제외)
  3. 시스템 프롬프트 = 기본 프롬프트 + **활성 사용자 레이어**(`getEnabledLayersText(userId)`)
  4. `chatCompletion(messages, { userId, providerId, model })` — Provider는 [ai-provider](ai-provider.md) 우선순위로 결정
  5. 어시스턴트 메시지 저장 (`provider_name`, `model`, `input_tokens`, `output_tokens`, `latency_ms` 포함)
  6. 세션 제목이 `'새 대화'`면 첫 메시지 앞 40자를 제목으로 자동 설정, `updated_at` 갱신

- AI 호출 실패 시 `createError(502)`이며, 사용자 메시지는 남고 실패 응답은 저장되지 않는다(다음 호출 히스토리에서 제외).
- 세션 상세는 본인 세션만 조회 가능(`userId` 한정). 다른 사용자 세션 id는 404.

## 사용자 레이어 (`user_layers`)

프롬프트에 끼워 넣는 사용자별 커스터마이즈 조각(페르소나·지식 등). 한 사용자가 여러 개를 만들고 개별적으로 on/off 한다.

- 필드: `name`(사용자 내 unique, 50자), `content`(최대 20000자), `enabled`.
- `GET /api/layers` → 내 레이어 목록(생성순).
- `POST /api/layers` — `{id?, name, content, enabled?}`. 이름 중복은 409. 토글은 같은 API에 `enabled`만 반대로 보내면 된다.
- `DELETE /api/layers/:id` — 삭제.
- `server/utils/layers.ts`의 `getEnabledLayersText(userId)`:

```
## 사용자 레이어 (사용자가 직접 정의한 지침/지식 — 항상 지킨다)

### <name>
<content>
```

- 활성 레이어가 없으면 빈 문자열을 반환하고 아무것도 주입하지 않는다.

- **주입 지점**: 채팅 시스템 프롬프트, Orchestrator 계획(planning) 프롬프트, Orchestrator 결과 분석(analysis) 프롬프트. 끄거나 삭제한 레이어는 다음 호출부터 반영되지 않는다.
- 레이어 생성/수정/삭제는 `audit_logs`(`layer.created|updated|deleted`)에 기록된다.
- Workflow 실행은 별도 AI 호출이 없고(각 단계는 Task로 Worker가 실행) 오케스트레이터 경유 시 레이어가 적용된다.

## 관련 문서

- [AI Provider](ai-provider.md)
- [Orchestrator](orchestrator.md)
- [API 엔드포인트](api-endpoints.md) · [프론트엔드](../frontend/frontend.md)
