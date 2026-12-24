import { checkContainer, standing, within } from './contain';
import { index, type Rule } from 'ymir/src/sim/rules/rule';

export interface FifoGoal {
  type: 'fifo@1';
  objects: string[];
  container: string;
}
// How far the container may slide from where it first stood upright.
export const maxShiftM = 0.02;
// Where an object has last been confirmed: inside the container, or on the table outside it.
type Place = 'in' | 'out';
// Every named object comes to lie in the container, and then every one is taken out again, in the order in
// which they went in, and rests on the table outside it. Only measured poses and contacts decide the order:
// an object has gone in when its center has stayed in the container's interior, off the table and untouched
// by the robot, for 0.1 s, and it has come out when it has stayed on the table outside the interior, untouched,
// for 0.1 s. Each event takes the tick at which that stay began. Between events the object keeps its last
// place, so a hand that bumps it or a roll against a wall changes nothing. The order is that of the latest
// entries at the last tick when all the objects were in. The container stands upright on the table within
// maxShiftM of where it first stood upright, throughout.
export const fifo: Rule<
  FifoGoal,
  'enteredCount' | 'removedCount' | 'removedInOrder' | 'filledTick' | 'stableTicks'
> = {
  names: 'objects',
  minObjects: 2,
  metrics: {
    enteredCount: 'number',
    removedCount: 'number',
    removedInOrder: 'number',
    filledTick: 'tick?',
    stableTicks: 'tick',
  },
  check: checkContainer,
  start(goal, scene) {
    const { spec } = scene,
      slots = goal.objects.map((name) => index(scene, name)),
      bin = index(scene, goal.container),
      { catalog } = scene.objects[bin],
      interior = catalog.interiorM!,
      dwell = spec.physicsHz / 10;
    // Each object's confirmed place and the tick its stay there began, and the stay it is in now.
    const objects = slots.map(() => ({
      place: undefined as Place | undefined,
      at: 0,
      stay: undefined as Place | undefined,
      from: 0,
      ticks: 0,
    }));
    let origin: number[] | undefined,
      tipped = false,
      moved = false,
      enteredCount = 0,
      filledTick: number | null = null,
      // The goal's objects in the order they went in by the last time all were in, and those that have come
      // out since and not gone back in.
      order: number[] = [],
      exits: number[] = [],
      stableTicks = 0;
    // The objects out since the container was last full, in the order they came out.
    const removed = () => [...exits].sort((a, b) => objects[a].at - objects[b].at || a - b);
    const inOrder = (out: number[]) => {
      const wrong = out.findIndex((i, k) => i !== order[k]);
      return wrong < 0 ? out.length : wrong;
    };
    return {
      observe(tick, m) {
        const container = m.objects[bin];
        if (standing(container, scene, catalog)) {
          origin ??= container.pose.slice(0, 2);
          moved ||= Math.hypot(container.pose[0] - origin[0], container.pose[1] - origin[1]) > maxShiftM;
        } else tipped ||= origin !== undefined;
        objects.forEach((o, i) => {
          const state = m.objects[slots[i]],
            inside = within(container.pose, interior, state.pose, catalog.interiorRadiusM);
          const stay: Place | undefined = state.robot.length
            ? undefined
            : inside && !state.table
              ? 'in'
              : !inside && state.table
                ? 'out'
                : undefined;
          if (stay !== o.stay) {
            o.stay = stay;
            o.from = tick;
            o.ticks = 0;
          }
          o.ticks += Number(tick > 0);
          if (stay && o.ticks >= dwell && o.place !== stay) {
            o.place = stay;
            o.at = o.from;
            exits = exits.filter((j) => j !== i);
            if (stay === 'out' && order.length) exits.push(i);
          }
        });
        const inside = objects.filter((o) => o.place === 'in').length;
        enteredCount = Math.max(enteredCount, inside);
        if (inside === objects.length) {
          filledTick ??= tick;
          exits = [];
          order = objects.map((_, i) => i).sort((a, b) => objects[a].at - objects[b].at || a - b);
        }
        const out = removed();
        const bodies = [...slots, bin].map((slot) => m.objects[slot]);
        const done =
          origin !== undefined &&
          !tipped &&
          !moved &&
          out.length === objects.length &&
          inOrder(out) === out.length &&
          objects.every((o) => o.stay === 'out') &&
          bodies.every((b) => !b.robot.length && b.linearSpeed < 0.01 && b.angularSpeed < 0.1);
        stableTicks = done ? stableTicks + Number(tick > 0) : 0;
      },
      summary(m) {
        const out = removed(),
          removedInOrder = inOrder(out);
        const touched = [...slots, bin].some((slot) => m.objects[slot].robot.length);
        const reason =
          origin === undefined || tipped
            ? 'container_not_upright'
            : moved
              ? 'container_moved'
              : filledTick === null
                ? 'not_all_entered'
                : removedInOrder < out.length
                  ? 'removed_out_of_order'
                  : out.length < objects.length
                    ? 'not_all_removed'
                    : stableTicks >= dwell
                      ? 'removed_in_order'
                      : touched
                        ? 'removed_but_held'
                        : 'removed_but_moving';
        return {
          success: reason === 'removed_in_order',
          reason,
          metrics: { enteredCount, removedCount: out.length, removedInOrder, filledTick, stableTicks },
        };
      },
    };
  },
};
