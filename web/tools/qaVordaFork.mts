/**
 * Vorda × NARU 공동 미션을 GIWA 포크에서 **실제 Vorda 런치패드로** 관통시킨다 (`tools/vorda/campaign.mts`).
 * 프로젝트 지갑 · v2 소유자를 impersonate 한다 — 키가 필요 없다. 어테스터는 새로 만들어 믿는 어테스터로 올린다.
 *
 *   anvil --fork-url https://sepolia-rpc.giwa.io --fork-block-number <머리-10> --port 8547 \
 *     --compute-units-per-second 60 --retries 20 --fork-retry-backoff 3000 --timeout 60000 --silent &
 *   cd web && npx tsx tools/qaVordaFork.mts
 *
 * 보는 것: 예치 · 메타 · 마감 맞추기 → 공개 전 지급 막힘(not_open) → 시계를 12-07 뒤로 → 토큰 발행 · 매수 tx 를 직접 내서
 * `/api/mission/tx` 로 적립 → 이벤트가 다른 tx · 이미 쓴 tx · 참여 안 한 사람 거절 → 액티브 트레이더 5회 상한 →
 * 남의 매수로 쌓인 창작자 수수료 수령 → 커브를 다 채워 졸업 → 마감 뒤 막힘(mission_closed).
 * 트윗 판정은 X 관측이 필요해 여기서 안 본다 (`test/mission.mts` 가 규칙 판정을 본다). 퀴즈는 답 잠금 · 대조만 본다
 * (청구 API 는 오답 횟수를 색인 서버에 적어서 여기선 못 부른다).
 */
import {createTestClient, createPublicClient, createWalletClient, http, parseAbi, parseUnits, type Address, type Hex} from "viem";
import {generatePrivateKey, privateKeyToAccount} from "viem/accounts";

const RPC = "http://127.0.0.1:8547";
const V2 = "0x431333FF1FacB1224b30d13155FAc87Adf468Aa0" as Address;
const V2_OWNER = "0xdc0a64763aE15987A25A89d551361885ea894AB7" as Address;
const PROJECT = "0x27369b9F11645107A656681B0e2Af0031541Cd7d" as Address;
const NPT = "0x0Fb37512EB43FAC134b2c0a0F9ec36D278F9b19A" as Address;

const attKey = generatePrivateKey();
const attAcc = privateKeyToAccount(attKey);
const A = privateKeyToAccount(generatePrivateKey());
const B = privateKeyToAccount(generatePrivateKey());

Object.assign(process.env, {
  NEXT_PUBLIC_GIWA_RPC: RPC,
  GIWA_RPC_URLS: "",
  NEXT_PUBLIC_ESCROW_ADDRESS: "0xD8D6c2cc3c9F85D902DdAaefa30597C87D0f6251",
  SOCIAL_SCHEMA_UID: "0xf0ca456e54eaa1c6ed15c2b6967fa5a60c1c47d1718532bfc20f46fc489591df",
  NEXT_PUBLIC_SOCIAL_SCHEMA_UID: "0xf0ca456e54eaa1c6ed15c2b6967fa5a60c1c47d1718532bfc20f46fc489591df",
  CREDENTIAL_SCHEMA_UID: "0x5ff3603d2f569ee5324167478fe051361d1b41d64468c580530777098abcabab",
  INDEXER_URL: "",
  ATTESTOR_PRIVATE_KEY: attKey,
  NEXT_PUBLIC_ATTESTOR_ADDRESS: attAcc.address,
  SESSION_SECRET: "qa-session-secret-0123456789",
});

const chain = {id: 91342, name: "fork", nativeCurrency: {name: "E", symbol: "E", decimals: 18}, rpcUrls: {default: {http: [RPC]}}} as const;
const test = createTestClient({chain, mode: "anvil", transport: http(RPC, {timeout: 180_000})});
const pub = createPublicClient({chain, transport: http(RPC, {timeout: 180_000})});

let pass = 0, failN = 0;
function check(name: string, ok: boolean, extra = "") {
  console.log(`${ok ? "✅" : "❌"} ${name}${extra ? " — " + extra : ""}`);
  ok ? pass++ : failN++;
}

