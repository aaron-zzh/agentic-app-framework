# 用户故事看板

所有用户故事的唯一来源。条目由 product agent 细化后登记，协调者维护编号和状态。

编号规则：`AAF-{三位序号}`，全局递增，不按版本重置。当前最大编号：**AAF-148**，新一级用户故事从 AAF-149 开始。添加新条目后必须同步更新此行。

## 当前迭代（v0.13）

- [ ] AAF-112 (创建: 09-05) Content Studio 项目先行完整闭环（项目动态物化与双视图工作台；对象创作、素材版本、可靠执行与候选采用；DeliverableSet manifest、审核退回/stale、Work/Publication、完成归档；完全不依赖 Chatter）任务: docs/task/v0.13/AAF-112/tasks.md
- [ ] AAF-113 (创建: 09-05) 对话式项目创作（复用现有助理与 `/agui/run`，项目上下文→内容创作 Skill→manual/auto 模式→受控项目 Tool→文档/图像/视频结果闭环；不向普通聊天或 AigcActionCommand 增加 mode 参数；依赖 AAF-112 项目先行门与 AAF-115 canonical Task）需求: docs/task/v0.13/AAF-113/requirement.md 任务: docs/task/v0.13/AAF-113/tasks.md
- [ ] AAF-115 (创建: 09-11) 统一 Task/TaskPlan/Execution 任务模型与 DAG 编排（移除 AssistantTask/DelegatedTask 双真理源；普通 CHAT 只建 Execution；复杂任务使用唯一 Task + 可选 TaskPlan；支持串行、并行、join、fan-out/fan-in、恢复与 fencing）任务: docs/task/v0.13/AAF-115/tasks.md
- [ ] AAF-117 (创建: 10-12) 任务式调用执行形态与全环节流式可视化（TASK 路径 delta 不落库并实时转发；DIRECT/TASK 统一为协调者的轻量态与任务态；协调者直答与交付、分解策略 AUTO/NONE/REQUIRED；内置技能与控制工具重命名；聚合要求与聚合者输入契约；harness 驱动的产物保存；各节点输出按节点折叠展示；依赖 AAF-115）设计: docs/design/adr/ADR-008-task-execution-shape-and-streaming.md 任务: docs/task/v0.13/AAF-117/tasks.md
- [ ] AAF-123 (创建: 11-08) 助理消息语音播放改为后端实时流式 TTS（新增 `POST /api/voice/tts/stream` 流式返回 16kHz PCM，复用 `SpeechService.startTtsTask` 实时连接池与积分预检结算；前端 PCM 分片排队播放、支持停止，默认服务端模式，用户可手动切回浏览器 speechSynthesis；🟡 中风险）任务: docs/task/v0.13/AAF-123/tasks.md
- [ ] AAF-125 (创建: 11-09) Studio 首页座舱大屏与项目主页布局拆分（最近项目与项目模板移到 `/studio/projects` 未筛选视图顶部；首页改为座舱大屏：中央 xyflow 多智能体协作画布作背景，标签页切换协作关系［助理→角色→技能/工具/知识库，真实数据］与运行实况［任务流程、动态状态、审批演示，示例数据待 AAF-115］；左栏资源列表，右栏可折叠积分与运行统计，底部 200px 半透明可折叠创作区与最近生成条；积分图表抽成共享派生 hook 与积分中心同源；首页顶栏可收起；自定义显示保留并预留添加图表；修订 AAF-100 首页四行约束；只改前端，🟡 中风险）任务: docs/task/v0.13/AAF-125/tasks.md
- [ ] AAF-126 (创建: 11-09) 角色分类（新增 `ai_role_category`：系统预置分类由管理员维护、所有用户可见，用户私有分类仅本人可见可改；`visibility` 取 SYSTEM/PRIVATE 加 `owner_id`，基于 BaseCrud 提供标准 CRUD，读取范围由记录规则声明并在列表追加业务条件兜底，写入由服务层校验所有权；`ai_role.category_id` 按角色所有者归类，内置与公开角色只能归入系统分类，发布时私有分类不随副本带出；管理后台 EntityDef 维护系统分类，用户端角色库按分类筛选并管理自己的分类；种子预置通用、内容创作、智慧养老、智慧农业并回填存量内置角色；不做用户把内置角色放进私有分类；🔴 高风险，设计已于 11-09 经人类确认，先做后端）任务: docs/task/v0.13/AAF-126/tasks.md
- [ ] AAF-127 (创建: 11-11) 助理协调者自动切换角色与任务升级续流（删除 L0 角色选择，未锁定时从会话当前角色或默认角色起步；新增 `activate_role` 轻量态切换并在同一 Run 续接；`promote_to_task` 携带角色与形态，升级后同一条 SSE 继续接任务事件；TASK 允许自动路由；委派授权基线改为助理已发布角色目录、执行者技能可选；首页看板经公共 SSE 接收任务与节点状态；🔴 高风险，设计已于 11-11 经人类确认）设计: docs/design/adr/ADR-011-assistant-single-entry-and-on-demand-role.md 任务: docs/task/v0.13/AAF-127/tasks.md
- [ ] AAF-128 (创建: 11-12) 轻量态遇授权工具自动升级并携带待执行调用（DIRECT 下 `DefaultToolGateway` 判定需授权时不再拒绝，由 harness 自动 promote 为 Task，并把待执行工具调用［工具名、参数、toolCallId、已解析资源］带入新任务，协调者节点首轮直接重放该调用发起 HITL，不再让模型重新查询；只在副作用发生前触发，保持 `sideEffectEpoch=0` 升级前提；同时修复授权等待后 `VALIDATION_FAILED`/`EXECUTION_PAUSED` 写入已关闭 Dispatch 导致 `StaleExecutionException`、审批卡片丢失；不做 DIRECT 原生 HITL；前端对自动升级显示审批提示；🔴 高风险，设计已于 11-12 经人类确认）设计: docs/task/v0.13/AAF-128/design.md 任务: docs/task/v0.13/AAF-128/tasks.md
- [ ] AAF-129 (创建: 11-13) 角色绑定技能时工具授权一致性（角色保存时校验已绑定技能当前版本的 required 工具 ⊆ `tool_whitelist`，缺失即拒绝并列出缺失工具；用户端编辑器绑定技能时自动补全必需工具；不新增 SQL，运行时规则不变）任务: docs/task/v0.13/AAF-129/tasks.md
- [ ] AAF-130 (创建: 12-05) 知识图谱社区分层与 3D 场景对话控制演示（社区按知识库开启、默认关闭，实体数低于阈值跳过；Neo4j GDS 社区版 Leiden 多层聚类，结果与摘要版本以 PostgreSQL 为真理、按代际发布，成员与输入摘要都不变才复用摘要；无 Neo4j 或未装 GDS 时社区计算失败、检索照常；检索模式 NONE/LOCAL/DRIFT 由服务端按知识库配置，GLOBAL 移出；演示用默认助理 + 内置角色"3D 场景" + 内置通用技能"3D 场景控制"，角色绑定 `scene_control` 与 3D 场景知识库并加入默认助理模板，页面传技能锁定角色；Studio 工具箱新增 3D 场景页，R3F 渲染 RobotExpressive.glb，右侧复用 Chatter；种子未部署直接修改 v12/v20/v21；3D 演示先行，社区部分依赖 AAF-122 #12204～#12213；🔴 高风险，设计待人类审核）需求: docs/task/v0.13/AAF-130/requirement.md 设计: docs/task/v0.13/AAF-130/design.md 任务: docs/task/v0.13/AAF-130/tasks.md
- [ ] AAF-131 (创建: 12-05) 知识库 3D 资产（GLB）解析入库与资产列表预览（首期只支持 GLB 与内嵌资源 glTF；新增 `GltfImporter` 解析节点层级、部件、材质、骨骼、动画驱动、表情、包围盒，生成章节化文本走现有管道；结构关系由导入器确定性生成三元组，复用 `ExtractedTriple` 与 `persist`，不调用 LLM；`ImportResult` 契约增字段、所有导入器同步；PostgreSQL 为真理源，Neo4j 仅投影；不新增资产表，`ai_knowledge_document` 加 `asset_profile`；知识库详情页 3D 资产筛选、卡片与交互预览，抽取 AAF-130 渲染能力为共享 `ModelViewer`；PRD 多模态矩阵 GLB/glTF 升为 STRUCTURED；一期上传（仅知识库直传，扩展名 + 文件头，模型上限 50 MB）与列表预览先行，二期解析入库依赖 AAF-122 #12204～#12213 与 #12222；🔴 高风险，设计待人类审核）需求: docs/task/v0.13/AAF-131/requirement.md 设计: docs/task/v0.13/AAF-131/design.md 任务: docs/task/v0.13/AAF-131/tasks.md
- [ ] AAF-133 (创建: 12-06) 3D 模型资产管理（独立资产模块 `module.asset`，`asset_model` 表为真理源：上传、存储、名称/描述/标签编辑、解析概要、后台 EntityDef 管理与预览；按配置以 `BUSINESS_OBJECT` 来源同步派生文档到知识库，复用 `GltfImporter` 生成文本、三元组、向量与 Neo4j 投影，MODEL 节点回指 assetId；替换 AAF-131 知识库直传 GLB 入口与 `asset_profile` 列，禁兼容层；🔴 高风险）
- [ ] AAF-132 (创建: 12-05) AIGC 项目模板简化与通用化（无品牌资料时以一句话介绍或项目资料驱动创建，品牌作为可选资料；创建与生成两种情况统一为同一流程，人工节点收敛为选模板、提供资料、创建并开始、确认规划、完成交付；未设 `<槽位>.adopt` 确认门的槽位默认采用首个候选；修复确认门键校验导致目录模板无法创建项目；模板通用化：通用模板补生成指令、动作元数据由蓝图推导、按页摘取显式开启；第二批按依赖分批推进、风格通用化、初始化字段复用、无需审核的交付；种子未部署直接修改 v17/v24；跨前后端 🔴 高风险，方案已于 12-05 经人类确认）任务: docs/task/v0.13/AAF-132/tasks.md
- [ ] AAF-134 (创建: 12-06) 文档引擎与视图运行时（第一期，P1；Epic「智能文档：一切皆文档的生成式交互」基础，按学记"一切皆文档"模型从零实现，不复用 PageEngine；文档为唯一真理源：内容（语义单元与关系，与视图无关）+ 多个视图，页→图层→语义组件位置/时间/动效/定时动作归分页视图；引用素材、版本不可变、保存前校验；语义组件注册须带语义描述，按内容语义×视图种类选语义组件；第一期视图为分页 + 大纲，三维视图随 AAF-138，读到三维视图按未知视图回退；视图切换不产生版本并保留时间位置；浏览模式［翻页、自动播放、配音字幕同步、定时动作］；宿主为智能文档页与逐帧渲染页；未注册语义组件与失效素材降级；含最小后端［文档存储、使用方 sdoc.user、文档与版本读写 REST、服务端目录校验、基线冲突与幂等］与我的文档列表、新建空白文档、内置示例文档；视口嵌入、模板、分享链接、对话卡片/项目工作台/公开页嵌入移到后续期；后端 aaf-framework 文档引擎 + aaf-api 智能文档模块 module.sdoc，迁移 v700__sdoc_schema.sql，前端 @aaf/sense-ui；概念见智能文档领域模型 docs/design/sdoc/document-engine.md）PRD: docs/design/sdoc/prd.md 需求: docs/task/v0.13/AAF-134/requirement.md
- [ ] AAF-135 (创建: 12-06) 文档编辑模式（第一期，P1；分页与大纲视图编辑：页面列表、图层面板［层级、锁定、隐藏］、页内时间线［配音轨道 + 每语义组件一轨，拖动出现消失、动效块、定时动作标记］、属性面板、编辑区缩放平移；所有操作为指令，撤销重做 ≥50 步；校验后保存为新版本，基线过期提示冲突不静默覆盖；使用 AAF-134 的文档与版本接口，不新增后端；仅 PC/平板编辑；三维锚点、套模板与另存为模板、助理复合指令移到后续期；依赖 AAF-134）需求: docs/task/v0.13/AAF-135/requirement.md
- [ ] AAF-136 (创建: 12-06) 助理生成与修改文档（后续期，P1；承担场景 S3 验证；对话生成文档并以卡片嵌入，只用已注册语义组件、模板与动效预设，结果须通过校验；对话修改产生指令差异［高亮 + 变更清单］，整批接受或拒绝，未确认不改版本，基线变化后差异过期；卡片固定版本并提示新版本、可展开进入编辑；失败退积分；依赖 AAF-134/135）需求: docs/task/v0.13/AAF-136/requirement.md
- [ ] AAF-137 (创建: 12-06) 场景验证 S1：AIGC 演示编排与发布到本平台（后续期，P1；项目"编排文档"动作只读已采用素材，选模板与预设、配音与数字人对齐、素材不足处理；演示文档作为项目交付物沿用候选/采用/确认替换；收录作品后经新渠道"本平台"发布，冻结版本、更新发布沿用链接、可见范围三档与公开前内容安全检查、公开页浏览次数、撤回重发；复用作品与发布记录；演示视频复用 AAF-139；依赖 AAF-134/135/136）需求: docs/task/v0.13/AAF-137/requirement.md
- [ ] AAF-138 (创建: 12-06) 场景验证 S2：教学课件 3D 讲解页（后续期，P2；含第一期移出的三维视图、视口嵌入与三维编辑；教师对话指定资产库模型与讲解要点，助理生成讲解稿、配音与按句对齐的三维视图定时动作［聚焦、高亮、播放动画、显隐、复位］，讲解页以视口嵌入本文档三维视图，只引用模型真实部件并列出未匹配项；时间线微调，改稿后未手动调整的动作重新对齐；学生端多端浏览，暂停可操作模型；不新增 3D 能力；依赖 AAF-134/136）需求: docs/task/v0.13/AAF-138/requirement.md
- [ ] AAF-139 (创建: 12-06) 视频生成（类 Remotion）（第一期，P1；确定性逐帧渲染：渲染页 + FrameClock + 就绪握手［借鉴 Remotion delayRender 思路，不引入其代码］+ 截帧 + ffmpeg 合成音轨，按版本异步生成 1080p 30fps MP4，含配音、可选字幕、动效、定时动作；第一期走服务端 Playwright，浏览器端 WebCodecs 本地导出为后续可选；同版本两次生成帧哈希可比、音画偏差 ≤1 帧、失败可重试、同版本同选项复用；第一期不计费、不含三维画面；PPTX 导出不做；依赖 AAF-134）需求: docs/task/v0.13/AAF-139/requirement.md
- [ ] AAF-143 (创建: 12-14) 文档导入后端异步处理（上传为平台文件后提交后端任务，按目标类型 + 文件格式沿类型继承链分派导入处理器；已有文档中导入为追加新版本，新建时多文件合并为一份；导入窗口展示任务状态，关闭不中断，SSE 推送进度；第一期读取器 PDF/图片/Markdown、处理器演示与文档，删除前端解析路径；新增通用任务表 sdoc_job；依赖 AAF-134、AAF-141；🔴 高风险，方案已于 12-14 经人类确认）设计: docs/task/v0.13/AAF-143/design.md 任务: docs/task/v0.13/AAF-143/tasks.md
- [ ] AAF-144 (创建: 12-14) 演示的讲稿、配音与数字人口型视频（AAF-143 通用任务 sdoc_job 的 TRANSCRIPT/NARRATION/AVATAR 三种任务：讲稿按页分批生成、按输入哈希跳过未变页；逐句合成并按句子哈希复用音频，CosyVoice 字级时间戳写入 cues.words；数字人按形象图 + 整页音频生成口型视频，超单段上限按句切段，改稿后只标过期、用户确认才重做；导入后可自动串联；删除前端 narrate；数字人先只接阿里云；依赖 AAF-143；🔴 高风险，方案要点已于 12-14 经人类确认）设计: docs/task/v0.13/AAF-144/design.md
- [ ] AAF-145 (创建: 12-14) 时间线编辑：监控区剪辑 + 属性区调参（统一时间模型 + 按类型轨道适配器，时间线组件挂监控区［剪辑 / 任务页签］，选中对象参数在属性区按 schema 生成表单，播放器与时间线共用焦点画板时钟；AI 优先：生成在前、选中即问、修改走提案；首期在线演示，后续课程串联与 AIGC 视频初剪［新类型视频剪辑］；参考 Remotion 思路与 Kokonut Clip Trimmer，不复制剪映/PPT 功能面；删除画板内 TimelinePanel；依赖 AAF-144；🔴 高风险，方案已于 12-20 经人类审核）设计: docs/task/v0.13/AAF-145/design.md 任务: docs/task/v0.13/AAF-145/tasks.md
- [ ] AAF-147 (创建: 12-19) 视频课程的学员在线学习（播放器互动层，不进 MP4：讲稿同步与点句跳转、按逐字时间与 PDF 文字位置自动生成标记动画［老师可删改］、章节目录与断点续看、时间戳笔记［annotation 文档］、知识点卡片与图谱、课程范围问答［引用页与时间］、章节小测［老师审核］；AI 生成的互动内容经老师审核后可见；依赖 AAF-144、AAF-145；能力划分见 presentation.md「视频课程路线」）
- [ ] AAF-148 (创建: 12-20) 通用视频视图（画板视图「视频」，演示、文档先用，视频剪辑与课程复用：文档内视频单元与演示导出成片［导出成功写入 data.exports］组成播放列表；B 站专栏式连播：播完自动下一个，本文档播完切到所在课程或文件夹包含顺序中的下一份文档；抖音式刷视频模式：竖屏上滑跨文档切换、预加载；设置连播、模式、倍速为本地界面偏好；一期全做，暂不具备的能力［显式下一篇关系等］先占位；🔴 高风险，方向已于 12-20 经人类确认）设计: docs/task/v0.13/AAF-148/design.md

