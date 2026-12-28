import * as v from "./lib.ts";
import {
  advance,
  COMMAND,
  current,
  DAY,
  draw,
  END,
  fresh,
  type Game,
  plan,
  play,
  presence,
  register,
  standings,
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
  // 기기 교체 때도 같은 회원의 방. 회원 연결을 확인하지 못하면 새 방을 만들지 않는다.
  const members = await store.memberDevices([device]);
  const member = members?.find((m: { device: string }) => m.device === device)
    ?.member;
  if (!member) throw v.fail(403, "먼치킨 회원 연결을 확인해 주세요.");
  const salt = await store.ipSalt();
  const id = await v.sha256hex([salt, "s3-room", member].join(":"));
  const user = pulse
    ? ""
    : await v.sha256hex([salt, "s3-user", p.user].join(":"));
  const receipt = pulse ? null : await v.sha256hex(id + ":" + p.event);
  // 수신 전 연결이 끊겼을 때만 같은 기기·같은 전송의 첫 답을 복원한다.
  const delivery = p.delivery
    ? await v.sha256hex([id, device, receipt, p.delivery].join(":"))
    : null;
  for (let attempt = 0; attempt < 8; attempt++) {
    const { version, state, count, duplicate } = await store.s3Read(receipt);
    if (duplicate && !delivery) return { duplicate: true };
    if (delivery) {
      const cached = (duplicate ? (await store.s3Read(null)).state : state)
        ?.deliveries?.[delivery];
      if (cached?.until > at) return cached.result;
    }
    if (duplicate) return { duplicate: true };
    const g: Game = state ?? fresh();
    // 첫 참가 이전의 빈 날짜에는 폭탄을 쌓지 않는다.
    if (!state) {
      g.at = at;
      g.count = count;
    }
    if (!g.rooms[id] && !join) {
      if (pulse) return { joined: false };
      const saved = await store.s3Write(version, receipt, state, standings(g));
      if (saved === "retry") continue;
      if (saved === "duplicate") return { duplicate: true };
      if (saved !== "ok") break;
      return {
        joined: false,
        answer: { text: "DJ가 !시즌3참가로 먼저 참가해 주세요." },
      };
    }
    advance(g, Math.max(at, g.at), rand);
    if (g.at < END && count !== g.count) plan(g, count, rand);
    if (join && !g.rooms[id]) {
      if (g.at >= END) throw v.fail(409, "시즌3 참여가 끝났어요.");
      if (
        Object.values(g.rooms).some((r) =>
          r.name.toLowerCase() === p.name!.toLowerCase()
        )
      ) throw v.fail(409, "이미 참가한 이름이에요. 다른 이름을 골라 주세요.");
      register(g, id, p.name!);
    }
    presence(g, id, g.at + 30000, rand);
    const answer = pulse ? null : join
      ? {
        text: `${
          g.rooms[id].name
        } 방은 시즌3에 참가 중이에요. !세배로 시작해 보세요.`,
      }
      : play(g, id, { user, text: p.text!, dj: p.dj! }, rand);
    const result = {
      joined: true,
      answer,
      notices: g.rooms[id].notices.splice(0),
      vote: current(g, id),
      results: g.rooms[id].results.splice(0),
      balls: g.rooms[id].balls,
      at: g.at,
      final: standings(g).final,
    };
    if (g.deliveries) {
      for (
        const [key, row] of Object.entries(g.deliveries)
      ) if (row.until <= g.at) delete g.deliveries[key];
    }
    if (
      delivery && (!pulse || result.notices.length || result.results.length)
    ) {
      (g.deliveries ??= {})[delivery] = { until: g.at + 45000, result };
    }
    const saved = await store.s3Write(version, receipt, g, standings(g));
    if (saved === "duplicate") return { duplicate: true };
    if (saved === "ok") return result;
    if (saved !== "retry") break;
  }
  throw v.fail(503, "시즌3 기록이 밀렸어요. 잠시 뒤에 다시 확인해 주세요.");
}

// 공개 POST에서는 부르지 않는다. 방송이 없는 마감일에도 마지막 투표까지 반영한다.
// 일정 작업은 tick만 사용하고, 추첨은 운영자의 직접 요청이 있을 때만 한다.
export async function operate(
  store: Store,
  at: number,
  action: "tick" | "draw",
  rand: () => number,
) {
  for (let n = 0; n < 8; n++) {
    const { version, state, count } = await store.s3Read(null);
    if (!state || at < START) return null;
    const g: Game = state;
    advance(g, Math.max(g.at, at), rand);
    if (g.at < END && count !== g.count) plan(g, count, rand);
    const winner = action === "draw" ? draw(g, rand) : g.winner;
    const board = standings(g);
    if (await store.s3Write(version, null, g, board) === "ok") {
      return {
        board,
        winner,
        issued: g.issued,
        active: g.bombs.length,
        scheduled: g.schedule.length,
      };
    }
  }
  throw v.fail(503, "시즌3 현황을 갱신하지 못했어요.");
}
