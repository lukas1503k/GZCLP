import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateProgram } from "../src/logic/program.js";
import { startDeload, endDeload, isDeloading, deloadWeight } from "../src/logic/deload.js";
import { ensureLifts, finishWorkout, undoLastWorkout } from "../src/logic/session.js";
import { buildWorkout, buildSlot, logSet } from "../src/logic/workout.js";
import { nextDayId } from "../src/logic/rotation.js";
import { e1rmSeries } from "../src/logic/onerm.js";
import { plateConfig } from "../src/logic/plates.js";
import { defaultState, validateState } from "../src/state/schema.js";

const base = JSON.parse(readFileSync(new URL("../program.json", import.meta.url), "utf8"));
const fresh = (deloadEvery = 6) => {
  const s = ensureLifts(defaultState(base.defaults), base);
  return { ...s, settings: { ...s.settings, deloadEvery } };
};
let clock = 1000;
function train(state, repsFor = (s) => s.target) {
  let w = buildWorkout(state, base, nextDayId(base, state.rotationIndex), (clock += 10));
  for (const slot of w.slots) slot.sets.forEach((s, i) => { w = logSet(w, slot.slotIndex, i, repsFor(s)); });
  return finishWorkout({ ...state, inProgress: w }, base, clock + 5);
}

test("deload slots: 70% weight, half the sets, no AMRAP, lighter warm-ups", () => {
  const w = buildWorkout(startDeload(fresh(), base), base, "A1", 1);
  assert.deepEqual(w.slots.map((s) => [s.exerciseId, s.weight, s.scheme, s.deload]), [
    ["squat", 170, "3×3", true], ["bench", 75, "2×10", true], ["rdl", null, "2×8", true],
    ["lat_pulldown", 70, "2×15", true], ["hanging_leg_raise", null, "2×15", true],
  ]);
  assert.equal(w.slots[2].repRange, undefined, "no rep range to chase in a deload");
  assert.ok(w.slots.every((s) => s.sets.every((x) => !x.amrap)));
  assert.ok(w.slots[0].warmups.every((x) => x.weight < 170));
});

test("bodyweight lifts get a lower rep target", () => {
  const p = structuredClone(base);
  p.days.A1.slots[4].exerciseId = "chin_up";
  const slot = buildSlot(startDeload(ensureLifts(fresh(), p), p), p, "A1", 4);
  assert.deepEqual([slot.scheme, slot.repTarget, slot.weight], ["2×6", 6, null]);
});

test("deloadWeight never exceeds the working weight and keeps null", () => {
  const cfg = plateConfig(base, {});
  const machine = { plates: false, increment: 5 };
  assert.equal(deloadWeight(base, machine, 4, cfg), 4);
  assert.equal(deloadWeight(base, machine, 105, cfg), 75);
  assert.equal(deloadWeight(base, machine, null, cfg), null);
});

test("a deload lasts one rotation and leaves lifts alone, even with missed sets", () => {
  let s = startDeload(fresh(), base);
  const lifts = structuredClone(s.lifts);
  for (let i = 0; i < 4; i++) {
    assert.equal(s.deload.remaining, 4 - i);
    const r = train(s, () => 0);
    assert.equal(r.pendingDecisions.length, 0);
    assert.ok(r.changes.every((c) => c.kind === "deload"));
    s = r.state;
    assert.deepEqual(validateState(s).errors, []);
  }
  assert.deepEqual(s.lifts, lifts);
  assert.deepEqual(s.deload, { remaining: 0, sinceLast: 0, source: null });
  assert.equal(s.rotationIndex, 0);
  assert.deepEqual(e1rmSeries(s.workouts, "squat"), []);
  assert.equal(buildSlot(s, base, "A1", 0).weight, 245);
});

test("automatic deload starts after the configured training and repeats", () => {
  let s = fresh(1);
  for (let i = 0; i < 3; i++) { s = train(s).state; assert.equal(isDeloading(s), false); }
  s = train(s).state;
  assert.deepEqual(s.deload, { remaining: 4, sinceLast: 4, source: "auto" });
  for (let i = 0; i < 4; i++) s = train(s).state;
  assert.equal(isDeloading(s), false);
  for (let i = 0; i < 4; i++) s = train(s).state;
  assert.equal(s.deload.source, "auto");
});

test("automatic deload can be off; skipping one restarts the count", () => {
  let off = fresh(0);
  for (let i = 0; i < 30; i++) off = { ...train(off).state, pendingDecisions: [] };
  assert.equal(isDeloading(off), false);
  assert.equal(endDeload({ ...fresh(), deload: { remaining: 4, sinceLast: 24, source: "auto" } }).deload.sinceLast, 0);
  assert.equal(endDeload({ ...fresh(), deload: { remaining: 4, sinceLast: 9, source: "manual" } }).deload.sinceLast, 9);
});

test("deload started mid-workout: the started lift progresses, the rest deload, no deload workout used", () => {
  let w = buildWorkout(fresh(), base, "A1", 1);
  const s = startDeload(fresh(), base);
  w = { ...w, slots: w.slots.map((slot, i) => (i === 0 ? slot : buildSlot(s, base, "A1", i))) };
  for (const slot of w.slots) slot.sets.forEach((x, i) => { w = logSet(w, slot.slotIndex, i, x.target); });
  const r = finishWorkout({ ...s, inProgress: w }, base, 2);
  assert.deepEqual(r.changes.map((c) => c.kind), ["increase", "deload", "deload", "deload", "deload"]);
  assert.equal(r.state.deload.remaining, 4);
});

test("undo restores the deload counter but keeps a deload started since", () => {
  const s = startDeload(fresh(), base);
  assert.equal(undoLastWorkout(train(s).state).deload.remaining, 4);
  const auto = train({ ...fresh(1), deload: { remaining: 0, sinceLast: 3, source: null } }).state;
  assert.equal(isDeloading(auto), true);
  assert.deepEqual(undoLastWorkout(auto).deload, { remaining: 0, sinceLast: 3, source: null });
  assert.equal(isDeloading(undoLastWorkout(startDeload(train(fresh()).state, base))), true);
});

test("validateProgram checks defaults.deload", () => {
  const p = structuredClone(base);
  p.defaults.deload.weightPercent = 1.5;
  assert.equal(validateProgram(p).ok, false);
});
