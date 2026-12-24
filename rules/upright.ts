import { index, Support, type Rule } from 'ymir/src/sim/rules/rule';

// An axis of the object's own frame, by its sign and letter.
export type Axis = '+x' | '-x' | '+y' | '-y' | '+z' | '-z';
export interface UprightGoal {
  type: 'upright@1';
  object: string;
  // How far the object's axis that must point up may lean from the world vertical.
  toleranceRad: number;
  // The object's own axis that must point up, as the face a block is to show on top. Without it, +z.
  up?: Axis;
  // How far above where it started the object's origin must have risen at some tick: it was picked up, not
  // tumbled over on the table. Without it, any way to the end counts.
  liftM?: number;
}
// An object that lay tipped over stands upright on the table, released and at rest.
export const upright: Rule<UprightGoal, 'tiltRad' | 'peakTiltRad' | 'stableTicks'> = {
  names: 'object',
  defaults: { toleranceRad: (25 * Math.PI) / 180 },
  metrics: { tiltRad: 'number', peakTiltRad: 'number', stableTicks: 'tick' },
  start(goal, scene) {
    const slot = index(scene, goal.object),
      support = new Support(slot, scene),
      { spec } = scene,
      { catalog, initial } = scene.objects[slot],
      up = goal.up ?? '+z',
      sign = up[0] === '-' ? -1 : 1,
      axis = 'xyz'.indexOf(up[1]);
    // The angle between the object's axis and the world vertical, from its orientation w, x, y, z: the world z
    // component of that axis, signed.
    const tilt = (pose: number[]) => {
      const [w, x, y, z] = pose.slice(3),
        rise = axis === 0 ? 2 * (x * z - w * y) : axis === 1 ? 2 * (y * z + w * x) : 1 - 2 * (x * x + y * y);
      return Math.acos(Math.max(-1, Math.min(1, sign * rise)));
    };
    // Standing on the face opposite that axis, the origin is this far above the table.
    const restHeight = sign > 0 ? -catalog.boundsM[0][axis] : catalog.boundsM[1][axis];
    let peakTiltRad = 0,
      lifted = goal.liftM === undefined;
    return {
      observe(tick, m) {
        support.observe(tick, m);
        const pose = m.objects[slot].pose;
        peakTiltRad = Math.max(peakTiltRad, tilt(pose));
        if (!lifted && pose[2] - initial[2] >= goal.liftM!) lifted = true;
      },
      summary(m) {
        const o = m.objects[slot],
          tiltRad = tilt(o.pose);
        // Standing, its origin is at its resting height above the table. A lean within the tolerance lifts it
        // by a few millimeters at most.
        const standing = tiltRad <= goal.toleranceRad && Math.abs(o.pose[2] - scene.tableTopM - restHeight) < 0.01;
        const reason =
          peakTiltRad <= goal.toleranceRad
            ? 'never_tipped'
            : !lifted
              ? 'not_picked_up'
              : !standing
                ? 'not_upright'
                : o.robot.length
                  ? 'upright_but_held'
                  : support.stableTicks < spec.physicsHz / 10
                    ? 'upright_not_at_rest'
                    : 'upright_at_rest';
        return {
          success: reason === 'upright_at_rest',
          reason,
          metrics: { tiltRad, peakTiltRad, stableTicks: support.stableTicks },
        };
      },
    };
  },
};
