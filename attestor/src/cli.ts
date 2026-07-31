import {
  BaseError,
  ContractFunctionRevertedError,
  formatEther,
  keccak256,
  parseAbi,
  parseEther,
  stringToHex,
  type Address,
  type Hex,
} from "viem";
import {loadObserveAdapter, loadTokenAddress, txUrl, addressUrl} from "./config.js";
import {makeClients} from "./chain/clients.js";
import {attest, encodePreApproval, encodeSocialProof} from "./chain/eas.js";
import {REVERT_HELP, pay, readCampaign, readTerm} from "./chain/escrow.js";
import {parseXPostId} from "./observe/types.js";
import {
  auditPublished,
  briefHash,
  conditionHash,
  precheckDraft,
  snapshotHash,
  type DeterministicRules,
  type MatchMode,
} from "./rules/conditions.js";

/*//////////////////////////////////////////////////////////////
                          인자 파싱
//////////////////////////////////////////////////////////////*/

type Args = {_: string[]; [key: string]: string | string[] | boolean};

function parseArgs(argv: string[]): Args {
  const args: Args = {_: []};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i]!;
    if (!token.startsWith("--")) {
      args._.push(token);
      continue;
    }
    const key = token.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith("--")) {
      args[key] = true;
      continue;
    }
    // 같은 플래그를 여러 번 주면 배열로 모은다 (--must-include 용)
    const existing = args[key];
    if (typeof existing === "string") args[key] = [existing, next];
    else if (Array.isArray(existing)) existing.push(next);
    else args[key] = next;
    i++;
  }
  return args;
}

function str(args: Args, key: string): string | undefined {
  const v = args[key];
  return typeof v === "string" ? v : undefined;
}

function list(args: Args, key: string): string[] {
  const v = args[key];
  if (typeof v === "string") return [v];
  if (Array.isArray(v)) return v;
  return [];
}

function requireStr(args: Args, key: string): string {
  const v = str(args, key);
  if (!v) throw new Error(`--${key} 가 필요합니다`);
  return v;
}

function rulesFrom(args: Args): DeterministicRules {
  const minLength = str(args, "min-length");
  return {
    mustInclude: list(args, "must-include"),
    mustNotInclude: list(args, "must-not-include"),
    minLength: minLength ? Number(minLength) : undefined,
    expectedHandle: str(args, "handle"),
  };
}

/*//////////////////////////////////////////////////////////////
                          출력 헬퍼
//////////////////////////////////////////////////////////////*/

const OK = "✓";
const NO = "✗";

function printJudgement(checks: {label: string; passed: boolean; detail?: string}[]) {
  for (const c of checks) {
    console.log(`   ${c.passed ? OK : NO} ${c.label}${c.detail ? ` — ${c.detail}` : ""}`);
  }
}

/*//////////////////////////////////////////////////////////////
                  observe — 온체인 쓰기 없이 확인만
//////////////////////////////////////////////////////////////*/

/*//////////////////////////////////////////////////////////////
        precheck — 게시 전 "이 글 올리면 달성되나" 사전 체크
//////////////////////////////////////////////////////////////*/

/**
 * 게시 전에 초안이 브리프를 통과하는지 답한다 (PROTOCOL §5.2 3단계).
 *
 * 여기서 통과 → 브랜드 승인 → 지급 보장이다.
 * 인플루언서가 "만들고 못 받을 리스크"를 0으로 만드는 것이 이 단계의 존재 이유다.
 */
async function cmdPrecheck(args: Args) {
  const draft = args._[1] ?? str(args, "text");
  if (!draft) throw new Error('사용법: pnpm precheck "초안 본문" [--must-include …]');

  const rules = rulesFrom(args);
  const result = precheckDraft(draft, rules);

  console.log(`\n초안 검사 — ${result.passed ? "통과" : "미통과"}`);
  printJudgement(result.checks);

  console.log(`\ndraftHash : ${result.draftHash}`);
  console.log(`briefHash : ${briefHash(rules)}`);
  console.log(`정규화 본문: ${result.canonical.slice(0, 200)}`);

  if (result.passed) {
    console.log("\n이대로 게시하면 결정적 규칙은 전부 충족합니다.");
    console.log("브랜드 승인(정성 검토) 후 pnpm approve 로 사전승인을 발급하세요.");
  } else {
    console.log("\n✗ 표시된 항목을 고쳐야 지급 조건을 충족합니다.");
    process.exitCode = 1;
  }
}

