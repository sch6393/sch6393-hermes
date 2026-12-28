# 프로젝트 구조 (AI Hub · sch-hermes)

Hermes(Nous Research의 오픈소스 에이전트)를 중심으로, Fly.io 중앙 관리센터와
Windows PC Worker로 여러 AI 작업을 관리·실행하는 통합 플랫폼.

## 전체 구성도

```
[브라우저]
   │  HTTPS (매직링크 로그인 → httpOnly 세션 쿠키)
   ▼
[Nuxt 3 Web (Fly app: sch6393-hermes, region nrt)]
   ├─ pages/            Dashboard · Orchestrator · Workflows · Settings · Login
   ├─ server/api        Nitro API (인증, Task, Worker 프로토콜, Orchestrator, Workflow, Schedule, AI)
   ├─ server/plugins    백그라운드 Runner (lease-reaper · orchestrator · workflow · scheduler)
   ├─ Supabase Auth     로그인/세션 검증 (SUPABASE_URL + SUPABASE_SECRET_KEY, 서버 전용)
   ├─ Supabase Postgres 컨트롤 플레인 DB (Prisma, eu-west-1 session pooler 5432)
   └─ Hermes API Server OpenAI 호환 /v1/chat/completions 호출 (AI_PROVIDER=hermes)
          │
          ▼
[Windows PC Worker (worker-client/windows/worker.py)]
   ├─ Outbound HTTPS만 사용 (PC 포트 개방 없음)
   ├─ heartbeat 20s · claim long-poll 20s · task lease 90s
   └─ executor: echo / hermes (로컬 Hermes CLI `hermes chat -q`)
```

## 저장소 트리

```
sch-hermes/
├── app.vue                      # Nuxt 루트 (NuxtPage)
├── pages/                       # 화면
│   ├── index.vue                #   대시보드 (상태·Worker·Task)
│   ├── login.vue                #   매직링크 로그인
│   ├── auth/callback.vue        #   매직링크 콜백 (토큰 → 세션 쿠키)
│   ├── chat.vue                 #   AI 채팅 (세션·모델 선택)
│   ├── orchestrator.vue         #   자연어 요청 → 계획 → 결과
│   ├── workflows.vue            #   워크플로우·스케줄 관리
│   └── settings.vue             #   AI Provider 관리·사용자 레이어·사용량
├── components/AppHeader.vue     # 공통 상단바(내비게이션·사용자·로그아웃)
├── composables/useAuth.ts       # 사용자 상태, refresh/login/logout
├── middleware/auth.global.ts    # 전역 인증 가드 (/auth/callback 제외)
├── server/
│   ├── api/                     # Nitro API 라우트 (파일 경로 = URL)
│   │   ├── health.get.ts
│   │   ├── auth/                #   login · logout · refresh · me · magic-link · session
│   │   ├── tasks/               #   목록/생성/상세/취소/재시도
│   │   ├── workers/            #   Worker 장치 목록
│   │   ├── v1/worker/           #   Worker 프로토콜 (register·heartbeat·tasks/*)
│   │   ├── orchestrator/        #   run · runs · runs/:id
│   │   ├── workflows/           #   목록/생성/상세/실행
│   │   ├── schedules/           #   목록/생성/토글/삭제
│   │   ├── ai/                  #   status · usage · providers (목록/저장/기본 지정/삭제)
│   │   ├── layers/              #   사용자 레이어 목록/저장/삭제
│   │   ├── chat/                #   세션 목록/생성/상세/삭제 · 메시지 전송
│   │   ├── hermes/              #   status · sync (내 프로필로 키 동기화)
│   ├── utils/                   # 서버 공용 로직 (자동 import)
│   │   ├── prisma.ts            #   PrismaClient 싱글턴
│   │   ├── supabase.ts          #   Supabase Auth 클라이언트(secret key)
│   │   ├── auth.ts              #   쿠키/세션/requireUser/syncUser
│   │   ├── worker-tokens.ts     #   Worker 토큰 해시·검증, lease 상수, online 판정
│   │   ├── tasks.ts             #   claimNextTask(SKIP LOCKED), backoff, UUID 검증
│   │   ├── lease.ts             #   만료 lease 복구
│   │   ├── ai.ts                #   Provider 추상화(사용자 설정 우선), chatCompletion, 사용량 기록
│   │   ├── crypto.ts            #   AI Provider 키 암호화(AES-256-GCM)
│   │   ├── ai-providers.ts      #   Provider 공개 DTO (키 제외)
│   │   ├── hermes.ts            #   Hermes 관리 API 클라이언트·프로필 동기화·라우팅
│   │   ├── layers.ts            #   활성 사용자 레이어 → 프롬프트 텍스트
│   │   ├── tools.ts             #   Tool Registry (echo · hermes)
│   │   ├── orchestrator.ts      #   계획/분석/진행
│   │   ├── workflow.ts          #   정의 검증/실행 진행
│   │   ├── scheduler.ts         #   cron 계산/스케줄 처리
│   │   └── audit.ts             #   감사 로그 기록
│   └── plugins/                 # Nitro 시작 시 등록되는 주기 작업
│       ├── lease-reaper.ts
│       ├── orchestrator-runner.ts
│       ├── workflow-runner.ts
│       └── scheduler.ts
├── prisma/
│   ├── schema.prisma            # 컨트롤 플레인 스키마 (18개 모델)
│   └── migrations/              #   20261228000000_init, 20261228091500_orchestrator_runs, 20261228100000_providers_chat_layers, 20261228110000_hermes_profiles
├── hermes-agent/                # Hermes 에이전트 런타임 Fly 앱 (fly.toml + 배포 README)
├── worker-client/windows/       # Windows PC Worker (Python 3.10+, 표준 라이브러리만)
│   ├── worker.py
│   ├── config.example.json
│   └── README.md
├── docs/                        # 이 문서 폴더 (docs/README.md = 인덱스)
├── .github/                     # 에이전트 가이드 (rule · workflow · skill · role + hub) · workflows/ (배포 Actions)
├── nuxt.config.ts               # Nuxt 설정 (compatibilityDate, strict TS, devtools off)
├── package.json                 # 스크립트·의존성
├── tsconfig.json                # .nuxt/tsconfig.json 확장
├── Dockerfile                   # node:22-alpine 멀티스테이지 (.output + Prisma 엔진)
├── fly.toml                     # app=sch6393-hermes, region=nrt, 512MB, /api/health 체크
├── .env.example                 # 환경변수 템플릿 (.env는 gitignore)
├── README.md                    # 프로젝트 진입점
└── VERSION_HISTORY.md           # 변경 이력 (한국어)
```

