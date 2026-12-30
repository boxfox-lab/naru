/**
 * 체인 어댑터 — 주소·RPC·지갑 provider.
 *
 * ⚠️ 배럴이 아니다. `lib/chain/` 폴더의 **입구 모듈**이라 파일 이름이 `index.ts`
 * 일 뿐이고, 여기서 다른 파일을 다시 내보내지 않는다. 읽기는 `./onchain`,
 * 쓰기는 `./fund`, 체인 ↔ 화면 변환은 `./campaignMeta` 에 있다.
 *
 * UX.md §9 설계 제약: 컨트랙트 배포 여부가 뒤집혀도 화면이 무너지지 않아야 한다.
 * `NEXT_PUBLIC_ESCROW_ADDRESS` 하나로 동작과 라벨이 함께 바뀐다.
 */

/**
 * RPC는 바꿀 수 있어야 한다.
 * 로컬 포크(`anvil --fork-url`)도 chainId가 같은 91342라, 이 값만 바꾸면
 * 배포 전에도 실제 서명 흐름을 그대로 돌려볼 수 있다.
 */
const RPC = (process.env.NEXT_PUBLIC_GIWA_RPC ?? "").trim() || "https://sepolia-rpc.giwa.io";

export const GIWA_SEPOLIA = {
  id: 91342,
  name: "GIWA Sepolia",
  rpc: RPC,
  explorer: "https://sepolia-explorer.giwa.io",
  currency: {name: "Ether", symbol: "ETH", decimals: 18},
} as const;

/**
 * 블록 0 의 시각(초). GIWA 는 OP Stack 이라 블록이 **정확히 1초**마다 나온다 — 블록 1 · 1,000,000 · 38,095,508 · 39,839,413 의
 * 시각이 전부 `이 값 + 블록 번호` 였다 (2026-10-28 실측). 적립 이벤트에는 블록 번호만 있어(색인기) 시각을 이걸로 낸다 —
 * 블록마다 RPC 로 묻지 않는다.
 */
export const GIWA_GENESIS_TIME = 1_753_345_116;
export const blockTime = (block: number | bigint | string): number => GIWA_GENESIS_TIME + Number(block);

/** OP Stack predeploy — GIWA에 이미 배포되어 있다 (GIWA-INFRA.md 참조) */
export const EAS_ADDRESS = "0x4200000000000000000000000000000000000021";
/*
 * `SCHEMA_REGISTRY_ADDRESS`·`DOJANG_*` 주소는 지웠다 (2026-08-05).
 * 브라우저에서는 아무 데서도 읽지 않았다 — 스키마 등록은 `script/`가, Dojang은
 * 아직 아무도 안 쓴다. 주소는 `GIWA-INFRA.md`와 `attestor/src/config.ts`에 있다.
 * 안 쓰는 주소를 여기 두면 "화면이 이미 붙어 있다"로 읽힌다.
 */

export const ESCROW_ADDRESS = (process.env.NEXT_PUBLIC_ESCROW_ADDRESS ?? "").trim();

/**
 * 우리 서버가 쓰는 어테스터 주소.
 *
 * 캠페인마다 `attestor` 가 하나 박히고 그건 바꿀 수 없다. 그 주소가 우리가 아니면
 * `pay()` 를 우리가 부를 수 없다 — 성과를 채워도 돈이 안 나간다. 그래서 크리에이터
 * 목록에서 그런 캠페인을 걸러내야 한다 (헛일을 시키지 않는다).
 */
export const ATTESTOR_ADDRESS = (process.env.NEXT_PUBLIC_ATTESTOR_ADDRESS ?? "").trim();

