/**
 * Cashback Bake 공동 미션(`tools/partner/configs.mts` `cashbackbake`) — 예치 뒤에는 못 고치는 값, 파트너 연결 판정(`partner_connect`),
 * 사진 필수(`has_photo`), 보상 표시 문장을 본다.
 *
 * **네트워크를 타지 않는다.** 파트너 서버는 `fetch` 를 가로채 흉내 낸다.
 *
 *   pnpm check
 */
import {readFileSync} from "node:fs";
import {checkBrief} from "../lib/core/brief.js";
import {seasonCampaign, seasonProblem} from "../lib/core/catalog.js";
import {draftTexts, missionAccessProblem, missionHash, missionProblem, missionTermsProblem, tweetDraft, windowUnpayable} from "../lib/core/mission.js";
import {CASHBACKBAKE_CAMPAIGN, CASHBACKBAKE_GUIDES, CASHBACKBAKE_PAGE, chainText, partnerPage} from "../lib/core/partnerPages.js";
import {RESERVED_SLUGS} from "../lib/core/project.js";
import {en} from "../lib/i18n/en/index.js";
import {ko} from "../lib/i18n/ko/index.js";
import {parseFxTweet} from "../lib/observe/x.js";
import {checkPartnerConnect, connectEvidence} from "../lib/server/partnerConnect.js";
import {judgeOwners, xAccountOf, xAccountWorkKey} from "../lib/server/xAccount.js";

const {CASHBACKBAKE, PARTNER_CONFIGS, cashbackbake, kstAt, kstEnd} = await import("../tools/partner/configs.mjs");

let fail = 0;
const ok = (label: string, cond: boolean, extra = "") => {
  console.log(`  ${cond ? "✓" : "✗"} ${label}${extra ? "  " + extra : ""}`);
  if (!cond) fail++;
};

const OPENS = kstAt("2027-01-06T10:00");
const CLOSES = kstEnd("2027-01-19");
ok("예치 도구가 받는 기간이 이 기간뿐이다", kstAt(cashbackbake.window!.opensKst) === OPENS && kstEnd(cashbackbake.window!.closesKst) === CLOSES);
const drafts = cashbackbake.drafts({opensAt: OPENS, closesAt: CLOSES}, ["11", "22", "33", "44"].map((h) => "0x" + h.repeat(32)), {});
const campaign = seasonCampaign({
  brand: "NARU",
  about: cashbackbake.brand.about,
  site: "https://narupay.com",
  title: cashbackbake.brand.title,
  token: {symbol: "NPT", address: "0x" + "ab".repeat(20), decimals: 18},
  days: 14,
  minFollowers: 10,
  drafts,
  copy: ko.project.admin.rule,
});
const missions = campaign.terms.map((t) => t.mission!);
const [connect, post, intro, store, quiz1, quiz2, setup, question, tip, quiz3, quiz4, daily] = missions;
const quizzes = [quiz1, quiz2, quiz3, quiz4];

