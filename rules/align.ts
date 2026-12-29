import { index, restHeight, type Rule } from 'ymir/src/sim/rules/rule';

export interface AlignGoal {
  type: 'align@1';
  object: string;
  target: string;
  toleranceM: number;
  toleranceRad: number;
  maxLiftM: number;
}
// Heading of an object frame's x axis about the vertical, from its position and w, x, y, z orientation.
function yaw([, , , w, x, y, z]: number[]) {
  return Math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z));
}
// At the horizon the object lies on the target marker's planar pose, released and at rest on the table
// for 0.1 s, and it was never raised more than maxLiftM above its resting height. The defaults are the
// thresholds of RoboDojo push_T: 7 mm, 7 degrees and a 1 cm lift.
export const align: Rule<AlignGoal, 'positionErrorM' | 'yawErrorRad' | 'peakLiftM' | 'stableTicks'> = {
  names: 'object',
  check(goal, declared) {
    if (!declared.find((o) => o.name === goal.target)?.marker)
      return ['/success/target', 'Name a fixed marker the task places'];
  },
  defaults: { toleranceM: 0.007, toleranceRad: (7 * Math.PI) / 180, maxLiftM: 0.01 },
  metrics: { positionErrorM: 'number', yawErrorRad: 'number', peakLiftM: 'number', stableTicks: 'tick' },
  start(goal, scene) {
    const slot = index(scene, goal.object),
      target = index(scene, goal.target),
      { spec } = scene,
      rest = scene.tableTopM + restHeight(scene.objects[slot].catalog);
    let peakLiftM = 0,
      stableTicks = 0;
    return {
      observe(tick, m) {
        const o = m.objects[slot];
        peakLiftM = Math.max(peakLiftM, o.pose[2] - rest);
        const resting =
          o.table &&
          !o.robot.length &&
          Math.abs(o.pose[2] - rest) < 0.002 &&
          o.linearSpeed < 0.01 &&
          o.angularSpeed < 0.1;
        stableTicks = resting ? stableTicks + Number(tick > 0) : 0;
      },
      summary(m) {
        const o = m.objects[slot],
          t = m.objects[target].pose,
          turn = yaw(o.pose) - yaw(t);
        const positionErrorM = Math.hypot(o.pose[0] - t[0], o.pose[1] - t[1]),
          // A T has no rotational symmetry, so the full heading difference counts.
          yawErrorRad = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
        const reason =
          peakLiftM > goal.maxLiftM
            ? 'lifted_during_episode'
            : o.robot.length
              ? 'still_held'
              : stableTicks < spec.physicsHz / 10
                ? 'still_moving'
                : positionErrorM > goal.toleranceM
                  ? 'out_of_position'
                  : yawErrorRad > goal.toleranceRad
                    ? 'wrong_orientation'
                    : 'aligned_at_rest';
        return {
          success: reason === 'aligned_at_rest',
          reason,
          metrics: { positionErrorM, yawErrorRad, peakLiftM, stableTicks },
        };
      },
    };
  },
};