/*//////////////////////////////////////////////////////////////
          approve — 브랜드 승인 → ContentPreApproval 발급
//////////////////////////////////////////////////////////////*/

/**
 * 사전승인 어테스테이션을 발급한다 (PROTOCOL §5.2 6단계).
 *
 * 이게 발급되면 브랜드는 사후에 "마음에 안 든다"로 지급을 거부할 수 없다.
 * 정성 판정을 사후 분쟁이 아니라 사전 합의로 옮기는 것이 §5의 핵심이다.
 */
async function cmdApprove(args: Args) {
  const draft = args._[1] ?? str(args, "text");
  if (!draft) throw new Error('사용법: pnpm approve "초안 본문" --kol 0x… [--must-include …]');
  const kol = requireStr(args, "kol") as Address;

  const rules = rulesFrom(args);
  const result = precheckDraft(draft, rules);

  console.log(`\n초안 검사 — ${result.passed ? "통과" : "미통과"}`);
  printJudgement(result.checks);
  if (!result.passed) {
    console.log("\n미통과 초안은 승인할 수 없습니다. 결정적 규칙을 먼저 통과시키세요.");
    process.exitCode = 1;
    return;
  }

  const clients = makeClients();
  const preApprovalSchema = requireStr(args, "schema") as Hex;

  console.log("\nContentPreApproval 발급 중…");
  const {uid, txHash} = await attest(clients, {
    schemaUid: preApprovalSchema,
    recipient: kol,
    data: encodePreApproval({
      briefHash: briefHash(rules),
      draftHash: result.draftHash,
      influencer: kol,
      approvedAt: BigInt(Math.floor(Date.now() / 1000)),
      checksPassed: result.checksPassed,
      briefUri: ZERO32,
    }),
  });

  console.log(`  uid : ${uid}`);
  console.log(`  tx  : ${txUrl(txHash)}`);
  console.log(`\n게시 후 이 UID를 --preapproval 로 넘기세요:`);
  console.log(`  pnpm attest <URL> --campaign N --term M --kol ${kol} --preapproval ${uid}`);
  console.log(`\n승인 시점 정규화 본문 (사후 동일성 대조용, 그대로 보관하세요):`);
  console.log(`  ${result.canonical}`);
}

async function cmdObserve(args: Args) {
  const url = args._[1];
  if (!url) throw new Error("사용법: pnpm observe <게시물 URL> [--handle …] [--must-include …]");

  const adapter = loadObserveAdapter();
  const postId = parseXPostId(url);

  console.log(`\n관측 경로 : ${adapter.name} (sourceKind=${adapter.sourceKind})`);
  console.log(`게시물 ID : ${postId}\n`);

  const result = await adapter.getPost(postId);

  if (result.status === "unavailable") {
    // ⚠️ 미달성이 아니라 판정 보류다 (RULES.md §3.2)
    console.log(`판정 보류 — 관측 실패: ${result.reason}`);
    console.log("관측 실패를 미달성으로 처리하지 않는다. 재시도하거나 다른 경로를 쓴다.");
    process.exitCode = 2;
    return;
  }
  if (result.status === "deleted") {
    console.log("게시물 없음 (삭제·비공개·미존재)");
    process.exitCode = 3;
    return;
  }

  const obs = result.observation;
  console.log(`작성자    : @${obs.authorHandle}`);
  console.log(`작성 시각 : ${obs.createdAt ? new Date(obs.createdAt * 1000).toISOString() : "알 수 없음"}`);
  console.log(`지표      : ${JSON.stringify(obs.metrics)}`);
  console.log(`본문      : ${obs.text.replace(/\n/g, " ").slice(0, 160)}`);
  console.log(`snapshotHash: ${snapshotHash(obs.raw)}`);

  const audit = auditPublished(obs, rulesFrom(args), {
    mode: (str(args, "match") as MatchMode) ?? "exact",
    approvedCanonical: str(args, "approved-text"),
  });
  console.log(`\n사후 검수 — ${audit.payable ? "지급 가능" : "지급 불가"}`);
  printJudgement(audit.checks);
  console.log(`publishedHash: ${audit.publishedHash}`);
  if (audit.difference) {
    console.log(`\n승인본과 다른 지점 (${audit.difference.index}번째 글자):`);
    console.log(`  승인: ${audit.difference.expected}`);
    console.log(`  게시: ${audit.difference.actual}`);
  }
  if (!audit.payable) process.exitCode = 1;
}

