import Link from "next/link";
import {useRouter} from "next/router";
import {CHAIN_ENABLED, ESCROW_ADDRESS, addressUrl, shortHash} from "@/lib/chain";
import {Tag, cx} from "./ui";

const NAV = [
  {href: "/influencer", label: "인플루언서"},
  {href: "/brand", label: "광고주"},
  {href: "/demo", label: "둘러보기"},
];

export function Logo({className}: {className?: string}) {
  return (
    <span className={cx("inline-flex items-baseline gap-2", className)}>
      <span className="text-[17px] font-bold tracking-tight text-fg">Naru</span>
      <span className="text-[13px] font-medium text-dim">나루</span>
    </span>
  );
}

/** 컨트랙트 뱃지는 어느 화면에서든 1클릭 거리에 있어야 한다 (UX.md §2) */
function ContractBadge() {
  if (!CHAIN_ENABLED) {
    return <Tag tone="proto">컨트랙트 배포 대기</Tag>;
  }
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
                pathname.startsWith(item.href) ? "text-tide" : "text-muted hover:text-fg",
              )}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-3">
          <span className="hidden text-[11px] text-dim sm:inline">GIWA Sepolia · 91342</span>
          <ContractBadge />
        </div>
      </div>
    </header>
  );
}
