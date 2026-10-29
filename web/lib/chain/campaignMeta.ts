import {decodeAbiParameters, encodeAbiParameters, hexToString, type Hex} from "viem";
import type {Access, BriefRule, Campaign, Eligibility, Mission, Term, TermKind, Trust} from "@/lib/core/types";
import {computeBriefHash} from "@/lib/core/brief";
import {displaySymbol, RETIRED_CAMPAIGN_IDS} from "@/lib/chain";
import {missionHash, missionProblem} from "@/lib/core/mission";

/**
 * 캠페인의 사람이 읽는 부분 — 온체인 저장.
 *
 * 에스크로가 들고 있는 건 돈과 조건이다. 제목·규칙 본문·항목 이름은 없다
 * (`rulesHash` 하나로 해시만 고정한다). 그래서 캠페인 목록을 체인에서 읽어 오면
 * 금액은 나오는데 무슨 캠페인인지 알 수 없다.
 *
 * 그 텍스트를 EAS 어테스테이션에 실어 같은 체인에 둔다. 서버 데이터베이스를 두지
 * 않는 이유는, 디스크가 날아가면 캠페인이 이름을 잃기 때문이다.
 *
 * ⚠️ **광고주 지갑이 직접 발급한다.** 서버가 발급하면 "이 캠페인의 제목은 이것"을
 * 우리가 대신 선언하는 셈이라, 우리를 믿어야만 목록을 믿을 수 있다. 광고주가
 * 발급하면 읽는 쪽이 `attester == campaigns(id).brand`로 대조해서 위조를 걸러낸다 —
 * 아무나 남의 캠페인에 제목을 붙일 수 없다. 서버 인증도 필요 없어진다.
 */

/** ⚠️ 이 문자열이 바뀌면 UID가 바뀐다. 등록된 스키마와 한 글자도 달라선 안 된다 */
export const CAMPAIGN_META_SCHEMA_DEF = "uint256 campaignId,bytes32 briefHash,string meta";

/**
 * `keccak256(abi.encodePacked(def, address(0), true))` — 결정적이다.
 * GIWA Sepolia에 2026-08-03 등록했다 (tx 0x23bf6d0f…0635d).
 */
export const CAMPAIGN_META_SCHEMA_UID =
  (process.env.NEXT_PUBLIC_CAMPAIGN_SCHEMA_UID ?? "").trim() ||
  "0x9fa7ffc1f5d0e97c0f4269830c33a6ce0a32b742de1d11d1575add8e8e597bfb";

/**
 * 항목의 사람이 읽는 부분.
 *
 * ⚠️ 배열 순서가 온체인 `terms[campaignId][i]`의 i와 같아야 한다. `fund.ts`가
 * `campaign.terms`를 순서대로 올리므로 그 순서를 그대로 유지한다. 어긋나면
 * "게시 5만원" 자리에 "구매 3천원"이 붙는다.
 */
export interface MetaTerm {
  id: string;
  kind: TermKind;
  label: string;
  unitLabel: string;
  /** 조건 이름(`naru.post.v1`). 체인의 `Term.schema`는 EAS 스키마 UID라 이름이 없다 */
  schema: string;
  source: string;
  trust: Trust;
  live: boolean;
  /** 1인당 상한. 체인의 `maxUnitsPerInfluencer`는 캠페인 전체 상한이라 다른 값이다 */
  perPerson: number;
  /**
   * 미션 항목이면 템플릿·입력값·규칙. 체인의 `terms[i].briefHash` 가 이 값의
   * `missionHash` 여야 판정한다 (`termVerified`). `v:1` 판에 나중에 붙인 필드다.
   */
  mission?: Mission;
}

