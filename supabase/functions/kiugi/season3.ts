// 한국 시간으로 판정한다. 시간과 난수는 서버에서만 주입한다.
export const START = Date.parse("2027-01-01T00:00:00+09:00"),
  DAY = 86400000,
  END = START + 30 * DAY;
const MIN = 60000, PRICE = 1000000;
export const draft = {
  loss: Math.ceil,
  catchupStep: 10,
  tieWait: 10000,
  bags: [[450, 1], [800, 2], [950, 3], [999, 4], [1000, 5]],
  won: [
    [20, 1000],
    [100, 5000],
    [460, 10000],
    [610, 30000],
    [730, 50000],
    [830, 100000],
    [910, 200000],
    [980, 500000],
    [1000, 1000000],
  ],
};
type Random = () => number;
type Wallet = { day: number; bags: number; gold: number[]; money: number };
type Bow = { day: number; count: number; last: number; won: boolean };
type Room = {
  name: string;
  balls: number;
  people: Record<string, Wallet>;
  until: number;
  bombLeft: number;
  bombDay: number;
  bombsToday: number;
  savedBalls: number;
  // 청취자가 황금 복주머니에서 찾은 드래곤볼 수(보여 주기만 한다. 방 구슬이 폭탄으로 줄어도 그대로다). 열쇠는 finder().
  finds?: Record<string, number>;
  notices: string[];
  results: {
    id: number;
    kind: number;
    risk: number;
    round: number;
    saved: number;
    claimed: number;
    lost: number;
  }[];
};
type Vote = {
  round: number;
  risk: number;
  end: number;
  votes: Record<string, boolean>;
  tie: boolean;
};
// 폭탄은 떨어진 방에서 투표와 함께 시작해 그 방에서 끝난다.
// vote가 없거나 from만 있는 것은 방끼리 넘기던 때에 저장된 줄이다(advance가 없앤다).
type Bomb = {
  id: number;
  room: string;
  arrived: number;
  vote?: Vote;
  from?: string;
};
export type Game = {
  at: number;
  rooms: Record<string, Room>;
  bows: Record<string, Bow>;
  wished?: Record<string, true>;
  wishes?: (string | { text: string; nickname: string; room: string })[];
  bombs: Bomb[];
  serial: number;
  winner?: string;
  // 서버는 한 번에 방 하나만 진행한다(다른 방은 이름·수량·접속 시각만 안다). 없으면 모든 방을 함께 진행한다.
  only?: string;
};
const mine = (g: Game, b: Bomb) =>
  g.only === undefined || (b.room || b.from) === g.only;
export function fresh(): Game {
  return {
    at: START,
    rooms: {},
    bows: {},
    bombs: [],
    serial: 0,
  };
}
export const day = (t: number) => Math.floor((t - START) / DAY);
const fmt = (n: number) => n.toLocaleString("ko-KR");
const pick = (rows: number[][], rand: Random) => {
  const x = rand() * 1000;
  return rows.find(([cut]) => x < cut)![1];
};
// 방 상태에 함께 저장하는 수라서 계정 값(64자)의 앞 16자만 열쇠로 쓴다.
const finder = (user: string) => user.slice(0, 16);
export const findsOf = (r: Pick<Room, "finds"> | undefined, user: string) =>
  r?.finds?.[finder(user)] ?? 0;
