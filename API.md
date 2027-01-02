# 먼치킨 키우기 사이트 — 설계서 (API 계약)

## 2027-01-01 끝난 시즌 2 걷어냄

사이트 화면은 시즌 3 현황 하나예요(지난 주소는 첫 화면으로 — `README.md`). 서버 함수 `kiugi`의 시즌 1·2 요청은 **데이터베이스를 쓰지 않고**(한도·요청 번호 표에도) 정해 둔 답만 줘요. 옛 판 먼치킨·옛 사이트 화면이 계속 보내도 500 이 나지 않고, 되풀이해 다시 보내지 않게 고른 답이에요. 아래 "바뀐 것"의 시즌 1·2 설명은 지난 기록이에요.

| 요청 | 답 | 까닭 |
|---|---|---|
| `POST app` action `upload` | 200 `{ok:true, closed:true, enabled, slug, url}` — 저장 안 함 | 옛 먼치킨(`kiugi-fanpage.cjs`)은 200 이 아니거나 올리기에 주소가 없으면 1분→30분 간격으로 끝없이 다시 보내요. 주소는 그 기기의 예전 주소(kg_pages 한 줄 읽기), 없으면 기기 번호로 만든 늘 같은 값(저장 안 함). 끄기(`enabled:false`)는 주소가 없으면 null |
| `POST app` action `fight-appear`·`fight-join`·`fight`·`fight-land`·`fight-drop` | 410 `{error:"키우기 시즌 2가 끝나서 보스전 보기는 더 올리지 않아요.", closed:true}` | 옛 먼치킨(`kiugi-fight.cjs` stopsFight)은 408·429 말고 4xx 면 그 판 올리기를 멈춰요(5xx·408·429 는 다시 보내고, 200 은 다음 단계를 계속 보내요) |
| `GET fights`(`?slug=`) | 200 `{now, fights:[]}` | 옛 화면의 "지금 보스전이 없어요" |
| `GET fights/<id>` | 404 `끝났거나 없는 보스전이에요.` | 예전에 없는 판에 주던 답 |
| `GET search` · `GET home` | 200 빈 목록 | 옛 화면의 "없어요" 글 |
| `GET page` · `GET find` · `POST heart` | 404 `{closed:true}` | 예전에 닫힌 페이지에 주던 답. 하트는 세지 않아요 |
| `GET person` | 404 `이 아이디를 찾을 수 없어요…` | 예전에 없는 아이디에 주던 답 |

- 서명·기기 승인 확인은 그대로예요(승인 전 403 · 틀린 서명 403 · 오래된 요청 400). 끝난 요청의 내용 모양은 검사하지 않아요.
- 읽기 답은 `Cache-Control: public, max-age=300`. `GET health` = `{service:"jun-live-kiugi", season3:true, s2:false, hearts:false, snaps}`.
- 시즌 3(`action=season3` · `GET season3` · `POST season3-admin`)은 그대로예요. 시즌 3 은 kg_pages·kg_hearts·kg_fights 를 쓰지 않아요.
- 표와 공개 저장소(kg-snap 의 `home.json`·`page/*.json`, tr-snap 의 `map.json`)의 옛 내용은 지우지 않았어요.

## 2027년 1월 시즌3 (드래곤볼 모으기)

- 1월 1일 0시부터 31일 0시까지 참여해요. 시각은 한국 기준이에요. 이후 새 획득·개봉·구매와 새 폭탄 없이 진행 중이던 투표만 마감해요. 31일 저녁 발표예요.
- 서명한 `POST app`의 `action=season3`에 `payload={event,user,text,dj,delivery}`를 넣어요. event는 방송·청취자와 원본 채팅 번호로 두 앱이 똑같이 만든 값이에요. delivery는 같은 송신의 재시도 때만 유지해요. 서명 nonce는 매번 새로 만들어요. 일반 방송 상태 확인에는 delivery만 보내요.
- 같은 요청에 `payload={users:[청취자 번호…]}`(1~150명)를 넣으면 우리 방 청취자가 가진 것을 물은 차례대로 돌려줘요. `wallets`의 한 칸은 `[일반 복주머니, 황금 복주머니, 세뱃돈, 모은 드래곤볼]`이고 기록이 없으면 null이에요. 읽기만 하고 접속과 폭탄은 바꾸지 않아요. 참가하지 않은 방은 `{joined:false}`예요.
- `!시즌3참가`는 DJ가 name을 함께 보내요. 별도 유료 등급 제한은 없어요. 회원 연결이 없는 기기에는 새 방을 만들지 않아요. 명령은 `!세배`, `!소원 내용`, `!아이템`, `!복주머니 [개수]`, `!황금구매 [개수]`, `!황금복주머니 [개수]`, `!키우기`, `!고`, `!스톱`이에요.
- 모은 드래곤볼은 그 청취자가 우리 방에서 `!황금복주머니`로 찾은 수를 더한 값이에요. `!아이템` 답에도 나와요. 방 구슬이 폭탄으로 줄거나 `!스톱`으로 늘어도 바뀌지 않고, 순위와 추첨에는 쓰지 않아요. 방 줄의 `state.play.finds`에 저장해서 표는 그대로예요.
- 답은 joined, name(처음 참가한 방 이름), answer, notices, vote, results, balls, saved(스톱으로 받을 구슬), bombs(오늘 투표한 폭탄 수), left(다음 폭탄까지 남은 방송 시간, 밀리초), at, wait예요. wait는 다음 확인까지 기다릴 밀리초예요(투표 중 1초, 그 밖에는 최대 10초). 폭탄을 다른 방에 넘기지 않는 규칙이라는 표시로 `solo:true`도 함께 보내요. 같은 채팅을 두 번째 기기가 받으면 duplicate만 돌려줘요. 최초 기기의 같은 전송은 45초 동안 처음 응답을 복구할 수 있어요. 지갑과 소득은 방별로, 세배 횟수는 계정별로 관리해요.
- `!소원 부자되게 해주세요`처럼 남기면 모든 방을 합쳐 시즌에 한 번 해당 청취자의 방 지갑에 일반 복주머니 5개를 더해요. 소원과 지급을 함께 저장해요. `!소원`에만 채팅 닉네임 nickname을 함께 보내요. wishes에는 등록 순서대로 소원 text, 당시 nickname, 등록된 DJ 방 이름 room을 담아요. 계정 번호는 공개하지 않아요. 이전 문자열은 본문만 표시해요. 첫 저장 전에는 생략될 수 있어요.
- 사이트의 `GET season3`은 시작 이후에만 final과 rooms, wishes를 반환해요. rooms에는 방 이름 name, 보유량 balls, 룰렛 칸 slots가 있어요. 음수는 유지하고 룰렛 칸만 0으로 바꿔요.
- 방마다 누적 방송 30분에 폭탄이 하나 떨어지고, 그 방에서만 고스톱을 해요. 다른 방으로 넘어가지 않아요. 첫 투표는 2분, 고에 성공한 뒤 이어지는 투표는 1분이에요. 새 폭탄의 터질 확률은 10%이고 고에 성공할 때마다 10%포인트씩 늘어나요(최대 100%). 투표 중에 다음 30분이 되면 겹쳐 열지 않고 끝난 뒤에 하나만 열어요.
- 고에 성공하면 구슬 1개를 따로 쌓아요. 스톱이면 쌓은 구슬을 모두 방 구슬에 더하고 끝나요. 첫 투표에서 스톱하면 그대로 끝나요. 터지면 쌓은 구슬을 모두 잃고 방 구슬도 2개 줄어요. 이때 0개 밑으로는 내려가지 않고, 이미 음수인 방은 그대로예요. 세뱃돈은 줄지 않아요. 동점이면 DJ가 10초 안에 고르고 고르지 않으면 스톱이에요. 표가 하나도 없으면 바로 스톱이에요. 방송이 꺼졌거나 시즌이 끝난 뒤 고에 성공하면 다음 투표 없이 쌓은 구슬을 바로 받고 끝나요.
- 아직 받지 않은 구슬은 순위나 추첨에 들어가지 않아요. 투표의 `id`는 고마다 새 번호, `round`는 방별 당일 폭탄 순서(한국 시간 자정에 초기화), `risk`는 이번에 터질 확률, `saved`는 아직 받지 않은 구슬 수예요. 결과의 `kind`는 0 고 성공, 1 터짐, 2 스톱이에요. 처리 후 `saved`, 이번에 받은 `claimed`, 터져서 사라진 쌓은 구슬 `lost`가 포함돼요. 넘기던 때에 저장된 투표 없는 폭탄은 그 방이 진행될 때 없애요.
- 저장은 방별 표예요(`kg_s3_room`·`wallet`·`user`·`bomb`·`notice`·`wish`·`receipt`·`adjust`·`meta`). 한 요청은 방 하나를 읽고 진행한 뒤 바뀐 줄만 저장해요. 그 사이 다른 요청이 먼저 저장했으면 하나도 쓰지 않고 다시 읽어서 처음부터 계산해요.
- 방송이 꺼진 방의 투표 마감은 tick이 대신해요. 다른 방의 확인이나 홈페이지 보기가 있을 때 15초에 한 번만 돌아요. 따로 켜 둘 예약 작업은 없어요.
- 홈페이지는 저장소의 `kg-snap/season3.json`(10초)을 먼저 읽고, 60초 넘게 오래됐으면 `GET season3`에 물어요.
- 운영자는 `POST season3-admin`에 관리자 키 머리말 `x-junlive-admin`을 넣어요. `action`은 `view`(방·구슬·고친 기록), `adjust`(`room,before,after,note` — 지금 수량이 before와 다르면 고치지 않아요), `preview`(마감 판정이 끝났는지), `draw`(최종 추첨, 한 번만)예요.
- 표는 `supabase/migrations/20261228_kg_s3.sql`이에요. 새 표와 함수만 더하고 앞 시즌 표는 건드리지 않아요. 올리는 차례는 SQL → 함수 → 사이트 → 앱이에요.

