import AppShell from "@/components/app/AppShell";
import {Card, Field, Input, Select, Tag} from "@/components/ui";
import {useApp} from "@/lib/demo/store";

export default function SettingsPage() {
  const {state, dispatch} = useApp();
  const brand = state.brand;
  if (!brand) return <AppShell>{null}</AppShell>;

  const set = (patch: Partial<typeof brand>) => dispatch({type: "UPDATE_BRAND", patch});

  return (
    <AppShell title="설정">
      <div className="max-w-[560px] space-y-5">
        <Card className="space-y-4 p-6">
          <div className="text-[14px] font-semibold text-fg">브랜드</div>
          <Field label="브랜드명">
            <Input value={brand.brandName} onChange={(e) => set({brandName: e.target.value})} className="h-11" />
          </Field>
          <Field label="이메일">
            <Input value={brand.email} onChange={(e) => set({email: e.target.value})} className="h-11" />
          </Field>
          <Field label="주력 분야">
            <Select value={brand.category} onChange={(e) => set({category: e.target.value})} className="h-11">
              <option>뷰티</option>
              <option>스킨케어</option>
              <option>패션</option>
              <option>식품</option>
              <option>앱·서비스</option>
            </Select>
          </Field>
        </Card>

        <Card className="p-6">
          <div className="mb-4 flex items-center justify-between">
            <span className="text-[14px] font-semibold text-fg">스토어 연결</span>
            <Tag tone={brand.storeConnected ? "good" : "neutral"}>
              {brand.storeConnected ? "연결됨" : "미연결"}
            </Tag>
          </div>
          <Field label="Shopify 스토어 주소">
            <Input
              value={brand.storeDomain}
              onChange={(e) => set({storeDomain: e.target.value, storeConnected: !!e.target.value.trim()})}
              placeholder="yourbrand.myshopify.com"
              className="h-11"
            />
          </Field>
          <p className="mt-3 text-[11px] leading-relaxed text-dim">
            할인코드 발급과 주문 조회에 씁니다. 지금은 화면만 동작하고 실제 연동은 준비 중입니다.
          </p>
        </Card>
      </div>
    </AppShell>
  );
}
