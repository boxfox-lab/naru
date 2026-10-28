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

/** 사전(`t.common.token`)의 어느 항목을 쓸지 */
export type TokenNameKey = "KRWx" | "USDT" | "USDC" | "WBTC" | "WETH" | "project";

export interface PayToken {
  symbol: string;
  /**
   * 이름·설명은 여기 두지 않는다.
   *
   * 이름이 문자열로 박혀 있으면 영어 화면에도 `원화 스테이블코인`이 뜬다.
   * 대신 사전 키만 들고 다니고, 화면에서 `tokenName`·`tokenDesc`로 옮긴다.
   */
  nameKey: TokenNameKey;
  /** 광고주가 직접 등록한 토큰 이름. 번역 대상이 아니다 — 그 사람이 적은 값이다 */
  customName?: string;
  kind: TokenKind;
  /** 1 토큰 = 몇 원인가 */
  krw: number;
  /** 화면 표시 소수 자리 */
  decimals: number;
}

/**
 * 기준 시세는 화면용 고정값이다.
 * 프로덕션에서는 예치 시점에 오라클이 정하고, 그 수량이 컨트랙트에 잠긴다.
 * 지어낸 실시간 시세를 실시간인 척 띄우지 않는다.
 */
export const PAY_TOKENS: PayToken[] = [
  {symbol: "KRWx", nameKey: "KRWx", kind: "krw", krw: 1, decimals: 0},
  {symbol: "USDT", nameKey: "USDT", kind: "usd", krw: 1_400, decimals: 2},
  {symbol: "USDC", nameKey: "USDC", kind: "usd", krw: 1_400, decimals: 2},
  {symbol: "WBTC", nameKey: "WBTC", kind: "volatile", krw: 150_000_000, decimals: 6},
  {symbol: "WETH", nameKey: "WETH", kind: "volatile", krw: 5_500_000, decimals: 4},
];

export function findToken(symbol: string): PayToken | undefined {
  return PAY_TOKENS.find((t) => t.symbol === symbol);
}

/** 캠페인이 실제로 쓰는 토큰 — 등록 토큰이 아니면 자체 토큰으로 본다 */
export function resolveToken(symbol: string, rate: number, name?: string): PayToken {
  return (
    findToken(symbol) ?? {
      symbol: symbol || "TOKEN",
      nameKey: "project",
      customName: name || undefined,
      kind: "project",
      krw: rate > 0 ? rate : 1,
      decimals: 2,
    }
  );
}

/** 원화 금액을 토큰 수량으로. 예치 시점에 이 수량이 잠긴다 */
export function toUnits(krwAmount: number, token: PayToken) {
  return token.krw > 0 ? krwAmount / token.krw : 0;
}

/**
 * `1,071.43 USDT` — 토큰 수량을 그대로 적는다. 자리수는 토큰마다 다르다.
 *
 * **정수면 소수를 안 붙인다** (MISSION-GAPS.md A2). 미션 보상은 거의 정수라 `5,600,000.00 NPT` · `+100.00` 처럼
 * 같은 0 이 화면마다 붙었고, 카드 배지가 길어져 칩이 잘렸다(A1). 소수가 있으면 토큰 자리수까지 다 적는다 —
 * `1,071.4` 처럼 자리가 들쭉날쭉하면 금액끼리 비교가 안 된다.
 */
export function formatAmount(units: number, token: PayToken) {
  /* 정수 자릿수 구분은 두 언어가 같다(콤마). 로케일을 넘기지 않아도 표기가 갈리지 않는다 */
  const shown = Number(units.toFixed(token.decimals));
  const digits = Number.isInteger(shown) ? 0 : token.decimals;
  return `${shown.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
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
  return `₩${Math.round(amount).toLocaleString("en-US")}`;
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
