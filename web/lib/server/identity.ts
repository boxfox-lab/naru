import {
  createPublicClient,
  createWalletClient,
  decodeAbiParameters,
  encodeAbiParameters,
  http,
  parseAbi,
  parseAbiItem,
  parseEventLogs,
  stringToHex,
  type Address,
  type Hex,
} from "viem";
import {privateKeyToAccount} from "viem/accounts";
import {EAS_ADDRESS, ESCROW_FROM_BLOCK, GIWA_SEPOLIA} from "@/lib/chain";
import {getLogsChunked} from "@/lib/chain/onchain";

/**
 * 크리에이터 신원 — 온체인 기록.
 *
 * "이 주소의 사람이 이 X 계정을 갖고 있고, 그때 팔로워가 N명이었다" 를 우리가 확인해서
 * EAS에 적는다.
 *
 * ⚠️ **왜 체인에 적나.** 전에는 확인 결과를 서명된 쿠키에만 넣었다. 쿠키가 만료되거나
 * 로그아웃하면 `newSession(id, email)` 이 `xHandle` 없는 세션을 새로 만들고, 화면은
 * 로컬 저장소를 보고 "연결됨" 을 계속 띄웠다 — 화면은 연결됐다는데 서버는 아니라서
 * 정산에서 원인 모르게 막혔다.
 *
 * 체인에 있으면 주소만으로 다시 읽을 수 있다. 저장소를 새로 만들지 않아도 되고,
 * 제3자가 검증할 수 있다는 이 서비스의 주장과도 맞는다.
 *
 * ⚠️ 발급자는 우리 어테스터다. 즉 "우리가 확인했다" 는 선언이지 무신뢰 증명이 아니다.
 * 근거(관측 원문 해시)를 같이 적어서 사후 대조는 가능하게 한다.
 */

const RPC = (process.env.NEXT_PUBLIC_GIWA_RPC ?? "").trim() || GIWA_SEPOLIA.rpc;
const KEY = (process.env.ATTESTOR_PRIVATE_KEY ?? "").trim();

/**
 * `keccak256(abi.encodePacked(def, address(0), true))` — 결정적이다.
 * GIWA Sepolia에 2026-08-03 등록했다 (tx 0x8cfac712…9967e2).
 */
export const IDENTITY_SCHEMA_UID =
  (process.env.IDENTITY_SCHEMA_UID ?? "").trim() ||
  "0x851cca7c4b3e9aaeb917e7b8937fcd08bc9efc4996f6bf50951aab5f88587307";

export function identityReady(): boolean {
  return /^0x[0-9a-fA-F]{64}$/.test(KEY) && /^0x[0-9a-fA-F]{64}$/.test(IDENTITY_SCHEMA_UID);
}

const chain = {
  id: GIWA_SEPOLIA.id,
  name: GIWA_SEPOLIA.name,
  nativeCurrency: GIWA_SEPOLIA.currency,
  rpcUrls: {default: {http: [RPC]}},
} as const;

const EAS_ABI = parseAbi([
  "struct AttestationRequestData { address recipient; uint64 expirationTime; bool revocable; bytes32 refUID; bytes data; uint256 value; }",
  "struct AttestationRequest { bytes32 schema; AttestationRequestData data; }",
  "function attest(AttestationRequest request) payable returns (bytes32)",
  "event Attested(address indexed recipient, address indexed attester, bytes32 uid, bytes32 indexed schemaUID)",
]);

const EAS_READ_ABI = parseAbi([
  "struct Attestation { bytes32 uid; bytes32 schema; uint64 time; uint64 expirationTime; uint64 revocationTime; bytes32 refUID; address recipient; address attester; bool revocable; bytes data; }",
  "function getAttestation(bytes32 uid) view returns (Attestation)",
]);

const ATTESTED_EVENT = parseAbiItem(
  "event Attested(address indexed recipient, address indexed attester, bytes32 uid, bytes32 indexed schemaUID)",
);

const FIELDS = [
  {type: "address"}, // influencer
  {type: "bytes32"}, // platform
  {type: "string"}, //  handle
  {type: "uint64"}, //  followers
  {type: "uint64"}, //  verifiedAt
  {type: "bytes32"}, // sourceHash — 관측 원문 해시
] as const;

