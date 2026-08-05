import AppShell from "@/components/app/AppShell";
import {Card, Field, Input, Select, Tag} from "@/components/ui";
import {useApp} from "@/lib/core/store";
import {useT} from "@/lib/i18n";

export default function SettingsPage() {
  const st = useT().app.settings;
  const {state, dispatch} = useApp();
  const brand = state.brand;
  if (!brand) return <AppShell>{null}</AppShell>;

  const set = (patch: Partial<typeof brand>) => dispatch({type: "UPDATE_BRAND", patch});

  return (
    <AppShell title={st.title}>
      <div className="max-w-[560px] space-y-5">
        <Card className="space-y-4 p-6">
          <div className="text-[14px] font-semibold text-fg">{st.brandSection}</div>
          <Field label={st.brandName}>
            <Input value={brand.brandName} onChange={(e) => set({brandName: e.target.value})} className="h-11" />
          </Field>
          <Field label={st.email}>
            <Input value={brand.email} onChange={(e) => set({email: e.target.value})} className="h-11" />
          </Field>
          <Field label={st.category}>
            <Select value={brand.category} onChange={(e) => set({category: e.target.value})} className="h-11">
              {st.categories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          </Field>
        </Card>

        <Card className="p-6">
          <div className="mb-4 flex items-center justify-between">
            <span className="text-[14px] font-semibold text-fg">{st.storeSection}</span>
            <Tag tone={brand.storeConnected ? "good" : "neutral"}>
              {brand.storeConnected ? st.connected : st.disconnected}
            </Tag>
          </div>
          <Field label={st.storeDomain}>
            <Input
              value={brand.storeDomain}
              onChange={(e) => set({storeDomain: e.target.value, storeConnected: !!e.target.value.trim()})}
              placeholder={st.storeDomainPlaceholder}
              className="h-11"
            />
          </Field>
          <p className="mt-3 text-[11px] leading-relaxed text-dim">
            {st.storeNote}
          </p>
        </Card>
      </div>
    </AppShell>
  );
}
