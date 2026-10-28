/**
 * 에스크로 v2 를 GIWA 포크에서 관통시킨다 — 배포된 v2 · 실제 EAS · **실제 서버 코드**
 * (`lib/server/attestor` · `lib/chain/fund` · `lib/chain/onchain`). 키가 필요 없다:
 * 어테스터는 새로 만들고, v2 소유자를 impersonate 해서 믿는 어테스터로 올린다.
 *
 *   anvil --fork-url https://sepolia-rpc.giwa.io --port 8547 --silent &
 *   cd web && npx tsx tools/qaV2Fork.mts
 *
 * 참여 · 적립 · 같은 일 중복 · 1인 상한 · 초대 무제한 · 예산 소진 · 받기(서명 대납 · 위조 · 재사용 · 다른 주소)
 * · 마감 뒤 적립 차단 · 회수 = 예치 − 적립 · 회수 뒤 받기(기한 없음). 포크 시간을 앞으로 돌리므로 매번 anvil 을 새로 띄운다.
 */
import {createTestClient, createPublicClient, createWalletClient, http, parseAbi, parseUnits, formatUnits, type Hex, type Address} from "viem";
import {generatePrivateKey, privateKeyToAccount} from "viem/accounts";

const RPC = "http://127.0.0.1:8547";
const V1 = "0xD8D6c2cc3c9F85D902DdAaefa30597C87D0f6251";
const V2 = "0x431333FF1FacB1224b30d13155FAc87Adf468Aa0" as Address;
const NPT = "0x00B127084a80E4762037ACdc17ccC61F6E075b7B" as Address;
const OWNER = "0x27FcceD6B858ACD6d620D72a546C66623cA9755E" as Address;

const brandKey = generatePrivateKey();
const brand = privateKeyToAccount(brandKey);
const keys = {A: generatePrivateKey(), B: generatePrivateKey(), C: generatePrivateKey()};
const A = privateKeyToAccount(keys.A), B = privateKeyToAccount(keys.B), C = privateKeyToAccount(keys.C);
const D = privateKeyToAccount(generatePrivateKey());

Object.assign(process.env, {
  NEXT_PUBLIC_GIWA_RPC: RPC,
  NEXT_PUBLIC_ESCROW_ADDRESS: V1,
  SOCIAL_SCHEMA_UID: "0xf0ca456e54eaa1c6ed15c2b6967fa5a60c1c47d1718532bfc20f46fc489591df",
  CREDENTIAL_SCHEMA_UID: "0x5ff3603d2f569ee5324167478fe051361d1b41d64468c580530777098abcabab",
  INDEXER_URL: "",
});
const attKey = generatePrivateKey();
const attAcc = privateKeyToAccount(attKey);
process.env.ATTESTOR_PRIVATE_KEY = attKey;
process.env.NEXT_PUBLIC_ATTESTOR_ADDRESS = attAcc.address;

const chain = {id: 91342, name: "fork", nativeCurrency: {name: "E", symbol: "E", decimals: 18}, rpcUrls: {default: {http: [RPC]}}} as const;
const test = createTestClient({chain, mode: "anvil", transport: http(RPC)});
const pub = createPublicClient({chain, transport: http(RPC)});

let pass = 0, failN = 0;
function check(name: string, ok: boolean, extra = "") {
  console.log(`${ok ? "✅" : "❌"} ${name}${extra ? " — " + extra : ""}`);
  ok ? pass++ : failN++;
}
async function expectThrow(name: string, fn: () => Promise<unknown>, code: string) {
  try {
    await fn();
    check(name, false, "did not throw");
  } catch (e) {
    const m = (e as Error).message;
    check(name, m.includes(code), m.includes(code) ? code : m.slice(0, 200));
  }
}

for (const a of [attAcc.address, brand.address, A.address, B.address, C.address, OWNER]) await test.setBalance({address: a, value: parseUnits("10", 18)});
await test.impersonateAccount({address: OWNER});
const ownerW = createWalletClient({account: OWNER, chain, transport: http(RPC)});
await pub.waitForTransactionReceipt({hash: await ownerW.writeContract({address: V2, abi: parseAbi(["function setTrustedAttestor(address,bool)"]), functionName: "setTrustedAttestor", args: [attAcc.address, true]})});