/*//////////////////////////////////////////////////////////////
              attest — 관측 → 판정 → 발급 → 지급
//////////////////////////////////////////////////////////////*/

async function cmdAttest(args: Args) {
  const url = args._[1];
  if (!url) throw new Error("사용법: pnpm attest <게시물 URL> --campaign N --term M --kol 0x…");

  const campaignId = BigInt(requireStr(args, "campaign"));
  const termId = BigInt(requireStr(args, "term"));
  const kol = requireStr(args, "kol") as Address;

  const clients = makeClients();
  const adapter = loadObserveAdapter();
  const postId = parseXPostId(url);

  // 0) 캠페인이 이 어테스터를 신뢰하는지 먼저 확인한다.
  //    EAS는 permissionless라 발급 자체는 되지만, attestor가 다르면 pay()가 막힌다
  const campaign = await readCampaign(clients, campaignId);
  if (campaign.attestor.toLowerCase() !== clients.account.address.toLowerCase()) {
    throw new Error(
      `캠페인 ${campaignId}의 attestor는 ${campaign.attestor} 입니다. ` +
        `현재 키(${clients.account.address})로는 지급되지 않습니다.`,
    );
  }
  const term = await readTerm(clients, campaignId, termId);

  console.log(`\n어테스터  : ${clients.account.address}`);
  console.log(`관측 경로 : ${adapter.name} (sourceKind=${adapter.sourceKind})`);
  console.log(`캠페인 ${campaignId} / Term ${termId} — 정액 ${formatEther(term.unitPrice)} mKRW\n`);

  // 1) 관측
  const result = await adapter.getPost(postId);
  if (result.status === "unavailable") {
    console.log(`판정 보류 — 관측 실패: ${result.reason}`);
    console.log("발급하지 않는다. 관측 실패를 미달성으로 처리하지 않는다 (RULES.md §3.2).");
    process.exitCode = 2;
    return;
  }
  if (result.status === "deleted") {
    console.log("게시물 없음 — 발급하지 않는다.");
    process.exitCode = 3;
    return;
  }
  const obs = result.observation;

  // 2) 사후 검수 — 이 결과가 정산 여부를 결정한다 (PROTOCOL §5.2 9단계)
  const audit = auditPublished(obs, rulesFrom(args), {
    mode: (str(args, "match") as MatchMode) ?? "exact",
    approvedCanonical: str(args, "approved-text"),
  });
  console.log(`사후 검수 — ${audit.payable ? "지급 가능" : "지급 불가"}`);
  printJudgement(audit.checks);
  if (audit.difference) {
    console.log(`\n승인본과 다른 지점 (${audit.difference.index}번째 글자):`);
    console.log(`  승인: ${audit.difference.expected}`);
    console.log(`  게시: ${audit.difference.actual}`);
  }
  if (!audit.payable) {
    console.log("\n검수 불통과 — 발급하지 않는다. 정산되지 않는다.");
    process.exitCode = 1;
    return;
  }

  const snapHash = snapshotHash(obs.raw);
  console.log(`\nsnapshotHash: ${snapHash}`);
  console.log("  ↳ 응답 원문의 해시. 제3자가 같은 게시물을 다시 조회해 대조할 수 있다.");

  // 3) EAS 발급
  const data = encodeSocialProof({
    campaignId,
    termId,
    units: 1n, // 조건 충족형은 정액 — units=1 (PROTOCOL §1.2)
    snapshotHash: snapHash,
    conditionHash: conditionHash("cond:post.published"),
    observedValue: 1n,
    sourceKind: obs.source.kind,
    postIdHash: keccak256(stringToHex(obs.postId)),
    observedAt: BigInt(obs.source.fetchedAt),
  });

  // Term에 requirePreApproval이 걸려 있으면 refUID가 유효한 사전승인을 가리켜야 한다.
  // 컨트랙트가 이를 강제하므로(§5.3), 없이 발급하면 pay()가 PreApprovalRequired로 막는다.
  const preapproval = str(args, "preapproval") as Hex | undefined;
  if (term.requirePreApproval && !preapproval) {
    throw new Error("이 Term은 사전승인이 필수입니다. --preapproval <UID> 를 넘기세요.");
  }

  console.log("\nEAS 어테스테이션 발급 중…");
  const {uid, txHash: attestTx} = await attest(clients, {
    schemaUid: clients.cfg.schemaUid,
    recipient: kol,
    data,
    refUID: preapproval,
  });
  console.log(`  uid : ${uid}`);
  console.log(`  tx  : ${txUrl(attestTx)}`);

  // 4) 지급 — permissionless라 백엔드가 대신 호출한다 (인플루언서 트랜잭션 0)
  console.log("\n지급 중…");
  const payTx = await pay(clients, {campaignId, termId, ref: uid});
  console.log(`  tx  : ${txUrl(payTx)}`);
  console.log(`\n완료 — ${kol} 지갑을 확인하세요`);
  console.log(`  ${addressUrl(kol)}`);
}

