// Local development only. No production host or deployment credentials.
export const restrictedFrontier = origin =>
  typeof origin==="string" && /^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(origin);