## 待排期
- [ ] AAF-140 (创建: 12-13) 数字座舱应用框架（智能文档的产品层与基础模块前端原型：入口［首次播放入口视频，播完或 5 秒后进入，可跳过］与公开落地页 /sdoc/home；座舱外壳按应用结构文档在插槽挂载模块［顶栏、导航区：空间/最近/标签/收藏/应用/收集箱/垃圾箱/设置、可折叠属性与监控区］；工作区［1～5 个画板与预设布局，默认欢迎文档］；画板宿主［协作通道状态，内容交给占位渲染引擎，待 DocSurface 替换］；外壳基础设施［文档与资源解析、命令总线、协作连接、模块与组件注册表］先留接口与占位；助理与工具箱占位；应用列表［内置应用清单，创作工作室跳转 /studio］；主题跟随全站；路由 /sdoc；服务端数据先用本地数据经 TanStack Query 封装，界面状态用 Zustand；只改前端；🔴 高风险，人类已于 12-13 同意先出第一版再调整）需求: docs/task/v0.13/AAF-140/requirement.md 设计: docs/design/sdoc/cockpit.md
- [ ] AAF-141 (创建: 12-14) 在线演示前端原型（场景 S4 只走 PDF 路径，设计见 presentation.md：在线演示是应用文档，由演示模板、导入/剪辑/录制三个插件与分页、大纲视图定义组成；一份「演示」文档 N 页，分页数据存视图层 layouts.paged；浏览器内用 pdfjs-dist 读文字与书签，PDF 原页直接渲染为页背景，书签转章节；原 PDF 经现有上传接口备份为平台文件，失败时用本地副本；分页播放器［换页转场、块动效、按句字幕、配音、同步讲稿］，数字人复用助理关联的形象，静态、可拖动与折叠；编辑模式时间线面板改讲稿、按句 TTS 配音；录制对话框（后端待接入）；示例演示放「空间 → 示例」；导入的文档存本地，音频与 PDF 副本存 IndexedDB；不做 PPTX/PPT、视频导出与后端；依赖 AAF-140；🔴 高风险，方案已于 12-14 经人类确认）需求: docs/task/v0.13/AAF-141/requirement.md 任务: docs/task/v0.13/AAF-141/tasks.md 设计: docs/design/sdoc/presentation.md
- [ ] AAF-142 (创建: 12-14) 模板库前端原型（「空间 → 模板」文件夹以模板库视图打开，按项目管理、办公、演示、教学、数据、思维分类筛选与搜索，点「使用」套用模板新建文档并在焦点画板打开；工具箱与环形菜单「从模板新建」打开同一模板库；文档元数据增模板字段 purpose、category、cover、creates、comingSoon 与来源 template；新增类型「文档模板」，内置一页纸项目管理、OKR、会议记录、年终总结，新建为普通富文本文档；演示模板进模板库；课程、表格、思维导图显示为即将推出；只改前端，新建的文档存本地；依赖 AAF-140、AAF-141；方案已于 12-14 经人类确认）任务: docs/task/v0.13/AAF-142/tasks.md 设计: docs/design/sdoc/document-engine.md#模板库

