import { afterAll, beforeAll, expect, test } from 'bun:test';
import { join, resolve } from 'node:path';
import { localManifest, localPhysics } from 'ymir/src/host/local';
import type { Physics } from 'ymir/src/physics/mujoco';
import type { Workcell } from 'ymir/src/sim/contract';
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
  usedInCurated50: string[];
}

interface TaskEntry {
  rank: number;
  code: string;
  id: string;
  skillCategory: string;
  taskFile: string;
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
  assetsCatalog = await Bun.file(join(root, 'catalog/placeable_assets_73.json')).json();
  tasksManifest = await Bun.file(join(root, 'catalog/tasks_50_manifest.json')).json();
});

afterAll(() => world?.close());

test('workcell and ymir-tasks object library are compiled on MuJoCo 4.2.0', () => {
  expect(spec.engine).toBe('4.2.0');
  expect(spec.libraries.map((l) => l.id)).toContain('ymir-tasks');
});

test('all 73 logical placeable assets (95 raw objects) are compiled cleanly', () => {
  expect(assetsCatalog.assets).toHaveLength(73);
  const byName = new Map(spec.objects.map((o) => [o.name, o]));

  let rawCount = 0;
  for (const entry of assetsCatalog.assets) {
    for (const rawName of entry.rawObjectNames) {
      rawCount++;
      const obj = byName.get(rawName);
      expect(obj, `missing compiled object ${rawName}`).toBeDefined();
      expect(Math.abs((obj!.massKg ?? 0) - entry.massKg)).toBeLessThan(0.005);
      expect(Boolean(obj!.fixed)).toBe(entry.fixed);
      expect(Boolean(obj!.interiorM)).toBe(entry.hasInterior);
      expect((obj!.joints ?? []).map((j) => j.name)).toEqual(entry.joints);
    }
  }
  expect(rawCount).toBe(95);
});

test('all 50 curated tasks resolve cleanly and step without physics errors', async () => {
  expect(tasksManifest.tasks).toHaveLength(50);
  const ids = new Set<string>();

  for (const entry of tasksManifest.tasks) {
    const raw = await Bun.file(join(root, entry.taskFile)).json();
    expect(raw.id).toBe(entry.id);
    expect(raw.schemaVersion).toBe(1);
    expect(raw.robot).toBe('rokae-wuji');
    expect(typeof raw.prompt).toBe('string');
    expect(raw.prompt.length).toBeGreaterThan(0);
    expect(raw.success?.type).toBe(entry.ruleType);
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

test('every finished teacher is registered: `bun run sync:register` is up to date', async () => {
  expect(await Bun.file(join(root, generated)).text()).toBe(await registration(root));
});
