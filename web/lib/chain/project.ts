import {decodeAbiParameters, encodeAbiParameters, encodePacked, keccak256, type Hex} from "viem";
import type {ProjectRecord} from "@/lib/core/project";

/**
 * 프로젝트 레코드의 EAS 스키마 (PROJECT-PAGES.md §2.1).
 *
 * `slug` 를 따로 두는 건 디코딩 전에 거를 수 있게 하려는 것이다. 나머지는 JSON 한 칸 —
 * 캠페인 메타처럼 필드를 늘려도 스키마를 다시 등록하지 않는다.
 *
 * ⚠️ 이 문자열이 바뀌면 UID 가 바뀐다. 등록된 스키마와 한 글자도 달라선 안 된다.
 */
export const PROJECT_SCHEMA_DEF = "string slug,string project";

/** `keccak256(abi.encodePacked(def, address(0), true))` — 결정적이다 */
export const PROJECT_SCHEMA_UID: Hex =
  ((process.env.NEXT_PUBLIC_PROJECT_SCHEMA_UID ?? "").trim() as Hex) ||
  keccak256(encodePacked(["string", "address", "bool"], [PROJECT_SCHEMA_DEF, "0x0000000000000000000000000000000000000000", true]));

const FIELDS = [{type: "string"}, {type: "string"}] as const;

export function encodeProject(record: ProjectRecord): Hex {
  return encodeAbiParameters(FIELDS, [record.slug, JSON.stringify(record)]);
}

/** 못 읽으면 null. 같은 스키마로 아무나 아무 문자열이나 넣을 수 있다 — 발급자는 부르는 쪽이 거른다 */
export function decodeProject(data: Hex): ProjectRecord | null {
  try {
    const [slug, json] = decodeAbiParameters(FIELDS, data);
    const r = JSON.parse(json) as ProjectRecord;
    /*
     * 칸마다 타입을 본다. 하나라도 빠진 레코드가 검사 함수에 들어가면 `undefined.length` 로
     * 던지고, 그건 색인 전체를 죽인다 (코드 리뷰 M3). 정규식은 `undefined` 를 문자열
     * "undefined" 로 보고 통과시키므로 타입부터 걸러야 한다.
     */
    const optStr = (v: unknown) => v === undefined || typeof v === "string";
    if (
      r?.v !== 1 ||
      r.slug !== slug ||
      typeof r.name !== "string" ||
      typeof r.about !== "string" ||
      typeof r.xHandle !== "string" ||
      typeof r.xAuthorId !== "string" ||
      !optStr(r.logo) ||
      !r.links ||
      typeof r.links !== "object" ||
      !optStr(r.links.site) ||
      !optStr(r.links.telegram)
    ) {
      return null;
    }
    return r;
  } catch {
    return null;
  }
}