/*
 * 구현 올리기 (DEPLOY.md · MISSION-GAPS.md C1). `QA_V2_IMPL` 에 포크에 배포한 새 구현 주소를 주면 소유자로
 * `upgradeToAndCall` 한 뒤 아래 전부를 새 구현으로 돌린다 — 실배포 전에 같은 관통을 새 코드로 한 번 더 보는 것이다.
 */
const NEW_IMPL = (process.env.QA_V2_IMPL ?? "").trim() as Address;
if (NEW_IMPL) {
  const live = 1_000_000n;
  const read = parseAbi(["function nextCampaignId() view returns (uint256)", "function VERSION() view returns (string)", "function owed(address) view returns (uint256)", "function upgradeToAndCall(address,bytes)"]);
  const before = [await pub.readContract({address: V2, abi: read, functionName: "nextCampaignId"}), await pub.readContract({address: V2, abi: read, functionName: "owed", args: [NPT]})];
  await pub.waitForTransactionReceipt({hash: await ownerW.writeContract({address: V2, abi: read, functionName: "upgradeToAndCall", args: [NEW_IMPL, "0x"]})});
  const slot = await pub.getStorageAt({address: V2, slot: "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc"});
  check("upgrade → impl slot", (slot ?? "").toLowerCase().endsWith(NEW_IMPL.slice(2).toLowerCase()), slot ?? "");
  check("upgrade → VERSION 2.1.0", (await pub.readContract({address: V2, abi: read, functionName: "VERSION"})) === "2.1.0");
  const after = [await pub.readContract({address: V2, abi: read, functionName: "nextCampaignId"}), await pub.readContract({address: V2, abi: read, functionName: "owed", args: [NPT]})];
  check("upgrade keeps nextCampaignId · owed(NPT)", before[0] === after[0] && before[1] === after[1], `${after[0]} · ${formatUnits(after[1], 18)}`);
  void live;
}

const {fundCampaign, refundSeason} = await import("../lib/chain/fund");
const att2 = await import("../lib/server/attestor");
const onchain = await import("../lib/chain/onchain");
const {keccak256, toHex} = await import("viem");

const bw = createWalletClient({account: brand, chain, transport: http(RPC)});
const provider = {
  async request({method, params}: {method: string; params?: unknown[]}) {
    if (method === "eth_call") { const [c] = params as [{to: Hex; data: Hex}]; return (await pub.call({to: c.to, data: c.data})).data ?? "0x"; }
    if (method === "eth_sendTransaction") { const [t] = params as [{to: Hex; data: Hex}]; return bw.sendTransaction({to: t.to, data: t.data}); }
    if (method === "eth_getTransactionReceipt") { try { const r = await pub.getTransactionReceipt({hash: (params as [Hex])[0]}); return {status: r.status === "success" ? "0x1" : "0x0"}; } catch { return null; } }
    throw new Error(method);
  },
};

/* NPT 발행 */
const erc20 = parseAbi(["function mint(address,uint256)", "function balanceOf(address) view returns (uint256)"]);
await pub.waitForTransactionReceipt({hash: await bw.writeContract({address: NPT, abi: erc20, functionName: "mint", args: [brand.address, parseUnits("10000", 18)]})});

function term(id: string, kind: any, mission: any, unitPrice: number, units: number, perPerson = 1): any {
  return {id, kind, label: id, unitLabel: "건", schema: "naru.post.v1", source: "", trust: "high", live: true, unitPrice, maxUnits: units, requirePreApproval: false, retentionDays: 0, budget: unitPrice * units, spent: 0, perPerson, mission};
}
const terms = [
  term("join", "post", {template: "join", params: {}, rules: []}, 100, 5),
  term("intro", "post", {template: "tweet", params: {code: "QA"}, rules: [{id: "m1", kind: "must", text: "code", check: "code_in_head"}]}, 500, 5),
  term("referral", "referral", {template: "referral", params: {source: 1}, rules: []}, 500, 3, 0),
];
const campaign: any = {
  id: "cmp_qa", goalId: "launch", brand: "QA", title: "QA", product: "QA", token: "NPT", tokenAddress: NPT, tokenDecimals: 18, tokenRate: 1,
  seats: 10, deadlineDays: 7, claimGraceDays: 14, disputeWindowDays: 3, access: "reputation",
  eligibility: {minTemp: 0, minFollowers: 10, category: "", platform: "X"}, allowlist: [], terms, rules: [], briefHash: "0x",
  status: "active", funded: terms.reduce((s, t) => s + t.budget, 0), released: 0, createdAt: Date.now(),
};
const funded = await fundCampaign(provider as any, brand.address, campaign);
check("fundCampaign → v2", !!funded.onChain && (funded.onchainId ?? 0) >= 1_000_000, `#${funded.onchainId} ${funded.error ?? ""}`);
const cid = funded.onchainId!;
campaign.onchainId = cid;
const fundedRaw = parseUnits(String(campaign.funded), 18);