export interface Identity {
  address: Address;
  platform: string;
  handle: string;
  followers: number;
  verifiedAt: number;
  /** 관측 원문 해시. 같은 핸들을 다시 쳐서 대조할 수 있다 */
  sourceHash: Hex;
  uid: Hex;
}

function clients() {
  const account = privateKeyToAccount(KEY as Hex);
  return {
    account,
    wallet: createWalletClient({account, chain, transport: http(RPC)}),
    pub: createPublicClient({chain, transport: http(RPC)}),
  };
}

/**
 * 확인 결과를 체인에 적는다.
 *
 * 다시 확인하면 새 어테스테이션을 낸다 — 팔로워는 변하므로 최신 것을 읽는다.
 * 예전 것을 철회하지 않는 이유는, "그때는 N명이었다" 는 기록이 남는 게 맞기 때문이다.
 */
export async function issueIdentity(input: {
  address: Address;
  platform: string;
  handle: string;
  followers: number;
  sourceHash: Hex;
}): Promise<Hex> {
  if (!identityReady()) throw new Error("attestor is not configured");
  const {wallet, pub} = clients();

  const hash = await wallet.writeContract({
    address: EAS_ADDRESS as Address,
    abi: EAS_ABI,
    functionName: "attest",
    args: [
      {
        schema: IDENTITY_SCHEMA_UID as Hex,
        data: {
          /* 수신자가 그 크리에이터의 주소다. 주소만으로 되찾을 수 있게 하는 열쇠다 */
          recipient: input.address,
          expirationTime: 0n,
          revocable: true,
          refUID: `0x${"00".repeat(32)}`,
          data: encodeAbiParameters(FIELDS, [
            input.address,
            stringToHex(input.platform, {size: 32}),
            input.handle,
            BigInt(Math.max(0, Math.floor(input.followers))),
            BigInt(Math.floor(Date.now() / 1000)),
            input.sourceHash,
          ]),
          value: 0n,
        },
      },
    ],
  });

  const receipt = await pub.waitForTransactionReceipt({hash});
  if (receipt.status !== "success") throw new Error("the identity record transaction failed");
  const logs = parseEventLogs({abi: EAS_ABI, eventName: "Attested", logs: receipt.logs});
  const uid = logs[0]?.args.uid;
  if (!uid) throw new Error("no UID found in the Attested event");
  return uid;
}

/**
 * 이 주소의 신원을 체인에서 읽는다. 가장 최근에 확인된 것.
 *
 * 스키마·발급자·수신자가 모두 인덱스된 토픽이라 좁혀 물을 수 있다 —
 * 전체를 훑지 않는다.
 */
export async function findIdentity(address: Address): Promise<Identity | null> {
  if (!identityReady()) return null;
  const {pub, account} = clients();
  try {
    const head = await pub.getBlockNumber();
    const logs = await getLogsChunked(ESCROW_FROM_BLOCK, head, (fromBlock, toBlock) =>
      pub.getLogs({
        address: EAS_ADDRESS as Address,
        event: ATTESTED_EVENT,
        args: {
          schemaUID: IDENTITY_SCHEMA_UID as Hex,
          attester: account.address,
          recipient: address,
        },
        fromBlock,
        toBlock,
      }),
    );

    /* 최근 것부터 본다. 팔로워는 변하므로 마지막 확인이 맞다 */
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
      try {
        const [who, platform, handle, followers, verifiedAt, sourceHash] = decodeAbiParameters(
          FIELDS,
          a.data,
        );
        if ((who as string).toLowerCase() !== address.toLowerCase()) continue;
        return {
          address: who as Address,
          platform: (platform as string).replace(/^0x/, "")
            ? Buffer.from((platform as string).slice(2), "hex").toString("utf8").replace(/\0+$/, "")
            : "",
          handle: handle as string,
          followers: Number(followers),
          verifiedAt: Number(verifiedAt),
          sourceHash: sourceHash as Hex,
          uid: log.args.uid as Hex,
        };
      } catch {
        continue;
      }
    }
  } catch {
    /* 못 읽으면 null. 지어내지 않는다 */
  }
  return null;
}
