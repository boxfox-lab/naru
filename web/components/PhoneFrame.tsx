import React from "react";
import {cx} from "./ui";

/** 인플루언서 뷰 컨테이너 — GIWA 월렛 미니앱을 가정한 폭 */
export default function PhoneFrame({
  children,
  label = "GIWA 월렛 미니앱",
  className,
}: {
  children: React.ReactNode;
  label?: string;
  className?: string;
}) {
  return (
    <div className={cx("flex flex-col items-center", className)}>
      <div className="relative w-[360px] max-w-full">
        <div className="rounded-[38px] border border-line bg-surface-2 p-2 shadow-2xl shadow-black/50">
          <div className="relative h-[680px] overflow-hidden rounded-[30px] bg-ink">
            {/* 상태바 */}
            <div className="flex h-9 items-center justify-between px-6 text-[11px] text-dim">
              <span className="tnum font-medium">9:41</span>
              <span className="absolute left-1/2 top-1.5 h-5 w-24 -translate-x-1/2 rounded-full bg-surface-2" />
              <span className="tnum">100%</span>
            </div>
            <div className="h-[calc(100%-2.25rem)] overflow-y-auto">{children}</div>
          </div>
        </div>
      </div>
      <p className="mt-3 text-[11px] text-dim">{label}</p>
    </div>
  );
}
