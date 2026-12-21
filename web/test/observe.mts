/**
 * 관측 어댑터 회귀 테스트.
 *
 * **네트워크를 타지 않는다.** 주소 파싱·라우팅·본문 파서·자격 판정만 본다 —
 * 고정된 응답으로 돌려서 매체가 막혀 있어도 이 테스트는 돈다.
 *
 * 실패 응답 고정본을 반드시 같이 넣는다. 여기서 분기를 틀리면 크리에이터가
 * 일하고도 못 받는다 (RULES.md §3.2).
 *
 *   pnpm check
 */
let fail = 0;
const ok = (label: string, cond: boolean, extra = "") => {
  console.log(`  ${cond ? "✓" : "✗"} ${label}${extra ? "  " + extra : ""}`);
  if (!cond) fail++;
};

import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {dirname, join} from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));
const fixture = (p: string) => readFileSync(join(HERE, "fixtures", p), "utf8");

const {routePostUrl, adapterForUrl, adapterForOnchain, ADAPTERS} = await import("../lib/observe/index.js");
const {significandResolution, canonicalize} = await import("../lib/observe/types.js");
const {linkCode} = await import("../lib/identity/link.js");
const {followersAmbiguous, unverifiedGates, mismatchedGates} = await import(
  "../lib/core/qualification.js"
);

console.log("1) 라우팅 — 매체는 주소의 호스트에서 고른다");
{
  const cases: Array<[string, string | null]> = [
    ["https://x.com/naru/status/1234567890", "x"],
    ["https://twitter.com/naru/status/1234567890", "x"],
    ["https://mobile.x.com/naru/status/1234567890", "x"],
    ["https://t.me/durov/545", "telegram"],
    ["https://farcaster.xyz/dwr.eth/0xe1129b4d", "farcaster"],
    ["https://blog.naver.com/blogpeople/224403581125", "naver"],
    ["https://www.tiktok.com/@duolingo/video/7681777035215211789", "tiktok"],
    ["https://m.blog.naver.com/blogpeople/224403581125", "naver"],
    ["https://warpcast.com/dwr.eth/0xe1129b4d", "farcaster"],
    ["https://t.me/s/durov/545", "telegram"],
    ["https://telegram.me/durov/545", "telegram"],
    ["https://example.com/some/post", null],
  ];
  for (const [url, want] of cases) {
    const r = routePostUrl(url);
    const got = r.ok ? r.adapter.platform : null;
    ok(`${url} → ${want ?? "거절"}`, got === want, r.ok ? r.ref : (r as any).code);
  }
  const bad = routePostUrl("https://example.com/x");
  ok("모르는 호스트는 문장이 아니라 코드로 거절한다", !bad.ok && bad.code === "unsupported_host");
}

console.log("\n2) 온체인 표기 ↔ 어댑터");
{
  ok("X 표기는 그대로다 (예치된 캠페인이 쓰고 있다)", adapterForOnchain("X")?.platform === "x");
  ok("대소문자를 안 가린다", adapterForOnchain("x")?.platform === "x");
  ok("모르는 표기는 null", adapterForOnchain("Instagram") === null);
  ok("빈 표기는 null (조건을 안 건 캠페인)", adapterForOnchain("") === null);
  const onchain = ADAPTERS.map((a: any) => a.onchain);
  ok("표기가 서로 겹치지 않는다", new Set(onchain).size === onchain.length, onchain.join(" · "));

  /*
   * 화면은 관측기를 들여올 수 없어서(브라우저 번들) 같은 목록을 데이터로 따로
   * 들고 있다. 갈리면 화면이 없는 매체를 권하거나 붙은 매체를 숨긴다.
   */
  const {PLATFORM_CHOICES} = await import("../lib/observe/catalog.js");
  ok("화면용 목록과 어댑터 목록의 매체가 같다",
    PLATFORM_CHOICES.map((c: any) => c.platform).sort().join(",") ===
      ADAPTERS.map((a: any) => a.platform).sort().join(","),
    PLATFORM_CHOICES.map((c: any) => c.platform).join(" · "));
  for (const c of PLATFORM_CHOICES) {
    const a: any = ADAPTERS.find((x: any) => x.platform === c.platform);
    ok(`${c.platform}: 온체인 표기·소유 증명 방식이 일치한다`,
      !!a && a.onchain === c.onchain && a.ownership === c.ownership);
  }
}

console.log("\n3) 인증 코드 — 매체마다 다르고 주소에서 나온다");
{
  const A = "0xABCdef0000000000000000000000000000000001";
  const B = "0x0000000000000000000000000000000000000002";
  ok("같은 주소·같은 매체는 항상 같은 코드", linkCode("x", A) === linkCode("x", A));
  ok("대소문자가 달라도 같은 코드", linkCode("x", A) === linkCode("x", A.toLowerCase()));
  ok("주소가 다르면 코드가 다르다", linkCode("x", A) !== linkCode("x", B));
  /* 같으면 X 에 올린 코드로 텔레그램을 인증할 수 있다 */
  ok("매체가 다르면 코드가 다르다", linkCode("x", A) !== linkCode("telegram", A));
  ok("주소에서 결정적으로 나온다 (다시 로그인해도 같은 코드여야 한다)",
    linkCode("x", A) === "naru-bd6a30dbc9cde7fc", linkCode("x", A));
  /*
   * 32비트는 GPU 로 몇 분이면 같은 코드가 나오는 지갑을 만들 수 있다. 그 지갑으로
   * 남의 프로필 주소를 내면 아직 체인 기록이 없는 계정을 뺏을 수 있었다.
   */
  ok("코드가 16자리다 (짧으면 같은 코드가 나오는 지갑을 갈아서 만들 수 있다)",
    linkCode("x", A).length === "naru-".length + 16, linkCode("x", A));
}