/*//////////////////////////////////////////////////////////////
            campaign — 시연용 캠페인 생성 + 예치
//////////////////////////////////////////////////////////////*/

const TOKEN_ABI = parseAbi([
  "function mint(address to, uint256 amount)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function balanceOf(address) view returns (uint256)",
]);

const CREATE_ABI = parseAbi([
  "struct Eligibility { uint32 minScore; uint32 minCategoryCount; uint64 minFollowers; uint64 maxAge; bytes32 category; bytes32 platform; }",
  "struct Term { bytes32 schema; bytes32 briefHash; uint128 unitPrice; uint120 maxUnitsPerInfluencer; bool requirePreApproval; uint128 budget; uint128 spent; address verifier; uint64 retentionPeriod; }",
  "function createCampaign(address token, address attestor, bytes32 rulesHash, uint64 deadline, uint32 claimGrace, uint32 disputeWindow, uint8 access, Eligibility elig, Term[] newTerms, address[] initialAllowlist) returns (uint256)",
]);

async function cmdCampaign(args: Args) {
  const clients = makeClients();
  const token = loadTokenAddress();

  const payout = parseEther(str(args, "payout") ?? "500000"); // 정액 50만 mKRW
  const seats = BigInt(str(args, "seats") ?? "10");
  const budget = payout * seats;
  const days = BigInt(str(args, "days") ?? "30");

  const deadline = BigInt(Math.floor(Date.now() / 1000)) + days * 86400n;

  console.log(`\n토큰 발행 + 승인 (${formatEther(budget)} mKRW)…`);
  const mintTx = await clients.walletClient.writeContract({
    address: token,
    abi: TOKEN_ABI,
    functionName: "mint",
    args: [clients.account.address, budget],
  });
  await clients.publicClient.waitForTransactionReceipt({hash: mintTx});

  const approveTx = await clients.walletClient.writeContract({
    address: token,
    abi: TOKEN_ABI,
    functionName: "approve",
    args: [clients.cfg.escrow, budget],
  });
  await clients.publicClient.waitForTransactionReceipt({hash: approveTx});

  // 사전승인을 요구하면 briefHash가 승인 어테스테이션과 일치해야 하므로
  // 캠페인의 브리프 규칙을 여기서 확정해 봉인한다 (PROTOCOL §5.3)
  const requirePreApproval = args["require-preapproval"] === true;
  const rules = rulesFrom(args);
  const brief = requirePreApproval ? briefHash(rules) : conditionHash("cond:post.published");

  // Term 0 — 게시글 작성 시 정액. maxUnitsPerInfluencer=1 이 1인 1회를 강제한다
  const term = {
    schema: clients.cfg.schemaUid,
    briefHash: brief,
    unitPrice: payout,
    maxUnitsPerInfluencer: 1n,
    requirePreApproval,
    budget,
    spent: 0n,
    verifier: "0x0000000000000000000000000000000000000000" as Address,
    retentionPeriod: 0n,
  };

  console.log("캠페인 생성 + 예치…");
  const {request, result} = await clients.publicClient.simulateContract({
    account: clients.account,
    address: clients.cfg.escrow,
    abi: CREATE_ABI,
    functionName: "createCampaign",
    args: [
      token,
      clients.account.address, // attestor = 이 키
      keccak256(stringToHex("rules.json@demo-post-published")),
      deadline,
      14 * 86400, // claimGrace 14일
      3 * 86400, // disputeWindow 3일
      0, // Access.Open
      {minScore: 0, minCategoryCount: 0, minFollowers: 0n, maxAge: 0n, category: ZERO32, platform: ZERO32},
      [term],
      [],
    ],
  });
  const createTx = await clients.walletClient.writeContract(request);
  await clients.publicClient.waitForTransactionReceipt({hash: createTx});

  console.log(`\n캠페인 ID : ${result}`);
  console.log(`Term      : 0 (게시글 작성 시 ${formatEther(payout)} mKRW, ${seats}명분)`);
  console.log(`사전승인   : ${requirePreApproval ? `필수 (briefHash ${brief})` : "불필요"}`);
  console.log(`예치       : ${formatEther(budget)} mKRW`);
  console.log(`마감       : ${new Date(Number(deadline) * 1000).toISOString()} (+14일 유예)`);
  console.log(`tx        : ${txUrl(createTx)}`);
  console.log(`\n다음:`);
  console.log(`  pnpm attest <게시물 URL> --campaign ${result} --term 0 --kol 0x…`);
}

