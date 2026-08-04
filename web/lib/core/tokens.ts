/**
 * 정산 수단.
 *
 * CampaignEscrow.sol은 캠페인마다 `address token` 하나를 들고 IERC20으로만
 * 주고받는다(`safeTransfer` / `safeTransferFrom`). 그래서:
 *
 * - 어떤 ERC-20이든 쓸 수 있다. 브랜드 자체 토큰도 포함된다.
 * - 네이티브 ETH와 BTC는 그대로 못 넣는다. WETH·WBTC로 래핑해야 한다.
 * - `_pullExact`가 입금 전후 잔액을 대조해서 fee-on-transfer 토큰을 거부한다
 *   (UnsupportedToken). 전송 수수료가 붙는 토큰은 등록해도 예치가 실패한다.
 *
 * 컨트랙트가 보관하는 건 토큰 수량이다. 원화 금액은 예치 시점 시세로 환산해
 * 보여주는 값이고, 예치되는 순간 수량이 고정된다.
 */

export type TokenKind = "krw" | "usd" | "volatile" | "project";

export interface PayToken {
  symbol: string;
  name: string;
  kind: TokenKind;
  /** 1 토큰 = 몇 원인가 */
  krw: number;
  /** 화면 표시 소수 자리 */
  decimals: number;
  /**
   * 고르기 전에 알아야 하는 성질. 없으면 안 쓴다.
   *
   * 달러 스테이블(USDT·USDC)에는 두지 않는다 — "달러에 고정"은 이름이 이미 말하고,
   * 환율이 움직인다는 건 광고주가 아는 얘기다. 줄이 하나 더 있어도 결정이 안 바뀐다.
   */
  desc?: string;
}

/**
 * 기준 시세는 화면용 고정값이다.
 * 프로덕션에서는 예치 시점에 오라클이 정하고, 그 수량이 컨트랙트에 잠긴다.
 * 지어낸 실시간 시세를 실시간인 척 띄우지 않는다.
 */
export const PAY_TOKENS: PayToken[] = [
  {
    symbol: "KRWx",
    name: "원화 스테이블코인",
    kind: "krw",
    krw: 1,
    decimals: 0,
    desc: "1원에 고정. 예치액과 지급액이 원화 그대로입니다.",
  },
  {
    symbol: "USDT",
    name: "테더",
    kind: "usd",
    krw: 1_400,
    decimals: 2,
  },
  {
    symbol: "USDC",
    name: "서클 USD",
    kind: "usd",
    krw: 1_400,
    decimals: 2,
  },
  {
    symbol: "WBTC",
    name: "비트코인 (래핑)",
    kind: "volatile",
    krw: 150_000_000,
    decimals: 6,
    desc: "시세가 움직입니다. 예치한 수량이 고정되고 원화 가치는 변합니다.",
  },
  {
    symbol: "WETH",
    name: "이더리움 (래핑)",
    kind: "volatile",
    krw: 5_500_000,
    decimals: 4,
    desc: "시세가 움직입니다. 예치한 수량이 고정되고 원화 가치는 변합니다.",
  },
];

/** 브랜드가 직접 등록하는 자체 토큰 — 시세가 없으니 기준값을 직접 넣는다 */
export const PROJECT_TOKEN_SYMBOL = "__project__";

export function findToken(symbol: string): PayToken | undefined {
  return PAY_TOKENS.find((t) => t.symbol === symbol);
}

/** 캠페인이 실제로 쓰는 토큰 — 등록 토큰이 아니면 자체 토큰으로 본다 */
export function resolveToken(symbol: string, rate: number, name?: string): PayToken {
  return (
    findToken(symbol) ?? {
      symbol: symbol || "TOKEN",
      name: name || "프로젝트 토큰",
      kind: "project",
      krw: rate > 0 ? rate : 1,
      decimals: 2,
      desc: "브랜드가 발행한 토큰입니다. 기준값은 브랜드가 정합니다.",
    }
  );
}

/** 원화 금액을 토큰 수량으로. 예치 시점에 이 수량이 잠긴다 */
export function toUnits(krwAmount: number, token: PayToken) {
  return token.krw > 0 ? krwAmount / token.krw : 0;
}

/** `1,071.43 USDT` — 토큰 수량을 그대로 적는다. 자리수는 토큰마다 다르다 */
export function formatAmount(units: number, token: PayToken) {
  return `${units.toLocaleString("ko-KR", {
    minimumFractionDigits: token.decimals,
    maximumFractionDigits: token.decimals,
  })} ${token.symbol}`;
}

/** 원화 금액을 토큰 수량으로 환산해 적는다 */
export function formatUnits(krwAmount: number, token: PayToken) {
  return formatAmount(toUnits(krwAmount, token), token);
}

/** 시세가 움직이는가 — 예치 후 원화 가치가 변한다는 경고를 붙일지 정한다 */
export function isVolatile(token: PayToken) {
  return token.kind === "volatile" || token.kind === "project";
}

/* ─────────────────────── 화면 표기 ───────────────────────
 * **토큰 수량이 주, 원화가 보조다.**
 *
 * 컨트랙트가 잠그는 건 토큰 수량이다. 원화는 예치 시점 기준값으로 환산한 표시일
 * 뿐인데, 화면 대부분이 원화만 보여주고 있었다. WBTC 캠페인에서 크리에이터는
 * "₩150,000 확정"을 보지만 실제로 묶인 건 `0.001 WBTC` 이고, 시세가 내리면 받는
 * 원화도 내린다 — 확정이 아닌 걸 확정이라고 적고 있었다.
 *
 * 그리고 "컨트랙트에서 읽어 왔다"고 말하면서 원화를 띄우면 익스플로러와 숫자가
 * 안 맞는다. 검증하라고 권하면서 검증되지 않는 값을 보여주는 셈이다.
 * ──────────────────────────────────────────────────────── */

/** 원화 표기. 환산값이라는 걸 아는 자리에서만 단독으로 쓴다 */
export function won(amount: number) {
  return `₩${Math.round(amount).toLocaleString("ko-KR")}`;
}

/**
 * 주 표기 — 토큰 수량.
 *
 * 1원 고정 토큰(KRWx)은 수량과 원화가 같은 숫자라 `1,000 KRWx (₩1,000)`처럼
 * 두 번 적으면 군더더기가 된다. 그때는 원화를 생략한다.
 */
export function amountText(krwAmount: number, token: PayToken) {
  const main = formatUnits(krwAmount, token);
  return token.krw === 1 ? main : `${main} · ${won(krwAmount)}`;
}

/** 원화 환산을 따로 붙일 때. 1원 고정 토큰이면 빈 문자열 */
export function wonHint(krwAmount: number, token: PayToken) {
  return token.krw === 1 ? "" : won(krwAmount);
}
