import type {Dict} from ".";
import type {EligibilityCheck} from "@/lib/core/eligibility";
import type {PayToken} from "@/lib/core/tokens";
import type {MyStage, ParticipantStage} from "@/lib/core/selectors";
import type {RuleNote, TermKind} from "@/lib/core/types";
import {choiceForOnchain} from "@/lib/observe/catalog";
import type {WalletError} from "@/hooks/useWallet";

/**
 * 코드를 문장으로 옮기는 자리.
 *
 * 서버와 도메인 로직은 **코드**만 만든다 (`RuleNote`, 자격 항목 이름, 토큰 키).
 * 완성된 한국어 문장을 만들어 두면 영어 화면에 그대로 실리기 때문이다.
 * 코드를 문장으로 바꾸는 일은 전부 여기 모아 둔다 — 흩어지면 어느 코드가
 * 아직 옮겨지지 않았는지 셀 수가 없다.
 */

export function ruleNoteText(t: Dict, note: RuleNote | undefined): string | null {
  if (!note) return null;
  return note.code === "found" ? t.common.ruleNote.found(note.word) : t.common.ruleNote[note.code];
}

/** 정산 수단 이름. 광고주가 등록한 자체 토큰은 그 사람이 적은 이름을 그대로 쓴다 */
export function tokenName(t: Dict, token: PayToken): string {
  return token.customName ?? t.common.token[token.nameKey].name;
}

/** 고르기 전에 알아야 하는 성질. 없으면 빈 문자열이라 그대로 조건에 쓸 수 있다 */
export function tokenDesc(t: Dict, token: PayToken): string {
  return t.common.token[token.nameKey].desc;
}

/**
 * 정산 조건 항목의 이름·단위·출처.
 *
 * ⚠️ `Term.label`·`Term.unitLabel`·`Term.source`를 화면에 그대로 쓰지 않는다.
 * 그 값들은 캠페인이 만들어질 때 박혀서 온체인 메타에 실린 것이라, 만든 사람의
 * 언어 그대로다. 뜻을 정하는 건 `kind`이고 그건 두 언어가 공유한다.
 */
export function termCopy(t: Dict, kind: TermKind) {
  return t.common.term[kind];
}

/**
 * 이 항목을 **무엇으로** 검증하는가.
 *
 * ⚠️ 게시 항목의 출처는 캠페인이 요구하는 매체의 글이다. 사전에 `X 게시물` 로
 * 박아 두면 네이버 블로그를 요구하는 커머스 광고에서 화면이 실제와 다른 증거
 * 출처를 선언한다 — 참여도 관측도 네이버로 도는데 화면만 X 라고 말한다.
 *
 * `onchainPlatform` 은 `Eligibility.platform` 의 온체인 표기다(`NaverBlog`).
 * 매체를 안 건 광고이거나 모르는 표기면 매체 없이 말한다.
 */
export function termSource(t: Dict, kind: TermKind, onchainPlatform?: string | null): string {
  if (kind === "post") {
    const choice = choiceForOnchain(onchainPlatform);
    return choice
      ? t.common.term.post.onPlatform(platformName(t, choice.platform))
      : t.common.term.post.source;
  }
  return t.common.term[kind].source;
}

/**
 * 서버가 돌려준 것을 문장으로.
 *
 * API 응답은 `{code?, error?, reason?}` 꼴이다. **코드가 있으면 코드가 이긴다** —
 * `error`·`reason` 은 curl 로 두드리는 사람을 위한 영어 한 줄이고, 화면에 그대로
 * 실리면 한쪽 언어에서 반드시 어긋난다. 코드가 없을 때만 그 문장을 흘린다
 * (지갑·체인이 준 원문이 그렇다 — 번역할 수 없다).
 */
export function apiErrorText(
  t: Dict,
  body: {code?: string; error?: string; reason?: string} | null | undefined,
  fallback = "",
): string {
  if (!body) return fallback;
  const {code} = body;
  if (code) {
    const known = (t.errors as Record<string, unknown>)[code];
    if (typeof known === "string") return known;
    const revert = t.errors.revert[code];
    if (revert) return revert;
  }
  return body.reason ?? body.error ?? fallback;
}

/** 지갑 오류. `raw`는 지갑이 준 문장이라 그대로 흘린다 */
export function walletErrorText(t: Dict, err: WalletError | null): string | null {
  if (!err) return null;
  if (err.code === "raw") return err.message;
  if (err.code === "notFound") return t.auth.wallet.notFound;
  if (err.code === "rejected") return t.auth.wallet.connectRejected;
  return t.auth.wallet.connectFailed;
}

