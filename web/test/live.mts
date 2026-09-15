/**
 * 실제 네트워크를 타는 확인 — **CI 에서 돌지 않는다.**
 *
 *   pnpm check:live
 *
 * `pnpm check` 는 고정본만 본다. 여기는 매체가 지금 이 호스트에서 실제로 읽히는지
 * 를 본다. **배포 호스트에서 한 번 돌려 보고 매체를 켠다.**
 *
 * ⚠️ TikTok·네이버는 IP 를 탄다. 개발 기계(국내 가정용 IP)에서 재 본 결과가
 * 배포 서버(데이터센터 IP)에서도 같으리라는 보장이 없다 — TikTok 은 일반 프로필
 * 페이지가 가정용 IP 에서도 이미 WAF 뒤에 있다. 여기서 막히면 그 매체는 켜지
 * 않는다. 못 읽는 매체를 켜 두면 크리에이터가 일하고도 못 받는다.
 *
 * ⚠️ 남의 계정·남의 글을 읽는다. 값이 바뀌면 이 파일도 같이 고친다 — 실패했다고
 * 매체가 죽었다고 단정하지 말 것.
 */
let fail = 0;
const ok = (label: string, cond: boolean, extra = "") => {
  console.log(`  ${cond ? "✓" : "✗"} ${label}${extra ? "  " + extra : ""}`);
  if (!cond) fail++;
};

const {ADAPTERS} = await import("../lib/observe/index.js");

interface Probe {
  platform: string;
  /** 살아 있는 게시물 주소 */
  post: string;
  /** 살아 있는 계정 */
  handle: string;
  /** 없는 게시물 — `deleted` 로 나와야 한다 */
  gone?: string;
}

const PROBES: Probe[] = [
  {platform: "x", post: "https://x.com/jack/status/20", handle: "jack"},
  {platform: "telegram", post: "https://t.me/durov/545", handle: "telegram", gone: "telegram/999999999"},
  {platform: "farcaster", post: "https://farcaster.xyz/dwr.eth/0xe1129b4d", handle: "dwr.eth"},
  {
    platform: "naver",
    post: "https://m.blog.naver.com/blogpeople/224403581125",
    handle: "blogpeople",
    gone: "blogpeople/999999999999",
  },
  {
    platform: "tiktok",
    post: "https://www.tiktok.com/@duolingo/video/7681777035215211789",
    handle: "github",
    gone: "1111111111111111111",
  },
];

for (const probe of PROBES) {
  const adapter = ADAPTERS.find((a: any) => a.platform === probe.platform);
  if (!adapter) {
    ok(`${probe.platform}: 어댑터가 없다`, false);
    continue;
  }
  console.log(`\n${probe.platform} (${adapter.onchain})`);

  const parsed: any = adapter.parseRef(probe.post);
  ok("주소를 읽는다", parsed.ok, parsed.ok ? parsed.ref : parsed.code);
  if (parsed.ok) {
    const seen: any = await adapter.observePost(parsed.ref);
    ok("게시물 관측", seen.status === "ok", seen.status === "ok" ? seen.observation.authorHandle : seen.reason);
    if (seen.status === "ok") {
      ok("본문이 비어 있지 않다", seen.observation.text.trim().length > 0);
      ok("작성자 핸들이 있다", !!seen.observation.authorHandle);
    }
  }

  const profile: any = await adapter.observeProfile(probe.handle);
  ok(
    "계정 관측",
    profile.status === "ok",
    profile.status === "ok"
      ? `팔로워 ${profile.profile.followers.toLocaleString("en-US")} (눈금 ${profile.profile.resolution})`
      : (profile.reason ?? profile.status),
  );

  if (probe.gone) {
    const gone: any = await adapter.observePost(probe.gone);
    /* ⚠️ 없는 글이 `unavailable` 로 나오는 건 실패가 아니다. 관측 실패와 삭제를
       합치지 않는 게 원칙이라, 확신이 없으면 `unavailable` 이 맞는 답이다 */
    ok("없는 글을 정상으로 읽지 않는다", gone.status !== "ok", gone.status);
  }
}

console.log(fail === 0 ? "\n전부 통과" : `\n실패 ${fail}건 — 실패한 매체는 켜지 않는다`);
process.exit(fail === 0 ? 0 : 1);
