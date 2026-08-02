import {useEffect, useRef, useState} from "react";
import {cx} from "../ui";

/**
 * 인과 사슬 (UX.md §4.2) — 랜딩에서 가장 중요한 섹션.
 *
 * 사슬이 위에서 아래로 순차 등장한 뒤, ✂️ 마커가 최상단에 꽂히고
 * 하위 단계 전체가 흐려진다. "사기는 원인이 아니라 결과다"를 시각으로 증명한다.
 */

/* 사슬은 한 호흡으로 읽혀야 한다. 어미를 `-다`로 통일한다 —
   섞어 쓰면 단계마다 읽는 리듬이 끊긴다 */
const LINKS = [
  {text: "국경을 넘으면 소송이 안 된다", note: "이겨도 실익이 없다"},
  {text: "서로를 못 믿는다", note: "브랜드: 선금 보냈는데 게시 안 하면? / 크리에이터: 일했는데 대금 안 주면?"},
  {text: "성과로 계약할 수 없다", note: "성과를 누가 판정하나. 판정해도 안 주면?"},
  {text: "선불로 정해진 돈만 주고받는다", note: "인스타·틱톡은 대부분 선불"},
  {text: "가격이 팔로워 수로 정해진다", note: null},
  {text: "가짜 팔로워가 돈이 된다", note: "전체 팔로워의 37.2%가 가짜"},
  {text: "연 $48억이 증발한다", note: "2019년 $13억 → +269%", terminal: true},
];

export default function StepChain() {
  const ref = useRef<HTMLDivElement>(null);
  const [revealed, setRevealed] = useState(0);
  const [cut, setCut] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion) {
      setRevealed(LINKS.length);
      setCut(true);
      return;
    }

    const timers: ReturnType<typeof setTimeout>[] = [];
    const run = () => {
      LINKS.forEach((_, i) => timers.push(setTimeout(() => setRevealed(i + 1), 220 * i)));
      timers.push(setTimeout(() => setCut(true), 220 * LINKS.length + 700));
    };

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        clearTimeout(fallback);
        run();
      },
      {threshold: 0.25},
    );
    observer.observe(node);

    /**
     * 관찰자가 끝내 발화하지 않아도 본문은 보여야 한다.
     * 애니메이션이 실패했다고 내용이 사라지면 안 된다.
     */
    const fallback = setTimeout(() => {
      observer.disconnect();
      run();
    }, 2000);
    timers.push(fallback);
    return () => {
      observer.disconnect();
      timers.forEach(clearTimeout);
    };
  }, []);

  return (
    <div ref={ref} className="relative">
      {/* 세로 사슬 축 */}
      <div className="absolute top-2 bottom-8 left-[15px] w-px bg-line md:left-[19px]" aria-hidden />

      <ol className="space-y-3">
        {LINKS.map((link, i) => {
          const shown = i < revealed;
          const dimmed = cut && i > 0;
          return (
            <li key={link.text}>
              {/* 절단 지점 — 1번과 2번 사이를 끊으면 아래가 전부 무너진다 */}
              {i === 1 ? (
                <div
                  className={cx(
                    "relative z-10 mb-3 flex items-center gap-2 transition-all duration-500",
                    cut ? "translate-x-0 opacity-100" : "-translate-x-3 opacity-0",
                  )}
                >
                  <span className="grid size-8 place-items-center rounded-full border border-tide bg-ink text-sm md:size-10">
                    ✂️
                  </span>
                  <span className="rounded-full border border-tide/40 bg-tide/12 px-2.5 py-1 text-[11px] font-semibold text-tide">
                    NARU가 끊는 지점 · 이행 보증
                  </span>
                </div>
              ) : null}
              <div
                className={cx(
                  "relative flex gap-4 transition-all duration-500",
                  shown ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0",
                  dimmed && "opacity-30 saturate-0",
                )}
              >
              <span
                className={cx(
                  "relative z-10 mt-1 grid size-8 shrink-0 place-items-center rounded-full border text-[11px] font-bold md:size-10 md:text-xs",
                  link.terminal
                    ? "border-alert/50 bg-alert/12 text-alert"
                    : "border-line bg-surface text-dim",
                )}
              >
                {i + 1}
              </span>
              <div className="min-w-0 pb-1">
                <p
                  className={cx(
                    "text-[15px] leading-snug font-semibold md:text-base",
                    link.terminal ? "text-alert" : "text-fg",
                  )}
                >
                  {link.text}
                </p>
                  {link.note ? <p className="mt-1 text-[13px] leading-relaxed text-dim">{link.note}</p> : null}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