## 바뀐 것

### 보스전 보기 — kiugi 함수 v4 (2026-11-18, 설계 봇 저장소 `docs/superpowers/specs/2026-11-18-bossview-design.md`)
보스전마다 봇이 마감 때 계산한 싸움 대본을 서버가 잠깐 맡아 두고, 사이트(키우기.com)가 생중계로 튼다. 다시 보기는 없다(끝난 판은 10분 뒤 지움). v3 이 받던 요청(시즌 1 v2 올리기 포함)은 그대로 받는다.
- **표** `kg_fights`(SQL `supabase/migrations/20261118_kg_fights.sql`, 마이그레이션 이름 `kg_fights` — 새 표만 더함): 한 판 = (기기, 방송 열쇠 `live_key`, 칸 `k`) 한 줄. 칸 `id`(서버가 만든 12자, 주소와 같은 글자) · `device_id` · `slug`(그 기기의 키우기 페이지) · `phase` `join`·`fight`·`drop` · `boss {type,name,aoe,stage}` · `join_until` · `joined` · `script`(대본) · `land` · `appear_at`·`start_at`·`end_at`·`updated`·`expires`(모두 서버 시계, 밀리초). RLS 켜고 정책 없음(함수만).
- **쓰기**(먼치킨 본체 `app/desktop/kiugi-fight.cjs` → `POST app`, 서명은 `upload` 와 같은 모양 — action 만 다르다): 승인된 기기 · 이 기기의 키우기 페이지(`kg_pages`)가 있어야(없으면 409 `키우기 사이트에 먼저 올려 주세요.`) · 기기당 한 시간 60건(넘으면 429) · 같은 nonce 한 번(409).
  - `fight-appear {liveKey, k, boss:{type,name,aoe,stage}, joinUntil}` → 모집 중 판. `joinUntil` 은 봇 시계라 서버 시계로 고친다(받은 때 + (joinUntil − 서명 시각), 받은 때 ~ 5분 뒤 사이로).
  - `fight-join {liveKey, k, joined}` → 참전 수(모집 중이고 마감 전일 때만 — 마감 뒤·대본 뒤에 온 것은 200 `{ok:true, ignored:true}`).
  - `fight {liveKey, k, script}` → 대본(아래). 시작 = 서버가 받은 때, 끝 = 시작 + 90초. 참전 수 = 대본의 참전 줄 수. 같은 판을 다시 받으면 덮어쓰되 시작·끝은 처음 그대로. 등장 없이 오면 등장이 있었던 것으로 판을 만든다.
  - `fight-land {liveKey, k, land}` → 땅 결과 `{addedPct,pct}` | `{lostPct,pct}` | `{capped:true}` | `{}`(% 0~100, `pct` 칸은 꼭 있고 null 도 됨 — 다른 칸은 버림).
  - `fight-drop {liveKey, k}` → "키우기 사이트에 올리기"를 끔: 그 판을 목록·보기에서 빼고 대본·땅을 비운다. 그 판에 뒤에 오는 요청은 모두 200 ignored.
  - `liveKey` = 봇이 sha256(`kg-fight:` + 방송 번호) 16진 앞 32자로 보낸 것(방송 번호 원문은 받지 않음). `k` = 0 이상 정수.
  - 먼치킨은 408·429 말고 4xx 를 받으면 그 판 올리기를 멈춘다 — 그래서 4xx 는 모양이 틀린 것(400)·너무 큰 것(413)·서명(400/403)·승인(403)·페이지 없음(409)·한도(429)뿐. 없는 판·지난 판(expires)·지운 판의 참전 수·땅·지우기는 200 ignored(대본·등장은 지난 판 자리에 새 판). 같은 판 요청이 겹치면 줄을 본 그대로일 때만 바꾸고 아니면 다시 읽는다.
