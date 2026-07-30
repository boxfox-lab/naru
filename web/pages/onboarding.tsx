import {useRouter} from "next/router";
import {useEffect, useState} from "react";
import {Logo} from "@/components/Header";
import {Button, Card, Field, Input, Select, Tag, cx} from "@/components/ui";
import {CHAIN_ENABLED, shortHash} from "@/lib/chain";
import {useApp} from "@/lib/demo/store";
import {useWallet} from "@/lib/useWallet";

const STEPS = ["브랜드 정보", "스토어 연결", "지급 수단"];

function Progress({step}: {step: number}) {
  return (
    <div className="mb-8 flex items-center gap-3">
      {STEPS.map((label, i) => (
        <div key={label} className="flex flex-1 items-center gap-3">
          <div className="flex-1">
            <div className="mb-1.5 flex items-center gap-2">
              <span
                className={cx(
                  "grid size-5 shrink-0 place-items-center rounded-full text-[10px] font-bold",
                  i < step ? "bg-tide text-ink" : i === step ? "border border-tide text-tide" : "border border-line text-dim",
                )}
              >
                {i < step ? "✓" : i + 1}
              </span>
              <span className={cx("text-[12px]", i <= step ? "text-fg" : "text-dim")}>{label}</span>
            </div>
            <div className={cx("h-0.5 rounded-full", i <= step ? "bg-tide" : "bg-line")} />
          </div>
        </div>
      ))}
    </div>
  );
}

export default function OnboardingPage() {
  const {state, ready, dispatch} = useApp();
  const router = useRouter();
  const wallet = useWallet();
  const [step, setStep] = useState(0);
  const brand = state.brand;

  useEffect(() => {
    if (ready && !brand) void router.replace("/signup");
  }, [ready, brand, router]);

  if (!brand) return <div className="grid min-h-screen place-items-center text-[13px] text-dim">…</div>;

  const finish = () => {
    dispatch({type: "UPDATE_BRAND", patch: {onboarded: true}});
    void router.push("/app");
  };

  return (
    <div className="mx-auto max-w-[560px] px-5 py-12">
      <Logo className="mb-8" />
      <h1 className="mb-2 text-[24px] font-bold tracking-tight">
        {brand.brandName} 설정
      </h1>
      <p className="mb-8 text-[14px] text-muted">3단계면 끝납니다. 나중에 바꿀 수 있습니다.</p>

      <Progress step={step} />

      {step === 0 ? (
        <Card className="space-y-4 p-6">
          <Field label="주력 분야" hint="인플루언서 매칭에 사용됩니다">
            <Select
              value={brand.category}
              onChange={(e) => dispatch({type: "UPDATE_BRAND", patch: {category: e.target.value}})}
              className="h-11"
            >
              <option>뷰티</option>
              <option>스킨케어</option>
              <option>패션</option>
              <option>식품</option>
              <option>앱·서비스</option>
            </Select>
          </Field>
          <Field label="웹사이트" hint="선택">
            <Input
              value={brand.website}
              onChange={(e) => dispatch({type: "UPDATE_BRAND", patch: {website: e.target.value}})}
              placeholder="yourbrand.kr"
              className="h-11"
            />
          </Field>
          <Button size="lg" className="w-full" onClick={() => setStep(1)}>
            다음
          </Button>
        </Card>
      ) : null}

      {step === 1 ? (
        <Card className="p-6">
          <p className="text-[15px] font-semibold text-fg">스토어를 연결하면 성과를 자동으로 셉니다</p>
          <p className="mt-2 mb-5 text-[13px] leading-relaxed text-muted">
            인플루언서마다 다른 할인코드를 발급하고, 그 코드로 발생한 주문만 성과로 인정합니다.
            추적 코드를 사이트에 심을 필요가 없습니다.
          </p>

          <div className="mb-4 flex items-center justify-between rounded-lg border border-line bg-ink/40 p-4">
            <div className="flex items-center gap-3">
              <span className="grid size-9 place-items-center rounded-lg bg-white/6 text-[15px]">🛍️</span>
              <div>
                <div className="text-[13px] font-medium text-fg">Shopify</div>
                <div className="text-[11px] text-dim">할인코드 · 주문 조회</div>
              </div>
            </div>
            <Tag tone="mock">연동 목업</Tag>
          </div>

          <Field label="스토어 주소">
            <Input
              value={brand.storeDomain}
              onChange={(e) => dispatch({type: "UPDATE_BRAND", patch: {storeDomain: e.target.value}})}
              placeholder="yourbrand.myshopify.com"
              className="h-11"
            />
          </Field>

          <div className="mt-5 flex gap-2">
            <Button variant="ghost" onClick={() => setStep(0)}>
              이전
            </Button>
            <Button
              className="flex-1"
              onClick={() => {
                dispatch({type: "UPDATE_BRAND", patch: {storeConnected: !!brand.storeDomain.trim()}});
                setStep(2);
              }}
            >
              {brand.storeDomain.trim() ? "연결하고 다음" : "나중에 하기"}
            </Button>
          </div>
        </Card>
      ) : null}

      {step === 2 ? (
        <Card className="p-6">
          <p className="text-[15px] font-semibold text-fg">캠페인 자금을 예치할 지갑</p>
          <p className="mt-2 mb-5 text-[13px] leading-relaxed text-muted">
            예치한 돈은 <strong className="text-fg">Naru도 꺼낼 수 없습니다.</strong> 성과가 확인되면
            인플루언서에게, 미달하면 브랜드에게 돌아갑니다.
          </p>

          {wallet.account ? (
            <div className="rounded-lg border border-tide/30 bg-tide/8 p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-[13px] font-medium text-tide">지갑이 연결되었습니다</div>
                  <div className="font-mono text-[12px] text-muted">{shortHash(wallet.account, 10, 6)}</div>
                </div>
                <Tag tone={wallet.onGiwa ? "chain" : "bad"}>
                  {wallet.onGiwa ? "GIWA Sepolia" : "네트워크 확인"}
                </Tag>
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-line bg-ink/40 p-4">
              <Button
                variant="outline"
                className="w-full"
                onClick={wallet.connect}
                disabled={wallet.connecting || !wallet.available}
              >
                {wallet.available ? (wallet.connecting ? "연결 중…" : "지갑 연결") : "브라우저 지갑을 찾을 수 없습니다"}
              </Button>
              {wallet.error ? <p className="mt-2 text-[12px] text-alert">{wallet.error}</p> : null}
              <p className="mt-3 text-[11px] leading-relaxed text-dim">
                지갑이 없어도 계속할 수 있습니다. 캠페인을 예치할 때 다시 물어봅니다.
              </p>
            </div>
          )}

          {!CHAIN_ENABLED ? (
            <p className="mt-4 rounded-lg border border-line bg-ink/40 p-3 text-[11px] leading-relaxed text-dim">
              현재 테스트 환경이라 예치가 실제 트랜잭션으로 나가지 않습니다. 컨트랙트 배포 후 전환됩니다.
            </p>
          ) : null}

          <div className="mt-5 flex gap-2">
            <Button variant="ghost" onClick={() => setStep(1)}>
              이전
            </Button>
            <Button
              className="flex-1"
              onClick={() => {
                dispatch({type: "UPDATE_BRAND", patch: {payoutReady: !!wallet.account}});
                finish();
              }}
            >
              설정 완료
            </Button>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
