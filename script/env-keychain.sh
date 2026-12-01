#!/usr/bin/env bash
# 운영 도구(web/tools/*.mts · forge script)가 쓰는 키를 환경변수로 내보낸다. 파일에 쓰지 않는다.
#
#   cd web && eval "$(../script/env-keychain.sh)"            # PRIVATE_KEY = 광고주(이관받은 v2 캠페인 11개 · 2026-12-01)
#   cd web && eval "$(../script/env-keychain.sh project)"    # PRIVATE_KEY = 프로젝트 지갑(새 캠페인·자산)
#
# 키는 Mac 키체인에 있다(2026-11-10, DEPLOY.md 「키」). 키체인을 못 쓰는 곳(SSH 세션·Mac Studio)은
# ~/.config/naru/<이름>.env (chmod 600, `PRIVATE_KEY=0x…` 한 줄)를 읽는다.
set -euo pipefail
case "${1:-brand}" in
  brand)    svc="naru:project-wallet-next"; file=brand ;;          # 0xaCAc…dCF2 — #1000000~4·#1000020~25 광고주 (12-01 migrateBrand)
  legacy)   svc="naru:legacy-brand-0x0E26"; file=legacy-brand ;;   # 0x0E26…f4a1 — 저장소에 노출됐던 옛 광고주. v1 #11~14 회수용으로만
  project)  svc="naru:project-wallet";      file=project-wallet ;; # 0x2736…Cd7d — NPT·mKRW·ETH 보관
  v1-owner) svc="naru:escrow-v1-owner";     file=escrow-v1-owner ;; # 0xaF02…004F — 에스크로 v1 owner
  v2-owner) svc="naru:escrow-v2-owner";     file=escrow-v2-owner ;; # 0xdc0a…4AB7 — 에스크로 v2 owner
  *) echo "사용: env-keychain.sh [brand|legacy|project|v1-owner|v2-owner]" >&2; exit 2 ;;
esac
if pk=$(security find-generic-password -s "$svc" -w 2>/dev/null); then :
elif [ -r "$HOME/.config/naru/$file.env" ]; then pk=$(sed -n 's/^PRIVATE_KEY=//p' "$HOME/.config/naru/$file.env" | tr -d '"'"'"' ')
else echo "키 없음: 키체인 $svc 도 ~/.config/naru/$file.env 도 없다" >&2; exit 1; fi
printf 'export PRIVATE_KEY=%q\n' "$pk"