- [ ] AAF-124 (创建: 11-08) 助理执行过程可观测与智能体评测（一期：按执行分组的轨迹摘要日志［角色、技能、工具、记忆与知识库检索、工具调用、任务拆分、子智能体、执行后学习］，失败收口打印堆栈，长期记忆学习改尽力而为并修复 PSQLException；二期：Micrometer Tracing + OTLP，按 OTel GenAI 约定出 span，复用 AgentScope TelemetryTracer，后端可替换；三期：评测数据集与分数落 PG、EntityDef 管理，OpenJudge Python 旁路服务评分，点踩反馈转用例，离线批次 + 线上抽样；🔴 高风险，需 architect 设计并经人类审核）调研: docs/task/v0.13/AAF-124/research.md 任务: docs/task/v0.13/AAF-124/tasks.md

- [ ] AAF-116 (创建: 09-11) 对话式受控实体 CRUD 与失败任务资源处置（失败 Task 展示结构化资源链接；用户通过 UI 或 Assistant 查询、更新、归档或删除；复用 CrudResourceDefinition、AI_ACTION、AiBusinessActionTool 与 EntityActionRegistry；写操作受 Task、权限、确认、版本、引用检查、幂等和审计约束；不自动删除，依赖 AAF-115）需求: docs/prd/assistant/conversational-controlled-entity-crud.md

