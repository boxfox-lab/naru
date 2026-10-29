/**
 * 새 미션(온체인 tx · 프로젝트 확인 · 보유 · 퀴즈 · tx 조건)을 GIWA 포크에서 **API 핸들러째로** 관통시킨다.
 * 시즌 예치 · 메타 발급(EAS) · 참여 · `/api/mission/tx` · `/api/mission/grant` · 적립 잔고까지.
 * 키가 필요 없다 — 어테스터는 새로 만들고, v2 소유자를 impersonate 해서 믿는 어테스터로 올린다.
 *
 *   anvil --fork-url https://sepolia-rpc.giwa.io --fork-block-number <머리-10> --port 8547 \
 *     --compute-units-per-second 60 --retries 20 --fork-retry-backoff 3000 --timeout 60000 --silent &
 *
 * ⚠️ 속도 제한 옵션을 빼면 포크가 GIWA 쿼터(429)에 걸려 **anvil 이 죽는다** (2026-10-10 세 번 실측 — 실패 위치가 매번 달랐다).
 * 머리 블록으로 포크하면 아직 노드에 없는 블록이라 바로 실패하므로 10블록 뒤로 잡는다.
 *   cd web && npx tsx tools/qaMissionsFork.mts
 */
import {createTestClient, createPublicClient, createWalletClient, http, parseAbi, parseUnits, formatUnits, type Hex, type Address} from "viem";
import {generatePrivateKey, privateKeyToAccount} from "viem/accounts";

const RPC = "http://127.0.0.1:8547";
const V2 = "0x431333FF1FacB1224b30d13155FAc87Adf468Aa0" as Address;
const NPT = "0x00B127084a80E4762037ACdc17ccC61F6E075b7B" as Address;
const OWNER = "0x27FcceD6B858ACD6d620D72a546C66623cA9755E" as Address;

const brand = privateKeyToAccount(generatePrivateKey());
const A = privateKeyToAccount(generatePrivateKey());
const B = privateKeyToAccount(generatePrivateKey());
const D = privateKeyToAccount(generatePrivateKey());
const attKey = generatePrivateKey();
const attAcc = privateKeyToAccount(attKey);

Object.assign(process.env, {
  NEXT_PUBLIC_GIWA_RPC: RPC,
  NEXT_PUBLIC_ESCROW_ADDRESS: "0xD8D6c2cc3c9F85D902DdAaefa30597C87D0f6251",
  SOCIAL_SCHEMA_UID: "0xf0ca456e54eaa1c6ed15c2b6967fa5a60c1c47d1718532bfc20f46fc489591df",
  CREDENTIAL_SCHEMA_UID: "0x5ff3603d2f569ee5324167478fe051361d1b41d64468c580530777098abcabab",
  INDEXER_URL: "",
  ATTESTOR_PRIVATE_KEY: attKey,
  NEXT_PUBLIC_ATTESTOR_ADDRESS: attAcc.address,
  SESSION_SECRET: "qa-session-secret-0123456789",
  NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID: "",
});

const chain = {id: 91342, name: "fork", nativeCurrency: {name: "E", symbol: "E", decimals: 18}, rpcUrls: {default: {http: [RPC]}}} as const;
const test = createTestClient({chain, mode: "anvil", transport: http(RPC)});
const pub = createPublicClient({chain, transport: http(RPC)});

let pass = 0, failN = 0;
function check(name: string, ok: boolean, extra = "") {
  console.log(`${ok ? "✅" : "❌"} ${name}${extra ? " — " + extra : ""}`);
  ok ? pass++ : failN++;
}

for (const a of [attAcc.address, brand.address, A.address, B.address, OWNER]) await test.setBalance({address: a, value: parseUnits("10", 18)});
await test.impersonateAccount({address: OWNER});
const ownerW = createWalletClient({account: OWNER, chain, transport: http(RPC)});
await pub.waitForTransactionReceipt({hash: await ownerW.writeContract({address: V2, abi: parseAbi(["function setTrustedAttestor(address,bool)"]), functionName: "setTrustedAttestor", args: [attAcc.address, true]})});