export function settle(w: Wallet, at: number) {
  while (w.day < day(at)) {
    w.bags -= draft.loss(w.bags / 10);
    w.day++;
  }
  w.gold = w.gold.filter((until) => until > at);
}
export function standings(g: Game) {
  const final = g.at >= END && !g.bombs.length;
  return {
    final,
    wishes: g.wishes ?? [],
    rooms: Object.values(g.rooms).map((r) => ({
      name: r.name,
      balls: r.balls,
      slots: Math.max(0, r.balls),
    })).sort((a, b) => b.balls - a.balls || a.name.localeCompare(b.name, "ko")),
  };
}
export function draw(g: Game, rand: Random) {
  const board = standings(g);
  if (!board.final) throw Error("마지막 폭탄 판정을 기다려 주세요.");
  g.winner ??= pickRoom(board.rooms, rand) ?? undefined;
  return g.winner ?? null;
}
// 구슬 한 개가 한 칸. 0개 이하인 방은 칸이 없다.
export function pickRoom(
  rooms: { name: string; slots: number }[],
  rand: Random,
) {
  const all = rooms.reduce((n, r) => n + r.slots, 0);
  if (all <= 0) return null;
  let ticket = Math.floor(rand() * all);
  return rooms.find((r) => (ticket -= r.slots) < 0)?.name ?? null;
}
export const COMMAND =
  /^!(소원|세배|아이템|복주머니|황금구매|황금복주머니|키우기|고|스톱)(?:\s+(.+))?$/u;
