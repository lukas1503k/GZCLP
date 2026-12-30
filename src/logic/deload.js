// Deload: one full rotation at reduced weight and sets, started by hand or after enough training. Pure.
// state.deload = { remaining, sinceLast, source }; slots built during a deload carry `deload: true`
// and are ignored by progression, e1RM and reset estimates.
import { roundToLoadable } from "./plates.js";

export function initialDeload(sinceLast = 0) {
  return { remaining: 0, sinceLast, source: null };
}

export function isDeloading(state) {
  return (state.deload?.remaining ?? 0) > 0;
}

/** Training workouts between automatic deloads; 0 = automatic deloads are off. */
export function deloadInterval(program, settings) {
  return (settings?.deloadEvery ?? 0) * program.rotation.length;
}

export function startDeload(state, program, source = "manual") {
  return { ...state, deload: { ...initialDeload(), ...state.deload, remaining: program.rotation.length, source } };
}

/** Skipping an automatic deload restarts the count, otherwise it would trigger again next workout. */
export function endDeload(state) {
  const { sinceLast, source } = { ...initialDeload(), ...state.deload };
  return { ...state, deload: initialDeload(source === "auto" ? 0 : sinceLast) };
}

/** Counters after finishing `workout`. A partly deloaded workout counts as training. */
export function advanceDeload(state, workout, program) {
  const cur = { ...initialDeload(), ...state.deload };
  if (workout.slots.length > 0 && workout.slots.every((s) => s.deload)) {
    const remaining = Math.max(0, cur.remaining - 1);
    return { remaining, sinceLast: 0, source: remaining ? cur.source : null };
  }
  const next = { ...cur, sinceLast: cur.sinceLast + 1 };
  const every = deloadInterval(program, state.settings);
  if (next.remaining === 0 && every > 0 && next.sinceLast >= every) {
    return { ...next, remaining: program.rotation.length, source: "auto" };
  }
  return next;
}

/** Reduced weight, never above the working weight: loadable for plates, else a multiple of the increment. */
export function deloadWeight(program, exercise, weight, cfg) {
  if (weight == null) return null;
  const raw = weight * program.defaults.deload.weightPercent;
  if (exercise.plates) return roundToLoadable(raw, cfg);
  const step = exercise.increment > 0 ? exercise.increment : 5;
  const rounded = Math.round(raw / step) * step;
  return rounded > 0 ? Math.min(rounded, weight) : weight;
}

/** Fewer sets of the normal prescription, no AMRAP; bodyweight lifts also get a lower rep target. */
export function deloadPrescription(program, exercise, normal) {
  const { weightPercent, setsPercent } = program.defaults.deload;
  const count = Math.max(1, Math.ceil(normal.sets.length * setsPercent));
  const reps = normal.sets[0].target;
  const target = exercise.type === "bodyweight" ? Math.max(1, Math.round(reps * weightPercent)) : reps;
  return {
    stage: normal.stage,
    sets: Array.from({ length: count }, () => ({ target, amrap: false })),
    scheme: `${count}×${target}`,
  };
}
