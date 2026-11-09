/**
 * `newPartnerCampaign.mts` 를 GIWA 포크에서 **DRY 없이 그대로** 돌려 본다 — 잔고 확인 · 예치 · 메타(EAS) · 마감 맞추기까지.
 * 그 뒤 체인에 올라간 미션으로 판정한다: 참여 · 트윗 규칙(두 계정 태그 · 코드) · 퀴즈 API.
 *
 * 예치 뒤에는 미션 · 문구를 못 바꾸므로, 시작일에 실제로 돌리기 전에 이걸 먼저 통과시킨다.
 * 키가 필요 없다 — 광고주 · 어테스터를 새로 만들고, v2 소유자를 impersonate 해서 믿는 어테스터로 올린다.
 * 퀴즈 잠그기(`/api/mission/quiz-lock`)는 운영 서버 대신 이 스크립트가 띄운 작은 서버가 받는다(같은 `lockAnswers`).
 *
 *   anvil --fork-url https://sepolia-rpc.giwa.io --fork-block-number <머리-10> --port 8547 \
 *     --compute-units-per-second 60 --retries 20 --fork-retry-backoff 3000 --timeout 60000 --silent &
 *   cd web && END=2027-01-15 npx tsx tools/qaPartnerFork.mts
 *
 * 트윗 · 7일 유지는 X 를 관측해야 해서 포크에서 API 째로는 못 돈다. 규칙 판정(`checkBrief`)까지만 본다.
 */
import {createServer} from "node:http";
import {createPublicClient, createTestClient, createWalletClient, formatUnits, http, parseAbi, parseUnits, type Address} from "viem";
import {generatePrivateKey, privateKeyToAccount} from "viem/accounts";

const RPC = "http://127.0.0.1:8547";
const V2 = "0x431333FF1FacB1224b30d13155FAc87Adf468Aa0" as Address;
const NPT = "0x0Fb37512EB43FAC134b2c0a0F9ec36D278F9b19A" as Address;
/** NPT 는 10억 고정 · 발행 함수가 없다. 포크 안에서만 배포 키 잔고를 시험 광고주에게 옮긴다 */
const DEPLOYER = "0x0E260345BAACF04437775dD407DD63e05772f4a1" as Address;
const FUND = parseUnits("1500000", 18);
const OWNER = "0x27FcceD6B858ACD6d620D72a546C66623cA9755E" as Address;
const ANSWERS = ["A", "B", "C"];

const brandKey = generatePrivateKey();
const brand = privateKeyToAccount(brandKey);
const attKey = generatePrivateKey();
const attAcc = privateKeyToAccount(attKey);
const A = privateKeyToAccount(generatePrivateKey());
const B = privateKeyToAccount(generatePrivateKey());

/* 환경을 먼저 — `lib/server/quiz` 는 불러오는 순간 비밀을 읽는다 */
Object.assign(process.env, {
  NEXT_PUBLIC_GIWA_RPC: RPC,
  NEXT_PUBLIC_ESCROW_ADDRESS: "0xD8D6c2cc3c9F85D902DdAaefa30597C87D0f6251",
  NEXT_PUBLIC_ATTESTOR_ADDRESS: attAcc.address,
  ATTESTOR_PRIVATE_KEY: attKey,
  SOCIAL_SCHEMA_UID: "0xf0ca456e54eaa1c6ed15c2b6967fa5a60c1c47d1718532bfc20f46fc489591df",
  CREDENTIAL_SCHEMA_UID: "0x5ff3603d2f569ee5324167478fe051361d1b41d64468c580530777098abcabab",
  INDEXER_URL: "",
  SESSION_SECRET: "qa-session-secret-0123456789",
  NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID: "",
  PRIVATE_KEY: brandKey,
  /* 시작일 검사만 비켜 간다 — 오늘 시작으로 돌린다. 마감은 실제 값 */
  START: new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10),
  END: process.env.END || "2027-01-15",
  QUIZ_ANSWERS: ANSWERS.join(","),
});
delete process.env.DRY;

