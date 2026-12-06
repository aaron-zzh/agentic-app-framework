---
level: Practice
layer: Model
purpose: 基于 NexusKB 说明 3D 图纸、UE 资产与 CAD 文件的入库、向量化、社区分层与精准召回技术方案
status: draft
version: 0.2.0
date: 2026-12-05
author: AaronZZH
tags:
  - 3D
  - UE
  - CAD
  - NexusKB
  - PgVector
  - Neo4j
  - 社区检索
dependencies:
  - ./nexus-knowledge-tech.md
related:
  - ../../../../prd/knowledge-management/knowledge-lifecycle-and-multimodal.md
scope:
  includes:
    - 3D 图纸与 UE 资产入库流程
    - 资产粒度解析与空间拓扑提取
    - 文本、视觉、社区摘要三类向量
    - 社区分层召回与唯一匹配策略
    - 社区计算选型（Neo4j GDS 社区版）
    - CAD 文件（DXF、DWG、STEP、NX、SolidWorks）解析与入库
  excludes:
    - UE 插件与脚本的具体实现
    - 多模态模型供应商选型细节
gains:
  - 能说明 3D 资产如何接入现有 NexusKB 入库管道
  - 能说明从提问到召回唯一 3D 资产的完整链路
  - 能按格式选择 CAD 解析工具并接入同一入库与召回链路
changelog:
  - 2026-12-05 v0.2.0 | 补社区计算选型（GDS 社区版及替代方案）与 CAD 文件处理方案
  - 2026-12-05 v0.1.0 | 初版：以问答形式整理 3D 数据入库、向量化与召回方案
---

# 3D 资产知识库技术方案

> 本方案为规划设计，当前代码尚未实现 3D 解析。入库管道、混合检索与重排复用 [NexusKB 技术设计](./nexus-knowledge-tech.md) 的现有能力，社区分层沿用其中「社区检索」一节的设计。

## 3D 数据入库过程

### 3D 图纸、UE 建模这类资产，实际落地时完整的入库流程是怎样的？

3D 资产复用现有知识库入库管道，只需新增一个 3D 解析器。流程是：上传原件 → 存对象存储并记版本 hash → 离线解析出结构化信息和多视角渲染图 → 生成资产描述文本 → 向量化 → 属性写入 PostgreSQL，关系写入 Neo4j → 图谱聚类生成社区和社区摘要 → 发布。新版本没处理成功前，线上一直用旧版本。

### 3D 模型无法像文档一样直接切片，解析环节具体是怎么处理的？保留了哪些关键信息？

不按文本切片，按资产粒度拆，一个模型、Actor 或蓝图就是一个单元。保留的信息有：名称和路径、尺寸包围盒、面数和 LOD、材质列表、标签、多视角缩略图，以及能定位回原资产的路径和版本。

### UE 资产里的材质、蓝图、层级关系等空间拓扑信息，入库时是如何提取和存储的？

用 UE 的 Python 脚本批量导出：AssetRegistry 拿依赖关系，Editor API 拿父子层级、Transform 和材质槽，蓝图导出组件树和引用关系。属性存 PostgreSQL JSONB，用于过滤；关系存 Neo4j 图谱，用于图检索。再用 Leiden 算法对图谱聚类，把关联紧密的资产聚成社区，比如"工业厂房场景""中式家具"，并由 LLM 为每个社区生成摘要。

## 向量化与召回过程

### 3D 数据转向量的具体实现方式是什么？用的什么模型、怎么做的 Embedding？

存三类向量：

- **文本向量**：把资产描述文本（名称、材质、尺寸、功能）用千问文本 Embedding 编码，1536 维。
- **视觉向量**：把多视角渲染图用多模态 Embedding 编码，支持以图搜模型。
- **社区摘要向量**：用于先定位资产群。

### 用户提问后，从向量库里召回 3D 资产的完整链路是怎样的？有没有额外的过滤或重排机制？

先做权限校验，只查用户有权访问的库。然后用问题匹配社区摘要，先锁定少数相关的资产群。再在社区内做向量、关键词、图谱三路并行召回，用加权 RRF 融合排序，取前 40 条交给 Rerank 模型精排，最后按来源和类型过滤，返回 TopK，并附上社区摘要做上下文。

### 假设库里有 100 个相似的 3D 模型，用户问一个具体需求时，怎么保证能精准定位到唯一匹配的那个？

