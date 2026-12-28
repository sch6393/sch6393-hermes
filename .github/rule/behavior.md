# 행동 규칙 (Behavior)

## 변경

- **작업에 필요한 것만 정확하게** 바꾼다. 관련 없는 기존 문제는 고치지 않되, 내 변경이 만든 버그·강하게 결합된 버그는 고친다.
- 기존 패턴·스타일을 따른다(Nuxt 자동 import, `createError({ statusCode, statusMessage })`, `prisma.$transaction` 등).
- 불확실하면 가정을 밝히고 질문한다.

## 검증

- 코드 변경 후 최소한 `npm run typecheck`를 실행한다.
- 코드 생성이 바뀌면 `npm run build`도 확인한다. Python 변경은 `py -3 -m py_compile worker-client/windows/worker.py`.
- 실행하지 않은 테스트·확인을 통과했다고 보고하지 않는다.
- 문서만 변경한 작업은 링크 점검(상대 링크가 파일을 가리키는지)만 한다.

## 커밋 / 푸시

- 커밋·푸시는 **사용자가 요청하면** 수행한다.
- **브랜치를 따로 만들지 않는다.** feature/PR 브랜치 없이 **항상 `main`에 직접 커밋하고 `git push origin main`**으로 푸시한다.
- 커밋 메시지는 Conventional Commits(`feat:`, `fix:`, `chore:`, `docs:`) 형식의 영어 제목 + 상세 본문, 마지막에 트레일러:
  `Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>`
- 커밋 전에 `git status`로 `.env`·`worker-client/windows/config.json`·`state.json` 등 비밀값 파일이 포함되지 않았는지 확인한다(`.gitignore`로 제외됨).

## 배포

- **Fly 배포는 GitHub Actions 로 한다** (`.github/workflows/deploy-hub.yml`, `deploy-hermes-agent.yml`, `hub-secrets.yml`).
  이 PC 는 스마트 앱 컨트롤이 서명 없는 `flyctl.exe` 를 막으므로 로컬 `flyctl` 을 전제로 안내하지 않는다.
- `main` 에 앱 코드를 push 하면 Hub 배포가 자동 실행된다(문서·`hermes-agent/**` 만 바뀌면 Hub 배포는 건너뜀).
- 마이그레이션은 Actions 가 아니라 로컬 `npx prisma migrate deploy` 로 먼저 적용한다.

## 비밀값

- 환경변수·Secret을 코드·`fly.toml`·문서에 하드코딩하지 않는다(문서에는 변수 이름과 예시만).
- Supabase secret key(`sb_secret_...`), Worker 등록 토큰, pepper 등은 브라우저·저장소에 노출하지 않는다.

## 장기 실행 프로세스·백그라운드

- Runner(lease-reaper·orchestrator·workflow·scheduler)는 프로세스 내 플러그인이다. Fly 머신은 **1대만** 유지한다.
- 로컬 E2E 검증 후에는 테스트 서버·임시 파일을 정리한다.