export interface CampaignMeta {
  /** 스키마를 다시 등록하지 않고 모양을 바꿀 수 있게 판을 적는다 */
  v: 1;
  title: string;
  brand: string;
  product: string;
  /**
   * 이 광고주가 뭐 하는 곳인지 한 줄.
   *
   * 크리에이터 화면에서 브랜드 이름만 보고는 참여를 판단할 수 없다 — 처음 보는
   * 이름이면 뭐 하는 곳인지가 먼저 궁금하다. `goalId` 로는 대신할 수 없다
   * (체인 캠페인에서 실제로 엉뚱한 값이 들어가 있었다).
   *
   * `v:1` 판이라 필드를 늘려도 스키마를 다시 등록하지 않는다. 옛 캠페인에는 없으니
   * 없을 때를 화면이 견뎌야 한다.
   */
  about?: string;
  /** 광고주 홈페이지. ⚠️ 링크로 쓰기 전에 `safeHttpUrl`을 통과시킨다 */
  site?: string;
  /**
   * 이 광고를 왜 하는지 · 어떤 분을 찾는지.
   *
   * 규칙(`rules`)만으로는 "무엇을 하면 대금이 나가나"까지만 전해진다. 광고주가 뭘
   * 얻으려는지는 안 담겨서, 규칙을 다 지켰는데도 원하지 않은 글이 올라온다.
   *
   * ⚠️ 판정에는 쓰이지 않는다. `briefHash`는 `rules`만으로 계산되므로 이 두 값이
   * 바뀌어도 기존 캠페인의 해시가 깨지지 않는다 — 그래서 나중에 붙일 수 있었다.
   */
  why?: string;
  wanted?: string;
  goalId: string;
  seats: number;
  discountCode: string;
  token: string;
  tokenAddress?: string;
  tokenRate: number;
  /**
   * 예치할 때 토큰에서 읽은 소수 자리.
   *
   * 원화 → 토큰 환산을 되돌리는 데 필요하다. 지금 다시 읽으면 되지만, 그러면
   * 캠페인마다 RPC 호출이 하나 늘고 토큰이 바뀌었을 때 과거 금액이 흔들린다.
   * 그때 쓴 값을 그대로 남긴다.
   */
  tokenDecimals: number;
  /**
   * 모집 기간(일).
   *
   * 체인에는 마감 시각만 있어서 "언제 열렸나"를 알 수 없다. 이 값이 있으면
   * `deadline - deadlineDays`로 개설 시점이 나온다 — 광고주가 적은 숫자가
   * 아니라 체인의 마감에서 역산한 값이다.
   */
  deadlineDays: number;
  /** 예치 트랜잭션. 광고주가 적어 주는 값이라 익스플로러에서 대조해야 한다 */
  fundTx?: string;
  /**
   * 자격 조건 원문.
   *
   * 체인에도 있지만 `Access.Reputation`일 때만 저장되고(컨트랙트 L407),
   * 분야·플랫폼은 bytes32라 32바이트를 넘는 한글이 잘린다. 표시는 이 값을 쓰고,
   * 실제로 강제되는 값은 체인에서 읽는다.
   */
  eligibility: Eligibility;
  rules: BriefRule[];
  terms: MetaTerm[];
}

export function buildCampaignMeta(campaign: Campaign, tokenDecimals: number): CampaignMeta {
  return {
    v: 1,
    title: campaign.title,
    brand: campaign.brand,
    product: campaign.product,
    about: campaign.about,
    site: campaign.site,
    why: campaign.why,
    wanted: campaign.wanted,
    goalId: campaign.goalId,
    seats: campaign.seats,
    discountCode: campaign.discountCode,
    token: campaign.token,
    tokenAddress: campaign.tokenAddress,
    tokenRate: campaign.tokenRate,
    tokenDecimals,
    deadlineDays: campaign.deadlineDays,
    fundTx: campaign.txHash,
    eligibility: campaign.eligibility,
    rules: campaign.rules,
    terms: campaign.terms.map((t) => ({
      id: t.id,
      kind: t.kind,
      label: t.label,
      unitLabel: t.unitLabel,
      schema: t.schema,
      source: t.source,
      trust: t.trust,
      live: t.live,
      perPerson: t.perPerson,
      mission: t.mission,
    })),
  };
}

export function encodeCampaignMeta(campaignId: number, briefHash: Hex, meta: CampaignMeta): Hex {
  return encodeAbiParameters(
    [{type: "uint256"}, {type: "bytes32"}, {type: "string"}],
    [BigInt(campaignId), briefHash, JSON.stringify(meta)],
  );
}

export interface DecodedMeta {
  campaignId: number;
  briefHash: Hex;
  meta: CampaignMeta;
}

/** 못 읽으면 null. 남이 같은 스키마로 아무 문자열이나 넣어 둘 수 있다 */
export function decodeCampaignMeta(data: Hex): DecodedMeta | null {
  try {
    const [campaignId, briefHash, json] = decodeAbiParameters(
      [{type: "uint256"}, {type: "bytes32"}, {type: "string"}],
      data,
    );
    const meta = JSON.parse(json) as CampaignMeta;
    if (meta?.v !== 1 || typeof meta.title !== "string" || !Array.isArray(meta.terms)) return null;
    return {campaignId: Number(campaignId), briefHash: briefHash as Hex, meta};
  } catch {
    return null;
  }
}

