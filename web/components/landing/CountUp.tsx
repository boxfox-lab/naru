import {useEffect, useLayoutEffect, useRef, useState} from "react";

/**
 * 숫자 롤링 — 첫 진입에서 0부터 굴러 올라간다.
 *
 * 서버가 그린 첫 화면에는 완성된 숫자가 들어 있다(JS가 없거나 느려도 값은 보인다).
 * 그리기 직전에 0으로 되돌린 뒤 굴리기 때문에 "완성값 → 0" 이 깜빡이지 않는다.
 */

/** SSR에서 useLayoutEffect는 경고를 낸다. 서버에서는 useEffect로 떨어뜨린다 */
const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export default function CountUp({
  value,
  format = (n) => n.toLocaleString("ko-KR"),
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

  useIsomorphicLayoutEffect(() => {
    if (started.current) return;
    started.current = true;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setShown(0);
  }, []);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let raf = 0;
    let t0 = 0;
    const tick = (now: number) => {
      if (!t0) t0 = now;
      const p = Math.min(1, (now - t0) / duration);
      setShown(Math.round(value * (1 - Math.pow(1 - p, 3))));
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
