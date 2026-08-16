/**
 * 촬영 전 점검 — 배포가 지금 영상을 찍을 수 있는 상태인가.
 *
 * 영상은 한 번에 관통해야 해서, 중간에 막히면 처음부터 다시 찍는다. 막힐 수 있는
 * 자리를 미리 찔러 본다. **온체인 트랜잭션은 하나도 나가지 않는다** — 참여는 일회용
 * 주소로 시도하고, X 인증이 없어 서버가 거절하는 지점까지만 간다.
 *
 *   npx tsx tools/preflight.mts
 *   npx tsx tools/preflight.mts http://localhost:3000    # 로컬을 볼 때
 *
 * 제일 중요한 건 X 관측이다. 게스트 토큰 경로라 X 가 막으면 그날은 정산 장면을 못 찍는다
 * (`lib/observe/x.ts`). 나머지가 다 통과해도 이게 빨간색이면 촬영을 미룬다.
 */

import {generatePrivateKey, privateKeyToAccount} from "viem/accounts";
import {loginMessage} from "../lib/identity/signedMessages";
import {xLinkCode} from "../lib/identity/xLink";

const BASE = (process.argv[2] ?? "https://naru.compounding.co.kr").replace(/\/$/, "");

/** 촬영에 쓰는 캠페인. 바꾸려면 `web/RECORDING.md` 도 같이 고친다 */
const CAMPAIGN_ID = 6;

/**
 * 관측이 되는지 볼 때 쓰는 글. 오래됐고 지워질 일이 없는 공개 트윗이면 무엇이든 된다.
 * 지워지면 `postDeleted` 가 뜨는데, 그건 X 가 막힌 것과 다른 상태다 — 그때는 이 주소를 바꾼다.
 */
const PUBLIC_POST = "https://x.com/elonmusk/status/1349129669258448897";

let bad = 0;
const ok = (label: string, pass: boolean, detail = "") => {
  console.log(`  ${pass ? "✓" : "✗"} ${label}${detail ? "  " + detail : ""}`);
  if (!pass) bad++;
};

async function json(res: Response): Promise<any> {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    /* 재배포 중이면 nginx 가 HTML 을 준다. 그대로 보여줘야 원인을 안다 */
    return {__raw: text.slice(0, 120)};
  }
}

console.log(`촬영 전 점검 — ${BASE}\n`);

/* ── 1. X 를 읽을 수 있나 ─────────────────────────────────────────
 * 배포 서버의 IP 에서 되는지가 관건이다. 내 노트북에서 된다고 배포에서 되는 게 아니다.
 * ──────────────────────────────────────────────────────────────── */
console.log("1) X 관측 — 이게 죽으면 정산 장면을 못 찍는다");
{
  const res = await fetch(`${BASE}/api/observe`, {
    method: "POST",
    headers: {"content-type": "application/json"},
    body: JSON.stringify({url: PUBLIC_POST}),
  });
  const body = await json(res);
  ok("게시물을 읽는다", body.status === "ok", body.status ?? JSON.stringify(body).slice(0, 80));
  if (body.status === "ok") {
    ok("작성자를 집어낸다", !!body.observation?.authorHandle, `@${body.observation?.authorHandle}`);
  }
}

/* ── 2. 찍을 캠페인이 목록에 있나 ────────────────────────────────
 * 어테스터가 우리가 아니면 목록에서 걸러진다. 자리가 다 찼어도 못 찍는다.
 * ──────────────────────────────────────────────────────────────── */
