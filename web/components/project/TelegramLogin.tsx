import {useEffect, useRef} from "react";

/**
 * 텔레그램 로그인 위젯 (https://core.telegram.org/widgets/login).
 *
 * 위젯은 스크립트가 버튼을 그리고, 로그인하면 **전역 함수**를 부른다. 그래서 카드마다 이름이
 * 다른 전역 함수를 걸고, 언마운트하면 지운다. 받은 값은 그대로 서버로 넘긴다 — 서버가 봇
 * 토큰으로 서명을 확인한다 (`lib/server/telegram.ts`). 여기서 믿지 않는다.
 *
 * ⚠️ 봇에 이 사이트 도메인이 등록돼 있어야 버튼이 뜬다 (BotFather `/setdomain`). localhost 는 안 된다.
 */
const BOT = (process.env.NEXT_PUBLIC_TELEGRAM_BOT ?? "").trim().replace(/^@/, "");

export function telegramLoginReady(): boolean {
  return /^[A-Za-z0-9_]{5,32}$/.test(BOT);
}

let seq = 0;

export function TelegramLogin({onAuth}: {onAuth: (user: unknown) => void}) {
  const box = useRef<HTMLDivElement>(null);
  const cb = useRef(onAuth);
  cb.current = onAuth;

  useEffect(() => {
    const el = box.current;
    if (!el || !telegramLoginReady()) return;
    const name = `__naruTelegramAuth${++seq}`;
    (window as unknown as Record<string, unknown>)[name] = (user: unknown) => cb.current(user);
    const script = document.createElement("script");
    script.async = true;
    script.src = "https://telegram.org/js/telegram-widget.js?22";
    script.setAttribute("data-telegram-login", BOT);
    script.setAttribute("data-size", "medium");
    script.setAttribute("data-radius", "8");
    script.setAttribute("data-onauth", `${name}(user)`);
    el.appendChild(script);
    return () => {
      delete (window as unknown as Record<string, unknown>)[name];
      el.innerHTML = "";
    };
  }, []);

  return <div ref={box} />;
}
