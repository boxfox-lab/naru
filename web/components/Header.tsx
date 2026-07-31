import Link from "next/link";
import {useRouter} from "next/router";
import {CHAIN_ENABLED, ESCROW_ADDRESS, addressUrl, shortHash} from "@/lib/chain";
import {Tag, cx} from "./ui";
import {DEMO_VIDEO} from "@/lib/demoVideo";

/* 데모 영상 링크는 영상이 실제로 있을 때만 나온다.
   없는데 링크를 두면 방문자가 빈 화면을 만난다 (lib/demoVideo.ts) */
const NAV = [
  {href: "/influencer", label: "인플루언서"},
  {href: "/brand", label: "광고주"},
  {href: "/demo", label: "둘러보기"},
  ...(DEMO_VIDEO ? [{href: "/demo-video", label: "데모 영상"}] : []),
];

export function Logo({className}: {className?: string}) {
  return (
    <span className={cx("inline-flex items-baseline gap-2", className)}>
      <span className="text-[17px] font-bold tracking-tight text-fg">NARU</span>
      <span className="text-[13px] font-medium text-dim">나루</span>
    </span>
  );
}

/**
 * 컨트랙트 뱃지는 어느 화면에서든 1클릭 거리에 있어야 한다 (UX.md §2).
 * 아직 배포 전이면 아무것도 띄우지 않는다 — 상태 라벨은 방문자에게 값이 없다.
 */
function ContractBadge() {
  if (!CHAIN_ENABLED) return null;
  return (
    <a href={addressUrl(ESCROW_ADDRESS)} target="_blank" rel="noreferrer">
      <Tag tone="chain" className="hover:bg-tide/20 transition-colors">
        <span className="size-1.5 rounded-full bg-tide" />
        {shortHash(ESCROW_ADDRESS)}
        <span className="opacity-50">↗</span>
      </Tag>
    </a>
  );
}

export default function Header() {
  const {pathname} = useRouter();
  return (
    <header className="sticky top-0 z-50 border-b border-line/70 bg-ink/85 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-5">
        <Link href="/" className="shrink-0">
          <Logo />
        </Link>
        <nav className="flex items-center gap-1">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={cx(
                "rounded-md px-2.5 py-1.5 text-[13px] font-medium transition-colors",
                /* startsWith만 쓰면 /demo-video에서 "둘러보기"까지 켜진다.
                   정확히 같거나 그 하위 경로일 때만 활성으로 본다 */
                pathname === item.href || pathname.startsWith(`${item.href}/`)
                  ? "text-tide"
                  : "text-muted hover:text-fg",
              )}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        {/* 체인 이름·체인 ID는 방문자에게 아무 의미가 없다. 배포 후 컨트랙트 링크만 남긴다 */}
        <div className="ml-auto flex items-center gap-3">
          <ContractBadge />
        </div>
      </div>
    </header>
  );
}
