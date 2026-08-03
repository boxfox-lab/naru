import {
  createPublicClient,
  createWalletClient,
  encodeAbiParameters,
  http,
  keccak256,
  parseAbi,
  parseEventLogs,
  stringToHex,
  toHex,
  type Address,
  type Hex,
} from "viem";
import {privateKeyToAccount} from "viem/accounts";
import {EAS_ADDRESS, ESCROW_ADDRESS, GIWA_SEPOLIA} from "../chain";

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

const RPC = (process.env.NEXT_PUBLIC_GIWA_RPC ?? "").trim() || GIWA_SEPOLIA.rpc;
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

const chain = {
  id: GIWA_SEPOLIA.id,
  name: GIWA_SEPOLIA.name,
  nativeCurrency: GIWA_SEPOLIA.currency,
  rpcUrls: {default: {http: [RPC]}},
} as const;

function clients() {
  const account = privateKeyToAccount(KEY as Hex);
  return {
    account,
    wallet: createWalletClient({account, chain, transport: http(RPC)}),
    pub: createPublicClient({chain, transport: http(RPC)}),
  };
}

const EAS_ABI = parseAbi([
  "struct AttestationRequestData { address recipient; uint64 expirationTime; bool revocable; bytes32 refUID; bytes data; uint256 value; }",
  "struct AttestationRequest { bytes32 schema; AttestationRequestData data; }",
  "function attest(AttestationRequest request) payable returns (bytes32)",
  "event Attested(address indexed recipient, address indexed attester, bytes32 uid, bytes32 indexed schemaUID)",
]);

const ESCROW_ABI = parseAbi([
  "function pay(uint256 campaignId, uint256 termId, bytes32 ref)",
  "function joinCampaign(uint256 campaignId, bytes32 credentialUid)",
  "function joined(uint256, address) view returns (bool)",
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
export const REVERT_HELP: Record<string, string> = {
  UnitCapReached: "이미 이 조건으로 지급받았습니다 (1인 상한).",
  AttestationReused: "이미 사용된 어테스테이션입니다.",
  TermBudgetExhausted: "이 항목의 예산이 소진됐습니다.",
  ClaimWindowClosed: "정산 유예기간이 끝났습니다.",
  UntrustedAttester: "이 캠페인이 신뢰하는 어테스터가 아닙니다.",
  WrongSchema: "어테스테이션 스키마가 항목의 스키마와 다릅니다.",
  NotEligible: "참여 자격이 없습니다 (joinCampaign 필요).",
  ScoreTooLow: "평판 온도가 캠페인 기준에 못 미칩니다.",
  FollowersTooLow: "팔로워 수가 캠페인 기준에 못 미칩니다.",
  CategoryMismatch: "분야가 캠페인 조건과 다릅니다.",
  PlatformMismatch: "플랫폼이 캠페인 조건과 다릅니다.",
};

async function attest(args: {schema: Hex; recipient: Address; data: Hex}): Promise<Hex> {
  const {wallet, pub} = clients();
  const hash = await wallet.writeContract({
    address: EAS_ADDRESS as Address,
    abi: EAS_ABI,
    functionName: "attest",
    args: [
      {
        schema: args.schema,
        data: {
          recipient: args.recipient,
          expirationTime: 0n,
          revocable: true,
          refUID: `0x${"00".repeat(32)}` as Hex,
          data: args.data,
          value: 0n,
        },
      },
    ],
  });
  /* UID는 블록 타임스탬프에 의존한다. 시뮬레이션이 아니라 영수증에서 읽는다 */
  const receipt = await pub.waitForTransactionReceipt({hash});
  if (receipt.status !== "success") throw new Error("어테스테이션 발급이 실패했습니다");
  const logs = parseEventLogs({abi: EAS_ABI, eventName: "Attested", logs: receipt.logs});
  const uid = logs[0]?.args.uid;
  if (!uid) throw new Error("Attested 이벤트에서 UID를 찾지 못했습니다");
  return uid;
}

const b32 = (v: string) => stringToHex(v, {size: 32});

export interface PayoutInput {
  campaignId: number;
  termId: number;
  recipient: Address;
  units: number;
  /** 관측 근거 — 제3자가 같은 주소를 다시 쳐서 대조하는 기준점 */
  snapshotHash: Hex;
  postId: string;
  observedAt: number;
  /** Reputation 캠페인일 때 자격 증명에 쓸 값 */
  credential: {score: number; followers: number; category: string; platform: string};
}

export interface PayoutResult {
  credentialTx?: Hex;
  joinTx?: Hex;
  attestTx: Hex;
  payTx: Hex;
  attestationUid: Hex;
}

export interface JoinInput {
  campaignId: number;
  influencer: Address;
  credential: {score: number; followers: number; category: string; platform: string};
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
  if (!attestorReady()) throw new Error("어테스터 설정이 없습니다 (ATTESTOR_PRIVATE_KEY)");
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
    throw new Error("CREDENTIAL_SCHEMA_UID가 없어 참여 자격을 증명할 수 없습니다");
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
        keccak256(toHex("naru.credential.v1")),
      ],
    ),
  });

  const joinTx = await wallet.writeContract({
    address: escrow,
    abi: ESCROW_ABI,
    functionName: "joinCampaign",
    args: [id, credentialUid],
  });
  const receipt = await pub.waitForTransactionReceipt({hash: joinTx});
  if (receipt.status !== "success") throw new Error("참여 트랜잭션이 실패했습니다");

  return {already: false, credentialUid, joinTx};
}

