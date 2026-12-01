/**
 * Vorda 2회차(#1000028)의 퀴즈를 Vorda 가 보낸 문항으로 바꾼다 — 항목 11 을 붙이고 옛 퀴즈 3 은 내린다(`RETIRED_TERMS`).
 * 문항은 `QUIZ_V2`(campaign.mts). 보상 · 자리 · 기간은 옛 퀴즈와 같다(100 NPT × 5,000, 12/7~12/20).
 *
 * 순서는 `addVordaTerms.mts` 와 같다 — **서버 배포(RETIRED_TERMS) 먼저, 그다음 메타, 마지막에 체인.**
 * 답은 운영 서버 비밀로 잠근다(`/api/mission/quiz-lock` — 프로젝트 지갑으로 로그인). 답은 파일에 안 남긴다.
 * 메타가 이미 올라갔으면 그 메타의 답 해시를 그대로 쓴다(잠글 때마다 소금이 바뀌어 해시가 달라진다).
 *
 *   cd web && eval "$(../script/env-keychain.sh project)"
 *   DRY=1 npx tsx tools/vorda/addVordaQuiz.mts
 *   QUIZ_ANSWERS=<답1>,…,<답5> npx tsx tools/vorda/addVordaQuiz.mts
 *   SKIP_META=1 npx tsx tools/vorda/addVordaQuiz.mts      # 메타는 올라갔는데 체인 추가에서 멈췄을 때
 */
import {createPublicClient, createWalletClient, http, parseAbi, parseUnits} from "viem";
import {generatePrivateKey, privateKeyToAccount} from "viem/accounts";
import type {EthereumProvider} from "../../lib/chain";
import {CHAIN_ENABLED, GIWA_SEPOLIA, isRetiredTerm} from "../../lib/chain";
import {campaignFromChain, metaVerified} from "../../lib/chain/campaignMeta";
import {addMissionTerm, publishCampaignMeta} from "../../lib/chain/fund";
import {readCampaignMetasFor, readChainCampaign} from "../../lib/chain/onchain";
import {draftToTerm} from "../../lib/core/catalog";
import {missionAccessProblem, missionHash, missionTermsProblem} from "../../lib/core/mission";
import type {Campaign} from "../../lib/core/types";
import {loginMessage} from "../../lib/identity/signedMessages";
import {ko} from "../../lib/i18n/ko";
import {QUIZ_V2, vordaQuizV2Draft} from "./campaign.mjs";

const RPC = process.env.NEXT_PUBLIC_GIWA_RPC || "https://sepolia-rpc.giwa.io";
const SITE = process.env.SITE || "https://narupay.com";
const DRY = !!process.env.DRY;
const CAMPAIGN = 1_000_028;
/** 이 수일 때만 붙인다(두 번 돌려도 두 번 안 붙는다) */
const BASE_TERMS = 11;
const REPLACES = [3];
const PROJECT_WALLET = "0x27369b9F11645107A656681B0e2Af0031541Cd7d";

if (!CHAIN_ENABLED) throw new Error("NEXT_PUBLIC_ESCROW_ADDRESS 가 없다");
if (!DRY && !process.env.PRIVATE_KEY) throw new Error('PRIVATE_KEY 가 없다 — eval "$(../script/env-keychain.sh project)"');
const account = privateKeyToAccount((process.env.PRIVATE_KEY || generatePrivateKey()) as `0x${string}`);
if (!DRY && account.address.toLowerCase() !== PROJECT_WALLET.toLowerCase()) throw new Error(`프로젝트 지갑 키가 아니다: ${account.address}`);
for (const t of REPLACES) if (!isRetiredTerm(CAMPAIGN, t)) throw new Error(`항목 ${t} 이 RETIRED_TERMS 에 없다 — 서버부터 배포한다`);

const chain = {id: GIWA_SEPOLIA.id, name: GIWA_SEPOLIA.name, nativeCurrency: GIWA_SEPOLIA.currency, rpcUrls: {default: {http: [RPC]}}} as const;
const pub = createPublicClient({chain, transport: http(RPC, {timeout: 60_000})});
const wallet = createWalletClient({account, chain, transport: http(RPC, {timeout: 60_000})});

/** 브라우저 지갑 자리에 끼우는 껍데기 (`addVordaTerms.mts` 와 같다) */
const provider: EthereumProvider = {
  async request({method, params}) {
    if (method === "eth_call") {
      const [call] = params as [{to: `0x${string}`; data: `0x${string}`}];
      return (await pub.call({to: call.to, data: call.data})).data ?? "0x";
    }
    if (method === "eth_sendTransaction") {
      const [tx] = params as [{to: `0x${string}`; data: `0x${string}`}];
      return wallet.sendTransaction({to: tx.to, data: tx.data});
    }
    if (method === "eth_getTransactionReceipt") {
      try {
        const r = await pub.getTransactionReceipt({hash: (params as [`0x${string}`])[0]});
        return {status: r.status === "success" ? "0x1" : "0x0"};
      } catch {
        return null;
      }
    }
    throw new Error(`지원하지 않는 메서드: ${method}`);
  },
};

