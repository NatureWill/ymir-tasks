import type { Workcell } from 'ymir/src/sim/contract';
import { handOf, index, type Rule } from 'ymir/src/sim/rules/rule';

export interface JointGoal {
  type: 'joint@1';
  object: string;
  // A joint of the object, as the workcell lists them, and the range it must reach, in radians for a hinge and
  // meters for a slide. A missing bound leaves that side open.
  joint: string;
  min?: number;
  max?: number;
  // `end`: in the range and at rest when scored. `ever`: in the range at some tick up to then, as a button that
  // springs back is.
  when: 'end' | 'ever';
  // The robot touches no part of the object when scored, nor the tool if the goal names one.
  released: boolean;
  // Another declared object that must do the work: it touches the object, and the robot never touches the
  // joint's part, as a hammer drives a nail. The result then counts the tool's blows.
  tool?: string;
  // At every tick the robot touches the object with one fingertip at most, on the joint's part, as a switch
  // pressed with one fingertip and nothing else of the lamp touched.
  fingertip?: boolean;
  // At every tick the object's origin lies within this distance of where it started, so an object pushed along
  // or tipped over while its part is worked fails.
  maxShiftM?: number;
  // The joint never moves faster than this, in radians or meters per second, as a lid lowered by hand and not let
  // fall shut.
  maxSpeed?: number;
}
// A joint rests when it moves slower than 0.1 rad/s or 10 mm/s, as an object at rest does.
const restSpeed = { hinge: 0.1, slide: 0.01 };
// Checks a range of a joint of a declared object, whose fields lie under `at`: the joint is one of the object's,
// at least one bound is given and the range overlaps the joint's travel.
export function checkJoint(
  goal: Pick<JointGoal, 'joint' | 'min' | 'max'>,
  entry: Workcell['objects'][number],
  at: string
): [field: string, message: string] | undefined {
  const range = entry.joints?.find((j) => j.name === goal.joint)?.range;
  if (!range) return [at + '/joint', 'Name a joint of the object, as the workcell lists them'];
  const { min = range[0], max = range[1] } = goal;
  if (goal.min === undefined && goal.max === undefined) return [at + '/min', 'State min, max or both'];
  if (!(min <= max) || max < range[0] || min > range[1])
    return [at + '/min', 'The goal range must overlap the joint range'];
}
// Whether a joint position lies in a goal range, a missing bound leaving that side open.
export function inRange({ min = -Infinity, max = Infinity }: Pick<JointGoal, 'min' | 'max'>) {
  return (q: number) => q >= min && q <= max;
}
// A blow is the tool coming into contact with the object after it has been apart from it for 0.05 s.
const apartS = 0.05;
// A named joint of an object reaches a range, at the end at rest or at any tick, optionally released, and
// optionally worked by a tool alone.
export const joint: Rule<
  JointGoal,
  'jointPosition' | 'peakPosition' | 'reachTick' | 'stableTicks',
  'blows' | 'peakShiftM' | 'peakSpeed'
