/**
 * IP 당 지갑 상한 회귀 테스트 (`walletGate.ts` · `rateLimit.ts` 의 `clientKey`, 2026-11-18).
 *
 * 2026-11-16 파밍(새 지갑 1,174개 · 3시간)으로 어테스터 가스가 바닥났다. 여기서 지키는 것:
 *   - Cloudflare 뒤에서는 엣지 IP 가 아니라 `cf-connecting-ip` 로 센다 (엣지로 세면 수천 명이 한 IP 가 된다)
 *   - Cloudflare 가 아닌 홉이 `cf-connecting-ip` 를 지어내도 믿지 않는다
 *   - 같은 지갑은 다시 와도 자리를 더 먹지 않는다 · 넷째 지갑은 막힌다 · IPv6 는 /64 로 묶는다
 *
 * `INDEXER_URL` 을 비워 메모리 저장소로 돈다.
 *
 *   pnpm check
 */
import type {NextApiRequest} from "next";

delete process.env.INDEXER_URL;
const {clientKey, isCloudflare} = await import("../lib/server/rateLimit");
const {admitWallet, ipBucket} = await import("../lib/server/walletGate");

let fail = 0;
const ok = (label: string, cond: boolean, extra = "") => {
  console.log(`  ${cond ? "✓" : "✗"} ${label}${extra ? "  " + extra : ""}`);
  if (!cond) fail++;
};

const req = (headers: Record<string, string>, remote = "127.0.0.1") =>
  ({headers, socket: {remoteAddress: remote}}) as unknown as NextApiRequest;

console.log("Cloudflare 대역");
ok("172.68.34.244 (파밍 때 찍힌 엣지)", isCloudflare("172.68.34.244"));
ok("104.22.193.161", isCloudflare("104.22.193.161"));
ok("162.158.108.57", isCloudflare("162.158.108.57"));
ok("2a06:98c7::1 (/29 안)", isCloudflare("2a06:98c7::1"));
ok("2a06:98c8::1 (/29 밖)", !isCloudflare("2a06:98c8::1"));
ok("8.8.8.8 아님", !isCloudflare("8.8.8.8"));
ok("2001:db8::1 아님", !isCloudflare("2001:db8::1"));

console.log("clientKey");
ok(
  "엣지 뒤면 cf-connecting-ip",
  clientKey(req({"x-forwarded-for": "1.2.3.4, 172.68.34.244", "cf-connecting-ip": "1.2.3.4"})) === "1.2.3.4",
);
ok(
  "엣지가 아닌 홉의 cf-connecting-ip 는 무시",
  clientKey(req({"x-forwarded-for": "9.9.9.9, 5.6.7.8", "cf-connecting-ip": "1.2.3.4"})) === "5.6.7.8",
);
ok("헤더가 없으면 소켓 주소", clientKey(req({}, "10.0.0.7")) === "10.0.0.7");

console.log("ipBucket");
ok("IPv4 그대로", ipBucket("1.2.3.4") === "1.2.3.4");
ok("IPv6 는 /64", ipBucket("2001:db8:aa:bb:1:2:3:4") === "2001:db8:aa:bb::/64");
ok("줄임표도 /64", ipBucket("2001:db8::5") === "2001:db8:0:0::/64");
ok("같은 /64 는 같은 칸", ipBucket("2001:db8:aa:bb::1") === ipBucket("2001:db8:aa:bb:ffff::2"));

console.log("admitWallet (하루 3개)");
const from = (ip: string) => req({"x-forwarded-for": `${ip}, 172.68.34.244`, "cf-connecting-ip": ip});
const now = Date.UTC(2026, 10, 16, 0, 0);
const w = (n: number) => `0x${n.toString(16).padStart(40, "0")}`;
for (let i = 1; i <= 3; i++) ok(`지갑 ${i} 통과`, (await admitWallet(from("1.2.3.4"), w(i), now)).ok);
ok("같은 지갑은 다시 와도 통과", (await admitWallet(from("1.2.3.4"), w(2).toUpperCase().replace("0X", "0x"), now)).ok);
const fourth = await admitWallet(from("1.2.3.4"), w(4), now);
ok("넷째 지갑은 막힌다", !fourth.ok && fourth.code === "ip_wallet_limit");
ok("다른 IP 는 따로 센다", (await admitWallet(from("5.6.7.8"), w(4), now)).ok);
ok("다음 날(KST)이면 다시 열린다", (await admitWallet(from("1.2.3.4"), w(4), now + 86_400_000)).ok);

console.log("admitWallet (IPv6 /48 에 10개)");
ok("/48 묶음", ipBucket("2606:54c1:1:14ed::1", 48) === "2606:54c1:1::/48");
let passed = 0;
for (let i = 0; i < 6; i++) {
  /* 파밍처럼 /64 를 바꿔 가며 칸마다 3개씩 */
  for (let j = 0; j < 3; j++) {
    const r = await admitWallet(from(`2606:54c1:1:${(0x100 + i).toString(16)}::${j + 1}`), w(1000 + i * 3 + j), now);
    if (r.ok) passed++;
  }
}
ok("/64 를 바꿔도 /48 에서 10개까지만", passed === 10, `${passed}개`);
ok("다른 /48 은 따로 센다", (await admitWallet(from("2606:54c1:2:1::1"), w(2000), now)).ok);

if (fail > 0) {
  console.error(`\n${fail}건 실패`);
  process.exit(1);
}
console.log("\n전부 통과");
process.exit(0);
