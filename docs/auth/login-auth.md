# 로그인 / 인증

Supabase Auth의 **매직링크(이메일 링크)** 로그인. 비밀번호 없이 이메일만으로 로그인하고,
처음 보는 이메일은 자동으로 가입된다. 브라우저는 Supabase에 직접 붙지 않고 항상 Nitro 서버를 거친다.

## 전체 흐름

```
1) /login 에서 이메일 입력
   └─ POST /api/auth/magic-link { email }
        서버: supabase.auth.signInWithOtp({ email, options: { emailRedirectTo, shouldCreateUser: true } })
        emailRedirectTo = APP_URL + "/auth/callback"  (APP_URL 없으면 요청 origin)
        IP당 10분 5회 제한 (429) · 형식 오류 400 · 발송 실패 502

2) 메일의 링크 클릭
   Supabase /auth/v1/verify → <APP_URL>/auth/callback#access_token=...&refresh_token=...&expires_in=...
   (토큰이 URL fragment(hash)에 오므로 서버 로그·Referer에 남지 않는다)

3) /auth/callback (pages/auth/callback.vue, 클라이언트에서 실행)
   └─ hash에서 access_token / refresh_token / expires_in 추출
   └─ POST /api/auth/session { accessToken, refreshToken, expiresIn }   (timeout 30s)
        서버: supabase.auth.getUser(accessToken) 로 검증 → httpOnly 쿠키 저장 → 사용자 동기화
   └─ navigateTo('/')

4) 이후 요청: 쿠키 sb-access-token 또는 Authorization: Bearer 로 requireUser 통과
```

- 미들웨어(`middleware/auth.global.ts`)는 `/auth/callback`을 인증 검사 없이 통과시키고, `/login`은 로그인 상태면 `/`로 보낸다.
- 콜백 페이지는 hash의 `error_description`(만료·사용된 링크 등)을 그대로 보여주고 `/login`으로 돌려보낸다.

## 세션 쿠키 (`server/utils/auth.ts`)

| 쿠키 | 값 | 옵션 |
|---|---|---|
| `sb-access-token` | Supabase access token(JWT) | httpOnly, sameSite=lax, secure(prod), path=/, maxAge=`expires_in`(기본 3600) |
| `sb-refresh-token` | refresh token | httpOnly, sameSite=lax, secure(prod), path=/, maxAge=30일 |

- `GET /api/auth/me`: 쿠키(또는 Bearer) → `requireUser`.
- `POST /api/auth/refresh`: `sb-refresh-token`으로 `refreshSession` → 새 쿠키. 실패 시 쿠키 삭제 + 401.
- `POST /api/auth/logout`: 쿠키 삭제.
- `POST /api/auth/login`(이메일+비밀번호)은 남아 있지만 UI는 매직링크만 쓴다.

## 사용자 동기화 (`syncUser`)

- 로그인(세션 교환·`me`) 때마다 `auth.users`의 사용자를 우리 `users` 테이블에 반영한다.
- **단일 SQL upsert** (원격 DB 왕복 최소화):
  ```sql
  INSERT INTO users (id, email, name, role, created_at, updated_at)
  VALUES ($id, $email, $name,
          CASE WHEN (SELECT count(*) FROM users) = 0 THEN 'admin' ELSE 'member' END, now(), now())
  ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email, name = COALESCE($name, users.name), updated_at = now()
  ```
- `users.id` = Supabase `auth.users.id`. **첫 로그인 사용자가 자동 admin**, 이후는 member.

## Supabase Auth 설정 (Dashboard)

1. Authentication → **URL Configuration → Redirect URLs**에 추가:
   - `http://localhost:3000/auth/callback`
   - `https://sch6393-hermes.fly.dev/auth/callback` (배포 도메인, 커스텀 도메인도 각각)
   - Site URL은 배포 도메인으로 두면 링크가 그쪽으로 열린다.
2. Authentication → Sign In / Providers → **Allow new users to sign up** 이 켜져 있어야 자동 가입된다.
3. 메일 발송은 Supabase 기본 SMTP(발송 횟수 제한 있음). 운영 시 Authentication → SMTP Settings에서 커스텀 SMTP 권장.

## API 키 체계

Supabase는 `anon`/`service_role` JWT 키를 폐지하고 **Publishable(`sb_publishable_...`)** / **Secret(`sb_secret_...`)** 키를 쓴다.
이 구조는 서버만 Supabase를 호출하므로 **`SUPABASE_SECRET_KEY`(서버 전용)만 필요**하고 publishable 키는 현재 사용하지 않는다.
키는 절대 브라우저·저장소에 노출하지 않는다(`.env`는 gitignore, Fly는 `fly secrets set`).

## 부가 보호

- `POST /api/auth/magic-link`: IP당 10분 5회 rate limit (메모리, 프로세스 단위).
- `POST /api/auth/session`: 토큰은 Supabase `getUser`로 검증된 뒤에만 쿠키로 바뀐다.

## 관련 문서

- [API 엔드포인트](../backend/api-endpoints.md) · [프론트엔드](../frontend/frontend.md)
- [운영/배포](../operations/deployment.md) · [트러블슈팅](../operations/troubleshooting.md)
