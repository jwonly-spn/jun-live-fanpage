// 시즌3 한 요청 = 방 하나를 읽고(open) 진행한 뒤 바뀐 줄만 저장(close). 규칙은 season3.ts 에만 있다.
import * as v from "./lib.ts";
import {
  advance,
  COMMAND,
  current,
  DAY,
  day,
  END,
  findsOf,
  fresh,
  type Game,
  NeedPeople,
  pickRoom,
  play,
  presence,
  register,
  settle,
  START,
} from "./season3.ts";

type Store = Record<string, any>;
type Packet = {
  event?: string;
  delivery?: string;
  user?: number;
  text?: string;
  dj?: boolean;
  name?: string;
  nickname?: string;
  users?: number[];
};
const bad = () => v.fail(400, "시즌3 요청을 확인해 주세요.");
export async function season3(
  store: Store,
  device: string,
  p: Packet,
  at: number,
  rand: () => number,
) {
  if (at < START || at >= END + DAY) {
    throw v.fail(409, "시즌3 참여 기간을 확인해 주세요.");
  }
  if (!p || typeof p !== "object" || Array.isArray(p)) throw bad();
  if (
    p.delivery !== undefined &&
    (typeof p.delivery !== "string" || !/^[a-f0-9-]{36}$/.test(p.delivery))
  ) throw bad();
  if (p.users !== undefined) return await wallets(store, device, p.users, at);
  const pulse = Object.keys(p).every((k) => k === "delivery");
  if (
    !pulse && (
      typeof p.event !== "string" || !/^[0-9a-f]{64}$/.test(p.event) ||
      !Number.isSafeInteger(p.user) || Number(p.user) <= 0 ||
      typeof p.dj !== "boolean" ||
      typeof p.text !== "string" || p.text.length > 60 ||
      !(COMMAND.test(p.text) || p.text === "!시즌3참가")
    )
  ) throw bad();
  const join = p.text === "!시즌3참가";
  if (
    join &&
    (!p.dj || typeof p.name !== "string" ||
      !(/^[가-힣a-zA-Z0-9]{1,12}$/u.test(p.name)) || p.name === "DJ")
  ) throw v.fail(400, "DJ가 키우기 이름을 정한 뒤 참가해 주세요.");
  const { salt, id } = await roomOf(store, device);
  const user = pulse
    ? ""
    : await v.sha256hex([salt, "s3-user", p.user].join(":"));
  const receipt = pulse ? null : await v.sha256hex(id + ":" + p.event);
  // 수신 전 연결이 끊겼을 때만 같은 기기·같은 전송의 첫 답을 복원한다.
  const delivery = p.delivery
    ? await v.sha256hex([id, device, receipt, p.delivery].join(":"))
    : null;
  let full = false;
  for (let attempt = 0; attempt < 8; attempt++) {
    const read: Read = await store.s3Read(receipt, id, user, full);
    const cached = delivery && read.room?.state.deliveries?.[delivery];
    if (cached && cached.until > at) return cached.result;
    if (read.duplicate) return { duplicate: true };
    if (!read.room && !join) {
      if (pulse) return { joined: false };
      const saved = await store.s3Write({ receipt });
      if (saved === "duplicate") return { duplicate: true };
      if (saved !== "ok") continue;
      return {
        joined: false,
        answer: { text: (p.dj ? "" : "\n") + "DJ가 !시즌3참가로 먼저 참가해 주세요." },
      };
    }
    const g = open(read, id, at, full);
    try {
      if (join && !g.rooms[id]) {
        if (g.at >= END) throw v.fail(409, "시즌3 참여가 끝났어요.");
        if (
          read.rooms.some((r) => r.name.toLowerCase() === p.name!.toLowerCase())
        ) throw taken();
        register(g, id, p.name!);
      }
      advance(g, Math.max(at, g.at), rand);
      presence(g, id, g.at + 30000, rand);
      const answer = pulse ? null : join
        ? {
          text: `${
            g.rooms[id].name
          } 방은 시즌3에 참가 중이에요.\n!세배로 시작해 보세요.`,
        }
        : play(
          g,
          id,
          { user, text: p.text!, dj: p.dj!, nickname: p.nickname },
          rand,
        );
      // 0.1.40·0.28.75까지의 앱은 청취자 답 앞에 "이름님 · "을 붙여요. 줄을 바꿔 첫 줄에 이름만 남겨요(새 앱은 앞 줄바꿈을 지우고 붙여요).
      if (answer?.text && !p.dj) answer.text = "\n" + answer.text;
      const r = g.rooms[id], vote = current(g, id);
      const result = {
        joined: true,
        name: r.name,
        answer,
        notices: r.notices.splice(0),
        vote,
        results: r.results.splice(0),
        balls: r.balls,
        ...place(read.rooms, id, r.balls),
        saved: r.savedBalls,
        bombs: r.bombDay === day(g.at) ? r.bombsToday : 0,
        left: r.bombLeft,
        at: g.at,
        // 다음에 물을 때까지. 투표가 없으면 다음 폭탄 시각에 맞춘다(접속은 30초까지 인정).
        wait: vote ? 1000 : Math.max(1000, Math.min(10000, r.bombLeft)),
      };
      const deliveries = { ...read.room?.state.deliveries };
      for (const [key, row] of Object.entries(deliveries)) {
        if ((row as { until: number }).until <= g.at) delete deliveries[key];
      }
      if (
        delivery && (!pulse || result.notices.length || result.results.length)
      ) deliveries[delivery] = { until: g.at + 45000, result };
      const saved = await store.s3Write(
        close(read, g, id, full, { receipt, user, deliveries }),
      );
      if (saved === "duplicate") return { duplicate: true };
      if (saved === "name") throw taken();
      if (saved === "ok") return result;
      if (saved !== "retry") break;
    } catch (e) {
      if (!(e instanceof NeedPeople) || full) throw e;
      full = true;
    }
  }
  throw v.fail(503, "시즌3 기록이 밀렸어요. 잠시 뒤에 다시 확인해 주세요.");
}
// 기기 교체 때도 같은 회원의 방. 회원 연결을 확인하지 못하면 새 방을 만들지 않는다.
async function roomOf(store: Store, device: string) {
  const members = await store.memberDevices([device]);
  const member = members?.find((m: { device: string }) => m.device === device)
    ?.member;
  if (!member) throw v.fail(403, "먼치킨 회원 연결을 확인해 주세요.");
  const salt = await store.ipSalt();
  return {
    salt,
    id: await v.sha256hex([salt, "s3-room", member].join(":")) as string,
  };
}
// DJ 화면의 청취자별 가진 것. 자기 방 것만 읽고 아무것도 저장하지 않는다(접속·폭탄도 그대로).
// 답은 물은 차례 그대로 [일반 복주머니, 황금 복주머니, 세뱃돈, 모은 드래곤볼], 기록이 없으면 null.
const PEOPLE_MAX = 150;
async function wallets(
  store: Store,
  device: string,
  users: unknown,
  at: number,
) {
  if (
    !Array.isArray(users) || !users.length || users.length > PEOPLE_MAX ||
    !users.every((n) => Number.isSafeInteger(n) && n > 0)
  ) throw bad();
  const { salt, id } = await roomOf(store, device);
  const read: Read = await store.s3Read(null, id, "", true);
  if (!read.room) return { joined: false };
  // 시즌이 끝난 뒤에는 마지막 순간의 수를 보여 준다.
  const now = Math.min(Math.max(at, read.room.at), END - 1);
  const rows = new Map(read.wallets.map((w) => [w.user_id, w]));
  return {
    joined: true,
    wallets: await Promise.all(users.map(async (n) => {
      const row = rows.get(await v.sha256hex([salt, "s3-user", n].join(":")));
      if (!row) return null;
      const w = {
        day: row.day,
        bags: row.bags,
        gold: [...row.gold],
        money: row.money,
      };
      settle(w, now);
      return [
        w.bags,
        w.gold.length,
        w.money,
        findsOf(read.room!.state.play, row.user_id),
      ];
    })),
  };
}
const taken = () =>
  v.fail(409, "이미 참가한 이름이에요.\n다른 이름을 골라 주세요.");