- [ ] AAF-118 (创建: 10-14) Role 可见性与归属模型（`ai_role` 增加 SYSTEM/PUBLIC/PRIVATE 可见性；助理创建时复制模板初始角色，之后用户从角色库自行绑定内置、公开和自己的私有角色，受绑定上限与默认角色保护约束；用户可创建私有角色；保存、绑定与运行时校验技能与工具引用，公开或内置角色不得引用私有技能，私有角色引用的工具只校验已登记启用、不限风险等级；系统受管助理如客服不开放用户绑定；失效的非默认绑定在加载时跳过；技能可见性变更做反向引用保护；追加角色绑定知识库改为 `knowledge_search` 工具按需检索，移除 L1 知识预检索）需求: docs/task/v0.13/AAF-118/requirement.md 设计: docs/task/v0.13/AAF-118/design.md 任务: docs/task/v0.13/AAF-118/tasks.md

- [ ] AAF-119 (创建: 10-14) 实时通道收敛与全局事件通道（保留 WebSocket［通知、IM、语音、画布］、一条全局 SSE、AG-UI Run SSE 三类通道；全局 SSE 由 `/api/aigc/events/stream` 泛化为中性命名 `/api/events/stream`，通用事件表与统一发布入口，AIGC 事件加 `aigc.` 前缀；异步任务事件并入并删除 `/api/async-tasks/events`，`SseSessionManager` 改造为全局 SSE 的传输层；通知移除 SSE 传输分支；前端单例连接按事件类型前缀分发，挂到 workspace 与 Studio 布局；清理无后端端点的导出进度 Hook 与重复通知 Hook；设计已确认，不以 AAF-112 #11206、AAF-113 为前提）需求: docs/task/v0.13/AAF-119/requirement.md 设计: docs/task/v0.13/AAF-119/design.md 任务: docs/task/v0.13/AAF-119/tasks.md
- [ ] AAF-120 (创建: 10-15) 养老业务模块 elder（居家与社区养老服务平台，按 todo 模块规范分七个业务子域加横切智能层：长者中心 profile［主数据、联系人与监护授权、健康档案、体征、能力评估］、服务资源 provider［服务商、护理员、资质、排班、评分］、服务商城 mall［目录、套餐、订单、权益］、服务执行 workorder［派单、上门、工单闭环、评价］、安全守护 guard［呼叫、设备、预警与响应升级］、结算中心 settle［费用、补贴、分账、对账，复用 pay 与结算引擎渠道］、监管运营 ops［质控、投诉、报表、大屏］；agent 智能层只通过各域 api 提供工具、技能、角色与知识库种子；建议分三期：一期［居家养老，机器人为主要终端］七个核心场景——基础信息 profile、预警 guard［跌倒、一键求助、长时间无活动、设备离线，站内信+服务号通知，短信预留开关默认关闭］、用药提醒［含对话创建］、陪伴聊天［机器人对接 AAF 助理，设备语音网关提供识别/对话/合成］、服务预约 mall［精简，运营线下安排］、康复指导 rehab［关联知识文档，查看+问答］、相册管理 album［机器人照片上传，家属管理］+agent 最小集，共 13 个实体，不做支付，内部按 M0 通信 PoC、M1 预警/用药/设备配对与 MQTT 通道、M2 相册/预约、M3 助理语音/康复四个里程碑交付；二期 provider、workorder、settle、更多视觉预警、短信启用；三期 ops、入户识别；设备通信按既有 ModBot 通信设计实现 MQTT 子集（租约字段对非物理能力暂不实现），设备屏幕配对码绑定，计费主体为设备所有者；前端一期只做运营管理端（EntityDef 驱动），家属端后置；broker 定为 EMQX 单节点与 Java 服务同机独立容器运行（一台测试设备，不压测），阿里云云消息队列 MQTT 版（按预留量收费）与物联网平台（已停止新购）不采用；运营 7x24 值班用一个默认统一服务账号；预警同时通知运营值班（站内信加钉钉群，复用现有发送器）和联系人站内信，不做逐级升级；复用现有 AsyncQueueTaskService，不新建 Redis 消息队列；设计已于 10-15 通过人类审核，可按任务开工，🔴 高风险，设计变更需重新审核）需求: docs/task/v0.13/AAF-120/requirement.md 设计: docs/task/v0.13/AAF-120/design.md 任务: docs/task/v0.13/AAF-120/tasks.md
- [ ] AAF-121 (创建: 10-16) 微信登录与扫码绑定设备（开放平台扫码登录补 unionid 并打通多入口账号；服务号扫码关注登录［带参临时二维码、subscribe/SCAN/unsubscribe 事件、微信内二次确认防扫码钓鱼、关注状态记录］；微信内 H5 服务号网页授权登录；服务号 AccessToken 改 Redis；家属微信扫设备屏幕二维码自助绑定设备［二维码改 HTTPS 链接且只带配对码、落地页、专用绑定接口、管理设备授权范围、所有者默认当前用户］；先行安全修复［设备二维码带 `deviceCode`，已于 10-16 去掉，只含配对码］；非目标：粉丝管理、小程序承接、预警模板消息内容；前置：已认证服务号、网页授权域名与备案、服务号与网站应用绑定同一开放平台账号；依赖 AAF-120）需求: docs/task/v0.13/AAF-121/requirement.md
- [ ] AAF-122 (创建: 11-07) 知识图谱领域本体与实例双层抽取（按知识库隔离的本体层：实体类型含父类型、关系类型含定义与 subject/object 约束、别名同义词，变更产生新版本；实例层抽取受当前本体版本约束并记录版本；抽取注入本体词表，strict schema 枚举随本体生成，候选类型与关系经归一去重、达阈值自动生效，结构性变更走审核提案，管理后台 EntityDef 声明；本体变更后按影响范围回填并重算图投影，PG 仍为唯一真理源；新知识库以现有 12 个通用类型为默认本体；先行修复精确别名匹配不看类型与 LITERAL 整句滥用；🔴 高风险，设计经人类审核后开发）需求: docs/task/v0.13/AAF-122/requirement.md 设计: docs/task/v0.13/AAF-122/design.md 任务: docs/task/v0.13/AAF-122/tasks.md
- [ ] AAF-146 (创建: 12-19) 工具统一中枢重构（统一 `ToolDescriptor` 元数据契约取代 ToolMeta/ToolCatalogEntry/ToolDefinition/处理器自声明，目录覆盖层只能收紧；ToolProvider SPI 接入内部方法［`@AafTool`］、内置处理器、MCP［命名空间、健康检查、list_changed］、声明式 HTTP/OpenAPI、沙箱［ScriptExecutor 并入 SandboxPort，容器后端］、工作流与 Agent；`DefaultToolGateway` 为唯一调用入口并拦截器化，迁移置信度/内容安全/积分，ToolNode 与 REST 走网关，删除 ToolCallDispatcher 与 ToolResolver；工具集绑定、模式引用冻结展开、`tool_search` 按需加载；全程响应式，虚拟线程隔离阻塞工具，隔板熔断，长耗时工具经事件回传复用 HITL 挂起恢复；先行风险修复 #14601 已完成；🔴 高风险，需 architect 设计并经人类审核）设计: docs/design/framework/engine/execution/tools.md 任务: docs/task/v0.13/AAF-146/tasks.md
- [ ] AAF-027 (创建: 05-10) LLM 调用录制与回放（测试基础设施：拦截 LLM API 请求录制为 JSON，测试时回放，避免真实调用，保证确定性 + 降低成本）参考：Mastra `_llm-recorder`、WireMock、Spring AI MockChatModel
- [ ] AAF-035 (创建: 05-14) Nx 工程化持续优化（lefthook 迁移 + enforce-module-boundaries + publint/attw + 共享 tsconfig 包 + Changeset 版本管理）(依赖: AAF-028 packages/ 落地后)
- [ ] AAF-109 (创建: 09-01) 工具权限运行时安全加固（对齐官方 AgentScope Permission System 后发现的缺口：① Built-in Checks——工具按真实调用参数做动态安全检查，不可被 mode/rules 覆盖，如检测目标是否为生产资源；② 危险资源硬编码黑名单——`.env`/`.ssh`/`.git` 等命中即强制人工确认，连最宽松授权模式都不能绕过。AAF 当前只按工具名静态属性 `readOnly`/`reversible` 判定，全靠人工配置 `ai_tool_catalog`/`ToolPolicy`，无运行时兜底。技术方案见 AAF-107 dev-log 2026-09-01 对比分析）
- [ ] AAF-111 (创建: 09-03) Team 多角色协作前端入口（后端 `teamCoordinated`/`SubmitCoordinationPlanTool` 已完整支持已发布 Team board 引用冻结多 Worker 各自不同 Role/Skill 协作，但 `apps/webui/src` 全仓核实无任何页面/调用发送 `forwardedProps.mode="TEAM"` 或 `teamId`，webui 无 Team 创建/发布/Worker 配置任何入口。这是当前唯一能让"复杂任务拆分给不同角色/技能子智能体协作"安全落地的路径——非 Team 模式下协调计划强制 Executor Role/Skill 与协调者自身冻结值完全相等，是刻意的安全设计不应放开。技术背景见 AAF-107 #10708 架构评估 3）