/* ────────────────────── 에스크로 v2 (ESCROW-V2.md) ──────────────────────
 * 증명이 들어오면 적립되고 받는 사람이 원할 때 받는다. v1 과 **같이 산다** —
 * v2 캠페인 id 는 1,000,000 부터라 id 만 보고 어느 에스크로인지 안다 (`escrowFor`).
 * 주소 · 스키마는 공개값이라 기본값을 코드에 둔다. 빌드 때 박히는 `NEXT_PUBLIC_*` 를
 * Jenkins 잡에 새로 넣지 않아도 된다 (잡 설정을 바꾸려면 Jenkins 재시작이 필요하다).
 * ──────────────────────────────────────────────────────────────────── */
export const ESCROW_V2_ADDRESS = (
  (process.env.NEXT_PUBLIC_ESCROW_V2_ADDRESS ?? "").trim() || "0x431333FF1FacB1224b30d13155FAc87Adf468Aa0"
);
/** v2 프록시 배포 블록 (DEPLOY.md §에스크로 v2) */
export const ESCROW_V2_FROM_BLOCK = BigInt((process.env.NEXT_PUBLIC_ESCROW_V2_FROM_BLOCK ?? "").trim() || "38095508");
export const V2_FIRST_CAMPAIGN_ID = 1_000_000;
export const JOIN_V2_SCHEMA_UID = "0x9f4686d5549b7ce7901dbd6a8b16a801964d29413b75403abbcd18f4e812f683";
export const PERF_V2_SCHEMA_UID = "0xcb164eaf1e4c9cdc5f0b6595a5e6a6abbef0a38845eee0796d5e25ab8310fedb";
export const PREAPPROVAL_V2_SCHEMA_UID = "0x6129028349364d805d7a858b82e65e293351ba60ee1e40efcf1e8de7409d9d4d";

/**
 * 화면 · 지급에서 내린 v1 캠페인 (ESCROW-V2.md §8 D4).
 * 시즌 1 을 v2 로 새로 예치하면서 v1 #15 를 내렸다 — 같은 미션이 두 시즌으로 보이고 양쪽에서 받으면 안 된다.
 * 매체별 캠페인(#11~#14)도 v2 #1000001~#1000004 로 새로 예치하고 내렸다 (2026-10-08 · 지급 0건이었다).
 * v2 #1000000(시즌 1)도 내렸다 (2026-10-29) — 시즌제를 하지 않기로 했다. v2 에는 마감 전에 닫는 함수가 없어서
 * 체인 마감(11/05)까지는 우리 어테스터가 판정을 안 내는 것으로 막는다.
 * 매체별 KRWx 글 캠페인(v2 #1000001~#1000004)도 내렸다 (2026-10-29) — 가치 없는 테스트 토큰이고 소개 트윗 미션과 겹친다.
 * 지급 0건이었다. 미션은 v2 #1000023 하나로 모은다 (MISSIONS.md §개편).
 * 예치금은 그대로 묶여 있다가 유예가 지나면 환불한다 (`refundUnreleased`). 이미 받은 돈은 그대로다.
 */
export const RETIRED_CAMPAIGN_IDS: ReadonlySet<number> = new Set([
  11, 12, 13, 14, 15, 1_000_000, 1_000_001, 1_000_002, 1_000_003, 1_000_004,
  /* 「NARU 미션」 옛 NPT 판 — 2026-10-29 새 NPT(NaruPoint)로 처음부터 다시 예치했다. 적립된 것은 그대로 받을 수 있다 */
  1_000_023,
  /*
   * Vorda × NARU 1차 예치(미션 3개 · 300건) — 공개 전(12/7)에 5,000명 규모 · 미션 8개로 다시 예치했다(2026-11-30 사용자 결정).
   * 보상 단가가 체인에 고정이라 고칠 수 없었다. 지급 0건. 90만 NPT 는 마감 + 유예(2027-01-03) 뒤 `refundUnreleased`
   */
  1_000_027,
]);

