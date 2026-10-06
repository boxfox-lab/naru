import {common} from "./common";
import {landing} from "./landing";
import {auth} from "./auth";
import {app} from "./app";
import {me} from "./me";
import {errors} from "./errors";
import {docs} from "./docs";
import {project} from "./project";

/** 한국어가 원본이다. 영어(`../en`)는 이 모양을 그대로 따라야 컴파일된다 */
export const ko = {common, landing, auth, app, me, errors, docs, project};