console.log(`\n2) 캠페인 #${CAMPAIGN_ID} — 목록에 있고 자리가 남았나`);
{
  /*
   * ⚠️ **재배포 직후 첫 요청은 오래 걸린다.** 캠페인 캐시가 비어 있으면 체인을 통째로
   * 다시 읽는데(캠페인 + EAS 로그 · 10만 블록씩 끊어서), 그 사이 요청이 게이트웨이에서
   * 끊기면 여기가 빨갛게 뜬다 — 캠페인이 사라진 게 아니라 아직 안 데워진 것이다.
   * 한 번 실패하면 데워졌을 테니 다시 물어본다.
   */
  let res = await fetch(`${BASE}/api/campaigns`);
  let body = await json(res);
  if (body.chain !== true || body.error || !Array.isArray(body.campaigns)) {
    console.log("     (캐시가 비어 있었다. 데워지길 기다렸다가 다시 묻는다)");
    await new Promise((r) => setTimeout(r, 15_000));
    res = await fetch(`${BASE}/api/campaigns`);
    body = await json(res);
  }
  const c = (body.campaigns ?? []).find((x: any) => x.onchainId === CAMPAIGN_ID);
  ok("체인을 읽었다", body.chain === true && !body.error, body.error ?? "");
  ok("캠페인이 있다", !!c, c?.title ?? "");
  if (c) {
    ok("우리 어테스터다", !c.foreignAttestor);
    ok("제목이 공개돼 있다", !c.metaMissing);
    ok("모집 중이다", c.status === "active", c.status);
    const left = c.seats - (c.joined ?? 0);
    ok("자리가 남았다", left > 0, `${left}/${c.seats}`);
    const post = (c.terms ?? []).find((t: any) => t.kind === "post");
    ok("게시 항목이 있다", !!post, post ? `${post.unitPrice.toLocaleString()} ${c.token}` : "");
    ok(
      "자동 검수다 (광고주를 기다리지 않는다)",
      post ? post.requirePreApproval === false : false,
    );
    ok("남은 예산이 있다", c.funded - c.released >= (post?.unitPrice ?? 0),
      `${(c.funded - c.released).toLocaleString()} ${c.token}`);
    console.log(`     조건: ${c.eligibility.platform} · 팔로워 ${c.eligibility.minFollowers}+`);
  }
}

/* ── 3. 로그인 사슬 ──────────────────────────────────────────────
 * nonce → 서명 → 세션. 일회용 주소를 만들어 쓴다.
 * ──────────────────────────────────────────────────────────────── */
console.log("\n3) 로그인 — nonce · 서명 · 세션");
const acct = privateKeyToAccount(generatePrivateKey());
let jar = "";
{
  const r1 = await fetch(`${BASE}/api/session/nonce`);
  jar = (r1.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");
  const {nonce} = await json(r1);
  ok("nonce 를 준다", typeof nonce === "string" && nonce.length > 0);

  const signature = await acct.signMessage({message: loginMessage(nonce)});
  const r2 = await fetch(`${BASE}/api/session`, {
    method: "POST",
    headers: {"content-type": "application/json", cookie: jar},
    body: JSON.stringify({address: acct.address, signature, nonce}),
  });
  const b2 = await json(r2);
  const set = (r2.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");
  if (set) jar = set;
  ok("서명으로 세션이 열린다", b2.session?.address?.toLowerCase() === acct.address.toLowerCase());

  const r3 = await fetch(`${BASE}/api/session`, {headers: {cookie: jar}});
  const b3 = await json(r3);
  ok("세션을 다시 읽는다", !!b3.session);
  /*
   * `persistent: false` 면 배포에 SESSION_SECRET 이 없다는 뜻이다. 그러면 서버가
   * 재시작할 때마다 로그인이 풀린다 — 촬영 중에 그러면 처음부터 다시 찍는다.
   */
  ok("세션이 재시작을 견딘다 (SESSION_SECRET)", b3.persistent === true);
}

/* ── 4. 자격 판정이 확인 안 된 값을 거절하나 ─────────────────────
 * 이 주소는 X 를 인증한 적이 없다. 여기서 통과하면 그게 사고다.
 * ──────────────────────────────────────────────────────────────── */
console.log("\n4) 자격 판정 — 확인 못 한 값은 거절해야 한다");
{
  const res = await fetch(`${BASE}/api/join`, {
    method: "POST",
    headers: {"content-type": "application/json", cookie: jar},
    body: JSON.stringify({campaignId: CAMPAIGN_ID}),
  });
  const body = await json(res);
  ok("X 인증 없이는 참여를 거절한다", body.status === "unverifiable",
    body.status ?? JSON.stringify(body).slice(0, 80));
  ok("어테스터가 살아 있다", body.code !== "attestor_disabled");
}

console.log(`\n${bad === 0 ? "찍어도 된다" : `막히는 곳 ${bad}군데 — 고치고 다시 돌린다`}`);
console.log(
  "\n※ 여기서 확인하지 못하는 것: X 인증 → 참여 → 게시 → 정산.\n" +
    "  실제 X 계정으로 글을 올려야만 지나갈 수 있어서, 그건 리허설로 확인한다\n" +
    `  (web/RECORDING.md §리허설). 참고로 위 일회용 주소의 인증 코드는 ${xLinkCode(acct.address)} 다.`,
);

process.exit(bad === 0 ? 0 : 1);
