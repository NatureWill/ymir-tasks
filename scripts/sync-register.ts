// Writes src/register.generated.ts, which adds each task's teacher to the simulator: `bun run sync:register`, and
// with `--check` compares the file with the tasks and changes nothing. The host scans the directories here, so that
// what the workbench's page bundles is static imports alone.
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dir, '..');
export const generated = 'src/register.generated.ts';

// The module for the teachers under `root`, by task id. A teacher whose first comment starts with `// UNFINISHED` is
// left out.
export async function registration(root: string) {
  const teachers = new Map<string, string>();
  for await (const path of new Bun.Glob('tasks/*/*/teacher.ts').scan(root)) {
    const text = await Bun.file(join(root, path)).text();
    const comment = text.split('\n').find((line) => /^\s*\/\/\s*\S/.test(line));
    if (comment?.trim().startsWith('// UNFINISHED')) continue;
    const directory = path.replace(/\/teacher\.ts$/, '');
    const { id } = await Bun.file(join(root, directory, 'task.json')).json();
    if (typeof id !== 'string' || !/^[a-zA-Z][a-zA-Z0-9]*(-[a-zA-Z0-9]+)*$/.test(id))
      throw new Error(`${directory}/task.json: the id ${JSON.stringify(id)} names no teacher`);
    if (teachers.has(id)) throw new Error(`${directory} and ${teachers.get(id)} both have the task id ${id}`);
    teachers.set(id, directory);
  }
  const rows = [...teachers].sort(([a], [b]) => (a < b ? -1 : 1));
  const name = (id: string) => id.replace(/-(.)/g, (_, letter: string) => letter.toUpperCase()) + 'Teacher';
  return [
    '// Written by `bun run sync:register` from tasks/*/*/teacher.ts. Do not edit it: after a merge conflict here, run the',
    '// command again.',
    "import type { addTaskTeacher } from 'ymir/src/task/teachers';",
    ...rows.map(([id, directory]) => `import { teacher as ${name(id)} } from '../${directory}/teacher';`),
    '',
    'export function registerTaskTeachers(add: typeof addTaskTeacher) {',
    ...(rows.length ? rows.map(([id]) => `  add('${id}', ${name(id)});`) : ['  void add;']),
    '}',
    '',
  ].join('\n');
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  if (args.some((arg) => arg !== '--check')) throw new Error('Usage: bun run sync:register [--check]');
  const file = Bun.file(join(root, generated)),
    text = await registration(root),
    current = (await file.exists()) && (await file.text()) === text;
  if (current) console.error(`${generated} is up to date`);
  else if (args.length) {
    console.error(`${generated} is out of date: run \`bun run sync:register\``);
    process.exitCode = 1;
  } else {
    await Bun.write(file, text);
    console.error(`Wrote ${generated}`);
  }
}
