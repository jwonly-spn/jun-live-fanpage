// 스푼 동의 화면에서 돌아오는 주소(로그인 리디렉션 URL).
// 주소에 실려 온 1회용 code 를 곧바로 주소창에서 지우고, 우리 서버(비밀 키를 가진 쪽)에 넘겨요.
const LINK_API = 'https://aksegkhhugqvvaidgvro.supabase.co/functions/v1/spoon-link/callback';
const $ = (id) => document.getElementById(id);
// 휴대폰 먼치킨(먼치킨.com/bot)에서 연결했으면(휴대폰·태블릿) 끝난 뒤 저절로 거기로 돌아간다 — 그 탭이 이 페이지로 바뀌어 돌아갈 길이 없었다(2026-12-08 아이폰).
//  PC 먼치킨은 윈도우 PC 의 브라우저로 이 페이지를 열어서 그대로(글도 그대로). 스푼에 등록한 돌아오는 주소(이 페이지)는 바꾸지 않는다.
const PHONE_BOT = 'https://xn--s22bu18a0ub.com/bot/';
const UA = navigator.userAgent || '';
const PHONE = /iPhone|iPad|iPod|Android/i.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 0);
const AGAIN = '휴대폰 먼치킨에서 "스푼 연결하기"를 다시 눌러 주세요.';
function backButton() {
  if ($('back')) return;
  const a = document.createElement('a');
  a.id = 'back'; a.className = 'back'; a.href = PHONE_BOT; a.textContent = '휴대폰 먼치킨으로 돌아가기';
  $('message').after(a);
}
const show = (state, title, message, phoneMessage) => {
  document.body.dataset.state = state;
  $('title').textContent = title;
  $('message').textContent = PHONE && phoneMessage ? phoneMessage : message;
  if (PHONE && state !== 'busy') backButton();
};

const params = new URLSearchParams(location.search);
const code = params.get('code') || '', state = params.get('state') || '', error = params.get('error') || '';
if (location.search) history.replaceState(null, '', location.pathname);

async function finish() {
  show('busy', '연결하는 중…', '잠시만 기다려 주세요.');
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 20000);
  try {
    const res = await fetch(LINK_API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, state }), signal: ctl.signal, cache: 'no-store' });
    if (res.status === 404) return show('wait', '아직 준비 중이에요', '스푼 연결 기능을 준비하고 있어요. 먼치킨 업데이트 소식을 기다려 주세요.');
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok) {
      show('ok', '연결됐어요', '먼치킨으로 돌아가세요. 이 창은 닫아도 돼요.', '휴대폰 먼치킨으로 돌아가요.');
      if (PHONE) setTimeout(() => location.replace(PHONE_BOT), 1200);
      return;
    }
    show('fail', '연결하지 못했어요', typeof data.message === 'string' && data.message.length < 200 ? data.message : '먼치킨에서 "스푼 연결"을 다시 눌러 주세요.', typeof data.message === 'string' && data.message.length < 200 ? '' : AGAIN);
  } catch {
    show('fail', '연결하지 못했어요', '인터넷 연결을 확인하고 먼치킨에서 "스푼 연결"을 다시 눌러 주세요.', '인터넷 연결을 확인하고 ' + AGAIN);
  } finally { clearTimeout(timer); }
}

if (error === 'access_denied') show('fail', '허용하지 않았어요', '연결하려면 먼치킨에서 "스푼 연결"을 다시 누르고 스푼 화면에서 허용해 주세요.', '연결하려면 스푼 화면에서 허용해 주세요. ' + AGAIN);
else if (error) show('fail', '연결하지 못했어요', '먼치킨에서 "스푼 연결"을 다시 눌러 주세요.', AGAIN);
else if (code && state && code.length <= 512 && state.length <= 512) finish();
else if (PHONE) backButton();   // 주소 없이 연 휴대폰(새로 고침 등) — 돌아갈 길만