/**
 * 참여 자격 증명 → 참여 → 성과 증명 → 지급.
 *
 * 크리에이터는 트랜잭션을 하나도 보내지 않는다. `pay()`가 permissionless라
 * 서버가 대신 부르고, 돈은 어테스테이션의 recipient에게 간다 (PROTOCOL.md §8).
 */
export async function payOnchain(input: PayoutInput): Promise<PayoutResult> {
  if (!attestorReady()) throw new Error("어테스터 설정이 없습니다 (ATTESTOR_PRIVATE_KEY)");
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
      `이 캠페인의 어테스터가 우리가 아닙니다 (${onchainAttestor}). 예치할 때 어테스터를 잘못 넣었습니다.`,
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
  if (access === 2) {
    const joinResult = await joinOnchain({
      campaignId: input.campaignId,
      influencer: input.recipient,
      credential: input.credential,
    });
    out.credentialTx = joinResult.credentialUid;
    out.joinTx = joinResult.joinTx;
  }

  /* 성과 증명. 앞 3워드(campaignId·termId·units)만 컨트랙트가 읽는다 */
  const uid = await attest({
    schema: SOCIAL_SCHEMA as Hex,
    recipient: input.recipient,
    data: encodeAbiParameters(
      [
        {type: "uint256"}, // campaignId
        {type: "uint256"}, // termId
        {type: "uint256"}, // units
        {type: "bytes32"}, // snapshotHash
        {type: "bytes32"}, // conditionHash
        {type: "uint256"}, // observedValue
        {type: "uint8"}, //   sourceKind — 1 = syndication
        {type: "bytes32"}, // postIdHash
        {type: "uint64"}, //  observedAt
      ],
      [
        id,
        BigInt(input.termId),
        BigInt(input.units),
        input.snapshotHash,
        keccak256(toHex("post.published")),
        BigInt(input.units),
        1,
        keccak256(toHex(input.postId)),
        BigInt(input.observedAt),
      ],
    ),
  });
  out.attestationUid = uid;
  out.attestTx = uid;

  const payTx = await wallet.writeContract({
    address: escrow,
    abi: ESCROW_ABI,
    functionName: "pay",
    args: [id, BigInt(input.termId), uid],
  });
  const receipt = await pub.waitForTransactionReceipt({hash: payTx});
  if (receipt.status !== "success") throw new Error("지급 트랜잭션이 실패했습니다");

  return {...(out as PayoutResult), payTx};
}
