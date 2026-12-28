# 트러블슈팅 (겪은 문제와 해결)

지금까지 실제로 겪은 문제를 증상 → 원인 → 해결 순으로 정리한다.

## 1. `npm run dev`가 `Cannot find native binding ... @oxc-transform/binding-win32-x64-msvc`

- **증상**: npm optional dependency 버그처럼 보이는 오류. `[cause]: An Application Control policy has blocked this file`이 실제 원인.
- **원인**: Windows **Smart App Control**이 서명 없는 `transform.win32-x64-msvc.node` 로드를 차단 (CodeIntegrity 이벤트 3077/3118 "Smart App Control Block Details").
- **해결(적용됨)**: devDependency에 `@oxc-transform/binding-wasm32-wasi@0.143.0` 추가 → oxc-transform이 WASM 바인딩으로 폴백. `npm run dev`/`build` 정상. (Linux/Docker는 기존 네이티브 바인딩 사용)
- **경고**: 기동 시 `ExperimentalWarning: WASI is an experimental feature`가 stderr에 출력되어 Nuxt CLI가 `ERROR`로 표시하지만 경고일 뿐이다. 숨기려면 `$env:NODE_OPTIONS="--disable-warning=ExperimentalWarning"`.
- **대안**: Smart App Control을 끄면(Windows 보안 → 앱 및 브라우저 제어 → 스마트 앱 컨트롤 → 끔) wasm 폴백 제거 가능. 단 한 번 끄면 재설정 없이 다시 켤 수 없다.
- **주의**: 향후 다른 패키지의 서명 없는 네이티브 모듈도 같은 방식으로 차단될 수 있다(같은 이벤트 로그로 확인). 성능 문제 없이 동작하나, Nuxt 업데이트로 `oxc-transform` 버전이 바뀌면 wasm 폴백 버전도 맞춰야 한다.

## 2. Supabase DB 접속 실패: `P1001 Can't reach database server` (직접 연결)

- **원인**: `db.<ref>.supabase.co`는 IPv6(AAAA)만 해석되고 IPv4 환경에서 접속 불가.
- **해결**: Session pooler 주소(`aws-0-<region>.pooler.supabase.com:5432`, 사용자 `postgres.<ref>`)를 `DIRECT_URL`/`DATABASE_URL`로 사용.

## 3. `FATAL: (ENOTFOUND) tenant/user postgres.<ref> not found`

- **원인**: pooler host의 리전이 프로젝트 리전과 다름. (이 프로젝트는 `eu-west-1` → `aws-0-eu-west-1.pooler.supabase.com`; `ap-northeast-1`은 tenant가 없음)
- **해결**: Supabase Dashboard → Connect의 실제 pooler host/리전을 사용.

## 4. 매직링크 로그인 후 "로그인 확인 중…"에서 멈춤

- **증상**: 콜백 페이지가 넘어가지 않고, 첫 시도에는 500. 브라우저 네트워크에 `POST /api/auth/session`이 오래 걸림.
- **원인**: 이 PC 네트워크에서 **Transaction pooler(6543) TCP 연결이 5.4초**, Prisma 쿼리마다 4~6초(첫 쿼리 ~3.7s, 이후 ~1.5s). 로그인 시 사용자 동기화(3쿼리)에 ~20초 소요, 첫 시도는 타임아웃성 500. 로컬 session pooler(5432)는 첫 쿼리 ~2.9s 후 ~0.3s.
- **해결**: `DATABASE_URL`을 **Session pooler(5432, `?connection_limit=1`)** 로 변경. `syncUser`를 단일 SQL upsert로 변경(3쿼리 → 1쿼리). 콜백 `fetch`에 30초 타임아웃 추가. → health 4.5~6.7s → 0.4~0.8s.

## 5. 개발 서버 쿼리 지연 / 오래된 env

- `.env`를 바꾼 뒤에는 `npm run dev`를 재시작해야 반영된다(자식 프로세스 env 캐시).
- Prisma 클라이언트 재생성(`npx prisma generate`) 중 `EPERM: rename ... query_engine-windows.dll.node` → 실행 중인 dev 서버를 먼저 중지한다.

## 6. Fly.io 웹 Launch: `Could not find a Dockerfile, nor detect a runtime or framework`

- **원인**: 코드 커밋이 아직 GitHub에 push되지 않아 저장소에 README만 있었음.
- **해결**: push 후 재시도. 앱 이름은 `fly.toml`의 `app`과 일치해야 한다(`sch6393-hermes`). 웹이 계속 실패하면 CLI(`fly deploy`).

## 7. `git push` 인증 실패: `Invalid username or token. Password authentication is not supported`

