import {
  createPublicClient,
  createWalletClient,
  encodeAbiParameters,
  http,
  keccak256,
  parseAbi,
  parseAbiItem,
  parseEventLogs,
  stringToHex,
  toHex,
  type Address,
  type Hex,
} from "viem";
import {privateKeyToAccount} from "viem/accounts";
import {nonceManager} from "viem";
import {
  EAS_ADDRESS,
  ESCROW_ADDRESS,
  ESCROW_FROM_BLOCK,
  ESCROW_V2_ADDRESS,
  ESCROW_V2_FROM_BLOCK,
  GIWA_SEPOLIA,
  JOIN_V2_SCHEMA_UID,
  PERF_V2_SCHEMA_UID,
  PREAPPROVAL_V2_SCHEMA_UID,
  isV2,
} from "@/lib/chain";
import {ESCROW_V2_ABI, getLogsChunked} from "@/lib/chain/onchain";
import {fetchAttestations, INDEXER_ENABLED} from "./indexer";
import {giwaTransport} from "@/lib/chain/rpc";
import {readChainCampaign} from "./chainCampaign";
import {SERVER_CHAIN, SERVER_TX_FEES, waitServerReceipt} from "./serverChain";

/** `ChainCampaign.access` 는 v1 번호다 — Open 0 · Allowlist 1 · Reputation 2 (v2 원래 번호는 1) */
const ACCESS_REPUTATION = 2;

/** 사전승인을 찾을 때 쓴다. struct 줄이 섞이면 parseAbi 색인이 밀려서 따로 둔다 */
const ATTESTED_EVENT = parseAbiItem(
  "event Attested(address indexed recipient, address indexed attester, bytes32 uid, bytes32 indexed schemaUID)",
);

const EAS_READ_ABI = parseAbi([
  "struct Attestation { bytes32 uid; bytes32 schema; uint64 time; uint64 expirationTime; uint64 revocationTime; bytes32 refUID; address recipient; address attester; bool revocable; bytes data; }",
  "function getAttestation(bytes32 uid) view returns (Attestation)",
]);

/**
 * 어테스터 — 서버 전용.
 *
 * 컨트랙트는 *"얼마를 줄지"*만 계산한다. *"조건이 충족됐는가"*를 선언하는 게 여기다
 * (PROTOCOL.md §1.1). 그 선언이 EAS 어테스테이션이고, 그걸 서명하는 키가
 * `ATTESTOR_PRIVATE_KEY`다.
 *
 * ⚠️ 이 키는 **지급 판정 권한**이다. 절대 `NEXT_PUBLIC_`을 붙이지 말 것 —
 * 붙이면 번들에 들어가서 브라우저로 나간다.
 *
 * `attestor/src/chain/*.ts`와 같은 일을 한다. 저쪽은 CLI로 사람이 돌리고,
 * 여기는 게시물이 확인되는 순간 자동으로 돈다.
 */

const KEY = (process.env.ATTESTOR_PRIVATE_KEY ?? "").trim();
const SOCIAL_SCHEMA = (process.env.SOCIAL_SCHEMA_UID ?? "").trim();
const CREDENTIAL_SCHEMA = (process.env.CREDENTIAL_SCHEMA_UID ?? "").trim();

/** 서버가 온체인 지급까지 할 수 있는가. 하나라도 비면 화면 정산만 한다 */
export function attestorReady(): boolean {
  return (
    /^0x[0-9a-fA-F]{64}$/.test(KEY) &&
    /^0x[0-9a-fA-F]{64}$/.test(SOCIAL_SCHEMA) &&
    /^0x[0-9a-fA-F]{40}$/.test(ESCROW_ADDRESS)
  );
}

/** 팁을 작게 주는 서버 tx 체인 (`serverChain.ts`) */
const chain = SERVER_CHAIN;

function clients() {
  /*
   * 같은 키로 여러 곳이 동시에 보낸다 (지급 · 초대 지급 · 장부 재지급 · 신원 · 프로젝트).
   * 보낼 때마다 노드에 nonce 를 물으면 둘이 같은 nonce 를 받아 하나가 거절된다 — 발급은 됐는데
   * 지급이 거절돼 장부에 쌓인다 (M3 코드 리뷰 H2). 프로세스 안에서 nonce 를 이어서 센다.
   */
  const account = privateKeyToAccount(KEY as Hex, {nonceManager});
  return {
    account,
    wallet: createWalletClient({account, chain, transport: giwaTransport()}),
    pub: createPublicClient({chain, transport: giwaTransport()}),
  };
}

const EAS_ABI = parseAbi([
  "struct AttestationRequestData { address recipient; uint64 expirationTime; bool revocable; bytes32 refUID; bytes data; uint256 value; }",
  "struct AttestationRequest { bytes32 schema; AttestationRequestData data; }",
  "function attest(AttestationRequest request) payable returns (bytes32)",
  "event Attested(address indexed recipient, address indexed attester, bytes32 uid, bytes32 indexed schemaUID)",
  /*
   * v2 는 리졸버(에스크로)가 발급 tx 안에서 되돌린다 — 되돌림 이유가 EAS 호출에서 올라온다.
   * 이름을 넣어 둬야 viem 이 이름으로 풀어 준다 (`revertCode` · 초대의 다음 항목 넘어가기)
   */
  "error WorkAlreadyAccrued()",
  "error UnitCapReached()",
  "error TermBudgetExhausted()",
  "error ClaimWindowClosed()",
  "error CampaignCancelled()",
  "error UntrustedAttester()",
  "error NotEligible()",
  "error NotAllowlisted()",
  "error AlreadyJoined()",
  "error FollowersTooLow()",
  "error ScoreTooLow()",
  "error CategoryMismatch()",
  "error PlatformMismatch()",
  "error DeadlinePassed()",
  "error Frozen()",
  "error PreApprovalRequired()",
  "error PreApprovalInvalid()",
  "error BriefMismatch()",
  "error ScopeMismatch()",
  "error AttestationReused()",
  "error AttestationExpired()",
  "error UnknownSchema()",
  "error UnknownTerm()",
  "error Paused()",
]);

