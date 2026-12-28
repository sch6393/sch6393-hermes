# Skill — 인증 (매직링크)

상세: [`docs/auth/login-auth.md`](../../docs/auth/login-auth.md)

## 꼭 기억할 것

- 로그인은 Supabase 매직링크: `POST /api/auth/magic-link` → 메일 링크 → `/auth/callback#access_token=...` → `POST /api/auth/session` → httpOnly 쿠키(`sb-access-token`, `sb-refresh-token`).
- `/auth/callback`은 미들웨어에서 인증 검사 없이 통과해야 한다(`middleware/auth.global.ts`).
- Supabase 키: **secret key(`sb_secret_...`)만 서버에서** 사용. publishable 키는 미사용. 키를 브라우저·문서·저장소에 노출하지 않는다.
- `syncUser`는 단일 SQL upsert로 `users` 동기화, **첫 사용자만 admin**.
- 매직링크 redirect는 `APP_URL`(없으면 요청 origin) + `/auth/callback` → Supabase Auth → URL Configuration의 Redirect URLs에 반드시 등록되어 있어야 한다.
- 신규 사용자 자동 가입은 Supabase "Allow new users to sign up" 설정에 달려 있다.
- rate limit(IP당 10분 5회)은 프로세스 메모리 기준 — 인스턴스가 늘어나면 별도 저장소가 필요.
