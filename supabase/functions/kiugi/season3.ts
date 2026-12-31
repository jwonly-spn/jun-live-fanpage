// 한국 시간으로 판정한다. 시간과 난수는 서버에서만 주입한다.
export const START = Date.parse("2027-01-01T00:00:00+09:00"),
  DAY = 86400000,
  END = START + 30 * DAY;
const MIN = 60000, PRICE = 1000000;
export const draft = {
  loss: Math.ceil,
  travel: 1000,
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
  freshWins: number;
  bombDay: number;
  bombsToday: number;
  savedBalls: number;
  excluded: boolean;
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
  basis: Record<string, number>;
  tie: boolean;
};
type Bomb = {
  id: number;
  risk: number;
  room: string;
  arrived: number;
  first: boolean;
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
  // 그 방 지갑을 다 읽지 않았다는 표시. 투표를 열거나 피해를 계산할 때 NeedPeople 을 던진다.
  partial?: boolean;
};
export class NeedPeople extends Error {}
const needPeople = (g: Game) => {
  if (g.partial) throw new NeedPeople();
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
    if (at - b.last < 5 * MIN) {
      return {
        text: `${
          Math.ceil((b.last + 5 * MIN - at) / 1000)
        }초 뒤에 다시 세배할 수 있어요.`,
      };
    }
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
      rand() * 100 < Math.min(30, 5 + 5 * Math.floor(gap / draft.catchupStep))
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
const MAX_RISK = 70;
// 첫 방의 보정은 전달하지 않는다. 같은 폭탄의 두 번째 방은 반드시 15%다.
export function freshRisk(wins: number) {
  return Math.min(MAX_RISK, 10 + 25 * wins);
}
export function passedRisk(first: boolean, risk: number) {
  return first ? 15 : Math.min(MAX_RISK, risk + 10);
}
export function register(g: Game, id: string, name: string) {
  if (g.at >= END) throw Error("시즌이 끝났어요.");
  g.rooms[id] ??= {
    name,
    balls: 0,
    people: {},
    until: 0,
    bombLeft: BOMB_GAP,
    freshWins: 0,
    bombDay: day(g.at),
    bombsToday: 0,
    savedBalls: 0,
    excluded: false,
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
      saved: g.rooms[id].savedBalls,
      until: b.vote.end,
      tie: b.vote.tie,
      ...counts(b.vote),
    }
    : null;
}
function deliver(g: Game, b: Bomb, rand: Random) {
  const ids = Object.keys(g.rooms).filter((id) =>
    !g.rooms[id].excluded && id !== b.from
  );
  if (!ids.length) return;
  b.room = ids[Math.floor(rand() * ids.length)];
  b.arrived = g.at;
}
function begin(g: Game, b: Bomb) {
  needPeople(g);
  const r = g.rooms[b.room], basis: Record<string, number> = {};
  b.risk = b.first ? freshRisk(r.freshWins ?? 0) : Math.min(MAX_RISK, b.risk);
  for (const [user, w] of Object.entries(r.people)) {
    settle(w, g.at);
    basis[user] = Math.max(0, w.money + w.gold.length * PRICE);
  }
  // 투표 시작 시점의 회차를 보존한다. 시즌 종료 후 대기분은 마지막 날에 속한다.
  const today = day(Math.min(g.at, END - 1));
  if (r.bombDay !== today) {
    r.bombDay = today;
    r.bombsToday = 0;
  }
  r.savedBalls ??= 0;
  const round = ++r.bombsToday;
  // 이 방의 판정만 50%다. b.risk는 다음 방에 넘길 때 쓸 원래 확률이다.
  const risk = round >= 5 ? 50 : b.risk;
  b.vote = { end: g.at + 2 * MIN, votes: {}, basis, tie: false, round, risk };
  const bonusText = round >= 5 ? "\n성공하면 구슬 1개를 쌓아요." : "";
  const savedText = r.savedBalls
    ? `\n!스톱으로 ${r.savedBalls}개를 받고, 터지면 쌓은 구슬을 모두 잃어요.`
    : "";
  announce(
    r,
    `오늘 ${round}번째 폭탄!\n2분 안에 !고 또는 !스톱으로 투표해요.\n폭발 확률은 ${risk}%예요.${bonusText}${savedText}`,
  );
}
function finish(g: Game, b: Bomb, go: boolean, rand: Random) {
  // 터질지 뽑기 전에 확인한다. 뽑은 뒤 다시 읽으면 두 번 뽑게 된다.
  needPeople(g);
  const r = g.rooms[b.room], v = b.vote!;
  const pass = go && rand() * 100 >= v.risk;
  const bonus = v.round >= 5;
  // 밤이 지나도 이미 쌓은 구슬은 다음 스톱 또는 폭발 때까지 유지한다.
  const saved = r.savedBalls ?? 0;
  const claimed = !go ? saved : 0;
  const lost = go && !pass ? saved : 0;
  r.savedBalls = pass ? saved + (bonus ? 1 : 0) : 0;
  r.balls += claimed;
  if (r.until > g.at) {
    r.results.push({
      id: b.id,
      kind: pass ? 0 : go ? 1 : 2,
      risk: v.risk,
      round: v.round,
      saved: r.savedBalls,
      claimed,
      lost,
    });
  }
  if (b.first) r.freshWins = pass ? Math.min(3, (r.freshWins ?? 0) + 1) : 0;
  if (pass) {
    b.risk = passedRisk(b.first, b.risk);
    b.first = false;
    b.from = b.room;
    b.room = "";
    b.arrived = g.at + draft.travel;
    delete b.vote;
    announce(
      r,
      bonus
        ? `고 성공!\n폭탄을 넘기고 구슬 1개를 더 쌓았어요.\n스톱하면 ${r.savedBalls}개를 받아요.`
        : "고 성공!\n폭탄을 넘겼어요.",
    );
    return;
  }
  if (go) r.balls--;
  for (const [user, base] of Object.entries(v.basis)) {
    r.people[user].money -= Math.floor(base / (go ? 5 : 10));
  }
  const textForRoom = go
    ? (lost ? `쌓아 둔 구슬 ${lost}개가 모두 사라졌어요.\n` : "") +
      "방 구슬 1개와 청취자마다 기준액의 20%를 잃었어요."
    : (claimed ? `쌓아 둔 구슬 ${claimed}개를 받았어요.\n` : "") +
      "청취자마다 기준액의 10%를 잃었어요.";
  announce(r, textForRoom);
  g.bombs.splice(g.bombs.indexOf(b), 1);
  const text = `${r.name} 방에서 ${
    go ? "고를 골라 폭탄이 터졌어요." : "스톱을 골랐어요."
  }\n남은 폭탄은 ${g.bombs.length}개예요.`;
  for (const room of Object.values(g.rooms)) {
    if (room.until > g.at) announce(room, text);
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
  for (;;) {
    const t = g.at;
    for (const b of [...g.bombs]) {
      if (b.vote && b.vote.end <= t && mine(g, b)) {
        const v = b.vote, { go, stop } = counts(v);
        if (!v.tie && go === stop) {
          v.tie = true;
          v.end = t + draft.tieWait;
          announce(
            g.rooms[b.room],
            "동점이에요.\nDJ가 !고 또는 !스톱을 골라 주세요.",
          );
        } else finish(g, b, !v.tie && go > stop, rand);
      }
    }
    for (const b of [...g.bombs]) {
      if (b.vote || !mine(g, b)) continue;
      if (b.room && t < END && b.arrived + DAY <= t) {
        const r = g.rooms[b.room];
        r.excluded = r.until <= t;
        b.from = b.room;
        b.room = "";
        b.arrived = t;
      }
      if (!b.room) {
        if (t >= END) g.bombs.splice(g.bombs.indexOf(b), 1);
        else if (b.arrived <= t) deliver(g, b, rand);
      }
    }
    const busy = new Set(g.bombs.filter((b) => b.vote).map((b) => b.room));
    const waiting = new Map<string, Bomb>();
    for (const b of g.bombs) {
      if (!b.room || b.vote) continue;
      const prior = waiting.get(b.room);
      if (
        !prior || b.arrived < prior.arrived ||
        (b.arrived === prior.arrived && b.id < prior.id)
      ) waiting.set(b.room, b);
    }
    // 방별 방송 시간만 누적한다. 전달받은 것이 있으면 새 폭탄 대신 한 개만 연다.
    const rooms = Object.entries(g.rooms).filter(([id]) =>
      g.only === undefined || id === g.only
    );
    for (const [id, r] of rooms) {
      if (busy.has(id)) continue;
      let b = waiting.get(id);
      if (t >= END) {
        if (b) begin(g, b);
        continue;
      }
      r.bombLeft ??= BOMB_GAP;
      if (r.until <= t || r.bombLeft > 0) continue;
      if (!b) {
        b = { id: ++g.serial, room: id, arrived: t, first: true, risk: 10 };
        g.bombs.push(b);
      }
      r.bombLeft = BOMB_GAP;
      begin(g, b);
    }
    if (t === to) return;
    let next = t < END ? Math.min(to, END) : to;
    for (const b of g.bombs) {
      if (!mine(g, b)) continue;
      if (b.vote) next = Math.min(next, b.vote.end);
      else if (!b.room) {
        if (b.arrived > t) next = Math.min(next, b.arrived);
      } else if (t < END) next = Math.min(next, b.arrived + DAY);
    }
    if (t < END) {
      for (const [, r] of rooms) {
        if (r.until > t && r.bombLeft > 0) {
          next = Math.min(next, t + r.bombLeft);
        }
      }
      for (const [, r] of rooms) {
        if (r.until > t) {
          r.bombLeft = Math.max(
            0,
            (r.bombLeft ?? BOMB_GAP) - (Math.min(next, r.until) - t),
          );
        }
      }
    }
    g.at = next;
  }
}
export function presence(g: Game, id: string, until: number, rand: Random) {
  const r = g.rooms[id];
  if (until > g.at) r.excluded = false;
  if (r.until <= g.at) {
    r.notices = [];
    r.results = [];
  }
  r.until = until;
  advance(g, g.at, rand);
}