for (const a of [attAcc.address, A.address, B.address, V2_OWNER, PROJECT]) await test.setBalance({address: a, value: parseUnits("10", 18)});
await test.impersonateAccount({address: V2_OWNER});
await test.impersonateAccount({address: PROJECT});
const ownerW = createWalletClient({account: V2_OWNER, chain, transport: http(RPC, {timeout: 180_000})});
await pub.waitForTransactionReceipt({hash: await ownerW.writeContract({address: V2, abi: parseAbi(["function setTrustedAttestor(address,bool)"]), functionName: "setTrustedAttestor", args: [attAcc.address, true]})});

const V = await import("./vorda/campaign.mjs");
const {fundCampaign, publishCampaignMeta, extendDeadline} = await import("../lib/chain/fund");
const {seasonCampaign, seasonProblem} = await import("../lib/core/catalog");
const {ko} = await import("../lib/i18n/ko");
const att = await import("../lib/server/attestor");
const onchain = await import("../lib/chain/onchain");
const {signSession, newSession} = await import("../lib/server/session");
const txApi = (await import("../pages/api/mission/tx")).default;

const bw = createWalletClient({account: PROJECT, chain, transport: http(RPC, {timeout: 180_000})});
const provider = {
  async request({method, params}: {method: string; params?: unknown[]}) {
    if (method === "eth_call") { const [c] = params as [{to: Hex; data: Hex}]; return (await pub.call({to: c.to, data: c.data})).data ?? "0x"; }
    if (method === "eth_sendTransaction") { const [t] = params as [{to: Hex; data: Hex}]; return bw.sendTransaction({to: t.to, data: t.data}); }
    if (method === "eth_getTransactionReceipt") { try { const r = await pub.getTransactionReceipt({hash: (params as [Hex])[0]}); return {status: r.status === "success" ? "0x1" : "0x0"}; } catch { return null; } }
    if (method === "eth_chainId") return "0x164ce";
    if (method === "eth_accounts" || method === "eth_requestAccounts") return [PROJECT];
    throw new Error(method);
  },
};

/* 예치 — 도구(newVordaMission)와 같은 입력. 퀴즈 답은 이 포크의 서버 비밀로 잠근다 */
const quizLib = await import("../lib/server/quiz");
const {answerHash: quizHash} = quizLib.lockAnswers(["B", "A", "A"]);
check("퀴즈: 정답 대조 · 오답 거절", quizLib.matchAnswers(quizHash, ["b", " a", "A"]) && !quizLib.matchAnswers(quizHash, ["A", "A", "A"]));
const drafts = V.vordaDrafts(quizHash);
const days = Math.floor((V.CLOSES_AT - Math.floor(Date.now() / 1000)) / 86_400);
const campaign = {
  ...seasonCampaign({brand: V.BRAND_INFO.brand, about: V.BRAND_INFO.about, site: V.BRAND_INFO.site, title: V.BRAND_INFO.title, token: {symbol: "NPT", address: NPT, decimals: 18}, days, minFollowers: 10, drafts, copy: ko.project.admin.rule}),
  why: V.BRAND_INFO.why,
  seats: V.SLOTS,
  status: "active" as const,
};
check("예치 검사 통과", seasonProblem(campaign, drafts, NPT) === null, String(seasonProblem(campaign, drafts, NPT)));
const funded = await fundCampaign(provider as any, PROJECT, campaign);
check("예치 → v2", !!funded.onChain && (funded.onchainId ?? 0) >= 1_000_000, `#${funded.onchainId} ${funded.error ?? ""}`);
const cid = funded.onchainId!;
const meta = await publishCampaignMeta(provider as any, PROJECT, campaign, cid, 18);
check("미션 메타 발급 (EAS)", !meta.error, meta.error ?? "");
const ext = await extendDeadline(provider as any, PROJECT, {...campaign, onchainId: cid}, V.CLOSES_AT);
check("마감 → 12-20 23:59:59 KST", ext.ok, ext.ok ? "" : ext.error);
const {readChainCampaign} = await import("../lib/server/chainCampaign");
const onChain = await readChainCampaign(cid);
check("체인 마감 = CLOSES_AT", onChain?.deadline === V.CLOSES_AT, `${onChain?.deadline}`);

const cookie = (addr: Address) => ({naru_session: signSession(newSession(`qa-${addr}`, "", addr))});
async function call(api: any, who: Address | null, body: object) {
  let status = 200, json: any = null;
  const res: any = {status(c: number) { status = c; return res; }, json(j: any) { json = j; return res; }, setHeader() {}};
  await api({method: "POST", body, headers: {}, cookies: who ? cookie(who) : {}} as any, res);
  return {http: status, ...(json ?? {})};
}
const tx = (who: Address, termId: number, hash: string) => call(txApi, who, {campaignId: cid, termId, hash});

