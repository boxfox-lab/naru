import {useState} from "react";
import Header from "@/components/Header";
import PhoneFrame from "@/components/PhoneFrame";
import BrandConsole from "@/components/brand/BrandConsole";
import InfluencerApp from "@/components/influencer/InfluencerApp";
import {Button, Tag, cx} from "@/components/ui";
import {DemoProvider, useDemo} from "@/lib/demo/store";

const STEP_LABEL: Record<string, string> = {
  idle: "① 브랜드가 캠페인을 만듭니다",
  funded: "② 인플루언서가 초대 링크로 들어옵니다",
  logged_in: "③ 자격을 확인하고 참여합니다",
  joined: "④ 올리기 전에 초안을 검토받습니다",
  draft_submitted: "⑤ 브랜드가 브리프와 대조합니다",
  draft_approved: "⑥ 게시하고 URL을 제출합니다",
  posted: "⑦ 검증하면 자금이 자동 집행됩니다",
  paid_post: "⑧ 전환 성과도 같은 식으로 정산됩니다",
  paid_conversion: "⑨ 성과는 평판으로 남습니다",
  done: "완료",
};

function Bar({mobileTab, setMobileTab}: {mobileTab: "brand" | "influencer"; setMobileTab: (t: "brand" | "influencer") => void}) {
  const {state, dispatch} = useDemo();
  return (
    <div className="sticky top-14 z-40 border-b border-line bg-ink/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-3 px-5 py-3">
        <Tag tone="chain">{STEP_LABEL[state.step] ?? state.step}</Tag>

        {/* 모바일 폴백 — 스플릿이 안 되는 폭에서는 탭 전환 */}
        <div className="flex gap-1 rounded-lg border border-line p-0.5 lg:hidden">
          {(["brand", "influencer"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setMobileTab(t)}
              className={cx(
                "rounded-md px-3 py-1 text-[12px] font-medium",
                mobileTab === t ? "bg-tide text-ink" : "text-muted",
              )}
            >
              {t === "brand" ? "브랜드" : "인플루언서"}
            </button>
          ))}
        </div>

        <div className="ml-auto flex items-center gap-2">
          <span className="hidden text-[11px] text-dim sm:inline">
            브랜드는 서명하고, 인플루언서는 이메일만 칩니다
          </span>
          <Button size="sm" variant="ghost" onClick={() => dispatch({type: "RESET"})}>
            데모 리셋
          </Button>
        </div>
      </div>
    </div>
  );
}

function Split() {
  const [mobileTab, setMobileTab] = useState<"brand" | "influencer">("brand");
  return (
    <>
      <Bar mobileTab={mobileTab} setMobileTab={setMobileTab} />
      <div className="mx-auto max-w-[1400px] px-5 py-6">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_400px]">
          <div className={cx("min-w-0", mobileTab === "brand" ? "block" : "hidden lg:block")}>
            <BrandConsole />
          </div>
          <div className={cx("justify-center", mobileTab === "influencer" ? "flex" : "hidden lg:flex")}>
            <PhoneFrame>
              <InfluencerApp />
            </PhoneFrame>
          </div>
        </div>
      </div>
    </>
  );
}

export default function DemoPage() {
  return (
    <DemoProvider>
      <Header />
      <main className="min-h-screen">
        <Split />
      </main>
    </DemoProvider>
  );
}
