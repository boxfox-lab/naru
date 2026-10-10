import Head from "next/head";
import {useRouter} from "next/router";
import {useEffect, useState} from "react";
import Header from "@/components/Header";
import {useT} from "@/lib/i18n";
import {apiErrorText} from "@/lib/i18n/format";
import {DISCORD_INSTALLED_KEY} from "@/lib/utils/discordInstall";

/**
 * 디스코드에 봇을 넣고 돌아오는 곳 (`/api/discord/callback` 의 설치 갈래).
 *
 * 미션 편집 화면은 다른 탭에 그대로 있다 — 예치 전 입력이 날아가지 않게 설치는 새 탭에서 한다. 여기서 서버 id 를
 * 브라우저 저장소에 적으면 편집 탭이 `storage` 이벤트로 받아 칸을 채운다 (`MissionEditor` · `DiscordFields`).
 */

export default function DiscordInstalled() {
  const t = useT();
  const D = t.project.admin.discordInstalled;
  const router = useRouter();
  const [state, setState] = useState<{ok: boolean; text: string} | null>(null);
  useEffect(() => {
    if (!router.isReady) return;
    const {guild, name, error} = router.query;
    if (typeof guild === "string" && typeof name === "string") {
      try {
        localStorage.setItem(DISCORD_INSTALLED_KEY, JSON.stringify({guild, name, at: Date.now()}));
      } catch {
        /* 저장소가 막혔다 — 아래 안내대로 id 를 손으로 넣으면 된다 */
      }
      setState({ok: true, text: D.done(name, guild)});
    } else {
      setState({ok: false, text: apiErrorText(t, {code: typeof error === "string" ? error : "discord_guild_missing"}, D.failed)});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router.isReady]);
  return (
    <>
      <Head>
        <title>{D.title}</title>
        <meta name="robots" content="noindex" />
      </Head>
      <Header />
      <main className="mx-auto max-w-[520px] px-4 py-16">
        <article className="plate p-6">
          <p className="text-[18px] font-bold text-fg">{D.title}</p>
          {state ? <p className={`mt-3 text-[14px] ${state.ok ? "text-tide" : "text-alert"}`}>{state.text}</p> : null}
          <p className="mt-4 text-[13px] text-dim">{D.close}</p>
        </article>
      </main>
    </>
  );
}