const ESCROW_ABI = parseAbi([
  "function pay(uint256 campaignId, uint256 termId, bytes32 ref)",
  "function joinCampaign(uint256 campaignId, bytes32 credentialUid)",
  "function joined(uint256, address) view returns (bool)",
  "function terms(uint256, uint256) view returns (bytes32 schema, bytes32 briefHash, uint128 unitPrice, uint120 maxUnitsPerInfluencer, bool requirePreApproval, uint128 budget, uint128 spent, address verifier, uint64 retentionPeriod)",
  "function campaigns(uint256) view returns (address brand, uint64 deadline, uint8 access, bool cancelled, uint8 termCount, address token, uint32 claimGrace, uint32 disputeWindow, address attestor, bytes32 rulesHash, uint128 funded, uint128 released)",
  /* 커스텀 에러를 넣어야 viem이 revert 사유를 이름으로 돌려준다 */
  "error UnitCapReached()",
  "error AttestationReused()",
  "error TermBudgetExhausted()",
  "error ClaimWindowClosed()",
  "error UntrustedAttester()",
  "error WrongSchema()",
  "error ScopeMismatch()",
  "error NotEligible()",
  "error NotAllowlisted()",
  "error AlreadyJoined()",
  "error ScoreTooLow()",
  "error FollowersTooLow()",
  "error CategoryMismatch()",
  "error PlatformMismatch()",
  "error PreApprovalRequired()",
]);

/** revert 이름을 시연 중에도 읽히는 문장으로 */
/**
 * 컨트랙트가 되돌린 이유 중 화면에 옮길 수 있는 것.
 *
 * 문장은 여기 없다 — 이 모듈은 서버에서만 돌고, 서버는 보는 사람이 어느 언어로
 * 읽는지 모른다. 이름을 그대로 `code` 로 돌려주고 화면이 옮긴다
 * (`t.errors.revert` · `apiErrorText`). 여기 없는 이름은 원문 그대로 흘린다.
 */
export const REVERT_CODES = [
  "WorkAlreadyAccrued",
  "CampaignCancelled",
  "Frozen",
  "UnitCapReached",
  "AttestationReused",
  "TermBudgetExhausted",
  "ClaimWindowClosed",
  "UntrustedAttester",
  "WrongSchema",
  "NotEligible",
  "ScoreTooLow",
  "FollowersTooLow",
  "CategoryMismatch",
  "PlatformMismatch",
  "PreApprovalRequired",
  "PreApprovalMissing",
  "BriefMismatch",
];

/** 되돌림 메시지에서 우리가 아는 이름을 찾아낸다 */
export function revertCode(message: string): string | undefined {
  return REVERT_CODES.find((name) => message.includes(name));
}

const ZERO_UID = `0x${"00".repeat(32)}` as Hex;

async function attest(args: {
  schema: Hex;
  recipient: Address;
  data: Hex;
  /** 사전승인 어테스테이션을 가리킨다. 컨트랙트가 이 고리를 따라가서 검증한다 */
  refUID?: Hex;
  /** v2 참여 · 적립 스키마는 철회 불가로 등록돼 있다 — true 로 보내면 EAS 가 되돌린다 */
  revocable?: boolean;
  /** 발급 tx 해시를 받아 갈 자리 — v2 는 이 tx 가 곧 적립이다 */
  out?: {hash?: Hex};
}): Promise<Hex> {
  const {wallet, pub} = clients();
  const hash = await wallet.writeContract({
    ...SERVER_TX_FEES,
    address: EAS_ADDRESS as Address,
    abi: EAS_ABI,
    functionName: "attest",
    args: [
      {
        schema: args.schema,
        data: {
          recipient: args.recipient,
          expirationTime: 0n,
          revocable: args.revocable ?? true,
          refUID: args.refUID ?? ZERO_UID,
          data: args.data,
          value: 0n,
        },
      },
    ],
  });
  if (args.out) args.out.hash = hash;
  /* UID는 블록 타임스탬프에 의존한다. 시뮬레이션이 아니라 영수증에서 읽는다 */
  const receipt = await waitServerReceipt(pub, hash, wallet.account.address);
  if (receipt.status !== "success") throw new Error("issuing the attestation failed");
  const logs = parseEventLogs({abi: EAS_ABI, eventName: "Attested", logs: receipt.logs});
  const uid = logs[0]?.args.uid;
  if (!uid) throw new Error("no UID found in the Attested event");
  return uid;
}

const b32 = (v: string) => stringToHex(v, {size: 32});

