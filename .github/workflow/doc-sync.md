# Workflow — 문서 동기화 (Doc Sync)

기능·구조 변경 후 `docs/`와 `.github/` 가이드를 코드에 맞춘다.

## 동기화 순서

1. **소스 코드** — 먼저 변경을 완료한다.
2. **`docs/<카테고리>/<문서>.md`** — 해당 문서 갱신 (한국어).
   - 구조 변경 → `docs/architecture/project-structure.md`
   - API 추가/변경 → `docs/backend/api-endpoints.md` (+ 해당 도메인 문서)
   - DB 변경 → `docs/backend/backend-database.md`
   - 인증 → `docs/auth/login-auth.md`
   - Worker → `docs/backend/worker-protocol.md` / `docs/worker/worker-client.md`
   - 화면 → `docs/frontend/frontend.md`
   - 배포·장애 → `docs/operations/deployment.md` / `troubleshooting.md`
   - **새 문서/이름 변경 → 같은 작업에서 [`docs/README.md`](../../docs/README.md) 인덱스 갱신**
3. **`README.md`** — 개요·빠른 시작이 바뀌었으면.
4. **`VERSION_HISTORY.md`** — 변경을 `## 미릴리스` 아래 날짜별 `###` 그룹으로 추가. **다음 버전 번호는 추측하지 않는다** (사용자가 `v*` 태그로 릴리스). 규칙: [`rule/documentation.md`](../rule/documentation.md).
5. **`.github/` 가이드** — 허브(`copilot-instructions.md`)와 관련 `rule/`·`skill/`·`workflow/` 문서.

## 체크리스트

- [ ] 소스 코드 변경
- [ ] `docs/<카테고리>/<문서>.md` 갱신 (한국어), 파일 추가/이름 변경 시 `docs/README.md` 인덱스 갱신
- [ ] 상대 링크 점검 (없는 파일을 가리키는 링크 없음)
- [ ] 필요한 경우 `README.md` 갱신
- [ ] `VERSION_HISTORY.md`의 `## 미릴리스`에 항목 추가
- [ ] `.github/` 허브·관련 폴더 갱신

동기화가 끝나기 전에는 작업을 완료로 보고하지 않는다.
