/**
 * 실체인 · 운영 서버 관통 QA — GIWA Sepolia 에 진짜 시즌을 열고, 운영 사이트의 API 로 미션을 하나씩 해서 받기까지.
 *
 * 포크 QA(`qaMissionsFork.mts`)가 서버 코드를 포크에서 돌린다면, 이건 **배포된 그대로**를 본다 — Jenkins 가 넣은
 * 비밀(퀴즈 · 세션), 색인기, 공개 RPC, 쿠키까지.
 *
 *   cd web && eval "$(../script/env-keychain.sh)"   # 광고주 키(0xaCAc, 12-01 이관) — 키체인(DEPLOY.md 「키」) && \
 *   NEXT_PUBLIC_ESCROW_ADDRESS=0xD8D6c2cc3c9F85D902DdAaefa30597C87D0f6251 npx tsx tools/qaLive.mts
 *
 * - 광고주 · 참여자는 매번 새 지갑이다. 가스는 배포 키(`PRIVATE_KEY`)가 조금씩 보낸다. NPT 는 누구나 발행한다
 * - 시즌 제목은 "[QA] 자동 점검" 이고 **마감이 약 1시간 뒤**다 — 랜딩은 마감 전 캠페인만 보이므로 공개 노출이 짧다.
 *   마감 뒤에도 유예 기간 안에는 적립 · 받기가 된다
 * - 판정 근거가 사람인 것(X 글 · 디스코드 · 텔레그램 · 휴대폰)은 여기서 못 본다
 */
import {createPublicClient, createWalletClient, http, parseAbi, parseUnits, formatUnits, type Address, type Hex} from "viem";
import {generatePrivateKey, privateKeyToAccount, type PrivateKeyAccount} from "viem/accounts";

const SITE = (process.env.QA_SITE ?? "https://naru.compounding.co.kr").replace(/\/$/, "");
const RPC = "https://sepolia-rpc.giwa.io";
const NPT = "0x00B127084a80E4762037ACdc17ccC61F6E075b7B" as Address;
const chain = {id: 91342, name: "giwa-sepolia", nativeCurrency: {name: "ETH", symbol: "ETH", decimals: 18}, rpcUrls: {default: {http: [RPC]}}} as const;
const pub = createPublicClient({chain, transport: http(RPC, {retryCount: 6, retryDelay: 600})});

