---
level: Practice
layer: Model
purpose: 3D 场景改为读取 asset_model 资产数据（方案 C：解析概要 + scene_config）、删除 scene3d manifest 的技术设计，供人类审核
status: approved
version: 0.4.0
date: 2026-12-09
author: AI/architect
review_status: 方案 C 与 D22～D31 已获人类确认（D30 按人类决定改为场景受限读取），可进入开发
tags:
  - AAF-133
  - AAF-130
  - 3D
  - 资产管理
related:
  - design.md
  - tasks.md
  - ../AAF-130/design.md
changelog:
  - 2026-12-09 v0.4.0 | #13317：新增"实现偏差"一节（PartConfig.parent、部件上级规则、导入器 v3、页面上下文 pageContext、GlobalChatter panel、高亮与选中分离、角色级欢迎建议、技能 md 加载限制），D22～D31 结论不变
  - 2026-12-09 v0.3.0 | 人类确认 D22～D31，状态改 approved；D30 改为参照 AssetKnowledgeReadService 的场景受限读取（已登录 + 当前工作区 + PARSED，不要求 asset:model:read），新增场景专用文件接口 GET /api/scene3d/assets/{stableId}/file，user 可用、guest 未登录不可用；补充未导入演示配置时的展示规则与无资产空态（#S5）；更新接口表、D28 注释、前端改动点、测试影响与 #S3、#S5、#S7 验收点、风险说明
  - 2026-12-09 v0.2.0 | 按人类选定的方案 C 重写：新增 asset_model.scene_config（结构贴近 manifest，含部件/材质/动画/表情配置与可选供应商、总成），取代 display_names（删列删代码，不留兼容层）与原 D24 animation_behaviors、原 D25 part_attributes；D22～D25 重写为配置存储、解析概要、默认生成与对齐、编辑与校验，新增 D31 重入库触发范围；D28 改为 asset 模块组装清单；D30 权限码更正为 asset:model:read 并说明 guest 影响；任务与风险等级相应更新
  - 2026-12-09 v0.1.0 | 初版：对照 12-09 代码编写，决策编号接 design.md 的 D21 续编为 D22～D30，任务暂编 #S1～#S7
---

# 设计：3D 场景改为读取资产模型（AAF-133 补充）

> 🔴 高风险，但改动面小于 v0.1.0。仍为 🔴 的原因：3D 场景页与 `scene_control` 新增一条不经资产权限码的受限读取路径（权限变更，见 D30）、删除清单接口与 manifest 资源、改 framework 记录 `ModelAssetProfile` 与 `GltfImporter` 的签名和导入器版本（触发全部派生文档重入库）、跨 `module.asset`、`module.ai.scene3d`、`framework.engine.knowledge` 与前端且超过 5 个文件。人类已于 12-09 审核确认 D22～D31，可按完整派发链开发。

## 目标与范围

3D 场景页、`scene_control` 工具与知识库派生文档只读 `asset_model` 一个真理源：

- 模型结构（部件、父子、材质、动画驱动部件、表情）来自 GLB 解析，存 `asset_model.profile`。
- 人工配置（中文名、播放行为、部件业务属性、供应商与总成）存 `asset_model.scene_config`，解析时按词表自动生成默认值，管理员可编辑或上传 JSON 文件覆盖。

删除 `scene3d/robot/manifest.json`、`SceneManifestRegistry` 与刚实现的 `display_names`，不保留双路径。

不在范围：新的 3D 交互能力、多模型拼装渲染（父子模型仍只在资产预览中切换查看）。

## 路径缩写

