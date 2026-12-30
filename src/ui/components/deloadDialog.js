// Confirmation shared by the workout and settings screens.
import { confirmDialog } from "./dialog.js";

export async function confirmStartDeload(ctx) {
  const n = ctx.program.rotation.length;
  const pct = Math.round(ctx.program.defaults.deload.weightPercent * 100);
  const started = ctx.state.inProgress?.slots.some((s) => s.sets.some((x) => x.done));
  const ok = await confirmDialog(
    `Your next ${n} workouts use about ${pct}% of your weights with fewer sets. Weights and stages stay where they are.` +
      (started ? " Lifts you've already started today stay as they are, and today doesn't count toward the deload." : ""),
    { title: "Start a deload week?", okLabel: "Start deload" },
  );
  if (ok) ctx.actions.startDeload();
}