/* ─────────────────────── 사전승인 ───────────────────────
 * PROTOCOL §5. 크리에이터를 보호하는 장치다 — 올리기 전에 승인을 받아 두면
 * "만들었는데 못 받는" 일이 없다. 그래서 `Term.requirePreApproval` 이 켜진 항목은
 * 승인 어테스테이션 없이는 지급되지 않는다 (`PreApprovalRequired`).
 *
 * ⚠️ 발급자는 **캠페인의 어테스터(= 우리 서버)** 여야 한다. 광고주가 아니다
 * (컨트랙트 `_verifyPreApproval` 이 `p.attester != c.attestor` 를 거부한다).
 * 광고주의 승인은 앱에서 일어나고, 그걸 우리가 체인에 적어 준다.
 * ───────────────────────────────────────────────────────── */

const PREAPPROVAL_SCHEMA = (process.env.PREAPPROVAL_SCHEMA_UID ?? "").trim();

export function preApprovalReady(): boolean {
  return attestorReady() && /^0x[0-9a-fA-F]{64}$/.test(PREAPPROVAL_SCHEMA);
}

/**
 * 초안 승인을 체인에 적는다.
 *
 * ⚠️ `briefHash` 가 **첫 워드**여야 한다. 컨트랙트가 `data[0] == Term.briefHash`
 * 하나만 확인하므로, 순서가 바뀌면 승인이 통과하지 않는다 (PROTOCOL §5.4).
 */
export async function issuePreApproval(input: {
  influencer: Address;
  /** v2 캠페인이면 승인이 이 캠페인 · 항목에 묶인다 (ESCROW-V2.md · 보안 리뷰 M1) */
  campaignId?: number;
  termId?: number;
  briefHash: Hex;
  /** 승인한 초안 본문의 해시. 무엇을 승인했는지 나중에 대조할 수 있게 남긴다 */
  draftHash: Hex;
  /** 결정적 규칙 통과 비트맵 */
  checksPassed?: number;
}): Promise<Hex> {
  if (input.campaignId !== undefined && isV2(input.campaignId)) {
    if (!attestorReady()) throw new Error("attestor is not configured (ATTESTOR_PRIVATE_KEY)");
    return attest({
      schema: PREAPPROVAL_V2_SCHEMA_UID as Hex,
      recipient: input.influencer,
      data: encodeAbiParameters(
        [{type: "uint256"}, {type: "uint256"}, {type: "bytes32"}, {type: "bytes32"}],
        [BigInt(input.campaignId), BigInt(input.termId ?? 0), input.briefHash, input.draftHash],
      ),
    });
  }
  if (!preApprovalReady()) throw new Error("PREAPPROVAL_SCHEMA_UID is not set");
  return attest({
    schema: PREAPPROVAL_SCHEMA as Hex,
    recipient: input.influencer,
    data: encodeAbiParameters(
      [
        {type: "bytes32"}, // briefHash   ← 컨트랙트가 읽는 유일한 워드
        {type: "bytes32"}, // draftHash
        {type: "address"}, // influencer
        {type: "uint64"}, //  approvedAt
        {type: "uint32"}, //  checksPassed
        {type: "bytes32"}, // briefUri
      ],
      [
        input.briefHash,
        input.draftHash,
        input.influencer,
        BigInt(Math.floor(Date.now() / 1000)),
        input.checksPassed ?? 0,
        ZERO_UID,
      ],
    ),
  });
}

/**
 * 이 사람에게 이 브리프로 발급된 승인을 찾는다.
 *
 * 승인 UID를 어디에도 저장하지 않는다 — 체인에서 찾는다. 스키마와 발급자가 둘 다
 * 인덱스된 토픽이라 좁혀 물을 수 있다. 저장소를 두면 그게 유일한 사본이 되고,
 * 날아가면 이미 승인된 사람이 지급을 못 받는다.
 */
export async function findPreApproval(
  influencer: Address,
  briefHash: Hex,
  scope?: {campaignId: number; termId: number},
): Promise<Hex | null> {
  if (scope && isV2(scope.campaignId)) return findPreApprovalV2(influencer, briefHash, scope);
  if (!preApprovalReady()) return null;
  const {pub, account} = clients();
  /* 색인기에 있으면 거기서 끝낸다. 없으면(방금 발급해 아직 안 색인됐을 수 있다) 체인을 훑는다 */
  const indexed = await indexedApprovals("preapproval", account.address, influencer);
  const hit = indexed?.find((a) => a.data.slice(0, 66).toLowerCase() === briefHash.toLowerCase());
  if (hit) return hit.uid;
  try {
    const head = await pub.getBlockNumber();
    const logs = await getLogsChunked(ESCROW_FROM_BLOCK, head, (fromBlock, toBlock) =>
      pub.getLogs({
        address: EAS_ADDRESS as Address,
        event: ATTESTED_EVENT,
        args: {
          schemaUID: PREAPPROVAL_SCHEMA as Hex,
          attester: account.address,
          recipient: influencer,
        },
        fromBlock,
        toBlock,
      }),
    );
    /* 최근 것부터 본다 */
    for (const log of logs.reverse()) {
      const a = await pub
        .readContract({
          address: EAS_ADDRESS as Address,
          abi: EAS_READ_ABI,
          functionName: "getAttestation",
          args: [log.args.uid as Hex],
        })
        .catch(() => null);
      if (!a || a.revocationTime > 0n) continue;
      /* 첫 워드가 이 항목의 briefHash 여야 컨트랙트가 받아 준다 */
      if (a.data.slice(0, 66).toLowerCase() === briefHash.toLowerCase()) return log.args.uid as Hex;
    }
  } catch {
    /* 못 찾으면 null. 지어내지 않는다 */
  }
  return null;
}