## 下一迭代（v0.1.1）

### 前端重构

- [ ] AAF-037 (创建: 05-19) 前端差距分析与重构（对比结构化视图设计文档与当前实现、技术选型合规检查、产出重构任务清单并执行优化）(依赖: v0.1.0 完成)

### 增量功能

- [ ] AAF-097 (创建: 06-21) 邀请奖励页面（生成邀请链接 + 邀请历史 + 拦截路由弹窗，复用现有 brokerage 模块；后端补 INVITE 积分发放规则 seed + 注册时邀请奖励触发 + 三个 user-facing API + 全注册流程 referrerCode 透传；前端新增 /settings/invite 页面 + 全局拦截弹窗 + 侧边栏 Gift 入口 + RefCodeCapture 持久化）
- [ ] AAF-098 (创建: 06-21) 绑定手机功能 + 提现前实名校验（PUT /api/system/user/profile/phone 接口；brokerage_withdraw 申请前要求 User.phone 已绑定，符合"出钱时实名"行业共识）(依赖: AAF-097)
- [ ] AAF-099 (创建: 06-21) 会员套餐订阅与积分系统补全（取消订阅 + 升级补差价（时间比例）+ 立即结算积分（三笔流水）+ 降级排队（end_at 切换）+ 撤销降级 + 到期提醒/冻结至 FREE + AIGC 失败积分退还 + 充值积分 2 年统一 + INVITE seed 修正 500/30；自动续费扣款接口预留不实现）设计文档: docs/design/apps/service/membership-completion.md
- [ ] AAF-100 (创建: 06-22) User Studio v0.1 MVP 驾驶舱（驾驶舱外壳 + 五度空间多 tab + 助理常驻 + 创作工作区 5 sub-tab（图像 6 模型 / 视频 2 模型 / 文案 7 智能体 / 爆款 4 步 / 小工具箱）+ 项目工作区（含模板市场 + 项目-资源关联）+ 资产 4 类 + 知识空间基础版 + 个人中心 6 子 + 助理装扮简化版 + 数据隔离硬约束；后端补 5 张新表 + ~20 接口 + 1 张 ALTER + 数据隔离横切审计）设计文档: docs/design/apps/webui/user-studio-mvp.md

