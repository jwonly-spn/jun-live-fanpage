# 먼치킨 키우기 사이트

먼치킨(스푼 DJ용 봇 프로그램)의 DJ 키우기 공개 사이트와 스푼 연결 페이지예요. 스푼이 만든 서비스가 아니에요.

- 사이트: https://키우기.com/ (영문 표기 xn--ok0bp87bn6g.com. `docs/`, GitHub Pages, 빌드 없음, `docs/CNAME`)
  - 화면은 **시즌 3 "드래곤볼 모으기"(2027-01-01~01-31) 현황** 하나예요. 첫 화면 `/` 와 `/season3` 이 같은 화면이에요(`docs/views/season3.js` · `season3-pinball.js` · 그림 `docs/s3/`).
  - 날짜로 화면을 고르지 않아요. 시작 전·마감 뒤 글은 시즌 3 화면이 스스로 정해요. 기기 시계가 틀리면 서버 시각에 맞춰요(`docs/lib/clock.js`).
- DJ 키우기 서버: Supabase Edge Function `kiugi` (`supabase/functions/kiugi/`) — 지금 하는 일은 시즌 3(`season3*.ts`, 표·함수 `supabase/migrations/20261228_kg_s3.sql`)뿐이에요.
- 팬페이지 서비스는 2026-10-08에 마쳤어요. 함수 `fanpage`는 health 말고 모두 410을 돌려줘요(`supabase/functions/fanpage/`).
- 설계서: `API.md`
- 검사: `node --test tests/` (서버 SQL 검사는 `PGLITE_ENTRY` 환경 변수로 PGlite 의 `dist/index.js` 위치 지정)
- 미리 보기: `node tools/serve.mjs [포트]` → http://127.0.0.1:5173/ (localhost 에서는 진짜 서버에 묻지 않아요 — 현황 대신 "불러오지 못해" 글이 보여요)
- 올리기 전 찍기: `node tools/stamp.cjs`(파일 내용 해시 주소 · import map — `tools/deploy-site.cjs` 가 저절로 부른다)

## 끝난 시즌 걷어냄 (2027-01-01)

- 시즌 2 "몬스터 영토전"(2026-12-01~12-31) 화면을 모두 없앴어요: 영토 지도 · 아이디로 몬스터 찾기 · 몬스터 도감 · 보스전 보기, 그 그림(`docs/s2/` · `docs/kiugi/`)·체험용 가짜 자료(`docs/mock.js`)·도구(`tools/shots.cjs` · `make-map-art.cjs` · `og-image/`).
- 지난 주소는 알림 없이 첫 화면으로 가요(주소창도 첫 화면 주소로): `/map` · `/dex` · `/boss` · `/boss/<번호>` · `/b/<DJ 주소>` · `?id=…` · 시즌 1 `/k/…`·`/items` · 예전 팬페이지 `/p/…`·`/studio`·`/app`. 정말 없는 주소만 "찾는 페이지가 없어서 첫 화면으로 왔어요." 알림이 떠요.
- `docs/og.png`(예전에 공유된 링크가 가리키는 그림)는 시즌 3 그림(`og-s3.png`)과 같은 파일로 바꿨어요.
- 서버 함수의 시즌 1·2 요청은 데이터베이스에 쓰지 않고 정해 둔 답만 줘요(`API.md` 맨 위). 표(kg_pages · kg_hearts · kg_heart_votes · kg_fights)와 공개 저장소의 옛 파일은 지우지 않았어요.