/* 마감 늘리기 — 따로 연 캠페인으로 본다 (이 캠페인은 아래에서 마감 뒤 회수까지 간다) */
if (NEW_IMPL) {
  const {extendDeadline} = await import("../lib/chain/fund");
  const second = {...campaign, id: "cmp_qa2", onchainId: undefined};
  const f2 = await fundCampaign(provider as any, brand.address, second);
  second.onchainId = f2.onchainId;
  const dl = async () => Number((await onchain.readCampaign(second.onchainId!))?.deadline ?? 0);
  const d0 = await dl();
  const r = await extendDeadline(provider as any, brand.address, second, d0 + 3 * 86400);
  check("extendDeadline +3d (brand)", r.ok && (await dl()) === d0 + 3 * 86400, `${d0} → ${await dl()} ${r.ok ? "" : (r as any).error}`);
  const back = await extendDeadline(provider as any, brand.address, second, d0 + 86400);
  check("extendDeadline earlier → DeadlineNotLater", !back.ok && /DeadlineNotLater|revert/i.test((back as any).error), (back as any).error?.slice(0, 80));
  const v1 = await extendDeadline(provider as any, brand.address, {...second, onchainId: 6}, d0 + 9 * 86400);
  check("extendDeadline v1 → refused locally", !v1.ok);
  /* writeContract 는 시뮬레이션 없이 보내 anvil 이 실패 tx 를 그냥 캔다 — 시뮬레이션으로 되돌림을 본다 */
  await expectThrow("extendDeadline by non-brand → NotBrand", () => pub.simulateContract({account: OWNER, address: V2, abi: parseAbi(["function extendDeadline(uint256,uint64)", "error NotBrand()"]), functionName: "extendDeadline", args: [BigInt(second.onchainId!), BigInt(d0 + 9 * 86400)]}), "NotBrand");
}

const cred = {score: 0, followers: 50, category: "", platform: "X"};
const snap = keccak256(toHex("snap"));
const pay = (who: Address, termId: number, workKey: string, extra: object = {}) =>
  att2.payOnchain({campaignId: cid, termId, recipient: who, units: 1, snapshotHash: snap, postId: workKey, observedAt: Math.floor(Date.now() / 1000), credential: cred, workKey, ...extra});

/* 참여 */
const j = await att2.joinOnchain({campaignId: cid, influencer: A.address, credential: cred});
check("join A", !j.already && !!j.joinTx);
check("join A again → already", (await att2.joinOnchain({campaignId: cid, influencer: A.address, credential: cred})).already);
await expectThrow("join under minFollowers → reverts", () => att2.joinOnchain({campaignId: cid, influencer: C.address, credential: {...cred, followers: 3}}), "");

/* 적립 */
const r0 = await pay(A.address, 0, `join:${A.address.toLowerCase()}`, {noAutoJoin: true});
check("accrue join reward (payTx = attest tx)", !!r0.accrued && !!r0.payTx);
const r1 = await pay(A.address, 1, "post:111");
check("accrue tweet", !!r1.accrued);
await expectThrow("same tweet again → WorkAlreadyAccrued", () => pay(A.address, 1, "post:111"), "WorkAlreadyAccrued");
await expectThrow("2nd tweet (perPerson 1) → UnitCapReached", () => pay(A.address, 1, "post:222"), "UnitCapReached");
await expectThrow("non-joined + noAutoJoin → NotEligible", () => pay(C.address, 0, "join:c", {noAutoJoin: true}), "NotEligible");
check("readWorkUsed post:111", await onchain.readWorkUsed(cid, keccak256(toHex("post:111"))));
check("readWorkUsed post:999 false", !(await onchain.readWorkUsed(cid, keccak256(toHex("post:999")))));