## 未来迭代（v0.2 ~ v0.12）


### v0.2 — 用户体系与基础设施

- [ ] AAF-101 (创建: 06-22) User Studio v0.2 演进（M4 主题 token 深扩 + N1-N10 技术债清理 11 项；任务清单见 docs/task/v0.1.1/AAF-100/next-iteration.md）依赖 AAF-100 v0.1 发布完成
- [ ] AAF-102 (创建: 08-27) PromptEnvelope 逐次物理调用冻结与技能动态加载（第一步：拆分 ExecutionProfileSnapshot 为执行不变量 + 新增 ai_prompt_envelope 表/端口 + 注册 AgentScope onModelCall 捕获中间件 + 恢复改为取最新 envelope；第二步：skill.load / skill.reference.load 工具经 ToolSuspendException 挂起续跑，让 ON_DEMAND 与 ai_skill_reference.load_mode 具备真实语义）设计文档: docs/task/v0.1.1/AAF-102/design.md

- [ ] AAF-038 (创建: 05-19) 认证与登录（邮箱注册、微信绑定登录、企业微信/钉钉 OAuth、JWT + Refresh Token、多端会话管理）
- [ ] AAF-039 (创建: 05-19) 存储服务（本地存储 + 阿里云 OSS + MinIO 统一抽象、文件上传/下载/预览、图片处理）
- [ ] AAF-040 (创建: 05-19) 消息基础设施（短信接口、邮件服务、站内信、消息模板管理）
- [ ] AAF-041 (创建: 05-19) 任务调度（定时任务、异步任务队列、任务监控与重试）
- [ ] AAF-042 (创建: 05-19) 日志与监控（操作日志、审计日志、系统日志、Prometheus 指标暴露、健康检查）

### v0.3 — 对话交互与 LiveChatter

