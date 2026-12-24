import type { Vec3 } from 'ymir/src/sim/contract';
import type { ObjectState } from 'ymir/src/sim/measurement';
import { index, local, restHeight, Stillness, type Rule, type Scene } from 'ymir/src/sim/rules/rule';

export interface ContainGoal {
  type: 'contain@1';
  objects: string[];
  container: string;
  // At least this many of the objects end in the container. Without it, all of them.
  minCount?: number;
  // Another container the objects are poured from, which ends upright on the table, released and empty.
  from?: string;
  // A named point of the container that the interior is moved to along the container's floor: one of several
  // alike openings, as a hole of a rack.
  site?: string;
  // The container ends within this horizontal distance of where it started.
  maxShiftM?: number;
  // Other objects of the scene that end where they started, within `leaveM` along the table, 3 cm without it.
  leave?: string[];
  leaveM?: number;
  // Another object that the objects are carried in, as the spoon they are scooped with: an object counts in the
  // container only once that object, lifted clear, has carried it, and the robot ends touching it no more.
  carriedBy?: string;
  // The speeds below which the objects and the container count as at rest, 10 mm/s and 0.1 rad/s without them.
  restSpeedMS?: number;
  restTurnRadS?: number;
  // The hand that does the task: the other hand and its arm touch neither the objects nor the container.
  hand?: 'left' | 'right';
}
// The container's vertical axis stays within about 5.7 degrees of the world vertical.
const uprightCos = 0.995;
// Whether a container stands upright on the table at its resting height.
export function standing(container: ObjectState, scene: Scene, catalog: Scene['objects'][number]['catalog']) {
  const [, , , , a, b] = container.pose;
  return (
    container.table &&
    1 - 2 * (a * a + b * b) > uprightCos &&
    Math.abs(container.pose[2] - scene.tableTopM - restHeight(catalog)) < 0.002
  );
}
// Whether a world point lies in a container's interior, a box in the frame of the container's pose, and with a
// radius within that distance of the box's vertical axis, as in a round container.
export function within(pose: number[], [low, high]: [Vec3, Vec3], point: number[], radius?: number) {
  const p = local(pose, point),
    u = p[0] - (low[0] + high[0]) / 2,
    v = p[1] - (low[1] + high[1]) / 2;
  return p.every((w, k) => low[k] <= w && w <= high[k]) && (radius === undefined || u * u + v * v <= radius * radius);
}
// A goal's container is a declared object with an interior, and not one of the goal's objects.
export function checkContainer(
  goal: Pick<ContainGoal, 'objects' | 'container'>,
  declared: Scene['objects'][number]['catalog'][]
): [field: string, message: string] | undefined {
  const container = declared.find((o) => o.name === goal.container);
  if (!container) return ['/success/container', 'Name an object the task places'];
  if (!container.interiorM)
    return ['/success/container', 'Name a container: an object the workcell lists with interiorM'];
  if (goal.objects.includes(goal.container))
    return ['/success/objects', 'List the objects to contain without their container'];
}
// Every named object's center lies in the container's interior and the container, not the table,
// carries it. The container stands upright on the table, the robot touches none of them and all
// of them have rested for 0.1 s. With minCount, that many of them suffice. With from, the objects
// are poured from that container, which ends standing upright on the table, released, with none of
// them in it or under it, and rest is judged by motion over the rest window, because light objects
// in a cup vibrate in place faster than the per-tick thresholds. With maxShiftM, the container ends
// within that distance of where it started. With leave, each of those other objects ends within leaveM of where
// it started, so that taking the named object and leaving the rest is what passes. With site, the interior is
// moved along the container's floor until its middle stands under that named point of the container. With hand,
// a touch of the other hand or its arm on an object or the container at any tick fails the goal. With carriedBy,
// an object counts in the container only once that other object, off the table and touching nothing but the robot
// and the goal's objects, has carried it, directly or through other objects, untouched by the robot: sweets scooped
// with a spoon, and not poured from their jar or taken by hand. The robot then lets go of that object too.
export const contain: Rule<ContainGoal, 'containedCount' | 'stableTicks', 'tableCount' | 'sourceCount'> = {
  names: 'objects',
  metrics: { containedCount: 'number', stableTicks: 'tick', tableCount: 'count?', sourceCount: 'count?' },
  check(goal, declared) {
    const problem = checkContainer(goal, declared);
    if (problem) return problem;
    if (goal.site !== undefined && !declared.find((o) => o.name === goal.container)!.sites?.some((s) => s.name === goal.site))
      return ['/success/site', 'Name a site of the container'];
    if (goal.minCount !== undefined && goal.minCount > goal.objects.length)
      return ['/success/minCount', 'Ask for at most as many objects as the goal lists'];
    const stray = goal.leave?.find(
      (name) => !declared.some((o) => o.name === name) || name === goal.container || goal.objects.includes(name)
    );
    if (stray !== undefined)
      return ['/success/leave', 'Leave objects the task places, other than the objects and the container of the goal'];
    if (
      goal.carriedBy !== undefined &&
      (!declared.some((o) => o.name === goal.carriedBy) ||
        goal.carriedBy === goal.container ||
        goal.carriedBy === goal.from ||
        goal.objects.includes(goal.carriedBy))
    )
      return ['/success/carriedBy', 'Carry the objects in another object the task places, not one of the goal\'s'];
    if (goal.from === undefined) return;
    if (goal.restSpeedMS !== undefined || goal.restTurnRadS !== undefined)
      return ['/success/restSpeedMS', 'A pour judges rest by motion over a window, not by rest speeds'];
    const source = declared.find((o) => o.name === goal.from);
    if (!source?.interiorM)
      return ['/success/from', 'Name another container the task places: an object the workcell lists with interiorM'];
    if (goal.from === goal.container || goal.objects.includes(goal.from))
      return ['/success/from', 'Pour from a container other than the goal\'s container and objects'];
  },
  start(goal, scene) {
    const { spec } = scene,
      slots = goal.objects.map((name) => index(scene, name)),
      bin = index(scene, goal.container),
      { catalog } = scene.objects[bin],
      at = catalog.sites?.find((s) => s.name === goal.site)?.posM,
      interior: [Vec3, Vec3] = at
        ? (catalog.interiorM!.map((corner) =>
            corner.map((v, k) => (k < 2 ? v + at[k] - (catalog.interiorM![0][k] + catalog.interiorM![1][k]) / 2 : v))
          ) as [Vec3, Vec3])
        : catalog.interiorM!,
      from = goal.from === undefined ? -1 : index(scene, goal.from),
      need = goal.minCount ?? slots.length,
      left = (goal.leave ?? []).map((name) => index(scene, name)),
      leaveM = goal.leaveM ?? 0.03,
      tool = goal.carriedBy === undefined ? -1 : index(scene, goal.carriedBy),
      bodies = [...slots, bin, ...(from < 0 ? [] : [from])],
      stillness = from < 0 ? undefined : new Stillness(bodies, spec),
      slow = goal.restSpeedMS ?? 0.01,
      turning = goal.restTurnRadS ?? 0.1,
      // The geoms of the limb the goal does not let work, named for their side: they start with l_ or r_, or with
      // left_ or right_ as some stations name the hand's parts, or hold _left_ or _right_ as the arm's links do.
      other = goal.hand === undefined ? undefined : goal.hand === 'left' ? 'right' : 'left',
      byOther = (geom: string) =>
        geom.startsWith(other![0] + '_') || geom.startsWith(other + '_') || geom.includes('_' + other + '_');
    let state:
        | 'tipped'
        | 'shifted'
        | 'disturbed'
        | 'source_tipped'
        | 'source_held'
        | 'left'
        | 'uncarried'
        | 'other_hand'
        | 'none'
        | 'some'
        | 'held'
        | 'moving'
        | 'resting' = 'none',
      inside = 0,
      onTable = 0,
      inSource = 0,
      stableTicks = 0,
      // Whether the other hand has touched an object or the container.
      otherHand = false,
      // The objects the tool has carried so far.
      carried = new Set<number>(),
      // Ticks in a row at which everything but rest holds, the robot touching none of the bodies.
      releasedTicks = 0;
    return {
      observe(tick, m) {
        const container = m.objects[bin],
          upright = standing(container, scene, catalog);
        stillness?.observe(tick, m);
        // Off the table, each object rests on the container or on a named object that does.
        const supported = new Set<number>();
        for (let grown = true; grown;) {
          grown = false;
          for (const slot of slots) {
            const o = m.objects[slot];
            if (
              !supported.has(slot) &&
              !o.table &&
              o.touching.some((other) => other === bin || supported.has(other))
            ) {
              supported.add(slot);
              grown = true;
            }
          }
        }
        // The tool carries what rests on it, directly or through other objects, untouched by the robot and touching
        // nothing else, while the tool is off the table and touches nothing but the robot and the goal's objects.
        if (tool >= 0 && !m.objects[tool].table && m.objects[tool].touching.every((other) => slots.includes(other))) {
          const borne = new Set<number>();
          for (let grown = true; grown;) {
            grown = false;
            for (const slot of slots) {
              const o = m.objects[slot];
              if (
                !borne.has(slot) &&
                !o.table &&
                !o.robot.length &&
                o.touching.every((other) => other === tool || slots.includes(other)) &&
                o.touching.some((other) => other === tool || borne.has(other))
              ) {
                borne.add(slot);
                grown = true;
              }
            }
          }
          borne.forEach((slot) => carried.add(slot));
        }
        const reached = slots.filter(
            (slot) =>
              supported.has(slot) &&
              within(container.pose, interior, m.objects[slot].pose, catalog.interiorRadiusM)
          ),
          contained = tool < 0 ? reached : reached.filter((slot) => carried.has(slot));
        inside = contained.length;
        onTable = slots.filter((slot) => m.objects[slot].table && !contained.includes(slot)).length;
        let sourceUpright = true;
        if (from >= 0) {
          const source = m.objects[from],
            { boundsM: [low, high], interiorRadiusM } = scene.objects[from].catalog;
          sourceUpright = standing(source, scene, scene.objects[from].catalog);
          // In the source or under it: within its footprint, below its rim. A round source's footprint is the
          // circle within its bounds.
          const round = interiorRadiusM === undefined ? undefined : Math.min(high[0] - low[0], high[1] - low[1]) / 2;
          inSource = slots.filter((slot) =>
            within(source.pose, [[low[0], low[1], -Infinity], high], m.objects[slot].pose, round)
          ).length;
        }
        const states = bodies.map((slot) => m.objects[slot]),
          [dx, dy] = [0, 1].map((k) => container.pose[k] - scene.objects[bin].initial[k]),
          shift = Math.sqrt(dx * dx + dy * dy);
        state = !upright
          ? 'tipped'
          : goal.maxShiftM !== undefined && shift > goal.maxShiftM
            ? 'shifted'
            : !sourceUpright
              ? 'source_tipped'
              : from >= 0 && m.objects[from].robot.length
                ? 'source_held'
                : inSource
                  ? 'left'
                  : inside < need && reached.length >= need
                    ? 'uncarried'
                    : !inside
                    ? 'none'
                    : inside < need
                      ? 'some'
                      : states.some((o) => o.robot.length) || (tool >= 0 && m.objects[tool].robot.length > 0)
                        ? 'held'
                        : (stillness ? stillness.still() : states.every((o) => o.linearSpeed < slow && o.angularSpeed < turning))
                          ? 'resting'
                          : 'moving';
        // An object the goal leaves alone stands away from where it started.
        const away = (slot: number) =>
          Math.hypot(...[0, 1].map((k) => m.objects[slot].pose[k] - scene.objects[slot].initial[k])) > leaveM;
        if (state !== 'tipped' && state !== 'shifted' && left.some(away)) state = 'disturbed';
        otherHand ||= other !== undefined && [...slots, bin].some((slot) => m.objects[slot].robot.some(byOther));
        if (otherHand) state = 'other_hand';
        stableTicks = state === 'resting' ? stableTicks + Number(tick > 0) : 0;
        releasedTicks = state === 'resting' || state === 'moving' ? releasedTicks + Number(tick > 0) : 0;
      },
      summary() {
        // Motion over the window already looks back 0.1 s: rest at every tick of the window implies it.
        const rested = stillness
          ? state === 'resting' && releasedTicks >= spec.physicsHz / 10
          : stableTicks >= spec.physicsHz / 10;
        const reason = rested
          ? inside < slots.length
            ? 'enough_contained'
            : 'all_contained'
          : {
              tipped: 'container_not_upright',
              shifted: 'container_moved',
              uncarried: 'contained_not_carried',
              disturbed: 'others_moved',
              source_tipped: 'source_not_upright',
              source_held: 'source_held',
              left: 'left_in_source',
              other_hand: 'other_hand_used',
              none: 'none_contained',
              some: 'some_contained',
              held: 'contained_but_held',
              moving: 'contained_but_moving',
              resting: 'contained_but_moving',
            }[state];
        return {
          success: rested,
          reason,
          metrics: {
            containedCount: inside,
            stableTicks,
            ...(from >= 0 && { tableCount: onTable, sourceCount: inSource }),
          },
        };
      },
    };
  },
};