/**
 * v2 승인 찾기 — 이 캠페인 · 항목 · 규칙 해시에 맞고, **아직 안 쓴** 것. 승인 한 장은 적립 한 번이다
 * (`preApprovalUsed`). 쓴 것을 다시 걸면 발급이 되돌려진다 — 가스만 쓴다.
 */
async function findPreApprovalV2(
  influencer: Address,
  briefHash: Hex,
  scope: {campaignId: number; termId: number},
): Promise<Hex | null> {
  const {pub, account} = clients();
  const want = encodeAbiParameters(
    [{type: "uint256"}, {type: "uint256"}, {type: "bytes32"}],
    [BigInt(scope.campaignId), BigInt(scope.termId), briefHash],
  ).toLowerCase();
  const unused = async (uid: Hex) =>
    !(await pub.readContract({address: ESCROW_V2_ADDRESS as Address, abi: PREAPPROVAL_USED_ABI, functionName: "preApprovalUsed", args: [uid]}));
  /* 색인기 먼저 — 맞는 승인의 "썼나" 만 체인에 묻는다. 없으면 아래에서 체인을 훑는다 */
  const indexed = await indexedApprovals("preapprovalV2", account.address, influencer);
  for (const a of indexed ?? []) {
    if (!a.data.toLowerCase().startsWith(want)) continue;
    if (await unused(a.uid).catch(() => false)) return a.uid;
  }
  try {
    const head = await pub.getBlockNumber();
    const logs = await getLogsChunked(ESCROW_V2_FROM_BLOCK, head, (fromBlock, toBlock) =>
      pub.getLogs({
        address: EAS_ADDRESS as Address,
        event: ATTESTED_EVENT,
        args: {schemaUID: PREAPPROVAL_V2_SCHEMA_UID as Hex, attester: account.address, recipient: influencer},
        fromBlock,
        toBlock,
      }),
    );
    for (const log of logs.reverse()) {
      const uid = log.args.uid as Hex;
      const a = await pub
        .readContract({address: EAS_ADDRESS as Address, abi: EAS_READ_ABI, functionName: "getAttestation", args: [uid]})
        .catch(() => null);
      if (!a || a.revocationTime > 0n) continue;
      if (!a.data.toLowerCase().startsWith(want)) continue;
      const used = await pub.readContract({
        address: ESCROW_V2_ADDRESS as Address,
        abi: PREAPPROVAL_USED_ABI,
        functionName: "preApprovalUsed",
        args: [uid],
      });
      if (!used) return uid;
    }
  } catch {
    /* 못 찾으면 null. 지어내지 않는다 */
  }
  return null;
}

const PREAPPROVAL_USED_ABI = parseAbi(["function preApprovalUsed(bytes32) view returns (bool)"]);

/** 색인된 살아 있는 승인, 최근 것부터. 색인기가 없거나 못 읽으면 null — 부르는 쪽이 체인을 훑는다 */
async function indexedApprovals(schema: "preapproval" | "preapprovalV2", attester: Address, recipient: Address) {
  if (!INDEXER_ENABLED) return null;
  try {
    return (await fetchAttestations(schema, {attester, recipient, liveOnly: true})).reverse();
  } catch {
    return null;
  }
}

export interface PayoutInput {
  campaignId: number;
  termId: number;
  recipient: Address;
  units: number;
  /** 관측 근거 — 제3자가 같은 주소를 다시 쳐서 대조하는 기준점 */
  snapshotHash: Hex;
  postId: string;
  observedAt: number;
  /**
   * 관측 출처의 등급 (`lib/observe/types.ts` 의 `SourceKind`).
   * 매체마다 다르다 — 전에는 X 하나뿐이라 `1`(syndication) 로 박혀 있었다.
   */
  sourceKind?: number;
  /** Reputation 캠페인일 때 자격 증명에 쓸 값 */
  credential: {score: number; followers: number; category: string; platform: string};
  /** 자격 선언의 근거 요약 (`lib/server/qualification.ts`) */
  sourceHash?: Hex;
  /**
   * 무엇을 조건으로 판정했나. 미션 항목이면 그 항목의 `missionHash` 를 넣는다 —
   * 지급 하나에서 판정 기준까지 따라갈 수 있게 된다 (USECASES.md R-F1).
   * 없으면 옛 값(`keccak256("post.published")`)이다.
   */
  conditionHash?: Hex;
  /**
   * 참여가 없으면 그 자리에서 올리지 말고 멈춘다.
   *
   * 게시물 지급은 참여 때 실패한 사람을 구하려고 여기서 참여를 올린다. 그런데 초대 · 참여
   * 보상처럼 **본인이 청구하지 않은 지급**은 자격을 다시 확인할 자리가 없다 — 올리면
   * 확인 안 한 값으로 자격 증명을 쓰게 된다. 그런 지급은 이미 참여한 사람에게만 한다.
   */
  noAutoJoin?: boolean;
  /**
   * 이 지급이 가리키는 다른 어테스테이션 — 초대 보상이 피초대자의 기준 어테스테이션을 건다.
   * 컨트랙트는 사전승인 항목에서만 refUID 를 읽으므로 그 외 항목에는 무해하다. 사전승인이 이긴다.
   */
  refUID?: Hex;
  /**
   * v2: "같은 일" 의 열쇠 문자열. 체인이 `keccak256(toHex(workKey))` 를 캠페인 안에서 한 번만 적립한다.
   * 없으면 `post:<글 id>`. 미션마다 접두사가 다르다 — `MissionWork` (`lib/server/missions.ts`)
   */
  workKey?: string;
}