/**
 * 캠페인은 열어 두고 **항목 몇 개만** 내린다. 체인에는 항목 하나를 끄는 함수가 없어서 서버가 지급을 막고 화면이 숨긴다.
 *
 * #1000024 의 출석(6) · 연속 보너스(7) · 퀴즈(8) — X 연결(팔로워 10+) 없이 하라고 #1000025 「NARU 데일리」로 옮겼다
 * (2026-11-02). 둘 다 열어 두면 X 를 묶은 사람은 출석을 두 번 받는다. 이미 적립된 것은 그대로 받을 수 있다.
 */
export const RETIRED_TERMS: Readonly<Record<number, readonly number[]>> = {
  1_000_024: [6, 7, 8],
  /* Mergit 바운티(2026-12-02) — 3 은 자기가 건 바운티를 자기가 받는 지급도 통과했다(지급 0건일 때 내림) → 자기 지급을 빼고 검증자를 둘로 늘린 4 */
  1_000_025: [3],
  /*
   * Vorda 2회차(2026-12-01) — 6 크리에이터 수수료: 문구에 「수수료 0% 초과로 발행」이 빠졌다 → 8.
   * 2 소개 글 · 5 자랑 글: 태그만 단 글도 통과했다 → 토큰 링크나 스크린샷을 요구하는 9 · 10
   * 3 퀴즈: 우리가 만든 3문항 → Vorda 가 보낸 문항으로 바꾼 11 (12/1)
   */
  1_000_028: [2, 3, 5, 6],
};

/**
 * 캠페인보다 먼저 닫는 항목 — 마지막으로 받는 시각(unix 초). 이 시각이 지나면 내린 항목(`RETIRED_TERMS`)과 똑같이 지급을 막고 숨긴다.
 *
 * 체인의 마감은 캠페인 단위라 항목 하나만 두고 늘릴 수 없다. 미션의 `closesAt` 은 `missionHash` 에 들어가 있어 나중에 못 붙인다.
 * #1000025 의 Mergit 바운티(4) — 12/30 에 「NARU 데일리」 마감을 1/31 로 늘렸지만 파트너 미션은 처음 알린 12/31 23:59:59 KST 에 끝낸다.
 */
export const TERM_CLOSES_AT: Readonly<Record<number, Readonly<Record<number, number>>>> = {
  1_000_025: {4: Date.UTC(2026, 11, 31, 14, 59, 59) / 1000},
};
export const termClosesAt = (campaignId: number, termId: number): number | null => TERM_CLOSES_AT[campaignId]?.[termId] ?? null;

/** 처음부터 끝까지 내린 항목이거나, 먼저 닫는 시각이 지난 항목인가 */
export function isRetiredTerm(campaignId: number, termId: number, nowSec = Date.now() / 1000): boolean {
  if (RETIRED_TERMS[campaignId]?.includes(termId)) return true;
  const closes = termClosesAt(campaignId, termId);
  return closes !== null && nowSec > closes;
}

/** 이 캠페인은 v2(적립 · 받기)인가 — id 대역으로 가른다 */
export const isV2 = (campaignId: number | bigint) => Number(campaignId) >= V2_FIRST_CAMPAIGN_ID;
/** 이 캠페인의 에스크로 주소 */
export const escrowFor = (campaignId: number | bigint) => (isV2(campaignId) ? ESCROW_V2_ADDRESS : ESCROW_ADDRESS);

/** 예치 트랜잭션을 실제로 보낼 수 있는가 (UX.md §8.2) */
export const CHAIN_ENABLED = /^0x[0-9a-fA-F]{40}$/.test(ESCROW_ADDRESS);

export function isAddress(value: string) {
  return /^0x[0-9a-fA-F]{40}$/.test(value);
}