const {fundCampaign, publishCampaignMeta} = await import("../lib/chain/fund");
const {lockAnswers} = await import("../lib/server/quiz");
const {seasonCampaign, seasonProblem} = await import("../lib/core/catalog");
const att = await import("../lib/server/attestor");
const onchain = await import("../lib/chain/onchain");
const {signSession, newSession} = await import("../lib/server/session");
const holdApi = (await import("../pages/api/mission/hold")).default;
const quizApi = (await import("../pages/api/mission/quiz")).default;
const txApi = (await import("../pages/api/mission/tx")).default;
const grantApi = (await import("../pages/api/mission/grant")).default;
const dailyApi = (await import("../pages/api/mission/daily")).default;

const bw = createWalletClient({account: brand, chain, transport: http(RPC)});
const provider = {
  async request({method, params}: {method: string; params?: unknown[]}) {
    if (method === "eth_call") { const [c] = params as [{to: Hex; data: Hex}]; return (await pub.call({to: c.to, data: c.data})).data ?? "0x"; }
    if (method === "eth_sendTransaction") { const [t] = params as [{to: Hex; data: Hex}]; return bw.sendTransaction({to: t.to, data: t.data}); }
    if (method === "eth_getTransactionReceipt") { try { const r = await pub.getTransactionReceipt({hash: (params as [Hex])[0]}); return {status: r.status === "success" ? "0x1" : "0x0"}; } catch (e) { if (process.env.QA_DEBUG) console.log("receipt?", (e as Error).message.slice(0, 160)); return null; } }
    if (method === "eth_chainId") return "0x164ce";
    if (method === "eth_accounts" || method === "eth_requestAccounts") return [brand.address];
    if (method === "eth_signTypedData_v4") { const [, json] = params as [string, string]; const d = JSON.parse(json); delete d.types.EIP712Domain; return brand.signTypedData(d); }
    throw new Error(method);
  },
};

const erc20 = parseAbi(["function mint(address,uint256)", "function transfer(address,uint256) returns (bool)", "function balanceOf(address) view returns (uint256)"]);
await pub.waitForTransactionReceipt({hash: await bw.writeContract({address: NPT, abi: erc20, functionName: "mint", args: [brand.address, parseUnits("100000", 18)]})});
await pub.waitForTransactionReceipt({hash: await bw.writeContract({address: NPT, abi: erc20, functionName: "mint", args: [A.address, parseUnits("10", 18)]})});