export interface PayoutResult {
  credentialTx?: Hex;
  /** 이 지급이 근거로 쓴 사전승인 어테스테이션 */
  preApprovalUid?: Hex;
  joinTx?: Hex;
  attestTx: Hex;
  /** v1 만. v2 는 지급 tx 가 없다 — 증명이 곧 적립이고, 받기는 받는 사람이 한다 */
  payTx?: Hex;
  attestationUid: Hex;
  /** v2: 적립됐다 (지급이 아니라). 화면이 "받기" 를 안내한다 */
  accrued?: boolean;
}

export interface JoinInput {
  campaignId: number;
  influencer: Address;
  credential: {score: number; followers: number; category: string; platform: string};
  /**
   * 이 자격 선언의 근거 요약 (`lib/server/qualification.ts`).
   * 전에는 상수를 넣어서 아무 정보가 없었다 — 값마다 출처가 무엇이었는지 남긴다.
   */
  sourceHash?: Hex;
}

export interface JoinResult {
  /** 이미 올라가 있었다 — 트랜잭션을 새로 보내지 않았다 */
  already: boolean;
  credentialUid?: Hex;
  joinTx?: Hex;
  /** 이 캠페인은 참여를 온체인에 올리지 않는다 (Open·Allowlist) */
  skipped?: "not_reputation";
}

/**
 * 참여를 온체인에 올린다.
 *
 * 자격 증명을 발급하고 `joinCampaign`을 부른다. 크리에이터는 서명하지 않는다 —
 * 참여자는 어테스테이션의 recipient로 정해지므로 우리가 대신 내도 된다
 * (PROTOCOL.md §8).
 *
 * `Access.Reputation`이 아니면 컨트랙트가 참여 기록을 요구하지 않으므로 건너뛴다.
 * 지명(Allowlist)은 주소가 목록에 있어야 하고, 그 목록은 지금 비어 있다 (TODO §2.4).
 */
export async function joinOnchain(input: JoinInput): Promise<JoinResult> {
  if (!attestorReady()) throw new Error("attestor is not configured (ATTESTOR_PRIVATE_KEY)");
  if (isV2(input.campaignId)) return joinOnchainV2(input);
  const {wallet, pub} = clients();
  const escrow = ESCROW_ADDRESS as Address;
  const id = BigInt(input.campaignId);

  const campaign = await pub.readContract({
    address: escrow,
    abi: ESCROW_ABI,
    functionName: "campaigns",
    args: [id],
  });
  if (Number(campaign[2]) !== 2) return {already: false, skipped: "not_reputation"};

  const already = await pub.readContract({
    address: escrow,
    abi: ESCROW_ABI,
    functionName: "joined",
    args: [id, input.influencer],
  });
  if (already) return {already: true};

  if (!/^0x[0-9a-fA-F]{64}$/.test(CREDENTIAL_SCHEMA)) {
    throw new Error("CREDENTIAL_SCHEMA_UID is not set, so eligibility cannot be attested");
  }

  const credentialUid = await attest({
    schema: CREDENTIAL_SCHEMA as Hex,
    recipient: input.influencer,
    /* 순서가 컨트랙트의 abi.decode와 한 칸도 어긋나면 안 된다 (joinCampaign) */
    data: encodeAbiParameters(
      [
        {type: "address"}, // influencer
        {type: "uint32"}, //  score — 온도 ×10
        {type: "bytes32"}, // category
        {type: "uint32"}, //  categoryCount
        {type: "uint64"}, //  followers
        {type: "bytes32"}, // platform
        {type: "uint64"}, //  issuedAt
        {type: "bytes32"}, // sourceHash
      ],
      [
        input.influencer,
        Math.round(input.credential.score * 10),
        b32(input.credential.category),
        1,
        BigInt(input.credential.followers),
        b32(input.credential.platform),
        BigInt(Math.floor(Date.now() / 1000)),
        input.sourceHash ?? keccak256(toHex("naru.credential.v1")),
      ],
    ),
  });

  const joinTx = await wallet.writeContract({
    ...SERVER_TX_FEES,
    address: escrow,
    abi: ESCROW_ABI,
    functionName: "joinCampaign",
    args: [id, credentialUid],
  });
  const receipt = await waitServerReceipt(pub, joinTx, wallet.account.address);
  if (receipt.status !== "success") throw new Error("the join transaction failed");

  return {already: false, credentialUid, joinTx};
}

/**
 * v2 참여 — 참여 증명 하나. 에스크로(리졸버)가 문턱과 비교하고 통과하면 그 자리에서 `joined` 가 된다.
 * 지정 모집(Allowlist)은 광고주가 명단에 넣는 것이 참여라 여기서 할 일이 없다.
 */
