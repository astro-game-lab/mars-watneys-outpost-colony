import {restrictedFrontier} from "./channel.js";
import {installV4,installV5,installV6} from "./profiles.js";
import {spatial} from "./spatial.js";
import {installSpatial} from "./rules/frontier.js";

// The historical export name keeps the Base renderer and controls unchanged.
export const preview = restrictedFrontier(globalThis.location?.origin);
if (preview) {installSpatial(spatial);installV4();installV5();installV6();}