console.log("\n4) 팔로워 눈금 — 매체가 자른 값");
{
  /* TikTok 은 10,000 이상에서 유효숫자 3자리 */
  ok("10,000 아래는 정확한 값", significandResolution(6_987, 10_000) === 1);
  ok("17,900 의 눈금은 100", significandResolution(17_900, 10_000) === 100);
  ok("140,200 의 눈금은 1,000", significandResolution(140_200, 10_000) === 1_000);
  ok("18,000,000 의 눈금은 100,000", significandResolution(18_000_000, 10_000) === 100_000);
  /* 유튜브는 전 구간 */
  ok("전 구간 반올림 매체는 작은 값도 잘린다", significandResolution(30_400_000, 0) === 100_000);
}

console.log("\n5) 조건 판정 — 눈금 안에 든 임계값은 통과도 미달도 아니다");
{
  const exact = (v: number) => ({value: v, source: "platform_api" as const, resolution: 1});
  const rough = (v: number, r: number) => ({value: v, source: "platform_api" as const, resolution: r});

  ok("정확한 값은 언제나 판정된다", !followersAmbiguous(17_900, exact(17_900)));
  ok("눈금만큼 잘려도 확실히 넘으면 통과", !followersAmbiguous(17_000, rough(17_900, 100)));
  ok("눈금만큼 올려도 확실히 못 넘으면 진짜 미달", !followersAmbiguous(50_000, rough(17_900, 100)));
  ok("임계값이 눈금 안에 있으면 모호하다", followersAmbiguous(17_950, rough(17_900, 100)));
  ok("조건이 없으면(0) 모호할 것도 없다", !followersAmbiguous(0, rough(17_900, 100)));

  const set: any = {
    followers: rough(17_900, 100),
    score: {value: 0, source: "unverified"},
    category: {value: "", source: "unverified"},
    platform: {value: "X", source: "x_post_code"},
  };
  const el = {minTemp: 0, minFollowers: 17_950, category: "", platform: "X"};
  const missing = unverifiedGates(el, set).map((g: any) => g.field);
  ok("모호한 팔로워는 미확인으로 나온다", missing.includes("followers"), missing.join(","));

  const clear = unverifiedGates({...el, minFollowers: 1_000}, set).map((g: any) => g.field);
  ok("확실히 넘으면 미확인이 아니다", !clear.includes("followers"));

  /*
   * 체인의 신원 기록에는 눈금이 안 실린다 (스키마에 자리가 없다). 값만 보고
   * 되계산하지 못하면 반올림된 값이 정확한 값으로 둔갑해 이 가드가 통째로 무력해진다.
   */
  const tiktok: any = adapterForOnchain("TikTok");
  ok("TikTok 은 값만으로 눈금을 되찾는다", tiktok?.followersResolution?.(140_200) === 1_000,
    String(tiktok?.followersResolution?.(140_200)));
  ok("반올림 아래 구간은 눈금이 1", tiktok?.followersResolution?.(6_987) === 1);
  ok("되찾은 눈금으로 모호함이 다시 잡힌다",
    followersAmbiguous(17_900, rough(17_900, tiktok.followersResolution(17_900))));
  ok("정확히 읽는 매체는 눈금 규칙을 안 내놓는다",
    (adapterForOnchain("X") as any)?.followersResolution === undefined);
}

console.log("\n6) 매체 불일치 — 가스를 쓰기 전에 잡는다");
{
  const set: any = {
    followers: {value: 100, source: "platform_api", resolution: 1},
    score: {value: 0, source: "unverified"},
    category: {value: "", source: "unverified"},
    platform: {value: "Telegram", source: "x_post_code"},
  };
  const wrong = mismatchedGates({minTemp: 0, minFollowers: 0, category: "", platform: "X"}, set);
  ok("텔레그램만 인증한 사람의 X 캠페인은 여기서 걸린다", wrong.some((g: any) => g.field === "platform"));

  const same = mismatchedGates({minTemp: 0, minFollowers: 0, category: "", platform: "Telegram"}, set);
  ok("같은 매체면 안 걸린다", same.length === 0);

  const open = mismatchedGates({minTemp: 0, minFollowers: 0, category: "", platform: ""}, set);
  ok("조건을 안 건 캠페인은 아무 매체나 받는다", open.length === 0);

  const unknownPlatform: any = {...set, platform: {value: "Telegram", source: "unverified"}};
  const unverified = mismatchedGates({minTemp: 0, minFollowers: 0, category: "", platform: "X"}, unknownPlatform);
  ok("확인 못 한 값은 '다르다'고 말하지 않는다 (미확인으로 간다)", unverified.length === 0);
}

