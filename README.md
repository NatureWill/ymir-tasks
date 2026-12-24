# ymir-tasks

Curated open-source benchmark suite for the [Ymir](https://github.com/NatureWill/Ymir) simulator: **50 diverse
manipulation tasks** and **73 placeable logical assets** (95 raw Ymir catalog objects) verified against Ymir's
MuJoCo **4.2.0** + Three.js workcell and ready to evaluate with **Natura-1** physical foundation model policies,
VLM-orchestrated execution, and MCP agents.

## Repository layout

| Directory | Holds |
| --- | --- |
| `tasks/` | The 50 curated tasks grouped by manipulation skill (`tasks/<category>/<id>/task.json`). |
| `objects/` | 70 non-core logical assets (92 raw catalog JSON files) grouped by scene (`objects/<scene>/<name>.json`); combined with Ymir's built-in `objects` library (`red_block`, `green_block`, `blue_block`), this provides all 73 logical assets (95 raw objects). |
| `assets/local/` | Tracked local `.glb` meshes for original parametric models (`amber_wash`, `oat_mug`, CC-BY-4.0), automatically seeded into `ymir/artifacts/object-cache/` by `bun run prepare:objects`. |
| `rules/` | The 9 shared success rules beyond Ymir's built-in `stack@1` (`carry@1`, `contain@1`, `fifo@1`, `handover@1`, `joint@1`, `lift@1`, `place@1`, `sequence@1`, `upright@1`) with their JSON Schemas. |
| `catalog/` | Ready-to-use manifests (`placeable_assets_73.json`/`.csv`, `tasks_50_manifest.json`/`.csv`, `task_bank.json`) and 50 preview thumbnails (`catalog/thumbs/`). |
| `src/` | Host and workbench integration (`host.ts`, `register.ts`, `sim.ts`, `workbench/`). |
| `tests/` | Automated verification of all 73 assets, all 50 tasks, rule/locale completeness, and the live browser workbench. |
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

`bun run sim` wraps Ymir's CLI with the `ymir-tasks` object library, the 9 shared rules, and the workbench task
catalog pre-loaded:

```sh
# Launch the interactive browser workbench with all 50 tasks
bun run sim serve --station nominal --glove-grip high

# Validate a task scene
bun run sim scene check tasks/bimanual/dv-blift-lunchbox/task.json

# List available Natura-1 gateway models
bun run sim models

# Run a task with Natura-1
bun run sim run tasks/bimanual/dv-blift-lunchbox/task.json \
  --policy natura-1 \
  --model natura-1-tcanvas \
  --glove-grip high \
  --seed 42

# Run a multi-stage task with the Pi VLM orchestrator driving Natura-1
bun run sim run tasks/articulated/dv-cook4-soup-in-hob-pot/task.json \
  --policy natura-1 \
  --model natura-1-tcanvas \
  --orchestrate \
  --glove-grip high \
  --seed 42
```

## Verification

```sh
bun run sync:register --check
bun run check
bun run test
bun run test:browser
```

## Curated coverage

- **50 tasks** spanning 6 manipulation skill directories (`bimanual`: 9, `articulated`: 12, `insertion-and-assembly`: 2,
  `tool-use`: 3, `push-and-reorient`: 3, `pick-and-place`: 21) and 10 Ymir success rules (`sequence@1`: 10, `contain@1`: 10,
  `joint@1`: 7, `stack@1`: 7, `lift@1`: 6, `handover@1`: 3, `upright@1`: 3, `place@1`: 2, `carry@1`: 1, `fifo@1`: 1).
- **73 logical placeable assets / 95 raw objects**: 100% referenced across the 50 tasks and ready for open-ended Scene Builder composition.
- See [catalog/tasks_50_manifest.json](catalog/tasks_50_manifest.json) and
  [catalog/placeable_assets_73.json](catalog/placeable_assets_73.json) for full machine-readable metadata.

## License

Code and task definitions in this repository are licensed under the [Apache License 2.0](LICENSE). Third-party and
locally tracked 3D object assets retain their individual licenses recorded in `objects/*/*.json` and
`assets/local/manifest.json`.