/* ────────────────────── 로그 조회 기준점 ──────────────────────
 * GIWA RPC는 `eth_getLogs`를 **10만 블록**까지만 받는다
 * (`query exceeds max block range 100000`, 2026-08-03 실측).
 * 체인은 이미 3200만 블록이라 0번부터 훑으면 통째로 거절당한다 —
 * 그런데 viem은 그걸 예외로 던지고, 삼키는 쪽에서는 "결과 없음"과 구분되지 않는다.
 *
 * 그래서 어디서부터 볼지 못 박는다. 아래 블록보다 앞에는 우리 이벤트가 존재할
 * 수 없으므로 결과가 달라지지 않는다. 재배포하면 같이 고친다.
 * ──────────────────────────────────────────────────────────── */

/**
 * `eth_getLogs` 한 번에 볼 수 있는 블록 수.
 *
 * ⚠️ **GIWA RPC 가 2026-09-30 에 한도를 10만에서 1만으로 낮췄다.** 실측:
 *
 *   폭 94,618 → `block range greater than 10000 max`
 *   폭 50,000 → 같은 오류
 *   폭 10,000 → 통과
 *
 * 10만으로 두면 `fetchSplitting` 이 받아 주긴 하지만 덩이마다 4번을 실패하고
 * 쪼개느라 요청 수가 폭발한다. 라우트가 그 전에 죽어서 랜딩이 통째로 비었다.
 * 1만으로 맞추면 같은 구간이 10덩이 · 1초에 끝난다 (실측).
 *
 * 한도는 또 바뀔 수 있다. `NEXT_PUBLIC_LOG_MAX_SPAN` 으로 코드 수정 없이 내릴 수 있다.
 */
export const LOG_MAX_SPAN = BigInt(
  (process.env.NEXT_PUBLIC_LOG_MAX_SPAN ?? "").trim() || "10000",
);

/** 에스크로 프록시가 배포된 블록. 이 앞에 캠페인·지급 이벤트는 없다 */
export const ESCROW_FROM_BLOCK = BigInt(
  (process.env.NEXT_PUBLIC_ESCROW_FROM_BLOCK ?? "").trim() || "32151557",
);

/**
 * 캠페인 메타를 **어디서부터 찾을지.**
 *
 * ⚠️ **스키마가 등록된 블록이 아니다. 재배포 때마다 앞으로 당긴다.**
 *
 * GIWA 는 1초 블록이라 한 달에 260만 블록씩 벌어진다. 스키마 등록 블록을 그대로
 * 두면 `eth_getLogs` 를 10만 단위로 50번 넘게 묻게 되고, 그중 한 덩이가 거절당하면
 * (분할 6단계로도 안 풀리는 구간이 있다) **랜딩이 통째로 빈다** — 메타를 못 읽으면
 * 모든 캠페인이 `metaMissing` 이 되기 때문이다. 2026-09-29 에 실제로 그렇게 됐다.
 *
 * 지금 값은 2026-09-29 캠페인 #11~#14 를 예치하기 직전이다. **이 블록보다 앞에
 * 예치된 캠페인은 제목을 못 읽어 목록에서 사라진다** — 그 시점에 열려 있던 캠페인이
 * 없어서 택한 값이다. 캠페인을 새로 예치하면 그 직전 블록으로 다시 당긴다.
 *
 * ✅ **색인 서버를 쓰면 이 한계가 없다** (2026-10-07). 색인기는 에스크로 시작
 * 블록부터 한 번 훑고 커서를 들고 있어서, 시작 블록을 앞으로 당길 이유가 없다.
 * `INDEXER_URL` 이 설정되면 메타는 거기서 오고 이 값은 쓰이지 않는다.
 * 실제로 #4·#5·#6·#8 의 제목이 돌아왔다 — 이 블록보다 앞에 있어서 사라졌던 것들이다.
 *
 * 이 값은 **색인 서버가 없을 때의 되돌아가는 경로**에만 남아 있다 (로컬 개발 ·
 * 색인 서버 장애). 그 경로는 여전히 이 한계를 갖는다.
 */
export const CAMPAIGN_META_FROM_BLOCK = BigInt(
  (process.env.NEXT_PUBLIC_CAMPAIGN_META_FROM_BLOCK ?? "").trim() || "37327100",
);