console.log("\n7) 텔레그램 — 위젯 파싱");
{
  const {parseTelegramWidget, parseTelegramRef, parseTelegramHandle, isForwarded, parseSubscribers, pageExists} =
    await import("../lib/observe/telegram.js");


  const okPost: any = parseTelegramWidget(fixture("telegram/post.html"), "durov/545", 1);
  ok("살아 있는 글은 ok", okPost.status === "ok");
  ok("채널 핸들", okPost.observation?.authorHandle === "durov", okPost.observation?.authorHandle);
  ok("불변 채널 id 를 data-view 에서 꺼낸다",
    okPost.observation?.authorId === "-1006503122", okPost.observation?.authorId);
  ok("게시 시각", okPost.observation?.createdAt === Math.floor(Date.parse("2026-08-19T10:11:12+00:00") / 1000));

  const text: string = okPost.observation?.text ?? "";
  const restored: string = okPost.observation?.restored ?? "";
  ok("본문에 인증 코드가 있다", text.includes("naru-bd6a30dbc9cde7fc"));
  ok("&#036; 를 되돌린다", text.includes("$20,000"), text.slice(0, 40));
  ok("&nbsp; 를 일반 공백으로 눕힌다", !text.includes("\u00a0"));
  ok("<br/> 이 줄바꿈이 된다 ('첫 3줄' 규칙이 여기 달려 있다)", text.includes("\n"));
  /* 본문 블록 다음에 붙는 안내문이다. 경계를 잘못 잡으면 본문에 섞여 들어와서
     금칙어 규칙이 우리가 넣지도 않은 문자열에 걸린다 */
  ok("본문 밖의 안내문이 안 섞인다", !text.includes("Please open Telegram"));
  ok("커스텀 이모지는 글자로 남는다", text.includes("💎"));
  ok("앵커는 원문에 보이는 글자로 남는다", text.includes("우리 캠페인 보기"));
  ok("규칙 판정용 본문은 원본 URL 로 펼쳐진다",
    restored.includes("https://naru.compounding.co.kr/c/6?ref=a&b=2"), restored.slice(-60));
  ok("&amp; 가 펼친 링크에 남지 않는다 (남으면 링크 규칙이 조용히 실패한다)",
    !restored.includes("&amp;"));

  const dead: any = parseTelegramWidget(fixture("telegram/deleted.html"), "telegram/999999", 1);
  ok("Post not found 는 deleted", dead.status === "deleted");

  const group: any = parseTelegramWidget(fixture("telegram/group.html"), "pythontelegrambotgroup/1", 1);
  ok("그룹 메시지는 본문이 없어 unavailable (deleted 로 굳히지 않는다)",
    group.status === "unavailable", group.reason);

  ok("전달된 글을 알아본다", isForwarded(fixture("telegram/forwarded.html")));
  ok("보통 글은 전달이 아니다", !isForwarded(fixture("telegram/post.html")));

  /*
   * ⚠️ 여기가 지급 경로의 구멍이었다.
   *
   * 남의 채널 광고 글을 자기 채널로 한 번 전달하면 주소·`data-post`·채널 id 가
   * 전부 자기 것이 되고 본문만 원본이다 — 작성자 대조도 규칙 판정도 그대로
   * 통과한다. 같은 글을 N 개 채널이 각자 전달하면 N 명이 각자 받는다.
   * 인증 경로(`ownershipGuard`)는 이걸 막고 있었지만 계정을 묶을 때 한 번뿐이라
   * 지급에는 효력이 없었다. `authorGuard` 가 지급마다 같은 것을 본다.
   */
  const tg: any = ADAPTERS.find((a: any) => a.platform === "telegram");
  const fwd: any = parseTelegramWidget(fixture("telegram/forwarded.html"), "meduzalive/147561", 1);
  ok("전달된 글도 관측 자체는 ok 다 (작성자가 옮긴 채널로 보인다)",
    fwd.status === "ok" && fwd.observation.authorHandle === "meduzalive", fwd.observation?.authorHandle);
  ok("전달된 글은 지급 가드가 막는다",
    (await tg.authorGuard(fwd.observation)) === "forwarded_post");

  const own: any = parseTelegramWidget(fixture("telegram/post.html"), "durov/545", 1);
  ok("직접 쓴 글은 지급 가드를 통과한다", (await tg.authorGuard(own.observation)) === null);

  /* 모르는 것을 통과로 보면 이 가드가 있으나 마나다 */
  ok("관측한 적 없는 글은 통과시키지 않는다",
    (await tg.authorGuard({...own.observation, postId: "never/1"})) === "forwarded_post");

  ok("구독자 수는 정확한 값이다", parseSubscribers(fixture("telegram/channel.html")) === 9_614_444);
  ok("그룹의 members 를 구독자로 읽지 않는다",
    parseSubscribers(fixture("telegram/group-page.html")) === null);

  const refs: Array<[string, string | null]> = [
    ["https://t.me/durov/545", "durov/545"],
    ["https://t.me/s/durov/545", "durov/545"],
    ["tg://resolve?domain=durov&post=545", "durov/545"],
    ["https://t.me/durov", null],
  ];
  for (const [input, want] of refs) {
    const r: any = parseTelegramRef(input);
    ok(`ref: ${input}`, (r.ok ? r.ref : null) === want, r.ok ? r.ref : r.code);
  }
  const h: any = parseTelegramHandle("https://t.me/durov");
  ok("프로필 주소에서 채널명", h.ok && h.ref === "durov");

  /* 실제 응답 원문으로도 돌려 본다 — 손으로 만든 고정본은 우리 가정을 확인해 주지 못한다 */
  const real: any = parseTelegramWidget(fixture("telegram/real-durov-545.html"), "durov/545", 1);
  ok("실제 응답도 ok", real.status === "ok");
  ok("실제 응답의 채널 id", real.observation?.authorId === "-1006503122");
  ok("실제 응답에 안내문이 안 섞인다", !real.observation?.text.includes("Please open Telegram"));
  ok("실제 응답의 이모지가 한 번만 남는다",
    (real.observation?.text.match(/💎/g) ?? []).length === 1);
  ok("실제 응답의 앵커가 원본 URL 로 펼쳐진다",
    real.observation?.restored.includes("https://stats.ioinformatics.org/people/9089"));

  /*
   * ⚠️ 없는 핸들도 HTTP 200 이다 (실측). 상태 코드로 판정하면 없는 계정이
   * 있는 것으로 보인다 — `tgme_page_title` 로 가른다.
   */
  ok("실제 채널 페이지는 존재로 읽힌다", pageExists(fixture("telegram/real-channel.html")));
  ok("없는 핸들의 200 페이지는 존재가 아니다",
    !pageExists(fixture("telegram/real-no-such-handle.html")));
  ok("없는 핸들의 페이지에는 구독자가 없다",
    parseSubscribers(fixture("telegram/real-no-such-handle.html")) === null);
  ok("실제 채널의 구독자 수를 읽는다",
    (parseSubscribers(fixture("telegram/real-channel.html")) ?? 0) > 1_000_000,
    String(parseSubscribers(fixture("telegram/real-channel.html"))));
}