## 기술 스택

| 영역 | 기술 / 버전 | 비고 |
|---|---|---|
| Frontend + Backend | Nuxt `^3.21.11` (Vue 3.5, Nitro 2.14) | 페이지와 API를 한 앱에서 |
| Language | TypeScript `~5.9.3` (strict) | `npm run typecheck` |
| Runtime | Node.js 22+ (로컬 24) | Docker `node:22-alpine` |
| DB | Supabase PostgreSQL (Prisma `6.19.3`) | pooler host/리전은 프로젝트별 |
| Auth | Supabase Auth (`@supabase/supabase-js ^2.121`) | 매직링크, 서버 경유 세션 |
| Cron | `croner ^11.2.1` | 스케줄러의 cron 계산 |
| AI | 사용자별 Provider(OpenAI·Anthropic·DeepSeek·Gemini·Grok 등) / 폴백 Hermes API Server·OpenAI 호환 | `server/utils/ai.ts` |
| PC Worker | Python 3.10+ 표준 라이브러리 | Playwright 등 추가 의존성 없음 |
| Cloud | Fly.io (`sch6393-hermes`, nrt), Supabase (eu-west-1) | |

## 주요 스크립트 (`package.json`)

| 스크립트 | 동작 |
|---|---|
| `npm run dev` | Nuxt 개발 서버 (http://localhost:3000) |
| `npm run build` | 프로덕션 빌드 (`.output`) |
| `npm run typecheck` | `nuxt typecheck` |
| `npm run db:validate` / `db:generate` | Prisma 스키마 검증 / 클라이언트 생성 |
| `npm run db:migrate` / `db:deploy` | 마이그레이션 생성(개발) / 적용(운영, `DIRECT_URL` 사용) |

## 구현 현황

| 단계 | 내용 | 상태 |
|---|---|---|
| Phase 1 | Nuxt 3 + Prisma + Supabase 연결, `/api/health`, Dockerfile, `fly.toml` | 완료 |
| Phase 2 | Supabase Auth(매직링크), 세션 쿠키, 대시보드 | 완료 |
| Phase 3 | Worker 프로토콜, Lease 복구, Windows Worker 클라이언트 | 완료 |
| Phase 4 | Task 관리(생성/상세/이벤트/취소/재시도) | 완료 |
| Phase 5 | AI Provider 추상화, 재시도, 사용량 기록, 설정 화면 | 완료 (사용자별 Provider + env 폴백) |
| Phase 6 | Orchestrator(계획→분배→분석), Tool Registry, 권한 검증 | 완료 |
| Phase 7 | Workflow 엔진, cron 스케줄러 | 완료 |
| Phase 8 | 감사 로그, 안정성 | 진행 중 — 백업/복구·성능·보안 검증, Fly 배포·Hermes 앱 기동 남음 |
| Phase 9 | 사용자별 AI Provider(키 암호화), 채팅 세션·이력, 사용자 레이어(페르소나·지식) | 완료 |
| Phase 10 | Hermes 앱(Fly) + 사용자별 Hermes 프로필·키 동기화·프로필 경유 라우팅 | 완료 (배포: `hermes-agent/README.md`) |

미구현/예약된 스키마: `agents`(CRUD API 없음 — `POST /api/tasks`의 `agentId`로만 참조).

## 관련 문서

- [Hermes 연동 설계](hermes-integration.md)
- [백엔드 개요](../backend/backend.md) · [API 엔드포인트](../backend/api-endpoints.md) · [DB 스키마](../backend/backend-database.md)
- [운영/배포](../operations/deployment.md) · [트러블슈팅](../operations/troubleshooting.md)