/**
 * 토큰 최소 단위 → 원.
 *
 * `fund.ts`의 `toRaw`를 되돌린다. `Number(raw)`를 먼저 하면 안 된다 —
 * 18자리 토큰에서 raw는 2^53을 넘고, 그 순간 끝자리가 뭉개진다.
 * 정수로 100배까지 줄인 다음에 실수로 넘긴다 (원 단위 소수점 둘째 자리까지).
 */
export function rawToKrw(raw: bigint, rate: number, decimals: number): number {
  const per = BigInt(Math.round(rate) > 0 ? Math.round(rate) : 1);
  const scaled = (raw * per * 100n) / 10n ** BigInt(decimals);
  return Number(scaled) / 100;
}

const ACCESS_FROM_ONCHAIN: Access[] = ["open", "allowlist", "reputation"];

/** bytes32에 담긴 문자열을 되돌린다. 0이면 빈 문자열 */
export function b32ToString(value: Hex): string {
  try {
    return hexToString(value, {size: 32}).replace(/\0+$/, "");
  } catch {
    return "";
  }
}

/** 체인에서 읽은 캠페인 한 건 (금액은 토큰 최소 단위 그대로) */
export interface ChainCampaign {
  id: number;
  brand: Hex;
  deadline: number;
  /**
   * 원래 마감(초) — 광고주가 마감을 늘렸을 때만 있다 (v2 2.1.0 `DeadlineExtended` 의 첫 `from`, 색인기가 준다).
   * 개설 시점을 `마감 − 기간` 으로 역산하므로, 늘린 뒤 지금 마감으로 셈하면 개설이 늘린 만큼 뒤로 밀린다.
   */
  firstDeadline?: number;
  access: number;
  cancelled: boolean;
  token: Hex;
  claimGrace: number;
  disputeWindow: number;
  attestor: Hex;
  rulesHash: Hex;
  fundedRaw: bigint;
  releasedRaw: bigint;
  eligibility: {minScore: number; minFollowers: number; category: Hex; platform: Hex};
  terms: {
    briefHash: Hex;
    unitPriceRaw: bigint;
    maxUnits: number;
    requirePreApproval: boolean;
    budgetRaw: bigint;
    spentRaw: bigint;
    retentionDays: number;
  }[];
}

/**
 * 체인 + 메타 → 화면이 쓰는 `Campaign`.
 *
 * 돈과 조건은 체인 값을 쓴다. 로컬 상태와 어긋나면 체인이 맞다 —
 * 컨트랙트가 자금의 유일한 출처다.
 */