console.log("1) 체인에 고정되는 값");
ok("PARTNER=cashbackbake 로 고를 수 있다", PARTNER_CONFIGS.cashbackbake === cashbackbake);
const problem = missionTermsProblem(campaign.terms) ?? missionAccessProblem(campaign.access, campaign.terms) ?? seasonProblem(campaign, drafts);
ok("예치 전 검사를 통과한다", problem === null, String(problem));
ok("참여 조건: 평판(X 연결) · X · 팔로워 10+", campaign.access === "reputation" && campaign.eligibility.platform === "X" && campaign.eligibility.minFollowers === 10);
ok("미션 12개의 순서", campaign.terms.map((t) => t.mission!.template).join() === "partner_connect,tweet,tweet,tweet,quiz,quiz,tweet,tweet,tweet,quiz,quiz,daily_checkin");
ok("단가 · 건수 · 1인 상한", campaign.terms.map((t) => `${t.unitPrice}/${t.maxUnits}/${t.perPerson}`).join() === "100/300/1,200/300/1,20/300/1,20/300/1,10/300/1,10/300/1,30/300/1,20/300/1,20/300/1,10/300/1,10/300/1,5/4200/14");
ok("예치 156,000 NPT · 1인 520", campaign.funded === 156_000 && campaign.terms.reduce((s, x) => s + x.unitPrice * x.perPerson, 0) === 520, String(campaign.funded));
ok("체크인은 하루 300명까지라 마지막 날까지 남고, 1인 상한 14 = 여는 날부터 닫는 날까지의 한국 날짜 수", daily.template === "daily_checkin" && daily.params.dailyCap === 300 && (CLOSES + 1 - kstAt("2027-01-06")) / 86_400 === campaign.terms[11].perPerson);
ok("2027-01-06 10:00:00 ~ 01-19 23:59:59 KST", OPENS === Date.parse("2027-01-06T10:00:00+09:00") / 1000 && CLOSES === Date.parse("2027-01-19T23:59:59+09:00") / 1000);
ok("모든 항목이 같은 기간에 열리고 닫힌다", missions.every((m) => m.params.opensAt === OPENS && m.params.closesAt === CLOSES));
ok(
  "시작 1초 전엔 못 받고, 시작 · 마감 순간엔 받고, 마감 1초 뒤엔 못 받는다",
  missions.every((m) => windowUnpayable(m, OPENS - 1) === "not_open" && windowUnpayable(m, OPENS) === null && windowUnpayable(m, CLOSES) === null && windowUnpayable(m, CLOSES + 1) === "mission_closed"),
);
ok("체인 메타에 물어볼 주소 · 키가 실리지 않는다", connect.params.partner === "cashbackbake" && !/https?:|key/i.test(JSON.stringify(connect)));
ok("메타 왕복(JSON) 뒤에도 해시가 같다", missions.every((m) => missionHash(JSON.parse(JSON.stringify(m))) === missionHash(m)));

console.log("2) 템플릿 검사");
ok("모르는 파트너는 막는다", [{partner: "evil"}, {}].every((params) => /needs partner/.test(missionProblem({...connect, params}) ?? "")));
ok("X 연결 없이 여는 캠페인에는 못 넣는다", missionAccessProblem("open", [campaign.terms[0]]) !== null);
ok("1인 2회로는 못 넣는다", missionTermsProblem([{...campaign.terms[0], perPerson: 2}]) !== null);
ok("한 캠페인에 둘은 못 넣는다 (근거 열쇠가 같다)", /at most one partner_connect/.test(missionTermsProblem([campaign.terms[0], campaign.terms[0]]) ?? ""));

