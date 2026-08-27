import Link from "next/link";
import {useEffect, useMemo, useRef, useState} from "react";
import type {DocGroup} from "@/lib/docs/model";
import {useT} from "@/lib/i18n";
import LocaleSwitch from "@/components/LocaleSwitch";
import {cx} from "@/components/ui";

/**
 * 문서 껍데기 — 고정 사이드바 · 스크롤 스파이 · 상단 진행 막대.
 *
 * ⚠️ 활성 절을 스크롤 위치로 직접 계산하지 않고 `IntersectionObserver` 로 잡는다.
 *    `scroll` 이벤트로 매번 `getBoundingClientRect()` 를 돌리면 절이 늘어날수록
 *    스크롤이 끊긴다. 관찰자는 브라우저가 알아서 묶어 준다.
 *
 * ⚠️ 관찰 영역을 화면 위쪽 띠(`-10% 0px -70% 0px`)로 좁힌다. 안 좁히면 화면에
 *    두세 절이 동시에 들어와 사이드바 표시가 계속 튄다.
 */
/** 고정 헤더 높이(4rem). 앵커로 들어왔을 때 제목이 헤더에 가리지 않게 이만큼 뺀다 */
const HEADER_H = 64;

export default function DocsShell({groups, children}: {groups: DocGroup[]; children: React.ReactNode}) {
  const t = useT();
  const flat = useMemo(() => groups.flatMap((g) => g.sections), [groups]);
  const [active, setActive] = useState(flat[0]?.id ?? "");
  const [progress, setProgress] = useState(0);
  const [navOpen, setNavOpen] = useState(false);
  const navRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        /*
         * 띠에 걸친 것 중 **가장 아래**를 고른다. 위에서부터 고르면 앞 절의 꼬리가
         * 띠 상단을 조금 물고 있을 때 그쪽이 이겨서, 이미 다음 절을 읽고 있는데도
         * 사이드바가 앞 절에 머문다.
         */
        const hit = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.boundingClientRect.top - a.boundingClientRect.top)[0];
        if (hit) setActive(hit.target.id);
      },
      {rootMargin: "-10% 0px -70% 0px", threshold: 0},
    );
    for (const s of flat) {
      const el = document.getElementById(s.id);
      if (el) io.observe(el);
    }
    return () => io.disconnect();
  }, [flat]);

  /*
   * 주소에 앵커를 달고 들어온 경우 위치를 직접 맞춘다.
   *
   * ⚠️ 한 번만 맞추면 어긋난다. 웹폰트가 늦게 오면 그 뒤로 문단 높이가 바뀌어
   *    목표 절이 위아래로 밀린다. 그래서 **자리가 안정될 때까지 몇 번 다시 맞춘다.**
   * ⚠️ `scrollIntoView` 대신 `scrollTo({behavior:"instant"})` 를 쓴다.
   *    `html { scroll-behavior: smooth }` 가 걸려 있어 로드 직후의 부드러운 스크롤은
   *    브라우저의 스크롤 복원과 겹쳐 취소된다. 앵커로 들어온 사람에게 애니메이션은 지연이기도 하다.
   * ⚠️ 사용자가 스크롤을 시작하면 즉시 그만둔다 — 읽는 중에 화면이 튀면 안 된다.
   */
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (!id) return;
    let alive = true;
    const stop = () => {
      alive = false;
    };
    for (const ev of ["wheel", "touchstart", "keydown"] as const) {
      window.addEventListener(ev, stop, {passive: true, once: true});
    }
    const jump = () => {
      if (!alive) return;
      const el = document.getElementById(id);
      if (!el) return;
      const y = el.getBoundingClientRect().top + window.scrollY - HEADER_H;
      if (Math.abs(y - window.scrollY) > 2) {
        window.scrollTo({top: y, behavior: "instant" as ScrollBehavior});
      }
    };
    const timers = [0, 60, 180, 400, 700].map((ms) => window.setTimeout(jump, ms));
    void document.fonts?.ready.then(jump);
    return () => {
      alive = false;
      timers.forEach(window.clearTimeout);
      for (const ev of ["wheel", "touchstart", "keydown"] as const) {
        window.removeEventListener(ev, stop);
      }
    };
  }, []);

  /* 진행 막대. 문서가 길어 "얼마나 남았나"가 안 보이면 읽다 만다 */
  useEffect(() => {
    const onScroll = () => {
      const h = document.documentElement.scrollHeight - window.innerHeight;
      setProgress(h > 0 ? Math.min(1, window.scrollY / h) : 0);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, {passive: true});
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  /* 활성 항목이 사이드바 밖으로 밀려나면 따라 올린다 — 긴 목차에서 지금 어디인지 잃는다 */
  useEffect(() => {
    const el = navRef.current?.querySelector<HTMLElement>(`[data-nav="${active}"]`);
    el?.scrollIntoView({block: "nearest"});
  }, [active]);

  return (
    <div className="min-h-screen bg-ink">
      <div className="fixed inset-x-0 top-0 z-50 h-0.5 bg-transparent">
        <div className="h-full bg-lime-deep transition-[width] duration-150" style={{width: `${progress * 100}%`}} />
      </div>

      <header className="sticky top-0 z-40 border-b border-line bg-ink/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[1240px] items-center gap-4 px-5">
          <Link href="/" className="flex items-baseline gap-2">
            <span className="text-[17px] font-bold tracking-tight text-fg">NARU</span>
            <span className="text-[13px] font-medium text-dim">{t.docs.title}</span>
          </Link>
          <span className="rounded-md bg-surface-2 px-2 py-0.5 font-mono text-[11px] text-muted">
            {t.docs.version}
          </span>
          <div className="flex-1" />
          <LocaleSwitch />
          <Link href="/" className="hidden text-[14px] font-semibold text-muted transition-colors hover:text-fg sm:block">
            {t.docs.backToSite} →
          </Link>
          <button
            type="button"
            onClick={() => setNavOpen((v) => !v)}
            aria-expanded={navOpen}
            className="rounded-lg border border-line px-3 py-1.5 text-[13px] font-semibold text-muted lg:hidden"
          >
            {t.docs.onThisPage}
          </button>
        </div>
      </header>

      <div className="mx-auto flex max-w-[1240px] gap-10 px-5">
        <nav
          ref={navRef}
          className={cx(
            "shrink-0 lg:sticky lg:top-16 lg:block lg:max-h-[calc(100vh-4rem)] lg:w-[228px] lg:overflow-y-auto lg:py-10",
            navOpen ? "block w-full border-b border-line py-6" : "hidden",
          )}
        >
          {groups.map((g) => (
            <div key={g.label} className="mb-7">
              <div className="mb-2.5 font-mono text-[11px] tracking-[0.12em] text-dim uppercase">{g.label}</div>
              <ul className="space-y-0.5">
                {g.sections.map((s) => (
                  <li key={s.id}>
                    <a
                      href={`#${s.id}`}
                      data-nav={s.id}
                      onClick={() => setNavOpen(false)}
                      className={cx(
                        "block rounded-lg px-3 py-1.5 text-[14px] transition-colors",
                        active === s.id
                          ? "bg-surface-2 font-semibold text-fg"
                          : "text-muted hover:text-fg",
                      )}
                    >
                      {s.nav}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        <main className="min-w-0 flex-1 pt-10 pb-28">{children}</main>
      </div>
    </div>
  );
}