/* 퀴즈 잠그기만 받는 서버 — 운영 서버를 부르면 운영 비밀로 잠겨 포크의 퀴즈 API 가 못 맞힌다 */
const {lockAnswers} = await import("../lib/server/quiz");
const stub = createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    res.setHeader("content-type", "application/json");
    if (req.url === "/api/session/nonce") return res.end(JSON.stringify({nonce: "qa"}));
    if (req.url === "/api/session") return res.end("{}");
    if (req.url === "/api/mission/quiz-lock") return res.end(JSON.stringify({status: "ok", ...lockAnswers(JSON.parse(raw).answers)}));
    res.statusCode = 404;
    res.end("{}");
  });
});
await new Promise<void>((ok) => stub.listen(0, "127.0.0.1", ok));
const SITE = `http://127.0.0.1:${(stub.address() as {port: number}).port}`;
process.env.SITE = SITE;


const chain = {id: 91342, name: "fork", nativeCurrency: {name: "E", symbol: "E", decimals: 18}, rpcUrls: {default: {http: [RPC]}}} as const;
const test = createTestClient({chain, mode: "anvil", transport: http(RPC)});
const pub = createPublicClient({chain, transport: http(RPC)});

let pass = 0,
  failN = 0;
function check(name: string, ok: boolean, extra = "") {
  console.log(`${ok ? "✅" : "❌"} ${name}${extra ? " — " + extra : ""}`);
  ok ? pass++ : failN++;
}

for (const a of [attAcc.address, brand.address, OWNER]) await test.setBalance({address: a, value: parseUnits("10", 18)});
await test.impersonateAccount({address: OWNER});
const ownerW = createWalletClient({account: OWNER, chain, transport: http(RPC)});
await pub.waitForTransactionReceipt({
  hash: await ownerW.writeContract({address: V2, abi: parseAbi(["function setTrustedAttestor(address,bool)"]), functionName: "setTrustedAttestor", args: [attAcc.address, true]}),
});

await test.impersonateAccount({address: DEPLOYER});
await test.setBalance({address: DEPLOYER, value: parseUnits("10", 18)});
const depW = createWalletClient({account: DEPLOYER, chain, transport: http(RPC)});
await pub.waitForTransactionReceipt({
  hash: await depW.writeContract({address: NPT, abi: parseAbi(["function transfer(address,uint256) returns (bool)"]), functionName: "transfer", args: [brand.address, FUND]}),
});

const v2abi = parseAbi(["function nextCampaignId() view returns (uint256)"]);
const before = Number(await pub.readContract({address: V2, abi: v2abi, functionName: "nextCampaignId"}));

console.log("── newPartnerCampaign.mts (DRY 없이) ──");
await import("./newPartnerCampaign.mts");
console.log("──────────────────────────────────────");

const cid = Number(await pub.readContract({address: V2, abi: v2abi, functionName: "nextCampaignId"})) - 1;
check("v2 에 새 캠페인이 생겼다", cid === before && cid >= 1_000_000, `#${cid}`);

const onchain = await import("../lib/chain/onchain");
const {readChainCampaign} = await import("../lib/server/chainCampaign");
const c = (await readChainCampaign(cid))!;
check("광고주 = 예치 지갑", c.brand.toLowerCase() === brand.address.toLowerCase());
check("항목 4개", c.terms.length === 4, String(c.terms.length));
const endSec = Math.floor(Date.UTC(...((process.env.END!.split("-").map(Number) as [number, number, number]).map((v, i) => (i === 1 ? v - 1 : v)) as [number, number, number]), -9) / 1000) + 86_399;
check("마감 = END 23:59:59 KST", Number(c.deadline) === endSec, `${c.deadline} vs ${endSec}`);
const escrowed = await pub.readContract({address: NPT, abi: parseAbi(["function balanceOf(address) view returns (uint256)"]), functionName: "balanceOf", args: [brand.address]});
check("150만 NPT 를 다 예치했다 (광고주 잔고 0)", escrowed === 0n, formatUnits(escrowed, 18));

const metas = (await onchain.readCampaignMetasFor(c))!;
const meta = metas.find((m) => m.terms?.length === 4);
check("미션 메타(EAS)를 읽었다", !!meta, String(metas?.length));
const terms = meta!.terms;
check("미션 순서 = join · tweet · keep_post · quiz", terms.map((t) => t.mission?.template).join() === "join,tweet,keep_post,quiz", terms.map((t) => t.mission?.template).join());
check("7일 유지의 기준 = 트윗(1)", String(terms[2].mission?.params.source) === "1" && String(terms[2].mission?.params.days) === "7");