console.log("3) 화면 올리기");
type Seen = {media?: number; photos?: number};
const judge = (body: string, seen: Seen | null) => checkBrief(body, campaign, 1, seen ? {platform: "x", replyTo: null, quoted: null, ...seen} : undefined);
const passes = (body: string, seen: Seen) => judge(body, seen).every((c) => c.state === "pass");
const variants = draftTexts(post).map((_, i) => tweetDraft(post, null, "me", i));
const good = variants[0];
ok("본문 후보 셋 모두 그대로 올리면 통과한다", variants.length === 3 && variants.every((d) => passes(d, {media: 1, photos: 1})));
ok("보상 표시 문장이 맨 위에 한 번만 선다", variants.every((d) => d.startsWith(CASHBACKBAKE.adSentence) && d.split("Ad:").length === 2));
const invited = variants.map((_, i) => tweetDraft(post, "x".repeat(15), "me", i, "https://narupay.com/cashbackbake?ref=me"));
ok("초대 링크 · 초대자를 붙여도 통과하고 280자 안이다", invited.every((d) => passes(d, {photos: 1}) && [...d].length <= 280));
ok("사진이 없으면 탈락", !passes(good, {media: 0, photos: 0}));
ok("영상만 있으면 탈락", !passes(good, {media: 1, photos: 0}));
ok("사진 수를 모르면 탈락 (통과로 바꾸지 않는다)", !passes(good, {media: 1}));
ok("링크만 있으면 탈락", !passes(`${good}\nhttps://cashback.bake-now.com/en`, {media: 0, photos: 0}));
ok("올리기 전에는 사진 판정을 미룬다", judge(good, null).find((c) => c.ruleId === "t9")?.state === "later");
ok("두 계정 중 하나만 태그하면 탈락", ["@bitbake_cash", "@narupay_com"].every((h) => !passes(good.replace(h, ""), {photos: 1})));
ok(
  "표시 문장을 지우거나, 뒤로 밀거나, 뒤집으면 탈락",
  [good.replace(CASHBACKBAKE.adSentence, "gm"), `gm\n${good}`, `${"x".repeat(1200)} ${good}`, `This is NOT an ${good}`, `\u2028gm\u2028${good}`].every((d) => !passes(d, {photos: 1})),
);
ok("표시 문장의 뒤를 고쳐 써도 통과", passes(good.replace(CASHBACKBAKE.adSentence, `${CASHBACKBAKE.adLine} for this`), {photos: 1}));
const labels = post.rules.map((r) => en.project.modal.ruleLabel(r.check!, {handles: r.params?.handles ?? [], code: String(post.params.code), min: r.params?.min})).join("|");
ok("영어 기준: 둘 다 태그 · 표시 문장 · 사진", labels === `Tag @bitbake_cash and @narupay_com|Start your post with "${CASHBACKBAKE.adLine}"|Attach a photo`, labels);
ok("하나만 태그해도 되는 미션은 그대로 or", en.project.modal.ruleLabel("mentions_any", {handles: ["@a", "@b"], code: "", min: 1}) === "Tag @a or @b");

console.log("3-1) 소개 글 · 가게 고르기 글 · 퀴즈");
const posts = [post, intro, store, setup, question, tip];
const postTerms = [1, 2, 3, 6, 7, 8];
const judgeAt = (term: number, body: string, seen: Seen) => checkBrief(body, campaign, term, {platform: "x", replyTo: null, quoted: null, ...seen} as never).every((c) => c.state === "pass");
for (const [term, m, label] of [[2, intro, "소개 글"], [3, store, "가게 고르기 글"], [6, setup, "연결 화면"], [7, question, "질문 글"], [8, tip, "절약 팁"]] as const) {
  const ds = draftTexts(m).map((_, i) => tweetDraft(m, "x".repeat(15), "me", i, "https://narupay.com/cashbackbake?ref=me"));
  ok(`${label}: 본문 후보 셋을 그대로 올리면 통과하고 280자 안이다`, ds.length === 3 && ds.every((d) => judgeAt(term, d, term === 6 ? {media: 1, photos: 1} : {media: 0, photos: 0}) && [...d].length <= 280), String(Math.max(...ds.map((d) => [...d].length))));
  ok(`${label}: 표시 문장이 맨 위에 한 번만 선다`, ds.every((d) => d.startsWith("Ad: I get NPT for") && d.split("Ad:").length === 2));
  ok(`${label}: X 계정마다 한 번`, m.params.xOnchain === true);
}
ok("연결 화면: 사진이 없으면 탈락", !judgeAt(6, tweetDraft(setup, null, "me", 0), {media: 0, photos: 0}));
ok("소개 글: 링크도 화면도 없으면 탈락", !judgeAt(2, tweetDraft(intro, null, "me", 0).replace("cashback.bake-now.com/en", ""), {media: 0, photos: 0}));
ok(
  "글 하나로 두 미션을 받을 수 없다 (사진 · 링크 · 태그를 다 넣어도)",
  posts.every((m, i) => {
    const all = `${tweetDraft(m, null, "me", 0)}\ncashback.bake-now.com/en\n${posts.map((p) => String(p.params.code)).join("\n")}`;
    return postTerms.filter((n) => judgeAt(n, all, {media: 1, photos: 1})).length === 1 && judgeAt(postTerms[i], all, {media: 1, photos: 1});
  }),
);
ok("퀴즈 4문항씩, 보기 셋, 한국어 · 영어를 함께 담는다", quizzes.length === 4 && quizzes.every((m) => (m.params.questions as string[]).length === 4 && (m.params.questions as string[]).every((q) => /[가-힣].*\? [A-Z].*\? A\) .+ B\) .+ C\) /.test(q) && !/ D\) /.test(q))));
ok("퀴즈 안내에 답을 볼 곳이 있다", [4, 5, 9, 10].every((i) => CASHBACKBAKE_GUIDES[i]?.action?.href === CASHBACKBAKE.site));