/* ─────────────────────────── 정산 토큰 ───────────────────────────
 * CampaignEscrow는 캠페인마다 `address token` 하나를 들고 IERC20으로만
 * 주고받는다. 그래서 광고주가 고른 정산 수단이 곧 예치되는 토큰이다 —
 * 어느 캠페인이든 MockKRW를 보내던 걸 여기서 갈랐다.
 * ──────────────────────────────────────────────────────────────── */

/** MockKRW. 테스트넷에서 누구나 발행할 수 있는 원화 토큰이다 */
export const MOCK_KRW_ADDRESS = (process.env.NEXT_PUBLIC_TOKEN_ADDRESS ?? "").trim();

/**
 * NPT — NARU 미션 보상 포인트 (`contracts/NaruPoint.sol`, GIWA Sepolia). 10억 개를 배포 때 한 번 발행했고 발행 함수가 없다.
 * 2026-10-29 새로 배포했다 — 옛 NPT 는 누구나 `mint` 할 수 있어 잔고에 뜻이 없었다. 순위는 그래도 잔고가 아니라 적립으로 센다.
 */
export const NPT_ADDRESS = "0x0Fb37512EB43FAC134b2c0a0F9ec36D278F9b19A";
/**
 * 옛 NPT(`MockToken`). 시즌 1 · #1000023 이 이걸로 예치됐다. 그 적립은 그대로 받을 수 있어야 해서 지우지 않는다.
 * 화면에선 심볼이 같아 두 줄이 헷갈리므로 `NPT (v1)` 로 보인다 (`displaySymbol`)
 */
export const NPT_LEGACY_ADDRESS = "0x00B127084a80E4762037ACdc17ccC61F6E075b7B";

/** 화면에 보일 토큰 심볼. 메타 심볼은 광고주가 적은 값이라 옛 NPT 와 새 NPT 가 똑같이 `NPT` 다 */
export function displaySymbol(address: string | undefined, symbol: string): string {
  return (address ?? "").toLowerCase() === NPT_LEGACY_ADDRESS.toLowerCase() ? `${symbol} (v1)` : symbol;
}

/**
 * 심볼 → GIWA Sepolia 주소.
 *
 * 전에는 MockKRW 하나뿐이라, 광고주가 USDT·USDC·WBTC·WETH를 고르면 예치가
 * 화면 처리로 떨어졌다. 정산 수단이 여럿이라는 게 이 제품의 주장인데 실제로
 * 쓸 수 있는 건 하나였다. 넷 다 대역을 올려서 이제 어느 쪽을 골라도 서명한다
 * (`script/DeployTokens.s.sol`, 소수 자리는 실물과 맞췄다).
 *
 * 주소가 비어 있으면 그 심볼은 여전히 화면 예치다 — 없는 주소로 approve를
 * 보내면 지갑이 알 수 없는 오류를 뱉는다.
 */
const DEPLOYED: Record<string, string> = {
  KRWx: MOCK_KRW_ADDRESS,
  USDT: (process.env.NEXT_PUBLIC_USDT_ADDRESS ?? "").trim(),
  USDC: (process.env.NEXT_PUBLIC_USDC_ADDRESS ?? "").trim(),
  WBTC: (process.env.NEXT_PUBLIC_WBTC_ADDRESS ?? "").trim(),
  WETH: (process.env.NEXT_PUBLIC_WETH_ADDRESS ?? "").trim(),
};

/** 등록된 심볼의 주소 (없으면 빈 문자열). 새 시즌 검사가 "등록 심볼 = 그 토큰" 인지 본다 */
export function deployedTokenAddress(symbol: string): string {
  return DEPLOYED[symbol] ?? "";
}