export function campaignFromChain(chain: ChainCampaign, meta: CampaignMeta): Campaign {
  const rate = meta.tokenRate;
  const dec = meta.tokenDecimals;
  const krw = (raw: bigint) => rawToKrw(raw, rate, dec);

  /* 개설 시점 — 체인의 마감에서 역산한다 */
  const createdAt = ((chain.firstDeadline ?? chain.deadline) - meta.deadlineDays * 86400) * 1000;

  const terms: Term[] = chain.terms.map((t, i) => {
    const m = meta.terms[i];
    return {
      id: m?.id ?? `term_${i}`,
      kind: m?.kind ?? "post",
      /*
       * 화면은 이 값을 쓰지 않는다 — 이름·단위는 `kind` 로 사전에서 꺼낸다
       * (`termCopy`). 여기 채우는 건 저장 모양을 맞추기 위한 자리다.
       */
      label: m?.label ?? `term ${i + 1}`,
      unitLabel: m?.unitLabel ?? "unit",
      schema: m?.schema ?? "",
      source: m?.source ?? "",
      trust: m?.trust ?? "low",
      live: m?.live ?? false,
      perPerson: m?.perPerson ?? 1,
      mission: m?.mission,
      unitPrice: krw(t.unitPriceRaw),
      maxUnits: t.maxUnits,
      requirePreApproval: t.requirePreApproval,
      retentionDays: t.retentionDays,
      budget: krw(t.budgetRaw),
      spent: krw(t.spentRaw),
    };
  });

  /* 강제되는 자격은 체인 값이다. Reputation이 아니면 체인에 안 담기므로 메타를 쓴다 */
  const onchainElig = chain.access === 2;
  const eligibility: Eligibility = {
    minTemp: onchainElig ? chain.eligibility.minScore / 10 : meta.eligibility.minTemp,
    minFollowers: onchainElig ? chain.eligibility.minFollowers : meta.eligibility.minFollowers,
    category: b32ToString(chain.eligibility.category) || meta.eligibility.category,
    platform: b32ToString(chain.eligibility.platform) || meta.eligibility.platform,
  };

  /* v2 로 옮겨 내린 v1 캠페인은 마감으로 본다 — 랜딩 · 프로젝트 · 상세 화면이 한 곳에서 같이 닫힌다 */
  const open = !chain.cancelled && chain.deadline * 1000 > Date.now() && !RETIRED_CAMPAIGN_IDS.has(chain.id);

  return {
    /* 체인 캠페인의 앱 id. 표본 시드(`cmp_…`)와 절대 겹치지 않게 접두사를 다르게 둔다 */
    id: `chain_${chain.id}`,
    goalId: meta.goalId,
    brand: meta.brand,
    /* 상호가 아니라 예치한 지갑이다. 콘솔이 "내 캠페인"을 이걸로 고른다 */
    brandAddress: chain.brand,
    title: meta.title,
    product: meta.product,
    about: meta.about,
    site: meta.site,
    why: meta.why,
    wanted: meta.wanted,
    token: displaySymbol(chain.token, meta.token),
    tokenAddress: meta.tokenAddress,
    chainToken: chain.token,
    tokenDecimals: dec,
    tokenRate: rate,
    seats: meta.seats,
    /* 메타 값 그대로 — 메타를 다시 올릴 때(미션 추가) 이 값이 실린다. 늘린 마감은 `deadlineAt` 이 든다 */
    deadlineDays: meta.deadlineDays,
    deadlineAt: chain.deadline * 1000,
    claimGraceDays: Math.round(chain.claimGrace / 86400),
    disputeWindowDays: Math.round(chain.disputeWindow / 86400),
    access: ACCESS_FROM_ONCHAIN[chain.access] ?? "reputation",
    eligibility,
    /* 온체인 지명 목록은 주소다. 화면의 지명은 크리에이터 id라 옮길 수 없다 */
    allowlist: [],
    terms,
    rules: Array.isArray(meta.rules) ? meta.rules : [],
    briefHash: chain.rulesHash,
    discountCode: meta.discountCode,
    status: open ? "active" : "closed",
    funded: krw(chain.fundedRaw),
    released: krw(chain.releasedRaw),
    createdAt,
    txHash: meta.fundTx,
    onchainId: chain.id,
  };
}

/**
 * 메타가 체인에 고정된 것과 같은가.
 *
 * - 옛 캠페인: 메타 규칙의 해시 == 캠페인 `rulesHash` (지금까지와 같다)
 * - 미션 캠페인: **항목마다** 메타의 `missionHash` == 체인 `terms[i].briefHash`.
 *   나중에 `addTerm` 한 항목은 캠페인 해시에 못 들어가므로 항목 해시만이 근거다
 */
export function metaVerified(meta: CampaignMeta, chain: Pick<ChainCampaign, "rulesHash" | "terms">): boolean {
  if (!meta.terms.some((t) => t?.mission)) {
    return computeBriefHash(meta.rules ?? []).toLowerCase() === chain.rulesHash.toLowerCase();
  }
  /* 체인에 항목이 없으면 대조할 것도 없다. 빈 `every` 의 참을 "맞다" 로 읽지 않는다 */
  return chain.terms.length > 0 && chain.terms.every((_, i) => termVerified(meta, chain, i));
}

/** 미션 항목 하나가 체인에 고정된 것과 같은가. 메타가 그 항목을 모르면 false */
export function termVerified(meta: CampaignMeta, chain: Pick<ChainCampaign, "terms">, termId: number): boolean {
  const mission = meta.terms[termId]?.mission;
  const onchain = chain.terms[termId]?.briefHash;
  if (!mission || !onchain) return false;
  /* 해시가 맞아도 판정할 수 없는 모양이면 거부한다 — 판정기가 던지는 대신 여기서 닫는다 */
  if (missionProblem(mission)) return false;
  return missionHash(mission).toLowerCase() === onchain.toLowerCase();
}
