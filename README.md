# ymir-tasks

Curated open-source benchmark suite for the [Ymir](https://github.com/NatureWill/Ymir) simulator: **52 diverse
manipulation tasks** and **70 placeable assets** verified against Ymir's
MuJoCo **4.2.0** + Three.js workcell and ready to evaluate with **Natura-1** physical foundation model policies,
VLM-orchestrated execution, and MCP agents. [中文说明](README.zh-CN.md)

## Repository layout

| Directory | Holds |
| --- | --- |
| `tasks/` | The 52 curated tasks grouped by manipulation skill (`tasks/<category>/<id>/task.json`). |
| `objects/` | 67 assets, one catalog JSON file each, grouped by scene (`objects/<scene>/<name>.json`); combined with Ymir's built-in `objects` library (`red_block`, `green_block`, `blue_block`), this provides all 70 assets. A scene places several instances of one asset by giving each its own `name` and the shared `asset`, with an optional `color`. |
| `assets/local/` | Manifest for tracked local meshes of original models without an external host (currently none); listed files are automatically seeded into `ymir/artifacts/object-cache/` by `bun run prepare:objects`. |
| `rules/` | The 10 shared success rules beyond Ymir's built-in `stack@1` (`align@1`, `carry@1`, `contain@1`, `fifo@1`, `handover@1`, `joint@1`, `lift@1`, `place@1`, `sequence@1`, `upright@1`) with their JSON Schemas. |
| `catalog/` | Ready-to-use manifests (`placeable_assets_70.json`/`.csv`, `tasks_52_manifest.json`/`.csv`, `task_bank.json`) and 52 start-scene thumbnails (`catalog/thumbs/<id>.jpg`). |
| `src/` | Host and workbench integration (`host.ts`, `register.ts`, `sim.ts`, `workbench/`). |
| `tests/` | Automated verification of all 70 assets, all 52 tasks, rule/locale completeness, and the live browser workbench. |
| `ymir/` | Pinned [Ymir](https://github.com/NatureWill/Ymir) submodule (MuJoCo 4.2.0 + Three.js + Natura-1 T-Canvas integration). |

## Setup

Clone with the pinned `ymir` submodule, prepare Ymir's workcell and core objects, then compile this repository's
`ymir-tasks` object library under MuJoCo 4.2.0:

```sh
git clone --recurse-submodules https://github.com/NatureWill/ymir-tasks.git
cd ymir-tasks

cd ymir
./scripts/setup.sh
cd ..

bun run prepare:objects
```

If another checkout of the exact same Ymir commit already prepared `artifacts/workcell`, set `YMIR_WORKCELL_DIR` to
that directory and run `bun run prepare:objects --output "$YMIR_WORKCELL_DIR"`.

## Running tasks and evaluating Natura-1

`bun run sim` wraps Ymir's CLI with the `ymir-tasks` object library, the 10 shared rules, and the workbench task
catalog pre-loaded:

```sh
# Launch the interactive browser workbench with all 52 tasks
bun run sim serve --station nominal

# Validate a task scene
bun run sim scene check tasks/bimanual/cx-bimanual-lift-dustbin/task.json

# List available Natura-1 gateway models
bun run sim models

# Run a task with Natura-1
bun run sim run tasks/bimanual/cx-bimanual-lift-dustbin/task.json \
  --policy natura-1 \
  --model natura-1-tcanvas \
  --seed 42

# Run a multi-stage task with the Pi VLM orchestrator driving Natura-1
bun run sim run tasks/articulated/cooker/task.json \
  --policy natura-1 \
  --model natura-1-tcanvas \
  --orchestrate \
  --seed 42
```

The `high` glove grip is on by default on the `mujoco-wasm` engine, for `serve`, `run`, batches, captures, and the
workbench page, so there is no need to pass `--glove-grip high`. Pass `--glove-grip off` to keep the package friction.
The workbench draws the Wood095 wooden work surface by default.

## Verification

```sh
bun run sync:register --check
bun run check
bun run test
bun run test:browser
```

## Curated coverage

- **52 tasks** spanning 5 manipulation skill directories (`pick-and-place`: 28, `articulated`: 9, `tool-use`: 6,
  `bimanual`: 5, `push-and-reorient`: 4) and 9 Ymir success rules (`contain@1`: 16, `stack@1`: 8, `joint@1`: 7,
  `sequence@1`: 6, `lift@1`: 5, `place@1`: 5, `upright@1`: 3, `handover@1`: 1, `align@1`: 1). The workbench lists them
  in delivery order: #1 is `cx-tower-rgb-red-green-blue` and #10 is `cx-bimanual-lift-dustbin`.
- **70 placeable assets** (3 built-in + 67 `ymir-tasks` objects): the 52 tasks use every one, and all 70 are ready for
  open-ended Scene Builder composition. Every asset is procedural or under Apache-2.0, MIT, CC0-1.0, or
  CC-BY-4.0; none carries a non-commercial license.
- See [catalog/tasks_52_manifest.json](catalog/tasks_52_manifest.json) and
  [catalog/placeable_assets_70.json](catalog/placeable_assets_70.json) for full machine-readable metadata.

## License

Code and task definitions in this repository are licensed under the [Apache License 2.0](LICENSE). Third-party and
locally tracked 3D object assets retain their individual licenses recorded in `objects/*/*.json` and
`assets/local/manifest.json`.
