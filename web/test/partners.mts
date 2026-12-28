/**
 * 메인 파트너 카드 순서(`lib/landing/partners.ts` `runningFirst`) 회귀 테스트 — 공개 전(링크 없는) 캠페인이 맨 앞(큰 카드)에 서서
 * 진행 중인 캠페인이 작은 카드로 밀리지 않게 한다. 같은 상태 안의 순서(`PARTNERS`)는 그대로다.
 *
 *   pnpm check
 */
const {runningFirst, PARTNERS} = await import("../lib/landing/partners");

let fail = 0;
const ok = (label: string, cond: boolean, extra = "") => {
  console.log(`  ${cond ? "✓" : "✗"} ${label}${extra ? "  " + extra : ""}`);
  if (!cond) fail++;
};

type Card = {name: string; phase: "open" | "scheduled"};
const order = (l: Card[]) => runningFirst(l).map((c) => c.name).join(",");

console.log("1) 진행 중이 먼저, 같은 상태 안에서는 원래 순서");
ok("공개 전이 맨 앞이어도 뒤로 간다", order([{name: "F", phase: "scheduled"}, {name: "N", phase: "open"}, {name: "V", phase: "open"}]) === "N,V,F");
ok("진행 중끼리 · 공개 전끼리 순서 유지", order([{name: "A", phase: "scheduled"}, {name: "B", phase: "open"}, {name: "C", phase: "scheduled"}, {name: "D", phase: "open"}]) === "B,D,A,C");
ok("전부 진행 중 · 전부 공개 전이면 그대로", order([{name: "A", phase: "open"}, {name: "B", phase: "open"}]) === "A,B" && order([{name: "A", phase: "scheduled"}, {name: "B", phase: "scheduled"}]) === "A,B");
ok("빈 목록", order([]) === "");
const src: Card[] = [{name: "F", phase: "scheduled"}, {name: "N", phase: "open"}];
runningFirst(src);
ok("받은 배열을 바꾸지 않는다", src[0].name === "F");

console.log("2) 설정");
ok("GiwaBets 가 PARTNERS 맨 앞(공개 전엔 뒤로 밀리고, 열리면 큰 카드)", PARTNERS[0].key === "giwabets");

if (fail) {
  console.error(`\n✗ ${fail}건 실패`);
  process.exit(1);
}
console.log("\n✓ 파트너 카드 순서 전부 통과");