/* 시즌 — 카탈로그(화면과 같은 경로)로 만든다. tx 대상은 NPT 컨트랙트, 1인 2회 */
const now = Number((await pub.getBlock()).timestamp);
const COPY = {tags: () => "", code: () => "", disclosure: "", noPromise: "", reply: () => "", quote: () => ""};
const drafts: any[] = [
  {template: "join", reward: 100, slots: 10},
  {template: "onchain_tx", reward: 300, slots: 10, perPerson: 2, to: NPT, since: now - 60},
  {template: "manual", reward: 1000, slots: 5, perPerson: 1, task: "밈을 만들어 텔레그램에 올리기"},
  /* 3 보유 — NPT 5개 이상 */
  {template: "hold", reward: 50, slots: 10, chain: 91342, token: NPT, minRaw: parseUnits("5", 18).toString(), label: "5 NPT"},
  /* 4 퀴즈 */
  {template: "quiz", reward: 70, slots: 10, questions: ["체인은?", "돈은 어디에?"], answerHash: lockAnswers(["GIWA", "에스크로"]).answerHash},
  /* 5 tx 조건 — NPT 컨트랙트의 Transfer 이벤트 + NPT 를 3 wei 이상 보냄 */
  {template: "onchain_tx", reward: 20, slots: 10, perPerson: 1, to: NPT, since: now - 60, chain: 91342, event: "Transfer(address,address,uint256)", spendToken: NPT, spendRaw: "3"},
  /* 6 매일 체크인 — 하루 1명까지(서버) · 1인 최대 7일(체인) */
  {template: "daily_checkin", reward: 10, slots: 20, days: 7, dailyCap: 1},
  /* 7 연속 보너스 — 체크인(6) 2일 연속마다 5 · 1인 최대 3번 */
  {template: "daily_streak", reward: 5, slots: 10, days: 2, source: 6, perPerson: 3},
  /* 8 예약 미션 — 1시간 뒤 열려 2시간 뒤 닫힌다 (공개 기간 · 서버 시계로 판정) */
  {template: "manual", reward: 7, slots: 5, perPerson: 2, task: "예약 미션", opensAt: Math.floor(Date.now() / 1000) + 3600, closesAt: Math.floor(Date.now() / 1000) + 7200},
  /* 9 닫힌 미션 — 이미 기간이 지났다 */
  {template: "manual", reward: 9, slots: 5, perPerson: 2, task: "닫힌 미션", opensAt: Math.floor(Date.now() / 1000) - 7200, closesAt: Math.floor(Date.now() / 1000) - 3600},
];
const season = seasonCampaign({brand: "QA", title: "QA missions", token: {symbol: "NPT", address: NPT, decimals: 18}, days: 7, minFollowers: 0, drafts, copy: COPY});
check("카탈로그 시즌 검사 통과", seasonProblem(season, drafts) === null, String(seasonProblem(season, drafts)));
season.status = "active";
const funded = await fundCampaign(provider as any, brand.address, season);
check("예치 → v2", !!funded.onChain && (funded.onchainId ?? 0) >= 1_000_000, `#${funded.onchainId} ${funded.error ?? ""}`);
const cid = funded.onchainId!;
const meta = await publishCampaignMeta(provider as any, brand.address, season, cid, 18);
check("미션 메타 발급 (EAS)", !meta.error, meta.error ?? "");

/* API 를 부르는 모양 — Next 의 req · res 를 흉내 낸다 */
const cookie = (addr: Address) => ({naru_session: signSession(newSession(`qa-${addr}`, "", addr))});
async function call(api: any, who: Address | null, body: object) {
  let status = 200, json: any = null;
  const res: any = {status(c: number) { status = c; return res; }, json(j: any) { json = j; return res; }, setHeader() {}};
  await api({method: "POST", body, headers: {}, cookies: who ? cookie(who) : {}} as any, res);
  return {http: status, ...(json ?? {})};
}

/* 참여 (A 만) */
const cred = {score: 0, followers: 50, category: "", platform: "X"};
await att.joinOnchain({campaignId: cid, influencer: A.address, credential: cred});

/* tx 재료 — A 가 NPT 를 보낸 tx(대상 = NPT), 대상과 무관한 tx, B 가 보낸 tx */
const aw = createWalletClient({account: A, chain, transport: http(RPC)});
const goodTx = await aw.writeContract({address: NPT, abi: erc20, functionName: "transfer", args: [D.address, 1n]});
await pub.waitForTransactionReceipt({hash: goodTx});
const goodTx2 = await aw.writeContract({address: NPT, abi: erc20, functionName: "transfer", args: [D.address, 2n]});
await pub.waitForTransactionReceipt({hash: goodTx2});
const goodTx3 = await aw.writeContract({address: NPT, abi: erc20, functionName: "transfer", args: [D.address, 3n]});
await pub.waitForTransactionReceipt({hash: goodTx3});
const plainTx = await aw.sendTransaction({to: D.address, value: 1n});
await pub.waitForTransactionReceipt({hash: plainTx});
const bTx = await createWalletClient({account: B, chain, transport: http(RPC)}).sendTransaction({to: NPT, data: "0x70a08231" + "0".repeat(24) + D.address.slice(2) as Hex});
await pub.waitForTransactionReceipt({hash: bTx});

