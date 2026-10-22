import Link from "next/link";
import {useCallback, useEffect, useState} from "react";
import Header from "@/components/Header";
import {Button} from "@/components/ui";
import {loginReason, loginWithWalletFlow} from "@/lib/identity/creatorSession";
import type {Project} from "@/lib/core/project";
import {useApp} from "@/lib/core/store";
import {useT} from "@/lib/i18n";
import {readMyProject} from "@/remotes";

export type OwnedProject =
  | {status: "loading" | "signed_out" | "not_owner" | "unreadable"}
  | {status: "ok"; project: Project};

/**
 * 관리 화면(대시보드 · 새 시즌)이 이 slug 의 주인인지 확인한다.
 *
 * 세션이 없는 것과 주인이 아닌 것을 가른다. 전에는 둘 다 "소유 지갑으로 로그인해야" 한 줄에 로그인 버튼이 없었고,
 * 헤더에는 지갑 주소가 떠 있어서(지갑 연결 ≠ 로그인) 주인이 자기 대시보드에서 막혔다 (2026-10-22 QA).
 */
export function useOwnedProject(slug: string) {
  const [state, setState] = useState<OwnedProject>({status: "loading"});
  const load = useCallback(() => {
    if (!slug) return;
    void readMyProject().then((r) => {
      /* null 은 요청 자체가 실패한 것이다(네트워크 · 본문이 JSON 아님) — 로그인 문제로 보이면 안 된다 */
      if (!r || r.status === "unreadable") return setState({status: "unreadable"});
      /* 세션이 없으면(401) 본문에 `x` 가 없다 — 만들기 화면과 같은 판정 */
      if (r.x === undefined) return setState({status: "signed_out"});
      const mine = r.project?.slug === slug ? r.project : null;
      setState(mine ? {status: "ok", project: mine} : {status: "not_owner"});
    });
  }, [slug]);
  useEffect(load, [load]);
  return {state, reload: load};
}

/** 주인이 아닐 때 화면 자리 — 로그인 전이면 그 자리에서 로그인시킨다 */
export function OwnerGate({state, onLogin}: {state: OwnedProject; onLogin: () => void}) {
  const t = useT();
  const A = t.project.admin;
  const {dispatch} = useApp();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  if (state.status === "loading" || state.status === "ok") return null;

  const login = async () => {
    setBusy(true);
    setNote(null);
    const r = await loginWithWalletFlow();
    setBusy(false);
    if (!r.ok) return setNote(loginReason(t, r));
    dispatch({type: "LOGIN_WALLET", id: r.id, address: r.address});
    onLogin();
  };

  return (
    <>
      <Header />
      <main className="mx-auto max-w-[1160px] px-4 py-12 sm:px-6">
        {state.status === "unreadable" ? (
          <p className="text-[14px] text-muted">{t.errors.project_unreadable}</p>
        ) : state.status === "signed_out" ? (
          <div>
            <p className="text-[14px] text-muted">{A.needLogin}</p>
            <Button className="mt-3" disabled={busy} onClick={login}>
              {busy ? t.project.page.signing : A.login}
            </Button>
            {note ? <p className="mt-2 text-[12px] text-dim">{note}</p> : null}
          </div>
        ) : (
          <p className="text-[14px] text-muted">
            {A.notOwner}{" "}
            <Link href="/app/projects/new" className="font-bold text-tide">
              {A.createTitle} →
            </Link>
          </p>
        )}
      </main>
    </>
  );
}