/* A 참여 (평판 모집 — 팔로워 10+ 자격 증명) */
await att.joinOnchain({campaignId: cid, influencer: A.address, credential: {score: 0, followers: 50, category: "", platform: "X"}});

/* 공개 전 — 지금 시각(11월)이라 막혀야 한다 */
let r = await tx(A.address, 0, "0x" + "12".repeat(32));
check("공개 전: not_open", r.code === "not_open", `${r.status} ${r.code ?? ""}`);

/* 12-07 뒤로 — 체인 시계와 서버 시계를 같이 민다 */
const OPEN_T = V.OPENS_AT + 3_600;
await test.setNextBlockTimestamp({timestamp: BigInt(OPEN_T)});
await test.mine({blocks: 1});
const realNow = Date.now;
Date.now = () => OPEN_T * 1000 + (realNow() % 600_000);

/* 실제 Vorda 런치패드로 발행 · 매수 */
const LP = parseAbi([
  "function createToken(string name,string symbol,string uri,uint16 creatorFeeBps,uint256 minTokensOut,address referrer) payable",
  "function buy(address token,uint256 minTokensOut,address referrer) payable",
  "event TokenCreated(address indexed token, address indexed creator, string name, string symbol, string uri, uint16 creatorFeeBps, uint256 virtualEth, uint256 virtualToken)",
  "function claimCreatorFees()",
]);
const LAUNCHPAD = V.VORDA.launchpad as Address;
const aw = createWalletClient({account: A, chain, transport: http(RPC, {timeout: 180_000})});
const ZERO = "0x0000000000000000000000000000000000000000" as Address;
const launchHash = await aw.writeContract({address: LAUNCHPAD, abi: LP, functionName: "createToken", args: ["NARU QA", "NQA", "https://narupay.com", 100, 0n, ZERO], value: parseUnits("0.001", 18)});
const launchRc = await pub.waitForTransactionReceipt({hash: launchHash});
check("Vorda 발행 tx 성공", launchRc.status === "success", launchRc.status);
const createdTopic = launchRc.logs.find((l) => l.address.toLowerCase() === LAUNCHPAD && l.topics.length >= 2 && l.topics[2]?.toLowerCase().endsWith(A.address.slice(2).toLowerCase()));
const token = ("0x" + (createdTopic?.topics[1] ?? "").slice(26)) as Address;
const buyHash = await aw.writeContract({address: LAUNCHPAD, abi: LP, functionName: "buy", args: [token, 0n, ZERO], value: parseUnits("0.001", 18)});
const buyRc = await pub.waitForTransactionReceipt({hash: buyHash});
check("Vorda 매수 tx 성공", buyRc.status === "success", buyRc.status);

r = await tx(A.address, 1, buyHash);
check("토큰 발행 미션에 매수 tx → tx_no_event", r.code === "tx_no_event", `${r.status} ${r.code ?? ""}`);
r = await tx(A.address, 0, buyHash);
check("첫 거래 미션: 매수 tx → 적립", r.status === "paid", JSON.stringify(r).slice(0, 160));
r = await tx(A.address, 1, launchHash);
check("토큰 발행 미션: 발행 tx → 적립", r.status === "paid", JSON.stringify(r).slice(0, 160));
r = await tx(A.address, 0, launchHash);
check("첫 거래 미션 다시(발행 tx) → 이미 받음", r.status !== "paid", `${r.status} ${r.code ?? ""}`);
r = await tx(B.address, 0, buyHash);
check("참여 안 한 사람 → join_first", r.code === "join_first", `${r.status} ${r.code ?? ""}`);
const u0 = await onchain.readUnitsClaimed(cid, 0, A.address);
const u1 = await onchain.readUnitsClaimed(cid, 1, A.address);
check("체인 적립: 첫 거래 1 · 발행 1", u0 === 1 && u1 === 1, `${u0} ${u1}`);