> = {
  names: 'object',
  defaults: { when: 'end', released: false },
  metrics: {
    jointPosition: 'number',
    peakPosition: 'number',
    reachTick: 'tick?',
    stableTicks: 'tick',
    blows: 'events?',
    peakShiftM: 'number?',
    peakSpeed: 'number?',
  },
  check(goal, declared) {
    if (goal.tool !== undefined) {
      const tool = declared.find((o) => o.name === goal.tool);
      if (!tool || tool.name === goal.object || tool.marker || tool.fixed)
        return ['/success/tool', 'Name another object the task places that is free to move'];
    }
    return checkJoint(goal, declared.find((o) => o.name === goal.object)!, '/success');
  },
  start(goal, scene) {
    const slot = index(scene, goal.object),
      joints = scene.objects[slot].catalog.joints!,
      k = joints.findIndex((j) => j.name === goal.joint),
      rest = restSpeed[joints[k].kind],
      part = joints[k].name,
      tool = goal.tool === undefined ? -1 : index(scene, goal.tool),
      apart = Math.round(apartS * scene.spec.physicsHz);
    const { min = -Infinity, max = Infinity } = goal;
    const inside = inRange(goal);
    let reachTick: number | null = null,
      stableTicks = 0,
      // The position the joint started at and the farthest it went toward the range.
      direction = 0,
      peak = 0,
      // With a tool: whether the robot ever touched the joint's part, the blows, and ticks since the tool last
      // touched the object.
      touched = false,
      blows = 0,
      away = apart,
      // With fingertip: whether the robot touched the object elsewhere or with more than one fingertip. With
      // maxShiftM: the farthest the object's origin went from where it started.
      elsewhere = false,
      peakShift = 0,
      // With maxSpeed: the fastest the joint moved.
      peakSpeed = 0;
    const start = scene.objects[slot].initial;
    return {
      observe(tick, m) {
        const q = m.objects[slot].joints![k];
        if (goal.fingertip)
          elsewhere ||= Object.entries(m.objects[slot].robotOn ?? {}).some(
            ([on, geoms]) => on !== part || geoms.length > 1 || handOf(scene.spec, geoms[0])?.of !== 'tip'
          );
        if (goal.maxShiftM !== undefined) {
          const [dx, dy, dz] = start.map((v, i) => m.objects[slot].pose[i] - v);
          peakShift = Math.max(peakShift, Math.sqrt(dx * dx + dy * dy + dz * dz));
        }
        if (goal.maxSpeed !== undefined) peakSpeed = Math.max(peakSpeed, Math.abs(m.objects[slot].jointVelocities![k]));
        if (tool >= 0) {
          touched ||= m.objects[slot].robotParts!.includes(part);
          if (m.objects[slot].touching.includes(tool)) {
            if (away >= apart) blows++;
            away = 0;
          } else away++;
        }
        if (direction === 0) {
          const center = Number.isFinite(min) && Number.isFinite(max) ? (min + max) / 2 : Number.isFinite(min) ? Infinity : -Infinity;
          direction = center < q ? -1 : 1;
          peak = q;
        }
        peak = direction > 0 ? Math.max(peak, q) : Math.min(peak, q);
        if (inside(q) && reachTick === null) reachTick = tick;
        const resting = Math.abs(m.objects[slot].jointVelocities![k]) < rest;
        stableTicks = resting ? stableTicks + Number(tick > 0) : 0;
      },
      summary(m) {
        const o = m.objects[slot],
          q = o.joints![k];
        const held = goal.released && o.robot.length > 0,
          toolHeld = goal.released && tool >= 0 && m.objects[tool].robot.length > 0;
        const reason =
          tool >= 0 && touched
            ? 'touched_by_robot'
            : elsewhere
              ? 'touched_elsewhere'
              : goal.maxShiftM !== undefined && peakShift > goal.maxShiftM
                ? 'object_moved'
                : goal.maxSpeed !== undefined && peakSpeed > goal.maxSpeed
                  ? 'moved_too_fast'
                  : goal.when === 'ever'
              ? reachTick === null
                ? 'never_reached'
                : tool >= 0 && blows === 0
                  ? 'tool_never_touched'
                  : held
                    ? 'still_held'
                    : toolHeld
                      ? 'tool_held'
                      : 'joint_reached'
              : !inside(q)
                ? reachTick === null
                  ? 'never_reached'
                  : 'left_range'
                : tool >= 0 && blows === 0
                  ? 'tool_never_touched'
                  : held
                    ? 'still_held'
                    : toolHeld
                      ? 'tool_held'
                      : stableTicks < scene.spec.physicsHz / 10
                        ? 'joint_moving'
                        : 'joint_in_range';
        return {
          success: reason === 'joint_reached' || reason === 'joint_in_range',
          reason,
          metrics: {
            jointPosition: q,
            peakPosition: peak,
            reachTick,
            stableTicks,
            ...(tool >= 0 && { blows }),
            ...(goal.maxShiftM !== undefined && { peakShiftM: peakShift }),
            ...(goal.maxSpeed !== undefined && { peakSpeed }),
          },
        };
      },
    };
  },
};