- **원인**: GitHub HTTPS는 계정 비밀번호를 허용하지 않는다.
- **해결**: PAT(Fine-grained: 해당 저장소 Contents read/write, 또는 classic `repo`)을 비밀번호 자리에 입력하거나, Git Credential Manager의 브라우저 로그인을 사용한다. 잘못 저장된 자격증명은 `'protocol=https','host=github.com','' | git credential reject`로 제거.

## 8. Python Worker ↔ 로컬 서버에서 간헐적 `ConnectionResetError`

- **원인**: Windows 환경에서 urllib(`Connection: close`) 요청이 간헐적으로 reset(서버 문제 아님 — curl은 10/10 성공).
- **해결**: worker의 HTTP 클라이언트를 **keep-alive `http.client`** 로 구현하고, 오류 시 재연결 + 최대 3회 재시도. 서버 쪽은 lease 만료 복구가 안전망(응답을 잃은 claim은 90초 후 reaper가 회수).
- **참고**: 로그 인코딩은 `sys.stdout.reconfigure(encoding="utf-8", errors="replace")`로 cp932 크래시 방지.

## 9. `TaskEvent`(BigInt) 응답 500: `Do not know how to serialize a BigInt`

- **원인**: `task_events.id`가 BIGSERIAL(BigInt)이라 JSON 직렬화 실패.
- **해결**: API 응답에서 `id`를 문자열로 변환(`GET /api/tasks/:id`, `GET /api/ai/usage`).

## 10. pglite-socket 로컬 E2E에서 `prepared statement "s0" already exists`

- 로컬 검증용 PGlite는 한 연결을 공유해 prepared statement가 남는다. `DATABASE_URL`에 `pgbouncer=true`를 붙이면 prepared statement를 쓰지 않아 재현되지 않는다. 실제 Supabase에서는 session pooler(5432) 사용으로 해소.

## 11. Fly/Docker 빌드에서 `npm ci` 실패: `Missing: magicast@0.3.5 from lock file`

- **증상**: Depot 빌드의 `RUN npm ci`(node:22-alpine의 npm 10.9.9)가 `package.json과 package-lock.json이 동기화되지 않았다`며 실패.
- **원인**: `package-lock.json`이 일관되지 않았다 — `@prisma/config@6.19.3 → c12@3.1.0`이 요구하는 `magicast@^0.3.5`가 lock에 없고 루트 `magicast@0.5.5`로 잘못 dedupe됨(`npm ls`에서 `invalid: "^0.3.5"`). 로컬 Windows(이미 설치된 `node_modules`, npm 11.17)에서는 드러나지 않고, `npm ci`처럼 lock을 엄격히 검증할 때만 실패한다.
- **해결**: npm 10.9.9로 lock 재생성 — `npx -y npm@10.9.9 install --package-lock-only`. 이제 `node_modules/@prisma/config/node_modules/magicast@0.3.5`가 포함되고 `npm ci --dry-run`이 npm 10·11 모두 통과.
- **예방**: 의존성 추가 후 배포 전에 `npx -y npm@10.9.9 ci --dry-run`으로 확인하거나, Docker 이미지의 npm 버전과 같은 버전으로 lock을 만든다.

## 12. `flyctl` 실행 시 `An Application Control policy has blocked this file` (Windows 스마트 앱 컨트롤)

- **증상**: `flyctl --help` 등 모든 flyctl 명령이 `Program 'flyctl.exe' failed to run: An Application Control policy has blocked this file`로 실패.
- **원인**: Windows 11 **스마트 앱 컨트롤(Smart App Control)** 이 켜져 있고(`HKLM:\SYSTEM\CurrentControlSet\Control\CI\Policy\VerifiedAndReputablePolicyState = 1`), `flyctl.exe`가 **디지털 서명 없음**(`Get-AuthenticodeSignature` → `NotSigned`)이라 실행이 차단된다. 항목 1의 oxc 네이티브 바이너리 차단과 같은 원인이다. 스마트 앱 컨트롤에는 파일별 허용 목록이 없다.
- **해결**: 배포를 **GitHub Actions** 로 옮긴다 — [deployment](deployment.md) 의 "Fly.io 배포 → A. GitHub Actions". (스마트 앱 컨트롤을 끄면 flyctl이 동작하지만, 다시 켜려면 Windows 초기화가 필요해 비권장.)
- **참고**: `/user/personal_access_tokens` 등 Fly API 토큰은 `FlyV1 ` 접두사를 포함해 그대로 저장한다. 만료된 토큰은 Machines API에서 `401 unauthorized: token expired`로 드러난다.

## 관련 문서

- [배포/운영](deployment.md)
- [로그인/인증](../auth/login-auth.md) · [DB 스키마](../backend/backend-database.md) · [Worker 클라이언트](../worker/worker-client.md)
