import {home} from "./home";
import {brandPage} from "./brandPage";
import {creatorPage} from "./creatorPage";
import {parts} from "./parts";
import {misc} from "./misc";
import {campaignsPage} from "./campaignsPage";

/**
 * 로그인 없이 보는 화면들.
 *
 * 페이지마다 파일이 하나다. `landing.tsx` 하나에 몰아 두면 어느 문구가 어느
 * 화면 것인지 잃어버리고, 두 세션이 같은 파일을 동시에 고치게 된다.
 */
export const landing = {home, brandPage, creatorPage, parts, misc, campaignsPage};