分层收窄：

1. 用社区摘要把范围缩到相关的资产群。
2. LLM 从问题里抽出类别、尺寸、材质、所属场景等条件，在结构化字段里精确过滤。
3. 用图谱关系和重排在剩下的几个里排序。
4. 第一名明显领先就直接返回；几个候选分数接近时，反问一个能区分它们的属性，不硬猜。

精准度主要取决于入库时元数据抽得是否完整。

## 社区计算选型

### 为什么需要 GDS 插件？有没有其他方案？

社区分层要对图谱跑 Leiden/Louvain 聚类，Neo4j 本身不带这类图算法，由 GDS（Graph Data Science）插件提供。

GDS 社区版免费可用：

- 不需要 license，算法与企业版相同，包括 Leiden 和 Louvain；限制是计算最多使用 4 个 CPU 核，且没有 RBAC 集成和官方支持（[来源](https://community.neo4j.com/t5/neo4j-graph-platform/license-model-of-gds/m-p/45985)）。
- Neo4j 服务端发行包已自带 GDS 插件，放入 plugins 目录并开启 `gds.*` 存储过程权限即可使用（[来源](https://neo4j.com/docs/graph-data-science/current/installation/neo4j-server/)）。
- 4 核限制对万级到十万级节点影响不大。

**结论**：社区计算采用 GDS 社区版，与 [NexusKB 技术设计](./nexus-knowledge-tech.md) 的「社区检索」一致。聚类结果写回 PostgreSQL 作为真理，Neo4j 侧只是可重建的派生数据。

GDS 不可用时的备选方案：

| 方案 | 做法 | 优点 | 缺点 |
|------|------|------|------|
| UE 层级当社区 | 关卡、文件夹、蓝图归属直接作为分组 | 零依赖，实现最快 | 质量取决于目录整理 |
| Java 内跑 Leiden | 用 CWTS `networkanalysis` 库，从 PostgreSQL 读关系计算 | 不依赖 Neo4j 插件 | 需自行处理大图内存与增量更新 |
| 按向量聚类 | 对资产向量做 K-Means 或 HDBSCAN（Java Smile 库） | 不需要图关系 | 只反映语义相似，不反映拓扑 |
| Python 旁路服务 | `igraph` + `leidenalg` | 算法最成熟 | 多一个服务；`leidenalg` 为 GPL 协议 |

## CAD 文件处理

### CAD 文件是否可以类似处理？

可以，和 UE 资产的思路一致：按零件或图纸拆单元，抽出结构化属性，关系建图，再用 GDS 聚类。

按格式选择解析工具：

| 格式 | 解析工具 | 抽取内容 |
|------|---------|---------|
| DXF（2D 图纸） | `ezdxf`（Python，MIT 协议） | 图层、块、块属性、文字标注、尺寸、标题栏（图号、名称、材料、比例） |
| DWG | 先用 ODA File Converter 转成 DXF，再按 DXF 处理 | 同 DXF |
| STEP / IGES（3D） | OpenCascade（`pythonocc`，LGPL 协议） | 装配树、零件名、包围盒、体积、材料属性；同时渲染多视角图 |
| NX、SolidWorks 原生格式 | 先导出 STEP，或用 NX Open 等厂商 API | 加上参数、特征树、PMI |

接入现有框架：

- **入库**：新增 CAD 解析器，输出 JSON 后转成描述文本，走现有入库管道；属性存 JSONB。
- **图谱**：建立装配包含零件、零件使用材料、图纸描述零件、图纸引用块、零件替代零件等关系。
- **社区**：用 GDS Leiden 在装配和引用关系图上聚类，自然形成产品线、部件族等社区，再由 LLM 生成社区摘要。
- **召回**：与 3D 资产一致。图号、材料、尺寸先精确过滤，再走三路召回和 Rerank。图号、零件号是唯一标识，精准定位比 UE 资产更容易。

注意事项：

- PRD 中 CAD 的支持级别为"MVP 只做 `METADATA`"，本方案会升级到 `STRUCTURED`，需由协调者先更新 [知识资产生命周期与多模态](../../../../prd/knowledge-management/knowledge-lifecycle-and-multimodal.md)。
- ODA File Converter 免费，但用于商业产品前需确认许可条款。
- 扫描版图纸没有矢量数据，只能走 OCR，精度明显下降。