export type Chat = {
  user: string;
  text: string;
  dj: boolean;
  nickname?: string;
};
export type Answer = { text: string; found?: number; total?: number };
export function play(g: Game, id: string, c: Chat, rand: Random): Answer {
  const r = g.rooms[id], at = g.at, user = c.user;
  if (!r) return { text: "DJ가 먼저 시즌3에 참가해 주세요." };
  const [, cmd, arg] = COMMAND.exec(c.text.trim()) || [];
  const quantity = ["복주머니", "황금구매", "황금복주머니"].includes(cmd);
  if (
    !cmd ||
    cmd !== "소원" && arg &&
      (!quantity ||
        !(/^[1-9]\d*$/.test(arg) && Number.isSafeInteger(Number(arg))))
  ) return { text: "명령어와 수량을 확인해 주세요." };
  if (cmd === "키우기") {
    return {
      text: `우리 방 드래곤볼은 ${fmt(r.balls)}개예요.${
        r.savedBalls ? `\n스톱으로 받을 구슬은 ${r.savedBalls}개예요.` : ""
      }\n다른 방 현황은 키우기.com에서 볼 수 있어요.`,
    };
  }
  if (cmd === "고" || cmd === "스톱") return vote(g, id, c, cmd === "고", rand);
  if (at >= END) return { text: "시즌3 참여가 끝났어요." };
  if (c.dj) return { text: "DJ는 폭탄 투표에 참여할 수 있어요." };
  if (cmd === "소원") {
    if (g.wished?.[user]) {
      return { text: "이미 소원을 남겼어요.\n시즌3 전체에서 한 번만 가능해요." };
    }
    if (
      !arg ||
      !/[^\s\p{C}\p{M}\p{Default_Ignorable_Code_Point}\u2800]/u.test(arg) ||
      /[\p{Cc}\p{Bidi_Control}]/u.test(arg)
    ) {
      return {
        text:
          "예) !소원 부자되게 해주세요\n키우기.com에 소원과 닉네임, DJ 방 이름이 공개돼요.",
      };
    }
  }
  const w = r.people[user] ??= { day: day(at), bags: 0, gold: [], money: 0 };
  settle(w, at);
  if (cmd === "소원") {
    // 방 이름은 등록된 방에서 가져와요. 계정 번호와 방 식별자는 공개하지 않아요.
    const nickname = typeof c.nickname === "string"
      ? Array.from(
        c.nickname.replace(/[\p{Cc}\p{Bidi_Control}\p{Cs}]/gu, "").trim(),
      ).slice(0, 100).join("")
      : "";
    (g.wished ??= {})[user] = true;
    (g.wishes ??= []).push({
      text: arg,
      nickname: nickname || "청취자",
      room: r.name,
    });
    w.bags += 5;
    return {
      text:
        "올해의 소원을 남겼어요!\n일반 복주머니 5개를 받았어요.\n키우기.com에서 소원을 볼 수 있어요.",
    };
  }
  if (cmd === "아이템") {
    return {
      text:
        `일반 복주머니 ${w.bags}개\n황금 복주머니 ${w.gold.length}개\n세뱃돈 ${
          fmt(w.money)
        }원\n내가 모은 드래곤볼 ${
          fmt(findsOf(r, user))
        }개\n100만 원이 있으면 !황금구매로 황금 복주머니를 살 수 있어요.`,
    };
  }
  if (cmd === "세배") {
    const b = g.bows[user] ??= { day: day(at), count: 0, last: 0, won: false };
    if (b.day !== day(at)) {
      b.day = day(at);
      b.count = 0;
      b.won = false;
    }
    if (b.count >= 50) return { text: "오늘 세배 50회를 모두 마쳤어요." };
    // 1/1 지원 님 "그 세배 쿨타임 없애자": 기다림 없이 하루 50번까지.
    b.last = at;
    b.count++;
    const n = pick(draft.bags, rand);
    w.bags += n;
    const gold = b.count > 1 && (rand() < 0.05 || b.count === 50 && !b.won);
    if (gold) {
      w.gold.push(at + DAY);
      b.won = true;
    }
    return {
      text: `오늘 ${b.count}/50회\n일반 복주머니 ${n}개${
        gold ? "와 황금 복주머니 1개" : ""
      }를 받았어요.\n이제 !복주머니를 쳐 보세요.`,
    };
  }
  if (cmd === "황금구매") {
    const n = Number(arg ?? 1);
    if (n > Math.floor(w.money / PRICE)) {
      return { text: "세뱃돈이 부족해요.\n황금 한 개에 100만 원이에요." };
    }
    w.money -= n * PRICE;
    for (let i = 0; i < n; i++) w.gold.push(at + DAY);
    return {
      text: `황금 복주머니 ${n}개를 샀어요.\n남은 세뱃돈은 ${
        fmt(w.money)
      }원이에요.\n!황금복주머니로 열 수 있어요.`,
    };
  }
  const ordinary = cmd === "복주머니",
    available = ordinary ? w.bags : w.gold.length,
    n = Number(arg ?? available);
  if (!n || n > available) {
    return {
      text: `지금 열 수 있는 ${
        ordinary ? "일반" : "황금"
      } 복주머니는 ${available}개예요.`,
    };
  }
  if (ordinary) {
    w.bags -= n;
    let money = 0;
    for (let i = 0; i < n; i++) money += pick(draft.won, rand);
    w.money += money;
    return {
      text: `일반 ${n}개에서 ${fmt(money)}원이 나왔어요.\n세뱃돈은 총 ${
        fmt(w.money)
      }원이에요.\n!아이템으로 얼마 있는지 볼 수 있어요.`,
    };
  }
  w.gold.splice(0, n);
  const lead = Math.max(...Object.values(g.rooms).map((room) => room.balls));
  let found = 0;
  for (let i = 0; i < n; i++) {
    const gap = Math.max(0, lead - r.balls);
    if (
      // 1/1 지원 님 "확률 10프로로 올리고": 기본 10%, 1등 방과 10개 차이마다 5%p, 최대 30%.
      rand() * 100 < Math.min(30, 10 + 5 * Math.floor(gap / draft.catchupStep))
    ) {
      found++;
      r.balls++;
    }
  }
  if (found) (r.finds ??= {})[finder(user)] = findsOf(r, user) + found;
  return {
    text: found
      ? `드래곤볼 ${found}개 발견!\n우리 방은 총 ${r.balls}개예요.`
      : `황금 ${n}개를 열었어요.\n이번에는 드래곤볼이 없어요.`,
    found,
    total: r.balls,
  };
}

