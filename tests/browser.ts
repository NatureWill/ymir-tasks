// The workbench with ymir-tasks in real Chromium: `bun run test:browser`.
import '../src/host';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { openWorkbenchSession } from 'ymir/src/host/browser';

const repository = resolve(import.meta.dir, '..');
const artifacts = join(repository, 'artifacts');
await mkdir(artifacts, { recursive: true });
const out = await mkdtemp(join(artifacts, 'workbench-'));
const manifest: { tasks: { id: string }[] } = await Bun.file(join(repository, 'catalog/tasks_52_manifest.json')).json();

await using session = await openWorkbenchSession();
const taskPage = session.inPage(async (page) => {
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
    // The picker offers no Teacher filter or badge.
    assert.equal(await page.locator('#task-filters [data-filter="teacher"]').count(), 0);
    assert.equal(await page.locator('#task-picker .tpk-badge.teacher').count(), 0);
    assert(!/Teacher|有示教/.test(await page.locator('#task-picker').innerText()));
    await page.locator('#task-picker-close').click();
    return items;
  };

  // Evaluation offers no Teacher policy.
  assert.equal(await page.locator('#policy').count(), 1);
  assert.equal(await page.locator('#policy [data-value="teacher"]').count(), 0);

  const en = await rows();
  await page.locator('#language').click();
  const zh = await rows();
  await page.locator('#language').click();

  for (const list of [en, zh]) {
    // The picker lists Ymir's two built-in stacking examples, then the 52 curated tasks in their delivery order.
    assert.equal(list.length, 54);
    assert.deepEqual(
      list.map((row) => row.id),
      ['stack-blocks', 'stack-three-blocks', ...manifest.tasks.map((entry) => entry.id)]
    );
    for (const absent of ['drop-block', 'push-block']) {
      assert(!list.some((row) => row.id === absent), `${absent} is in the workbench picker`);
    }
    for (const row of list) {
      assert(!/@\d|undefined/.test(row.text + row.hint) && row.text.trim().includes('\n'), JSON.stringify(row));
    }
    const curated = list.slice(2).map((row) => row.id);
    assert.equal(curated[0], 'cx-tower-rgb-red-green-blue');
    assert.equal(curated[9], 'cx-bimanual-lift-dustbin');
    assert.equal(curated[51], 'push-t');
  }
  assert(en.some((row) => row.id === 'cx-tower-rgb-red-green-blue' && row.text.includes('Ordered 3-Block Tower')));
  assert(zh.some((row) => row.id === 'cx-tower-rgb-red-green-blue' && row.text.includes('按序搭三块积木塔')));
  assert(zh.some((row) => row.id === 'cx-bimanual-lift-dustbin' && row.text.includes('双臂抬起圆柱垃圾桶')));
  // push-t shows the goal of the align@1 rule in both languages.
  const pushT = (rows: typeof en) => rows.find((row) => row.id === 'push-t')!.text;
  assert(pushT(en).includes('Push T-Block onto Target Pad'), pushT(en));
  assert(pushT(en).includes('Push the red T-shaped block onto the gray T-shaped pad to within 7 mm and 7°'), pushT(en));
  assert(pushT(zh).includes('推 T 形块精准对位'), pushT(zh));
  assert(pushT(zh).includes('把红色 T 形块推到灰色 T 形目标垫上，位置相差不超过 7 毫米、朝向相差不超过 7°'), pushT(zh));

  // Select the first curated task via the picker UI, then load & step representative scenes covering stacking,
  // bimanual lifting, articulated parts, the swapped-in tomato soup can, the align@1 rule, and several instances of
  // one asset (red_block, dustbin, pot, v5_dual_stove, mustard_bottle, t_block, candy, small_package_box).
  await page.locator('#task-card').click();
  await page.locator('#task-picker-list .tpk-row[data-task="cx-tower-rgb-red-green-blue"]').click();
  await page.waitForFunction(() => window.ymir?.state().result.task === 'cx-tower-rgb-red-green-blue');

  const samples = [
    ['cx-tower-rgb-red-green-blue', 'tasks/pick-and-place/cx-tower-rgb-red-green-blue/task.json'],
    ['cx-bimanual-lift-dustbin', 'tasks/bimanual/cx-bimanual-lift-dustbin/task.json'],
    ['lift-pot', 'tasks/bimanual/lift-pot/task.json'],
    ['artic-turn-v5-stove-right-knob', 'tasks/articulated/artic-turn-v5-stove-right-knob/task.json'],
    ['put-bottles-into-bin', 'tasks/pick-and-place/put-bottles-into-bin/task.json'],
    ['push-t', 'tasks/push-and-reorient/push-t/task.json'],
    ['pick-up-object', 'tasks/pick-and-place/pick-up-object/task.json'],
    ['rand-stack-three-packages', 'tasks/pick-and-place/rand-stack-three-packages/task.json'],
    ['scoop-beans-into-bowl', 'tasks/tool-use/scoop-beans-into-bowl/task.json'],
    ['dv-pour-candies-cup-to-lunchbox', 'tasks/tool-use/dv-pour-candies-cup-to-lunchbox/task.json'],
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

// Scene Builder shows each repeated object as one card, and each click of the card places one more instance. It has a
// page of its own, because an episode that has started locks it.
const builderPage = session.inPage(async (page) => {
  page.setDefaultTimeout(15000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const holds = (n: number) => page.waitForFunction((n) => window.ymir!.state().sample.objectPoses.length === n, n);
  await page.locator('#scene-builder-open').click();
  await page.locator('#scene-builder-pane').waitFor();
  await page.locator('#sb-clear').click();
  await holds(0);
  const cards = await page
    .locator('#sb-grid .sb-card')
    .evaluateAll((all) => all.map((card) => (card as HTMLElement).dataset.object!));
  assert.equal(cards.length, 70);
  assert.deepEqual(cards.filter((name) => /^(candy|small_package_box)(_|$)|^hammer$/.test(name)).sort(), [
    'candy',
    'small_package_box',
  ]);
  let placed = 0;
  for (const [asset, label] of [
    ['candy', 'candy'],
    ['small_package_box', 'small package box'],
  ]) {
    const card = page.locator(`#sb-grid .sb-card[data-object="${asset}"]`);
    assert.equal(await card.locator('.sb-card-name').innerText(), label);
    for (const count of [1, 2]) {
      await card.click();
      await holds(++placed);
      assert.equal(await card.locator('.sb-card-count').innerText(), `×${count}`);
    }
  }
  assert.deepEqual(
    await page
      .locator('#sb-placed-list [data-select-obj]')
      .evaluateAll((chips) => chips.map((chip) => (chip as HTMLElement).dataset.selectObj)),
    ['candy', 'candy_2', 'small_package_box', 'small_package_box_2']
  );
  assert(await page.locator('#message').isHidden());
  await page.locator('#sb-save').click();
  await page.locator('#scene-builder-pane').waitFor({ state: 'hidden' });
  // Custom scenes built in Evaluate stay in Natura-1 and can enter and exit Script debug cleanly.
  assert(await page.locator('#remote-policy-settings').isVisible());
  assert(await page.locator('#script-mode').isHidden());
  await page.locator('#inspect').click();
  await page.locator('#script-debug').check();
  await page.locator('#script-mode').waitFor({ state: 'visible' });
  await page.locator('#script-mode').click();
  await page.locator('#script-mode').waitFor({ state: 'hidden' });
  assert(await page.locator('#remote-policy-settings').isVisible());
  await page.locator('#script-debug').check();
  await page.locator('#script-mode').waitFor({ state: 'visible' });
  await page.evaluate(() => window.ymir!.step(60));
  await page.screenshot({ path: join(out, 'scene-builder-instances.png') });
  assert.deepEqual(errors, []);
  return { cards: cards.length, placed };
});

const [summary, sceneBuilder] = await Promise.all([taskPage, builderPage]);
console.log(JSON.stringify({ out, summary, sceneBuilder }));
if (Bun.env.YMIR_KEEP_ARTIFACTS !== '1') await rm(out, { recursive: true, force: true });
