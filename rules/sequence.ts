import type { Measurement } from 'ymir/src/sim/measurement';
import { standing, within } from './contain';
import { checkJoint, inRange } from './joint';
import { index, local, type Rule, type Scene } from 'ymir/src/sim/rules/rule';

// One condition on measured state that a sequence reaches in turn. With `keep`, the condition must go on holding
// once it is reached, through every later step to the end.
export type SequenceStep =
  | {
      kind: 'joint';
      // A joint of the object and the range it lies in, as joint@1 names them.
      object: string;
      joint: string;
      min?: number;
      max?: number;
      keep?: boolean;
    }
  | {
      kind: 'inside';
      // The object's center lies in the container's interior, off the table and untouched by the robot.
      object: string;
      container: string;
      keep?: boolean;
    }
  | {
      kind: 'off';
      // The object touches no part of the container, as a lid taken off a pot.
      object: string;
      container: string;
      keep?: boolean;
    }
  | {
      kind: 'on';
      // The object rests on the container's opening, as a lid put back on a pot: it touches the container and not
      // the table, the robot does not touch it and it is at rest. It stands level with the container, its center
      // within toleranceM horizontally of the middle of the container's interior and its bottom no lower than
      // 5 mm below the interior's top. With maxShiftM, the container stands upright on the table within that
      // horizontal distance of where it started, as a loose pot the lid is put on and that must not be pushed away.
      object: string;
      container: string;
      toleranceM?: number;
      maxShiftM?: number;
      keep?: boolean;
    };
// How far an object put on a container's opening may lie off the middle of its interior unless the step says.
export const onToleranceM = 0.01;
export interface SequenceGoal {
  type: 'sequence@1';
  // The objects the robot must leave released and at rest at the end.
  objects: string[];
  steps: SequenceStep[];
}
// Each step is reached in turn, once its condition has held for 0.1 s after the step before it was reached, and
// takes the tick at which that stay began. A condition that holds before its turn counts for nothing, so a step
// done out of order has to be done again in its place. A kept step whose condition then fails for 0.1 s is lost
// with every step after it, and the sequence goes on from that step. The goal passes once every step is reached
// and the robot has touched none of the goal's objects and all of them have rested, for 0.1 s together.
export const sequence: Rule<
  SequenceGoal,
  'stepsReached' | 'mostStepsReached' | 'completeTick' | 'stableTicks'
