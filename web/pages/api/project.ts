import type {NextApiRequest, NextApiResponse} from "next";
import type {Address} from "viem";
import {isAddress} from "@/lib/chain";
import {projectProblem, sameRecord, slugForXHandle, type ProjectLinks, type ProjectRecord} from "@/lib/core/project";
import {findIdentities} from "@/lib/server/identity";
import {authorIdOwner} from "@/lib/server/identityIndex";
import {withLocks} from "@/lib/server/locks";
import {issueProject, projectsWritable, readProjects} from "@/lib/server/project";
import {requireSession} from "@/lib/server/session";

/**
 * 프로젝트 만들기 · 고치기 — `POST /api/project` (PROJECT-PAGES.md §2.2).
 *
 * 소유 증명은 **공식 X 계정**이다. 세션 지갑에 X 신원이 체인에 있어야 하고(크리에이터 X
 * 연결과 같은 경로 · `/api/session/link`), 그 X 가 **지금도** 이 지갑 것이어야 한다.
 *
 * - **slug 는 X 핸들에서 나온다** (`slugForXHandle`). 아무 slug 나 받으면 X 계정 하나로
 *   `kachi` 를 선점하고 그 이름을 쓸 수 있었다 (코드 리뷰 H3). 다른 slug 는 운영 도구로
 * - 같은 slug 를 **다른 지갑**이 청하면 거절한다 (첫 소유자가 이긴다)
 * - 수정은 레코드에 이미 있는 X 를 유지한다. 지갑에 X 를 새로 묶었다고 공식 X 가 바뀌지 않는다
 * - 바뀐 게 없으면 발급하지 않는다. 발급은 어테스터 가스다 — 같은 요청을 되풀이해 지급용
 *   가스를 말릴 수 있었다 (코드 리뷰 H2). 지갑당 한 번 발급하면 잠시 쉰다
 *
 * ⚠️ 중복 검사는 fail-closed 다 — 못 읽으면 거절한다. 잘못 발급하면 되돌릴 경로가 철회뿐이다.
 */

interface Body {
  name?: unknown;
  about?: unknown;
  logo?: unknown;
  links?: unknown;
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const optUrl = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);

/** 지갑별 마지막 발급 시각. 프로세스 메모리라 재시작하면 풀린다 — 가스를 지키는 문턱이지 장부가 아니다 */
const lastIssued = new Map<string, number>();
const COOLDOWN_MS = 60_000;

