import {shared} from "./shared";
import {home} from "./home";
import {find} from "./find";
import {campaign} from "./campaign";
import {earnings} from "./earnings";
import {profile} from "./profile";
import {onchain} from "./onchain";

/**
 * 크리에이터 앱(`/me/*`).
 *
 * 여기만 해요체다 — 광고주 콘솔(`t.app`)은 합니다체다 (UX.md §6).
 * 지갑·가스·서명·컨트랙트 같은 말은 이 사전에 들어오면 안 된다.
 * 예외는 `onchain` 하나다 — 접어 둔 검증 패널이고, 펴는 사람은 그걸 보러 편 것이다.
 */
export const me = {shared, home, find, campaign, earnings, profile, onchain};
