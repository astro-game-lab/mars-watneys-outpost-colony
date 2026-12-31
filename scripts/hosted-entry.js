// Optional hosted-only entrypoint. The standard local release is unchanged.
import game from "../server/worker.js";
import { hostedStatic } from "./hosted-static.js";
export { Directory, Match, SpectatorHub } from "../server/worker.js";
export default hostedStatic(game);
