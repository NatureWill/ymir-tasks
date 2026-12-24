import { index, restHeight, Support, type Rule } from 'ymir/src/sim/rules/rule';

export interface HandoverGoal {
  type: 'handover@1';
  object: string;
  target: string;
  toleranceM: number;
  // The hand that lifts the object and gives it away. Without it either hand may.
  giver?: 'left' | 'right';
  // How far the object's heading may end from the marker's, counted to the nearest half turn, as for a block that
  // reads the same from either end. Without it the object may lie across the marker.
  toleranceRad?: number;
}
// The hands that touch an object, by the prefix of their geoms. Arm links carry other names.
function hands(robot: string[]) {
  return [...new Set(robot.map((name) => name.slice(0, 2)).filter((p) => p === 'l_' || p === 'r_'))];
}
// One hand lifts the object off the table and holds it alone. The other hand then holds it too, the first lets
// go, and the object hangs in the second hand alone, all clear of the table. The second hand sets it on the
// table, and at the horizon it rests there flat and released for 0.1 s with its planar position within
// toleranceM of the target marker's. From the lift to the placement it touches the table nowhere, and it never
// falls free for 0.05 s. The default tolerance is the 3 cm of RoboTwin handover_block. With giver, the hand that
// lifts it is that one, and with toleranceRad the object ends along the marker.
export const handover: Rule<
  HandoverGoal,
  | 'positionErrorM'
  | 'liftTick'
  | 'handoverTick'
  | 'transferTick'
  | 'placeTick'
  | 'bothHeldTicks'
  | 'stableTicks'
> = {
  names: 'object',
  check(goal, declared) {
    if (!declared.find((o) => o.name === goal.target)?.marker)
      return ['/success/target', 'Name a fixed marker the task places'];
  },
  defaults: { toleranceM: 0.03 },
  metrics: {
    positionErrorM: 'number',
    liftTick: 'tick?',
    handoverTick: 'tick?',
    transferTick: 'tick?',
    placeTick: 'tick?',
    bothHeldTicks: 'tick',
    stableTicks: 'tick',
  },
  start(goal, scene) {
    const slot = index(scene, goal.object),
      target = index(scene, goal.target),
      { spec } = scene,
      support = new Support(slot, scene),
      rest = scene.tableTopM + restHeight(scene.objects[slot].catalog);
    let rested = false,
      giver: string | undefined,
      liftTick: number | null = null,
      handoverTick: number | null = null,
      transferTick: number | null = null,
      placeTick: number | null = null,
      fault: 'dropped' | 'table_before_handover' | 'wrong_hand' | undefined,
      freeTicks = 0,
      bothHeldTicks = 0,
      stableTicks = 0;
    return {
      observe(tick, m) {
        const o = m.objects[slot];
        support.observe(tick, m);
        rested ||= support.stableTicks >= spec.physicsHz / 10;
        const resting =
          o.table &&
          !o.robot.length &&
          Math.abs(o.pose[2] - rest) < 0.002 &&
          o.linearSpeed < 0.01 &&
          o.angularSpeed < 0.1;
        stableTicks = resting ? stableTicks + Number(tick > 0) : 0;
        if (!rested || fault || placeTick !== null) return;
        const holding = hands(o.robot);
        if (liftTick === null) {
          if (!o.table && holding.length && o.pose[2] > rest + 0.005) liftTick = tick;
          else return;
        }
        // After the lift, the first table contact places the object if the second hand alone carried it.
        if (o.table) {
          if (transferTick === null) fault = 'table_before_handover';
          else placeTick = tick;
          return;
        }
        freeTicks = o.robot.length || o.touching.length ? 0 : freeTicks + 1;
        if (freeTicks >= spec.physicsHz / 20) fault = 'dropped';
        else if (holding.length === 2 && giver) {
          handoverTick ??= tick;
          bothHeldTicks++;
        } else if (holding.length === 1) {
          giver ??= holding[0];
          if (goal.giver !== undefined && giver !== goal.giver[0] + '_') fault = 'wrong_hand';
          if (handoverTick !== null && holding[0] !== giver) transferTick ??= tick;
        }
      },
      summary(m) {
        const o = m.objects[slot],
          t = m.objects[target].pose;
        const positionErrorM = Math.hypot(o.pose[0] - t[0], o.pose[1] - t[1]),
          heading = ([, , , w, x, y, z]: number[]) => Math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z)),
          turn = heading(o.pose) - heading(t),
          // The nearest half turn: a block reads the same from either end.
          yawErrorRad = Math.abs(Math.atan2(Math.sin(2 * turn), Math.cos(2 * turn))) / 2;
        const reason =
          liftTick === null
            ? 'never_picked_up'
            : fault
              ? fault
              : handoverTick === null
                ? 'no_handover'
                : transferTick === null
                  ? 'handover_incomplete'
                  : placeTick === null
                    ? 'not_placed'
                    : o.robot.length
                      ? 'still_held'
                      : stableTicks < spec.physicsHz / 10
                        ? 'still_moving'
                        : positionErrorM > goal.toleranceM
                          ? 'out_of_position'
                          : goal.toleranceRad !== undefined && yawErrorRad > goal.toleranceRad
                            ? 'wrong_orientation'
                            : 'handed_over_and_placed';
        return {
          success: reason === 'handed_over_and_placed',
          reason,
          metrics: { positionErrorM, liftTick, handoverTick, transferTick, placeTick, bothHeldTicks, stableTicks },
        };
      },
    };
  },
};
