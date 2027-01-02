// Private version-three continuation data. Keep the queue out of seat views.
import {resolveProfile, rulesFor} from "../profiles.js";
import {requireRule} from "./world.js";

const phases = ["roll", "production", "action", "end"];
const kinds = ["resource", "vertex", "track", "card", "player"];

export function newDecisions(config) {
  const profile = resolveProfile(config);
  const rules=rulesFor(profile);
  requireRule(rules.version === 3 || [4,5,6].includes(rules.version)&&rules.capabilities.progress, "Invalid decision profile");
  return {profileId: profile.profileId, seats: profile.seats, serial: 0, pending: null};
}

function validTargets(values) {
  return Array.isArray(values) && values.length > 0 &&
    values.every(x => typeof x === "string" && x.length > 0 && x.length <= 128) &&
    new Set(values).size === values.length;
}

export function enqueue(state, resume, requests) {
  requireRule(!state.pending && phases.includes(resume), "Invalid continuation");
  requireRule(Array.isArray(requests) && requests.length > 0, "Missing choices");
  const queue = requests.map(({actor, kind, targets}, i) => {
    requireRule(Number.isInteger(actor) && actor >= 0 && actor < state.seats &&
      kinds.includes(kind) && validTargets(targets), "Invalid choice");
    return {id: state.profileId + ":" + (state.serial + i), actor, kind, targets: [...targets]};
  });
  return {...state, serial: state.serial + queue.length, pending: {resume, queue}};
}

export function choiceView(state, viewer) {
  const next = state.pending?.queue[0];
  if (!next) return null;
  return next.actor === viewer ? {...next, targets: [...next.targets]} : {actor: next.actor};
}

// The caller derives current targets from authoritative state, never client input.
export function answer(state, actor, action, currentTargets) {
  const next = state.pending?.queue[0];
  requireRule(next && actor === next.actor && action && Object.getPrototypeOf(action) === Object.prototype &&
    Object.keys(action).sort().join(",") === "choiceId,target,type" &&
    action.type === "choose" && action.choiceId === next.id &&
    next.targets.includes(action.target) && validTargets(currentTargets) &&
    currentTargets.includes(action.target), "Invalid decision");
  const {resume, queue} = state.pending;
  const pending = queue.length > 1 ? {resume, queue: queue.slice(1)} : null;
  return {state: {...state, pending}, resume: pending ? null : resume};
}