export const BOMB_GAP = 30 * MIN;
// 새 폭탄의 첫 고가 터질 확률이자, 고가 성공할 때마다 늘어나는 폭(%p).
const RISK_STEP = 10;
// 터지면 쌓은 것과 함께 잃는 방 구슬. 0개 밑으로는 내려가지 않는다.
const BOOM = 2;
export function register(g: Game, id: string, name: string) {
  if (g.at >= END) throw Error("시즌이 끝났어요.");
  g.rooms[id] ??= {
    name,
    balls: 0,
    people: {},
    until: 0,
    bombLeft: BOMB_GAP,
    bombDay: day(g.at),
    bombsToday: 0,
    savedBalls: 0,
    notices: [],
    results: [],
  };
}
function announce(r: Room, text: string) {
  r.notices.push(text);
}
function counts(v: Vote) {
  const all = Object.values(v.votes), go = all.filter(Boolean).length;
  return { go, stop: all.length - go };
}
export function current(g: Game, id: string) {
  const b = g.bombs.find((b) => b.room === id && b.vote);
  return b?.vote
    ? {
      id: b.id,
      risk: b.vote.risk,
      round: b.vote.round,
      saved: g.rooms[id].savedBalls ?? 0,
      until: b.vote.end,
      tie: b.vote.tie,
      ...counts(b.vote),
    }
    : null;
}
// 1/2 지원 님 "그냥 폭탄이 떨어지고 거기서 그방에서만 고스톱을 하는거야".
function begin(g: Game, id: string) {
  const r = g.rooms[id];
  // 투표 시작 시점의 회차를 보존한다.
  const today = day(g.at);
  if (r.bombDay !== today) {
    r.bombDay = today;
    r.bombsToday = 0;
  }
  r.savedBalls ??= 0;
  g.bombs.push({
    id: ++g.serial,
    room: id,
    arrived: g.at,
    vote: {
      round: ++r.bombsToday,
      risk: RISK_STEP,
      end: g.at + 2 * MIN,
      votes: {},
      tie: false,
    },
  });
  announce(
    r,
    `폭탄이 떨어졌어요!\n2분 안에 !고 또는 !스톱으로 투표해요.\n!고 하면 드래곤볼이 1개 쌓여요.\n터질 확률은 ${RISK_STEP}%예요.${
      // 규칙이 바뀌기 전에 쌓아 두고 아직 받지 않은 구슬
      r.savedBalls ? `\n이미 쌓인 드래곤볼은 ${r.savedBalls}개예요.` : ""}`,
  );
}
function finish(g: Game, b: Bomb, go: boolean, rand: Random) {
  const r = g.rooms[b.room], v = b.vote!, id = b.id;
  const pass = go && rand() * 100 >= v.risk;
  const saved = (r.savedBalls ?? 0) + (pass ? 1 : 0);
  // 방송이 꺼졌거나 시즌이 끝났으면 다음 투표를 열지 않고 쌓은 것을 바로 받는다.
  const more = pass && r.until > g.at && g.at < END;
  const claimed = more || go && !pass ? 0 : saved;
  const lost = go && !pass ? saved : 0;
  r.savedBalls = more ? saved : 0;
  r.balls += claimed;
  if (r.until > g.at) {
    r.results.push({
      id,
      kind: pass ? 0 : go ? 1 : 2,
      risk: v.risk,
      round: v.round,
      saved: r.savedBalls,
      claimed,
      lost,
    });
  }
  if (more) {
    // 고마다 새 번호라서 앱이 결과와 투표를 하나씩 구별한다.
    b.id = ++g.serial;
    b.vote = {
      round: v.round,
      risk: Math.min(100, v.risk + RISK_STEP),
      end: g.at + MIN,
      votes: {},
      tie: false,
    };
    announce(
      r,
      `고 성공!\n드래곤볼 ${saved}개가 쌓였어요.\n한 번 더 !고 하면 터질 확률은 ${b.vote.risk}%예요.\n!스톱 하면 ${saved}개를 받아요.`,
    );
    return;
  }
  g.bombs.splice(g.bombs.indexOf(b), 1);
  if (pass) {
    announce(r, `고 성공!\n쌓아 둔 드래곤볼 ${claimed}개를 받았어요.`);
  } else if (!go) {
    announce(
      r,
      claimed
        ? `스톱!\n쌓아 둔 드래곤볼 ${claimed}개를 받았어요.`
        : "스톱!\n폭탄이 사라졌어요.",
    );
  } else {
    // 이미 마이너스인 방은 그대로 둔다. 세뱃돈은 줄지 않는다.
    const drop = Math.max(0, Math.min(BOOM, r.balls));
    r.balls -= drop;
    const gone = [
      lost && `쌓아 둔 드래곤볼 ${lost}개`,
      drop && `방 드래곤볼 ${drop}개`,
    ].filter(Boolean).join("와 ");
    announce(
      r,
      "펑!\n폭탄이 터졌어요." + (gone ? `\n${gone}를 잃었어요.` : ""),
    );
  }
}
function vote(g: Game, id: string, c: Chat, go: boolean, rand: Random) {
  const b = g.bombs.find((b) => b.room === id && b.vote), v = b?.vote;
  if (!b || !v) return { text: "지금은 폭탄 투표가 없어요." };
  if (v.tie) {
    if (!c.dj) return { text: "동점이라 DJ의 결정을 기다리고 있어요." };
    finish(g, b, go, rand);
    advance(g, g.at, rand);
  } else v.votes[c.user] = go;
  return { text: "" };
}
// 시계가 건너뛴 구간도 경계마다 순서대로 처리한다. 투표 중에는 방송 종료와 관계없이 마감한다.
export function advance(g: Game, to: number, rand: Random) {
  if (to < g.at) return;
  // 방끼리 넘기던 때의 대기·이동 중 폭탄은 열지 않고 없앤다.
  g.bombs = g.bombs.filter((b) => b.vote || !mine(g, b));
  const rooms = Object.entries(g.rooms).filter(([id]) =>
    g.only === undefined || id === g.only
  );
  for (;;) {
    const t = g.at;
    for (const b of [...g.bombs]) {
      if (b.vote && b.vote.end <= t && mine(g, b)) {
        const v = b.vote, { go, stop } = counts(v);
        if (!v.tie && go && go === stop) {
          v.tie = true;
          v.end = t + draft.tieWait;
          announce(
            g.rooms[b.room],
            "동점이에요.\nDJ가 !고 또는 !스톱을 골라 주세요.",
          );
        } else finish(g, b, !v.tie && go > stop, rand);
      }
    }
    // 방별 방송 시간만 누적한다. 투표 중에 시간이 다 되면 그 폭탄이 끝난 뒤 하나만 연다.
    if (t < END) {
      const busy = new Set(g.bombs.map((b) => b.room));
      for (const [id, r] of rooms) {
        r.bombLeft ??= BOMB_GAP;
        if (busy.has(id) || r.until <= t || r.bombLeft > 0) continue;
        r.bombLeft = BOMB_GAP;
        begin(g, id);
      }
    }
    if (t === to) return;
    let next = t < END ? Math.min(to, END) : to;
    for (const b of g.bombs) {
      if (b.vote && mine(g, b)) next = Math.min(next, b.vote.end);
    }
    if (t < END) {
      const live = rooms.filter(([, r]) => r.until > t);
      for (const [, r] of live) {
        if (r.bombLeft > 0) next = Math.min(next, t + r.bombLeft);
      }
      for (const [, r] of live) {
        r.bombLeft = Math.max(0, r.bombLeft - (Math.min(next, r.until) - t));
      }
    }
    g.at = next;
  }
}
export function presence(g: Game, id: string, until: number, rand: Random) {
  const r = g.rooms[id];
  if (r.until <= g.at) {
    r.notices = [];
    r.results = [];
  }
  r.until = until;
  advance(g, g.at, rand);
}