/**
 * 우리가 등록한 토큰이면 그 이름. 체인의 `symbol()` 은 배포할 때 붙인 이름이라 제품 이름과 다르다 —
 * MockKRW 는 `mKRW` 로 배포됐지만 제품에서는 KRWx 다. 새 시즌이 체인 이름을 그대로 메타에 적어
 * 칩은 KRWx 인데 금액은 mKRW 로 떴다 (2026-10-22 QA). 등록 안 된 주소는 빈 문자열.
 */
export function registeredTokenSymbol(address: string): string {
  const a = address.trim().toLowerCase();
  if (!a) return "";
  return Object.entries(DEPLOYED).find(([, addr]) => addr && addr.toLowerCase() === a)?.[0] ?? "";
}

export interface TokenTarget {
  address: string;
  /** 화면에서 테스트 토큰을 받아갈 수 있는가 — 우리가 올린 대역만 가능하다 */
  mintable: boolean;
}

/**
 * 이 캠페인이 실제로 주고받을 ERC-20.
 * null이면 고른 정산 수단에 대응하는 컨트랙트가 GIWA에 없다는 뜻이다.
 */
export function tokenTarget(campaign: {token: string; tokenAddress?: string}): TokenTarget | null {
  const listed = DEPLOYED[campaign.token] ?? "";
  /* 목록에 있는 건 전부 우리가 올린 테스트 대역이라 화면에서 받아갈 수 있다 */
  if (isAddress(listed)) return {address: listed, mintable: true};
  /* 자체 토큰은 광고주가 주소를 직접 넣는다. 컨트랙트는 어떤 ERC-20이든 받는다 */
  const own = (campaign.tokenAddress ?? "").trim();
  return isAddress(own) ? {address: own, mintable: false} : null;
}

export function txUrl(hash: string) {
  return `${GIWA_SEPOLIA.explorer}/tx/${hash}`;
}

export function addressUrl(address: string) {
  return `${GIWA_SEPOLIA.explorer}/address/${address}`;
}

export function shortHash(value: string, head = 6, tail = 4) {
  if (!value) return "";
  if (value.length <= head + tail + 2) return value;
  return `${value.slice(0, head)}…${value.slice(-tail)}`;
}

/** MetaMask에 GIWA Sepolia를 추가하고 전환한다 */
export async function switchToGiwa(provider: EthereumProvider) {
  const chainIdHex = `0x${GIWA_SEPOLIA.id.toString(16)}`;
  try {
    await provider.request({method: "wallet_switchEthereumChain", params: [{chainId: chainIdHex}]});
  } catch (err) {
    const code = (err as {code?: number})?.code;
    // 4902 = 지갑에 등록되지 않은 체인
    if (code !== 4902) throw err;
    await provider.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId: chainIdHex,
          chainName: GIWA_SEPOLIA.name,
          rpcUrls: [GIWA_SEPOLIA.rpc],
          blockExplorerUrls: [GIWA_SEPOLIA.explorer],
          nativeCurrency: GIWA_SEPOLIA.currency,
        },
      ],
    });
  }
}

export interface EthereumProvider {
  request(args: {method: string; params?: unknown[]}): Promise<unknown>;
  on?(event: string, handler: (...args: never[]) => void): void;
  removeListener?(event: string, handler: (...args: never[]) => void): void;
}

/** WalletConnect 연결이 걸리는 `window` 자리 (`walletConnect.ts`) */
export const WC_WINDOW_KEY = "__naruWalletConnect";

/**
 * 지금 쓸 수 있는 지갑. 브라우저에 심어진 지갑(`window.ethereum`)이 먼저고, 없으면 연결해 둔 WalletConnect.
 * 연결을 새로 띄우지는 않는다 — 그건 `ensureWalletProvider()` (`walletConnect.ts`).
 */
export function getInjectedProvider(): EthereumProvider | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {ethereum?: EthereumProvider} & Record<string, unknown>;
  return w.ethereum ?? (w[WC_WINDOW_KEY] as EthereumProvider | undefined) ?? null;
}