console.log("\n8) Farcaster — 축약 해시와 빠진 멘션");
{
  const {parseFarcasterRef, parseFarcasterHandle, insertAtByteOffsets} = await import(
    "../lib/observe/farcaster.js"
  );

  const refs: Array<[string, string | null]> = [
    /* ⚠️ 클라이언트 주소의 해시는 4바이트로 잘려 있다 (10바이트가 아니다) */
    ["https://farcaster.xyz/dwr.eth/0xe1129b4d", "dwr.eth/0xe1129b4d"],
    ["https://warpcast.com/dwr.eth/0xE1129B4D", "dwr.eth/0xe1129b4d"],
    ["https://farcaster.xyz/dwr.eth", null],
    ["https://farcaster.xyz/dwr.eth/notahash", null],
  ];
  for (const [input, want] of refs) {
    const r: any = parseFarcasterRef(input);
    ok(`ref: ${input}`, (r.ok ? r.ref : null) === want, r.ok ? r.ref : r.code);
  }
  const h: any = parseFarcasterHandle("@dwr.eth");
  ok("맨 이름도 받는다", h.ok && h.ref === "dwr.eth");

  /*
   * 멘션이 없으면 허브를 물을 것도 없다. 있는데 이름을 못 읽으면 관측을 접는다 —
   * 그 자리에 `@fid:12345` 를 넣고 ok 로 돌려주면 같은 캐스트가 허브 상태에 따라
   * 다르게 판정되고 `snapshotHash` 까지 갈린다.
   */
  const {restoreMentions} = await import("../lib/observe/farcaster.js");
  const plain: any = await restoreMentions("멘션 없는 본문", [], []);
  ok("멘션이 없으면 본문 그대로 통과한다", plain.ok && plain.text === "멘션 없는 본문");

  /*
   * ⚠️ 멘션 위치는 **UTF-8 바이트 오프셋**이다. JS 문자열 인덱스로 자르면
   * 한국어 본문에서 자리가 어긋난다. 아래 본문은 '고마워요 ' 가 13바이트다.
   */
  const ko = "고마워요 님 안녕";
  ok("한국어 본문에서 바이트 오프셋대로 들어간다",
    insertAtByteOffsets(ko, [{at: 13, name: "naru"}]) === "고마워요 @naru님 안녕",
    insertAtByteOffsets(ko, [{at: 13, name: "naru"}]));
  ok("JS 인덱스로 잘랐다면 달랐을 자리다",
    insertAtByteOffsets(ko, [{at: 13, name: "naru"}]) !== ko.slice(0, 13) + "@naru" + ko.slice(13));
  ok("여러 개를 넣어도 뒤쪽 오프셋이 안 밀린다",
    insertAtByteOffsets("ab", [{at: 0, name: "x"}, {at: 1, name: "y"}]) === "@xa@yb",
    insertAtByteOffsets("ab", [{at: 0, name: "x"}, {at: 1, name: "y"}]));
}

console.log("\n9) 네이버 블로그 — 본문 경계와 소개글");
{
  const {parseNaverRef, parseNaverPost} = await import("../lib/observe/naverBlog.js");
  const {parseNaverHandle, parseRssDescription} = await import("../lib/observe/naverProfile.js");

  const refs: Array<[string, string | null]> = [
    ["https://blog.naver.com/blogpeople/224403581125", "blogpeople/224403581125"],
    ["https://m.blog.naver.com/blogpeople/224403581125", "blogpeople/224403581125"],
    ["https://blog.naver.com/PostView.naver?blogId=blogpeople&logNo=224403581125", "blogpeople/224403581125"],
    ["https://blog.naver.com/blogpeople", null],
  ];
  for (const [input, want] of refs) {
    const r: any = parseNaverRef(input);
    ok(`ref: ${input}`, (r.ok ? r.ref : null) === want, r.ok ? r.ref : r.code);
  }
  const h: any = parseNaverHandle("https://blog.naver.com/blogpeople");
  ok("프로필 주소에서 blogId", h.ok && h.ref === "blogpeople");

  const post: any = parseNaverPost(fixture("naver/real-post.html"), "blogpeople/224403581125", 1);
  ok("실제 응답에서 본문이 나온다", post.status === "ok");
  const text: string = post.observation?.text ?? "";
  /*
   * ⚠️ 마크업이 남긴 빈 줄을 걷어내지 않으면 2,500자짜리 글이 13,000자가 된다.
   * 그러면 "첫 3줄 안에 노출" 류 규칙에서 첫 세 줄이 전부 빈 줄이 된다.
   */
  ok("빈 줄이 걷혀 있다", text.length < 4_000, `${text.length}자`);
  ok("본문 첫 줄이 빈 줄이 아니다", (text.split("\n")[0] ?? "").trim().length > 0);
  ok("본문이 실제로 들어 있다", text.includes("이재성"));
  ok("화면 문자열이 안 섞인다 (금칙어 규칙이 엉뚱한 데 걸린다)",
    !text.includes("공감을 삭제") && !text.includes("블로그 마켓"));

  /* 소개글은 RSS 의 채널 설명이다. 글마다 붙는 설명이 아니다 */
  const bio = parseRssDescription(fixture("naver/rss.xml"));
  ok("RSS 채널 설명에서 소개글을 읽는다", bio.startsWith("naru-bd6a30dbc9cde7fc"), bio.slice(0, 30));
  ok("글 설명을 소개글로 읽지 않는다", !bio.includes("글마다 붙는"));

  /*
   * 소개글 읽기가 **실패한 것**과 소개글이 **비어 있는 것**을 가른다.
   *
   * 합치면 소유 증명이 "코드가 없다" 라는 확정 판정으로 나간다 — 코드를 제대로
   * 넣어 둔 사람이 RSS 가 흔들린 그 순간에 "코드를 넣은 뒤 다시 해주세요" 를 받고,
   * 시키는 대로 해도 원인과 무관해서 안 풀린다.
   *
   * 여기만 fetch 를 갈아 끼운다. 밖으로 나가지 않는다 — 두 주소 다 우리가 답한다.
   */
  const {observeNaverBlogProfile} = await import("../lib/observe/naverProfile.js");
  const realFetch = globalThis.fetch;
  const stub = (rss: () => Response) => {
    globalThis.fetch = (async (input: any) => {
      const href = String(input);
      if (href.includes("rss.blog.naver.com")) return rss();
      return new Response(
        JSON.stringify({isSuccess: true, result: {blogId: "blogpeople", blogNo: 42, subscriberCount: 7}}),
        {status: 200},
      );
    }) as typeof fetch;
  };
  try {
    stub(() => new Response("too many requests", {status: 429}));
    const down: any = await observeNaverBlogProfile("blogpeople");
    ok("RSS 가 막히면 소개글은 null 이다 (빈 문자열이 아니다)",
      down.status === "ok" && down.profile.bio === null, String(down.profile?.bio));
    ok("소개글을 못 읽어도 팔로워는 그대로 온다", down.profile?.followers === 7);

    stub(() => new Response(fixture("naver/rss.xml"), {status: 200}));
    const up: any = await observeNaverBlogProfile("blogpeople");
    ok("RSS 가 열리면 소개글이 문자열로 온다",
      typeof up.profile?.bio === "string" && up.profile.bio.includes("naru-bd6a30dbc9cde7fc"));
  } finally {
    globalThis.fetch = realFetch;
  }
}

