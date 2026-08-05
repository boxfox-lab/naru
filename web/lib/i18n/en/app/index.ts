import type {app as Ko} from "../../ko/app";
import {shared} from "./shared";
import {dashboard} from "./dashboard";
import {settings} from "./settings";
import {billing} from "./billing";
import {campaign} from "./campaign";
import {fund} from "./fund";
import {newCampaign} from "./newCampaign";

export const app: typeof Ko = {shared, dashboard, settings, billing, campaign, fund, newCampaign};
