import { index, Support, type Rule } from 'ymir/src/sim/rules/rule';

export interface LiftGoal {
  type: 'lift@1';
  object: string;
  minRiseM?: number;
  // Geoms of both hands, named l_ and r_, touch the object while it is held.
  bothHands?: boolean;
  // The object's vertical axis stays within this angle of the world vertical while it is held.
  maxTiltRad?: number;
}
export const defaultMinRiseM = 0.1;
// Whether the robot touches an object with the hand whose geom names start with the prefix.
const touches = (robot: string[], prefix: string) => robot.some((name) => name.startsWith(prefix));
// The robot holds the object at least minRiseM above the height at which it first rested on the table, clear of
// the table and of every other object, for the final 0.5 s. Heights are those of the object frame's origin. A
// goal may also require both hands on the object and a bound on its tilt during those ticks. Without the two
// fields the rule scores and reports exactly what it did before they existed.
export const lift: Rule<LiftGoal, 'riseM' | 'peakRiseM' | 'liftTick' | 'heldTicks', 'peakTiltRad'> = {
  names: 'object',
  metrics: { riseM: 'number', peakRiseM: 'number', liftTick: 'tick?', heldTicks: 'tick', peakTiltRad: 'number?' },
  start(goal, scene) {
    const { spec } = scene,
      target = index(scene, goal.object),
      minRiseM = goal.minRiseM ?? defaultMinRiseM,
      minTiltCos = goal.maxTiltRad === undefined ? -1 : Math.cos(goal.maxTiltRad);
    // Each declared object's height once it has rested on the table for 0.1 s, and its highest rise since.
    const objects = scene.objects.map((_, slot) => ({
      support: new Support(slot, scene),
      restZ: undefined as number | undefined,
      peakRiseM: 0,
    }));
    const rise = (slot: number, z: number) => z - (objects[slot].restZ ?? z);
    let liftTick: number | null = null,
      heldTicks = 0,
      // The smallest cosine of the tilt over the ticks at which the robot carried the object at height.
      peakTiltCos = 1,
      // Why the latest tick at height did not count as held although the robot carried the object there.
      shortfall: 'held_by_one_hand' | 'tilted_while_held' | undefined;
    return {
      observe(tick, m) {
        objects.forEach((o, slot) => {
          const z = m.objects[slot].pose[2];
          o.support.observe(tick, m);
          if (o.restZ === undefined && o.support.stableTicks >= spec.physicsHz / 10) o.restZ = z;
          o.peakRiseM = Math.max(o.peakRiseM, rise(slot, z));
        });
        const o = m.objects[target],
          high = objects[target].restZ !== undefined && rise(target, o.pose[2]) >= minRiseM;
        if (high && liftTick === null) liftTick = tick;
        const carried = high && !o.table && !o.touching.length && o.robot.length > 0,
          [, , , , x, y] = o.pose,
          tiltCos = 1 - 2 * (x * x + y * y);
        if (carried) peakTiltCos = Math.min(peakTiltCos, tiltCos);
        shortfall = !carried
          ? undefined
          : goal.bothHands && !(touches(o.robot, 'l_') && touches(o.robot, 'r_'))
            ? 'held_by_one_hand'
            : tiltCos < minTiltCos
              ? 'tilted_while_held'
              : undefined;
        heldTicks = carried && !shortfall ? heldTicks + 1 : 0;
      },
      summary(m) {
        const reason =
          objects[target].restZ === undefined
            ? 'never_rested'
            : heldTicks >= spec.physicsHz / 2
              ? 'lifted_and_held'
              : heldTicks
                ? 'held_too_briefly'
                : liftTick !== null
                  ? (shortfall ?? 'lifted_not_held')
                  : objects.some((o, slot) => slot !== target && o.peakRiseM >= minRiseM)
                    ? 'other_object_lifted'
                    : 'never_lifted';
        return {
          success: reason === 'lifted_and_held',
          reason,
          metrics: {
            riseM: rise(target, m.objects[target].pose[2]),
            peakRiseM: objects[target].peakRiseM,
            liftTick,
            heldTicks,
            ...(goal.maxTiltRad === undefined ? {} : { peakTiltRad: Math.acos(Math.min(1, peakTiltCos)) }),
          },
        };
      },
    };
  },
};