console.log("\n10) TikTok — 200 으로 오는 삭제, 반올림된 팔로워");
{
  const {parseTikTokRef, parseTikTokHandle, parseTikTokDetail, parseTikTokProfile} = await import(
    "../lib/observe/tiktok.js"
  );

  const refs: Array<[string, string | null, string | null]> = [
    ["https://www.tiktok.com/@duolingo/video/7681777035215211789", "7681777035215211789", null],
    /* www 없는 주소로도 붙여 넣는다. oembed 는 이걸 400 으로 거절한다 */
    ["https://tiktok.com/@duolingo/video/7681777035215211789", "7681777035215211789", null],
    ["https://www.tiktok.com/@duolingo/photo/7681777035215211789", "7681777035215211789", null],
    /* 앱에서 공유하면 기본이 단축 링크다. 펴서 다시 넣으라고 말한다 */
    ["https://vm.tiktok.com/ZMabc123/", null, "short_link"],
    ["https://www.tiktok.com/@duolingo", null, "bad_post_url"],
  ];
  for (const [input, want, code] of refs) {
    const r: any = parseTikTokRef(input);
    ok(`ref: ${input}`, (r.ok ? r.ref : r.code) === (want ?? code), r.ok ? r.ref : r.code);
  }
  const h: any = parseTikTokHandle("https://www.tiktok.com/@github");
  ok("프로필 주소에서 핸들", h.ok && h.ref === "github");

  const post: any = parseTikTokDetail(fixture("tiktok/real-video.html"), "7681777035215211789", 1);
  ok("실제 응답에서 관측이 나온다", post.status === "ok");
  ok("작성자는 응답이 준다 (주소의 핸들을 안 믿는다)",
    post.observation?.authorHandle === "duolingo", post.observation?.authorHandle);
  ok("불변 계정 id", post.observation?.authorId === "6917704832925746181");
  ok("게시 시각", post.observation?.createdAt === 1788553115);

  /* ⚠️ 여기가 이 매체의 핵심이다. 없는 영상도 HTTP 200 이라 본문을 봐야 한다 */
  const gone: any = parseTikTokDetail(fixture("tiktok/deleted.html"), "1111111111111111111", 1);
  ok("statusCode 10204 는 deleted (HTTP 는 200 이다)", gone.status === "deleted");

  const blocked: any = parseTikTokDetail(fixture("tiktok/waf.html"), "1", 1);
  ok("WAF 챌린지는 unavailable (deleted 로 굳히지 않는다)",
    blocked.status === "unavailable", blocked.reason);

  const prof: any = parseTikTokProfile(fixture("tiktok/real-profile.html"), "github", 1);
  ok("프로필에서 팔로워를 읽는다", prof.status === "ok" && prof.profile.followers === 140_200);
  ok("소개글이 나온다 (소유 증명이 여기 들어간다)",
    prof.profile?.bio?.startsWith("The AI-powered"), prof.profile?.bio?.slice(0, 20));
  /* 140,200 은 유효숫자 3자리다. 실제 값은 139,650~140,749 어디든이다 */
  ok("반올림된 값에는 눈금이 붙는다", prof.profile?.resolution === 1_000, String(prof.profile?.resolution));

  /*
   * ⚠️ 핸들을 바꾼 계정과 없는 계정이 같은 모양으로 온다. id 로 되짚는 무인증
   * 경로가 없어서 구분할 수 없다 — `missing` 으로 굳히면 이미 인증한
   * 크리에이터가 조건 미달로 떨어진다.
   */
  const gone2: any = parseTikTokProfile(fixture("tiktok/renamed-or-gone.html"), "zzq9x7v2nothinghere12", 1);
  ok("핸들이 바뀌었을 수 있는 응답은 unavailable 이다", gone2.status === "unavailable", gone2.reason);
}