console.log("4) 관측 — 사진과 영상을 가른다");
const raw = readFileSync(new URL("./fixtures/x/fx-media-link.json", import.meta.url), "utf8");
const observe = (s: string) => {
  const r = parseFxTweet(new TextEncoder().encode(s), "2132217000688545943", 1);
  return r.status === "ok" ? r.observation : null;
};
ok("사진 글은 photos 1", observe(raw)?.photos === 1);
const video = observe(raw.replace(/"type":\s*"photo"/g, '"type":"video"'));
ok("영상 글은 media 1 · photos 0", video?.media === 1 && video?.photos === 0);

console.log("5) 연결 판정");
const calls: {url: string; init: RequestInit}[] = [];
const logged: string[] = [];
let answer: () => Promise<Response> = async () => new Response("{}");
globalThis.fetch = (async (url: unknown, init: RequestInit) => {
  calls.push({url: String(url), init});
  return answer();
}) as typeof fetch;
console.error = console.warn = (...a: unknown[]) => void logged.push(a.join(" "));
let n = 0;
const wallet = () => `0x${(++n).toString(16).padStart(39, "0")}A` as `0x${string}`;
const body = (text: string, status = 200) => async () => new Response(text, {status});
const YES = '{"connected":true,"firstConnectedAt":null}';
const NO = '{"connected":false,"firstConnectedAt":null}';
const verdict = async (w = wallet()) => {
  const v = await checkPartnerConnect(connect, w);
  return v.ok ? "ok" : v.code;
};
const configure = (base: string, key: string) => {
  process.env.CASHBACKBAKE_API_BASE = base;
  process.env.CASHBACKBAKE_PARTNER_KEY = key;
};

answer = body(YES);
configure("", "");
ok("설정이 없으면 부르지 않고 잠시 뒤", (await verdict()) === "connect_unreadable" && calls.length === 0);
configure("https://partner.test/", "");
ok("키만 없어도 부르지 않는다", (await verdict()) === "connect_unreadable" && calls.length === 0);
configure("http://partner.test", "dummy-for-test");
ok("https 가 아니면 키를 보내지 않는다", (await verdict()) === "connect_unreadable" && calls.length === 0);
configure("https://partner.test/", "dummy-for-test");
const yes = wallet();
ok("connected: true 면 통과", (await verdict(yes)) === "ok");
const sent = calls[0];
ok(
  "약속한 주소 · 헤더로 그 지갑만 묻는다",
  sent.url === `https://partner.test/agent/partner/wallet-connection?address=${yes.toLowerCase()}` && new Headers(sent.init.headers).get("x-partner-key") === "dummy-for-test",
  sent.url,
);
ok("다른 주소로 넘기는 응답을 따라가지 않고 시간 제한이 있다", sent.init.redirect === "error" && sent.init.signal instanceof AbortSignal);
answer = body(NO);
const no = wallet();
ok("connected: false 면 연결 안 됨", (await verdict(no)) === "connect_not_found");
const before = calls.length;
await verdict(no);
await verdict(no.toLowerCase() as `0x${string}`);
ok("같은 지갑을 연달아 눌러도 다시 묻지 않는다", calls.length === before);
const broken: [string, () => Promise<Response>][] = [
  ["400", body(NO, 400)],
  ["401", body(NO, 401)],
  ["429", body(NO, 429)],
  ["500", body(YES, 500)],
  ["201", body(YES, 201)],
  ["깨진 JSON", body("<html>")],
  ["null", body("null")],
  ["모양이 다름", body('{"connected":"true"}')],
  ["빈 객체", body("{}")],
  ["시간 초과", async () => Promise.reject(new DOMException("t", "TimeoutError"))],
  ["연결 실패", async () => Promise.reject(new TypeError("fetch failed"))],
];
for (const [name, a] of broken) {
  answer = a;
  ok(`${name}: 연결 안 됨이 아니라 잠시 뒤`, (await verdict()) === "connect_unreadable");
}
answer = body(YES);
let last = "";
for (let i = 0; i < 300; i++) last = await verdict();
ok("1분에 240번에서 멈추고, 넘으면 잠시 뒤", calls.length === 240 && last === "connect_unreadable", String(calls.length));
const pushy = wallet();
const clock = Date.now;
let at = clock() + 3_600_000;
Date.now = () => at;
answer = body(NO);
const from = calls.length;
for (let i = 0; i < 30; i++, at += 11_000) await verdict(pushy);
Date.now = clock;
ok("지갑 하나는 2분에 4번까지만 묻고, 지나면 다시 묻는다 (11초마다 30번 → 12번)", calls.length - from === 12, String(calls.length - from));
ok("로그에 키 · 응답 본문이 없다", logged.length > 0 && !logged.some((l) => /dummy-for-test|<html>/.test(l)));
ok("근거 열쇠는 지갑이 아니라 X 계정", connectEvidence("cashbackbake", "123") === "connect:cashbackbake:x:id:123");

