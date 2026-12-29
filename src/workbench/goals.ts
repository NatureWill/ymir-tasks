import { isObject } from 'ymir/src/sim/contract';
import type { AddedRules, Goal } from 'ymir/src/sim/rules';
import { addPresentation, degrees, mm, type Presentation } from 'ymir/src/web/goals';
import { align } from '../../rules/align';
import { carry } from '../../rules/carry';
import { handover } from '../../rules/handover';
import { defaultMinRiseM } from '../../rules/lift';
import { upright } from '../../rules/upright';
import './locale';

const count = (list: unknown) => String(Array.isArray(list) ? list.length : 0);

// How the workbench presents each rule this repository adds: its goal as a sentence and its measurements as a line.
const goals: { [K in keyof AddedRules]: Presentation<Extract<Goal, { type: K }>> } = {
  'upright@1': {
    goal: ({ t, objectName }, { success, object }, short) =>
      (success.up
        ? t(short ? 'goalUprightFaceShort' : 'goalUprightFace').replace('{axis}', String(success.up))
        : t(short ? 'goalUprightShort' : 'goalUpright')
      )
        .replace('{object}', objectName(object))
        .replace('{deg}', degrees(Number(success.toleranceRad ?? upright.defaults!.toleranceRad))),
    metric: ({ t }, _goal, result) =>
      t('tiltedBy').replace('{deg}', degrees(result.tiltRad)).replace('{peak}', degrees(result.peakTiltRad)),
  },
  'lift@1': {
    goal({ t, objectName }, { success, object }, short) {
      const both = success.bothHands === true,
        level = typeof success.maxTiltRad === 'number' && !short;
      return (
        t(both ? (short ? 'goalLiftBothShort' : 'goalLiftBoth') : short ? 'goalLiftShort' : 'goalLift')
          .replace('{object}', objectName(object))
          .replace('{cm}', String(Number((Number(success.minRiseM ?? defaultMinRiseM) * 100).toFixed(2)))) +
        (level ? t('goalLevel').replace('{deg}', degrees(Number(success.maxTiltRad))) : '')
      );
    },
    metric: ({ t }, goal, result) =>
      t('raisedBy')
        .replace('{mm}', mm(result.riseM))
        .replace('{peak}', mm(result.peakRiseM))
        .replace('{goal}', mm(goal.minRiseM ?? defaultMinRiseM)) +
      (typeof result.peakTiltRad === 'number' ? t('tiltedAtMost').replace('{deg}', degrees(result.peakTiltRad)) : ''),
  },
  'contain@1': {
    goal({ t, objectName }, { success }, short) {
      if (typeof success.from === 'string') {
        const n = Array.isArray(success.objects) ? success.objects.length : 0;
        return t(short ? 'goalPourShort' : 'goalPour')
          .replace('{n}', String(n))
          .replace('{min}', String(typeof success.minCount === 'number' ? success.minCount : n))
          .replaceAll('{from}', objectName(success.from))
          .replace('{container}', objectName(String(success.container)));
      }
      if (success.hand === 'left' || success.hand === 'right')
        return t(short ? 'goalContainHandShort' : 'goalContainHand')
          .replace('{hand}', t(`hand_${success.hand}`))
          .replace('{n}', count(success.objects))
          .replace('{container}', objectName(String(success.container)));
      return t(short ? 'goalContainShort' : 'goalContain')
        .replace('{n}', count(success.objects))
        .replace('{container}', objectName(String(success.container)));
    },
    metric: ({ t, objectName }, goal, result) =>
      goal.from !== undefined
        ? t('pouredOf')
            .replace('{n}', String(result.containedCount ?? 0))
            .replace('{total}', String(goal.objects.length))
            .replace('{container}', objectName(goal.container))
            .replace('{table}', String(result.tableCount ?? 0))
            .replace('{source}', String(result.sourceCount ?? 0))
            .replace('{from}', objectName(goal.from))
        : t('containedOf')
            .replace('{n}', String(result.containedCount ?? 0))
            .replace('{total}', String(goal.objects.length))
            .replace('{container}', objectName(goal.container)),
  },
  'fifo@1': {
    goal: ({ t, objectName }, { success }, short) =>
      t(short ? 'goalFifoShort' : 'goalFifo')
        .replace('{n}', count(success.objects))
        .replace('{container}', objectName(String(success.container))),
    metric: ({ t, objectName }, goal, result) =>
      t('removedOf')
        .replace('{n}', String(result.removedInOrder ?? 0))
        .replace('{total}', String(goal.objects.length))
        .replace('{entered}', String(result.enteredCount ?? 0))
        .replace('{container}', objectName(goal.container)),
  },
  'place@1': {
    goal: ({ t }, { success }, short) =>
      t(short ? 'goalPlaceShort' : success.faceUp === true ? 'goalPlaceFaceUp' : 'goalPlace').replace(
        '{n}',
        count(success.objects)
      ),
    metric: ({ t }, goal, result) =>
      t('placedOf').replace('{n}', String(result.placedCount ?? 0)).replace('{total}', String(goal.objects.length)),
  },
  'joint@1': {
    goal({ t, objectName, partName, jointRange, jointValue }, { success, object }, short) {
      const joint = String(success.joint),
        range = jointRange(object, joint, success);
      const tool = typeof success.tool === 'string' ? objectName(success.tool) : undefined;
      if (short)
        return (
          t('goalJointShort').replace('{joint}', partName(joint)).replace('{range}', range) +
          (tool ? t('goalJointToolShort').replace('{tool}', tool) : '')
        );
      return (
        t(success.when === 'ever' ? 'goalJointEver' : 'goalJoint')
          .replace('{joint}', partName(joint))
          .replace('{object}', objectName(object))
          .replace('{range}', range) +
        (tool
          ? t(success.released === true ? 'goalJointToolReleased' : 'goalJointTool').replaceAll('{tool}', tool)
          : success.released === true
            ? t('goalJointReleased')
            : '') +
        (success.fingertip === true ? t('goalJointFingertip').replace('{joint}', partName(joint)) : '') +
        (typeof success.maxShiftM === 'number'
          ? t('goalJointStill')
              .replace('{object}', objectName(object))
              .replace('{mm}', String(Math.round(success.maxShiftM * 1000)))
          : '') +
        (typeof success.maxSpeed === 'number'
          ? t('goalJointGently')
              .replace('{joint}', partName(joint))
              .replace('{speed}', jointValue(object, joint, success.maxSpeed))
          : '')
      );
    },
    metric: ({ t, partName, jointValue }, goal, result) =>
      t('jointAt')
        .replace('{joint}', partName(goal.joint))
        .replace('{value}', jointValue(goal.object, goal.joint, result.jointPosition))
        .replace('{peak}', jointValue(goal.object, goal.joint, result.peakPosition)) +
      (typeof result.blows === 'number' ? t('blowsStruck').replace('{n}', String(result.blows)) : '') +
      (typeof result.peakShiftM === 'number'
        ? t('shiftedAtMost').replace('{mm}', (result.peakShiftM * 1000).toFixed(1))
        : '') +
      (typeof result.peakSpeed === 'number'
        ? t('movedAtMost').replace('{speed}', jointValue(goal.object, goal.joint, result.peakSpeed))
        : ''),
  },
  'handover@1': {
    goal({ t, objectName }, { success, object }, short) {
      const tolerance = Number(success.toleranceM ?? handover.defaults!.toleranceM);
      return t(short ? 'goalHandoverShort' : 'goalHandover')
        .replace('{object}', objectName(object))
        .replace('{target}', objectName(String(success.target)))
        .replace('{mm}', String(Number((tolerance * 1000).toFixed(1))));
    },
    metric: ({ t, spec }, _goal, result) =>
      t('handedOverBy')
        .replace('{mm}', mm(result.positionErrorM))
        .replace('{s}', ((result.bothHeldTicks ?? 0) / spec().physicsHz).toFixed(2)),
  },
  'carry@1': {
    goal({ t, objectName }, { success, object }, short) {
      const defaults = carry.defaults!;
      return t(short ? 'goalCarryShort' : 'goalCarry')
        .replace('{object}', objectName(object))
        .replace('{target}', objectName(String(success.target)))
        .replace('{mm}', String(Number((Number(success.toleranceM ?? defaults.toleranceM) * 1000).toFixed(1))))
        .replace('{turn}', degrees(Number(success.toleranceRad ?? defaults.toleranceRad)))
        .replace('{deg}', degrees(Number(success.maxTiltRad ?? defaults.maxTiltRad)));
    },
    metric: ({ t }, _goal, result) =>
      t('carriedBy')
        .replace('{mm}', mm(result.positionErrorM))
        .replace('{deg}', degrees(result.yawErrorRad))
        .replace('{rise}', mm(result.peakRiseM))
        .replace('{tilt}', degrees(result.peakTiltRad)),
  },
  'sequence@1': {
    goal({ t, objectName, partName, jointRange }, { success }, short) {
      const steps = Array.isArray(success.steps) ? success.steps.filter(isObject) : [];
      if (short) return t('goalSequenceShort').replace('{n}', String(steps.length));
      const text = steps.map(
        (step) =>
          (step.kind === 'inside' || step.kind === 'off' || step.kind === 'on'
            ? t(step.kind === 'inside' ? 'stepInside' : step.kind === 'off' ? 'stepOff' : 'stepOn').replace(
                '{container}',
                objectName(String(step.container))
              )
            : t('stepJoint')
                .replace('{joint}', partName(String(step.joint)))
                .replace('{range}', jointRange(String(step.object), String(step.joint), step))
          ).replace('{object}', objectName(String(step.object))) + (step.keep === true ? t('stepKept') : '')
      );
      return t('goalSequence').replace('{n}', String(steps.length)).replace('{steps}', text.join('; '));
    },
    metric: ({ t }, goal, result) =>
      t('stepsOf')
        .replace('{n}', String(result.stepsReached ?? 0))
        .replace('{total}', String(goal.steps.length))
        .replace('{most}', String(result.mostStepsReached ?? 0)),
  },
  'align@1': {
    goal({ t, objectName }, { success, object }, short) {
      const defaults = align.defaults!;
      return t(short ? 'goalAlignShort' : 'goalAlign')
        .replace('{object}', objectName(object))
        .replace('{target}', objectName(String(success.target)))
        .replace('{mm}', String(Number((Number(success.toleranceM ?? defaults.toleranceM) * 1000).toFixed(1))))
        .replace('{deg}', degrees(Number(success.toleranceRad ?? defaults.toleranceRad)));
    },
    metric: ({ t }, _goal, result) =>
      t('alignedBy')
        .replace('{mm}', mm(result.positionErrorM))
        .replace('{deg}', degrees(result.yawErrorRad))
        .replace('{lift}', mm(result.peakLiftM)),
  },
};

for (const [type, presentation] of Object.entries(goals)) addPresentation(type, presentation as Presentation<Goal>);
