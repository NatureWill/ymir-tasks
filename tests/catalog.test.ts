import { afterAll, beforeAll, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { localManifest, localPhysics } from 'ymir/src/host/local';
import type { Physics } from 'ymir/src/physics/mujoco';
import { assetOf, type Workcell } from 'ymir/src/sim/contract';
import { openEpisode } from 'ymir/src/task/open';
import { resolveTask } from 'ymir/src/task/task';
import { generated, registration } from '../scripts/sync-register';

const root = resolve(import.meta.dir, '..');

interface AssetEntry {
  logicalId: string;
  rawObjectNames: string[];
  library: string;
  massKg: number;
  fixed: boolean;
  hasInterior: boolean;
  joints: string[];
  usedInCurated52: string[];
}

interface TaskEntry {
  rank: number;
  code: string;
  id: string;
  skillCategory: string;
  taskFile: string;
  thumbFile: string;
  ruleType: string;
  assetsRaw: string[];
  prompt: string;
}

let spec: Workcell;
let world: Physics;
let assetsCatalog: { assets: AssetEntry[] };
let tasksManifest: { tasks: TaskEntry[] };

beforeAll(async () => {
  spec = await localManifest();
  world = await localPhysics(spec);
  assetsCatalog = await Bun.file(join(root, 'catalog/placeable_assets_70.json')).json();
  tasksManifest = await Bun.file(join(root, 'catalog/tasks_52_manifest.json')).json();
});

afterAll(() => world?.close());

test('workcell and ymir-tasks object library are compiled on MuJoCo 4.2.0', () => {
  expect(spec.engine).toBe('4.2.0');
  expect(spec.libraries.map((l) => l.id)).toContain('ymir-tasks');
});

test('all 70 placeable assets are compiled cleanly and used by a curated task', () => {
  expect(assetsCatalog.assets).toHaveLength(70);
  const byName = new Map(spec.objects.map((o) => [o.name, o]));

  for (const entry of assetsCatalog.assets) {
    expect(entry.usedInCurated52.length, `${entry.logicalId} is unused`).toBeGreaterThan(0);
    // Each logical asset is one catalog object.
    expect(entry.rawObjectNames).toEqual([entry.logicalId]);
    for (const rawName of entry.rawObjectNames) {
      const obj = byName.get(rawName);
      expect(obj, `missing compiled object ${rawName}`).toBeDefined();
      expect(Math.abs((obj!.massKg ?? 0) - entry.massKg)).toBeLessThan(0.005);
      expect(Boolean(obj!.fixed)).toBe(entry.fixed);
      expect(Boolean(obj!.interiorM)).toBe(entry.hasInterior);
      expect((obj!.joints ?? []).map((j) => j.name)).toEqual(entry.joints);
    }
  }
  // The catalog lists every compiled object of the two libraries, and no other.
  expect(assetsCatalog.assets.map((a) => a.logicalId).sort()).toEqual(spec.objects.map((o) => o.name).sort());
  expect(spec.objects.filter((o) => ['red_block', 'green_block', 'blue_block'].includes(o.name))).toHaveLength(3);
});

test('repeated objects are one catalog object, and the hammer is gone', () => {
  const names = spec.objects.map((o) => o.name);
  expect(names.filter((name) => /^(candy|small_package_box)(_|$)|^hammer$/.test(name)).sort()).toEqual([
    'candy',
    'small_package_box',
  ]);
});

test('tasks place candies and package boxes as instances of one asset', async () => {
  const cases = [
    ['scoop-beans-into-bowl', 'candy', 16, 6],
    ['dv-pour-candies-cup-to-lunchbox', 'candy', 4, 4],
    ['rand-stack-three-packages', 'small_package_box', 3, 0],
  ] as const;
  for (const [id, asset, count, colors] of cases) {
    const entry = tasksManifest.tasks.find((t) => t.id === id)!;
    const task = resolveTask(await Bun.file(join(root, entry.taskFile)).json(), spec);
    const instances = task.scene.objects.filter((o) => o.asset === asset);
    expect(instances).toHaveLength(count);
    expect(new Set(instances.map((o) => o.color).filter(Boolean)).size).toBe(colors);
    // The goal scores the instances by their names in the scene.
    expect((task.success as unknown as { objects: string[] }).objects).toEqual(instances.map((o) => o.name));
    const run = openEpisode(world, task, 42);
    run.advance(600);
    task.scene.objects.forEach((o, i) => {
      if (o.asset !== asset) return;
      const { pose } = run.measured.objects[i];
      expect(Math.hypot(...pose.slice(0, 3).map((v, k) => v - run.spec.scene.objects[i].positionM[k])), o.name).toBeLessThan(0.02);
    });
  }
});

test('all 52 curated tasks resolve cleanly and step without physics errors', async () => {
  expect(tasksManifest.tasks).toHaveLength(52);
  const ids = new Set<string>();

  for (const entry of tasksManifest.tasks) {
    const raw = await Bun.file(join(root, entry.taskFile)).json();
    expect(raw.id).toBe(entry.id);
    expect(raw.schemaVersion).toBe(1);
    expect(raw.robot).toBe('rokae-wuji');
    expect(typeof raw.prompt).toBe('string');
    expect(raw.prompt.length).toBeGreaterThan(0);
    expect(raw.success?.type).toBe(entry.ruleType);
    expect(entry.taskFile).toBe(`tasks/${entry.skillCategory}/${entry.id}/task.json`);
    expect(existsSync(join(root, entry.thumbFile)), `missing thumbnail ${entry.thumbFile}`).toBe(true);
    expect(entry.assetsRaw).toEqual([...new Set<string>(raw.scene.objects.map(assetOf))]);
    expect(ids.has(entry.id)).toBe(false);
    ids.add(entry.id);

    const resolved = resolveTask(raw, spec);
    const seed = Array.isArray(resolved.episodes) ? (resolved.episodes[0]?.seed ?? 42) : (resolved.episodes.seeds[0] ?? 42);
    const run = openEpisode(world, resolved, seed);
    run.advance(20);
    for (const obj of run.measured.objects) {
      expect(obj.pose.every(Number.isFinite)).toBe(true);
    }
  }
});

test('the manifest keeps the delivery order: rank 1, rank 10 and push-t', async () => {
  const { tasks } = tasksManifest;
  expect(tasks.map((t) => t.rank)).toEqual(tasks.map((_, i) => i + 1));
  expect(tasks[0].id).toBe('cx-tower-rgb-red-green-blue');
  expect(tasks[0].ruleType).toBe('stack@1');
  expect(tasks[9].id).toBe('cx-bimanual-lift-dustbin');
  expect(tasks[9].ruleType).toBe('lift@1');

  const pushT = tasks[51];
  expect(pushT.id).toBe('push-t');
  expect(pushT.ruleType).toBe('align@1');
  expect(pushT.skillCategory).toBe('push-and-reorient');
  expect(pushT.assetsRaw).toEqual(['t_block', 't_pad']);
  // align@1 scores the untouched scene: the T block rests on the table, away from its pad.
  const resolved = resolveTask(await Bun.file(join(root, pushT.taskFile)).json(), spec);
  expect(resolved.success).toMatchObject({ type: 'align@1', object: 't_block', target: 't_pad', toleranceM: 0.007 });

  // Every task's objects are in the asset catalog, which marks them as used by that task.
  const used = new Map(assetsCatalog.assets.flatMap((a) => a.rawObjectNames.map((name) => [name, a.usedInCurated52])));
  for (const task of tasks) for (const name of task.assetsRaw) expect(used.get(name), name).toContain(task.id);
});

test('put-bottles-into-bin throws the tomato soup can into the dustbin', async () => {
  const entry = tasksManifest.tasks.find((t) => t.id === 'put-bottles-into-bin')!;
  const raw = await Bun.file(join(root, entry.taskFile)).json();
  expect(raw.scene.objects.map((o: { name: string }) => o.name)).toEqual([
    'mustard_bottle',
    'water_bottle',
    'tomato_soup_can',
    'dustbin',
  ]);
  expect(raw.success.objects).toEqual(['mustard_bottle', 'water_bottle', 'tomato_soup_can']);
  expect(raw.prompt).toContain('tomato soup can');
  expect(entry.assetsRaw).toEqual(['mustard_bottle', 'water_bottle', 'tomato_soup_can', 'dustbin']);
});

test('every finished teacher is registered: `bun run sync:register` is up to date', async () => {
  expect(await Bun.file(join(root, generated)).text()).toBe(await registration(root));
});