/* 트윗 판정 — 체인에 올라간 규칙으로 */
const {checkBrief} = await import("../lib/core/brief");
const {tweetDraft} = await import("../lib/core/mission");
const camp = {terms, rules: [], discountCode: ""} as any;
const verdict = (body: string) => checkBrief(body, camp, 1);
const allPass = (body: string) => verdict(body).every((r) => r.state === "pass");
const tw = terms[1].mission!;
for (let k = 0; k < 3; k++) {
  const body = tweetDraft(tw, null, null, k, "https://narupay.com/naru?ref=qa", 142);
  check(`트윗 후보 ${k + 1} 초안 그대로 → 규칙 전부 통과`, allPass(body), JSON.stringify(verdict(body).map((r) => r.state)));
}
const base = tweetDraft(tw, null, null, 0);
check("멤버 번호 후보 → #142 로 바뀐다", tweetDraft(tw, null, null, 2, null, 142).startsWith("NARU 멤버 #142 "));
const noNum = tweetDraft(tw, null, null, 2, null, null);
check("번호를 모르면 → 그 후보를 건너뛴다 ({member} · # 이 안 남는다)", !noNum.includes("{member}") && !noNum.includes("#") && allPass(noNum), noNum.split("\n")[0]);
check("@hodlerstation 을 빼면 → 탈락", !allPass(base.replace("@hodlerstation", "")));
check("@narupay_com 을 빼면 → 탈락", !allPass(base.replace("@narupay_com", "")));
check("코드 NARU-HS 를 빼면 → 탈락", !allPass(base.replace("NARU-HS", "")));
/* 미션은 수익 약속 · #ad 를 판정하지 않는다 (`enforcedRules` · 2026-10-29). `noPromise` 는 해시에만 남는다 */
check("판정 규칙 = 태그 · 코드 둘뿐 (수익 약속은 미션에서 안 본다)", verdict(base).length === 2 && allPass(base + "\n수익 보장"));
check("대소문자 다른 태그(@HodlerStation)도 통과", allPass(base.replace("@hodlerstation", "@HodlerStation")));

/* 참여 + 퀴즈 — API 핸들러째로 */
const att = await import("../lib/server/attestor");
const {signSession, newSession} = await import("../lib/server/session");
const quizApi = (await import("../pages/api/mission/quiz")).default;
const cookie = (addr: Address) => ({naru_session: signSession(newSession(`qa-${addr}`, "", addr))});
async function call(api: any, who: Address, body: object) {
  let status = 200,
    json: any = null;
  const res: any = {status(code: number) { status = code; return res; }, json(j: any) { json = j; return res; }, setHeader() {}};
  await api({method: "POST", body, headers: {}, cookies: cookie(who)} as any, res);
  return {http: status, ...(json ?? {})};
}
const cred = {score: 0, followers: 50, category: "", platform: "X"};
for (const who of [A, B]) await att.joinOnchain({campaignId: cid, influencer: who.address, credential: cred});
const quiz = (who: Address, answers: string[]) => call(quizApi, who, {campaignId: cid, termId: 3, answers});
let r = await quiz(B.address, ["A", "A", "C"]);
check("퀴즈 오답 → quiz_wrong", r.code === "quiz_wrong", `${r.code} ${r.left ?? ""}`);
r = await quiz(A.address, ["a", " B ", "c"]);
check("퀴즈 정답 A,B,C (대소문자 · 공백 무관) → 적립", r.status === "paid", `${r.status} ${r.code ?? ""}`);
r = await quiz(A.address, ANSWERS);
check("퀴즈 다시 → 막힘 (1인 1회)", r.status !== "paid", `${r.status} ${r.code ?? ""}`);

const cl = await onchain.readClaimable(A.address, NPT);
check("A 받을 수 있는 잔고 = 참여 500 + 퀴즈 500", cl === parseUnits("1000", 18), formatUnits(cl ?? 0n, 18));

stub.close();
console.log(`\n${pass} passed · ${failN} failed`);
process.exit(failN ? 1 : 0);