> = {
  names: 'objects',
  metrics: { stepsReached: 'number', mostStepsReached: 'number', completeTick: 'tick?', stableTicks: 'tick' },
  check(goal, declared) {
    for (const [i, step] of goal.steps.entries()) {
      const at = `/success/steps/${i}`,
        entry = declared.find((o) => o.name === step.object);
      if (!entry || entry.marker) return [at + '/object', 'Name an object the task places'];
      if (step.kind === 'joint') {
        const problem = checkJoint(step, entry, at);
        if (problem) return problem;
        continue;
      }
      const container = declared.find((o) => o.name === step.container);
      if (!container?.interiorM)
        return [at + '/container', 'Name a container the task places: an object the workcell lists with interiorM'];
      if (step.container === step.object) return [at + '/container', 'Name a container other than the object'];
      if (step.kind !== 'inside' && entry.fixed)
        return [at + '/object', 'Name an object that is free to move on and off its container'];
    }
  },
  start(goal, scene) {
    const dwell = scene.spec.physicsHz / 10,
      slots = goal.objects.map((name) => index(scene, name));
    const conditions = goal.steps.map(condition(scene));
    // The steps before `current` are reached. Each step keeps the tick its last stay began, whether it was lost
    // since it was last reached, and how long its condition has failed since then.
    const steps = goal.steps.map(() => ({ at: 0, lost: false, failing: 0 }));
    // The stay of the next step's condition, from its first tick.
    let stay: { from: number; ticks: number } | undefined,
      current = 0,
      most = 0,
      stableTicks = 0;
    return {
      observe(tick, m) {
        const counted = Number(tick > 0);
        // A kept step that fails for 0.1 s is lost, with every step after it.
        for (let i = 0; i < current; i++) {
          if (!goal.steps[i].keep) continue;
          const step = steps[i];
          step.failing = conditions[i](m) ? 0 : step.failing + counted;
          if (step.failing < dwell) continue;
          step.lost = true;
          current = i;
          stay = undefined;
          break;
        }
        // The next step is reached once its condition has held for 0.1 s.
        if (current < steps.length && !conditions[current](m)) stay = undefined;
        else if (current < steps.length) {
          stay ??= { from: tick, ticks: 0 };
          stay.ticks += counted;
          if (stay.ticks >= dwell) {
            Object.assign(steps[current], { at: stay.from, lost: false, failing: 0 });
            current++;
            most = Math.max(most, current);
            stay = undefined;
          }
        }
        const bodies = slots.map((slot) => m.objects[slot]);
        const clear =
          current === steps.length &&
          bodies.every((o) => !o.robot.length && o.linearSpeed < 0.01 && o.angularSpeed < 0.1);
        stableTicks = clear ? stableTicks + counted : 0;
      },
      summary(m) {
        const next = goal.steps[current];
        const reason = next
          ? steps[current].lost
            ? 'step_undone'
            : `${next.kind}_step_not_reached`
          : stableTicks >= dwell
            ? 'sequence_complete'
            : slots.some((slot) => m.objects[slot].robot.length)
              ? 'sequence_done_but_held'
              : 'sequence_done_but_moving';
        return {
          success: reason === 'sequence_complete',
          reason,
          metrics: {
            stepsReached: current,
            mostStepsReached: most,
            completeTick: next ? null : steps[steps.length - 1].at,
            stableTicks,
          },
        };
      },
    };
  },
};
// The measured condition of a step.
function condition(scene: Scene) {
  return (step: SequenceStep): ((m: Measurement) => boolean) => {
    const slot = index(scene, step.object);
    if (step.kind === 'joint') {
      const k = scene.objects[slot].catalog.joints!.findIndex((j) => j.name === step.joint),
        inside = inRange(step);
      return (m) => inside(m.objects[slot].joints![k]);
    }
    const bin = index(scene, step.container),
      { catalog } = scene.objects[bin];
    if (step.kind === 'off') return (m) => !m.objects[slot].touching.includes(bin);
    if (step.kind === 'on') {
      const [low, high] = catalog.interiorM!,
        middle = [(low[0] + high[0]) / 2, (low[1] + high[1]) / 2],
        bottom = scene.objects[slot].catalog.boundsM[0][2],
        tolerance = step.toleranceM ?? onToleranceM,
        { maxShiftM } = step,
        start = scene.objects[bin].initial;
      return (m) => {
        const object = m.objects[slot],
          container = m.objects[bin],
          at = local(container.pose, object.pose),
          up = local(container.pose, add(object.pose, axisZ(object.pose))).map((v, i) => v - at[i]);
        return (
          object.touching.includes(bin) &&
          !object.table &&
          !object.robot.length &&
          object.linearSpeed < 0.01 &&
          object.angularSpeed < 0.1 &&
          up[2] > levelCos &&
          Math.hypot(at[0] - middle[0], at[1] - middle[1]) <= tolerance &&
          at[2] + bottom >= high[2] - seatM &&
          (maxShiftM === undefined ||
            (standing(container, scene, catalog) &&
              Math.hypot(container.pose[0] - start[0], container.pose[1] - start[1]) <= maxShiftM))
        );
      };
    }
    return (m) => {
      const object = m.objects[slot],
        container = m.objects[bin];
      return (
        !object.table &&
        !object.robot.length &&
        (catalog.fixed === true || standing(container, scene, catalog)) &&
        within(container.pose, catalog.interiorM!, object.pose, catalog.interiorRadiusM)
      );
    };
  };
}
// An object on a container stands within about 5.7 degrees of level with it, and its bottom no lower than this below
// the top of the interior.
const levelCos = 0.995,
  seatM = 0.005;
const add = (p: number[], v: number[]) => [p[0] + v[0], p[1] + v[1], p[2] + v[2]];
// The world direction of the z axis of a pose given as position, then w, x, y, z orientation.
function axisZ(pose: number[]) {
  const [w, x, y, z] = pose.slice(3);
  return [2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)];
}