/* 액티브 트레이더 — 매수 6번, 5번까지만 */
const T = {active: 4, fees: 6, grad: 7};
let activePaid = 0;
for (let i = 0; i < 6; i++) {
  const h = await aw.writeContract({address: LAUNCHPAD, abi: LP, functionName: "buy", args: [token, 0n, ZERO], value: parseUnits("0.0005", 18)});
  await pub.waitForTransactionReceipt({hash: h});
  r = await tx(A.address, T.active, h);
  if (r.status === "paid") activePaid++;
  else if (i < 5) console.log(`   액티브 ${i + 1}번째 실패: ${r.status} ${r.code ?? ""}`);
  else check("액티브 6번째 → 상한", r.status !== "paid", `${r.status} ${r.code ?? ""}`);
}
check("액티브 트레이더 5번 적립", activePaid === 5 && (await onchain.readUnitsClaimed(cid, T.active, A.address)) === 5, `${activePaid}`);

/* 크리에이터 수수료 — B 가 A 의 토큰을 사서 수수료가 쌓이면 A 가 받아 간다 */
await att.joinOnchain({campaignId: cid, influencer: B.address, credential: {score: 0, followers: 50, category: "", platform: "X"}});
const bwB = createWalletClient({account: B, chain, transport: http(RPC, {timeout: 180_000})});
const bBuy = await bwB.writeContract({address: LAUNCHPAD, abi: LP, functionName: "buy", args: [token, 0n, ZERO], value: parseUnits("0.05", 18)});
await pub.waitForTransactionReceipt({hash: bBuy});
const claimHash = await aw.writeContract({address: LAUNCHPAD, abi: LP, functionName: "claimCreatorFees"});
const claimRc = await pub.waitForTransactionReceipt({hash: claimHash});
check("창작자 수수료 수령 tx 성공", claimRc.status === "success", claimRc.status);
r = await tx(B.address, T.fees, claimHash);
check("남의 수령 tx → 거절", r.status !== "paid", `${r.status} ${r.code ?? ""}`);
r = await tx(A.address, T.fees, claimHash);
check("크리에이터 월급날: 수령 tx → 적립", r.status === "paid", JSON.stringify(r).slice(0, 160));
/* 쌓인 수수료가 없으면 수령이 되돌려져야 한다 — 아니면 만들기만 하고 바로 받아 300 NPT 를 공짜로 가져간다 */
let emptyClaim = "sent";
try {
  const h = await aw.writeContract({address: LAUNCHPAD, abi: LP, functionName: "claimCreatorFees"});
  emptyClaim = (await pub.waitForTransactionReceipt({hash: h})).status;
} catch (err) {
  emptyClaim = "reverted";
}
check("수수료 0 일 때 수령은 되돌려진다", emptyClaim === "reverted", emptyClaim);

/* 졸업 — B 가 커브가 다 찰 때까지 산다. 졸업시킨 매수 tx 를 B 가 낸다 */
const GRAD = "0x1c858049e7";
let gradHash: Hex | null = null;
for (let i = 0; i < 12 && !gradHash; i++) {
  let h: Hex;
  try {
    h = await bwB.writeContract({address: LAUNCHPAD, abi: LP, functionName: "buy", args: [token, 0n, ZERO], value: parseUnits("0.4", 18)});
  } catch (err) {
    console.log(`   졸업 매수 ${i + 1}: 되돌림 ${(err as {shortMessage?: string}).shortMessage ?? ""}`);
    break;
  }
  const rc = await pub.waitForTransactionReceipt({hash: h});
  if (rc.logs.some((l) => l.topics[0]?.startsWith(GRAD))) gradHash = h;
}
check("커브를 채워 졸업", !!gradHash, gradHash ?? "졸업 안 함");
if (gradHash) {
  r = await tx(A.address, T.grad, gradHash);
  check("남이 졸업시킨 tx → 거절", r.status !== "paid", `${r.status} ${r.code ?? ""}`);
  r = await tx(B.address, T.grad, bBuy);
  check("그냥 매수 tx → 졸업 미션 tx_no_event", r.code === "tx_no_event", `${r.status} ${r.code ?? ""}`);
  r = await tx(B.address, T.grad, gradHash);
  check("졸업 사냥꾼: 졸업 매수 tx → 적립", r.status === "paid", JSON.stringify(r).slice(0, 160));
}

/* 마감 뒤 */
Date.now = () => (V.CLOSES_AT + 60) * 1000;
r = await tx(A.address, 0, "0x" + "34".repeat(32));
check("마감 뒤: 지급 막힘", r.status !== "paid" && !!r.code, `${r.status} ${r.code ?? ""}`);
Date.now = realNow;

console.log(`\n${pass} 통과 · ${failN} 실패 · 포크 캠페인 #${cid}`);
process.exit(failN > 0 ? 1 : 0);