async function joinOnchainV2(input: JoinInput): Promise<JoinResult> {
  const {pub} = clients();
  const id = BigInt(input.campaignId);
  /*
   * 캠페인 본문은 색인기 장면에서 (`chainCampaign`) — 요청마다 RPC 로 읽지 않는다. 모집 방식은 바뀌지 않는 값이라
   * 장면이 낡아도 같다. ⚠️ 장면은 **v1 번호**다 (Reputation = 2). 아래 `joined` 는 방금 바뀔 수 있어 RPC 로 묻는다
   */
  const chain = await readChainCampaign(input.campaignId);
  if (!chain) throw new Error(`no such campaign on chain (#${input.campaignId})`);
  if (chain.access !== ACCESS_REPUTATION) return {already: false, skipped: "not_reputation"};
  const already = await pub.readContract({
    address: ESCROW_V2_ADDRESS as Address,
    abi: ESCROW_V2_ABI,
    functionName: "joined",
    args: [id, input.influencer],
  });
  if (already) return {already: true};
  const uid = await attest({
    schema: JOIN_V2_SCHEMA_UID as Hex,
    recipient: input.influencer,
    revocable: false,
    /* 순서가 리졸버의 abi.decode 와 한 칸도 어긋나면 안 된다 (`CampaignEscrowV2._onJoin`) */
    data: encodeAbiParameters(
      [{type: "uint256"}, {type: "uint32"}, {type: "bytes32"}, {type: "uint32"}, {type: "uint64"}, {type: "bytes32"}],
      [
        id,
        Math.round(input.credential.score * 10),
        b32(input.credential.category),
        1,
        BigInt(input.credential.followers),
        b32(input.credential.platform),
      ],
    ),
  });
  return {already: false, credentialUid: uid, joinTx: uid};
}

/**
 * v2 적립 — 증명 하나. 리졸버가 확인 · 중복(workId) · 상한 · 예산을 보고 통과하면 그 사람 잔고에 적립한다.
 * 막히면 발급 tx 가 되돌려진다 — "증명만 있고 적립은 안 된" 상태가 없다. 지급 tx 는 없다.
 */
/**
 * 참여 여부를 읽되, "아니오" 면 몇 초 기다려 다시 묻는다.
 *
 * GIWA RPC 는 한 주소 뒤에 높이가 다른 노드가 여럿이다. 참여 tx 영수증을 받은 직후 같은 사람의 참여 보상을
 * 적립하면, 그 읽기가 몇 블록 뒤처진 노드에 걸려 "참여 안 함" 이 온다 — 참여 보상이 `NotEligible` 로 빠졌다
 * (2026-10-11 실체인 QA #1000007). 참여는 되돌려지지 않으므로 "예" 는 바로 믿고, "아니오" 만 다시 본다.
 */
async function joinedSettled(read: () => Promise<boolean>, tries = 4, gapMs = 1_500): Promise<boolean> {
  for (let i = 1; i <= tries; i++) {
    if (await read()) return true;
    if (i < tries) await new Promise((f) => setTimeout(f, gapMs));
  }
  return false;
}

async function retryOnLag<T>(fn: () => Promise<T>, tries = 3, gapMs = 1_500): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (err) {
      if (i >= tries || !String((err as Error)?.message ?? "").includes("NotEligible")) throw err;
      await new Promise((f) => setTimeout(f, gapMs));
    }
  }
}

async function payOnchainV2(input: PayoutInput): Promise<PayoutResult> {
  const {pub, account} = clients();
  const id = BigInt(input.campaignId);
  /* 캠페인 · 항목은 색인기 장면에서 — 어테스터 · 모집 방식 · 사전승인 여부는 예치 뒤 안 바뀐다. 예산은 리졸버가 다시 본다 */
  const chain = await readChainCampaign(input.campaignId);
  if (!chain) throw new Error(`no such campaign on chain (#${input.campaignId})`);
  if (chain.attestor.toLowerCase() !== account.address.toLowerCase()) {
    throw new Error(`this campaign\u0027s attestor is not us (${chain.attestor})`);
  }
  const out: Partial<PayoutResult> = {};
  if (chain.access === ACCESS_REPUTATION) {
    if (input.noAutoJoin) {
      const joined = await joinedSettled(() =>
        pub.readContract({address: ESCROW_V2_ADDRESS as Address, abi: ESCROW_V2_ABI, functionName: "joined", args: [id, input.recipient]}),
      );
      if (!joined) throw new Error("NotEligible: recipient has not joined");
    } else {
      const j = await joinOnchainV2({
        campaignId: input.campaignId,
        influencer: input.recipient,
        credential: input.credential,
        sourceHash: input.sourceHash,
      });
      out.credentialTx = j.credentialUid;
      out.joinTx = j.joinTx;
    }
  }
  const term = chain.terms[input.termId];
  if (!term) throw new Error(`UnknownTerm: #${input.campaignId} has no term ${input.termId}`);
  let refUID: Hex | undefined = input.refUID;
  if (term.requirePreApproval) {
    const found = await findPreApproval(input.recipient, term.briefHash, {campaignId: input.campaignId, termId: input.termId});
    if (!found) throw new Error("PreApprovalMissing");
    refUID = found;
    out.preApprovalUid = found;
  }
  const workKey = input.workKey ?? `post:${input.postId}`;
  const sent: {hash?: Hex} = {};
  /*
   * 가스 추정(= 리졸버 실행)도 뒤처진 노드에 걸리면 방금 한 참여를 못 보고 `NotEligible` 로 되돌린다. 그때만 몇 초 뒤
   * 다시 낸다 — 다른 거절(중복 · 상한 · 예산)은 다시 내도 같으므로 그대로 올린다. 추정 단계라 가스는 안 쓴다.
   */
  const uid = await retryOnLag(() => attest({
    out: sent,
    schema: PERF_V2_SCHEMA_UID as Hex,
    recipient: input.recipient,
    refUID,
    revocable: false,
    data: encodeAbiParameters(
      [
        {type: "uint256"}, // campaignId
        {type: "uint256"}, // termId
        {type: "uint256"}, // units
        {type: "bytes32"}, // workId — 같은 일은 캠페인 안에서 한 번
        {type: "bytes32"}, // snapshotHash
        {type: "bytes32"}, // conditionHash
        {type: "uint256"}, // observedValue
        {type: "uint8"}, //   sourceKind
        {type: "uint64"}, //  observedAt
      ],
      [
        id,
        BigInt(input.termId),
        BigInt(input.units),
        keccak256(toHex(workKey)),
        input.snapshotHash,
        input.conditionHash ?? keccak256(toHex("post.published")),
        BigInt(input.units),
        input.sourceKind ?? 1,
        BigInt(input.observedAt),
      ],
    ),
  }));
  /*
   * `payTx` 자리에 적립 tx 를 둔다 — 돈이 잔고에 들어온 바로 그 tx 다. 화면 · 리듀서는 `payTx` 로
   * "체인에 올랐다" 를 판단하고 링크를 건다 (`reducer.ts` · `ParticipantCard`). 받기는 따로다.
   */
  return {...(out as PayoutResult), attestTx: uid, attestationUid: uid, payTx: sent.hash, accrued: true};
}

