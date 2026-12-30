import {spectatorFetch} from "./spectator-gateway.js";
export default {fetch(req,env,ctx){return spectatorFetch(req,env,ctx,"native");}};