沿用 [design.md](design.md#路径缩写)：`fw`、`kn`、`am`、`res`、`web`；另 `sc` = `apps/service/aaf-api/src/main/java/com/xuejiai/aaf/module/ai/scene3d`。

## 现状差距

manifest 每一项与资产表的对照，"概要"指 `asset_model.profile`（`ModelAssetProfile`）：

| manifest 字段 | 资产表现状（12-09 代码） | 方案 C 的来源 |
|---------------|-----------|------|
| `sceneId`、`name`、`model` | `stable_id`、`name`、`/api/asset/models/{id}/file` | 不变，`sceneId` 改名 `assetId` |
| `parts[].key/node` | 只有 `node_names`（部件与骨骼混在一起）和部件计数 | 概要 `partNodes`（D23），`node` 删去，key 即节点名 |
| `parts[].parent`、`parts[].materials` | 无 | 概要 `partNodes`（D23） |
| `parts[].name` 与 supplier、assembly、version、replaces、description | 无 | `scene_config.parts`（D22） |
| `materials[].key` | 只有材质计数 | 概要 `materialNames`（D23） |
| `materials[].name`、category、description | 无 | `scene_config.materials` |
| `animations[].key`、`drivesParts` | 概要 `animationDrivenParts` | 不变 |
| `animations[].name` | `display_names.animations` | `scene_config.animations` |
| `animations[].loop`、`holdOnFinish` | 无，`SceneCanvas.tsx:53` 在用 | `scene_config.animations` |
| `animations[].bones` | 无 | 前端与工具都没用，删去 |
| `expressions[]` | 概要 `expressionNames` + `display_names.expressions` | 概要 + `scene_config.expressions` |
| `suppliers[]`、`assemblies[]` | 无 | `scene_config.suppliers`、`scene_config.assemblies`（可选） |

`display_names` 现状：v600 建列；`AssetDisplayNames`、`AssetDisplayNameDefaults` 负责校验、对齐与词表；创建/更新 DTO 收 `displayNames`，VO 返回；`AssetModelDerivedSource` 把它传给 `GltfImporter.ModelDisplayNames(animations, expressions)` 写入派生文档；EntityDef v111 有 `displayNames` json 字段；前端 `lib/types/asset.ts` 有 `AssetDisplayNames` 类型。

## 场景配置

### 存储与结构（D22）

`asset_model` 用 `scene_config JSONB NOT NULL DEFAULT '{}'` 取代 `display_names`，约束 `ck_asset_model_scene_config_v600 CHECK (jsonb_typeof(scene_config) = 'object')`。结构按 key 映射组织，与 manifest 字段一一对应：

```json
{
  "parts": {
    "Hand.R": {
      "name": "右手",
      "supplier": "SUP-04",
      "assembly": "ASM-RIGHT-ARM",
      "version": "v1.2",
      "replaces": ["Hand.R@v1.1"],
      "description": "右手掌与手指一体件"
    }
  },
  "materials": { "Main": { "name": "主体漆面", "category": "涂装", "description": "…" } },
  "animations": { "Wave": { "name": "挥手", "loop": false, "holdOnFinish": false } },
  "expressions": { "Angry": { "name": "生气" } },
  "suppliers": { "SUP-04": { "name": "锐手智控", "region": "深圳" } },
  "assemblies": { "ASM-RIGHT-ARM": { "name": "右臂总成" } }
}
```

推荐保留 `suppliers`、`assemblies` 两组，作为可选项放在同一 JSON：

- 部件面板与 AAF-130 演示的供应商、总成展示原样可用，前端不删功能。
- `assemblies` 只存名称，不存部件列表。总成包含哪些部件由 `parts.*.assembly` 反查得到，避免两处记录同一关系。
- 两组的 key 是业务编号，不受解析结果约束；部件引用的 `supplier`、`assembly` 必须是本 JSON 中已有的 key。
- 不需要时两组留空，清单返回空数组。

领域类 `am/domain/AssetSceneConfig` 取代 `AssetDisplayNames`：

```java
package com.xuejiai.aaf.module.asset.domain;

/** 3D 场景配置（AAF-133 方案 C），持久化为 asset_model.scene_config；结构见设计文档 D22。 */
public record AssetSceneConfig(
        Map<String, PartConfig> parts,
        Map<String, MaterialConfig> materials,
        Map<String, AnimationConfig> animations,
        Map<String, ExpressionConfig> expressions,
        Map<String, SupplierConfig> suppliers,
        Map<String, AssemblyConfig> assemblies) {

    /** name 等字段均可空：空表示未配置，展示回退原名 */
    public record PartConfig(
            String name, String supplier, String assembly, String version,
            List<String> replaces, String description) {}

    public record MaterialConfig(String name, String category, String description) {}

    public record AnimationConfig(String name, boolean loop, boolean holdOnFinish) {}

    public record ExpressionConfig(String name) {}

    public record SupplierConfig(String name, String region) {}

    public record AssemblyConfig(String name) {}

    public static AssetSceneConfig empty();

    /** 校验管理员提交的完整配置（D25）；非法时抛 ASSET_MODEL_SCENE_CONFIG_INVALID（400）。 */
    public static AssetSceneConfig validated(JsonNode submitted, ModelAssetProfile profile);

    /** 解析后对齐（D24）：保留仍存在的 key 的已有配置，移除不存在的 key，缺失的 key 按词表生成默认配置。 */
    public AssetSceneConfig reconcile(ModelAssetProfile profile);

    /** 进入派生文档的部分（D31）：四组的中文名，键为原名，只含有中文名的项。 */
    public GltfImporter.ModelDisplayNames knowledgeNames();
}
```

`AssetModel` 的 `displayNames` 字段与 `changeDisplayNames` 改为 `sceneConfig` 与 `changeSceneConfig(AssetSceneConfig)`，返回值改为"派生内容是否变化"（只比较 `knowledgeNames()`，见 D31）；`markParsed` 内的对齐改调 `reconcile`。错误码 `ASSET_MODEL_DISPLAY_NAME_INVALID` 改名为 `ASSET_MODEL_SCENE_CONFIG_INVALID`。

迁移文件：AAF-133 尚未发布，v600 与 v111 未部署到共享环境时，沿用 design.md 中 v20 的先例直接修改 v600（`display_names` 列与约束、COMMENT 换成 `scene_config`）与 v111，开发库重建。协调者核对部署状态，若已部署则改为 v600 号段下一个空号的新迁移（重命名列并清空旧值）与 v100～v199 号段的新 EntityDef 种子。

备选：`scene_config` 用 manifest 原有的数组结构（`parts: [{key, …}]`）。不推荐，数组结构要另查重复 key，而 key 映射天然唯一，校验"key 必须存在于解析结果"也更直接。

### 解析概要补部件结构（D23）

`ModelAssetProfile`（`kn/importer/ModelAssetProfile.java`）增两项，由 `GltfImporter` 在已有遍历中产出：

```java
public record ModelAssetProfile(
        String format,
        int parts, int materials, int animations, int expressions, int bones,
        long triangles,
        double[] bboxMin, double[] bboxMax,
        Map<String, List<String>> animationDrivenParts,
        List<String> expressionNames,
        /** 部件节点，按节点下标顺序；名称与 animationDrivenParts 中的部件名同一清洗规则（重名追加 #下标） */
        List<PartNode> partNodes,
        /** 材质名（清洗后），按材质下标顺序 */
        List<String> materialNames) {

    /**
     * @param parent 最近的祖先部件名，跳过骨骼与无网格节点；顶层部件为 null（允许多个顶层部件）
     * @param materials 部件网格使用的材质名
     */
    public record PartNode(String name, String parent, List<String> materials) {}
}
```

- 部件名直接作为场景 key。RobotExpressive 的网格节点名与 manifest 的 `key`、`node` 相同（`Torso`、`Hand.R` 等），材质名与 manifest 材质 key 相同（`Main`、`Grey`、`Black`），前端指令与 `ModelViewer` 的节点绑定语义不变，只把 `part.node` 换成 `part.key`。
- 前端 `lib/types/asset.ts` 的 `ModelAssetProfile` 同步增两项。
- 已存资产的概要缺这两项，读取时视为空列表；上线后对已有资产执行一次 `reparse`，不写数据迁移。

### 默认配置生成与对齐（D24）

解析成功时（创建、替换文件、`reparse`）由 `AssetSceneConfig.reconcile` 对齐，词表类 `AssetSceneConfigDefaults` 取代 `AssetDisplayNameDefaults`：

| 组 | 对齐后每个 key 的内容 | 词表 |
|----|---------|---------|
| 部件 | 已有配置原样保留；新 key 生成 `{name}`，词表未命中时为空对象 | 通用人形/机械部位词约 20 条：Torso 躯干、Head 头部、Neck 颈部、Shoulder 肩、Arm 臂、UpperArm 上臂、LowerArm 前臂、Hand 手、Leg 腿、UpperLeg 大腿、LowerLeg 小腿、Foot 脚、Hips 髋部等。去掉 `.L`/`.R`/`_L`/`_R`/`Left`/`Right` 后缀后小写匹配，再按后缀加"左"/"右"前缀：`Hand.R` → 右手 |
| 材质 | 已有保留；新 key 生成空对象 | 不内置。材质名多为 `Main`、`Material.001` 这类无语义名，猜错比不填更糟 |
| 动画 | 已有保留；新 key 生成 `{name, loop, holdOnFinish}`，三项都显式写入 | 中文名沿用现有动画词表；行为词表：Idle、Walking/Walk、Running/Run、Dance → 循环；Sitting/Sit、Death/Die → 不循环且停在末帧；其余为不循环、不停在末帧 |
| 表情 | 已有保留；新 key 生成 `{name}` | 现有表情词表 |
| 供应商、总成 | 原样保留，不对齐 | — |

- 每个解析出的 key 都写入一项（哪怕是空对象），管理员打开 JSON 就能看到完整 key 清单，不必对照模型猜名字。
- 新文件中不存在的 key 整项移除；被移除部件引用过的供应商、总成保留，不做级联清理。
- 词表只补新 key，不覆盖管理员已有的值。

### 编辑、文件导入与校验（D25）

后台表单（EntityDef）的 `sceneConfig` 为 `json` 字段，替换 v111 的 `displayNames` 字段，说明文案写明结构与"中文名修改会重新入库"。上传 manifest JSON 文件覆盖推荐在浏览器端完成：

- **推荐：** `json` 字段增可选配置 `"importFile": {"accept": ".json"}`，显示"从文件导入"按钮，读取本地文件内容填入编辑器，用户确认后随表单保存，走同一套校验。不新增后端接口。developer 先核实现有 json 字段组件是否已有类似能力；需新增时这是通用 EntityDef 组件的一个可选属性，改动小，由协调者确认。
- 备选：新增动作接口 `POST /api/asset/models/{id}/actions/import-scene-config`（multipart）。多一条后端写路径，校验逻辑相同，不推荐。

保存语义与校验：

- 创建请求带 `sceneConfig` 时，覆盖在 `reconcile` 生成的默认配置之上（同组同 key 整项替换）；更新请求带 `sceneConfig` 时整体替换。
- 替换文件时表单通常会把旧配置原样带回。提交值与库中当前值相同时视为未提交，按新概要 `reconcile`；提交值有改动时按新概要校验。这样只换文件不会因旧 key 不存在被拒绝。
- 校验规则，任一不满足返回 400 并说明哪个 key 或字段不合法：
  - 顶层只允许 `parts`、`materials`、`animations`、`expressions`、`suppliers`、`assemblies`，各项内只允许 D22 列出的字段，未知字段拒绝。
  - `parts` 的 key 属于概要 `partNodes` 的 `name`；`materials` 属于 `materialNames`；`animations` 属于 `animationDrivenParts` 的键；`expressions` 属于 `expressionNames`。
  - 部件的 `supplier`、`assembly` 非空时必须是本配置 `suppliers`、`assemblies` 中的 key。
  - `name` 去首尾空白后非空、不超过 32 字；`description` 不超过 500 字；其余字符串不超过 64 字；`replaces` 不超过 20 项；`loop`、`holdOnFinish` 为布尔值；整份 JSON 序列化后不超过 64 KB。
  - 资产从未解析成功时（无概要）只接受空配置。

RobotExpressive 的现有 manifest 按 D22 结构手工转换一次，存为测试资源 `RobotExpressive.scene-config.json`（与 #13314 规划的 GLB 样本放在一起），既供单测断言，也作为演示时"从文件导入"的文件。

### 知识库重入库范围（D31）

推荐只有四组中文名进入派生文档，`knowledgeNames()` 变化时递增 `derived_revision` 并按 D14 重入库：

| 字段 | 进入派生文档 | 修改是否重入库 |
|------|------|------|
| 部件、材质、动画、表情的 `name` | 是 | 是 |
| 动画 `loop`、`holdOnFinish` | 否 | 否 |
| 部件 supplier、assembly、version、replaces、description，材质 category、description | 否 | 否 |
| `suppliers`、`assemblies` | 否 | 否 |

理由：中文名直接决定"左手用什么材质"这类中文提问能否命中；播放行为与知识检索无关；业务属性是演示数据，放进派生文档会让每次改供应商都产生向量化费用。代价是"右手的供应商是谁"不能经知识库回答，助理可用 `scene_control` 的 `DESCRIBE` 读取（见下文）。

备选：部件与材质的 `description` 也进入派生文档。检索效果更好，但每次改描述都重入库，需要时再加。

派生文档写法：`AssetModelDerivedSource` 改为传 `asset.getSceneConfig().knowledgeNames()`；`GltfImporter.ModelDisplayNames` 从 `(animations, expressions)` 扩为 `(parts, materials, animations, expressions)`，部件、材质中文名写入句子与实体描述，句式与动画相同：`部件 左手（RobotExpressive/Hand.L）使用材质 主体漆面（RobotExpressive/Main）`。实体名不变，图谱结构不变。

## 场景与资产的关系

### 不建场景实体（D26）

推荐不建场景表，也不在资产上加"可用于 3D 场景"标记。3D 场景页列出当前工作区内 `parse_status = PARSED` 的资产（含子模型，子模型可以单独查看），用户选一个即为当前场景。

- 当前资产写进 URL：`/studio/create/tools/scene3d?asset={stableId}`，刷新与分享不丢。
- 没有 `asset` 参数时默认选列表第一项（按更新时间倒序）。
- 列表为空时显示空态，说明"当前工作区还没有可用的 3D 模型"，并提供"去资产管理上传"入口，跳转资产模型管理页（#S5）。

备选：资产加布尔列 `scene_enabled` 过滤列表。资产数量少时价值不大，需要时再加。

### 默认模型初始化（D27）

资产绑定文件存储与工作区（`WORKSPACE_REQUIRED`），SQL 种子写不进文件存储。

- **推荐 A：首次上传。** 不建种子；删除 `apps/webui/public/models/scene3d/robot/RobotExpressive.glb`，样本保留在测试资源（#13314 已规划加入）。演示前在资产管理上传一次，再用"从文件导入"载入 `RobotExpressive.scene-config.json`（D25）。
- 备选 B：启动初始化器，在指定演示工作区不存在同 `content_hash` 资产时从 classpath 导入 RobotExpressive 与配置。开箱即用，但新增一条启动期写库路径，要处理租户上下文、文件存储与知识库绑定，复杂度与风险都高于 A。

### 未导入演示配置时

导入 `RobotExpressive.scene-config.json` 只补演示数据，不是使用 3D 页的前提。只上传 GLB、不导入配置时：

- 预览与操作不受影响：模型加载、部件选中与高亮、动画播放、表情切换、`scene_control` 的全部动作照常可用。
- 中文名来自 D24 的默认配置：部件、动画、表情按词表自动填中文名，词表未命中的项显示原名；材质不内置词表，显示原名。
- 动画播放行为来自 D24 的行为词表默认值。
- 供应商、总成、版本、替代关系、描述、材质类别等业务属性为空，部件面板对应区块不显示或显示"未配置"，`DESCRIBE` 不输出这些字段。

## 接口与模块边界

### asset 模块对外接口（D28）

`module.ai.scene3d` 不访问 `AssetModelRepository`。推荐由 asset 模块组装清单并通过接口提供，写法对齐 `module.knowledge.api.KnowledgeDerivedDocumentApi`。概要与配置都在 asset 模块，在这里组装可避免把 `AssetSceneConfig` 再复制一份给 scene3d：

```java
package com.xuejiai.aaf.module.asset.api;

/** 供 3D 场景读取已解析资产：已登录 + 当前工作区 + PARSED，不要求资产权限码（D30）。 */
public interface AssetSceneApi {

    /** 当前工作区已解析资产的简要列表，按更新时间倒序。 */
    List<SceneAssetSummary> listParsed();

    /** 按 stable_id 组装场景清单；不存在、未解析或不属于当前工作区时为空。 */
    Optional<SceneManifest> findManifest(UUID stableId);

    /** 打开场景用模型文件；条件同 findManifest，不满足时为空。 */
    Optional<SceneModelFile> openFile(UUID stableId);

    record SceneAssetSummary(UUID stableId, String name, UUID parentStableId) {}

    /** 场景文件流；scene3d 不依赖 asset 的 service 包，故不直接返回 AssetModelFileContent */
    record SceneModelFile(InputStream content, String fileName, String contentType, long size) {}
}
```

`SceneManifest` 从 `sc` 移到 `module.asset.api`，字段名保持与现有前后端契约一致，只做三处变化：`sceneId` 改 `assetId`；`Part` 去掉 `node`；`Animation` 去掉 `bones`。

```java
package com.xuejiai.aaf.module.asset.api;

public record SceneManifest(
        UUID assetId, String name, String model,
        List<Part> parts, List<Material> materials,
        List<Animation> animations, List<Expression> expressions,
        List<Supplier> suppliers, List<Assembly> assemblies) {

    /** name 为配置中文名，无则原名；parent 为最近祖先部件 key；未配置的业务字段为 null 或空列表 */
    public record Part(
            String key, String name, String parent, List<String> materials,
            String supplier, String assembly, String version, List<String> replaces,
            String description) {}

    public record Material(String key, String name, String category, String description) {}

    /** loop、holdOnFinish 来自配置，缺项按不循环、不停在末帧 */
    public record Animation(
            String key, String name, boolean loop, boolean holdOnFinish, List<String> drivesParts) {}

    public record Expression(String key, String name) {}

    public record Supplier(String key, String name, String region) {}

    /** parts 由 parts.*.assembly 反查，按部件顺序 */
    public record Assembly(String key, String name, List<String> parts) {}
}
```

- 实现：`am/service/AssetSceneReadService` 实现 `AssetSceneApi`，按 D30 的规则授权；组装逻辑放 `am/service/AssetSceneManifestAssembler`（纯函数，输入资产，输出清单），`model` 为场景文件接口地址 `/api/scene3d/assets/{stableId}/file`。
- 清单顺序：部件按 `partNodes`，材质按 `materialNames`，动画按 `animationDrivenParts`，表情按 `expressionNames`，供应商与总成按配置顺序。
- 启动期校验不再需要：结构与配置的 key 在保存时已按同一份概要校验。

scene3d 对外 REST：

| 接口 | 说明 |
|------|------|
| `GET /api/scene3d/assets` | 可选资产列表（`SceneAssetSummary`） |
| `GET /api/scene3d/assets/{stableId}/manifest` | 资产组装的 `SceneManifest`；不满足 D30 条件时 404 |
| `GET /api/scene3d/assets/{stableId}/file` | 场景用模型文件流（D30）；不满足条件时 404 |
| 删除 `GET /api/scene3d/scenes/{sceneId}/manifest` | 不保留旧路由 |

三个接口都只要求 `isAuthenticated()`，授权细节由 `AssetSceneApi` 实现统一完成，控制器不再加方法级权限码。

备选：前端读资产详情自行组装，工具在后端另组装一份。两处组装同一结构，属于重复实现，不推荐。

### 权限（D30）

人类决定：场景清单、场景文件接口与 `scene_control` 不要求 `asset:model:read`，参照知识库侧预览 `AssetKnowledgeReadService`（`am/service/AssetKnowledgeReadService.java`）的做法提供场景专用的受限读取。

授权规则，三条同时满足才返回数据：

- 已登录（控制器 `isAuthenticated()`；工具以调用者身份执行）。
- 资产属于当前工作区：在 `OrgContext` 租户范围内按 `stable_id` 查询，不使用 `OrgContext.runIgnoring`。这一点与知识库侧预览不同，后者经知识库读权限授权后忽略租户读取，场景侧没有这层外部授权，只能靠租户范围。
- `parse_status = PARSED` 且未删除。

响应范围：

- 清单接口只返回 `SceneAssetSummary` 与 `SceneManifest` 的字段，即场景展示所需的结构、中文名与 `scene_config` 中的展示属性。不返回文件路径、文件名、大小、`content_hash`、解析错误、修订号、知识库绑定、创建人等资产管理字段；列表摘要不含内部自增 `id`，父子关系用 `parentStableId` 表达。
- 文件接口只返回模型文件流与 `Content-Type`，经 `AssetSceneApi.SceneModelFile` 返回，读取方式同 `AssetKnowledgeReadService.openFile`（`FileStoragePort.openByKey`）。

不满足条件时一律 404（`GlobalErrorCode.NOT_FOUND`）：跨工作区资产在租户范围内查不到，自然得 404，不区分"不存在"与"不属于你"，避免暴露其他工作区的资产 stable_id。`scene_control` 对应返回"资产不存在或不可用"。

文件下载选型：

- **推荐：新增 `GET /api/scene3d/assets/{stableId}/file`。** 与清单接口同一条授权路径，前端 `SceneCanvas` 经现有 `viewer/use-model-blob-url.ts` 带鉴权加载。现有 `/api/asset/models/{id}/file` 继续只服务资产管理，保持 `asset:model:read`。
- 备选：复用 `/api/asset/models/{id}/file`，按本节规则放宽授权。不推荐：同一接口两套授权语义，资产管理侧的权限码等于失效，且按内部 `id` 寻址与清单的 `stableId` 不一致。

角色影响：

- user 角色可正常使用 3D 页（选资产、预览、操作、助理控制），不需要授予 `asset:model:read`，资产管理 CRUD 的授权范围不变。
- guest 未登录不可用，与现状（`SceneManifestController` 只要求 `isAuthenticated()`）一致，前端照旧走登录拦截，不新增"无权限"空态。
- 不需要新的权限种子迁移。

### scene_control 工具

- 参数 `sceneId` 改为 `assetId`（资产 stable_id 字符串），每次调用经 `AssetSceneApi.findManifest` 取清单再校验（授权同 D30），校验规则不变。
- 工具描述不再附清单摘要。资产是动态数据，静态描述列不全，也不应列出用户无权访问的资产。
- 新增只读动作 `DESCRIBE`（只需 `assetId`），返回部件、动画（含驱动部件）、表情、材质的 key=中文名摘要，即现在 `catalog()` 的内容，部件附供应商与总成名称。技能提示改为"先 DESCRIBE 再控制"；同一线程内模型可复用已取得的摘要。
- 指令 JSON 与 `clientCommand` 中 `sceneId` 改为 `assetId`；前端 `SceneControlCard` 只执行与当前页面资产一致的指令。

### 助理如何知道当前资产（D29）

> 已按推荐 A 落地，实际通路与下文"现状"不同，见[实现偏差 · 页面上下文](#页面上下文d29)。

现状：`ChatterPageSession` 只有 `agentSkill`、`threadStorageKey`、`toolkit`、`title`，没有页面上下文；`ai-awareness-store` 的 `collectContext` 没有调用方；`ForwardedPropsHttpAgent` 能向 AG-UI run 附加 `forwardedProps`，后端是否把它传到提示或 `ToolInvocation.context()` 尚未核实。

- **推荐 A：页面会话携带资产上下文。** `ChatterPageSession` 增可选 `context: { label: string; value: string }[]`，3D 场景页传入 `当前 3D 资产 = {name}（assetId={stableId}）`；发送时作为 AG-UI `context` 或 `forwardedProps` 随 run 提交，后端拼入本轮系统提示。模型照此填写 `assetId`，工具仍做完整校验，上下文只是提示，不是授权。
- 备选 B：不改会话通路，`DESCRIBE` 在缺省 `assetId` 时列出可用资产，由模型或用户选择。实现简单，但用户已经在页面上选了模型，再问一次体验差，且多一轮工具调用。
- #S4 开工前先核实 AG-UI 附加参数能否到达提示或工具上下文，结论写 dev-log。现有通路支持时只改前端与拼装；不支持时要改运行入参，属于智能层接口变更，由协调者评估并同步使用方，期间 #S5 先按 B 交付。

## 替换清单

### 删除

| 位置 | 内容 |
|------|------|
| `res/scene3d/robot/manifest.json` | 整个目录 |
| `sc/SceneManifestRegistry.java` | 删除 |
| `sc/SceneManifest.java` | 移到 `module.asset.api`（D28） |
| `sc/SceneManifestController.java` | 旧路由删除，改为两个新接口 |
| `am/domain/AssetDisplayNames.java`、`AssetDisplayNameDefaults.java` | 由 `AssetSceneConfig`、`AssetSceneConfigDefaults` 取代 |
| `asset_model.display_names` 列与约束 | 由 `scene_config` 取代（D22） |
| DTO/VO 的 `displayNames`、前端 `AssetDisplayNames` 类型、v111 的 `displayNames` 字段 | 改为 `sceneConfig` |
| `web/lib/api/rest/scene3d.ts` | 部件 `node`、动画 `bones`，`useSceneManifest(sceneId)` |
| `web/features/scene3d/scene-manifest-consistency.test.ts` | 删除：结构与配置一致性由保存时校验保证 |
| `apps/webui/public/models/scene3d/robot/RobotExpressive.glb` | 按 D27 推荐 A 删除 |

### 后端改动点

- `kn/importer`：`ModelAssetProfile` 增 `partNodes`、`materialNames`；`ModelDisplayNames` 扩四组；部件、材质中文名句式；`GltfImporter.IMPORTER_VERSION` 升一版（当前值以代码为准）。
- `am`：`AssetSceneConfig` 及词表、`AssetModel.sceneConfig`、`changeSceneConfig`、创建/更新/`reparse` 中的对齐与校验、错误码改名、`AssetModelDerivedSource` 改传 `knowledgeNames()`、`AssetSceneApi` 与实现、清单组装。
- `sc`：控制器改为三个新接口（D28、D30）；`SceneControlTool` 改 `assetId` 并加 `DESCRIBE`。
- 技能 `system.skill.scene-3d-control` 的提示词若写死 `sceneId=robot` 或清单内容，需新的种子迁移更新（#S3 核实）。

### 前端改动点

- `scene3d.ts`：类型跟随新清单，`useSceneAssets()`、`useSceneManifest(assetId)`（TanStack Query）。
- `page.tsx`：去掉 `SCENE_ID`；资产选择器（读写 URL `asset` 参数）、无资产空态与"去资产管理上传"入口（D26）；标题用资产名；按 D29 传页面上下文。
- `SceneCanvas.tsx`：模型地址改为场景文件接口 `/api/scene3d/assets/{stableId}/file`（D30），经现有 `viewer/use-model-blob-url.ts` 带鉴权加载；loop、holdOnFinish 逻辑不变。
- `PartPanel.tsx`：字段不删，`node` 改用 `key`；部件树支持多个顶层部件；业务属性为空时按"未导入演示配置时"一节展示。
- `SceneQuickActions.tsx`：只跟随类型。
- `scene-command.ts`、`SceneControlCard.tsx`、`scene-store.ts`：`sceneId` 改 `assetId`，切换资产时复位场景状态。
- `features/asset/components/AssetModelPreview.tsx`：中文名与 `animationLoopsOf` 改读 `sceneConfig`，删除前端自带的循环判定，与后端词表保持一份。
- EntityDef `json` 字段"从文件导入"（D25），v111 的 `sceneConfig` 字段。

### 测试影响

| 测试 | 处理 |
|------|------|
| `SceneManifestControllerTest`、`SceneControlTool` 相关单测 | 改为 mock `AssetSceneApi`，新增 `DESCRIBE`、`assetId` 校验与资产不可用（404）用例；文件接口返回文件流与 404 |
| `AssetSceneReadService` 单测（新增） | 不要求 `asset:model:read` 即可读；跨工作区、未解析、已删除均为空；清单与列表不含资产管理字段 |
| `SceneManifestRegistry` 相关单测 | 随类删除 |
| `AssetDisplayNamesTest` | 改为 `AssetSceneConfigTest`：未知字段、非法 key、引用不存在的供应商/总成、长度上限、对齐保留与移除、词表左右前缀、动画行为默认值、`knowledgeNames()` 只含中文名 |
| `AssetModelTest`、`AssetModelService` 相关单测 | 只改业务属性或 loop 不递增修订号；改中文名递增；换文件时原样带回旧配置不报错 |
| 清单组装单测 | 用 `RobotExpressive.scene-config.json` 与样本 GLB 断言组装结果与旧 manifest 的部件、父子、材质、动画一致（`node`、`bones` 除外） |
| `GltfImporter` 单测、AAF-131 #13108 | `partNodes`、`materialNames` 断言；部件、材质中文名句式；版本号断言 |
| 前端 scene3d 测试 | 夹具改为新清单结构；`SceneCanvas.test.tsx` 改为 blob 地址加载；无资产空态与上传入口；业务属性为空时的部件面板 |
| 验收 | AAF-130、AAF-133 场景页冒烟改为"先上传、导入配置，再进入" |

### 对知识库检索的影响

- 部件、材质中文名进入派生文档，"左手用什么材质""挥手会动到哪些部件"这类中文提问可以直接命中。
- 导入器版本升级改变全部派生文档的 fingerprint。已有资产需要执行一次 `reparse`（补概要与默认配置）和 `resync`（重入库），按 D13 计费主体执行。开发库资产少，联调时手工完成。
- 演示知识库中依赖 manifest 供应商文本的问答：目前未发现派生文档或种子引用这些文本，供应商信息仍可经 `DESCRIBE` 获取，#S7 联调时确认。

## 任务拆分

编号暂用 #S1～#S7，待协调者归入用户故事并改为正式编号。

| 任务 | 负责 | 内容 | 依赖 |
|------|------|------|------|
| #S1 | developer-service | framework：`ModelAssetProfile` 增 `partNodes`、`materialNames`；`ModelDisplayNames` 扩四组并写部件、材质句式；导入器升版；单测 | 本设计确认 |
| #S2 | developer-service | asset：`scene_config` 取代 `display_names`（v600 直改或新迁移，按协调者核对）；`AssetSceneConfig`、词表、校验、对齐、D31 修订规则；DTO/VO、错误码、派生来源；删除显示名代码；`RobotExpressive.scene-config.json` 测试资源 | #S1 |
| #S3 | developer-service | `AssetSceneApi`、读服务与清单组装（D28、D30）；scene3d 三个新接口（列表、清单、文件）；`SceneControlTool` 改 `assetId` 并加 `DESCRIBE`；删除 manifest、Registry、旧路由；技能提示种子。验收点：无 `asset:model:read` 的 user 能取列表、清单与文件；跨工作区、未解析资产返回 404；响应不含资产管理字段 | #S2 |
| #S4 | developer-webui + developer-service | 按 D29 核实并打通页面上下文；通路不支持时转协调者评估智能层接口变更 | — |
| #S5 | designer → developer-webui | ui-design 补资产选择器、无资产空态与"去资产管理上传"入口；scene3d 前端改造（场景文件接口加载）；删除一致性测试与 public GLB。验收点：无可选资产时显示空态与上传入口；未导入演示配置时部件、动画、表情显示词表中文名，材质显示原名，业务属性为空且不报错 | #S3 |
| #S6 | developer-webui + developer-service | EntityDef：`sceneConfig` json 字段与"从文件导入"；`AssetModelPreview` 改读配置 | #S2 |
| #S7 | developer → tester | 联调：上传 RobotExpressive，先不导入配置验证预览与操作可用，再导入配置验证业务属性；场景页与助理控制冒烟、中文检索；user 角色可用 3D 页与助理控制，guest 未登录被登录拦截，跨工作区资产 404；`check:affected` 全绿；tester 补验收 | 全部 |

## 风险等级

🔴 高，理由见文首。D30 改为场景受限读取后，user 角色继续可用 3D 页，但新增了一条不经资产权限码、只靠登录与租户范围授权的读取路径，代码审查须重点核对：查询未使用 `OrgContext.runIgnoring`、响应不含资产管理字段、跨工作区 404。framework 签名变更、接口删除与跨模块超过 5 个文件也使其维持 🔴。按完整派发链执行；🔴 变更的代码审查用与 developer 不同的模型。

## 人类确认结果

12-09 人类确认下表全部决策，D30 按人类决定修订，其余按推荐执行。

| 编号 | 问题 | 结论 |
|------|------|------|
| D22 | 场景配置存哪里、什么结构 | 新列 `scene_config` 取代 `display_names`，key 映射结构；`suppliers`、`assemblies` 作为可选组保留，总成部件由部件反查 |
| D23 | 解析概要是否增部件结构与材质名 | 增 `partNodes`、`materialNames`，已有资产重新解析 |
| D24 | 默认配置如何生成与对齐 | 每个解析 key 都写一项；部件词表含左右识别，动画写中文名与 loop/holdOnFinish，表情写中文名，材质不猜；已有值保留，不存在的 key 移除 |
| D25 | 如何编辑与导入、怎样校验 | json 字段编辑，浏览器端"从文件导入"，不加后端接口；key 必须存在于解析结果、未知字段拒绝，非法返回 400 |
| D26 | 是否建场景实体 | 不建表不加标记，页面直接选已解析资产，URL `?asset=` 记录 |
| D27 | 默认模型怎么来 | A 首次上传并导入配置文件，删 public GLB；备选 B 启动初始化器 |
| D28 | 清单由谁组装 | asset 模块经 `AssetSceneApi` 组装同结构清单，scene3d 只转发，前端改动最小 |
| D29 | 助理如何知道当前资产 | A 页面会话携带上下文，先核实 AG-UI 附加参数能否到达工具；工具 `assetId` + `DESCRIBE` |
| D30 | 3D 场景页权限 | 不要求 `asset:model:read`；参照 `AssetKnowledgeReadService`，仅校验已登录 + 当前工作区 + PARSED，响应只含场景字段；新增场景文件接口；user 可用，guest 未登录不可用，跨工作区 404 |
| D31 | 哪些配置变化触发知识库重入库 | 只有四组中文名进入派生文档并触发重入库；loop、holdOnFinish 与业务属性不进入、不触发 |

## 实现偏差

> 以代码为准（12-09 核对）。D22～D31 的结论不变，下表只记录实现细节与上文不同或上文未写的部分；逐任务记录见 [dev-log](dev-log.md)。

### 场景配置与解析概要

| 位置 | 上文 | 实际 |
|------|------|------|
| D22 `PartConfig` | 无上级字段 | 协调者决定增可选 `parent`，覆盖解析推算的上级部件；校验 key 在模型内、不指向自身、不成环，`reconcile` 清除失效 `parent` |
| D23 `PartNode.parent` | 最近的祖先部件，跳过骨骼与无网格节点 | 最近的带网格祖先节点，或挂载在祖先骨骼上的部件（自身挂载骨骼除外）；按字面实现会让 RobotExpressive 全部部件成为顶层。蒙皮部件（节点树上直接挂在场景根下）改从有效关节的最近公共祖先骨骼起向上查找。RobotExpressive 中 `Hand.L/R` 解析为 `Arm.L/R` 的下级；`Foot.L/R` 在文件中挂在根骨骼 `Bone` 下（IK 脚骨，不经过腿骨），解析结果仍为顶层，由演示配置的 `parent` 覆盖为 `LowerLeg.L/R` |
| D23 导入器版本 | 升一版 | `GltfImporter.IMPORTER_VERSION = gltf-importer/v4`（v4：蒙皮部件改从有效关节的最近公共祖先骨骼查找上级） |
| 概要计数 | — | 概要原有 `bones` 计数，`AssetModelVO` 另返回 `boneCount`，EntityDef 列表与资产卡片显示骨骼数 |
| D24 默认词表 | — | 词表类 `am/domain/AssetSceneConfigDefaults` |
| D25 文件导入 | 推荐 `importFile` | 已实现：通用 EntityDef `json` 字段可选 `importFile: {accept}`，浏览器端读取（≤1 MB、须为合法 JSON）后填入编辑器，随表单保存走后端校验；演示配置为测试资源 `apps/service/aaf-api/src/test/resources/gltf/RobotExpressive.scene-config.json` |
| D25 更新语义 | 更新带 `sceneConfig` 时整体替换 | 同上；更新 DTO 的乐观锁字段名为 `expectedVersion`（见 [design.md 实现偏差](design.md#实现偏差)） |

### 页面上下文（D29）

- CHAT 模式 AG-UI 请求的 `forwardedProps.pageContext` 白名单只有 `assetId`（UUID 字符串）：其他键 WARN 后忽略，格式非法返回 400；非 CHAT 模式带该字段时 WARN 后忽略。
- 服务端经 `AssetSceneApi.findManifest`（当前工作区 + PARSED）校验后映射为结构化输入变量 `currentAssetId`、`currentAssetName`，进入提示的"结构化输入变量"材料；资产不可读时 WARN 后忽略，不阻断对话（`AssistantAguiController.chatPageVariables`）。
- 上下文只是提示：`scene_control` 的 `assetId` 仍为必填，不回退到页面资产；`InvocationContext` 未加字段。`DESCRIBE` 只返回清单摘要，不带 `clientCommand`。
- 前端经 `useChatterPageSession({ …, pageContext: { assetId } })` 登记，由 GlobalChatter 透传到 `forwardedProps.pageContext`。

### 前端

- 3D 场景页不内嵌 `<Chatter>`：使用 Studio 全局单例 GlobalChatter 的 panel 布局（`useChatterLayoutPreference("panel")`），并以 `useChatterPageSession` 登记技能、独立线程 key `aaf:scene3d-thread-id`、`sceneControlToolkit`、标题与页面上下文；离开页面恢复普通助理（`apps/webui/src/app/studio/create/tools/scene3d/page.tsx`）。
- 场景 store 的高亮（`highlighted`）与选中（`selected`）分离：助理指令写高亮，点选部件写选中；点部件或画布空白处清除高亮。
- 无资产空态的"去资产管理上传"入口只对有资产创建权限的用户显示为链接。
- 指令卡片识别 `DESCRIBE`，显示"读取场景信息"，不派发到画布。

### 技能与欢迎建议

- 技能 `system.skill.scene-3d-control` 的 md 已升 v3（去掉写死的场景与清单，改为读取 `currentAssetId` 并"先 DESCRIBE 再控制"）；`SkillMarkdownSourceSynchronizer` 只在技能表为空时导入，已有库需重建或手工更新。
- 欢迎建议改为角色级字段 `ai_role.welcome_suggestions`（≤6 项），接口 `GET /api/system/chat/suggestions?skill=`：有 `skill` 时按技能锁定的角色取，否则取默认助理默认角色；删除硬编码建议表，访客建议不变。3D 场景角色种子带四条建议。

### 指令下发通道

`scene_control` 的指令经工具结果元数据 `clientCommand` 随本次运行的 AG-UI SSE 下发，契约见 [执行事件与投影 · 工具客户端指令](../../../design/framework/intelligent/runtime-event.md#工具客户端指令clientcommand)。