- **대본**(FightScript v1 — 봇 `app/src/bot/kiugi/fight-script.mjs`): `{v:1, boss, team:[{label, sp, type, name, stage, lv}], buff:{b,name,a,h,hero}|null, hp, left, win, rounds, maxRounds, mvp:{i,dealt}|null, events, land}`.
  `label` 은 키우기 아이디(`^[가-힣]{1,6}#[가-힣A-Za-z0-9]{1,8}$`, NFC) 또는 null. 글이지만 이 규칙에 맞지 않으면(봇 규칙 `^[가-힣]{1,6}#.+$` 는 통과해도) **그 이름만 null 로 바꾸고 판은 받는다**(200 — 먼치킨은 4xx 에 그 판을 통째로 멈추므로). 글이 아닌 label(숫자·객체 등)만 400 `보스전에 올리는 이름은 키우기 아이디(글)나 빈칸만 쓸 수 있어요.` **보스·광역기·몬스터·버프 이름은 시즌 파일(`docs/kiugi/season-s2.json` — 봇과 같은 파일)·봇 버프 표에 있는 이름만 그대로**(NFC로 견줌), 없으면 그 글만 대신 글(그 속성 보스의 이름·광역기 / 그 종·단계 이름 / 그 인원의 버프 이름, 표에 없는 속성·종이면 `보스`·`공격`·`몬스터`)로 바꾸고 판은 받는다(200 — 2026-11-21 검수 S7c, 표는 `lib.ts` `S2_BOSS_NAMES`·`S2_MONSTER_NAMES`·`BUFF_NAMES`, 시험이 시즌 파일과 같은지 견줌 — 시즌 파일 이름이 바뀌면 함수도 다시 올린다). 등장(`fight-appear`)의 보스도 같다. 사건은 짧은 배열 `h[round,i,dmg,e,before,after]` · `b[round,i,dmg,e,ko,oneShot,hp]` · `c[round,hp]` · `a[round,hp,[[i,dmg,e,ko],…]]`(e 0·1·2, ko·oneShot 0·1, i 는 참전 줄 번호, round 1~maxRounds). 아는 칸만 새로 담고 다른 칸(닉네임 같은 것)은 버린다. 보낸 `id`·`dj`·`k`·시각은 쓰지 않는다(서버 값). 대본 JSON 이 UTF-8 256KB 를 넘으면 413.
- **읽기**(누구나, 캐시 5초): DJ 이름은 키우기 페이지 이름(`kg_pages.name`). 페이지를 닫았거나(올리기 끔) 기기가 승인 상태가 아니면 보이지 않는다. 기기 번호·방송 열쇠는 내보내지 않는다.
  - `GET fights` → `{now, fights:[{id, dj:{slug,name}, boss:{type,name,stage}, phase, joined, appearAt, joinUntil, startAt|null}]}` — 싸우는 중(끝난 것 now > end_at 은 뺌)과 모집 중(**마감 `joinUntil` + 90초까지만** — 봇이 멈춰 대본이 안 온 판이 목록에 남지 않게. 줄은 expires 까지 남아 늦은 대본이 오면 다시 목록에), 지운 것 빼고, **메인에 보이기를 끈 DJ(`main=false`)의 판도 뺀다**(메인 목록·전체 찾기와 같게), 나온 때 최근 순 100개.
  - `GET fights?slug=<DJ 주소>`(2026-11-19 — 채팅 생중계 링크 `키우기.com/b/<주소>` 가 쓴다) → 같은 모양, **그 DJ 의 판만**. `main=false` 여도 나온다(자기 주소로는 보임 — `page?slug=` 처럼). 주소 모양이 아니면 404.
  - `fights/<id>` 는 `main=false` 여도·마감이 지난 모집 판이어도 expires 까지 열린다(`page?slug=` 처럼 — 오래된 모집을 어떻게 보일지는 사이트가 정한다).
  - `GET fights/<id>` → `{now, fight:{…목록 칸(boss 에 aoe 도), script, land}}` | 404 `끝났거나 없는 보스전이에요.` 끝난 판도 expires 까지 읽힌다(늦게 온 사람에게 결과 한 장면). `script` 는 저장한 대본 + `id`·`dj`·`k`·`appearAt`·`joinUntil`·`startAt`(서버 값)·`land`(fight-land 로 받은 것, 없으면 대본의 것) — 모집 중이면 null.
- **지우기**: 보스전 요청(쓰기·읽기)이 올 때 1% 로 expires 지난 줄을 지운다. expires = 나온 뒤 15분(대본이 오지 않은 판) · 대본을 받으면 끝 + 10분.
  - 읽기 한도·기억(2026-11-19): `GET fights`(전체·주소마다) · `GET fights/<id>`(판마다)는 함수 안에서 **3초 기억**(`FIGHT_READ_MS` — 그사이 올라온 것은 3초 안에 보인다 · `now` 는 기억하지 않고 답마다 지금 · 404 는 기억하지 않음) · 한 IP **1분에 목록 240번 · 한 판 240번**(`FIGHT_READ_PER_MIN`, 따로 센다) — 넘으면 429 `요청이 많아요. 잠시 뒤에 다시 해 주세요.`(사이트는 30초 쉬었다 다시 묻는다).
- `GET health` 는 그대로(새 칸 없음) — 함수 v4 가 올라갔는지는 `GET fights` 가 `{now, fights:[]}` 로 확인.

### 시즌 2 "몬스터 영토전" (2026-11-15 — 2026-12-01 0시 공개용, 기록 `notes/20261115-s2-site.md`)
약속 문서: `기획\시즌2-몬스터영토전\spec.md`(5·7절). 시즌 1 화면(캐릭터 페이지·DJ 페이지·옷 도감·입혀 보기·저장하기)과 시즌 1 그림(`docs/kiugi*`, `docs/pets`)은 걷어냈다. 예전 주소(`k/…`, `items`, `p/…`, `studio`, `app`)는 첫 화면으로(캐릭터 주소면 그 아이디로 찾기).
- **사이트 화면**: 첫 화면 `/` = 영토 지도(화면 가득) → 아이디로 몬스터 찾기(`/?id=밤톨`) → 땅 순위·지도 소식 → 땅을 넓히는 법 · 몬스터 도감 `/dex`(`/dex?id=밤톨%23먼치` 면 그 청취자가 데려간 몬스터는 색, 못 만난 것은 그림자).
- **지도 파일(영토 서버 → 사이트)**: 공개 저장소 버킷 `tr-snap` 의 `map.json` — `https://aksegkhhugqvvaidgvro.supabase.co/storage/v1/object/public/tr-snap/map.json`(사이트는 함수를 부르지 않고 이 파일만 읽는다. index.html 이 처음부터 미리 받고, 3분마다 다시 읽는다 — 화면이 숨어 있으면 쉰다. 없으면(400/404) 시즌 시작 전 화면).
  ```
  {season:"s2", updatedAt:ISO|ms, endsAt:"2026-12-31T23:59:59+09:00", startsAt?:ISO, final?:true,
   grid:{w:120, h:75},
   owner:"-2*240,-1*12,3*4,…",   // 칸마다(왼쪽 위부터 줄마다) 값 하나를 "값*개수"로(개수 1이면 값만). -2 바다 · -1 숲(아무도 없는 땅) · 그 밖 = DJ(djs[].id)
   col:"-1*5000,7*12,…",         // 식민지: -1 아님 · 그 밖 = 원래 주인 DJ(djs[].id). 칸의 지금 주인은 owner.
   djs:[{id:정수, name:"별사탕", color?:"#e34948", cap?:칸 번호|[x,y], pct, colPct, ruledPct, dayDelta}],
   feed:["별사탕 · 보스 토벌 성공 · 땅 +0.4%" | {text, at}],   // 최근 20줄
   prize:{text}}                  // 없으면 "1등 DJ에게 먼치킨 한 달 무료 이용권 + 상금 486스푼"
  ```
  · **owner 에는 바다를 -2 로 꼭 넣는다**(Codex 대륙 그림의 땅 모양을 사이트가 서버와 같게 보려고). 바다가 하나도 없으면 사이트는 자기 땅 칸(`docs/s2/land-grid.json`, 없으면 report.html MapCore 절차 대륙)을 쓴다.
  · `djs[].id` 는 owner·col 에 쓰는 정수(모두 정수가 아니면 사이트는 값을 djs 차례 번호로 읽는다). `color` 는 있으면 쓰고, 없거나 파랑 계열(바다와 헷갈림)이면 사이트가 id 로 고정 색을 고른다(`lib/map-core.js MAP_PALETTE` — 16색 뒤로는 파랑을 뺀 색상 고리). `pct`·`colPct`·`ruledPct` 가 없으면 사이트가 칸으로 센다. 청취자 정보는 넣지 않는다.
  · 문서 예시 줄인 글은 값 쌍 배열(`[[값,개수],…]`)·풀어 쓴 배열(`[값,…]`)도 받는다.
