-- ============================================================
-- 资产模块 module/asset EntityDef（AAF-133）
-- 复用代码资源 asset.asset-model；权限码 asset:model:* 与角色授权见 v601__asset_seed.sql。
-- 模型文件经 /api/asset/models/files 先传后建，表单只提交 fileId；重新解析、重新同步按 actions 声明，复用 update 权限。
-- 3D 预览、子模型列表与知识库同步状态由记录级自定义视图 asset-model-preview 提供。
-- ============================================================

INSERT INTO sys_entity_def (slug, config, builtin, enabled)
VALUES (
    'asset-model',
    $json$
    {
      "kind": "code",
      "resource": "asset.asset-model",
      "label": "3D 模型",
      "labelPlural": "3D 模型",
      "icon": "box",
      "group": "asset",
      "groupLabel": "资产管理",
      "description": "上传 GLB 或内嵌资源的 glTF，解析后可同步到知识库。删除后将从所有已同步的知识库撤回派生文档，此操作不可恢复；仍有子模型的模型不能删除。",
      "access": {"read":true,"create":true,"update":true,"delete":true},
      "fields": [
        {"type":"upload","name":"file","label":"模型文件","required":true,"accept":".glb,.gltf","maxSize":52428800,
         "uploadEndpoint":"/api/asset/models/files","writeKey":"fileId","displayModes":["create"],
         "description":"支持 GLB 或内嵌资源的 glTF，最大 50 MB"},
        {"type":"upload","name":"file","label":"替换文件","accept":".glb,.gltf","maxSize":52428800,
         "uploadEndpoint":"/api/asset/models/files","writeKey":"fileId","displayModes":["edit"],
         "description":"支持 GLB 或内嵌资源的 glTF，最大 50 MB；保存后生效，内容不同时会重新解析"},
        {"type":"text","name":"name","label":"名称","maxLength":200,"placeholder":"留空则使用模型标题或文件名"},
        {"type":"textarea","name":"description","label":"描述","maxLength":2000,"rows":3,"colSpan":"full",
         "description":"描述会写入知识库派生文档，修改后会重新入库"},
        {"type":"relationship","name":"parent","label":"父模型","relationTo":"asset.asset-model","writeKey":"parentId",
         "displayField":"name","excludeSelf":true,"placeholder":"不选即为完整模型",
         "description":"为空表示完整模型；只能选择本工作区的模型"},
        {"type":"text","name":"mountNode","label":"挂载节点","maxLength":100,"placeholder":"如 RobotMount",
         "visibleWhen":"$record.parent","clearWhenHidden":true,
         "description":"父模型中的部件或骨骼名，可空"},
        {"type":"select","name":"mountNodeValid","label":"挂载节点状态","readOnly":true,"colSpan":"full",
         "options":[{"label":"挂载节点已失效","value":"false","color":"red"}],
         "visibleWhen":"$record.mountNodeValid === false",
         "description":"父模型更换文件后已找不到该节点，请修改或清空挂载节点"},
        {"type":"text","name":"parentName","label":"父模型","readOnly":true,"hidden":true},
        {"type":"json","name":"tags","label":"标签","valueType":"object","height":72,
         "description":"JSON 数组，如 [\"机器人\"]"},
        {"type":"relationship","name":"knowledgeBases","label":"同步到知识库","relationTo":"knowledge.knowledge-base",
         "hasMany":true,"writeKey":"knowledgeBaseIds","displayField":"name",
         "optionParams":{"operation":"UPDATE"},
         "defaultValue":["00000000-0000-0000-0000-000000000302"],
         "description":"只列出你有写权限的知识库。移除知识库后保存，会从该知识库撤回派生文档"},
        {"type":"json","name":"sceneConfig","label":"3D 场景配置","valueType":"object","importFile":{"accept":".json"},"colSpan":"full","height":360,
         "description":"部件、材质、动画、表情的中文名与演示属性；可点“从文件导入”导入配置文件，留空则按词表自动生成。"},
        {"type":"select","name":"syncStatus","label":"同步状态","dictType":"asset_sync_status","readOnly":true,"displayModes":["edit"]},
        {"type":"json","name":"knowledgeBindings","label":"知识库同步明细","readOnly":true,"hidden":true,
         "description":"每个知识库的派生文档状态、失败原因与 stale（内容过期）标记，在预览视图侧栏展示"},
        {"type":"select","name":"format","label":"格式","dictType":"asset_model_format","readOnly":true,"displayModes":["edit"]},
        {"type":"number","name":"fileSize","label":"文件大小（字节）","readOnly":true,"displayModes":["edit"]},
        {"type":"select","name":"parseStatus","label":"解析状态","dictType":"asset_parse_status","readOnly":true,"displayModes":["edit"]},
        {"type":"textarea","name":"parseMessage","label":"失败原因","readOnly":true,"rows":3,"displayModes":["edit"],
         "visibleWhen":"$record.parseStatus === 'FAILED'"},
        {"type":"number","name":"partCount","label":"部件数","readOnly":true,"displayModes":["edit"]},
        {"type":"number","name":"materialCount","label":"材质数","readOnly":true,"displayModes":["edit"]},
        {"type":"number","name":"animationCount","label":"动画数","readOnly":true,"displayModes":["edit"]},
        {"type":"number","name":"boneCount","label":"骨骼数","readOnly":true,"displayModes":["edit"]},
        {"type":"text","name":"contentHash","label":"内容哈希","readOnly":true,"displayModes":["edit"]},
        {"type":"date","name":"updateTime","label":"更新时间","readOnly":true,"includeTime":true,"displayModes":["edit"]}
      ],
      "actions": [
        {
          "key": "reparse",
          "label": "重新解析",
          "type": "single",
          "execution": "sync",
          "endpoint": "/api/asset/models/actions/reparse",
          "confirmMessage": "将用当前文件重新解析。解析成功会以新内容重新同步到可写的知识库，可能产生向量化费用。是否继续？",
          "position": "formHeader"
        },
        {
          "key": "resync",
          "label": "重新同步",
          "type": "single",
          "execution": "sync",
          "endpoint": "/api/asset/models/actions/resync",
          "confirmMessage": "将重新向已绑定且你有写权限的知识库入库，会重新分块与向量化，费用记在知识库所有者名下。是否继续？",
          "visibleWhen": "$record.parseStatus === 'PARSED'",
          "position": "formHeader"
        }
      ],
      "customViews": [
        {
          "key": "preview",
          "label": "预览",
          "icon": "box",
          "component": "asset-model-preview",
          "scope": "record"
        }
      ],
      "listView": {
        "columns": [
          "name",
          "parentName",
          "format",
          "partCount",
          "materialCount",
          "animationCount",
          "boneCount",
          "parseStatus",
          "syncStatus",
          {"name":"fileSize","hidden":true},
          "updateTime"
        ],
        "defaultSort": "updateTime:desc",
        "serverPagination": true,
        "searchableFields": ["name"],
        "filterableFields": ["parentId","parseStatus","format"],
        "filterFields": ["parentId"],
        "quickFilters": [
          {"label":"完整模型","conditions":[{"field":"parentId","operator":"isNull","values":[]}]},
          {"label":"解析失败","conditions":[{"field":"parseStatus","operator":"eq","values":["FAILED"]}]}
        ],
        "batchActions": []
      },
      "mixins": ["baseEntity"]
    }
    $json$::jsonb,
    TRUE,
    TRUE
)
ON CONFLICT (slug) WHERE deleted = FALSE DO UPDATE
SET config = EXCLUDED.config,
    builtin = EXCLUDED.builtin,
    enabled = EXCLUDED.enabled,
    update_time = CURRENT_TIMESTAMP;
