import {useEffect, useLayoutEffect, useRef, useState} from "react";

/**
 * 숫자 롤링 — 첫 진입에서 0부터 굴러 올라간다.
 *
 * 서버가 그린 첫 화면에는 완성된 숫자가 들어 있다(JS가 없거나 느려도 값은 보인다).
 * 그리기 직전에 0으로 되돌린 뒤 굴리기 때문에 "완성값 → 0" 이 깜빡이지 않는다.
 *
 * **값이 바뀔 때는 0이 아니라 직전 값에서 출발한다.** 첫 진입과 갱신은 다른 사건이다.
 * `/me` 대금이 이 컴포넌트인데, 광고주가 지급을 누르면 크리에이터 화면의 잔액이
 * 278,000 → 0 → 428,000 으로 보였다. 잔액이 한 번 비었다가 채워지는 것처럼 읽힌다.
 * 하필 그 장면이 소개 영상의 핵심이다 (UX.md §3.3, 58–70초).
 */

/** SSR에서 useLayoutEffect는 경고를 낸다. 서버에서는 useEffect로 떨어뜨린다 */
const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export default function CountUp({
  value,
  /* 정수 자릿수 구분은 한국어·영어가 같다(콤마). 로케일을 넘길 이유가 없다 */
  format = (n) => n.toLocaleString("en-US"),
  duration = 1100,
  delay = 0,
  className,
}: {
  value: number;
  format?: (n: number) => string;
  duration?: number;
  /** 여러 숫자를 조금씩 어긋나게 굴리면 한꺼번에 튀지 않는다 */
  delay?: number;
  className?: string;
}) {
  const [shown, setShown] = useState(value);
  const started = useRef(false);
  /** 지금 화면에 떠 있는 숫자. 다음 롤링의 출발점이 된다 */
  const shownRef = useRef(0);

  useIsomorphicLayoutEffect(() => {
    if (started.current) return;
    started.current = true;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setShown(0);
    shownRef.current = 0;
  }, []);

  useEffect(() => {
    /* 애니메이션을 끈 사람에게도 값은 따라가야 한다. 굴리지 않고 바로 바꾼다 */
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setShown(value);
      shownRef.current = value;
      return;
    }

    let raf = 0;
    let t0 = 0;
    /* 중간에 값이 또 바뀌어도 끊긴 그 지점에서 이어간다 */
    const start = shownRef.current;
    const tick = (now: number) => {
      if (!t0) t0 = now;
      const p = Math.min(1, (now - t0) / duration);
      const next = Math.round(start + (value - start) * (1 - Math.pow(1 - p, 3)));
      shownRef.current = next;
      setShown(next);
      if (p < 1) raf = requestAnimationFrame(tick);
    };

    const timer = setTimeout(() => {
      raf = requestAnimationFrame(tick);
    }, delay);

    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(raf);
    };
  }, [value, duration, delay]);

  return <span className={className}>{format(shown)}</span>;
}
