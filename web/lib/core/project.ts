/**
 * 프로젝트 — 캠페인(시즌)들을 묶는 단위 (PROJECT-PAGES.md §2).
 *
 * 광고주는 지금까지 지갑 주소였고, 이름은 캠페인 메타마다 따로 적는 자유 문자열이었다.
 * 그래서 같은 이름을 남이 쓸 수 있었다 (USECASES.md F10). 프로젝트는 **우리 어테스터가
 * 발급하는 레코드**다 — slug 가 겹치지 않는지는 한 곳에서 정해야 하기 때문이다.
 * 소유는 공식 X 계정으로 증명한다 (`pages/api/project.ts`).
 *
 * 이 파일은 브라우저와 서버가 같이 쓴다. 체인에 닿는 것은 `lib/chain/project.ts` ·
 * `lib/server/project.ts` 에 있다.
 */

import {PARTNER_PAGES} from "./partnerPages";

export interface ProjectLinks {
  /** ⚠️ 링크로 쓰기 전에 `safeHttpUrl` 을 통과시킨다 — 소유자가 적은 문자열이다 */
  site?: string;
  /** `t.me/…` 주소. 텔레그램 미션(M4)에서 그룹 주소로도 쓴다 */
  telegram?: string;
}

/** 체인에 실리는 모양. 필드를 늘려도 스키마를 다시 등록하지 않게 JSON 한 칸에 담는다 */
export interface ProjectRecord {
  v: 1;
  slug: string;
  name: string;
  about: string;
  /** 비어 있으면 화면이 공식 X 프로필 이미지를 쓴다 */
  logo?: string;
  links: ProjectLinks;
  /** 공식 X 핸들 (@ 없이). 소유 증명에 쓴 계정이다 */
  xHandle: string;
  /** 공식 X 의 불변 식별자. 핸들이 바뀌어도 같은 계정을 가리킨다 */
  xAuthorId: string;
}

/** 체인에서 읽어 정리한 프로젝트 */
export interface Project extends ProjectRecord {
  owner: string;
  /** 가장 최근에 반영된 레코드 */
  uid: string;
  updatedAt: number;
}

/**
 * 소유 지갑을 옮긴 프로젝트의 **예전 광고주 주소** (소문자). 이 주소로 연 캠페인도 그 프로젝트의 시즌으로 센다.
 *
 * 캠페인 광고주는 캠페인을 만든 주소다(v2 2.2.0 부터 owner 가 `migrateBrand` 로만 옮길 수 있다). 소유 지갑을 옮기면
 * 예전 캠페인이 프로젝트에서 빠진다. 목록에만 쓴다 — 프로젝트 수정 권한(`pages/[slug]` 편집 · `/api/project` ·
 * 관리 화면 지갑 검사)은 지금 소유 지갑 하나뿐이다.
 *
 * naru: 2026-11-10 저장소에 노출됐던 배포 키 `0x0E26…f4a1` 에서 프로젝트 지갑 `0x2736…Cd7d` 로 옮겼다(DEPLOY.md §키).
 * 2026-12-01 `0x0E26` 의 v2 캠페인 11개(#1000000~4 · #1000020~25)를 `migrateBrand` 로 새 광고주 `0xaCAc…dCF2` 에 넘겼다.
 * `0x0E26` 은 v1 캠페인 목록 때문에 남겨 둔다.
 */
const PROJECT_LEGACY_BRANDS: Record<string, readonly string[]> = {
  naru: ["0xacac15ce971d48012c26acbdf2ae62dd8446dcf2", "0x0e260345baacf04437775dd407dd63e05772f4a1"],
};

/** 이 프로젝트의 캠페인으로 칠 광고주 주소들 (소문자, 소유 지갑이 먼저) */
export function projectBrands(project: Pick<Project, "slug" | "owner">): string[] {
  const owner = project.owner.toLowerCase();
  return [owner, ...(PROJECT_LEGACY_BRANDS[project.slug] ?? []).filter((a) => a !== owner)];
}

/** 캠페인 광고주가 이 프로젝트의 것인가 */
export function isProjectBrand(project: Pick<Project, "slug" | "owner">, brand: string | null | undefined): boolean {
  return !!brand && projectBrands(project).includes(brand.toLowerCase());
}

export const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])$/;