const tx = (who: Address | null, hash: string) => call(txApi, who, {campaignId: cid, termId: 1, hash});
let r = await tx(A.address, goodTx);
check("tx 미션: 대상을 쓴 내 tx → 적립", r.status === "paid", JSON.stringify(r).slice(0, 160));
r = await tx(A.address, goodTx);
check("tx 미션: 같은 tx 다시 → work_used (체인을 먼저 읽는다)", r.code === "work_used", `${r.status} ${r.code ?? ""}`);
r = await tx(A.address, plainTx);
check("tx 미션: 대상과 무관한 tx → tx_wrong_target", r.code === "tx_wrong_target", r.code);
r = await tx(A.address, bTx);
check("tx 미션: 남이 보낸 tx → tx_not_sender", r.code === "tx_not_sender", r.code);
r = await tx(A.address, "0x" + "12".repeat(32));
check("tx 미션: 없는 tx → tx_not_found", r.code === "tx_not_found", r.code);
r = await tx(A.address, "0x1234");
check("tx 미션: 해시 모양 아님 → tx_bad_hash", r.code === "tx_bad_hash", r.code);
r = await tx(B.address, bTx);
check("tx 미션: 참여 안 한 사람 → join_first", r.code === "join_first", r.code);
r = await tx(null, goodTx2);
check("tx 미션: 로그인 안 함 → 401", r.http === 401, String(r.http));
r = await tx(A.address, goodTx2);
check("tx 미션: 두 번째 tx → 적립 (1인 2회)", r.status === "paid", `${r.status} ${r.code ?? ""}`);
r = await tx(A.address, goodTx3);
check("tx 미션: 세 번째 → 상한", r.code === "unit_cap_reached", r.code);
r = await call(txApi, A.address, {campaignId: cid, termId: 2, hash: goodTx3});
check("tx 미션 입구로 다른 템플릿 → wrong_template", r.code === "wrong_template", r.code);

/* 프로젝트 확인 지급 */
const grant = (who: Address | null, to: string, ref?: string, termId = 2) => call(grantApi, who, {campaignId: cid, termId, to, ref});
r = await grant(A.address, A.address, "meme-1");
check("지급: 예치 지갑이 아니면 403", r.http === 403 && r.code === "grant_not_owner", `${r.http} ${r.code}`);
r = await grant(brand.address, B.address, "meme-b");
check("지급: 참여 안 한 사람 → grant_not_joined", r.code === "grant_not_joined", r.code);
r = await grant(brand.address, "@nobody_qa_xyz", "meme-x");
check("지급: 모르는 핸들 → grant_bad_recipient", r.code === "grant_bad_recipient", r.code);
r = await grant(brand.address, "not an address", "meme-x");
check("지급: 주소도 핸들도 아님 → grant_bad_recipient", r.code === "grant_bad_recipient", r.code);
r = await grant(brand.address, A.address, "x".repeat(201));
check("지급: 근거 200자 초과 → grant_bad_ref", r.code === "grant_bad_ref", r.code);
r = await grant(brand.address, A.address, "meme-1", 1);
check("지급 입구로 tx 미션 → wrong_template", r.code === "wrong_template", r.code);
r = await grant(brand.address, A.address, "meme-1");
check("지급: 예치 지갑 → 적립", r.status === "paid" && r.recipient?.toLowerCase() === A.address.toLowerCase(), JSON.stringify(r).slice(0, 160));
r = await grant(brand.address, A.address, "meme-1");
check("지급: 다시 → 막힘 (1인 1회)", r.status !== "paid", `${r.status} ${r.code ?? ""}`);

/* 보유 — A 는 10 NPT 를 받았고 6 wei 를 보냈다 → 5 NPT 이상 */
r = await call(holdApi, A.address, {campaignId: cid, termId: 3});
check("보유: 기준 이상 → 적립", r.status === "paid", `${r.status} ${r.code ?? ""}`);
r = await call(holdApi, A.address, {campaignId: cid, termId: 3});
check("보유: 다시 → 상한", r.code === "unit_cap_reached", r.code);
await att.joinOnchain({campaignId: cid, influencer: B.address, credential: cred});
r = await call(holdApi, B.address, {campaignId: cid, termId: 3});
check("보유: 잔고 없음 → hold_too_small", r.code === "hold_too_small", r.code);