- [ ] AAF-043 (创建: 05-19) 对话引擎（Spring AI 集成、多模型适配、流式 SSE 输出、上下文窗口管理、对话历史持久化）
- [ ] AAF-044 (创建: 05-19) AG-UI 协议层（AG-UI 协议服务端、assistant-ui 前端集成、消息类型支持）
- [ ] AAF-045 (创建: 05-19) LiveChatter（实时对话面板、Markdown 渲染、代码高亮、文件预览、对话分支、对话导出）
- [ ] AAF-046 (创建: 05-19) 语音交互（语音输入 Whisper、语音输出 TTS、实时语音对话模式）
- [ ] AAF-047 (创建: 05-19) 对话增强（意图识别、Slash 命令、@提及实体、对话中内联操作）
- [ ] AAF-089 (创建: 05-22) 多会话 ThreadList（ThreadList 统一展示 AI + 客服 + IM 多会话；工作区侧边栏聊天面板；会话切换时 runtime 自动切换；依赖 AAF-045）
- [ ] AAF-090 (创建: 05-22) 机器人脚本引擎（ChatbotScript/ChatbotStep 数据模型；机器人对话流程 bot→waiting→active；无代码可视化配置；依赖 AAF-058 工作流编排）
- [ ] AAF-091 (创建: 05-22) 客服工作台（/workspace/livechat 路由；待接入队列/我的会话；访客信息面板；快捷回复模板；依赖 AAF-089）
- [ ] AAF-092 (创建: 05-22) AI 感知辅助客服（LivechatAIContext 扩展；智能回复建议 suggest_reply ToolUI；情绪预警；意图识别；知识库自动推送；依赖 AAF-091 + AAF-053）
- [ ] AAF-093 (创建: 05-22) 访客端嵌入 Widget（LivechatWidget 浮窗；/api/livechat/init 初始化接口；机器人欢迎语 + 选项按钮 ToolUI 渲染；依赖 AAF-090）
- [ ] AAF-094 (创建: 05-22) 满意度评价（会话关闭时评分卡片；POST /api/chat/sessions/{id}/rating；评价数据统计；依赖 AAF-091）
- [ ] AAF-095 (创建: 05-22) DSL 片段渲染（对话中 ```dsl 代码块 → DslPreviewCard 组件；用户确认后转发后端 DSL 引擎执行；依赖 AAF-044 + DSL 运行时）
- [ ] AAF-096 (创建: 05-22) IMRuntime 内部 IM（一对一私聊/群组聊天；WebSocket 双向通信；消息已读/未读；依赖 AAF-089）

### v0.4 — 智能体与五层智能架构

- [ ] AAF-048 (创建: 05-19) Core 内核层（LLM 抽象 Spring AI、Prompt 模板引擎、Function Calling、Token 计量）
- [ ] AAF-049 (创建: 05-19) Cognition 认知层（记忆引擎：短期 Redis + 长期 PostgreSQL + 图谱 Neo4j，参考 M-FLOW/ReMe；读写管道分离：RetrievalPipeline 可编排 / MemoryWritePipeline 固定流程）
- [ ] AAF-050 (创建: 05-19) Agent 智能体层（Agent 定义与注册、工具绑定 MCP 协议、感知→规划→执行→评估循环、Agent 沙箱；基于 AgentScope 薄门面实现，见 ADR-005）
- [ ] AAF-051 (创建: 05-19) Assistant 助理层（会话管理、情感感知、意图理解、Agent 调度、多 Agent 结果聚合；引入 agentscope-agui-spring-boot-starter 替换自研 AgUiStreamHandler）
- [ ] AAF-052 (创建: 05-19) Team 协作层（多 Assistant 编排、A2A 协议；引入 agentscope-a2a-spring-boot-starter；支持工作流编排 + Agentic 自主决策两种模式）
- [ ] AAF-087 (创建: 05-20) 用户画像系统（UserProfileService 结构化存储偏好/行为/情感三维度；内置 UserUnderstandingSkill 定期扫描近期记忆 → LLM 提炼 → 更新画像；替换当前临时用长期记忆检索的方案）
- [ ] AAF-088 (创建: 05-20) AgentScope 扩展引入与验证（agui/a2a starter 已引入待验证；补充 session-redis 替换自研 SessionManager；补充 autocontext-memory 补全 Token 预算截断；参考 reme 源码实现 AafLongTermMemory 对接 AtomMemory 引擎，不直接依赖 reme 外部服务）

### v0.5 — 知识库与 RAG

- [x] AAF-053 (创建: 05-19, 完成: 05-29) 知识库引擎（PgVector 语义检索、文档分块、Embedding 生成与存储、相似度搜索）
- [x] AAF-054 (创建: 05-19, 完成: 05-29) 知识图谱（Neo4j 图谱构建、实体关系抽取、图增强检索、多跳推理）
- [x] AAF-055 (创建: 05-19, 完成: 05-29) 知识管道（文档导入 PDF/Word/Markdown/网页、自动分块策略、增量更新、知识库管理 UI）
- [x] AAF-056 (创建: 05-19, 完成: 05-29) RAG 增强（检索增强生成、混合检索、引用溯源、置信度评分）
- [x] AAF-057 (创建: 05-19, 完成: 05-29) 知识库前端（知识库列表/详情、文档上传与预览、知识图谱可视化、检索测试面板）

### v0.6 — 工作流引擎与可视化编排

- [x] AAF-058 (创建: 05-19, 完成: 05-29) 工作流引擎（Flowable 集成、流程定义 CRUD、流程实例管理、任务分配与流转、条件网关）
- [x] AAF-059 (创建: 05-19, 完成: 05-29) 可视化编排（基于 XYFlow 的流程设计器、节点拖拽、连线、属性面板、模板库）
- [x] AAF-060 (创建: 05-19, 完成: 05-29) 智能体编排（Agent/知识库/工具/LLM 节点、条件分支、循环、并行）
- [x] AAF-061 (创建: 05-19, 完成: 05-29) 工作流 AG-UI（编排后的工作流通过 AG-UI 协议暴露为可对话接口、流程状态实时推送）
- [x] AAF-062 (创建: 05-19, 完成: 05-29) 审批流程（审批节点、会签/或签、加签/转签、审批记录、与权限体系集成）

### v0.7 — Auto Dev 与 AI 协作开发

- [x] AAF-063 (创建: 05-19, 完成: 05-29) 协调者引擎（基于 Kiro CLI 封装，多角色 Agent 派发、AG-UI SSE 流式输出、置信度门控）
- [x] AAF-064 (创建: 05-19, 完成: 05-29) 代码生成（FreeMarker 模板生成 Entity/Repository/Service/Controller、字段类型映射、预览/写入）
- [x] AAF-065 (创建: 05-19, 完成: 05-29) 开发看板（TaskBoardPanel 子任务可视化、KanbanView 看板、任务状态流转 SSE）
- [x] AAF-066 (创建: 05-19, 完成: 05-29) 文档协作（AutodevDoc 文档管理、docs/ 全量导入、关系图谱、SSE 变更订阅、规范文档看板）
- [x] AAF-067 (创建: 05-19, 完成: 05-29) CI/CD 集成（JGit 封装 commit/diff/log/branch、GitHub API PR 自动创建）

### v0.8 — AIGC 与多媒体生成

- [x] AAF-068 (创建: 05-19, 完成: 05-29) 图像生成（文生图、图生图、图像编辑、批量生成、参数模板）
- [x] AAF-069 (创建: 05-19, 完成: 05-29) 视频生成（文生视频、图生视频、视频编辑、视频模板）
- [x] AAF-070 (创建: 05-19, 完成: 05-29) 素材管理（素材库、标签分类、快捷引用、素材重复生成、版本管理）
- [x] AAF-071 (创建: 05-19, 完成: 05-29) 对话生成多媒体（对话中直接生成图片/视频、内联预览、一键保存到素材库）
- [x] AAF-072 (创建: 05-19, 完成: 05-29) 3D 可视化（react-three-fiber 3D 视图、AI 生成 3D 教学模型、3D 交互编辑）

### v0.9 — 支付、渠道集成与运营

- [x] AAF-073 (创建: 05-19, 完成: 05-29) 支付系统（微信支付/支付宝对接、订单管理、退款、支付回调、对账）
- [x] AAF-074 (创建: 05-19, 完成: 05-29) 会员与积分（会员等级、积分充值/消费、Token 额度规则、消费记录）
- [x] AAF-075 (创建: 05-19, 完成: 05-29) 渠道集成（微信公众号/小程序、钉钉/飞书机器人、Webhook、统一消息路由）
- [x] AAF-076 (创建: 05-19, 完成: 05-29) 客服系统（智能客服 Agent 驱动、人工接入、会话转接、满意度评价、工单管理）
- [x] AAF-077 (创建: 05-19, 完成: 05-29) 运营统计（监控图表 ECharts、趋势统计、用户行为分析、报表导出 PDF、仪表盘配置）

### v0.10 — 高级视图与全面语义化

- [x] AAF-078 (创建: 05-19, 完成: 05-29) 日历视图（日历组件、事件 CRUD、拖拽调整、多视图日/周/月、与实体数据联动）
- [x] AAF-079 (创建: 05-19, 完成: 05-29) 看板视图优化（拖拽排序、泳道、WIP 限制、看板统计、自定义卡片模板）
- [x] AAF-080 (创建: 05-19, 完成: 05-29) 画板视图（基于 tldraw/excalidraw、自由绘制、协作白板、嵌入到实体视图）
- [x] AAF-081 (创建: 05-19, 完成: 05-29) AGUI 语义化（全面用户操作感知埋点、组件语义化元数据、AI 可理解的组件描述）
- [x] AAF-082 (创建: 05-19, 完成: 05-29) AIUI 组件生成（AI 根据意图动态生成 UI 组件、对话式界面搭建、组件推荐）

### v0.11 — 整合验收与 Beta 发布

- [ ] AAF-083 (创建: 05-19) 全链路联调（各模块集成测试、端到端流程验证、性能压测、安全审计）
- [ ] AAF-084 (创建: 05-19) 文档与示例（用户文档、API 文档、快速开始示例、部署指南）
- [ ] AAF-085 (创建: 05-19) 质量加固（Bug 修复、性能优化、安全加固、可访问性合规）
- [ ] AAF-086 (创建: 05-19) Beta 发布（发布说明、迁移指南、已知问题列表、反馈渠道建立）

### v0.12 — 智能层运行时（AgentScope 边界落地）

> 落地计划（唯一技术真理源）：docs/design/audit/2026-09-01-harness-landing-plan.md ｜ 决策依据：ADR-005
> 六个故事按序依赖：AAF-103 → AAF-104 → AAF-105 → AAF-106 / AAF-107 → AAF-108。当前开发阶段约束（不新增 SQL 迁移文件、不新增测试文件、不跑 check，准出最低要求 `pnpm nx compile service`）见计划文档「当前开发阶段约束」。

- [ ] AAF-103 (创建: 09-01) AgentScope core 复用收缩（编译目标 `HarnessAgent.builder()` → `ReActAgent.builder()`；删除 15 个 Harness-only 开关并冻结最终工具面消除 `WaitAsyncResultsTool`/`InboxMiddleware` 泄漏；中断改 core API；framework 直接依赖降为 `agentscope-core` 并删除两个零使用扩展；关闭 RQ-11/12/13）→ v0.12
- [ ] AAF-104 (创建: 09-01) AG-UI 事件完整性（31 项 AgentEvent 显式处置策略；建 AAF converter registry/context/enricher 并瘦身 AgUiProjector；补齐 tool args、state、step、messages、activity 与 success/interrupt outcome；resume 接 AAF 持久 HITL 不用官方内存 coordinator）(依赖: AAF-103) → v0.12
- [ ] AAF-105 (创建: 09-01) 非自主 L0 单栈（新增 `NonAutonomousModelInvoker` 同步端口 + AgentScope `Model` 直调实现，原子删除 `LlmClient`/`SpringAiLlmClient` 消除双模型栈；结构化输出统一入口删 `callExact`；`CapabilityRouter` 调用前定唯一模型、provider 层不静默 fallback；签名保持同步依 ADR-003）(依赖: AAF-103) → v0.12
- [ ] AAF-106 (创建: 09-01) 思考模式与推理块回放（分离 `reasoning_content`/`content` 双通道使思考开启后正文不断流；`enableThinking`/`thinkingBudget`/`reasoningEffort` 按模型能力参数化；`THINKING_BLOCK_*` 在 mapper 层拦截不外发 CoT；接通 `AgentMessage.Role.REASONING` 推理块回放，替换当前直接抛异常的分支）(依赖: AAF-105) → v0.12
- [ ] AAF-107 (创建: 09-01) EXECUTOR 先规划再执行（新增 `ai_executor_plan`/`ai_executor_plan_step` 两表追加进 v16；执行 Agent 自产计划走独立 planning execution + acting gate 只放只读工具；确定性白名单自动批准、其余走持久 HITL；只对 policy 标记任务生效；8 个计划事件经 outbox 投影 AG-UI）(依赖: AAF-104) → v0.12
- [ ] AAF-108 (创建: 09-01) 门禁恢复与集成收口（一次性跑通 `pnpm check` + `pnpm acceptance` 并修复累积失败；补齐阶段约束期间欠下的测试文件；同步 architecture/runtime-event/model-router/usage-guide 真理源，`AUTONOMOUS_HARNESS` 重命名，登记 `JsonSchemaUtils` shadow 例外）(依赖: AAF-103～AAF-107) → v0.12
- [ ] AAF-110 (创建: 09-01) 执行中断续跑（第一性原理复核确认：恢复正确性锚定 receipt/TaskBoard/事件流不变，AgentState 历史续接是独立的效率/体验优化，与正确性无关；`HarnessAgentExecutionAdapter.doFinally` 当前无差别删除状态槽需按"责任主体是否变化"分流——同责任主体中断续跑复用原 `executionId` 不删状态槽，真正终态/接管换主体才删；EXECUTOR Plan Mode 步骤级恢复依赖此能力）(依赖: AAF-103) → v0.12
- [ ] AAF-114 (创建: 09-05) 助理对话框体验优化（标题展示并原子切换 Assistant + Role；模型“自动”入口；图片/文本附件真实发送；计划与安全思考展示偏好；复用 TaskBoard、ExecutorPlan 和 reasoning 单一状态源）任务: docs/task/v0.12/AAF-114/tasks.md → v0.12

## 已完成

- [x] AAF-024 (创建: 05-06, 完成: 05-07) 协作基础设施优化（真理源归一 + Agent Resources 精确配置 + 流程产出物分级 + ADR 目录）
- [x] AAF-026 (创建: 05-06, 完成: 05-07) 对外文档站点（Fumadocs + 读取项目 docs/ 目录 + 静态部署）
- [x] AAF-023 (创建: 05-03, 完成: 05-19) 项目基础框架搭建（后端 Maven 多模块 + Flyway 初始化 + CI + 前端 Next.js 脚手架）
- [x] AAF-028 (创建: 05-13, 完成: 05-19) 视图引擎核心（EntityDef 注册表 + ViewEngine 渲染 + 组件注册表 + Mixin/继承 + 插件机制 + 错误边界）
- [x] AAF-029 (创建: 05-13, 完成: 05-19) 数据交互层（通用 CRUD Hooks + 搜索筛选 + 导入导出 + 透视 + 批量异步）
- [x] AAF-030 (创建: 05-13, 完成: 05-19) 表单引擎（字段体系 + 条件逻辑 + 公式 + 子表 + 向导 + FieldContext）
- [x] AAF-031 (创建: 05-13, 完成: 05-19) 协作与通知（实时编辑 + 版本历史 + 活动流 + 消息中心 + 订阅 + 待办）
- [x] AAF-032 (创建: 05-13, 完成: 05-19) 权限与流程（RBAC + 行级权限 + 审批 + 自动化 + 审计 + 回收站 + 归档）
- [x] AAF-033 (创建: 05-13, 完成: 05-19) 平台能力（多租户 + 仪表盘 + 无代码 + AI 感知 + i18n）
- [x] AAF-021 (创建: 05-03, 完成: 05-19) Auto Dev 平台（AI 协作开发监控与管理）
- [x] AAF-025 (创建: 05-06, 完成: 05-19) 在线源码查看系统
- [x] AAF-034 (创建: 05-13, 完成: 05-19) 企业 Landing Page
- [x] AAF-036 (创建: 05-15, 完成: 05-19) 移动端脚手架

## 已归档（v0.1.0 重规划合并）

> 以下故事在 2026-05-13 重规划时合并到 AAF-028~033，不再独立跟踪。

- [x] ~~AAF-018~~ (创建: 05-03, 归档: 05-13) 开源框架授权控制 → 合并到 AAF-032（权限与流程）
- [x] ~~AAF-019~~ (创建: 05-03, 归档: 05-13) 文档管理系统 → 合并到 AAF-029（数据交互层）
- [x] ~~AAF-020~~ (创建: 05-03, 归档: 05-13) 聊天协作界面 → 合并到 AAF-033（平台能力）
- [x] ~~AAF-022~~ (创建: 05-03, 归档: 05-13) 用户与访问控制模块 → 合并到 AAF-032（权限与流程）