console.log("\n11) 본문 정규화");
{
  ok("줄바꿈까지 공백 하나로", canonicalize("a\n\nb   c") === "a b c");
  ok("앞뒤 공백 제거", canonicalize("  a  ") === "a");
}

console.log("\n12) 앵커 복원 — 앵커 자리만 바뀐다");
{
  const {richText} = await import("../lib/observe/html.js");

  /*
   * ⚠️ 표시 글자를 본문 전역에서 치환하면 지급 판정이 조용히 뒤집힌다.
   * 링크 걸린 `라네즈` 하나 때문에 평문 `라네즈` 까지 URL 이 되면 금칙어 규칙이
   * 빠져나가고, 반대로 평문 `#광고` 가 URL 이 되면 표기 규칙이 통과한 글을 떨군다.
   */
  const brand = richText('오늘 라네즈 써봤다. <a href="https://shop.example/a">라네즈</a> 링크');
  ok("링크 밖의 금칙어는 본문에 그대로 남는다", brand.restored.includes("라네즈"), brand.restored);
  ok("링크 자리는 URL 로 바뀐다", brand.restored.includes("https://shop.example/a"));

  const tag = richText('#광고 후기입니다 <a href="https://x.test/q?tag=1">#광고</a>');
  ok("평문 광고 표기가 URL 로 바뀌지 않는다", tag.restored.startsWith("#광고 후기"), tag.restored);

  /* 텔레그램 위젯이 실제로 내주는 한 글자 라벨 */
  const digits = richText('할인코드 A1 입니다 <a href="https://t.me/c/1">1</a>');
  ok("한 글자 라벨이 본문의 같은 글자를 삼키지 않는다",
    digits.restored.includes("할인코드 A1 입니다"), digits.restored);

  const entity = richText('<a href="https://naru.test/c/6?ref=a&amp;b=2">보기</a>');
  ok("펼친 링크에 &amp; 가 남지 않는다", entity.restored === "https://naru.test/c/6?ref=a&b=2", entity.restored);
  ok("게시된 원문은 보이는 글자 그대로다 (인증 코드를 여기서 찾는다)", entity.text === "보기", entity.text);

  /*
   * ⚠️ **`href="#"` 는 링크가 아니다.** 네이버 SmartEditor 가 본문의 모든 이미지를
   * 그렇게 감싼다. 링크로 세면 `restored` 에 `#` 이 박혀서 두 방향으로 어긋난다 —
   * 첫 줄이 밀려 `code_in_head` 가 떨어지고, 문단 안에서는 `#광고` 가 만들어져
   * 표기를 안 한 글이 `ad_disclosure` 를 통과한다.
   */
  /*
   * ⚠️ **상대 주소는 링크가 아니다.** 텔레그램 위젯이 본문의 해시태그를 전부
   * `<a href="?q=%23광고">#광고</a>` 로 감싼다 (t.me 실측). 링크로 세면 앵커 자리가
   * `?q=%23…` 로 바뀌면서 `#광고` 가 `restored` 에서 사라지고, `checkBrief` 는
   * `restored` 로 판정하므로 표기를 제대로 한 글이 `ad_disclosure` 에서 떨어진다.
   */
  const hashtag = richText('신제품 써봤어요<br/><a href="?q=%23%EA%B4%91%EA%B3%A0">#광고</a> <a href="?q=%23ad">#ad</a>');
  ok("텔레그램 해시태그 앵커가 보이는 글자로 남는다",
    hashtag.restored.includes("#광고") && hashtag.restored.includes("#ad"), hashtag.restored);
  ok("상대 주소가 본문에 박히지 않는다", !hashtag.restored.includes("?q="), hashtag.restored);

  const fragment = richText('<p>앞</p><a href="#">그림</a>광고비를 받았습니다');
  ok("`#` 앵커가 본문에 `#` 을 심지 않는다", !fragment.restored.includes("#"), fragment.restored);
  ok("`#` 앵커가 없는 광고 표기를 만들지 않는다", !/#광고/.test(fragment.restored), fragment.restored);
  ok("`#` 앵커는 보이는 글자로 남는다", fragment.restored.includes("그림"), fragment.restored);

  const jsHref = richText('<a href="javascript:alert(1)">눌러</a>');
  ok("`javascript:` 는 본문에 펼치지 않는다", jsHref.restored === "눌러", jsHref.restored);

  /* 탭·개행을 끼워 스킴을 숨긴 것. 브라우저는 그걸 지우고 열므로 우리도 같게 본다 */
  const sneaky = richText('<a href="java&#9;script:alert(1)">눌러</a>');
  ok("탭으로 숨긴 `javascript:` 도 안 펼친다", sneaky.restored === "눌러", sneaky.restored);

  const blank = richText('<a href="   ">빈칸</a>');
  ok("빈 href 는 링크가 아니다", blank.restored === "빈칸", blank.restored);

  /*
   * ⚠️ **상대 주소는 펼치지 않는다** (2026-09-08 뒤집었다). 전에는 "갈 곳이 있으니
   * 펼친다" 였는데, `restored` 가 있는 이유는 **축약된 링크를 원래 주소로 되돌리는
   * 것**이고 축약 링크는 언제나 스킴이 붙은 절대 주소다. 상대 주소는 매체가 자기
   * 사이트 안에서 거는 것이라 작성자가 적은 글자가 아니다.
   *
   * 뒤집은 계기는 텔레그램이다 — 해시태그를 `<a href="?q=%23광고">#광고</a>` 로
   * 감싸는 바람에 표기를 제대로 한 글이 `ad_disclosure` 에서 떨어졌다 (바로 위 검사).
   */
  const relative = richText('<a href="/event/1">이벤트</a>');
  ok("상대 주소는 보이는 글자로 남는다", relative.restored === "이벤트", relative.restored);
}

console.log("\n12b) 네이버 실측 본문 — 이미지 앵커가 첫 줄을 밀지 않는다");
{
  const {parseNaverPost} = await import("../lib/observe/naverBlog.js");

  /*
   * 실측 고정본에 `href="#"` 이미지 앵커가 19개 있다. 예전에는 `restored` 의
   * 0·2행이 `#` 이라 첫 문단이 6행으로 밀렸다 — `checkBrief` 의 head 는 첫 3줄이라
   * 할인코드를 첫 줄에 적은 글도 `code_in_head` 가 fail 이 됐다.
   */
  const r = parseNaverPost(fixture("naver/real-post.html"), "jaesung_lee7/224403581125", 1);
  ok("실측 본문이 관측된다", r.status === "ok");
  if (r.status === "ok") {
    const {text, restored} = r.observation;
    const hashOnly = restored.split("\n").filter((l: string) => l.trim() === "#").length;
    ok("`#` 만 있는 줄이 없다", hashOnly === 0, `${hashOnly}줄`);
    /*
     * `code_in_head` 가 보는 건 `restored` 의 첫 3줄이다. 그 머리가 게시 원문의
     * 머리와 같은 곳을 가리켜야 한다 — 줄 수까지 같을 필요는 없다 (진짜 링크는
     * 여러 블록에 걸친 안쪽이 URL 한 줄로 접힌다).
     */
    const head = (v: string) => v.split("\n").map((l: string) => l.trim()).filter(Boolean)[0] ?? "";
    ok("판정용 본문의 첫 줄이 게시 원문의 첫 줄과 같다", head(restored) === head(text), head(restored).slice(0, 40));
  }
}

console.log("\n12c) 팔로워 재관측 — 핸들이 아니라 계정을 확인한다");
{
  const {sameAccount} = await import("../lib/server/qualification.js");

  /*
   * ⚠️ 재관측은 핸들로 묻는데 핸들은 바뀐다. 신원에 적힌 불변 식별자와 다른 계정이
   * 오면 그 팔로워 수로 자격을 서명하면 안 된다 — `minFollowers` 가 그대로 뚫린다.
   */
  const profile = (authorId: string, followers = 500_000) => ({
    handle: "t", authorId, followers, resolution: 1, bio: "", createdAt: null,
    snapshotHash: "0x", fetchedAt: 1,
  });
  const identity = (authorId: string | null) => ({
    address: "0x0" as any, platform: "Telegram", handle: "t", authorId,
    followers: 50, verifiedAt: 1, sourceHash: "0x" as any, uid: "0x" as any,
  });

  ok("식별자가 같으면 새 값을 쓴다", sameAccount(identity("-100S"), profile("-100S")));
  ok("식별자가 다르면 버린다 (핸들만 넘어온 남의 계정)", !sameAccount(identity("-100S"), profile("-100B")));
  /* 대조할 수 없을 때는 막지 않는다 — 막으면 그 매체의 팔로워가 영영 안 갱신된다 */
  ok("옛 신원(식별자 없음)은 그대로 통과", sameAccount(identity(null), profile("-100B")));
  ok("프로필이 식별자를 못 주면 그대로 통과 (텔레그램)", sameAccount(identity("-100S"), profile("")));
  ok("신원이 없으면 그대로 통과 (쿠키 폴백)", sameAccount(null, profile("-100B")));
}

console.log("\n12d) 호출 상한 — 우리 IP 가 매체에서 막히지 않게 묶는다");
{
  const {allow, clientKey} = await import("../lib/server/rateLimit.js");

  /* 창 안에서 limit 까지만 통과한다 */
  const key = `t:${Math.random()}`;
  const passed = [1, 2, 3, 4].filter(() => allow(key, 3, 60_000).ok).length;
  ok("상한까지만 통과한다", passed === 3, `${passed}회`);
  const blocked = allow(key, 3, 60_000);
  ok("넘기면 다시 시도할 시각을 준다", !blocked.ok && blocked.retryAfter > 0);

  /* 키가 다르면 서로 영향이 없다 — 한 사람이 남의 통을 비우지 못한다 */
  ok("다른 키는 그대로 통과한다", allow(`t:${Math.random()}`, 3, 60_000).ok);

  /* 창이 지나면 다시 열린다 */
  const short = `t:${Math.random()}`;
  allow(short, 1, 1);
  await new Promise((r) => setTimeout(r, 5));
  ok("창이 지나면 다시 열린다", allow(short, 1, 1).ok);

  /*
   * ⚠️ `x-forwarded-for` 는 부르는 쪽이 지어낼 수 있다. 앞단이 덧붙이므로 **마지막**
   * 값이 우리에게 가장 가까운 홉이다 — 첫 값을 키로 쓰면 헤더 한 줄로 통을 무한히 갈라
   * 상한이 없는 것과 같아진다.
   */
  const req = (xff: string) => ({headers: {"x-forwarded-for": xff}, socket: {}}) as any;
  ok("XFF 는 마지막 값을 쓴다 (앞단이 덧붙인 실제 홉)", clientKey(req("1.1.1.1, 9.9.9.9")) === "9.9.9.9",
    clientKey(req("1.1.1.1, 9.9.9.9")));
  ok("지어낸 앞 값으로 키를 가를 수 없다",
    clientKey(req("a, 9.9.9.9")) === clientKey(req("b, 9.9.9.9")));
  ok("앞단이 없으면 소켓 주소", clientKey({headers: {}, socket: {remoteAddress: "5.5.5.5"}} as any) === "5.5.5.5");
}

console.log("\n13) 엔티티 해독 — 범위를 벗어난 숫자 참조가 던지지 않는다");
{
  const {decodeEntities} = await import("../lib/observe/html.js");

  /*
   * ⚠️ 여기서 던지면 관측이 결과 대신 예외로 끝난다.
   *
   * `parseTikTokDetail` 은 fetch 의 try 바깥에서 이 함수를 부르고, `retryObserve`
   * 도 잡지 않는다 — 예외가 `/api/observe`·`/api/payout` 까지 올라가 500 이 되고,
   * 화면은 그 500 을 "서버에 못 닿았어요" 로 읽는다. TikTok 캡션은 HTML
   * 이스케이프를 안 거친 JSON 문자열이라 이 값이 글쓴이가 적은 그대로 들어온다.
   */
  const survives = (input: string) => {
    try {
      return {ok: true as const, out: decodeEntities(input)};
    } catch (err) {
      return {ok: false as const, out: (err as Error).message};
    }
  };

  for (const bad of ["&#x110000;", "&#1114112;", "&#xFFFFFFFF;"]) {
    const got = survives(`캡션 ${bad} 끝`);
    ok(`범위 밖 참조가 던지지 않는다 ${bad}`, got.ok, got.out);
    ok(`범위 밖 참조는 원문으로 남는다 ${bad}`, got.ok && got.out.includes(bad), got.out);
  }

  /* 짝 없는 서로게이트도 안 만든다 — 본문 해시가 인코딩 순서에 좌우된다 */
  const surrogate = survives("&#55296;");
  ok("서로게이트 자리는 원문으로 남는다", surrogate.ok && surrogate.out === "&#55296;", surrogate.out);

  /* 경계값은 그대로 해독된다 */
  ok("0x10FFFF 는 해독된다", survives("&#x10FFFF;").out === "\u{10FFFF}");
  ok("일반 엔티티는 그대로", decodeEntities("a&amp;b &#036; &#x24;") === "a&b $ $");
}

console.log("X 예비 경로 — syndication 403 이면 FxTwitter 로 읽는다 (2026-12-21)");
{
  const {parseFxTweet} = await import("../lib/observe/x.js");
  const {SourceKind} = await import("../lib/observe/types.js");
  const enc = (s: string) => new TextEncoder().encode(s);

  const media = parseFxTweet(enc(fixture("x/fx-media-link.json")), "2132217000688545943", 1);
  ok("링크 · 사진 글을 읽는다", media.status === "ok");
  if (media.status === "ok") {
    const o = media.observation;
    ok("작성자 핸들 · id", o.authorHandle === "Manzoor44426743" && o.authorId !== "", `${o.authorHandle} ${o.authorId}`);
    ok("text 는 t.co 그대로 (인증 코드는 여기서 찾는다)", o.text.includes("https://t.co/"));
    ok("restored 는 t.co 를 원래 주소로 되돌린다", o.restored.includes("https://narupay.com/vorda?ref=Manzoor44426743"), o.restored);
    ok("restored 에서 미디어 링크는 뺀다", !o.restored.includes("t.co/"), o.restored);
    ok("사진 수", o.media === 1, String(o.media));
    ok("등급은 THIRDPARTY", o.sourceKind === SourceKind.THIRDPARTY);
    ok("고친 글 여부는 모른다(undefined)", o.superseded === undefined);
    ok("작성 시각", typeof o.createdAt === "number" && o.createdAt > 1.79e9, String(o.createdAt));
    const again = parseFxTweet(enc(fixture("x/fx-media-link.json").replace(/"views":\s*\d+/, '"views":999999')), "2132217000688545943", 2);
    ok("조회수가 바뀌어도 해시는 같다", again.status === "ok" && again.observation.snapshotHash === o.snapshotHash);
  }

  const quote = parseFxTweet(enc(fixture("x/fx-quote.json")), "2134529164292362469", 1);
  ok("인용 글의 대상 id", quote.status === "ok" && quote.observation.quoted === "2133366716159926749");
  ok("답글 아님은 null", quote.status === "ok" && quote.observation.replyTo === null);

  const reply = parseFxTweet(enc(fixture("x/fx-reply.json")), "2126572103902359989", 1);
  ok("답글 대상 id", reply.status === "ok" && reply.observation.replyTo === "2126569943294742536");
  ok("답글 앞에 자동으로 붙은 @ 는 restored 에서 뺀다", reply.status === "ok" && !reply.observation.restored.startsWith("@"), reply.status === "ok" ? reply.observation.restored : "");

  ok("요청한 id 와 다른 글이면 버린다", parseFxTweet(enc(fixture("x/fx-quote.json")), "2134529164292362000", 1).status === "unavailable");
  const missing = parseFxTweet(enc('{"code":404,"message":"NOT_FOUND","tweet":null}'), "1", 1);
  ok("제3자의 「없음」은 삭제가 아니라 관측 실패", missing.status === "unavailable");
  ok("작성자 id 가 없으면 관측 실패", parseFxTweet(enc(fixture("x/fx-media-link.json").replace('"id":"988553038095888384"', '"id":""')), "2132217000688545943", 1).status === "unavailable");
  ok("깨진 응답은 관측 실패", parseFxTweet(enc("<html>"), "1", 1).status === "unavailable");
}

console.log(fail === 0 ? "\n전부 통과" : `\n실패 ${fail}건`);
process.exit(fail === 0 ? 0 : 1);
