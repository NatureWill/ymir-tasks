# ymir-tasks

面向 [Ymir](https://github.com/NatureWill/Ymir) 仿真器的精选开源评测任务集：**52 道多样化操作任务**与
**90 个可自由摆放的逻辑资产**（112 个 Ymir 原始目录物体），已在 Ymir 的 MuJoCo **4.2.0** + Three.js 工位上验证，
可直接用于评测 **Natura-1** 物理基础模型策略、VLM 编排执行与 MCP 智能体。[English README](README.md)

## 仓库结构

| 目录 | 内容 |
| --- | --- |
| `tasks/` | 52 道精选任务，按操作技能分组（`tasks/<category>/<id>/task.json`）。 |
| `objects/` | 87 个非内置逻辑资产（109 个原始目录 JSON 文件），按场景分组（`objects/<scene>/<name>.json`）；加上 Ymir 内置 `objects` 库（`red_block`、`green_block`、`blue_block`），共 90 个逻辑资产（112 个原始物体）。 |
| `assets/local/` | 原创参数化模型的本地 `.glb` 网格（`amber_wash`、`oat_mug`，CC-BY-4.0），由 `bun run prepare:objects` 自动写入 `ymir/artifacts/object-cache/`。 |
| `rules/` | Ymir 内置 `stack@1` 之外的 10 条共享成功判定规则（`align@1`、`carry@1`、`contain@1`、`fifo@1`、`handover@1`、`joint@1`、`lift@1`、`place@1`、`sequence@1`、`upright@1`）及其 JSON Schema。 |
| `catalog/` | 可直接使用的清单（`placeable_assets_90.json`/`.csv`、`tasks_52_manifest.json`/`.csv`、`task_bank.json`）与 52 张初始场景缩略图（`catalog/thumbs/<id>.jpg`）。 |
| `src/` | 主机端与 Workbench 集成（`host.ts`、`register.ts`、`sim.ts`、`workbench/`）。 |
| `tests/` | 自动验证全部 90 个资产、52 道任务、规则与文案完整性，以及真实浏览器中的 Workbench。 |
| `ymir/` | 固定版本的 [Ymir](https://github.com/NatureWill/Ymir) 子模块（MuJoCo 4.2.0 + Three.js + Natura-1 T-Canvas 集成）。 |

## 环境准备

连同固定版本的 `ymir` 子模块一起克隆，准备 Ymir 的工位与内置物体，然后在 MuJoCo 4.2.0 下编译本仓库的
`ymir-tasks` 物体库：

```sh
git clone --recurse-submodules https://github.com/NatureWill/ymir-tasks.git
cd ymir-tasks

cd ymir
./scripts/setup.sh
cd ..

bun run prepare:objects
```

如果另一个检出的同一 Ymir 提交已经准备好 `artifacts/workcell`，可将 `YMIR_WORKCELL_DIR` 指向该目录，并运行
`bun run prepare:objects --output "$YMIR_WORKCELL_DIR"`。

## 运行任务与评测 Natura-1

`bun run sim` 封装了 Ymir 的 CLI，并预先加载 `ymir-tasks` 物体库、10 条共享规则和 Workbench 任务目录：

```sh
# 启动交互式浏览器 Workbench，包含全部 52 道任务
bun run sim serve --station nominal

# 校验任务场景
bun run sim scene check tasks/bimanual/cx-bimanual-lift-dustbin/task.json

# 列出可用的 Natura-1 网关模型
bun run sim models

# 用 Natura-1 运行一道任务
bun run sim run tasks/bimanual/cx-bimanual-lift-dustbin/task.json \
  --policy natura-1 \
  --model natura-1-tcanvas \
  --seed 42

# 由 Pi VLM 编排器驱动 Natura-1 运行多阶段任务
bun run sim run tasks/articulated/cooker/task.json \
  --policy natura-1 \
  --model natura-1-tcanvas \
  --orchestrate \
  --seed 42
```

在 `mujoco-wasm` 引擎上，`serve`、`run`、批量运行、截图以及 Workbench 页面默认启用 `high` 手套抓握摩擦，无需再手动传
`--glove-grip high`。传 `--glove-grip off` 可保留模型包自带的摩擦参数。Workbench 默认绘制 Wood095 木纹桌面。

## 验证

```sh
bun run sync:register --check
bun run check
bun run test
bun run test:browser
```

## 精选覆盖范围

- **52 道任务**，覆盖 5 个操作技能目录（`pick-and-place`：28、`articulated`：9、`tool-use`：6、`bimanual`：5、
  `push-and-reorient`：4）与 9 种 Ymir 成功判定规则（`contain@1`：16、`stack@1`：8、`joint@1`：7、`sequence@1`：6、
  `lift@1`：5、`place@1`：5、`upright@1`：3、`handover@1`：1、`align@1`：1）。Workbench 按交付顺序列出：第 1 题为
  `cx-tower-rgb-red-green-blue`，第 10 题为 `cx-bimanual-lift-dustbin`。
- **90 个可摆放逻辑资产 / 112 个原始物体**：52 道任务引用其中 73 个（88 个原始物体），全部 90 个均可用于开放式
  Scene Builder 场景搭建。所有资产均为程序化生成，或采用 Apache-2.0、MIT、CC0-1.0、CC-BY-4.0 许可，不含任何非商用许可资产。
- 完整的机器可读元数据见 [catalog/tasks_52_manifest.json](catalog/tasks_52_manifest.json) 与
  [catalog/placeable_assets_90.json](catalog/placeable_assets_90.json)。

## 许可

本仓库的代码与任务定义采用 [Apache License 2.0](LICENSE) 许可。第三方及本地跟踪的 3D 物体资产保留各自的许可，
记录在 `objects/*/*.json` 与 `assets/local/manifest.json` 中。