type Outcome =
  | {status: "created" | "updated"; slug: string; uid: string}
  | {status: "unchanged"; slug: string}
  | {status: "unreadable" | "taken" | "not_owner" | "cooldown" | "failed"; code: string};

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method === "GET") return mine(req, res);
  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({error: "GET, POST only"});
  }
  const session = requireSession(req, res);
  if (!session) return;
  if (!projectsWritable()) return res.status(200).json({status: "disabled", code: "attestor_disabled"});

  const owner = session.address;
  if (!owner || !isAddress(owner)) {
    return res.status(400).json({error: "no wallet in session", code: "no_session_address"});
  }

  const body = (req.body ?? {}) as Body;
  const links = (body.links && typeof body.links === "object" ? body.links : {}) as Record<string, unknown>;

  /* 공식 X 는 본문에서 받지 않는다 — 체인 신원에서 꺼낸다. 받으면 남의 X 를 적어 낸다 */
  const lookup = await findIdentities(owner as Address);
  if (lookup.status === "unreadable") return res.status(200).json({status: "unreadable", code: "identity_unreadable"});
  const linkedX = lookup.identities.filter((i) => i.platform.toLowerCase() === "x").at(-1);

  const outcome: Outcome = await withLocks([`project:owner:${owner.toLowerCase()}`], async (): Promise<Outcome> => {
    const read = await readProjects({fresh: true});
    if (read.status !== "ok") return {status: "unreadable", code: "project_unreadable"};
    const mine = [...read.projects.values()].find((p) => p.owner.toLowerCase() === owner.toLowerCase());

    /* 수정이면 레코드의 X 를, 새로 만들면 지갑에 묶인 X 를 쓴다 */
    const x = mine
      ? {handle: mine.xHandle, authorId: mine.xAuthorId}
      : linkedX?.authorId
        ? {handle: linkedX.handle.replace(/^@/, ""), authorId: linkedX.authorId}
        : null;
    /* 옛 X 신원(불변 식별자 없음)으로는 만들지 않는다. 핸들은 바뀌고 남이 가져간다 */
    if (!x) return {status: "not_owner", code: "project_needs_x"};

    /*
     * 그 X 가 **지금도** 이 지갑 것인가. 중복 거절(`handle_taken`)이 생기기 전에 묶인 것은
     * 같은 X 가 두 지갑에 있을 수 있다 — 지급 경로(`payout.ts`)가 같은 이유로 다시 묻는다.
     */
    const xOwner = await authorIdOwner("X", x.authorId);
    if (xOwner.status !== "ok") return {status: "unreadable", code: "identity_unreadable"};
    if (!xOwner.owner || xOwner.owner.toLowerCase() !== owner.toLowerCase()) {
      return {status: "not_owner", code: "project_x_not_yours"};
    }

    const slug = mine?.slug ?? slugForXHandle(x.handle);
    if (!slug) return {status: "not_owner", code: "project_slug_from_x"};
    const record: ProjectRecord = {
      v: 1,
      slug,
      name: str(body.name),
      about: str(body.about),
      logo: optUrl(body.logo),
      links: {site: optUrl(links.site), telegram: optUrl(links.telegram)} satisfies ProjectLinks,
      xHandle: x.handle,
      xAuthorId: x.authorId,
    };
    const problem = projectProblem(record);
    if (problem) return {status: "failed", code: `project_${problem}`};

    const taken = read.projects.get(slug);
    if (taken && taken.owner.toLowerCase() !== owner.toLowerCase()) return {status: "taken", code: "project_slug_taken"};
    const xUsed = [...read.projects.values()].find((p) => p.xAuthorId === x.authorId && p.slug !== slug);
    if (xUsed) return {status: "taken", code: "project_x_taken"};
    if (taken && sameRecord(taken, record)) return {status: "unchanged", slug};

    const last = lastIssued.get(owner.toLowerCase()) ?? 0;
    if (Date.now() - last < COOLDOWN_MS) return {status: "cooldown", code: "project_cooldown"};
    lastIssued.set(owner.toLowerCase(), Date.now());

    const uid = await issueProject(owner as Address, record);
    return {status: taken ? "updated" : "created", slug, uid};
  }).catch((err: Error) => {
    /* 원문은 서버 로그에만. viem 메시지에는 RPC 주소와 요청 본문이 실린다 */
    console.error("[api/project] issue failed:", err.message);
    return {status: "failed", code: "project_failed"} as const;
  });

  if (outcome.status === "created" || outcome.status === "updated") {
    /* 전에 404 로 굳은 페이지가 있으면 지금 바로 다시 만든다. 실패해도 다음 갱신(60초)에 뜬다 */
    for (const path of [`/${outcome.slug}`, `/ko/${outcome.slug}`]) {
      await res.revalidate(path).catch(() => {});
    }
  }
  return res.status(200).json(outcome);
}

/**
 * 로그인한 지갑의 프로젝트 — `GET /api/project`. 만들기 · 관리 화면이 쓴다.
 * 프로젝트를 만들 수 있는지(체인에 X 신원이 있는지)도 같이 알려 준다.
 */
async function mine(req: NextApiRequest, res: NextApiResponse) {
  const session = requireSession(req, res);
  if (!session) return;
  const owner = session.address;
  if (!owner || !isAddress(owner)) return res.status(200).json({project: null, x: null});
  const [read, lookup] = await Promise.all([readProjects({allowStale: true}), findIdentities(owner as Address)]);
  if (read.status !== "ok" || lookup.status !== "ok") return res.status(200).json({status: "unreadable", code: "project_unreadable"});
  const project = [...read.projects.values()].find((p) => p.owner.toLowerCase() === owner.toLowerCase()) ?? null;
  const x = lookup.identities.filter((i) => i.platform.toLowerCase() === "x").at(-1);
  return res.status(200).json({
    project,
    /* 새로 만들 때 쓰일 X 와 그 X 에서 나올 slug. 옛 신원(불변 식별자 없음)은 못 쓴다 */
    x: x?.authorId ? {handle: x.handle.replace(/^@/, ""), slug: slugForXHandle(x.handle)} : null,
  });
}
