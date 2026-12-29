# Working on ymir-tasks

Ymir's [instructions](ymir/AGENTS.md) apply here too. This file adds what is specific to this open-source task suite.

## What lives here

- `tasks/<category>/<id>/task.json`: curated open-source tasks organized by primary manipulation skill
  (`deformable` > `tool-use` > `articulated` > `insertion-and-assembly` > `bimanual` > `push-and-reorient` >
  `pick-and-place`).
- `objects/<scene>/<name>.json`: open-source object catalog organized by scene domain (`kitchen`, `home`, `office`,
  `lab`, `workshop`, `games`, `benchmarks`), compiled into the `ymir-tasks` library under Ymir's MuJoCo
  version. Object stems must remain globally unique across this repository and Ymir's built-in `objects` library.
  Do not add numbered copies of one object: place instances with `asset` (and `color`) in the task's scene.
- `assets/local/`: tracked binaries for original models without an external host, seeded into the object cache by
  `scripts/prepare_objects.py`. External assets must be pinned by public HTTPS URL, SHA-256, and license (do not add
  large object meshes/textures to Git LFS).
- **Public OSS hosting (`oss://nw-sim-public-assets`, `oss-cn-beijing`):** License-cleared open-source assets hosted by
  NatureWill live under the dedicated `ymir/` prefix (`ymir/objects/<name>/v<N>/...`, `ymir/looks/...`, and the
  content-addressed mirror `ymir/cache/<sha256>`). `scripts/prepare_objects.py` defaults `YMIR_ASSET_MIRROR` to
  `https://nw-sim-public-assets.oss-cn-beijing.aliyuncs.com/ymir/cache` so downloads unify on anonymous HTTPS OSS while
  retaining upstream provenance URLs and SHA-256 digests in each JSON file. Pass `-- --task <task.json>` or
  `-- --only <names>` (with optional `--merge`) to prepare only the objects needed by a task.
- `rules/`: shared success rules and JSON Schemas used by the curated tasks. Register each rule in `src/register.ts`,
  present it in `src/workbench/goals.ts`, and add its strings to `src/workbench/locale.ts`.
- `catalog/`: machine-readable manifests of the 52 curated tasks and the 70 placeable assets (3 built-in + 67 here)
  (`tasks_52_manifest.json`, `placeable_assets_70.json`, `task_bank.json`) and one start-scene thumbnail for each task
  (`catalog/thumbs/<id>.jpg`). Keep the manifest ranks, `src/workbench/index.ts`, and the thumbnails in the same
  #1-#52 order.
- `ymir/`: pinned Ymir submodule. Do not edit files inside `ymir/` from this repository.

## Running tasks

- The `high` glove grip is the default on `mujoco-wasm` for `bun run sim serve`, `run`, batches, and captures. Do not
  pass `--glove-grip high`. Pass `--glove-grip off` only to keep the package friction.

## Verification

- `bun run prepare:objects` after changing any object or local asset.
- `bun run sync:register` after adding or removing any task `teacher.ts`.
- `bun run check` and `bun run test` for every change, and `bun run test:browser` for workbench changes.