let pass = 0, failN = 0;
const check = (name: string, ok: boolean, extra = "") => {
  console.log(`${ok ? "✅" : "❌"} ${name}${extra ? " — " + extra : ""}`);
  ok ? pass++ : failN++;
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* ── 지갑 ── */
const funder = privateKeyToAccount(process.env.PRIVATE_KEY as Hex);
const brand = privateKeyToAccount(generatePrivateKey());
const P = privateKeyToAccount(generatePrivateKey());
const P2 = privateKeyToAccount(generatePrivateKey());
console.log(`brand ${brand.address} · participant ${P.address} · stranger ${P2.address}`);
/* 테스트넷 버리는 지갑이다. 실패했을 때 이어서 확인할 수 있게 남긴다 (출력하지 않는다) */
if (process.env.QA_KEYS_OUT) (await import("node:fs")).writeFileSync(process.env.QA_KEYS_OUT, JSON.stringify({brand: brand.address, P: P.address, P2: P2.address}));

const wallet = (a: PrivateKeyAccount) => createWalletClient({account: a, chain, transport: http(RPC, {retryCount: 6, retryDelay: 600})});
const erc20 = parseAbi(["function mint(address,uint256)", "function transfer(address,uint256) returns (bool)", "function balanceOf(address) view returns (uint256)"]);
const wait = (hash: Hex) => pub.waitForTransactionReceipt({hash, pollingInterval: 2_000, timeout: 180_000});

/*
 * 가스는 아주 조금만 — 실측(2026-10-11) 광고주 한 번 0.0000022 ETH · 참여자 0.0000001 ETH. 남은 건 끝에 돌려보낸다.
 * ⚠️ 전에 0.0002 씩 보내고 키를 버려서 배포 키 가스를 다 썼다. 배포 키 가스는 얼마 없다 (CLAUDE.md).
 */
const GAS = {brand: parseUnits("0.00001", 18), participant: parseUnits("0.000002", 18)};
await wait(await wallet(funder).sendTransaction({to: brand.address, value: GAS.brand}));
await wait(await wallet(funder).sendTransaction({to: P.address, value: GAS.participant}));
await wait(await wallet(brand).writeContract({address: NPT, abi: erc20, functionName: "mint", args: [brand.address, parseUnits("1000", 18)]}));
await wait(await wallet(P).writeContract({address: NPT, abi: erc20, functionName: "mint", args: [P.address, parseUnits("10", 18)]}));
check("지갑 준비 (가스 · NPT)", true);

/* ── 운영 사이트 세션 (지갑 서명 로그인) ── */
class Jar {
  cookies = new Map<string, string>();
  take(res: Response) {
    for (const c of res.headers.getSetCookie?.() ?? []) {
      const [kv] = c.split(";");
      const i = kv.indexOf("=");
      this.cookies.set(kv.slice(0, i), kv.slice(i + 1));
    }
  }
  header() {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
  }
}
async function api(jar: Jar, path: string, body?: unknown) {
  const res = await fetch(`${SITE}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: {cookie: jar.header(), ...(body === undefined ? {} : {"content-type": "application/json"})},
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "manual",
  });
  jar.take(res);
  const text = await res.text();
  try {
    return {http: res.status, ...JSON.parse(text)};
  } catch {
    return {http: res.status, raw: text.slice(0, 200)};
  }
}
const {loginMessage} = await import("../lib/identity/signedMessages");
async function login(a: PrivateKeyAccount): Promise<Jar> {
  const jar = new Jar();
  const {nonce} = await api(jar, "/api/session/nonce");
  const signature = await a.signMessage({message: loginMessage(nonce)});
  const r = await api(jar, "/api/session", {address: a.address, signature, nonce});
  check(`로그인 ${a.address.slice(0, 8)}`, r.http === 200 && jar.cookies.has("naru_session"), String(r.http));
  return jar;
}
const brandJar = await login(brand);
const pJar = await login(P);
const p2Jar = await login(P2);

/* ── 시즌 — 화면과 같은 카탈로그 경로 ── */
const lock = await api(brandJar, "/api/mission/quiz-lock", {answers: ["GIWA", "에스크로"]});
check("퀴즈 답 잠그기 (운영 비밀)", lock.status === "ok" && /^0x[0-9a-f]{64}$/.test(lock.answerHash ?? ""), lock.code ?? "");
const now = Number((await pub.getBlock()).timestamp);
const ONE = parseUnits("1", 18);
const drafts: any[] = [
  {template: "join", reward: 1, slots: 3},
  {template: "onchain_tx", reward: 2, slots: 3, perPerson: 1, to: NPT, since: now - 60, chain: 91342, event: "Transfer(address,address,uint256)", spendToken: NPT, spendRaw: "3", spendLabel: "3 wei NPT"},
  {template: "hold", reward: 3, slots: 3, chain: 91342, token: NPT, minRaw: (5n * ONE).toString(), label: "5 NPT"},
  {template: "quiz", reward: 4, slots: 3, questions: ["체인은?", "돈은 어디에?"], answerHash: lock.answerHash},
  {template: "manual", reward: 5, slots: 3, perPerson: 1, task: "QA 제출"},
];
const {seasonCampaign, seasonProblem} = await import("../lib/core/catalog");
const {ko} = await import("../lib/i18n/ko");
const season: any = seasonCampaign({brand: "QA", title: "[QA] 자동 점검 — 참여 불가", token: {symbol: "NPT", address: NPT, decimals: 18}, days: 7, minFollowers: 0, drafts, copy: ko.project.admin.rule});
check("카탈로그 검사", seasonProblem(season, drafts) === null, String(seasonProblem(season, drafts)));
/* 공개 노출을 줄인다 — 약 1시간 뒤 마감. 자격 조건 없음(X 연결 없이 참여) */
season.deadlineDays = 0.05;
season.eligibility = {minTemp: 0, minFollowers: 0, category: "", platform: ""};
season.status = "active";

const bw = wallet(brand);
const provider = {
  async request({method, params}: {method: string; params?: unknown[]}) {
    if (method === "eth_call") { const [c] = params as [{to: Hex; data: Hex}]; return (await pub.call({to: c.to, data: c.data})).data ?? "0x"; }
    if (method === "eth_sendTransaction") { const [t] = params as [{to: Hex; data: Hex}]; return bw.sendTransaction({to: t.to, data: t.data}); }
    if (method === "eth_getTransactionReceipt") { try { const r = await pub.getTransactionReceipt({hash: (params as [Hex])[0]}); return {status: r.status === "success" ? "0x1" : "0x0"}; } catch { return null; } }
    if (method === "eth_chainId") return "0x164ce";
    if (method === "eth_accounts" || method === "eth_requestAccounts") return [brand.address];
    throw new Error(method);
  },
};
const {fundCampaign, publishCampaignMeta} = await import("../lib/chain/fund");
const funded = await fundCampaign(provider as any, brand.address, season);
check("예치 (실체인 v2)", !!funded.onChain && (funded.onchainId ?? 0) >= 1_000_000, `#${funded.onchainId} ${funded.error ?? ""}`);
const cid = funded.onchainId!;
const meta = await publishCampaignMeta(provider as any, brand.address, season, cid, 18);
check("미션 메타 발급", !meta.error, meta.error ?? "");

/*
 * ── 참여자 미션 ── 실제로는 프로젝트가 시즌을 열고 공유한 뒤에 사람이 온다. 색인기가 새 시즌을 한 번 찍을 만큼(45초) 기다린다.
 * (예치 직후 바로 몰리는 경우는 따로 막아 뒀다 — 빈 메타를 들고 있지 않고, 빠진 참여 보상은 다음 청구에서 메운다)
 */
await sleep(45_000);
let r = await api(pJar, "/api/join", {campaignId: cid});
check("참여", ["joined", "already"].includes(r.status), JSON.stringify(r).slice(0, 160));
const joinRewardNow = (r.rewardTx ?? []).length === 1;

const pw = wallet(P);
const spend3 = await pw.writeContract({address: NPT, abi: erc20, functionName: "transfer", args: [P2.address, 3n]});
await wait(spend3);
const ethTx = await pw.sendTransaction({to: P2.address, value: 1n});
await wait(ethTx);
r = await api(pJar, "/api/mission/tx", {campaignId: cid, termId: 1, hash: ethTx});
check("tx: 대상과 무관한 tx → tx_wrong_target", r.code === "tx_wrong_target", r.code);
r = await api(pJar, "/api/mission/tx", {campaignId: cid, termId: 1, hash: spend3});
check("tx: Transfer 이벤트 + 3 wei → 적립", r.status === "paid", `${r.status} ${r.code ?? ""}`);
r = await api(pJar, "/api/mission/tx", {campaignId: cid, termId: 1, hash: spend3});
check("tx: 다시 → 상한/중복으로 막힘", r.status !== "paid", `${r.status} ${r.code ?? ""}`);
r = await api(p2Jar, "/api/mission/tx", {campaignId: cid, termId: 1, hash: spend3});
check("tx: 참여 안 한 사람 → join_first", r.code === "join_first", r.code);

r = await api(pJar, "/api/mission/hold", {campaignId: cid, termId: 2});
check("보유: 5 NPT 이상 → 적립", r.status === "paid", `${r.status} ${r.code ?? ""}`);

r = await api(pJar, "/api/mission/quiz", {campaignId: cid, termId: 3, answers: ["giwa", "몰라"]});
check("퀴즈: 오답 → quiz_wrong", r.code === "quiz_wrong", `${r.code} left=${r.left}`);
r = await api(pJar, "/api/mission/quiz", {campaignId: cid, termId: 3, answers: [" GIWA ", "에스크로"]});
check("퀴즈: 정답 → 적립 (운영 비밀로 대조)", r.status === "paid", `${r.status} ${r.code ?? ""}`);

/* 프로젝트 확인 — 제출(서명) → 목록 → 지급. 색인 서버가 새 시즌을 알 때까지(틱 30초) 기다린다 */

const {submissionMessage} = await import("../lib/core/submission");
const sub = {campaignId: cid, termId: 4, url: "https://example.com/qa-meme", note: "qa", issuedAt: Math.floor(Date.now() / 1000)};
for (let i = 0; i < 9; i++) {
  sub.issuedAt = Math.floor(Date.now() / 1000);
  r = await api(pJar, "/api/mission/submissions", {...sub, address: P.address, signature: await P.signMessage({message: submissionMessage(sub)})});
  if (r.code !== "no_campaign") break;
  await sleep(10_000);
}
check("제출: 서명 → 색인 서버 저장", r.ok === true && !!r.id, JSON.stringify(r).slice(0, 120));
r = await api(pJar, "/api/mission/submissions", {...sub, address: P.address, signature: await P2.signMessage({message: submissionMessage(sub)})});
check("제출: 남의 서명 → bad_signature", r.code === "bad_signature", r.code);
r = await api(brandJar, `/api/mission/submissions?campaign=${cid}&term=4`);
check("제출 목록에 뜬다", (r.items ?? []).some((s: any) => s.url === sub.url && s.address === P.address.toLowerCase()), `${r.items?.length}건`);
r = await api(pJar, "/api/mission/grant", {campaignId: cid, termId: 4, to: P.address, ref: sub.url});
check("지급: 참여자가 부르면 403", r.http === 403, String(r.http));
r = await api(brandJar, "/api/mission/grant", {campaignId: cid, termId: 4, to: P2.address, ref: "x"});
check("지급: 참여 안 한 사람 → grant_not_joined", r.code === "grant_not_joined", r.code);
r = await api(brandJar, "/api/mission/grant", {campaignId: cid, termId: 4, to: P.address, ref: sub.url});
check("지급: 예치 지갑 → 적립", r.status === "paid", `${r.status} ${r.code ?? ""}`);

/* ── 진행 조회 — 행동 직후(체인) 와 색인기 경로가 같은가 ── */
const expectRaw = (1n + 2n + 3n + 4n + 5n) * ONE;
/*
 * 화면처럼 방금 한 항목에 초점을 준다 — 마지막 행동은 프로젝트 확인 지급(항목 4). 나머지는 색인기 · 체인 중 큰 값.
 * 행동 직후 읽기는 뒤처진 노드에 걸릴 수 있다 — 화면처럼 몇 초 안에 맞춰지는지 본다
 */
let fresh: any = null;
for (let i = 0; i < 5; i++) {
  await sleep(3_000);
  fresh = await api(pJar, `/api/mission/status?c=${cid}&fresh=1&fc=${cid}&ft=4`);
  if (fresh.claimable?.[0]?.raw === expectRaw.toString() && fresh.campaigns?.[cid]?.claimed[4] === 1) break;
}
const fc = fresh.campaigns?.[cid];
check("참여 보상 적립 (그 자리에서 또는 다음 청구에서 메움)", joinRewardNow || fc?.claimed[0] === 1, joinRewardNow ? "그 자리에서" : "메움");
check("진행(행동 직후): 참여 · 방금 받은 항목 1건 (체인)", fc?.joined === true && fc.claimed[4] === 1, JSON.stringify(fc?.claimed));
check("진행(체인): 받을 잔고 15 NPT", fresh.claimable?.[0]?.raw === expectRaw.toString(), fresh.claimable?.[0]?.raw);
let idx: any = null;
for (let i = 0; i < 12; i++) {
  await sleep(10_000);
  idx = await api(pJar, `/api/mission/status?c=${cid}&p=qa-${i}`);
  if (idx.claimable?.[0]?.raw === expectRaw.toString() && [0, 1, 2, 3, 4].every((t) => idx.campaigns?.[cid]?.claimed[t] === 1)) break;
}
check("진행(색인기): 항목별 1건씩 · 잔고 15 NPT (색인 틱 뒤)", [0, 1, 2, 3, 4].every((t) => idx?.campaigns?.[cid]?.claimed[t] === 1) && idx?.claimable?.[0]?.raw === expectRaw.toString(), `${JSON.stringify(idx?.campaigns?.[cid]?.claimed)} ${idx?.claimable?.[0]?.raw}`);
r = await api(pJar, `/api/onchain/payouts?c=${cid}&who=${P.address}`);
check("지급 내역(색인기) 5건", r.indexer === true && r.rows?.length === 5, `${r.indexer} ${r.rows?.length}`);

/* ── 받기 — 서명만, 가스는 우리 ── */
const before = await pub.readContract({address: NPT, abi: erc20, functionName: "balanceOf", args: [P.address]});
const prep = await api(pJar, `/api/claim?token=${NPT}`);
check("받기 준비", prep.status === "ready" && prep.amountRaw === expectRaw.toString(), `${prep.status} ${prep.amountRaw}`);
const td = prep.typedData;
const signature = await P.signTypedData({...td, message: {...td.message, nonce: BigInt(td.message.nonce), deadline: BigInt(td.message.deadline)}});
r = await api(pJar, "/api/claim", {token: NPT, deadline: prep.deadline, signature});
check("받기 (서명 대납)", r.status === "claimed" || !!r.txHash, `${r.status} ${r.code ?? ""}`);
/* 받은 직후 잔고 읽기도 뒤처진 노드에 걸린다 (#1000017 · #1000018 에서 0 으로 읽혔지만 체인엔 들어와 있었다) */
let after = before;
for (let i = 0; i < 8 && after - before !== expectRaw; i++) {
  await sleep(3_000);
  after = await pub.readContract({address: NPT, abi: erc20, functionName: "balanceOf", args: [P.address]});
}
check("지갑에 15 NPT 들어옴", after - before === expectRaw, formatUnits(after - before, 18));
await sleep(4_000);
r = await api(pJar, `/api/claim?token=${NPT}`);
check("받은 뒤 받을 잔고 0", r.status !== "ready" || r.amountRaw === "0", `${r.status} ${r.amountRaw ?? ""}`);

/* 남은 가스를 배포 키로 돌려보낸다 */
for (const a of [brand, P]) {
  try {
    const bal = await pub.getBalance({address: a.address});
    const keep = parseUnits("0.000001", 18);
    if (bal > keep) await wait(await wallet(a).sendTransaction({to: funder.address, value: bal - keep}));
  } catch (e) {
    console.log(`가스 회수 실패 ${a.address}: ${(e as Error).message.split("\n")[0]}`);
  }
}

console.log(`\n시즌 #${cid} · ${pass} passed · ${failN} failed`);
process.exit(failN ? 1 : 0);
