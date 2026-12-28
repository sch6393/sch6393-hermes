# 문서 규칙 (Documentation Rules)

이 저장소의 문서가 코드와 어떻게 동기화되는지 정의한다.

## 정책

- `docs/` 아래 모든 문서는 **한국어**로 쓴다.
- `docs/`는 **카테고리 폴더**로 정리한다 — 새 문서는 주제에 맞는 폴더에만 만들고, `docs/` 루트에 파일을 만들지 않는다:
  `architecture/` · `backend/` · `auth/` · `frontend/` · `worker/` · `operations/`
  전체 인덱스는 [`docs/README.md`](../../docs/README.md) — 모든 에이전트가 먼저 읽는 페이지.
- 문서 간 링크는 **상대 경로 파일 링크**(`../backend/backend-database.md`). 파일을 옮기거나 이름을 바꾸면 **모든 참조를 같이 수정**하고, 작업을 끝내기 전에 상대 링크가 실제 파일을 가리키는지 확인한다.
- 루트 [`VERSION_HISTORY.md`](../../VERSION_HISTORY.md)는 앱 변경 이력(한국어, 최신순). Git 태그(`v*`) 1개 = 1 버전.
- 특징·구조가 바뀌면 **다음 순서**로 동기화한다:
  1. 소스 코드
  2. `docs/<카테고리>/<문서>.md` (문서 추가/이름 변경 시 [`docs/README.md`](../../docs/README.md) 인덱스도)
  3. [`README.md`](../../README.md)
  4. [`VERSION_HISTORY.md`](../../VERSION_HISTORY.md)
  5. `.github/` 가이드 (`copilot-instructions.md` 허브와 `rule/`·`workflow/`·`skill/`·`role/` 폴더)
- 문서 동기화가 끝나기 전에는 기능/구조 변경 작업을 완료로 보고하지 않는다.

## 링크 점검

- `docs/`·`README.md`·`.github/`의 모든 **상대 링크**는 저장소 안의 실제 파일을 가리켜야 한다.
- 외부 URL(예: Hermes 공식 문서)은 절대 URL로 둔다.
- 예외: 설명을 위한 예시 경로(코드 블록 안의 경로)는 링크가 아니다.

## 버전 이력 (`VERSION_HISTORY.md`)

- 앱 변경 이력, **한국어, 최신순**. 맨 위 `## 미릴리스 (<날짜>)` 아래에 날짜별 `### <주제> (<YYYY-MM-DD>)` 그룹으로 쌓는다.
- **버전의 정본은 Git 태그(`v*`)다.** 에이전트/AI는 다음 버전 번호를 추측하지 않는다.
  - 릴리스는 사용자가 `v*` 태그를 만들면 일어난다. 태그가 없는 변경은 `## 미릴리스`에만 기록한다.
  - 파일과 태그가 어긋나면 Git 태그에서 기준을 읽는다:
    `git for-each-ref --sort=-v:refname --format='%(refname:short) | %(creatordate:short) | %(objectname:short)' refs/tags`
  - 태그가 생기면 `## 미릴리스` 내용을 `## <태그> (<YYYY-MM-DD>) · <짧은 해시>` 섹션으로 옮긴다(태그 이름은 Git에 존재하는 그대로).
- 기능·동작 변경·수정은 이를 구현한 작업과 **같은 작업**에서 기록한다.

## 문서 맵

루트 문서:

- `VERSION_HISTORY.md` — 변경 이력 (한국어)
- `README.md` — 프로젝트 진입점 (개요·빠른 시작·문서 링크)

`docs/` 카테고리 (상세 목록은 [`docs/README.md`](../../docs/README.md)):

| 폴더 | 이럴 때 읽는다 |
|---|---|
| `docs/architecture/` | 전체 구조, 저장소 트리, Hermes 연동 설계 |
| `docs/backend/` | Nitro API, DB 스키마, Worker 프로토콜, AI Provider, Orchestrator, Workflow/Scheduler |
| `docs/auth/` | 매직링크 로그인, 세션 쿠키, Supabase Auth 설정 |
| `docs/frontend/` | Nuxt 페이지·컴포넌트·인증 미들웨어 |
| `docs/worker/` | Windows PC Worker 클라이언트 |
| `docs/operations/` | 로컬 실행, Fly.io 배포, 트러블슈팅 |