console.log("6) X 계정이 체인에 묶였는가");
const A = "0x00000000000000000000000000000000000000aA" as const;
const B = "0x00000000000000000000000000000000000000bB" as const;
const X_ID = {authorId: "123"};
const owner = (o: typeof A | typeof B | null) => ({status: "ok" as const, owner: o});
const why = (r: Awaited<ReturnType<typeof xAccountOf>>) => (r.ok ? r.account : r.code);
const none = {status: "ok" as const, identities: []};
ok("글 미션은 이 검사를 켠다", post.params.xOnchain === true);
ok("검사를 켜는 값은 글 미션에만", /xOnchain/.test(missionProblem({...connect, params: {...connect.params, xOnchain: true}}) ?? "") && /xOnchain/.test(missionProblem({...post, params: {...post.params, xOnchain: "yes"}}) ?? ""));
ok("쿠키에만 X 가 있으면 지급하지 않고 잠시 뒤", why(await xAccountOf(A, {linked: "creator", lookup: none})) === "identity_pending");
ok("X 가 아예 없으면 인증부터", why(await xAccountOf(A, {lookup: none})) === "no_account_link");
ok("신원을 못 읽었으면 잠시 뒤", why(await xAccountOf(A, {linked: "creator", lookup: {status: "unreadable"}})) === "identity_unreadable");
ok("주인이 이 지갑이면 통과 (대소문자 무관)", why(judgeOwners(A, X_ID, [owner(A), owner(A.toLowerCase() as typeof A)])) === "123");
ok("불변 id 가 없는 옛 기록은 다시 인증받는다", why(judgeOwners(A, {authorId: null}, [owner(A)])) === "identity_outdated");
ok("주인이 다른 지갑이면 거절", why(judgeOwners(A, X_ID, [owner(A), owner(B)])) === "no_account_link" && why(judgeOwners(A, X_ID, [owner(B), {status: "unreadable"}])) === "no_account_link");
ok("주인을 못 읽었거나 색인에 아직 없으면 잠시 뒤", why(judgeOwners(A, X_ID, [owner(A), {status: "unreadable"}])) === "identity_unreadable" && why(judgeOwners(A, X_ID, [owner(null), owner(A)])) === "identity_unreadable");

/*
 * X 계정 하나 · 지갑 여럿. 체인은 같은 열쇠를 캠페인 안에서 한 번만 받는다(`workUsed` · 지갑을 안 가린다 — test/CampaignEscrowV2.t.sol).
 * 그 규칙을 Set 으로 흉내 내고, 두 미션이 만드는 열쇠로 지갑 100개가 같은 X 로 받아 본다. 파트너는 전부 "연결됨" 이라 답한다고 둔다
 */
