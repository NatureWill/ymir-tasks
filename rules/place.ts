import { index, local, type Rule } from 'ymir/src/sim/rules/rule';

export interface PlaceGoal {
  type: 'place@1';
  objects: string[];
  // The marker each object must end on, one per object in the same order.
  zones: string[];
  // Each object also lies with its own +z axis within toleranceRad of the world vertical.
  faceUp: boolean;
  toleranceRad: number;
  // Objects that must not end on any of the zones.
  keepOff: string[];
}
// Every named object ends at rest on the table with its center over its marker zone, face up when the
// goal asks for it, and the robot touches none of them. No object in keepOff has its center over a zone.
// A zone is the horizontal extent of its marker's bounds, in the marker's frame.
export const place: Rule<PlaceGoal, 'placedCount' | 'faceUpCount' | 'intruderCount' | 'stableTicks'> = {
  names: 'objects',
  defaults: { faceUp: false, toleranceRad: (15 * Math.PI) / 180, keepOff: [] },
  metrics: { placedCount: 'number', faceUpCount: 'number', intruderCount: 'number', stableTicks: 'tick' },
  check(goal, declared) {
    if (goal.zones.length !== goal.objects.length)
      return ['/success/zones', 'Name one zone for each object, in the order of objects'];
    if (goal.zones.some((zone) => !declared.find((o) => o.name === zone)?.marker))
      return ['/success/zones', 'Name fixed markers the task places'];
    if (
      goal.keepOff.some(
        (name, i) =>
          goal.objects.includes(name) ||
          goal.keepOff.indexOf(name) !== i ||
          !declared.some((o) => o.name === name && !o.marker)
      )
    )
      return ['/success/keepOff', 'Name distinct objects the task places, other than the objects to place'];
  },
  start(goal, scene) {
    const { spec } = scene,
      slots = goal.objects.map((name) => index(scene, name)),
      zones = goal.zones.map((name) => index(scene, name)),
      others = goal.keepOff.map((name) => index(scene, name)),
      upCos = Math.cos(goal.toleranceRad);
    let state: 'none' | 'some' | 'tilted' | 'blocked' | 'held' | 'moving' | 'resting' = 'none',
      placedCount = 0,
      faceUpCount = 0,
      intruderCount = 0,
      stableTicks = 0;
    return {
      observe(tick, m) {
        // Whether a position lies over the horizontal extent of the marker in this slot.
        const over = (zone: number, position: number[]) => {
          const [low, high] = scene.objects[zone].catalog.boundsM,
            p = local(m.objects[zone].pose, position);
          return low[0] <= p[0] && p[0] <= high[0] && low[1] <= p[1] && p[1] <= high[1];
        };
        const up = (slot: number) => {
          const [, , , , a, b] = m.objects[slot].pose;
          return 1 - 2 * (a * a + b * b) >= upCos;
        };
        const onZone = slots.map((slot, i) => over(zones[i], m.objects[slot].pose)),
          upright = slots.map((slot) => !goal.faceUp || up(slot)),
          bodies = slots.map((slot) => m.objects[slot]);
        placedCount = slots.filter((_, i) => onZone[i] && upright[i]).length;
        faceUpCount = [...slots, ...others].filter(up).length;
        intruderCount = others.filter((slot) => zones.some((zone) => over(zone, m.objects[slot].pose))).length;
        const on = onZone.filter(Boolean).length;
        state =
          on === 0
            ? 'none'
            : on < slots.length
              ? 'some'
              : placedCount < slots.length
                ? 'tilted'
                : intruderCount
                  ? 'blocked'
                  : bodies.some((o) => o.robot.length)
                    ? 'held'
                    : bodies.every((o) => o.table && o.linearSpeed < 0.01 && o.angularSpeed < 0.1)
                      ? 'resting'
                      : 'moving';
        stableTicks = state === 'resting' ? stableTicks + Number(tick > 0) : 0;
      },
      summary() {
        const reason =
          stableTicks >= spec.physicsHz / 10
            ? 'all_placed'
            : {
                none: 'none_placed',
                some: 'some_placed',
                tilted: 'placed_not_face_up',
                blocked: 'other_object_on_zone',
                held: 'placed_but_held',
                moving: 'placed_but_moving',
                resting: 'placed_but_moving',
              }[state];
        return {
          success: reason === 'all_placed',
          reason,
          metrics: { placedCount, faceUpCount, intruderCount, stableTicks },
        };
      },
    };
  },
};