type Read = {
  duplicate: boolean;
  room: Record<string, any> | null;
  rooms: {
    id: string;
    name: string;
    balls: number;
    until: number;
    excluded: boolean;
  }[];
  wallets: Record<string, any>[];
  user: Record<string, any> | null;
  bombs: Record<string, any>[];
  notices: { id: number; text: string }[];
};
// 읽은 줄들로 게임 한 판을 만든다. 진행하는 방은 id 하나뿐이고 나머지는 이름·수량·접속만 채운다.
function open(read: Read, id: string, at: number, full: boolean): Game {
  const g: Game = { ...fresh(), at: read.room?.at ?? at, only: id };
  g.partial = !full;
  g.serial = Date.now() * 1000 +
    crypto.getRandomValues(new Uint16Array(1))[0] % 1000;
  const blank = {
    people: {},
    bombLeft: 0,
    freshWins: 0,
    bombDay: 0,
    bombsToday: 0,
    savedBalls: 0,
  };
  for (const r of read.rooms) {
    if (r.id !== id) {
      g.rooms[r.id] = {
        ...blank,
        name: r.name,
        balls: r.balls,
        until: r.until,
        excluded: r.excluded,
        notices: [],
        results: [],
      };
    }
  }
  if (read.room) {
    const { name, balls, until, excluded, state } = read.room;
    g.rooms[id] = {
      ...structuredClone(state.play),
      name,
      balls,
      until,
      excluded,
      people: Object.fromEntries(
        read.wallets.map((
          w,
        ) => [w.user_id, {
          day: w.day,
          bags: w.bags,
          gold: [...w.gold],
          money: w.money,
        }]),
      ),
      notices: read.notices.map((n) => n.text),
    };
  }
  g.bombs = read.bombs.map((b) => ({
    id: b.id,
    room: b.room ?? "",
    ...(b.from_room ? { from: b.from_room } : {}),
    risk: b.risk,
    first: b.first,
    arrived: b.arrived,
    ...(b.vote
      ? {
        vote: {
          ...structuredClone(b.vote),
          basis: b.room === id ? { ...read.room?.basis } : {},
        },
      }
      : {}),
  }));
  if (read.user) {
    if (read.user.bow) g.bows[read.user.user_id] = { ...read.user.bow };
    if (read.user.wished) g.wished = { [read.user.user_id]: true };
  }
  return g;
}
// 바뀐 줄만 골라 저장할 묶음을 만든다. 다른 방의 줄은 폭탄과 알림 말고는 건드리지 않는다.
function close(
  read: Read,
  g: Game,
  id: string,
  full: boolean,
  { receipt = null, user = "", deliveries = {} }: {
    receipt?: string | null;
    user?: string;
    deliveries?: Record<string, unknown>;
  },
) {
  const { name, balls, until, excluded, people, notices, ...rest } =
    g.rooms[id];
  const row = (b: Game["bombs"][number]) => ({
    id: b.id,
    room: b.room || null,
    from: b.from ?? null,
    risk: b.risk,
    first: b.first,
    arrived: b.arrived,
    vote: b.vote
      ? {
        round: b.vote.round,
        risk: b.vote.risk,
        end: b.vote.end,
        votes: b.vote.votes,
        tie: b.vote.tie,
      }
      : null,
  });
  const before = new Map(
    open(read, id, g.at, full).bombs.map((b) => [b.id, JSON.stringify(row(b))]),
  );
  const alive = new Set(g.bombs.map((b) => b.id));
  const old = new Map(read.wallets.map((w) => [w.user_id, w]));
  const voting = g.bombs.find((b) => b.room === id && b.vote);
  const bow = user ? g.bows[user] ?? null : null,
    wished = !!(user && g.wished?.[user]);
  const news: { room: string; text: string }[] = [];
  for (const [room, r] of Object.entries(g.rooms)) {
    if (room !== id) for (const text of r.notices) news.push({ room, text });
  }
  // 방송이 꺼진 방에 남길 자기 알림은 다음 접속 때 지워지므로 저장하지 않는다.
  void notices;
  return {
    receipt,
    room: {
      id,
      version: read.room?.version ?? 0,
      name,
      balls,
      at: g.at,
      until,
      excluded,
      state: { play: rest, savedBalls: rest.savedBalls, deliveries },
      ...(full ? { basis: voting?.vote?.basis ?? null } : {}),
    },
    user: user !== "" &&
        (wished !== !!read.user?.wished ||
          JSON.stringify(bow) !== JSON.stringify(read.user?.bow ?? null))
      ? { id: user, version: read.user?.version ?? 0, bow, wished }
      : null,
    wallets: Object.entries(people).filter(([key, w]) => {
      const o = old.get(key);
      return !o || o.day !== w.day || o.bags !== w.bags ||
        o.money !== w.money || JSON.stringify(o.gold) !== JSON.stringify(w.gold);
    }).map(([key, w]) => ({ id: key, ...w })),
    bombs: g.bombs.map(row).filter((b) =>
      before.get(b.id) !== JSON.stringify(b)
    ),
    gone: read.bombs.map((b) => b.id).filter((key) => !alive.has(key)),
    seen: read.notices.map((n) => n.id),
    news,
    wishes: g.wishes ?? [],
  };
}

