import type {NextApiRequest, NextApiResponse} from "next";
import link from "./link";

/**
 * X 계정 인증 — **옛 경로.** 정본은 `/api/session/link` 다.
 *
 * 지우지 않는 이유: 배포된 공개 엔드포인트이고, 열려 있는 탭의 옛 번들이 여기로
 * POST 한다. 이름이 X 를 가리키는데 본문은 아무 매체나 받게 되므로 새 이름을
 * 정본으로 두고 이건 남긴다 — 매체는 주소의 호스트에서 고르므로 동작은 같다.
 */
export default function handler(req: NextApiRequest, res: NextApiResponse) {
  return link(req, res);
}