/**
 * 매체 이름.
 *
 * 서버·어댑터는 매체 **코드**만 돌려준다 (`Platform`). 문장은 여기서 만든다 —
 * 서버는 보는 사람이 어느 언어로 읽는지 모른다. 모르는 코드는 그대로 흘린다
 * (온체인 표기가 그대로 온 경우다).
 */
export function platformName(t: Dict, platform: string): string {
  const key = platform.trim().toLowerCase();
  if (!key) return platform;
  const direct = t.common.platform[key];
  if (direct) return direct;
  /*
   * ⚠️ **온체인 표기로 한 번 더 찾는다** (`NaverBlog` → `naver`).
   *
   * 캠페인의 `eligibility.platform` 은 체인에 적힌 값이라 사전 키와 다르다.
   * 전에는 그게 사전을 못 찾아 **`NaverBlog에 글 1건 올리면…` 처럼 온체인 표기가
   * 한국어 문장 안에 그대로 실렸다.** 커머스 캠페인의 기본 매체가 네이버 블로그라
   * 기본 경로였다.
   *
   * 호출부에서 옮겨 넘기게 하지 않는다 — 그러면 새 호출부마다 같은 함정을
   * 다시 밟는다. 여기서 둘 다 받는다.
   */
  const choice = choiceForOnchain(platform);
  return (choice && t.common.platform[choice.platform]) ?? platform;
}

/** 자격 항목 이름 — `unverifiedGates`가 돌려주는 필드 코드를 옮긴다 */
export type GateField = "followers" | "score" | "category" | "platform";

export function gateLabel(t: Dict, field: GateField): string {
  const map = {
    followers: t.common.gate.followerCount,
    score: t.common.gate.temp,
    category: t.common.gate.category,
    platform: t.common.gate.platform,
  };
  return map[field];
}

/* ─────────────────── 참여 자격 (lib/core/eligibility.ts) ───────────────────
 * 판정은 값만 돌려준다. 여기서 세 가지 문장을 만든다:
 * 이름 · 내 값과 기준을 나란히 · 무엇이 얼마나 모자란지.
 * ────────────────────────────────────────────────────────────────────────── */

const N = (v: number) => v.toLocaleString("en-US");

export function gateName(t: Dict, c: EligibilityCheck): string {
  const g = t.common.gate;
  return c.kind === "temp" ? g.temp : c.kind === "followers" ? g.followers : g.category;
}

/** 상세 화면용 — 내 값과 기준을 나란히 */
export function gateValueText(t: Dict, c: EligibilityCheck): string {
  const g = t.common.gate;
  if (c.kind === "temp") return g.tempValue(c.mine.toFixed(1), String(c.need));
  if (c.kind === "followers") return g.followersValue(N(c.mine), N(c.need));
  return c.mine.join(" · ");
}

/** 목록 화면용 — 무엇이 얼마나 모자란지 */
export function gateMissingText(t: Dict, c: EligibilityCheck): string {
  const g = t.common.gate;
  if (c.kind === "temp") return g.tempShort((c.need - c.mine).toFixed(1));
  if (c.kind === "followers") return g.followersShort(N(c.need - c.mine));
  return g.categoryMiss(c.need);
}

/* ─────────────────────── 진행 단계 (lib/core/selectors.ts) ───────────────────────
 * 셀렉터는 단계를 **코드**로만 돌려준다. 라벨을 거기서 붙이면 도메인 파생값이
 * 화면 언어를 알아야 하고, 그러면 언어를 바꿀 때 흐름까지 흔들린다.
 * ─────────────────────────────────────────────────────────────────────────────── */

/** 크리에이터가 보는 단계 이름 */
export function stageLabel(t: Dict, stage: MyStage): string {
  return t.me.shared.stage[stage].label;
}

/** 지금 눌러야 할 것. 기다리는 단계에는 없다 (사전에 빈 문자열로 들어 있다) */
export function stageTodo(t: Dict, stage: MyStage): string | null {
  return t.me.shared.stage[stage].todo || null;
}

/** 광고주가 보는 참여자 단계 이름 */
export function participantStageLabel(t: Dict, stage: ParticipantStage): string {
  return t.app.shared.participantStage[stage];
}