// 앱 홈에 보일 우리 방 순위(키우기.com과 같이 구슬 수가 같으면 같은 순위)와 바로 위 순위까지 모자란 구슬
export function place(
  rooms: { id: string; balls: number }[],
  id: string,
  balls: number,
) {
  const above = rooms.filter((r) => r.id !== id && r.balls > balls);
  if (!above.length) return { rank: 1, up: null };
  const next = Math.min(...above.map((r) => r.balls));
  return {
    rank: above.length + 1,
    up: {
      rank: above.filter((r) => r.balls > next).length + 1,
      balls: next - balls,
    },
  };
}

// 방송이 꺼진 방의 마지막 투표·이동·24시간 재배정을 대신 진행한다.
// 결과는 정해진 시각 기준으로 계산하므로 조금 늦게 불려도 같다. 홈페이지 보기와 방송 확인이 부른다.
export async function tick(
  store: Store,
  at: number,
  rand: () => number,
  force = false,
) {
  if (at < START || !force && !await store.s3Claim(at)) return;
  for (let round = 0; round < 6; round++) {
    const due: string[] = await store.s3Due(at, END);
    if (!due.length) return;
    for (const id of due.slice(0, 40)) {
      for (let attempt = 0; attempt < 4; attempt++) {
        const read: Read = await store.s3Read(null, id, "", true);
        if (!read.room) break;
        const g = open(read, id, at, true);
        advance(g, Math.max(at, g.at), rand);
        const kept = g.rooms[id].until > g.at;
        const all = close(read, g, id, true, {
          deliveries: read.room.state.deliveries,
        });
        // 방송 중인 방이면 아직 보여 주지 않은 알림을 남겨 둔다.
        if (kept) {
          all.seen = [];
          all.news.push(
            ...g.rooms[id].notices.slice(read.notices.length).map((text) => ({
              room: id,
              text,
            })),
          );
        } else all.room.state.play.results = [];
        if (await store.s3Write(all) !== "retry") break;
      }
    }
  }
}

