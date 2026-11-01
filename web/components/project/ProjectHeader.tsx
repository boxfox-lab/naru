import Link from "next/link";
import {useRouter} from "next/router";
import {useState} from "react";
import {cx} from "@/components/ui";
import {GIWA_SEPOLIA} from "@/lib/chain";
import {useApp} from "@/lib/core/store";
import {loginWithWalletFlow} from "@/lib/identity/creatorSession";
import {useT} from "@/lib/i18n";
import type {Viewer} from "./MissionModal";
import {NaruMark} from "@/components/NaruMark";

/**
 * 프로젝트 페이지 전용 헤더 (🖥 대시보드 v2 시안 Header).
 *
 * 공유 `components/Header` 는 랜딩 마케팅 내비(크리에이터·광고주·소개영상)에 지갑·로케일·모바일
 * 메뉴까지 얹은 전역 크롬이다. 프로젝트 페이지 시안은 미션·순위·가이드 세 줄에 중성 헤더라, 공유
 * 헤더를 건드려 다른 페이지를 흔들지 않고 이 페이지에서만 쓰는 헤더를 따로 둔다.
 *
 * `.amber` 로 감싸 중립색을 중성 회색으로 맞춘다 — 강조(활성 밑줄·로그인)는 전역 `--color-acc*` 와
 * `--color-fg`(앰버 스코프의 #1b1b21)가 쓰인다. 랜딩 초록과 섞이지 않는다.
 */
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/** `hub` — NARU 자체 페이지(/naru)면 앰버 대신 NARU 테마 */
export function ProjectHeader({viewer, hub = false}: {viewer?: Viewer; hub?: boolean}) {
  const t = useT();
  const P = t.project.page;
  const router = useRouter();
  const {dispatch} = useApp();
  const [busy, setBusy] = useState(false);
  const session = viewer?.status?.session ?? null;
  const name = session ? (viewer?.xHandle ? `@${viewer.xHandle}` : short(session.address)) : null;

  const login = async () => {
    setBusy(true);
    const r = await loginWithWalletFlow();
    setBusy(false);
    /* 취소·실패는 조용히 둔다 — 자세한 흐름·오류는 아래 계정 카드(지갑 연결)가 띄운다 */
    if (!r.ok) return;
    dispatch({type: "LOGIN_WALLET", id: r.id, address: r.address});
    if (viewer) viewer.refresh();
    else void router.replace(router.asPath);
  };

  /* 순위 — 그 순간 보이는 순위 카드로 스크롤 (데스크톱은 오른쪽 열, 모바일은 아래) */
  const toRank = () => {
    const els = Array.from(document.querySelectorAll<HTMLElement>("[data-rank]"));
    const vis = els.find((el) => el.offsetParent !== null) ?? els[0];
    vis?.scrollIntoView({behavior: "smooth", block: "start"});
  };

  return (
    <header className={hub ? "amber naru-theme border-b border-line bg-surface" : "amber border-b border-line bg-surface"}>
      <div className="mx-auto flex h-16 max-w-[1180px] items-center justify-between px-5 sm:px-7">
        <div className="flex items-center gap-7">
          <Link href="/" className="inline-flex items-center gap-2">
            {/* NARU 확정 로고 — temaki:sailboat(CC0) 라임 · 딥그린 바탕 (naru-logo-decision) */}
            <span className="flex size-[26px] items-center justify-center rounded-[7px] bg-[#0d2818] text-[#c5ee8c]">
              <NaruMark className="size-[15px]" />
            </span>
            <span className="text-[17px] font-extrabold tracking-tight text-fg">NARU</span>
          </Link>
          <nav className="hidden items-center sm:flex">
            <span className="relative px-3 py-2 text-[14px] font-bold text-fg">
              {P.nav.missions}
              <span className="absolute inset-x-3 bottom-1 h-0.5 rounded bg-acc" />
            </span>
            <button onClick={toRank} className="px-3 py-2 text-[14px] font-medium text-muted hover:text-fg">
              {P.nav.rank}
            </button>
            <Link href="/intro-video" className="px-3 py-2 text-[14px] font-medium text-muted hover:text-fg">
              {P.nav.guide}
            </Link>
          </nav>
        </div>

        <div className="flex items-center gap-3">
          <span className="inline-flex h-8 items-center gap-2 rounded-full bg-surface-2 px-3 text-[12px] font-semibold text-muted">
            <span className="size-[7px] rounded-full bg-[#2fbf71]" />
            {GIWA_SEPOLIA.name}
          </span>
          {name ? (
            <span className="inline-flex h-9 items-center rounded-full bg-surface-2 px-3.5 font-mono text-[13px] font-bold text-fg">{name}</span>
          ) : (
            <button
              onClick={login}
              disabled={busy}
              className={cx("inline-flex h-9 items-center rounded-full bg-fg px-4 text-[13px] font-bold text-white", busy && "opacity-60")}
            >
              {busy ? P.signing : P.navLogin}
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
