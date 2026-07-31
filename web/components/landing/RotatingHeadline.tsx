import {useEffect, useState} from "react";
import {cx} from "@/components/ui";

/**
 * 히어로 문구 타이핑 — 한 글자씩 써졌다가 지워지고, 다음 문장이 써진다.
 *
 * 규칙 네 가지.
 *  ① 자리를 흔들지 않는다. 가장 긴 문장을 투명하게 깔아 두고 그 격자칸 위에 타이핑한다.
 *     글자가 지워져 한 줄이 돼도 아래 본문이 따라 올라오지 않는다.
 *  ② 서버가 그린 첫 화면은 이미 완성된 문장이다. 빈 제목이 깜빡였다가 채워지지 않는다.
 *  ③ 스크린리더에는 첫 문장만 h1으로 읽힌다. 제목이 글자 단위로 갱신되며 다시 읽히면
 *     그건 기능이 아니라 사고다.
 *  ④ reduced-motion이면 타이핑도 커서도 없다. 첫 문장만 세워 둔다.
 */

export interface Phrase {
  /** 윗줄 — 조건 */
  top: string;
  /** 아랫줄 — 결론. 크게 남는 말 */
  bottom: string;
}

/** 다 쓰고 나서 머무는 시간 — 읽을 시간을 주는 구간이다 */
const HOLD_MS = 2400;
/** 지우고 나서 다음 문장을 시작하기 전 정지 */
const GAP_MS = 450;
const TYPE_MS = 62;
const DEL_MS = 26;

const text = (p: Phrase) => `${p.top}\n${p.bottom}`;

type Phase = "hold" | "deleting" | "typing";

export default function RotatingHeadline({
  phrases,
  className,
}: {
  phrases: Phrase[];
  className?: string;
}) {
  const [index, setIndex] = useState(0);
  const [typed, setTyped] = useState(() => text(phrases[0]));
  const [phase, setPhase] = useState<Phase>("hold");
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (phrases.length < 2) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setRunning(true);
  }, [phrases.length]);

  useEffect(() => {
    if (!running) return;
    const target = text(phrases[index]);

    if (phase === "hold") {
      const t = setTimeout(() => setPhase("deleting"), HOLD_MS);
      return () => clearTimeout(t);
    }

    if (phase === "deleting") {
      if (typed.length === 0) {
        const t = setTimeout(() => {
          setIndex((n) => (n + 1) % phrases.length);
          setPhase("typing");
        }, GAP_MS);
        return () => clearTimeout(t);
      }
      const t = setTimeout(() => setTyped((s) => s.slice(0, -1)), DEL_MS);
      return () => clearTimeout(t);
    }

    if (typed === target) {
      setPhase("hold");
      return;
    }
    const t = setTimeout(() => setTyped(target.slice(0, typed.length + 1)), TYPE_MS);
    return () => clearTimeout(t);
  }, [running, phase, typed, index, phrases]);

  /** 높이를 잡아주는 유령 문장 — 가장 긴 것으로 고른다 */
  const sizer = phrases.reduce((a, b) => (text(b).length > text(a).length ? b : a), phrases[0]);

  return (
    <h1 className={cx("grid", className)}>
      <span aria-hidden className="col-start-1 row-start-1 whitespace-pre-line opacity-0">
        {text(sizer)}
      </span>

      {/* 읽히는 건 이 한 문장뿐이다 */}
      <span className="sr-only">{`${phrases[0].top} ${phrases[0].bottom}`}</span>

      <span aria-hidden className="col-start-1 row-start-1 whitespace-pre-line">
        {typed}
        {running ? (
          <span className="caret ml-[0.06em] inline-block h-[0.72em] w-[0.055em] translate-y-[0.02em] bg-tide align-middle" />
        ) : null}
      </span>
    </h1>
  );
}
