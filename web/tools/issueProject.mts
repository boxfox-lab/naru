/**
 * 프로젝트 레코드를 운영자가 직접 발급한다 (PROJECT-PAGES.md §2.2).
 *
 * `/api/project` 는 지갑 세션 + 체인 X 신원으로 소유를 증명한다. 이 도구는 그걸 건너뛴다 —
 * **예약어 slug(`naru`)와 이전 · 분쟁 처리**용이다. 그래서 우리 어테스터 키로만 돈다.
 * 공식 X 의 불변 식별자는 X 프로필을 직접 읽어 채운다 (손으로 적지 않는다).
 *
 * 스키마가 아직 등록 안 됐으면 먼저 등록한다 (`REGISTER=1`). 등록은 누가 해도 같은 UID 다.
 *
 *   cd web
 *   set -a && . ./.env.local && set +a        # ATTESTOR_PRIVATE_KEY · NEXT_PUBLIC_ATTESTOR_ADDRESS 등
 *   SLUG=naru NAME='NARU' ABOUT='성과만큼 에스크로에서 나가는 광고' X=narupay_com \
 *   OWNER=0x27369b9F11645107A656681B0e2Af0031541Cd7d SITE=https://narupay.com \   # naru 소유 = 프로젝트 지갑 (2026-11-10 이전, DEPLOY.md §키)
 *   TELEGRAM=https://t.me/… REGISTER=1 DRY=1 npx tsx tools/issueProject.mts
 *
 * `DRY=1` 이면 검사와 레코드만 찍고 체인에 안 나간다. 먼저 그렇게 돌려 볼 것.
 * ⚠️ `.mts` 는 tsconfig include 밖이다. 돈은 안 나가지만 가스는 나간다 — `pnpm check:tools`.
 */
import {createPublicClient, createWalletClient, http, parseAbi, type Address, type Hex} from "viem";
import {privateKeyToAccount} from "viem/accounts";
import {ATTESTOR_ADDRESS, GIWA_SEPOLIA, isAddress} from "../lib/chain";
import {PROJECT_SCHEMA_DEF, PROJECT_SCHEMA_UID} from "../lib/chain/project";
import {projectProblem, type ProjectRecord} from "../lib/core/project";
import {observeXProfile} from "../lib/observe/xProfile";
import {issueProject, readProjects} from "../lib/server/project";

/** GIWA Sepolia 의 EAS SchemaRegistry (OP Stack 프리디플로이) */
const SCHEMA_REGISTRY = "0x4200000000000000000000000000000000000020" as const;
const RPC = process.env.NEXT_PUBLIC_GIWA_RPC || GIWA_SEPOLIA.rpc;
const DRY = !!process.env.DRY;

const env = (k: string) => (process.env[k] ?? "").trim();
const owner = env("OWNER");
if (!isAddress(owner)) throw new Error("OWNER 는 프로젝트 소유 지갑 주소다");
if (!isAddress(ATTESTOR_ADDRESS)) throw new Error("NEXT_PUBLIC_ATTESTOR_ADDRESS 가 없다");

const xHandle = env("X").replace(/^@/, "");
const profile = await observeXProfile(xHandle);
if (profile.status !== "ok") throw new Error(`X 프로필을 못 읽었다: ${JSON.stringify(profile)}`);

const record: ProjectRecord = {
  v: 1,
  slug: env("SLUG").toLowerCase(),
  name: env("NAME"),
  about: env("ABOUT"),
  logo: env("LOGO") || undefined,
  links: {site: env("SITE") || undefined, telegram: env("TELEGRAM") || undefined},
  xHandle: profile.profile.handle.replace(/^@/, ""),
  xAuthorId: profile.profile.authorId,
};
/* 예약어는 이 도구의 몫이라 허용한다. 나머지 검사는 API 와 같다 */
const problem = projectProblem(record, {allowReserved: true});
if (problem) throw new Error(`레코드가 틀렸다: ${problem}`);

const read = await readProjects({fresh: true});
if (read.status !== "ok") throw new Error("기존 프로젝트를 못 읽었다 — 중복 검사 없이 발급하지 않는다");
const taken = read.projects.get(record.slug);
if (taken && taken.owner.toLowerCase() !== owner.toLowerCase()) {
  /* 마지막 레코드 하나만 철회하면 된다 — 읽는 쪽이 그 소유자의 앞선 레코드까지 놓는다 (`resolveProjects`) */
  throw new Error(`slug 를 다른 지갑(${taken.owner})이 갖고 있다. 이전이면 그 레코드(${taken.uid})를 먼저 철회한다`);
}
const xUsed = [...read.projects.values()].find((p) => p.xAuthorId === record.xAuthorId && p.slug !== record.slug);
if (xUsed) throw new Error(`이 X 는 이미 /${xUsed.slug} 가 쓴다`);

console.log("schema  ", PROJECT_SCHEMA_DEF, PROJECT_SCHEMA_UID);
console.log("owner   ", owner);
console.log("record  ", JSON.stringify(record, null, 2));
console.log(taken ? "→ 수정 (같은 소유자)" : "→ 새로 발급");
if (DRY) process.exit(0);

const chain = {
  id: GIWA_SEPOLIA.id,
  name: GIWA_SEPOLIA.name,
  nativeCurrency: GIWA_SEPOLIA.currency,
  rpcUrls: {default: {http: [RPC]}},
} as const;
const pub = createPublicClient({chain, transport: http(RPC)});

if (process.env.REGISTER) {
  const registry = parseAbi([
    "struct SchemaRecord { bytes32 uid; address resolver; bool revocable; string schema; }",
    "function getSchema(bytes32 uid) view returns (SchemaRecord)",
    "function register(string schema, address resolver, bool revocable) returns (bytes32)",
  ]);
  const existing = await pub.readContract({address: SCHEMA_REGISTRY, abi: registry, functionName: "getSchema", args: [PROJECT_SCHEMA_UID]});
  if (existing.uid === PROJECT_SCHEMA_UID) {
    console.log("schema already registered");
  } else {
    const account = privateKeyToAccount(env("ATTESTOR_PRIVATE_KEY") as Hex);
    const wallet = createWalletClient({account, chain, transport: http(RPC)});
    const hash = await wallet.writeContract({
      address: SCHEMA_REGISTRY,
      abi: registry,
      functionName: "register",
      args: [PROJECT_SCHEMA_DEF, "0x0000000000000000000000000000000000000000", true],
    });
    const r = await pub.waitForTransactionReceipt({hash});
    if (r.status !== "success") throw new Error(`schema register failed: ${hash}`);
    console.log("schema registered", hash);
  }
}

const uid = await issueProject(owner as Address, record);
console.log("issued  ", uid);
console.log(`→ /${record.slug}`);