/**
 * 최상위 경로와 겹치거나 겹칠 이름. `narupay.com/[slug]` 가 이것들을 가리면 안 된다.
 * `pages/` 에 최상위 경로를 새로 만들면 **여기에도 넣는다.**
 * `naru` 는 우리 프로젝트용이다 — 운영 도구(`tools/issueProject.mts`)만 발급한다.
 */
export const RESERVED_SLUGS: ReadonlySet<string> = new Set([
  /* pages/ 최상위 */
  "app", "me", "docs", "brand", "influencer", "intro-video", "onboarding", "signup", "start", "demo",
  /* next.config.js 리다이렉트 — 페이지보다 먼저 걸려 그 slug 의 페이지가 영영 안 열린다 */
  "tour", "demo-video", "team", "deck", "deack", "tech-docs",
  /* Next 특수 경로 */
  "api", "ko", "en", "_next", "static", "public", "404", "500", "index", "_error", "_app", "_document",
  /* 앞으로 쓸 자리 */
  "admin", "p", "c", "campaign", "campaigns", "project", "projects", "login", "logout", "settings",
  /* 우리 · 체인 이름과 헷갈리는 것 — 사칭 자리를 남기지 않는다 */
  "naru", "narupay", "naru-official", "naru-pay", "giwa", "upbit",
  "favicon.ico", "robots.txt", "sitemap.xml",
  /* 체인 레코드 없이 화면만 나눈 파트너 페이지 — 남이 같은 slug 를 등록하면 그 파트너 미션이 어디에도 안 선다 */
  ...PARTNER_PAGES.map((p) => p.slug),
  "cashbackbake",
]);

/**
 * API 가 발급하는 slug 는 **공식 X 핸들에서 나온다** (2026-10-05 코드 리뷰 H3).
 *
 * 아무 slug 나 받으면 X 계정 하나만 있으면 `kachi` · `bitbake` 를 선점하고 그 이름을 쓸 수 있다.
 * X 핸들은 계정 하나에만 있으므로, slug 를 핸들에서 만들면 선점이 곧 그 X 계정의 소유다.
 * 다른 slug 가 필요하면 운영 도구가 확인하고 발급한다 (`tools/issueProject.mts`).
 *
 * 핸들 문자(`_`)는 slug 에 없어서 `-` 로 바꾼다. 3자 미만이면 null — 운영 도구로.
 */
export function slugForXHandle(handle: string): string | null {
  const slug = handle.replace(/^@/, "").toLowerCase().replace(/_/g, "-").replace(/^-+|-+$/g, "").replace(/-{2,}/g, "-");
  return SLUG_RE.test(slug) ? slug : null;
}

export type SlugProblem = "format" | "reserved";

export function slugProblem(slug: string, opts: {allowReserved?: boolean} = {}): SlugProblem | null {
  if (!SLUG_RE.test(slug)) return "format";
  if (!opts.allowReserved && RESERVED_SLUGS.has(slug)) return "reserved";
  return null;
}

export const PROJECT_LIMITS = {name: 40, about: 160, url: 200};
const LIMITS = PROJECT_LIMITS;
const TELEGRAM_RE = /^https:\/\/t\.me\/[A-Za-z0-9_+/-]+$/;

/**
 * 칸 하나의 문제 — 편집 화면이 저장 전에 그 칸을 빨갛게 한다 (SCREENS-PROJECT.md §2.7).
 * 서버(`projectProblem`)와 같은 규칙이고 같은 코드를 돌려준다 — 화면이 `errors.project_<코드>` 로 옮긴다.
 * 빈 주소는 "그 링크를 지운다" 라 문제가 아니다.
 */