const ZERO32 = ("0x" + "00".repeat(32)) as Hex;

/*//////////////////////////////////////////////////////////////
                            엔트리
//////////////////////////////////////////////////////////////*/

const USAGE = `
Naru 어테스터

브리프 규칙 플래그 (모든 명령 공통)
  --must-include <문구>      필수 포함 (여러 번 지정 가능)
  --must-not-include <문구>  금지어
  --min-length <n>           최소 길이
  --handle <핸들>            작성자 대조 (사후 전용)

── 게시 전 ──────────────────────────────────────────────
  pnpm precheck "초안 본문" [규칙…]
      이 글을 올리면 조건이 달성되는지 미리 판정한다. 온체인 쓰기 없음.

  pnpm approve "초안 본문" --kol 0x… --schema <PREAPPROVAL_SCHEMA_UID> [규칙…]
      브랜드 승인 → ContentPreApproval 어테스테이션 발급.
      발급 후에는 브랜드가 "마음에 안 든다"로 지급을 거부할 수 없다.

── 게시 후 ──────────────────────────────────────────────
  pnpm observe <URL> [규칙…] [--approved-text "승인본"] [--match exact|rules]
      사후 검수만 한다. 온체인 쓰기 없음.

  pnpm attest <URL> --campaign N --term M --kol 0x… [--preapproval <UID>] [규칙…]
      사후 검수 → EAS 발급 → 지급. 검수 불통과면 발급하지 않는다.

── 캠페인 ───────────────────────────────────────────────
  pnpm campaign [--payout 500000] [--seats 10] [--days 30] [--require-preapproval] [규칙…]
      시연용 캠페인을 만들고 예치한다.

--match exact(기본)는 승인본과 정규화 후 완전 일치를 요구한다.
--match rules는 결정적 규칙만 재검사한다 (게시 후 편집에 관대).
`;

async function main() {
  const args = parseArgs(process.argv.slice(2));
  switch (args._[0]) {
    case "precheck":
      return cmdPrecheck(args);
    case "approve":
      return cmdApprove(args);
    case "observe":
      return cmdObserve(args);
    case "attest":
      return cmdAttest(args);
    case "campaign":
      return cmdCampaign(args);
    default:
      console.log(USAGE);
      process.exitCode = 1;
  }
}

/** 컨트랙트 revert를 시연 중에도 읽을 수 있게 풀어 쓴다 */
function explain(err: unknown): string {
  if (err instanceof BaseError) {
    const revert = err.walk((e) => e instanceof ContractFunctionRevertedError);
    if (revert instanceof ContractFunctionRevertedError) {
      const name = revert.data?.errorName;
      if (name) return `${name} — ${REVERT_HELP[name] ?? "컨트랙트가 거부했습니다"}`;
    }
    return err.shortMessage || err.message;
  }
  return err instanceof Error ? err.message : String(err);
}

main().catch((err: unknown) => {
  console.error(`\n오류: ${explain(err)}`);
  process.exitCode = 1;
});
