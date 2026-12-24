import { index, restHeight, Support, type Rule } from 'ymir/src/sim/rules/rule';

export interface CarryGoal {
  type: 'carry@1';
  object: string;
  target: string;
  toleranceM: number;
  toleranceRad: number;
  minRiseM: number;
  maxTiltRad: number;
}
// How far the object may move on the table after it was set down, by settling or a hand drawing back.
export const slideLimitM = 0.01;
// Whether the robot touches an object with the hand whose geom names start with the prefix.
const touches = (robot: string[], prefix: string) => robot.some((name) => name.startsWith(prefix));
// Heading of an object frame's x axis about the vertical, from its position and w, x, y, z orientation.
const heading = ([, , , w, x, y, z]: number[]) => Math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z));
// Both hands lift the object off the table, at least minRiseM above its resting height, carry it level and set it
// down on the target marker: at the horizon it rests upright on the table for 0.1 s with no robot contact, its
// planar position within toleranceM of the marker's and its heading within toleranceRad of the marker's, counted
// to the nearest half turn, as for a pot with a handle on either side. Every time the object is off the table after
// it first rested, its vertical axis stays within maxTiltRad of the world vertical, and it never hangs from one hand
// or from none for 0.05 s. A carry ends where the object meets the table again. The last carry that rose to
// minRiseM with both hands on the object sets it down, and from there it moves at most slideLimitM on the table,
// so an object pushed onto the marker after it was set down does not pass.
export const carry: Rule<
  CarryGoal,
  'positionErrorM' | 'yawErrorRad' | 'peakRiseM' | 'peakTiltRad' | 'slideM' | 'liftTick' | 'placeTick' | 'stableTicks'
> = {
  names: 'object',
  check(goal, declared) {
    if (!declared.find((o) => o.name === goal.target)?.marker)
      return ['/success/target', 'Name a fixed marker the task places'];
  },
  defaults: { toleranceM: 0.02, toleranceRad: 0.15, minRiseM: 0.03, maxTiltRad: 0.2617993877991494 },
  metrics: {
    positionErrorM: 'number',
    yawErrorRad: 'number',
    peakRiseM: 'number',
    peakTiltRad: 'number',
    slideM: 'number',
    liftTick: 'tick?',
    placeTick: 'tick?',
    stableTicks: 'tick',
  },
  start(goal, scene) {
    const slot = index(scene, goal.object),
      target = index(scene, goal.target),
      { spec } = scene,
      support = new Support(slot, scene),
      rest = scene.tableTopM + restHeight(scene.objects[slot].catalog),
      minTiltCos = Math.cos(goal.maxTiltRad),
      window = spec.physicsHz / 20;
    let rested = false,
      // Whether the object is off the table now, and whether this carry has risen to minRiseM with both hands on it.
      aloft = false,
      lifted = false,
      liftTick: number | null = null,
      placeTick: number | null = null,
      // Where the object stood when the last carry set it down.
      placedAt: number[] | undefined,
      fault: 'dropped' | 'carried_by_one_hand' | 'tilted_while_carried' | undefined,
      peakRiseM = 0,
      peakTiltCos = 1,
      // Ticks in a row off the table held by fewer than two hands, and by none.
      oneHandTicks = 0,
      freeTicks = 0;
    return {
      observe(tick, m) {
        const o = m.objects[slot];
        support.observe(tick, m);
        rested ||= support.stableTicks >= spec.physicsHz / 10;
        if (!rested) return;
        const rise = o.pose[2] - rest;
        peakRiseM = Math.max(peakRiseM, rise);
        if (o.table) {
          // A carry that rose to minRiseM with both hands ends where it meets the table again.
          if (aloft && lifted) {
            placeTick = tick;
            placedAt = o.pose.slice(0, 2);
          }
          aloft = lifted = false;
          oneHandTicks = freeTicks = 0;
          return;
        }
        if (o.touching.length) return;
        aloft = true;
        const both = touches(o.robot, 'l_') && touches(o.robot, 'r_'),
          [, , , , x, y] = o.pose,
          tiltCos = 1 - 2 * (x * x + y * y);
        peakTiltCos = Math.min(peakTiltCos, tiltCos);
        if (both && rise >= goal.minRiseM) {
          lifted = true;
          liftTick ??= tick;
        }
        oneHandTicks = both ? 0 : oneHandTicks + 1;
        freeTicks = o.robot.length ? 0 : freeTicks + 1;
        fault ??=
          freeTicks >= window
            ? 'dropped'
            : oneHandTicks >= window
              ? 'carried_by_one_hand'
              : tiltCos < minTiltCos
                ? 'tilted_while_carried'
                : undefined;
      },
      summary(m) {
        const o = m.objects[slot],
          t = m.objects[target].pose,
          positionErrorM = Math.hypot(o.pose[0] - t[0], o.pose[1] - t[1]),
          turn = heading(o.pose) - heading(t),
          // The nearest half turn: the object reads the same turned about the vertical by half a turn.
          yawErrorRad = Math.abs(Math.atan2(Math.sin(2 * turn), Math.cos(2 * turn))) / 2,
          slideM = placedAt ? Math.hypot(o.pose[0] - placedAt[0], o.pose[1] - placedAt[1]) : 0;
        const reason =
          liftTick === null
            ? 'never_lifted'
            : fault
              ? fault
              : placeTick === null || aloft
                ? 'carried_not_set_down'
                : o.robot.length
                  ? 'still_held'
                  : !support.settled(m)
                    ? 'still_moving'
                    : positionErrorM > goal.toleranceM
                      ? 'out_of_position'
                      : yawErrorRad > goal.toleranceRad
                        ? 'wrong_orientation'
                        : slideM > slideLimitM
                          ? 'slid_after_set_down'
                          : 'carried_and_placed';
        return {
          success: reason === 'carried_and_placed',
          reason,
          metrics: {
            positionErrorM,
            yawErrorRad,
            peakRiseM,
            peakTiltRad: Math.acos(Math.min(1, peakTiltCos)),
            slideM,
            liftTick,
            placeTick,
            stableTicks: support.stableTicks,
          },
        };
      },
    };
  },
};
