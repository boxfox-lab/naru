import {keccak256, toHex} from "viem";
import type {Mission, MissionTemplateId, Term} from "./types";

/**
 * 미션 항목의 해시 — 항목마다 체인의 `Term.briefHash` 에 들어간다 (PROJECT-PAGES.md §3.2).
 *
 * 옛 `computeBriefHash` 는 `kind:text` 만 해시해서, 기계 판정 기준(`check`)과 입력값
 * (`params`)이 해시 밖에 있었다. 미션은 태그 명단 같은 입력값이 판정을 정하므로
 * **통째로** 넣는다 — 그래야 "명단을 나중에 바꿔 지급을 거부" 를 못 한다.
 *
 * ⚠️ 직렬화가 한 글자만 달라도 해시가 달라지고, 그 캠페인은 영영 판정되지 않는다.
 * 바꿀 거면 접두사(`naru.mission.v1`)를 올려 새 판으로 만든다.
 */
export function missionHash(mission: Mission): `0x${string}` {
  return keccak256(toHex(`naru.mission.v1\n${stableJson(mission)}`));
}

/**
 * 캠페인 단위 해시(`rulesHash`)에 넣을 값 — 예치 시점 항목들의 `missionHash` 를 이은 것.
 *
 * 나중에 `addTerm` 한 항목은 이 값에 못 들어간다 (컨트랙트가 `rulesHash` 를 못 바꾼다).
 * 그래서 판정은 항상 **항목 해시**로 한다. 이 값은 "예치할 때 무엇이 있었나" 의 기록이다.
 */
export function missionsRootHash(missions: Mission[]): `0x${string}` {
  return keccak256(toHex(`naru.missions.v1\n${missions.map(missionHash).join("\n")}`));
}

/**
 * 키를 정렬한 JSON. 객체의 `undefined` 는 빠진다 (JSON.stringify 와 같다).
 *
 * ⚠️ 예치 때(브라우저)와 지급 때(서버, EAS 에서 `JSON.parse` 한 값)가 같은 문자열을
 * 내야 한다. 그 왕복에서 모양이 바뀌는 값은 **받지 않는다** — 빈 칸 있는 배열,
 * `Date`, 함수, 유한하지 않은 수. 받으면 해시가 갈려 그 항목은 영영 판정되지 않는다.
 */
export function stableJson(value: unknown): string {
  if (value === null || typeof value === "string" || typeof value === "boolean") return JSON.stringify(value);
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("stableJson: non-finite number");
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${Array.from(value, (v) => stableJson(v === undefined ? null : v)).join(",")}]`;
  if (typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableJson(v)}`).join(",")}}`;
  }
  throw new Error(`stableJson: unsupported value (${typeof value})`);
}

/** 판정기가 있는 템플릿. 여기 없는 템플릿은 예치도 지급도 안 된다 */
export const MISSION_TEMPLATES: readonly MissionTemplateId[] = ["tweet"];

export function isMissionCampaign(terms: Pick<Term, "mission">[]): boolean {
  return terms.some((t) => !!t.mission);
}

/**
 * 예치 전에 막을 것. 하나라도 걸리면 그 캠페인은 돈이 묶이기만 하고 안 나간다.
 *
 * - 미션 캠페인은 **모든** 항목이 미션이어야 한다. 섞으면 미션이 아닌 항목이
 *   캠페인 해시(이제 `missionsRootHash`)로 판정되는데, 그 해시는 규칙 해시가 아니다
 * - 판정기가 없는 템플릿
 * - 사전승인: `/api/approve` 는 아직 캠페인 단위 해시로 승인을 낸다. 항목 해시가
 *   항목마다 다르면 승인이 컨트랙트 대조(`_verifyPreApproval`)를 못 넘는다
 */
export function missionTermsProblem(terms: Pick<Term, "mission" | "requirePreApproval">[]): string | null {
  if (!isMissionCampaign(terms)) return null;
  for (const [i, t] of terms.entries()) {
    if (!t.mission) return `term ${i}: mission campaigns need a mission on every term`;
    if (t.requirePreApproval) return `term ${i}: pre-approval is not supported on mission terms yet`;
    const problem = missionProblem(t.mission);
    if (problem) return `term ${i}: ${problem}`;
  }
  return null;
}

const HANDLE = /^@[A-Za-z0-9_]{1,15}$/;
/** 기계가 통과·탈락을 가르는 규칙. 이게 하나도 없으면 아무 글이나 돈이 나간다 */
const MACHINE_MUST = new Set(["mentions_any", "code_in_head", "ad_disclosure", "vegan_mention"]);

/**
 * 미션 하나가 판정할 수 있는 모양인가. 예치 전에도, 지급 때(`termVerified`)도 본다.
 *
 * 예치 뒤에는 고칠 수 없다. 그래서 여기서 걸러야 할 것은 두 종류다:
 * - **영영 통과 못 하는 것** — 돈이 마감까지 묶인다 (빈 명단, 명단보다 큰 `min`)
 * - **아무거나 통과하는 것** — 기계 판정 규칙이 없거나, 코드 규칙인데 코드가 없다.
 *   미션 항목은 사전승인이 없어서 사람이 걸러 줄 자리도 없다
 */
export function missionProblem(mission: Mission): string | null {
  if (!mission || typeof mission !== "object") return "mission is not an object";
  if (!MISSION_TEMPLATES.includes(mission.template)) return `no judge for template "${mission.template}"`;
  if (!mission.params || typeof mission.params !== "object" || Array.isArray(mission.params)) return "params must be an object";
  if (!Array.isArray(mission.rules) || mission.rules.length === 0) return "a mission needs rules";
  try {
    stableJson(mission);
  } catch (err) {
    return (err as Error).message;
  }
  let machine = 0;
  for (const r of mission.rules) {
    if (!r || typeof r.id !== "string" || typeof r.text !== "string") return "rule needs id and text";
    if (r.kind === "must" && r.check && MACHINE_MUST.has(r.check)) machine++;
    if (r.check === "mentions_any") {
      const handles = r.params?.handles;
      if (!Array.isArray(handles) || handles.length === 0) return `rule ${r.id}: mentions_any needs handles`;
      if (!handles.every((h) => typeof h === "string" && HANDLE.test(h))) return `rule ${r.id}: handles must look like @handle`;
      const distinct = new Set(handles.map((h) => h.toLowerCase())).size;
      const min = r.params?.min ?? 1;
      if (!Number.isSafeInteger(min) || min < 1 || min > distinct) return `rule ${r.id}: min must be 1..${distinct}`;
    }
    if (r.check === "code_in_head") {
      const code = mission.params.code;
      if (typeof code !== "string" || !code.trim()) return `rule ${r.id}: code_in_head needs params.code`;
    }
  }
  if (machine === 0) return "a mission needs at least one machine-checked must rule";
  return null;
}
