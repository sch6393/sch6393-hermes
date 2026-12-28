# 문서 인덱스 · AI Hub (sch-hermes)

이 폴더가 프로젝트 문서다. **카테고리 폴더**로 정리되어 있으니 이 페이지를 먼저 읽고,
작업에 해당하는 카테고리만 열어 보면 된다.

- **처음이라 전체 그림이 필요하면** → [`architecture/project-structure.md`](architecture/project-structure.md),
  이어서 [`backend/backend.md`](backend/backend.md) + [`frontend/frontend.md`](frontend/frontend.md).
- **문서 규칙**(한국어, 동기화 순서, 링크 규칙)은 [`.github/rule/documentation.md`](../.github/rule/documentation.md).
- **변경 이력**은 [`VERSION_HISTORY.md`](../VERSION_HISTORY.md) (최신순, 한국어).

## 카테고리

| 폴더 | 내용 | 먼저 읽을 문서 |
|---|---|---|
| [`architecture/`](architecture/) | 전체 구조, 저장소 트리, Hermes 연동 설계 | [`project-structure.md`](architecture/project-structure.md) |
| [`backend/`](backend/) | Nitro API, DB 스키마, 워커 프로토콜, AI Provider, 채팅·레이어, 오케스트레이터, 워크플로우/스케줄러 | [`backend.md`](backend/backend.md) |
| [`auth/`](auth/) | 매직링크 로그인, 세션 쿠키, Supabase Auth | [`login-auth.md`](auth/login-auth.md) |
| [`frontend/`](frontend/) | Nuxt 페이지·컴포넌트·인증 미들웨어 | [`frontend.md`](frontend/frontend.md) |
| [`worker/`](worker/) | Windows PC Worker 클라이언트 | [`worker-client.md`](worker/worker-client.md) |
| [`operations/`](operations/) | 로컬 실행, Fly.io 배포, Supabase 설정, 트러블슈팅 | [`deployment.md`](operations/deployment.md) |

## 아키텍처

| 문서 | 다루는 내용 |
|---|---|
| [`architecture/project-structure.md`](architecture/project-structure.md) | 전체 구성도, 저장소 트리, 기술 스택, 구현 현황(Phase 1~8) |
| [`architecture/hermes-integration.md`](architecture/hermes-integration.md) | Hermes 중심 설계 — 역할 분담, Hermes 앱(Fly) 배포, 사용자별 프로필·키 동기화, 프로필 경유 라우팅 |
| [`../hermes-agent/README.md`](../hermes-agent/README.md) | Hermes 에이전트 앱 Fly 배포 절차 (앱·볼륨·시크릿·webapp 설정·Hub 연결) |

## 백엔드

| 문서 | 다루는 내용 |
|---|---|
| [`backend/backend.md`](backend/backend.md) | Nitro 서버 개요, `server/utils`·`server/plugins` 역할, 공통 규칙 |
| [`backend/api-endpoints.md`](backend/api-endpoints.md) | 전체 API 엔드포인트, 인증 방식, 오류 형식, 환경변수 |
| [`backend/backend-database.md`](backend/backend-database.md) | Prisma 스키마(테이블·Enum·관계), 마이그레이션, Supabase pooler 설정 |
| [`backend/worker-protocol.md`](backend/worker-protocol.md) | Worker 프로토콜 — 토큰, Heartbeat, Claim(`FOR UPDATE SKIP LOCKED`), Lease, 재시도·Backoff |
| [`backend/ai-provider.md`](backend/ai-provider.md) | AI Provider 추상화 — 사용자별 Provider(키 암호화)·프리셋, OpenAI 호환/Anthropic 프로토콜, 재시도·타임아웃, 사용량 기록 |
| [`backend/chat-layers.md`](backend/chat-layers.md) | 채팅 세션·메시지 이력, 사용자 레이어(페르소나·지식) 생성/토글/주입 |
| [`backend/orchestrator.md`](backend/orchestrator.md) | 자연어 요청 → 계획 → Task 분배 → 결과 분석, Tool Registry와 권한 검증 |
| [`backend/workflow-scheduler.md`](backend/workflow-scheduler.md) | Workflow 순차 실행 엔진, cron 스케줄러, 백그라운드 Runner 플러그인 |

## 인증

| 문서 | 다루는 내용 |
|---|---|
| [`auth/login-auth.md`](auth/login-auth.md) | Supabase 매직링크 로그인, 콜백, httpOnly 세션 쿠키, 사용자 동기화(첫 사용자 admin) |

## 프론트엔드

| 문서 | 다루는 내용 |
|---|---|
| [`frontend/frontend.md`](frontend/frontend.md) | Nuxt 3 구조, 페이지별 기능, `useAuth`, 전역 미들웨어, 폴링 방식, 스타일 |

## 워커

| 문서 | 다루는 내용 |
|---|---|
| [`worker/worker-client.md`](worker/worker-client.md) | `worker-client/windows` 사용법 — 설정, `echo`/`hermes` executor, 재시도, 트러블슈팅 |
| [`worker/hermes-pc-gateway.md`](worker/hermes-pc-gateway.md) | PC의 Hermes를 게이트웨이로 돌려 터널로 Hub에 연결 (Fly Hermes 앱 대체) |

## 운영

| 문서 | 다루는 내용 |
|---|---|
| [`operations/deployment.md`](operations/deployment.md) | 로컬 실행, Fly.io 배포·시크릿, Supabase Auth 설정, 리전·지연 메모 |
| [`operations/troubleshooting.md`](operations/troubleshooting.md) | 지금까지 겪은 문제와 해결 — Smart App Control, pooler 지연, 로그인 멈춤, Fly Dockerfile 감지 실패 등 |

---

## 에이전트 규칙

- **새 문서는 위 카테고리 폴더에만 만든다.** `docs/` 루트에 파일을 만들지 않는다.
- 문서 간 링크는 **상대 경로**로 (`../backend/backend-database.md`).
- 새 문서를 만들거나 이름을 바꾸면 **같은 작업에서 이 인덱스와 [`../README.md`](../README.md)를 갱신**한다.
- `docs/` 아래 문서는 **한국어**로 쓴다.
- 코드·동작이 바뀌면 [`.github/rule/documentation.md`](../.github/rule/documentation.md)의 동기화 순서를 따른다.
