/**
 * 봇이 들어가 있는 그룹의 chat id 를 찾는다 — 텔레그램 미션의 `chat` 칸에 넣을 값 (PROJECT-PAGES.md §5).
 *
 * 공개 그룹은 `@이름` 으로 되지만, 초대 링크(`t.me/+…`)로만 들어가는 비공개 그룹은 숫자 id
 * (`-100…`)가 필요하다. 봇을 그룹에 넣은 뒤(24시간 안) 이 도구를 돌린다.
 *
 *   cd web && set -a && . ./.env.local && set +a     # TELEGRAM_BOT_TOKEN
 *   npx tsx tools/telegramChats.mts
 *
 * ⚠️ 봇에 웹훅이 걸려 있으면 getUpdates 가 비어 있다.
 * ⚠️ `allowed_updates` 는 봇 전체에 남는 설정이다. 서버(`listAddedGroups`)와 같은 값(`my_chat_member`)만
 *    쓴다 — `message` 를 넣으면 그룹 글이 대기열을 채워 서버가 새 그룹을 못 찾는다 (M5 리뷰 M5).
 *    봇을 그룹에 넣는 순간 업데이트가 온다. 그룹에 글을 보낼 필요 없다
 */
const token = (process.env.TELEGRAM_BOT_TOKEN ?? "").trim();
if (!token) throw new Error("TELEGRAM_BOT_TOKEN 이 없다");

const url = `https://api.telegram.org/bot${token}/getUpdates?allowed_updates=${encodeURIComponent('["my_chat_member"]')}`;
/*
 * 어떤 망에서는 Node 의 fetch 만 텔레그램에 못 붙는다 (curl 은 붙는다 · 2026-10-05 이 맥에서 실측).
 * 운영 도구라 curl 로 한 번 더 시도한다. 서버 경로(`lib/server/telegram.ts`)는 배포 호스트에서 확인한다.
 */
async function getJson(u: string): Promise<unknown> {
  try {
    return await (await fetch(u, {signal: AbortSignal.timeout(10_000)})).json();
  } catch {
    const {execFileSync} = await import("node:child_process");
    return JSON.parse(execFileSync("curl", ["-s", "--max-time", "15", u], {encoding: "utf8"}));
  }
}
const body = (await getJson(url)) as {ok: boolean; result?: Array<Record<string, any>>; description?: string};
if (!body.ok) throw new Error(`getUpdates 실패: ${body.description}`);

const chats = new Map<number, {type: string; title: string; username?: string}>();
for (const u of body.result ?? []) {
  const chat = u.message?.chat ?? u.my_chat_member?.chat;
  if (chat && chat.type !== "private") chats.set(chat.id, {type: chat.type, title: chat.title, username: chat.username});
}
if (chats.size === 0) console.log("본 그룹이 없다 — 봇을 그룹에 넣고, 그룹에 메시지를 하나 보낸 뒤 다시 돌린다");
for (const [id, c] of chats) {
  /* 일반 그룹은 나중에 슈퍼그룹으로 바뀌면 id 가 바뀐다 — 서버가 따라가지만 알려 둔다 */
  const note = c.type === "group" ? "\t(일반 그룹 — 슈퍼그룹 전환 시 id 가 바뀐다. 서버가 자동으로 따라간다)" : "";
  console.log(`${id}\t${c.type}\t${c.title}${c.username ? `\t@${c.username}` : ""}${note}`);
}
