import {brl} from "@/lib/demo/store";
import type {Influencer} from "@/lib/demo/types";

/*
 * 크리에이터에게는 현지 통화를 병기한다 (UX.md §6).
 * 원화만 띄우면 상파울루에서 보는 사람은 이게 큰돈인지 아닌지 모른다.
 *
 * 환율을 아는 나라만 병기한다. 시드에는 여덟 나라가 있지만 저장소에 실제 환율이
 * 있는 건 브라질(`brl`)뿐이라, 나머지는 원화만 보여주고 지어낸 환율을 쓰지 않는다
 * (UX.md §8.1). 환율이 늘면 여기만 고치면 된다.
 */
export function localAmount(inf: Influencer | null | undefined, won: number): string | null {
  if (!inf || inf.country !== "브라질") return null;
  return brl(won);
}
