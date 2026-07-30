import {useRouter} from "next/router";
import {useEffect} from "react";
import {useApp} from "@/lib/demo/store";

/** 심사위원용 지름길 — 가입·온보딩을 건너뛰고 운영 화면으로 보낸다 */
export default function DemoPage() {
  const {dispatch, ready} = useApp();
  const router = useRouter();

  useEffect(() => {
    if (!ready) return;
    dispatch({type: "SEED"});
    void router.replace("/app/c/cmp_seed");
  }, [ready, dispatch, router]);

  return <div className="grid min-h-screen place-items-center text-[13px] text-dim">예시 계정 준비 중…</div>;
}