/* 공개 기간 — 공개 전 · 열림 · 닫힘 (2026-10-29) */
r = await grant(brand.address, A.address, "w1", 8);
check("예약 미션: 공개 전 → not_open", r.code === "not_open", `${r.status} ${r.code ?? ""}`);
r = await grant(brand.address, A.address, "w1", 9);
check("닫힌 미션: 기간 뒤 → mission_closed", r.code === "mission_closed", `${r.status} ${r.code ?? ""}`);
{
  const realNow0 = Date.now;
  Date.now = () => realNow0() + 5400_000;
  r = await grant(brand.address, A.address, "w1", 8);
  check("예약 미션: 열린 뒤 → 적립", r.status === "paid", `${r.status} ${r.code ?? ""}`);
  Date.now = realNow0;
}
{
  /* 입구가 기간을 빠뜨려도 마지막 관문(payMission)이 막는다 */
  const {payMission} = await import("../lib/server/missions");
  const chainNow0 = await (await import("../lib/server/chainCampaign")).readChainCampaign(cid);
  const metas0 = await onchain.readCampaignMetasFor(chainNow0!);
  const m8 = metas0!.find((m: any) => m.terms[8]?.mission)!.terms[8].mission!;
  let err = "";
  try {
    await payMission({chain: chainNow0!, termId: 8, recipient: B.address, mission: m8, evidence: "manual:qa:direct"});
  } catch (e) {
    err = (e as Error).message;
  }
  check("payMission 직접 호출도 공개 전이면 던진다", err === "not_open", err);
}

/* 퀴즈 */
const quiz = (who: Address, answers: string[]) => call(quizApi, who, {campaignId: cid, termId: 4, answers});
r = await quiz(B.address, ["giwa", "몰라"]);
check("퀴즈: 오답 → quiz_wrong (남은 2)", r.code === "quiz_wrong" && r.left === 2, `${r.code} ${r.left}`);
r = await quiz(B.address, ["giwa"]);
check("퀴즈: 답 개수 틀림 → quiz_bad_answers", r.code === "quiz_bad_answers", r.code);
await quiz(B.address, ["x", "y"]);
await quiz(B.address, ["x", "y"]);
r = await quiz(B.address, [" GIWA ", "에스크로"]);
check("퀴즈: 세 번 틀리면 정답도 막힘 → quiz_too_many", r.code === "quiz_too_many", r.code);
r = await quiz(A.address, [" GIWA ", "에스크로"]);
check("퀴즈: 정답 → 적립", r.status === "paid", `${r.status} ${r.code ?? ""}`);

/* tx 조건 — 이벤트 + 보낸 양 */
const condTx = (hash: string) => call(txApi, A.address, {campaignId: cid, termId: 5, hash});
/* 한 캠페인 안에서 같은 tx 는 한 번만 — tx 미션이 여럿이어도 근거 열쇠(tx:<해시>)가 같다. 새 tx 를 쓴다 */
const oneWei = await aw.writeContract({address: NPT, abi: erc20, functionName: "transfer", args: [D.address, 1n]});
await pub.waitForTransactionReceipt({hash: oneWei});
r = await condTx(goodTx);
check("tx 조건: 다른 tx 미션에서 이미 쓴 tx → work_used", r.code === "work_used", r.code);
r = await condTx(oneWei);
check("tx 조건: 1 wei 만 보냄 → tx_too_small", r.code === "tx_too_small", r.code);
r = await condTx(goodTx3);
check("tx 조건: Transfer 이벤트 + 3 wei → 적립", r.status === "paid", `${r.status} ${r.code ?? ""}`);