/**
 * 참여 자격 증명 → 참여 → 성과 증명 → 지급.
 *
 * 크리에이터는 트랜잭션을 하나도 보내지 않는다. `pay()`가 permissionless라
 * 서버가 대신 부르고, 돈은 어테스테이션의 recipient에게 간다 (PROTOCOL.md §8).
 */
export async function payOnchain(input: PayoutInput): Promise<PayoutResult> {
  if (!attestorReady()) throw new Error("attestor is not configured (ATTESTOR_PRIVATE_KEY)");
  if (isV2(input.campaignId)) return payOnchainV2(input);
  const {wallet, pub, account} = clients();
  const escrow = ESCROW_ADDRESS as Address;
  const id = BigInt(input.campaignId);

  const campaign = await pub.readContract({
    address: escrow,
    abi: ESCROW_ABI,
    functionName: "campaigns",
    args: [id],
  });
  const access = Number(campaign[2]);
  const onchainAttestor = campaign[8] as Address;
  if (onchainAttestor.toLowerCase() !== account.address.toLowerCase()) {
    throw new Error(
      `this campaign\u0027s attestor is not us (${onchainAttestor}); the wrong attestor was set at deposit time`,
    );
  }

  const out: Partial<PayoutResult> = {};

  /*
   * 참여가 온체인에 있어야 Reputation 캠페인의 지급이 통과한다.
   *
   * 이제는 크리에이터가 `참여하기`를 누른 시점에 이미 올라가 있다 (`/api/join`).
   * 그래도 여기서 한 번 더 보는 이유는, 참여만 하고 그때 실패했거나 예전 방식으로
   * 참여한 사람이 지급에서 `NotEligible`로 막히지 않게 하기 위해서다.
   */
  if (access === 2 && input.noAutoJoin) {
    const joined = await pub.readContract({address: escrow, abi: ESCROW_ABI, functionName: "joined", args: [id, input.recipient]});
    if (!joined) throw new Error("NotEligible: recipient has not joined");
  } else if (access === 2) {
    const joinResult = await joinOnchain({
      campaignId: input.campaignId,
      influencer: input.recipient,
      credential: input.credential,
      sourceHash: input.sourceHash,
    });
    out.credentialTx = joinResult.credentialUid;
    out.joinTx = joinResult.joinTx;
  }

  /*
   * 사전승인이 필요한 항목이면 그 어테스테이션을 찾아 refUID로 건다.
   * 없으면 지급하지 않는다 — 없이 보내면 컨트랙트가 `PreApprovalRequired` 로
   * 되돌리는데, 그때는 이미 성과 어테스테이션 발급 가스를 쓴 뒤다.
   */
  const term = await pub.readContract({
    address: escrow,
    abi: ESCROW_ABI,
    functionName: "terms",
    args: [id, BigInt(input.termId)],
  });
  let refUID: Hex | undefined = input.refUID;
  if (term[4]) {
    const found = await findPreApproval(input.recipient, term[1] as Hex);
    if (!found) throw new Error("PreApprovalMissing");
    refUID = found;
    out.preApprovalUid = found;
  }

  /* 성과 증명. 앞 3워드(campaignId·termId·units)만 컨트랙트가 읽는다 */
  const uid = await attest({
    schema: SOCIAL_SCHEMA as Hex,
    recipient: input.recipient,
    refUID,
    data: encodeAbiParameters(
      [
        {type: "uint256"}, // campaignId
        {type: "uint256"}, // termId
        {type: "uint256"}, // units
        {type: "bytes32"}, // snapshotHash
        {type: "bytes32"}, // conditionHash
        {type: "uint256"}, // observedValue
        {type: "uint8"}, //   sourceKind — 매체별 관측 경로 등급
        {type: "bytes32"}, // postIdHash
        {type: "uint64"}, //  observedAt
      ],
      [
        id,
        BigInt(input.termId),
        BigInt(input.units),
        input.snapshotHash,
        input.conditionHash ?? keccak256(toHex("post.published")),
        BigInt(input.units),
        input.sourceKind ?? 1,
        keccak256(toHex(input.postId)),
        BigInt(input.observedAt),
      ],
    ),
  });
  out.attestationUid = uid;
  out.attestTx = uid;

  /*
   * 지급이 실패하면 발급한 uid 를 오류에 실어 던진다. 부르는 쪽이 "다시 불러도 안 되는" 실패
   * (상한 · 예산)를 장부에 죽은 것으로 표시해야 다음 항목으로 넘어갈 수 있다 (`payReferral`).
   */
  try {
    const payTx = await wallet.writeContract({
      ...SERVER_TX_FEES,
      address: escrow,
      abi: ESCROW_ABI,
      functionName: "pay",
      args: [id, BigInt(input.termId), uid],
    });
    const receipt = await waitServerReceipt(pub, payTx, wallet.account.address);
    if (receipt.status !== "success") throw new Error("the payout transaction failed");
    return {...(out as PayoutResult), payTx};
  } catch (err) {
    throw Object.assign(err instanceof Error ? err : new Error(String(err)), {attestationUid: uid});
  }
}