/* 초대 — 상한 없음 */
await att2.joinOnchain({campaignId: cid, influencer: B.address, credential: cred});
await pay(A.address, 2, `ref:${B.address.toLowerCase()}`, {noAutoJoin: true});
await pay(A.address, 2, `ref:${C.address.toLowerCase()}`, {noAutoJoin: true});
check("referral x2 (uncapped)", true);
await expectThrow("same invitee again → WorkAlreadyAccrued", () => pay(A.address, 2, `ref:${B.address.toLowerCase()}`, {noAutoJoin: true}), "WorkAlreadyAccrued");
await pay(A.address, 2, `ref:${D.address.toLowerCase()}`, {noAutoJoin: true});
await expectThrow("referral budget (3 units) exhausted", () => pay(A.address, 2, "ref:0xdead", {noAutoJoin: true}), "");

/* 화면이 쓰는 읽기 */
const expectA = parseUnits(String(100 + 500 + 500 * 3), 18);
const clA = await onchain.readClaimable(A.address, NPT);
check("readClaimable A = 2100", clA === expectA, formatUnits(clA ?? 0n, 18));
const acc = (await onchain.readV2Accruals()).filter((e: any) => Number(e.campaignId) === cid);
check("readV2Accruals sees 5 accruals", acc.length === 5, `${acc.length}`);
const tuple = await onchain.readCampaign(cid);
check("readCampaign normalizes v2", !!tuple, JSON.stringify(tuple, (_, v) => (typeof v === "bigint" ? v.toString() : v)).slice(0, 160));

/* 받기 (서명 → 대납) */
const deadline = Math.floor(Date.now() / 1000) + 900;
const td = await att2.claimTypedData(A.address, NPT, A.address, deadline);
const sigA = await A.signTypedData({...td, message: {...td.message, nonce: BigInt(td.message.nonce), deadline: BigInt(td.message.deadline)}} as any);
const sigWrong = await B.signTypedData({...td, message: {...td.message, nonce: BigInt(td.message.nonce), deadline: BigInt(td.message.deadline)}} as any);
await expectThrow("claim with someone else's signature → BadSignature", () => att2.relayClaim({who: A.address, token: NPT, to: A.address, deadline, signature: sigWrong}), "BadSignature");
await expectThrow("claim redirected to D with A's sig → BadSignature", () => att2.relayClaim({who: A.address, token: NPT, to: D.address, deadline, signature: sigA}), "BadSignature");
await att2.relayClaim({who: A.address, token: NPT, to: A.address, deadline, signature: sigA});
const balA = await pub.readContract({address: NPT, abi: erc20, functionName: "balanceOf", args: [A.address]});
check("A wallet got 2100 NPT", balA === expectA, formatUnits(balA, 18));
check("claimable A = 0 after claim", (await onchain.readClaimable(A.address, NPT)) === 0n);
await expectThrow("replay same sig → fails", () => att2.relayClaim({who: A.address, token: NPT, to: A.address, deadline, signature: sigA}), "");

/* B: 적립 → 회수 뒤에도 받기 (기한 없음) · 다른 주소로 받기 */
await pay(B.address, 0, `join:${B.address.toLowerCase()}`, {noAutoJoin: true});
await test.increaseTime({seconds: (7 + 14 + 1) * 86400});
await test.mine({blocks: 1});
await expectThrow("accrual after deadline+grace → blocked", () => pay(B.address, 1, "post:late"), "");
const before = await pub.readContract({address: NPT, abi: erc20, functionName: "balanceOf", args: [brand.address]});
const rf = await refundSeason(provider as any, brand.address, campaign);
const after = await pub.readContract({address: NPT, abi: erc20, functionName: "balanceOf", args: [brand.address]});
const accrued = expectA + parseUnits("100", 18);
check("refund = funded − accrued", rf.ok && after - before === fundedRaw - accrued, `${formatUnits(after - before, 18)} (${rf.ok ? "ok" : (rf as any).error})`);
const td2 = await att2.claimTypedData(B.address, NPT, D.address, Number((await pub.getBlock()).timestamp) + 900);
const sigB = await B.signTypedData({...td2, message: {...td2.message, nonce: BigInt(td2.message.nonce), deadline: BigInt(td2.message.deadline)}} as any);
await att2.relayClaim({who: B.address, token: NPT, to: D.address, deadline: Number(td2.message.deadline), signature: sigB});
const balD = await pub.readContract({address: NPT, abi: erc20, functionName: "balanceOf", args: [D.address]});
check("B claims to D after refund (no expiry)", balD === parseUnits("100", 18), formatUnits(balD, 18));

console.log(`\n${pass} passed · ${failN} failed`);
process.exit(failN ? 1 : 0);