- **그림 지도**: Codex 대륙 그림(시안 `기획\시즌2-몬스터영토전\시안\02_지도\continent_s2.png` 2400×1500 · `land_mask.png`)을 `tools/make-map-art.cjs`(Electron)로 → `docs/s2/continent.webp`(1600×1000, 약 120KB — 바탕) · `docs/s2/land.png`(땅 모양 알파 — DJ 물감을 해안선으로 자른다) · `docs/s2/land-grid.json`(120×75 땅 칸, **칸 하나 = 원본 20×20 픽셀, 땅 픽셀(마스크 128 이상)이 절반 이상이면 땅** — 영토 서버도 이 파일·규칙을 쓰면 지도와 %가 맞는다). 그림을 못 받으면 예전처럼 컴퓨터가 그린 대륙·산·나무.
- **몬스터 그림·이름·설화**: 먼치킨 저장소 `app/public/kiugi/s2/monster_<속성>_<nn>_<단계>.webp`(256px 투명 — 18종 × 3단계 = 54장)·`boss_<속성>.png`(아직 없음) 와 `season-s2.json` 이 `tools/sync-kiugi-site.mjs`(먼치킨 저장소)로 `docs/kiugi/` 에 오면 그것을 쓴다(그림 목록 = `docs/kiugi/manifest.json files.s2`). 목록은 `season-s2.json` 의 `monsters:[{id, type, name, stageNames:[3], rare?, animal, lore, dex:[3]}]`(파일 차례 그대로 — 2026-11-15 확정 18종, _03 = 드문 몬스터) · `intro`(대륙 이야기) · `bosses:[{type|id,name}]`(예전 모양 `stages`·`names`·객체 모양도 받음 — `lib/monsters.js readCatalog`). 파일이 없으면 자리 목록(속성마다 3종, "불 몬스터 1") + 속성 색 동그라미. 도감은 설화를 접어 두고(`📜 설화 읽기`), `?id=` 로 볼 때 못 만난 몬스터의 설화는 숨기고 닿지 않은 단계 도감 글은 "???".
- **kiugi 함수 올리기 v3**(먼치킨 → 서버, 서명·주소는 그대로 `POST app`, 머리말 `JUN-LIVE-KIUGI/1`):
  ```
  {enabled:true, v:3, at?, paused?, main?, season:"s2" | {id:"s2",name,endsAt},
   character:{name:"먼치"} | name:"먼치",            // 아이디 뒤 이름(사이트 전체에서 하나만 — 예전과 같은 규칙)
   people:[{id:"밤톨#먼치", lead:"water_01"|null, monsters:[{sp:"water_01", stage:1~3, lv:1~9999}]}]}
  ```
  서버는 아이디·대표·몬스터만 담고 다른 칸(닉네임·냥·경험치)은 버린다. 몬스터 종류는 `<영문 소문자>_<두 자리>`(같은 종류는 하나, 24마리까지), 대표는 가진 몬스터일 때만(아니면 null). 순서는 보낸 그대로. 대표·몬스터가 바뀌면 "새로 꾸민 때"(ch)도 바뀐다.
  **시즌 1 v2(옷)는 2026-12-01 0시(한국)부터 400 `시즌 1이 끝났어요. 먼치킨을 새 버전으로 업데이트하면 시즌 2 몬스터가 올라가요.`**(끄기 `{enabled:false}` 는 그대로). `GET health` = `{v:3, s2:true, v2Until:"2026-11-30T15:00:00.000Z", …}`.
- **kiugi 함수 남긴 길**: 시즌 2 사이트가 부르는 것은 `GET search?q=`(카드 `{slug, djName, id, level, worn:{}, lead, monsters, hearts}` — 시즌 1 사람은 lead·monsters 칸이 없다) 하나. `person` 도 lead·monsters 를 준다. `page`·`find`·`home`·`heart`·미리 만든 답(kg-snap)은 시즌 1 사이트용 — 그대로 두지만 시즌 2 사이트는 부르지 않는다(지울지는 시즌 1 기록을 지울 때 함께 정할 것). 표·SQL 은 바뀐 것 없음.

### 1.0.0 준비 (2026-10-20, 함수 판 12 — 배포 순서는 저장소 맨 위 `CHANGES-20261020-w6.md`)
- **캐릭터 이름 넘겨받기**: 같은 이름으로 올린 다른 기기가 이름을 넘겨받는 경우는 둘 — ①이름 주인 기기가 승인 상태가 아님(관리 화면에서 차단·대기, 심사용, 기록 없음) ②이름 주인 페이지가 60일 동안 아무것도 올리지 않음. "같은 DJ 면 바로"는 없다: 승인 서버의 고유닉(`junlive_devices.tag`)은 기기가 스스로 신고한 값이라 쓰지 않고, 스푼이 확인한 DJ 계정 값은 저장된 곳이 없다(스푼 연결 표 `sp_links`는 기기 번호·잠긴 토큰·권한·때뿐). 끄기(내용 없음)·시즌 준비 중만으로는 넘겨주지 않는다("끄기는 이름을 지킨다"). 옛 페이지는 내용·이름 열쇠·하트를 비우고(주소 묶음 줄은 남음) 미리 만든 답을 `{closed:true}`로 덮는다. 그사이 옛 페이지가 다시 올렸으면(`updated`가 바뀜) 넘겨받지 않고 409.
  PC 를 바꾼 DJ(새 기기 번호): 운영자가 DJ 본인인지 확인하고 관리 화면에서 옛 PC 를 차단하면 새 PC 의 다음 올리기에서 같은 이름을 쓴다(주소는 새로). 운영 절차 `supabase/ops.md`.
