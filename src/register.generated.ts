// Written by `bun run sync:register` from tasks/*/*/teacher.ts. Do not edit it: after a merge conflict here, run the
// command again.
import type { addTaskTeacher } from 'ymir/src/task/teachers';

export function registerTaskTeachers(add: typeof addTaskTeacher) {
  void add;
}
