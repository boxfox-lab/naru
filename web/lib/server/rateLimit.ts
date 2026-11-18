import type {NextApiRequest} from "next";

/**
 * 호출 빈도를 묶는다 — **우리 서버가 남의 서버를 대신 두드리는 자리**에 쓴다.
 *
 * 관측 라우트는 요청 하나가 우리 배포 호스트의 IP 로 매체에 나가는 요청이 된다
 * (`retryObserve` 가 최대 3회). 그 IP 는 지급 경로가 쓰는 IP 와 같다 — TikTok 은
 * `lib/observe/tiktok.ts` 머리말대로 IP 를 타서, 한 번 WAF 챌린지가 걸리면
 * `parseTikTokDetail` 이 계속 `no page data` 를 돌려주고 `/api/payout` 이 멀쩡한
 * 게시물에까지 `unavailable` 을 낸다. 글은 올라가 있는데 대금이 안 나가는 상태다.
 * 텔레그램·네이버도 같은 방식으로 429 를 부를 수 있다.
 *
 * ⚠️ **한 프로세스 안에서만 유효하다** (`locks.ts` 와 같은 한계). PM2 를 cluster
 * 로 띄우면 프로세스 수만큼 곱해진다. 그래도 상한이 없는 것과는 다르다 —
 * 여기서 막는 건 "무한정" 이지 "정확히 N회" 가 아니다.
 */

interface Window {
  /** 이 창이 끝나는 시각(ms) */
  until: number;
  used: number;
}

const windows = new Map<string, Window>();

/**
 * 표가 무한정 자라지 않게 묶는다.
 *
 * ⚠️ 키는 요청이 만든다 (세션 id·IP). 상한이 없으면 IP 를 바꿔 가며 부르는 것만으로
 * 메모리가 끝없이 자란다 — 막으려던 것과 같은 종류의 문제가 된다.
 */
const MAX_KEYS = 10_000;

/** 지난 창을 버린다. 표가 상한에 닿았을 때만 돈다 */
function sweep(now: number): void {
  for (const [key, w] of windows) if (w.until <= now) windows.delete(key);
  /* 전부 살아 있으면 더 받지 않는다 — 오래된 것부터 버려서 자리를 낸다 */
  if (windows.size >= MAX_KEYS) {
    const drop = windows.size - MAX_KEYS + 1;
    let n = 0;
    for (const key of windows.keys()) {
      windows.delete(key);
      if (++n >= drop) break;
    }
  }
}

/**
 * 이 키가 이번 창에서 한 번 더 부를 수 있는가. 부를 수 있으면 세고 true.
 *
 * 넘겼으면 `retryAfter`(초)를 같이 준다 — 화면이 "얼마 뒤에 다시" 를 말할 수 있다.
 */
export function allow(
  key: string,
  limit: number,
  windowMs: number,
): {ok: true} | {ok: false; retryAfter: number} {
  const now = Date.now();
  if (windows.size >= MAX_KEYS) sweep(now);

  const found = windows.get(key);
  if (!found || found.until <= now) {
    windows.set(key, {until: now + windowMs, used: 1});
    return {ok: true};
  }
  if (found.used >= limit) {
    return {ok: false, retryAfter: Math.max(1, Math.ceil((found.until - now) / 1000))};
  }
  found.used += 1;
  return {ok: true};
}

/**
 * 요청을 부른 쪽을 가리키는 값.
 *
 * ⚠️ **`x-forwarded-for` 는 부르는 쪽이 적을 수 있다.** 앞단 프록시가 덧붙이므로
 * **마지막** 값이 우리에게 가장 가까운 홉이다 — 첫 값을 쓰면 헤더를 지어내는 것만으로
 * 키가 무한히 갈린다. 프록시가 없으면 소켓 주소를 쓴다.
 */
export function clientKey(req: NextApiRequest): string {
  const raw = req.headers["x-forwarded-for"];
  const chain = (Array.isArray(raw) ? raw.join(",") : (raw ?? ""))
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
  const hop = chain[chain.length - 1] ?? req.socket?.remoteAddress ?? "unknown";
  /*
   * narupay.com 은 Cloudflare 뒤에 있다 — 마지막 홉은 사람이 아니라 Cloudflare 엣지라서 수천 명이 IP 몇십 개로 뭉친다
   * (2026-11-16 파밍 4,662건이 엣지 161개로 찍혔다). 마지막 홉이 Cloudflare 일 때만 `cf-connecting-ip` 를 믿는다 —
   * 원 서버로 바로 들어오는 요청은 그 헤더를 지어낼 수 있다.
   */
  if (isCloudflare(hop)) {
    const cf = req.headers["cf-connecting-ip"];
    const real = (Array.isArray(cf) ? cf[0] : cf)?.trim();
    if (real) return real;
  }
  return hop;
}

/* https://www.cloudflare.com/ips-v4 · ips-v6 (2026-11-18). 바뀌면 여기를 고친다 */
const CF_V4 = [
  "173.245.48.0/20", "103.21.244.0/22", "103.22.200.0/22", "103.31.4.0/22", "141.101.64.0/18",
  "108.162.192.0/18", "190.93.240.0/20", "188.114.96.0/20", "197.234.240.0/22", "198.41.128.0/17",
  "162.158.0.0/15", "104.16.0.0/13", "104.24.0.0/14", "172.64.0.0/13", "131.0.72.0/22",
].map((cidr) => {
  const [ip, bits] = cidr.split("/");
  return {base: v4ToInt(ip), mask: Number(bits) === 0 ? 0 : (~0 << (32 - Number(bits))) >>> 0};
});
/* 모두 /32 이상의 접두사라 앞 두 그룹(/32)으로 가르고, /29 하나만 따로 본다 */
const CF_V6_32 = ["2400:cb00", "2606:4700", "2803:f800", "2405:b500", "2405:8100", "2c0f:f248"];

function v4ToInt(ip: string): number {
  return ip.split(".").reduce((n, p) => ((n << 8) | Number(p)) >>> 0, 0);
}

export function isCloudflare(ip: string): boolean {
  const v4 = ip.startsWith("::ffff:") ? ip.slice(7) : ip;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(v4)) {
    const n = v4ToInt(v4);
    return CF_V4.some(({base, mask}) => (n & mask) >>> 0 === (base & mask) >>> 0);
  }
  const groups = ip.toLowerCase().split(":");
  if (groups.length < 3) return false;
  const head = `${groups[0]}:${groups[1]}`;
  if (CF_V6_32.includes(head)) return true;
  /* 2a06:98c0::/29 — 둘째 그룹의 위 13비트 */
  return groups[0] === "2a06" && (parseInt(groups[1] || "0", 16) & 0xfff8) === 0x98c0;
}