/**
 * 이미 발급한 성과 어테스테이션으로 지급만 다시 부른다 (PROJECT-PAGES.md §4.4).
 *
 * 발급은 됐는데 `pay()` 가 실패하면 그 어테스테이션이 체인에 남는다 — 그게 곧 실패 기록이다.
 * 새로 발급하지 않고 그걸로 다시 부른다. 돈은 어테스테이션의 수신자에게만 간다.
 */
export async function payExisting(campaignId: number, termId: number, uid: Hex): Promise<Hex> {
  if (!attestorReady()) throw new Error("attestor is not configured (ATTESTOR_PRIVATE_KEY)");
  const {wallet, pub} = clients();
  const payTx = await wallet.writeContract({
    ...SERVER_TX_FEES,
    address: ESCROW_ADDRESS as Address,
    abi: ESCROW_ABI,
    functionName: "pay",
    args: [BigInt(campaignId), BigInt(termId), uid],
  });
  const receipt = await waitServerReceipt(pub, payTx, wallet.account.address);
  if (receipt.status !== "success") throw new Error("the payout transaction failed");
  return payTx;
}

/* ─────────────────────── 받기 대납 (v2 · ESCROW-V2.md §3.6) ───────────────────────
 * 받는 사람은 EIP-712 서명만 하고, 우리 어테스터 키가 `claimBySig` 를 낸다 — 가스는 우리.
 * 받을 주소는 서명 안에 있어 우리가 바꿀 수 없다. 돈은 에스크로에서 그 주소로 바로 간다.
 * ─────────────────────────────────────────────────────────────────────────── */

const CLAIM_TYPES = {
  Claim: [
    {name: "who", type: "address"},
    {name: "token", type: "address"},
    {name: "to", type: "address"},
    {name: "nonce", type: "uint256"},
    {name: "deadline", type: "uint256"},
  ],
} as const;

/** 서명할 내용 — 화면이 지갑의 `eth_signTypedData_v4` 에 그대로 넘긴다 */
export async function claimTypedData(who: Address, token: Address, to: Address, deadline: number) {
  const {pub} = clients();
  const nonce = await pub.readContract({
    address: ESCROW_V2_ADDRESS as Address,
    abi: ESCROW_V2_ABI,
    functionName: "nonces",
    args: [who],
  });
  return {
    domain: {name: "NARU Escrow", version: "2", chainId: GIWA_SEPOLIA.id, verifyingContract: ESCROW_V2_ADDRESS as Address},
    types: CLAIM_TYPES,
    primaryType: "Claim" as const,
    message: {who, token, to, nonce: nonce.toString(), deadline: String(deadline)},
  };
}

/** 받을 수 있는 잔고 (최소 단위) */
export async function claimableOf(who: Address, token: Address): Promise<bigint> {
  const {pub} = clients();
  return pub.readContract({address: ESCROW_V2_ADDRESS as Address, abi: ESCROW_V2_ABI, functionName: "claimable", args: [who, token]});
}

export async function relayClaim(input: {who: Address; token: Address; to: Address; deadline: number; signature: Hex}): Promise<Hex> {
  if (!attestorReady()) throw new Error("attestor is not configured (ATTESTOR_PRIVATE_KEY)");
  const {wallet, pub} = clients();
  const hash = await wallet.writeContract({
    ...SERVER_TX_FEES,
    address: ESCROW_V2_ADDRESS as Address,
    abi: CLAIM_ABI,
    functionName: "claimBySig",
    args: [input.who, input.token, input.to, BigInt(input.deadline), input.signature],
  });
  const receipt = await waitServerReceipt(pub, hash, wallet.account.address);
  if (receipt.status !== "success") throw new Error("the claim transaction failed");
  return hash;
}

const CLAIM_ABI = parseAbi([
  "function claimBySig(address who, address token, address to, uint256 deadline, bytes sig) returns (uint256)",
  "error NothingToClaim()",
  "error BadSignature()",
  "error SignatureExpired()",
  "error BadRecipient()",
  "error Paused()",
]);
