// Adds the shared rules and task teachers of this repository to the simulator. It runs on the host, which src/host.ts
// sets up, and in the workbench's page and worker, which src/workbench/index.ts extends.
import { addRule } from 'ymir/src/sim/rules';
import { addTaskTeacher } from 'ymir/src/task/teachers';
import { align } from '../rules/align';
import alignGoal from '../rules/align.schema.json';
import { carry } from '../rules/carry';
import carryGoal from '../rules/carry.schema.json';
import { contain } from '../rules/contain';
import containGoal from '../rules/contain.schema.json';
import { fifo } from '../rules/fifo';
import fifoGoal from '../rules/fifo.schema.json';
import { handover } from '../rules/handover';
import handoverGoal from '../rules/handover.schema.json';
import { joint } from '../rules/joint';
import jointGoal from '../rules/joint.schema.json';
import { lift } from '../rules/lift';
import liftGoal from '../rules/lift.schema.json';
import { place } from '../rules/place';
import placeGoal from '../rules/place.schema.json';
import { sequence } from '../rules/sequence';
import sequenceGoal from '../rules/sequence.schema.json';
import { upright } from '../rules/upright';
import uprightGoal from '../rules/upright.schema.json';
import { registerTaskTeachers } from './register.generated';

// The 10 shared rules beyond Ymir's built-in stack@1. The 52 curated tasks use 9 rule types: stack@1 and 8 of these.
const shared = {
  'lift@1': [lift, liftGoal],
  'contain@1': [contain, containGoal],
  'fifo@1': [fifo, fifoGoal],
  'place@1': [place, placeGoal],
  'joint@1': [joint, jointGoal],
  'upright@1': [upright, uprightGoal],
  'handover@1': [handover, handoverGoal],
  'sequence@1': [sequence, sequenceGoal],
  'carry@1': [carry, carryGoal],
  'align@1': [align, alignGoal],
} as const;

declare module 'ymir/src/sim/rules' {
  interface AddedRules {
    'lift@1': typeof lift;
    'contain@1': typeof contain;
    'fifo@1': typeof fifo;
    'place@1': typeof place;
    'joint@1': typeof joint;
    'upright@1': typeof upright;
    'handover@1': typeof handover;
    'sequence@1': typeof sequence;
    'carry@1': typeof carry;
    'align@1': typeof align;
  }
}

for (const [type, [rule, goal]] of Object.entries(shared)) addRule(type, rule as never, goal);
registerTaskTeachers(addTaskTeacher);
