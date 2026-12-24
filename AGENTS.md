# Working on ymir-tasks

Ymir's [instructions](ymir/AGENTS.md) apply here too. This file adds what is specific to this open-source task suite.

## What lives here

- `tasks/<category>/<id>/task.json`: curated open-source tasks organized by primary manipulation skill
  (`deformable` > `tool-use` > `articulated` > `insertion-and-assembly` > `bimanual` > `push-and-reorient` >
  `pick-and-place`).
- `objects/<scene>/<name>.json`: open-source object catalog organized by scene domain (`kitchen`, `home`, `office`,
  `lab`, `workshop`, `games`, `benchmarks`), compiled into the `ymir-tasks` library under Ymir's MuJoCo
  version. Object stems must remain globally unique across this repository and Ymir's built-in `objects` library.
- `assets/local/`: tracked binaries for original models without an external host, seeded into the object cache by
  `scripts/prepare_objects.py`. External assets must be pinned by public HTTPS URL, SHA-256, and license.
- `rules/`: shared success rules and JSON Schemas used by the curated tasks.
- `catalog/`: machine-readable manifests (`tasks_50_manifest.json`, `placeable_assets_73.json`, `task_bank.json`) and
  thumbnails (`catalog/thumbs/`).
- `ymir/`: pinned Ymir submodule. Do not edit files inside `ymir/` from this repository.

## Verification

- `bun run prepare:objects` after changing any object or local asset.
- `bun run sync:register` after adding or removing any task `teacher.ts`.
- `bun run check` and `bun run test` for every change, and `bun run test:browser` for workbench changes.