export function projectFieldProblem(field: "name" | "about" | "logo" | "site" | "telegram", value: string): string | null {
  const v = value.trim();
  if (field === "name") return !v || v.length > LIMITS.name ? "name" : null;
  if (field === "about") return v.length > LIMITS.about ? "about" : null;
  if (!v) return null;
  if (v.length > LIMITS.url || !/^https:\/\//.test(v)) return "url";
  if (field === "telegram" && !TELEGRAM_RE.test(v)) return "telegram";
  return null;
}

/** 발급 전에 막을 것. 문장이 아니라 코드를 돌려준다 — 화면이 사전으로 옮긴다 */
export function projectProblem(r: ProjectRecord, opts: {allowReserved?: boolean} = {}): string | null {
  if (r.v !== 1) return "version";
  const slug = slugProblem(r.slug, opts);
  if (slug) return `slug_${slug}`;
  if (!r.name.trim() || r.name.length > LIMITS.name) return "name";
  if (r.about.length > LIMITS.about) return "about";
  if (!/^[A-Za-z0-9_]{1,15}$/.test(r.xHandle)) return "x_handle";
  if (!/^\d+$/.test(r.xAuthorId)) return "x_author_id";
  for (const url of [r.logo, r.links.site, r.links.telegram]) {
    if (url !== undefined && (url.length > LIMITS.url || !/^https:\/\//.test(url))) return "url";
  }
  if (r.links.telegram !== undefined && !TELEGRAM_RE.test(r.links.telegram)) return "telegram";
  return null;
}

/** 레코드 한 건 (체인 순서대로) */
export interface ProjectEntry {
  uid: string;
  owner: string;
  time: number;
  record: ProjectRecord;
  /** 철회됐는가. 철회된 레코드도 넘긴다 — 그 소유자의 이전 레코드까지 놓게 하는 근거다 */
  revoked?: boolean;
}

/**
 * 체인의 레코드들(오래된 것부터) → slug 별 현재 프로젝트.
 *
 * - **첫 소유자가 이긴다.** 같은 slug 를 다른 지갑이 나중에 받으면 무시한다.
 *   서버가 발급 전에 막지만, 발급 경로가 하나가 아닐 수 있어(운영 도구) 읽는 쪽도 지킨다
 * - 같은 소유자의 나중 레코드는 앞 것을 덮는다 (수정)
 * - 공식 X 하나는 프로젝트 하나에만 — 다른 slug 가 먼저 쓴 X 로 만든 레코드는 무시한다
 * - **철회는 그 소유자가 그 slug 를 놓는 것이다.** 수정이 레코드를 하나씩 더 쌓으므로,
 *   마지막 것만 철회하면 앞 레코드가 되살아났다 (코드 리뷰 H1). 그래서 어떤 레코드가
 *   철회되면 그 소유자의 그 slug 레코드 중 **그보다 앞선 것도 전부** 무효다
 */
export function resolveProjects(entries: ProjectEntry[]): Map<string, Project> {
  /* (slug, 소유자) → 이 시각까지의 레코드는 놓았다 */
  const releasedUntil = new Map<string, number>();
  const key = (slug: string, owner: string) => `${slug}|${owner.toLowerCase()}`;
  for (const e of entries) {
    if (!e.revoked || typeof e.record?.slug !== "string") continue;
    const k = key(e.record.slug, e.owner);
    releasedUntil.set(k, Math.max(releasedUntil.get(k) ?? 0, e.time));
  }

  const out = new Map<string, Project>();
  const xOwner = new Map<string, string>();
  for (const e of entries) {
    if (e.revoked) continue;
    const r = e.record;
    /* 모양이 틀린 레코드 하나가 전체 읽기를 죽이면 안 된다 — 그 하나만 버린다 */
    try {
      if (projectProblem(r, {allowReserved: true})) continue;
    } catch {
      continue;
    }
    if (e.time <= (releasedUntil.get(key(r.slug, e.owner)) ?? -1)) continue;
    const prev = out.get(r.slug);
    if (prev && prev.owner.toLowerCase() !== e.owner.toLowerCase()) continue;
    const xSlug = xOwner.get(r.xAuthorId);
    if (xSlug && xSlug !== r.slug) continue;
    /* 수정으로 X 를 바꾸면 옛 X 는 풀린다 */
    if (prev && prev.xAuthorId !== r.xAuthorId) xOwner.delete(prev.xAuthorId);
    xOwner.set(r.xAuthorId, r.slug);
    out.set(r.slug, {...r, owner: e.owner, uid: e.uid, updatedAt: e.time});
  }
  return out;
}

/** 소유자가 바꿀 수 있는 칸이 같은가 — 같으면 다시 발급하지 않는다 (가스) */
export function sameRecord(a: ProjectRecord, b: ProjectRecord): boolean {
  const pick = (r: ProjectRecord) =>
    JSON.stringify([r.slug, r.name, r.about, r.logo ?? "", r.links.site ?? "", r.links.telegram ?? "", r.xHandle, r.xAuthorId]);
  return pick(a) === pick(b);
}
