// This isolated Worker has no static assets, player API or SpectatorHub binding.
// Direct invocation through Access supplies a verified ctx.access audience/identity.
import {spectatorFetch} from "./spectator-gateway.js";
export default {fetch(req,env,ctx){return spectatorFetch(req,env,ctx,"approval");}};