const used = new Set<string>();
const accrue = (key: string) => !used.has(key) && !!used.add(key);
const farm = Array.from({length: 100}, (_, i) => `0x${(i + 1).toString(16).padStart(40, "0")}` as const);
const attempt = (bind: (w: (typeof farm)[number]) => ReturnType<typeof judgeOwners>) => {
  used.clear();
  const paid = {connect: 0, post: 0};
  for (const w of farm) {
    const x = bind(w);
    if (!x.ok) continue;
    if (accrue(connectEvidence("cashbackbake", x.account))) paid.connect++;
    if (accrue(xAccountWorkKey(1, x.account))) paid.post++;
  }
  return `${paid.connect}/${paid.post}`;
};
ok("체인의 주인은 한 지갑뿐이라 지갑 100개 중 1개만 받는다", attempt((w) => judgeOwners(w, X_ID, [{status: "ok", owner: farm[0]}])) === "1/1");
ok("주인 검사가 다 뚫려도(동시에 묶인 최악) 체인 열쇠가 같아 한 번씩만 받는다", attempt((w) => judgeOwners(w, X_ID, [{status: "ok", owner: w}])) === "1/1");
ok("X 계정이 다르면 각자 받는다", attempt((w) => judgeOwners(w, {authorId: w}, [{status: "ok", owner: w}])) === "100/100");
ok("두 미션의 열쇠는 서로 다르다", connectEvidence("cashbackbake", "123") !== xAccountWorkKey(1, "123"));

console.log("7) 파트너 페이지 · 문구");
const page = CASHBACKBAKE_PAGE;
const {PARTNERS} = await import("../lib/landing/partners.js");
const listed = CASHBACKBAKE_CAMPAIGN !== undefined;
ok("번호를 넣기 전에는 페이지도 메인 로고도 없다", (partnerPage("cashbackbake") !== undefined) === listed && PARTNERS.some((p) => p.key === "cashbackbake") === listed);
ok("slug 는 번호와 상관없이 예약돼 있다", RESERVED_SLUGS.has("cashbackbake"));
ok("페이지 · 설정이 같은 캠페인을 가리킨다", page.campaigns.map((c) => c.id).join() === String(CASHBACKBAKE_CAMPAIGN ?? "") && cashbackbake.campaignId === CASHBACKBAKE_CAMPAIGN);
ok("같은 팀이라고 밝힌다", /같은 팀/.test(page.about.ko) && /team behind NARU/.test(page.about.en) && /same team/.test(cashbackbake.brand.why));
const chain = [connect, post, intro, store, setup, question, tip].flatMap((m) => [String(m.params.title), String(m.params.topic)]).concat(quizzes.map((m) => String(m.params.title)));
ok("체인에 실리는 제목 · 안내는 한국어판이 있다", chain.every((s) => /[가-힣]/.test(chainText(s, "ko")) && chainText(s, "en") === s));
const lead = CASHBACKBAKE_GUIDES[0].lead!;
ok("연결 안내: NARU 에 연결한 지갑 · PC · 구글 · 이메일 · 휴대폰은 안 됨", /PC 브라우저.*NARU 에 연결한 지갑/.test(lead.ko) && /desktop browser.*wallet you connected to NARU/.test(lead.en) && /구글, 이메일, 휴대폰 번호/.test(chainText(chain[1], "ko")) && /Google, email or phone/.test(chain[1]));
const copy = JSON.stringify([page, lead, chain, chain.map((s) => chainText(s, "ko")), variants]).replaceAll("bitbake_cash", "");
ok("옛 계정 · 현금 · 상금 · earn · 네트워크 전환을 쓰지 않는다", !/bitbake_kr|현금|상금|네트워크|switch network|\bearn|\bcash\b|prize/i.test(copy));

