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
  excluded: boolean;
  notices: string[];
  results: { id: number; kind: number; risk: number }[];
};
type Vote = {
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
  wait: number;
  vote?: Vote;
  from?: string;
};
export type Game = {
  at: number;
  rooms: Record<string, Room>;
  bows: Record<string, Bow>;
  bombs: Bomb[];
  count: number;
  schedule: number[];
  plannedDay: number;
  issued: number;
  lastDrop: number;
  serial: number;
  winner?: string;
  deliveries?: Record<string, { until: number; result: unknown }>;
};
export function fresh(): Game {
  return {
    at: START,
    rooms: {},
    bows: {},
    bombs: [],
    count: 3,
    schedule: [],
    plannedDay: -1,
    issued: 0,
    lastDrop: 0,
    serial: 0,
  };
}
const day = (t: number) => Math.floor((t - START) / DAY);
const fmt = (n: number) => n.toLocaleString("ko-KR");
const pick = (rows: number[][], rand: Random) => {
  const x = rand() * 1000;
  return rows.find(([cut]) => x < cut)![1];
};
function settle(w: Wallet, at: number) {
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
  if (g.winner) return g.winner;
  if (!board.rooms.some((r) => r.slots > 0)) return null;
  let ticket = Math.floor(
    rand() * board.rooms.reduce((n, r) => n + r.slots, 0),
  );
  g.winner = board.rooms.find((r) => (ticket -= r.slots) < 0)?.name;
  return g.winner ?? null;
}
export const COMMAND =
  /^!(세배|아이템|복주머니|황금구매|황금복주머니|키우기|고|스톱)(?:\s+(.+))?$/u;
