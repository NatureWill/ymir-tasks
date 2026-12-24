// What the host's entry points here import first: the rules and teachers, the object library, and the workbench.
import { resolve } from 'node:path';
import './register';

// The objects in objects/ are the library `ymir-tasks`, which `bun run prepare:objects` builds.
// The stations offer it after Ymir's own `objects` library.
process.env.YMIR_LIBRARIES ??= 'ymir-tasks';
// The module Ymir's build runs first in the workbench's page and worker.
process.env.YMIR_WORKBENCH ??= resolve(import.meta.dir, 'workbench/index.ts');