- **하트 접속 주소 상한**: 같은 접속 주소(IP)는 한 캐릭터에 한국 날짜 하루 3번(`lib.ts HEART_IP_DAY`)까지만 새 하트로 센다. 넘으면 수는 그대로 `{hearts, already:true}`(조용히 — 그 브라우저 열쇠는 쓰지 않은 것으로 남아 다른 주소에서는 센다). 함수가 "주소 칸" 열쇠 3개(sha256(`ip:`소금:주소 해시:날짜:시즌:주소:pid:칸 번호))를 새 7칸 `kg_heart(…, p_slots)`에 넘기고, 데이터베이스가 빈 칸 하나를 차지할 때만 +1 한다(칸 열쇠도 `kg_heart_votes`에 같은 만료로). 새 SQL `supabase/migrations/20261020_kiugi_heart_ip.sql`(예전 6칸 `kg_heart`는 판 11 이 쓰므로 남겨 둠).
- **사이트 읽기 미리 묻기(OPTIONS) 없앰**: 사이트(`docs/api.js`)가 함수 GET 에 `apikey` 머리글 대신 쿼리 `?apikey=`를 붙인다 — 머리글 없는 GET 은 단순 요청이라 미리 묻지 않는다(24시간 함수 호출 483번 중 164번이 OPTIONS 였다). 실서버 `GET …/kiugi/health?apikey=…` 200 확인(2026-10-20). 함수는 그대로(쿼리의 `apikey`는 읽지 않고 버린다).
- **미리 만든 답 캐시 60초**: 함수가 `kg-snap` 파일을 `cacheControl: '60'`(예전 5)으로 올린다 — 저장소 CDN·브라우저가 1분 동안 같은 파일을 내줘 저장소 읽기가 준다(대신 내용이 최대 1분 늦다). 사이트의 "오래된 파일" 기준 `SNAP_STALE_MS`는 1분 → 3분(캐시 1분 + 다시 쓰는 간격 15초보다 길게 — 캐시가 내준 파일 때문에 보는 사람마다 함수를 부르지 않게). 10분 넘은 파일은 그대로 쓰지 않는다.
- **메인 인기 빠르게**: 올릴 때 그 페이지의 이번 시즌 하트 줄도 함께 읽어 `summary.hot`(하트 받은 사람 카드, 하트 많은 순 20명)을 만들어 둔다. `home`의 인기는 먼저 `hot`에서 찾고, 없을 때(올린 뒤 처음 하트를 받은 사람 · 예전 요약)만 그 페이지 사람 목록을 받는다(예전에는 후보 페이지 40곳의 사람 목록 전체를 매번 받았다). 요약의 옷 수는 원형 없는 객체로 센다(옷 id `constructor` 가 오면 숫자가 아닌 글이 저장되던 것).
- **공유·검색용 머리 정보**(사이트만): `index.html`·`404.html` 에 파비콘(`docs/favicon.ico` — 먼치킨 아이콘 16·32·48 만, 10KB) · 공통 미리보기(`og:*`·`twitter:card`, 그림 `docs/og.png` 1200x630 — 예시 캐릭터 다섯 명·지어낸 아이디 밤톨#먼치·비공식 표시, 원본 `tools/og-image/`) · `docs/robots.txt`(검색 노출은 아직 정하지 않아 막지 않음). `og:image` 주소도 `SITE`와 같이 임시 http — 인증서가 나오면 함께 https 로(시험이 둘을 같게 잡는다). 캐릭터마다 다른 미리보기는 GitHub Pages(정적)로는 못 한다.
- **주소**: 올리기 답의 `url`이 `https://xn--ok0bp87bn6g.com/k/<주소>`(2026-11-09 — 10/20~11/8 은 임시 http). 먼치킨이 화면에 보여 주는 주소는 먼치킨 설정(`kiugi-config.json siteUrl`, 0.19.31 부터 https)에서 온다.

### 표정 고르기 · 칭호 · 얼굴 보기 (2026-10-19)
- **표정(`exp`)**: 먼치킨 `!표정 방긋`(이름 또는 번호 · `!표정 자동`)으로 고른 표정 번호. 올리는 사람 줄 `people[]` 에 `exp: <정수 1~10>`(시즌 목록 `expressions` 의 `level`)을 더한다 — 고르지 않았으면 넣지 않는다(예전 판 먼치킨도 그대로).
  서버는 1~10 정수가 아니면 버리고, 저장해 두었다가 사람 정보가 나가는 곳(`person` · `page` top · `find` · `home` popular·recent · `search`)에 그대로 `exp` 로 내보낸다. 표정만 바꿔도 "새로 꾸민 때"(`ch`)가 바뀐다. `GET health` 에 `exp: true`(함수 판을 올렸는지 확인용).
  사이트가 그리는 표정 = `exp` 가 있고 그 사람 레벨 이하면 그 표정, 아니면(없음·레벨보다 높음 — 시즌이 바뀌어 레벨이 내려간 때 등) 레벨 표정. 입혀 보기에 "표정" 탭(열린 표정만 고르기 · 잠긴 표정은 Lv.n · 옷 채팅과 따로 `!표정 <이름>` 복사).
- 큰 무대(캐릭터 페이지 전신·옷장 현재 모습·입혀 보기) 눈 깜빡임 고침: R9 웃는 눈이 호환 그림(감은 눈)·고해상도(뜬 눈)에서 달라, 새 캐릭터는 숨긴 채 고해상도를 그린 뒤 보인다(늦으면 1.8초 뒤 호환 그림 → 고해상도는 살며시). 같은 모습이면 다시 그리지 않고, 다르면 옛 그림을 둔 채 바꿔 끼운다. 고해상도 그림은 그리기 전에 한꺼번에 받기 시작한다(`lib/kiugi-hd.js` hdWarmPaths — renderer 코드는 그대로).
- 캐릭터 페이지 무대에 보기 단추(전신 · 상반신 · 얼굴 — 고해상도로 그 부분만, 남녀 기준점 anchors.json). 칭호: 입혀 보기는 무대 바깥 위 띠, 메인·DJ 페이지 카드는 아이디 아래 글 칸에 작게.
- 카드 사진: 남자 캐릭터는 같은 2:3 칸을 조금 좁게(`lib/raster.js` `CROPS.photoMale` [322, 2, 380, 570] — 늘이지 않고 자르기만), 사진 열쇠 판 `r2`(표정 겹치기 볼 발그레·둥실 하트도 열쇠에 — 예전에는 표정 1·2 가 같은 사진이었다).

### 2단계 (2026-10-08 밤)
- 사이트 이름 **먼치킨 키우기**(주소는 그대로). 메인 페이지(`/`)에 시즌 띠·아이디로 찾기(모든 방송)·지금 인기 있는 캐릭터(하트)·새로 꾸민 캐릭터·많이 입은 옷 TOP 5·키우기 중인 DJ. 새 화면: 캐릭터 페이지 `k/<주소>/<아이디 앞 부분>`(하트·링크 복사), 옷 도감 `items`.
- **애정도 숫자를 숨긴다**(스푼 답을 기다리는 동안, `lib.ts`의 `SHOW_LOVE = false`). 모든 공개 답에서 `love`가 빠진다. 1~3등 순서는 그대로 애정도 순.
- **캐릭터 이름은 사이트 전체에서 하나만**(먼저 쓴 방송이 가진다). 겹치면 409.
- **메인 페이지 노출 선택**(`main`). `false`면 메인 목록·전체 찾기에서 빠지고, DJ 페이지·캐릭터 페이지·하트는 그대로.
- **하트**: 한 브라우저는 한 캐릭터에 한국 날짜 하루 한 번, 시즌마다 새로. 되돌리기 없음.
- 새 SQL `supabase/kiugi-stage2.sql`(마이그레이션 이름 `kiugi_stage2`).

### 1단계 (2026-10-08)
스푼 답변(2026-10-08): Open API 정보는 개발사 서버에 저장할 수 없고, 청취자 정보와 이어진 팬 글도 서버에 둘 수 없다.
- **팬페이지 서비스를 마쳤다.** 사이트에서 팬 페이지(`p/<주소>…`)·DJ 꾸미기(`studio`)·휴대폰 가입(`app`)·사연 보내기를 뺐다. 그 주소로 오면 "팬페이지 서비스를 마쳤어요" 안내가 나온다. 서버 함수 `fanpage`는 `GET health`만 답하고 나머지는 모두 410(아래).
- **DJ 키우기는 청취자가 직접 만든 아이디만 쓴다.** 청취자가 DJ 방송 채팅에서 `!아이디 <한글 1~6자>`로 이번 시즌 아이디를 만들고, 먼치킨은 `<그 글자>#<DJ 캐릭터 이름>`(예: `밤톨#먼치`) 모양으로 올린다. 스푼 닉네임은 받지도 저장하지도 않는다. 올리는 내용은 v2, 예전 v1(스푼 닉네임)은 400으로 거절.
- 그대로인 것: 스푼 연결 페이지 `spoon.html`(스푼 동의 화면의 리디렉션 주소)과 함수 `spoon-link`.

## 사이트

- 주소: `https://키우기.com/`(xn--ok0bp87bn6g.com, BASE `/`, 2026-10-08부터 — 예전 `https://jwonly-spn.github.io/jun-live-fanpage/` 는 GitHub 가 새 주소로 넘김. `docs/`, GitHub Pages, 빌드 없음).
  인증서가 나오기 전(2026-10-08~ GitHub Pages 인증서 "new")에는 https 로 열면 브라우저 경고가 뜨므로 서버가 주는 주소(올리기 답의 `url`)는 임시로 `http://xn--ok0bp87bn6g.com/`(2026-10-20, `handler.ts SITE`). 사이트 안에서 만드는 자기 주소(링크 복사·공유)는 연 주소(`location.origin`) 그대로라 고칠 것이 없다. → 2026-11-08 Cloudflare 로 옮겨 https 가 열렸고(항상 HTTPS · 키우기.com → www) 2026-11-09 `SITE`를 https 로 되돌렸다.
  GitHub Pages는 모르는 경로에 `404.html`을 주므로 `404.html`은 `index.html`과 같은 내용(SPA). 경로에서 BASE 경로(`/jun-live-fanpage/`)를 떼고 라우팅.
- 화면: `/`(메인, `views/intro.js` — 칸 목록 `LANDING_SECTIONS`) · `items`(옷 도감) · `k/<주소>`(DJ 키우기 페이지) · `k/<주소>/<아이디 앞 부분>`(캐릭터 페이지, 앞 부분 = 한글 1~6자) · `p/…`·`studio`·`app`(마친 서비스 안내) · 그 밖(없는 주소 안내). `spoon.html`은 따로 있는 페이지.
- 2026-10-18 새 구조(SNS): 메인 = DJ 동그라미 줄(맨 앞 내 캐릭터) · 오늘의 주인공(한국 날짜마다 인기 6위 안에서) · 내 캐릭터(지난 방문 뒤 달라진 것) · 오늘의 하트 미션·연속 방문 · 탭(인기 · 새로 꾸민 · DJ별) + 큰 사진 카드(`views/feed.js` — 휴대폰 한 장 · 태블릿 두 장 · PC 세 장, 머리 조금 위~허벅지 가운데, 펫은 왼쪽 아래 작은 칸). 캐릭터 페이지는 전신.
  - 캐릭터 사진(`lib/raster.js`): 저장하기와 같은 그리기 함수로 캔버스에 한 번 그려 그림(data: — CSP 는 그대로)으로 둔다. 이번 창 메모리 + 이 브라우저 IndexedDB `kg-raster`(열쇠에 그림 주소 `?v=` 해시가 들어 있어 그림이 바뀌면 새로 그린다).
  - 공통 배경은 가벼운 WebP 사본 `docs/kiugi-lite/`(`tools/make-lite-art.cjs` — Electron 으로, 그림이 바뀌면 다시. `docs/kiugi/` 는 먼치킨 sync 가 통째로 맞춰 쓰므로 그 밖에 둔다). 원본 해시가 다르면 원본을 쓴다.
  - 서버 답 기억(`lib/swr.js` — localStorage `kg_c:*`, 7일)과 시즌 목록 기억(`kg_cat`): 지난 답으로 먼저 그리고 새 답을 받는다. 카드를 누르면 카드가 아는 것으로 캐릭터 페이지를 바로 그린다.
  - 이 브라우저에만 기억하는 것(서버로 보내지 않음, 접속 주소(IP)도 쓰지 않음, `lib/me.js`): 내 캐릭터(여러 명, 12명까지) `kg_mine` · 캐릭터마다 지난 모습 `kg_mine_snap` · 즐겨찾기(30개까지 — 메인 찾기 칸 아래에 보임) `kg_fav` · 연속 방문 `kg_streak` · 오늘 본 DJ `kg_seen_dj` · 마지막 탭 `kg_tab`. 예전(하나만) `kg_me`·`kg_me_snap` 은 처음 읽을 때 `kg_mine`·`kg_mine_snap` 으로 옮기고 지운다. 저장소가 막혀 있으면 이번 창에서만.
  - 올리기 전 `tools/stamp.cjs`(deploy-site 가 부른다): index.html·404.html 에 파일 내용 해시 주소 · import map · modulepreload · CSP 해시를 찍는다(GitHub Pages 10분 캐시 때문에 새 파일이 늦게 보이던 것).
- 화면에는 레벨과 표정 이름만 보이고 애정도 숫자는 보이지 않는다.
- 하트: 사이트가 이 브라우저 저장소(localStorage)에 무작위 열쇠(32자, `kg_heart_token`)를 만들어 두고 `POST heart`에 실어 보낸다. 오늘 보낸 캐릭터는 `kg_hearted`에 기억해 "♥ 오늘 하트 보냈어요"로 보여 준다(저장소가 막혀 있으면 이번 창에서만).
- 옷 도감: 이름·값·레벨은 사이트에 복사된 시즌 목록 `docs/kiugi/season-*.json`(먼치킨 `rules.mjs`와 같게 — 시즌 옷은 등급표 `tiers`의 price·level, 시즌 보상은 보상 값과 `seasonRewardRule.minLevel`), 입은 사람 수는 `GET home`의 `items`(메인에 보이는 방송만).
- 그림: 화면 가까이 온 카드만 그린다(그림 파일이 1024px라 휴대폰 메모리를 아끼려고). 카드는 한 번 그린 사진을 다시 쓴다(위 새 구조).
- 체험: 이 PC 미리 보기(localhost)에서만(2026-10-15 — 실제 사이트에서는 켜지지 않는다, `?demo=0` 으로 끔) — `docs/mock.js`가 모든 길을 흉내 낸다. 지어낸 DJ 캐릭터 먼치(`nyangdj7`)·쿠키(`cuky2345`)·젤리(`jery2468`), 닫힌 페이지 `shutpg22`.

## DJ 키우기 — Edge Function `kiugi`

사이트 주소 `BASE + 'k/<주소>'`(주소 = 서버가 만든 8자, `[a-hjkmnp-z2-9]`, 헷갈리는 i·l·o·0·1 없음).
올리는 쪽은 먼치킨(봇 프로그램) 본체 `app/desktop/kiugi-fanpage.cjs`(먼치킨 저장소). 그림은 먼치킨과 같은 `kiugi-art.js`(사이트 `docs/kiugi/`, 먼치킨 저장소 `node tools/sync-kiugi-site.mjs`로 복사).

- 서버: `https://aksegkhhugqvvaidgvro.supabase.co/functions/v1/kiugi/` — 코드 `supabase/functions/kiugi/`(index.ts = Supabase 연결, handler.ts = 요청 처리, lib.ts = 검사), 표 `supabase/kiugi.sql` + `supabase/kiugi-stage2.sql` + `supabase/migrations/`(하트 주소 칸 · 보스전 보기 `kg_fights`). 요청에 공개 키 `sb_publishable_45cIqG4dGLSlev-rmNiVDg_uG8szVzD`(비밀 아님)를 싣는다 — 사이트의 읽기(GET)는 주소 쿼리 `?apikey=`로(머리글이 없어야 브라우저가 미리 묻기 OPTIONS 를 하지 않는다, 2026-10-20), 하트(POST)·먼치킨 올리기는 머리글 `apikey:`로.
- 아이디: `<앞>#<캐릭터 이름>`. 앞 = 한글 완성 글자(가~힣)만 1~6자(청취자가 만든 부분), 캐릭터 이름 = 한글·영문·숫자 1~8자이고 올린 내용의 `character.name`과 글자 그대로 같아야 한다. NFC로 맞추고 앞뒤 공백만 뗀 뒤 검사한다. 모양이 틀리거나 뒤 이름이 다른 줄은 그 줄만 버린다. 같은 아이디가 두 번 오면 애정도 높은 줄만 남긴다.
- 캐릭터 이름 열쇠 `name_key` = 캐릭터 이름을 NFC + 영문 소문자로. 사이트 전체에서 하나만(유일 인덱스). 먼저 쓴 방송이 가진다 — 다른 방송이 같은 열쇠로 올리면 409 "이 캐릭터 이름은 다른 방송이 이미 쓰고 있어요. 먼치킨에서 캐릭터 이름을 바꿔 주세요."(동시에 올려 데이터베이스가 막아도 같은 409). 이름을 바꾸면 예전 열쇠는 풀린다. 끄기(`{enabled:false}`)는 열쇠를 지킨다. 60일 동안 아무것도 올리지 않으면(끈 채로도) 열쇠를 지운다. 넘겨받기(2026-10-20): 이름 주인 기기 승인 아님·60일 동안 안 올림이면 같은 이름으로 올린 다른 기기가 가져가고 옛 페이지는 닫힌다(위 "바뀐 것").
- 저장하는 것(`kg_pages`): DJ 캐릭터(이름·모양 열쇠), `name_key`, `main`, 시즌(id·이름·끝나는 날), 청취자 줄 `{id, level(1~100), love, worn({칸: 옷 id}), k(찾기 열쇠), ch(새로 꾸민 때)}`, 1~3등, 인원 수, `summary`(메인용 요약: 새로 꾸민 8명 `{k,id,level,worn,ch}`·옷마다 입은 수·하트 받은 사람 카드 `hot`(2026-10-20 — 올릴 때의 이번 시즌 하트 많은 순 20명 `{k,id,level,worn,…}`, 메인 인기가 사람 목록 전체를 다시 받지 않게)), `updated`(마지막으로 내용을 올린 때), `seen`(마지막으로 무엇이든 올린 때 — 끄기 포함). 스푼 닉네임·고유닉·jl-번호·스푼 번호·냥·출석은 받지 않는다(보낸 줄의 다른 칸은 버림). 3,000명·본문 1.5MB까지.
- `ch`(새로 꾸민 때): 올릴 때 지난번 사람 목록과 찾기 열쇠로 비교해 처음 보는 사람이나 입은 옷이 바뀐 사람은 지금 시각, 그대로면 지난 값. 순서에만 쓰고 밖으로 내보내지 않는다. "새로 꾸민 캐릭터"에는 옷을 하나라도 입은 사람만.
- 주소는 처음 올린 기기에 묶인다(같은 PC가 다시 올리면 같은 주소에 통째로 바꿔 넣음). `{enabled:false}`를 올리면 내용만 지우고 주소·`name_key`·`main`은 남긴다. `seen`이 60일 지나면 내용·`name_key`·하트를 지운다(올릴 때 가끔 정리). 승인 서버에서 차단·대기로 바꾼 기기의 페이지는 닫힌다(그 페이지의 캐릭터 이름은 다른 기기가 넘겨받을 수 있다). 심사용 기기는 올리지 못한다.
- 하트(`kg_hearts (slug, season, pid, hearts)`, pid = 찾기 열쇠): 시즌 id가 열쇠에 들어 있어 시즌마다 0부터. 지운 아이디·지난 시즌의 하트 줄은 답에서 빼고, 올릴 때(시즌이 바뀌었거나 가끔) 지운다. 하루 한 번 막기는 `kg_heart_votes`(열쇠 = sha256(비밀값:브라우저 열쇠:한국 날짜:시즌:주소:pid), 다음 한국 자정 + 하루 뒤 만료, 가끔 지움). 투표 열쇠와 +1 은 함수 `kg_heart`가 한 번에 한다. 같은 접속 주소는 한 캐릭터에 하루 3번까지(2026-10-20 — 주소 칸 열쇠도 같은 표에, 위 "바뀐 것").

공개(로그인 없음, 주소 해시마다 횟수 제한). 사람 한 명 = `{rank, id, level, worn, hearts}`, 카드 한 장 = `{slug, djName, id, level, worn, hearts}`. `love`는 `SHOW_LOVE`가 true일 때만 붙는다(지금은 false).
- `GET page?slug=` (1분 60번, 캐시 30초) → `{slug,name,season:{id,name,endsAt}|null,paused,character,top:[사람…3명],count,updatedAt}` · 없으면 404, 닫혀 있으면 404 `{error,closed:true}`. 아이디 모양이 아닌 예전 줄은 top 에서 뺀다. `main=false`여도 열린다.
- `GET find?slug=&q=` (1분 30번, 캐시 15초) → `{results:[사람…5명까지],exact,more}`. q 는 띄어쓰기를 뺀 뒤 앞 부분만(`밤톨`, 한글 1~6자) 또는 전체 아이디(`밤톨#먼치`). 전체로 찾으면 아이디 전체와, 앞 부분만 적으면 앞 부분끼리 비교한다. 정확히 같은 사람 먼저, 그다음 그 글이 들어 있는 사람(둘 다 순위 순). 모양이 틀리면 400 "아이디를 한글 1~6자로 적어 주세요. 예: 밤톨 또는 밤톨#먼치".
- `GET person?slug=&id=` (1분 60번, 캐시 30초) → `{id, level, worn, hearts, season, dj:{slug, name, character}}`. id 는 앞 부분이나 전체 아이디. 없으면 404 "이 아이디를 찾을 수 없어요. 이번 시즌 아이디가 맞는지 확인해 주세요." `main=false`여도 열린다.
- `GET home` (1분 60번, 캐시 60초, 함수 안에서도 30초 기억) → `{season, popular, recent, items, djs, totals}`. 메인에 보이는 페이지(`main=true`·내용 있음·승인된 기기)만.
  - `season`: 그 페이지들 중 가장 많이 쓰는 시즌(같으면 끝나는 날이 늦은 쪽) `{id,name,endsAt}` 또는 null.
  - `popular`: 카드 12장까지, 하트 > 0, 하트 많은 순(지금 시즌 페이지만, 지금 사람 목록에 있는 아이디만).
  - `recent`: 카드 8장까지, 새로 꾸민 때 최근 순(지금 시즌 페이지만).
  - `items`: `[{id, count}]` 옷마다 입은 사람 수, 전부, 많은 순(지금 시즌 페이지만).
  - `djs`: `[{slug, name, character, count}]` 메인에 보이는 모든 페이지, 청취자 많은 순.
  - `totals`: `{djs, people}`.
- `GET search?q=` (1분 30번, 캐시 30초) → `{results:[카드…10장까지],exact,more}`. 메인에 보이는 페이지만. 전체 아이디(`밤톨#먼치`)는 `name_key`로 그 페이지를 바로 찾고, 앞 부분만이면 모든 방송에서 앞 부분이 같은 사람 먼저·들어 있는 사람 다음(각각 레벨 높은 순).
- `POST heart` 본문 `{slug, id, token}` → `{hearts, already}`. id = 앞 부분이나 전체 아이디, token = 브라우저가 만든 무작위 32자(base64url). 주소 해시마다 1시간 60번, 열쇠마다 하루 50번(넘으면 429). 사람이 보이는 페이지의 지금 사람 목록에 있어야 한다(없으면 404, 닫힌 페이지 404, 시즌 준비 중이면 409). 같은 날 두 번째부터 `already:true`(수는 그대로). 같은 접속 주소에서 그 캐릭터에 오늘 이미 3번 셌으면 새 열쇠도 `already:true`(2026-10-20).
- `GET health` → `{service:"jun-live-kiugi",v:2,hearts:true,pets:true,motions:true,exp:true,snaps:true}`
- 표정(2026-10-19): 사람 줄에 `exp`(고른 표정 번호 1~10 — 먼치킨 `!표정`, 없으면 칸도 없다 = 자동). 한 사람(`person`)·1~3등·카드·새로 꾸민 줄·찾기에 그대로 실린다. 레벨보다 높은지는 사이트가 본다.
- 모션(2026-10-15, 함수 v8): 사람 줄에 `motion`(지금 모션 id 하나, 영문 소문자 1~20자 — 시즌 목록 `motions`). 한 사람(`person`)·1~3등·카드·새로 꾸민 줄에 그대로 실린다. 산 모션 목록·값은 받지 않는다. 사이트는 그 모션으로 캐릭터를 움직이고, 모든 캐릭터는 숨쉬기 대기 모션을 한다.

먼치킨(기기 서명, 기기 1분 2번):
- `POST app` 본문 `{action:"upload",payload,publicKey,timestamp,nonce,signature}`, 서명 문자열 `JUN-LIVE-KIUGI/1\n{action}\n{timestamp}\n{nonce}\n{publicKey}\n{sha256hex(JSON.stringify(payload))}` (ieee-p1363, base64url, 시간 ±60초, 같은 nonce 한 번) → `{ok,enabled,slug,url,count}`
- payload v2:
  ```json
  {
    "enabled": true, "v": 2, "at": 1792000000000, "paused": false, "main": true,
    "season": {"id": "s1", "name": "할로윈", "endsAt": "2026-11-30T14:59:59.000Z"},
    "character": {"name": "먼치", "gender": "f", "hair": "2", "hairColor": "pink", "eyes": "1", "nose": "1", "mouth": "2"},
    "people": [{"id": "밤톨#먼치", "level": 3, "love": 420, "worn": {"top": "top_16", "bottom": "bottom_14", "shoes": "shoe_07", "hat": "hat_09", "face": "accessory_12"}, "exp": 2}]
  }
  ```
  입은 옷(`worn`)은 칸 이름(영문 소문자 2~12자)·옷 id 모양만 보고 12칸까지 그대로 싣는다 — 새 그림체 R7(2026-10-18)의 모자 칸 `hat`·옷 id(`shoe_07`·`hat_09`·`accessory_12` …)도 서버를 고치지 않고 받는다.
  그릴 수 있는지(그림 목록에 있는 옷인지, 칸과 맞는지)는 사이트가 정한다 — 예전 판 먼치킨이 올린 예전 그림의 옷 id 는 사이트가 그리지 않는다. DJ 캐릭터 값도 모양 열쇠(글자)면 그대로(R7 눈·코·입 '1'~'2').
  또는 `{enabled:false}`(내용 지우기). `main`은 넣지 않아도 되고(없으면 true), `false`일 때만 메인에서 빠진다. `at`은 받아도 쓰지 않는다(서버 시간 사용). `paused:true`이거나 시즌이 없으면 청취자를 싣지 않는다. `character.name`이 한글·영문·숫자 1~8자가 아니면 400(먼치킨 `rules.mjs`와 같은 규칙). 캐릭터 이름이 다른 방송 것이면 409. `v`가 2가 아니면 400 "먼치킨을 새 버전으로 업데이트한 뒤 다시 올려 주세요."

올리는 순서(배포 — 사용자 허락 뒤):
1. SQL: `supabase/kiugi-stage2.sql`(마이그레이션 이름 `kiugi_stage2`, `kiugi.sql` 다음, 여러 번 실행해도 됨). 함께 쓰는 `junlive_devices`·`junlive_access_nonces`·`junlive_secrets`·`fp_hit`이 이미 있어야 한다(승인 서버·팬페이지 schema).
2. Edge Function `kiugi` 배포: 파일 `index.ts`·`handler.ts`·`lib.ts` 세 개, JWT 확인 끔(`verify_jwt: false`). 소스에 유니코드 표기(백슬래시-u)를 넣지 않는다(올리기 도구가 글자로 풀어 버림). SQL 이 먼저여야 한다(새 함수가 `name_key`·`main`·`summary`·`seen`·`kg_hearts`를 쓴다).
3. 확인: `GET …/kiugi/health` → `{"service":"jun-live-kiugi","v":2,"hearts":true}`, `GET …/kiugi/home` → 200, `GET …/kiugi/page?slug=abcdefgh` → 404, `GET …/kiugi/search?q=abc` → 400.
4. 사이트: 먼치킨 저장소에서 `node tools/sync-kiugi-site.mjs`(그림·시즌 목록이 바뀔 때마다) → `node tools/deploy-site.cjs "메시지"`(새로 올라갈 파일이 docs/ 밖이거나 5MB 넘으면 멈춘다 — 괜찮으면 `--force`).
5. 2026-10-20(함수 판 12): SQL `supabase/migrations/20261020_kiugi_heart_ip.sql` → `20261020_revoke_legacy_definer.sql` → 함수 → 사이트. 자세히 저장소 맨 위 `CHANGES-20261020-w6.md`.
6. 2026-11-18(함수 v4 보스전 보기): SQL `supabase/migrations/20261118_kg_fights.sql`(마이그레이션 이름 `kg_fights`) → 함수 → `GET …/kiugi/fights` 가 `{now, fights:[]}`.

## 마친 서비스 — Edge Function `fanpage` (2026-10-08)

- `GET health` → 200 `{service:"jun-live-fanpage",closed:true}`
- 그 밖의 모든 길(예전 사이트·먼치킨·송출의 `app` 요청·`owner/…`·`admin/…` 포함) → 410 `{error:"팬페이지 서비스를 마쳤어요."}`. `OPTIONS`는 204. CORS 머리글은 그대로.
- 배포: 파일 `index.ts` 하나(예전 `lib.ts`는 지움), JWT 확인 끔. 데이터베이스를 쓰지 않는다.
- 예전 팬페이지 표(`fp_*`)·사진 버킷(`fp-photos`)은 지우지 않았다(`supabase/schema.sql`·`storage.sql`). `fp_hit`·`junlive_secrets`는 `kiugi`가 계속 쓴다. 남은 자료를 지울지는 사용자가 정한다.
