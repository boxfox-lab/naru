import {useRouter} from "next/router";
import {useEffect, useState} from "react";
import {Logo} from "@/components/Header";
import {Button, Card, Field, Input, Select, Tag, cx} from "@/components/ui";
import {CHAIN_ENABLED, shortHash} from "@/lib/chain";
import {useApp} from "@/lib/core/store";
import {useWallet} from "@/hooks/useWallet";
import {useT} from "@/lib/i18n";
import {walletErrorText} from "@/lib/i18n/format";

function Progress({step, steps}: {step: number; steps: readonly string[]}) {
  return (
    <div className="mb-8 flex items-center gap-3">
      {steps.map((label, i) => (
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
  const t = useT();
  const ob = t.auth.onboarding;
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
      <h1 className="mb-2 text-[24px] font-bold tracking-tight">{ob.title(brand.brandName)}</h1>
      <p className="mb-8 text-[14px] text-muted">{ob.lead}</p>

      <Progress step={step} steps={ob.steps} />

      {step === 0 ? (
        <Card className="space-y-4 p-6">
          <Field label={ob.categoryLabel} hint={ob.categoryHint}>
            <Select
              value={brand.category}
              onChange={(e) => dispatch({type: "UPDATE_BRAND", patch: {category: e.target.value}})}
              className="h-11"
            >
              {ob.categories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          </Field>
          <Field label={ob.websiteLabel} hint={ob.optional}>
            <Input
              value={brand.website}
              onChange={(e) => dispatch({type: "UPDATE_BRAND", patch: {website: e.target.value}})}
              placeholder={ob.websitePlaceholder}
              className="h-11"
            />
          </Field>
          <Button size="lg" className="w-full" onClick={() => setStep(1)}>
            {ob.next}
          </Button>
        </Card>
      ) : null}

      {step === 1 ? (
        <Card className="p-6">
          <p className="text-[15px] font-semibold text-fg">{ob.storeTitle}</p>
          <p className="mt-2 mb-5 text-[13px] leading-relaxed text-muted">{ob.storeBody}</p>

          <div className="mb-4 flex items-center justify-between rounded-lg border border-line bg-ink/40 p-4">
            <div className="flex items-center gap-3">
              <span className="grid size-9 place-items-center rounded-lg bg-fg/6 text-[15px]">🛍️</span>
              <div>
                <div className="text-[13px] font-medium text-fg">Shopify</div>
                <div className="text-[11px] text-dim">{ob.storeCapability}</div>
              </div>
            </div>
          </div>

          <Field label={ob.storeDomainLabel}>
            <Input
              value={brand.storeDomain}
              onChange={(e) => dispatch({type: "UPDATE_BRAND", patch: {storeDomain: e.target.value}})}
              placeholder={ob.storeDomainPlaceholder}
              className="h-11"
            />
          </Field>

          <div className="mt-5 flex gap-2">
            <Button variant="ghost" onClick={() => setStep(0)}>
              {ob.prev}
            </Button>
            <Button
              className="flex-1"
              onClick={() => {
                dispatch({type: "UPDATE_BRAND", patch: {storeConnected: !!brand.storeDomain.trim()}});
                setStep(2);
              }}
            >
              {brand.storeDomain.trim() ? ob.storeConnect : ob.storeLater}
            </Button>
          </div>
        </Card>
      ) : null}

      {step === 2 ? (
        <Card className="p-6">
          <p className="text-[15px] font-semibold text-fg">{ob.payoutTitle}</p>
          <p className="mt-2 mb-5 text-[13px] leading-relaxed text-muted">
            {ob.payoutBody1}
            <strong className="text-fg">{ob.payoutBodyStrong}</strong>
            {ob.payoutBody2}
          </p>

          {wallet.account ? (
            <div className="rounded-lg border border-tide/30 bg-tide/8 p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-[13px] font-medium text-tide">{ob.walletLinked}</div>
                  <div className="font-mono text-[12px] text-muted">{shortHash(wallet.account, 10, 6)}</div>
                </div>
                <Tag tone={wallet.onGiwa ? "chain" : "bad"}>
                  {wallet.onGiwa ? "GIWA Sepolia" : ob.checkNetwork}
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
                {wallet.available
                  ? wallet.connecting
                    ? t.auth.wallet.connecting
                    : t.common.wallet.connect
                  : t.auth.wallet.notFound}
              </Button>
              {wallet.error ? (
                <p className="mt-2 text-[12px] text-alert">{walletErrorText(t, wallet.error)}</p>
              ) : null}
              <p className="mt-3 text-[11px] leading-relaxed text-dim">{ob.walletOptional}</p>
            </div>
          )}

          {!CHAIN_ENABLED ? (
            <p className="mt-4 rounded-lg border border-line bg-ink/40 p-3 text-[11px] leading-relaxed text-dim">
              {ob.chainOff}
            </p>
          ) : null}

          <div className="mt-5 flex gap-2">
            <Button variant="ghost" onClick={() => setStep(1)}>
              {ob.prev}
            </Button>
            <Button
              className="flex-1"
              onClick={() => {
                dispatch({type: "UPDATE_BRAND", patch: {payoutReady: !!wallet.account}});
                finish();
              }}
            >
              {ob.finish}
            </Button>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