// 운영자 화면(관리자 키 확인은 handler). 미리보기는 저장하지 않는다. 추첨은 최종 순위에서 한 번뿐이다.
export async function admin(
  store: Store,
  b: Record<string, any>,
  at: number,
  rand: () => number,
) {
  if (at < START) {
    throw v.fail(409, "시즌3은 2027년 1월 1일에 시작해요.");
  }
  await tick(store, at, rand, true);
  const view = async () => {
    const [board, all] = await Promise.all([
      store.s3Board(at, END),
      store.s3Admin(),
    ]);
    return { ...all, final: board.final, at };
  };
  if (b.action === "view") return await view();
  if (b.action === "adjust") {
    const note = typeof b.note === "string" ? b.note.trim() : "";
    if (
      typeof b.room !== "string" || !/^[0-9a-f]{64}$/.test(b.room) ||
      ![b.before, b.after].every((n) =>
        Number.isSafeInteger(n) && Math.abs(n) <= 100000
      ) || b.before === b.after || !note || note.length > 100
    ) throw v.fail(400, "방과 새 구슬 수, 고치는 까닭을 확인해 주세요.");
    const saved = await store.s3SetBalls(b.room, b.before, b.after, note, at);
    if (saved === "drawn") {
      throw v.fail(409, "추첨이 끝나서 구슬 수를 고칠 수 없어요.");
    }
    if (saved !== "ok") {
      throw v.fail(409, "그사이 구슬 수가 바뀌었어요. 다시 확인해 주세요.");
    }
    return await view();
  }
  if (b.action === "preview") {
    const board = await store.s3Board(at, END);
    return {
      preview: true,
      final: board.final,
      rooms: board.rooms,
      winner: pickRoom(board.rooms, rand),
    };
  }
  if (b.action === "draw") {
    const board = await store.s3Board(at, END);
    const { winner: done } = await store.s3Admin();
    if (done) throw v.fail(409, `이미 추첨했어요. 우승은 ${done} 방이에요.`);
    if (!board.final) {
      throw v.fail(409, "마지막 폭탄 판정이 끝난 뒤에 추첨할 수 있어요.");
    }
    const winner = pickRoom(board.rooms, rand);
    if (!winner) throw v.fail(409, "구슬이 1개 이상인 방이 없어요.");
    const saved = await store.s3Draw(winner, board.rooms, at, END);
    if (saved !== "ok") {
      throw v.fail(409, "현황이 바뀌었어요. 다시 확인해 주세요.");
    }
    return { preview: false, final: true, rooms: board.rooms, winner };
  }
  throw v.fail(400, "모르는 요청이에요.");
}
