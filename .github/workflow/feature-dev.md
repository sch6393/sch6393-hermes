# Workflow — 새 기능 개발

1. **이해**: [`docs/README.md`](../../docs/README.md) → 해당 카테고리 문서를 읽는다.
2. **설계 확인**: 파일 구조, DB 변경(필요 시 마이그레이션), API, 화면을 먼저 정리하고 사용자 승인을 받는다.
3. **구현**: 필요한 레이어만 만진다.
   - API: `server/api/**` (경로 = URL), 공용 로직은 `server/utils/**`
   - DB: `prisma/schema.prisma` + `prisma/migrations/<timestamp>_<name>/migration.sql` → `npx prisma migrate deploy` → `npx prisma generate`
   - 백그라운드 처리: `server/plugins/*` Runner (재진입 가드·`timer.unref()`·`RUNNERS_DISABLED` 존중)
   - 화면: `pages/*.vue` (내비는 `components/AppHeader.vue`에 추가)
4. **검증**: `npm run typecheck` (코드 변경 시), `npm run build`, 필요하면 로컬 E2E.
   - 로컬 E2E 팁: Supabase 대신 PGlite(`@electric-sql/pglite-socket`) + mock Supabase + mock Hermes 서버로 `.output` 서버를 띄워 검증할 수 있다. 종료 후 임시 프로세스·파일 정리.
5. **문서 동기화**: [`doc-sync.md`](doc-sync.md) 체크리스트 수행.
