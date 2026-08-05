import type {me as Ko} from "../../ko/me";
import {shared} from "./shared";
import {home} from "./home";
import {find} from "./find";
import {campaign} from "./campaign";
import {earnings} from "./earnings";
import {profile} from "./profile";
import {onchain} from "./onchain";

export const me: typeof Ko = {shared, home, find, campaign, earnings, profile, onchain};
