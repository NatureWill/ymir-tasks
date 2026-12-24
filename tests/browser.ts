// The workbench with ymir-tasks in real Chromium: `bun run test:browser`.
import '../src/host';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { inWorkbench } from 'ymir/src/host/browser';

const repository = resolve(import.meta.dir, '..');
const artifacts = join(repository, 'artifacts');
await mkdir(artifacts, { recursive: true });
const out = await mkdtemp(join(artifacts, 'workbench-'));
const manifest: { tasks: { id: string }[] } = await Bun.file(join(repository, 'catalog/tasks_50_manifest.json')).json();

const summary = await inWorkbench(async (page) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  const rows = async () => {
    await page.locator('#task-card').click();
    await page.locator('#task-picker-list .tpk-row').first().waitFor();
    const items = await page.locator('#task-picker-list .tpk-row').evaluateAll((buttons) =>
      buttons.map((b) => ({
        id: (b as HTMLElement).dataset.task!,
        text: (b as HTMLElement).innerText,
        hint: (b as HTMLElement).title,
      }))
    );
    await page.locator('#task-picker-close').click();
    return items;
  };

  const en = await rows();
  await page.locator('#language').click();
  const zh = await rows();
  await page.locator('#language').click();

  for (const list of [en, zh]) {
    assert(list.length >= 50, `expected at least 50 listed tasks, got ${list.length}`);
    for (const entry of manifest.tasks) {
      assert(list.some((row) => row.id === entry.id), `missing task ${entry.id} in workbench picker`);
    }
    for (const row of list) {
      assert(!/@\d|undefined/.test(row.text + row.hint) && row.text.trim().includes('\n'), JSON.stringify(row));
    }
  }
  assert(zh.some((row) => row.text.includes('双臂抬起浅蓝饭盒并悬停')));

  // Select a curated task via the picker UI, then load & step representative scenes covering
  // bimanual, articulated, and tabletop service objects (ho_lunchbox, amber_wash, oat_mug).
  await page.locator('#task-card').click();
  await page.locator('#task-picker-list .tpk-row[data-task="dv-blift-lunchbox"]').click();
  await page.waitForFunction(() => window.ymir?.state().result.task === 'dv-blift-lunchbox');

  const samples = [
    ['dv-blift-lunchbox', 'tasks/bimanual/dv-blift-lunchbox/task.json'],
    ['dv-chain-pump-soap-then-lamp', 'tasks/articulated/dv-chain-pump-soap-then-lamp/task.json'],
    ['cx-plate-oat-mug-coffee-service', 'tasks/pick-and-place/cx-plate-oat-mug-coffee-service/task.json'],
  ] as const;
  for (const [taskId, relPath] of samples) {
    const taskJson = await Bun.file(join(repository, relPath)).json();
    await page.evaluate((input) => window.ymir!.load(input, 42), taskJson);
    await page.waitForFunction((id) => window.ymir?.state().result.task === id, taskId);
    await page.evaluate(() => window.ymir!.step(60));
    await page.screenshot({ path: join(out, `${taskId}.png`) });
  }

  assert.deepEqual(errors, []);
  return { listedTasks: en.length, curatedTasks: manifest.tasks.length };
});

console.log(JSON.stringify({ out, summary }));