export type Chat = { user: string; text: string; dj: boolean };
export type Answer = { text: string; found?: number; total?: number };
export function play(g: Game, id: string, c: Chat, rand: Random): Answer {
  const r = g.rooms[id], at = g.at, user = c.user;
  if (!r) return { text: "DJ가 먼저 시즌3에 참가해 주세요." };
  const [, cmd, arg] = COMMAND.exec(c.text.trim()) || [];
  const quantity = ["복주머니", "황금구매", "황금복주머니"].includes(cmd);
  if (
    !cmd ||
    arg &&
      (!quantity ||
        !(/^[1-9]\d*$/.test(arg) && Number.isSafeInteger(Number(arg))))
  ) return { text: "명령어와 수량을 확인해 주세요." };
  if (cmd === "키우기") {
    return {
      text: `우리 방 드래곤볼은 ${
        fmt(r.balls)
      }개예요. 다른 방 현황은 키우기.com에서 볼 수 있어요.`,
    };
  }
  if (cmd === "고" || cmd === "스톱") return vote(g, id, c, cmd === "고", rand);
  if (at >= END) return { text: "시즌3 참여가 끝났어요." };
  if (c.dj) return { text: "DJ는 폭탄 투표에 참여할 수 있어요." };
  const w = r.people[user] ??= { day: day(at), bags: 0, gold: [], money: 0 };
  settle(w, at);
  if (cmd === "아이템") {
    return {
      text:
        `일반 복주머니 ${w.bags}개 · 황금 복주머니 ${w.gold.length}개\n세뱃돈 ${
          fmt(w.money)
        }원`,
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
      text: `오늘 ${b.count}/50회 · 일반 복주머니 ${n}개${
        gold ? "와 황금 복주머니 1개" : ""
      }를 받았어요.`,
    };
  }
  if (cmd === "황금구매") {
    const n = Number(arg ?? 1);
    if (n > Math.floor(w.money / PRICE)) {
      return { text: "세뱃돈이 부족해요. 황금 한 개에 100만 원이에요." };
    }
    w.money -= n * PRICE;
    for (let i = 0; i < n; i++) w.gold.push(at + DAY);
    return {
      text: `황금 복주머니 ${n}개를 샀어요. 남은 세뱃돈은 ${
        fmt(w.money)
      }원이에요.`,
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
      text: `일반 ${n}개에서 ${fmt(money)}원이 나왔어요. 세뱃돈은 총 ${
        fmt(w.money)
      }원이에요.`,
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
  return {
    text: found
      ? `드래곤볼 ${found}개 발견! 우리 방은 총 ${r.balls}개예요.`
      : `황금 ${n}개를 열었어요. 이번에는 드래곤볼이 없어요.`,
    found,
    total: r.balls,
  };
}

// 같은 날 수량을 바꾸면 앞으로 나올 몫만 다시 뽑는다.
const GAP = 180 * MIN;
export function plan(g: Game, count: number, rand: Random) {
  if (
    !Number.isInteger(count) || count < 0 || count > DAY / GAP || g.at >= END
  ) throw Error("하루 신규 수량과 시즌 기간을 확인해 주세요.");
  if (day(g.at) !== g.plannedDay) {
    g.issued = 0;
    g.plannedDay = day(g.at);
  }
  g.count = count;
  let first = Math.max(g.at, g.lastDrop + GAP);
  const limit = START + (day(g.at) + 1) * DAY;
  const needed = Math.max(0, count - g.issued);
  let n = Math.min(needed, Math.max(0, Math.ceil((limit - first) / GAP)));
  g.schedule = [];
  while (n > 0) {
    const t = first + Math.floor(rand() * (limit - first - (n - 1) * GAP));
    g.schedule.push(t);
    first = t + GAP;
    n--;
  }
  return {
    today: g.issued + g.schedule.length,
    missing: needed - g.schedule.length,
    tomorrow: count,
  };
}
export function register(g: Game, id: string, name: string) {
  if (g.at >= END) throw Error("시즌이 끝났어요.");
  g.rooms[id] ??= {
    name,
    balls: 0,
    people: {},
    until: 0,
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
      risk: b.risk,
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
  b.wait = g.rooms[b.room].until > g.at ? 0 : 30 * MIN;
}
function begin(g: Game, b: Bomb) {
  const r = g.rooms[b.room], basis: Record<string, number> = {};
  for (const [user, w] of Object.entries(r.people)) {
    settle(w, g.at);
    basis[user] = Math.max(0, w.money + w.gold.length * PRICE);
  }
  b.vote = { end: g.at + 2 * MIN, votes: {}, basis, tie: false };
  announce(
    r,
    `폭탄이 왔어요! 2분 동안 !고 또는 !스톱으로 투표해 주세요. 폭발 확률은 ${b.risk}%예요.`,
  );
}
function finish(g: Game, b: Bomb, go: boolean, rand: Random) {
  const r = g.rooms[b.room], v = b.vote!;
  const pass = go && rand() * 100 >= b.risk;
  if (r.until > g.at) {
    r.results.push({ id: b.id, kind: pass ? 0 : go ? 1 : 2, risk: b.risk });
  }
  if (pass) {
    b.risk = Math.min(100, b.risk + 5);
    b.from = b.room;
    b.room = "";
    b.arrived = g.at + draft.travel;
    delete b.vote;
    announce(r, "고 성공! 폭탄을 넘겼어요.");
    return;
  }
  if (go) r.balls--;
  for (const [user, base] of Object.entries(v.basis)) {
    r.people[user].money -= Math.floor(base / (go ? 5 : 10));
  }
  g.bombs.splice(g.bombs.indexOf(b), 1);
  const text = `${r.name} 방에서 ${
    go ? "고를 골라 폭탄이 터졌어요." : "스톱을 골랐어요."
  } 남은 폭탄은 ${g.bombs.length}개예요.`;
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
    if (t < END && g.plannedDay !== day(t)) plan(g, g.count, rand);
    if (t < END && g.schedule.length && g.schedule[0] <= t) {
      g.schedule.shift();
      g.lastDrop = t;
      g.issued++;
      g.bombs.push({ id: ++g.serial, room: "", arrived: t, wait: 0, risk: 10 });
    }
    for (const b of [...g.bombs]) {
      if (b.vote && b.vote.end <= t) {
        const v = b.vote, { go, stop } = counts(v);
        if (!v.tie && go === stop) {
          v.tie = true;
          v.end = t + draft.tieWait;
          announce(
            g.rooms[b.room],
            "동점이에요. DJ가 !고 또는 !스톱을 골라 주세요.",
          );
        } else finish(g, b, !v.tie && go > stop, rand);
      }
    }
    for (const b of [...g.bombs]) {
      if (b.vote) continue;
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
    const waiting = g.bombs.filter((b) => b.room && !b.vote).sort((a, b) =>
      a.arrived - b.arrived || a.id - b.id
    );
    for (const b of waiting) {
      if (busy.has(b.room)) continue;
      busy.add(b.room);
      if (t >= END || (!b.wait && g.rooms[b.room].until > t)) begin(g, b);
    }
    if (t === to) return;
    let next = to;
    if (t < END) {
      next = Math.min(
        next,
        START + (day(t) + 1) * DAY,
        g.schedule[0] ?? Infinity,
      );
    }
    for (const b of g.bombs) {
      if (b.vote) next = Math.min(next, b.vote.end);
      else if (!b.room) { if (b.arrived > t) next = Math.min(next, b.arrived); }
      else {
        const until = g.rooms[b.room].until;
        if (t < END) next = Math.min(next, b.arrived + DAY);
        if (until > t && b.wait > 0) next = Math.min(next, t + b.wait, until);
      }
    }
    for (const b of waiting) {
      if (g.rooms[b.room].until > t) {
        b.wait = Math.max(0, b.wait - (next - t));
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