async function lockQuiz(): Promise<string> {
  const answers = (process.env.QUIZ_ANSWERS ?? "").split(",").map((a) => a.trim()).filter(Boolean);
  if (answers.length !== QUIZ_V2.length) throw new Error(`QUIZ_ANSWERS 는 답 ${QUIZ_V2.length}개 (쉼표)`);
  let cookie = "";
  const keep = (r: Response) => {
    const jar = new Map(cookie.split("; ").filter(Boolean).map((c) => [c.split("=")[0], c] as const));
    for (const c of r.headers.getSetCookie?.() ?? []) jar.set(c.split("=")[0], c.split(";")[0]);
    cookie = [...jar.values()].join("; ");
  };
  const n = await fetch(`${SITE}/api/session/nonce`);
  keep(n);
  const {nonce} = (await n.json()) as {nonce: string};
  const signature = await account.signMessage({message: loginMessage(nonce)});
  const s = await fetch(`${SITE}/api/session`, {method: "POST", headers: {"content-type": "application/json", cookie}, body: JSON.stringify({address: account.address, signature, nonce})});
  keep(s);
  if (!s.ok) throw new Error(`로그인 실패 ${s.status}`);
  const r = await fetch(`${SITE}/api/mission/quiz-lock`, {method: "POST", headers: {"content-type": "application/json", cookie}, body: JSON.stringify({answers})});
  const body = (await r.json()) as {status: string; answerHash?: string};
  if (body.status !== "ok" || !body.answerHash) throw new Error(`퀴즈 잠그기 실패: ${JSON.stringify(body)}`);
  return body.answerHash;
}

const onchain = await readChainCampaign(CAMPAIGN);
if (!onchain) throw new Error(`#${CAMPAIGN} 를 못 읽었다`);
if (onchain.brand.toLowerCase() !== PROJECT_WALLET.toLowerCase()) throw new Error(`광고주가 프로젝트 지갑이 아니다: ${onchain.brand}`);
const meta = (await readCampaignMetasFor(onchain))?.filter((m) => metaVerified(m, onchain)).at(-1);
if (!meta) throw new Error(`#${CAMPAIGN} 의 맞는 메타가 없다`);
const done = onchain.terms.length - BASE_TERMS;
if (done < 0 || done > 1) throw new Error(`체인 항목이 ${onchain.terms.length}개다 — ${BASE_TERMS}~${BASE_TERMS + 1}개일 때만 돈다`);

/* 메타에 이미 붙은 퀴즈가 있으면 그 답 해시를 쓴다 — 문항이 같아야 한다 */
const metaQuiz = meta.terms[BASE_TERMS]?.mission;
const metaHasQuiz = metaQuiz?.template === "quiz";
if (metaHasQuiz && JSON.stringify(metaQuiz.params.questions) !== JSON.stringify(QUIZ_V2)) throw new Error("올라간 메타의 퀴즈 문항이 지금 초안과 다르다");
if (metaHasQuiz && !process.env.SKIP_META) throw new Error("메타에 이미 새 퀴즈가 있다 — SKIP_META=1 로 체인만 붙인다");
if (!metaHasQuiz && process.env.SKIP_META) throw new Error("메타에 새 퀴즈가 없다 — SKIP_META 없이 돌린다");
const answerHash = metaHasQuiz ? String(metaQuiz.params.answerHash) : DRY ? "0x" + "0".repeat(64) : await lockQuiz();

const base: Campaign = {...campaignFromChain(onchain, meta), tokenAddress: meta.tokenAddress};
const term = draftToTerm(vordaQuizV2Draft(answerHash), BASE_TERMS, ko.project.admin.rule);
if (done === 1) {
  if (onchain.terms[BASE_TERMS].briefHash.toLowerCase() !== missionHash(term.mission!).toLowerCase()) throw new Error(`체인의 항목 ${BASE_TERMS} 이 지금 초안과 다르다`);
  console.log(`#${CAMPAIGN} 에 이미 붙어 있다`);
  process.exit(0);
}
const kept = {...base, terms: base.terms.slice(0, BASE_TERMS)};
const all = [...kept.terms, term];
const problem = missionTermsProblem(all) ?? missionAccessProblem(kept.access, all);
if (problem) throw new Error(`미션 검사 실패: ${problem}`);

console.log(`광고주  ${account.address}`);
console.log(`캠페인  #${CAMPAIGN} ${kept.title}`);
for (const [i, t] of all.entries()) {
  const tag = i === BASE_TERMS ? "＋" : isRetiredTerm(CAMPAIGN, i) ? "－" : " ";
  console.log(`${tag} ${i} ${t.mission!.params.title ?? t.mission!.template} · ${t.unitPrice} × ${t.maxUnits} · ${missionHash(t.mission!).slice(0, 10)}`);
}
console.log(`퀴즈    ${QUIZ_V2.length}문항 · 답 해시 ${answerHash.slice(0, 12)}…${metaHasQuiz ? " (메타에서)" : ""}`);
console.log(`예치    ${term.budget.toLocaleString()} NPT`);
if (DRY) process.exit(0);

/* NPT 는 발행량 고정이다 — 모자라면 멈춘다 */
const erc20 = parseAbi(["function balanceOf(address) view returns (uint256)"]);
const have = await pub.readContract({address: kept.tokenAddress as `0x${string}`, abi: erc20, functionName: "balanceOf", args: [account.address]});
if (have < parseUnits(String(term.budget), 18)) throw new Error(`프로젝트 지갑 NPT 가 모자라다`);

if (process.env.SKIP_META) {
  console.log("메타    건너뜀 (SKIP_META)");
} else {
  const published = await publishCampaignMeta(provider, account.address, {...kept, terms: all}, CAMPAIGN);
  if (published.error) throw new Error(`메타 발급 실패 (체인은 안 바뀌었다): ${published.error}`);
  console.log(`메타    tx ${published.txHash}`);
}
const r = await addMissionTerm(provider, account.address, kept, term);
if (!r.ok) throw new Error(`항목 ${BASE_TERMS} 추가 실패: ${r.error} — 메타는 이미 올라가 있다. 잠시 뒤 SKIP_META=1 로 다시`);
console.log(`항목 ${BASE_TERMS} 추가 · tx ${r.txHash}`);
console.log(`\n#${CAMPAIGN} 퀴즈를 바꿨다 → /naru`);