/* 매일 체크인 (MISSION-GAPS.md B1) — 하루는 서버 시계(한국 시간)로 끊는다. 날을 넘기는 건 Date.now 를 밀어서 본다 */
const daily = (who: Address) => call(dailyApi, who, {campaignId: cid, termId: 6});
r = await daily(A.address);
check("체크인: 오늘 처음 → 적립", r.status === "paid" && /^\d{8}$/.test(r.day ?? ""), `${r.status} ${r.code ?? ""} ${r.day ?? ""}`);
r = await daily(A.address);
check("체크인: 같은 날 다시 → daily_done_today (체인 workUsed)", r.code === "daily_done_today", r.code);
r = await daily(B.address);
check("체크인: 하루 1명 찼다 → daily_full (서버)", r.code === "daily_full", r.code);
const realNow = Date.now;
Date.now = () => realNow() + 86_400_000;
r = await daily(B.address);
check("체크인: 다음 날 B → 적립", r.status === "paid", `${r.status} ${r.code ?? ""}`);
check("연속 보너스: B 는 첫날을 못 했으니 아직", !(r.streak ?? []).some((s: any) => s.status === "paid"), JSON.stringify(r.streak));
r = await daily(A.address);
check("체크인: 다음 날 A → 그날 자리도 찼다", r.code === "daily_full", r.code);
/* 사흘째 B — 이틀 연속(둘째 날 · 사흘째) → 보너스 */
Date.now = () => realNow() + 2 * 86_400_000;
r = await daily(B.address);
check("체크인: 사흘째 B → 적립", r.status === "paid", `${r.status} ${r.code ?? ""}`);
check("연속 보너스: B 2일 연속 → 같이 적립", (r.streak ?? []).some((s: any) => s.status === "paid" && s.termId === 7), JSON.stringify(r.streak));
check(
  "연속 보너스: 체인에 streak:<지갑>:<날> 이 남았다",
  await onchain.readWorkUsed(cid, (await import("viem")).keccak256((await import("viem")).toHex(`streak:${B.address.toLowerCase()}:${(await import("../lib/core/mission")).dailyKey(Date.now())}`))),
);
check("연속 보너스: B 받은 건수 1", (await onchain.readUnitsClaimed(cid, 7, B.address)) === 1);
Date.now = realNow;
check("체크인: 체인에 daily:<지갑>:<날> 이 남았다", await onchain.readWorkUsed(cid, (await import("viem")).keccak256((await import("viem")).toHex(`daily:${A.address.toLowerCase()}:${(await import("../lib/core/mission")).dailyKey(Date.now())}`))));

/*
 * 잔고 — 300 × 2 + 1000 + 50 + 70 + 20 + 참여 보상 100 + 체크인 10.
 * A 는 /api/join 을 안 거치고 직접 참여시켜 참여 보상이 없었다 — 첫 청구 때 빠진 참여 보상을 메운다 (`openClaim`)
 */
const cl = await onchain.readClaimable(A.address, NPT);
check("A 받을 수 있는 잔고 = 1,857 NPT (빠진 참여 보상 100 을 메움 · 체크인 10 · 예약 미션 7)", cl === parseUnits("1857", 18), formatUnits(cl ?? 0n, 18));
const used = await onchain.readWorkUsed(cid, (await import("viem")).keccak256((await import("viem")).toHex(`tx:${goodTx.toLowerCase()}`)));
check("체인에 근거 열쇠 tx:<해시> 가 남았다", used);

/* 마감 뒤 tx 는 막힌다 */
await test.increaseTime({seconds: 8 * 86400});
await test.mine({blocks: 1});
const lateTx = await aw.writeContract({address: NPT, abi: erc20, functionName: "transfer", args: [D.address, 4n]});
await pub.waitForTransactionReceipt({hash: lateTx});
const {checkTxMission} = await import("../lib/server/txMission");
const chainNow = await (await import("../lib/server/chainCampaign")).readChainCampaign(cid);
const metas = await onchain.readCampaignMetasFor(chainNow!);
const txMission = metas!.find((m: any) => m.terms[1]?.mission)!.terms[1].mission!;
const v = await checkTxMission({hash: lateTx, mission: txMission, recipient: A.address, deadline: chainNow!.deadline});
check("마감 뒤 tx → tx_too_late", !v.ok && v.code === "tx_too_late", JSON.stringify(v));

console.log(`\n${pass} passed · ${failN} failed`);
process.exit(failN ? 1 : 0);