/* ─── 시작 전 페이지의 여는 날짜 ─── */
const {kstDateLabel, nextOpening, pageClock, pageRevalidate, reopenDelay} = await import("../components/project/missionState.js");
const shell = (id: number, windows: ({opensAt?: number; closesAt?: number} | null)[]) => ({onchainId: id, terms: windows.map((w) => (w ? {mission: {template: "quiz", params: w, rules: []}} : {}))}) as any;
const ours = shell(1_000_099, [{opensAt: OPENS, closesAt: CLOSES}, {opensAt: OPENS, closesAt: CLOSES}]);
const later = shell(1_000_098, [{opensAt: OPENS + 86_400, closesAt: CLOSES}]);
ok("여는 날짜: 시작 전에는 가장 이른 시각과 마감", JSON.stringify(nextOpening([later, ours], (OPENS - 1) * 1000)) === JSON.stringify({opensAt: OPENS, closesAt: CLOSES}));
ok("여는 날짜: 열린 순간부터, 닫힌 뒤, 기간 없는 미션, 빈 목록에는 없다", nextOpening([ours], OPENS * 1000) === null && nextOpening([ours], (CLOSES + 1) * 1000) === null && nextOpening([shell(1_000_097, [{}, null])], OPENS * 1000) === null && nextOpening([]) === null);
ok("여는 날짜: 마감 없는 미션이 섞이면 마감을 말하지 않는다", nextOpening([shell(1_000_096, [{opensAt: OPENS, closesAt: CLOSES}, {opensAt: OPENS}])], 0)?.closesAt === null);
ok("연 직후 이전 페이지: 새로 받을 때까지 공개 전으로 두고, 새 페이지면 연다", pageClock([ours], OPENS - 60, (OPENS + 5) * 1000) === (OPENS - 60) * 1000 && nextOpening([ours], pageClock([ours], OPENS - 60, (OPENS + 5) * 1000))?.opensAt === OPENS && pageClock([ours], OPENS + 1, (OPENS + 5) * 1000) === (OPENS + 5) * 1000 && pageClock([ours], OPENS - 60, (OPENS - 5) * 1000) === (OPENS - 5) * 1000);
ok("다시 불러오기: 여는 시각에 한 번, 그 뒤 8초마다, 여섯 번까지", reopenDelay(OPENS, 0, (OPENS - 10) * 1000) === 11_000 && reopenDelay(OPENS, 0, (OPENS + 10) * 1000) === 1_000 && reopenDelay(OPENS, 1, (OPENS + 10) * 1000) === 8_000 && reopenDelay(OPENS, 6, (OPENS + 10) * 1000) === null && reopenDelay(OPENS, 0, (OPENS - 30 * 86_400) * 1000) === null);
ok("정적 페이지는 여는 시각에 맞춰 만료되고, 만드는 사이에 열렸으면 바로 다시 만든다", pageRevalidate([ours], OPENS - 12, (OPENS - 12) * 1000) === 12 && pageRevalidate([ours], OPENS - 500, (OPENS - 500) * 1000) === 30 && pageRevalidate([ours], OPENS + 1, (OPENS + 1) * 1000) === 30 && pageRevalidate([ours], OPENS - 2, (OPENS + 4) * 1000) === 1 && pageRevalidate([], OPENS) === 30);
ok("보는 사람의 시계가 느려도 서버가 연 미션은 보인다", nextOpening([ours], pageClock([ours], OPENS + 5, (OPENS - 300) * 1000)) === null);
ok("날짜 표기: 한국 시간 · 한국어와 영어", kstDateLabel(OPENS, "ko", true) === "1월 6일(수) 10시" && kstDateLabel(OPENS, "en", true) === "Wed, Jan 6, 10:00" && kstDateLabel(CLOSES, "ko") === "1월 19일(화)" && kstDateLabel(CLOSES, "en") === "Tue, Jan 19" && kstDateLabel(OPENS + 1800, "ko", true) === "1월 6일(수) 10시 30분");

if (fail) {
  console.log(`\n✗ ${fail}건 실패`);
  process.exit(1);
}
console.log("\n✓ Cashback Bake 설정 전부 통과");
