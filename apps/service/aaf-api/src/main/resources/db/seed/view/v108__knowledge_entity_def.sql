-- 知识库内置 EntityDef（后台运维）
-- 复用现有代码资源 knowledge.knowledge-base；accessMode 由通用 CRUD 客户端转为固定治理 Header。
-- 运维看板（统计、投影 checkpoint、文档处理）通过 customViews 的记录级自定义视图挂在实体下。
-- 资源操作与字段权限以后端 CRUD catalog 为准；本配置仅提供 UI 元数据。
-- ============================================================

INSERT INTO sys_entity_def (slug, config, builtin, enabled)
VALUES (
    'knowledge-base',
    $json$
    {
      "kind": "code",
      "resource": "knowledge.knowledge-base",
      "accessMode": "admin-maintenance",
      "label": "知识库管理",
      "labelPlural": "知识库管理",
      "icon": "database",
      "group": "knowledge",
      "groupLabel": "知识库",
      "description": "知识库管理：归属与范围查看、社区配置与重算；运维视图含统计、向量与图投影重建、失败文档重试",
      "access": {"read": true, "create": false, "update": true, "delete": false},
      "fields": [
        {"type":"number","name":"id","label":"ID","readOnly":true},
        {"type":"text","name":"name","label":"名称","readOnly":true},
        {"type":"textarea","name":"description","label":"知识库说明","readOnly":true,"rows":3},
        {"type":"textarea","name":"aiSummary","label":"涵盖主题（自动生成）","readOnly":true,"rows":3},
        {"type":"select","name":"visibility","label":"可见性","readOnly":true,
          "options":[
            {"label":"私有","value":"PRIVATE"},
            {"label":"组织","value":"ORG"},
            {"label":"系统公共","value":"SYSTEM_PUBLIC"}
          ]},
        {"type":"text","name":"scopeCode","label":"授权范围编码","readOnly":true},
        {"type":"number","name":"ownerId","label":"归属用户 ID","readOnly":true},
        {"type":"number","name":"orgId","label":"组织 ID","readOnly":true},
        {"type":"number","name":"workspaceId","label":"工作空间 ID","readOnly":true},
        {"type":"text","name":"embeddingModel","label":"Embedding 模型","readOnly":true},
        {"type":"text","name":"chunkStrategy","label":"分块策略","readOnly":true},
        {"type":"number","name":"chunkSize","label":"分块大小","readOnly":true},
        {"type":"number","name":"chunkOverlap","label":"分块重叠","readOnly":true},
        {"type":"number","name":"documentCount","label":"文档数","readOnly":true},
        {"type":"number","name":"status","label":"状态","readOnly":true},
        {"type":"checkbox","name":"communityEnabled","label":"计算图谱社区"},
        {"type":"select","name":"communitySearchMode","label":"社区检索模式",
          "options":[
            {"label":"不使用","value":"NONE"},
            {"label":"LOCAL（附加命中分块所属社区摘要）","value":"LOCAL"},
            {"label":"DRIFT（社区匹配加权）","value":"DRIFT"}
          ]},
        {"type":"date","name":"createTime","label":"创建时间","readOnly":true,"includeTime":true},
        {"type":"date","name":"updateTime","label":"更新时间","readOnly":true,"includeTime":true}
      ],
      "listView": {
        "columns": ["id","name","visibility","ownerId","orgId","workspaceId","documentCount","status","communityEnabled","updateTime"],
        "defaultSort": "updateTime:desc",
        "searchableFields": ["name"],
        "filterableFields": ["visibility","status","ownerId","orgId","workspaceId"]
      },
      "actions": [
        {"key":"rebuild-community","label":"重算社区","type":"single","execution":"sync",
         "endpoint":"/api/knowledge-bases/actions/rebuild-community",
         "confirmMessage":"将标记该知识库社区待重算，调度防抖后重新聚类并生成社区摘要，摘要费用记到知识库所有者，是否继续？",
         "visibleWhen":"$record.communityEnabled === true","position":"rowAction"}
      ],
      "customViews": [
        {
          "key": "ops",
          "label": "运维",
          "icon": "wrench",
          "component": "knowledge-ops",
          "scope": "record"
        }
      ]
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

-- ============================================================
-- 知识库本体后台（AAF-122 #12216）：版本、实体类型、关系类型、候选、提案、回填。
-- 资源由 KnowledgeOntologyCrudConfiguration 注册，权限复用 system:knowledge-base，读取固定走 ADMIN_MAINTENANCE。
-- 本体项不在后台直接编辑：结构性变更走提案，候选驳回、提案通过/驳回、回填重试经 actions 端点执行。
-- ============================================================

INSERT INTO sys_entity_def (slug, config, builtin, enabled)
VALUES (
    'knowledge-ontology-version',
    $json$
    {
      "kind": "code",
      "resource": "knowledge.knowledge-ontology-version",
      "accessMode": "admin-maintenance",
      "label": "本体版本",
      "labelPlural": "本体版本",
      "icon": "history",
      "group": "knowledge",
      "groupLabel": "知识库",
      "description": "每次本体变化生成的不可变版本快照，入库 run 冻结所用版本",
      "access": {"read": true, "create": false, "update": false, "delete": false},
      "fields": [
        {"type":"relationship","name":"knowledgeBase","label":"知识库","relationTo":"knowledge.knowledge-base","writeKey":"knowledgeBaseId","readOnly":true},
        {"type":"number","name":"versionNo","label":"版本号","readOnly":true},
        {"type":"select","name":"status","label":"状态","readOnly":true,
          "options":[{"label":"生效","value":"ACTIVE"},{"label":"已替代","value":"SUPERSEDED"}]},
        {"type":"select","name":"triggerType","label":"触发方式","readOnly":true,
          "options":[{"label":"初始化","value":"INIT"},{"label":"候选生效","value":"CANDIDATE_PROMOTED"},
                     {"label":"提案通过","value":"PROPOSAL_APPROVED"},{"label":"系统登记","value":"SYSTEM_REGISTERED"}]},
        {"type":"text","name":"snapshotDigest","label":"快照摘要","readOnly":true},
        {"type":"json","name":"changeSummary","label":"变更摘要","readOnly":true},
        {"type":"json","name":"snapshot","label":"版本快照","readOnly":true},
        {"type":"date","name":"createTime","label":"创建时间","readOnly":true,"includeTime":true},
        {"type":"date","name":"supersededAt","label":"替代时间","readOnly":true,"includeTime":true}
      ],
      "listView": {
        "columns": ["knowledgeBase","versionNo","status","triggerType","createTime","supersededAt"],
        "defaultSort": "id:desc",
        "filterableFields": ["status","triggerType"],
        "serverPagination": true
      }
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
INSERT INTO sys_entity_def (slug, config, builtin, enabled)
VALUES (
    'knowledge-entity-type',
    $json$
    {
      "kind": "code",
      "resource": "knowledge.knowledge-entity-type",
      "accessMode": "admin-maintenance",
      "label": "实体类型",
      "labelPlural": "实体类型",
      "icon": "shapes",
      "group": "knowledge",
      "groupLabel": "知识库",
      "description": "知识库本体的实体类型；合并、重命名、删除与调整层级请发起本体变更提案",
      "access": {"read": true, "create": false, "update": false, "delete": false},
      "fields": [
        {"type":"relationship","name":"knowledgeBase","label":"知识库","relationTo":"knowledge.knowledge-base","writeKey":"knowledgeBaseId","readOnly":true},
        {"type":"text","name":"code","label":"编码","readOnly":true},
        {"type":"text","name":"displayName","label":"名称","readOnly":true},
        {"type":"textarea","name":"definition","label":"定义","readOnly":true,"rows":2},
        {"type":"text","name":"parentCode","label":"父类型","readOnly":true},
        {"type":"number","name":"depth","label":"层级","readOnly":true},
        {"type":"select","name":"source","label":"来源","readOnly":true,"options":[{"label":"默认本体","value":"DEFAULT"},{"label":"自动生效","value":"AUTO"},{"label":"审核通过","value":"PROPOSAL"},{"label":"管理员","value":"ADMIN"},{"label":"系统登记","value":"SYSTEM"}]},
        {"type":"select","name":"status","label":"状态","readOnly":true,"options":[{"label":"生效","value":"ACTIVE"},{"label":"已合并","value":"MERGED"},{"label":"已删除","value":"DELETED"}]},
        {"type":"text","name":"redirectToCode","label":"重定向到","readOnly":true},
        {"type":"checkbox","name":"protectedItem","label":"受保护","readOnly":true},
        {"type":"number","name":"introducedVersionNo","label":"引入版本","readOnly":true},
        {"type":"number","name":"changedVersionNo","label":"最近变更版本","readOnly":true}
      ],
      "listView": {
        "columns": ["knowledgeBase","code","displayName","parentCode","depth","source","status","changedVersionNo"],
        "defaultSort": "code:asc",
        "searchableFields": ["code","displayName"],
        "filterableFields": ["source","status"],
        "serverPagination": true
      }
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
INSERT INTO sys_entity_def (slug, config, builtin, enabled)
VALUES (
    'knowledge-relation-type',
    $json$
    {
      "kind": "code",
      "resource": "knowledge.knowledge-relation-type",
      "accessMode": "admin-maintenance",
      "label": "关系类型",
      "labelPlural": "关系类型",
      "icon": "git-compare-arrows",
      "group": "knowledge",
      "groupLabel": "知识库",
      "description": "知识库本体的关系类型与主体/客体约束；变更请发起本体变更提案",
      "access": {"read": true, "create": false, "update": false, "delete": false},
      "fields": [
        {"type":"relationship","name":"knowledgeBase","label":"知识库","relationTo":"knowledge.knowledge-base","writeKey":"knowledgeBaseId","readOnly":true},
        {"type":"text","name":"code","label":"编码","readOnly":true},
        {"type":"text","name":"displayName","label":"名称","readOnly":true},
        {"type":"textarea","name":"definition","label":"定义","readOnly":true,"rows":2},
        {"type":"text","name":"subjectTypeCodes","label":"主体类型","readOnly":true},
        {"type":"text","name":"objectTypeCodes","label":"客体类型","readOnly":true},
        {"type":"checkbox","name":"allowsEntityObject","label":"允许实体客体","readOnly":true},
        {"type":"checkbox","name":"allowsLiteralObject","label":"允许字面值客体","readOnly":true},
        {"type":"checkbox","name":"symmetric","label":"对称关系","readOnly":true},
        {"type":"text","name":"inverseDisplayName","label":"反向名称","readOnly":true},
        {"type":"select","name":"source","label":"来源","readOnly":true,"options":[{"label":"默认本体","value":"DEFAULT"},{"label":"自动生效","value":"AUTO"},{"label":"审核通过","value":"PROPOSAL"},{"label":"管理员","value":"ADMIN"},{"label":"系统登记","value":"SYSTEM"}]},
        {"type":"select","name":"status","label":"状态","readOnly":true,"options":[{"label":"生效","value":"ACTIVE"},{"label":"已合并","value":"MERGED"},{"label":"已删除","value":"DELETED"}]},
        {"type":"text","name":"redirectToCode","label":"合并到","readOnly":true},
        {"type":"number","name":"introducedVersionNo","label":"引入版本","readOnly":true},
        {"type":"number","name":"changedVersionNo","label":"最近变更版本","readOnly":true}
      ],
      "listView": {
        "columns": ["knowledgeBase","code","displayName","subjectTypeCodes","objectTypeCodes","symmetric","source","status"],
        "defaultSort": "code:asc",
        "searchableFields": ["code","displayName"],
        "filterableFields": ["source","status"],
        "serverPagination": true
      }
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
INSERT INTO sys_entity_def (slug, config, builtin, enabled)
VALUES (
    'knowledge-ontology-candidate',
    $json$
    {
      "kind": "code",
      "resource": "knowledge.knowledge-ontology-candidate",
      "accessMode": "admin-maintenance",
      "label": "本体候选",
      "labelPlural": "本体候选",
      "icon": "sprout",
      "group": "knowledge",
      "groupLabel": "知识库",
      "description": "抽取中出现的新类型与新关系，达到阈值后自动生效；可驳回观察中的候选",
      "access": {"read": true, "create": false, "update": false, "delete": false},
      "fields": [
        {"type":"relationship","name":"knowledgeBase","label":"知识库","relationTo":"knowledge.knowledge-base","writeKey":"knowledgeBaseId","readOnly":true},
        {"type":"select","name":"kind","label":"候选类别","readOnly":true,"options":[{"label":"实体类型","value":"ENTITY_TYPE"},{"label":"关系类型","value":"RELATION_TYPE"}]},
        {"type":"text","name":"displayName","label":"名称","readOnly":true},
        {"type":"text","name":"codeSuggestion","label":"建议编码","readOnly":true},
        {"type":"textarea","name":"definition","label":"定义","readOnly":true,"rows":2},
        {"type":"text","name":"parentTypeCode","label":"建议父类型","readOnly":true},
        {"type":"select","name":"status","label":"状态","readOnly":true,
          "options":[{"label":"观察中","value":"OBSERVING"},{"label":"已映射","value":"MAPPED"},{"label":"已生效","value":"PROMOTED"},
                     {"label":"已过期","value":"EXPIRED"},{"label":"已驳回","value":"REJECTED"}]},
        {"type":"text","name":"targetCode","label":"映射/生效项","readOnly":true},
        {"type":"text","name":"suspectTargetCode","label":"疑似重复项","readOnly":true},
        {"type":"text","name":"blockedReason","label":"阻止原因","readOnly":true},
        {"type":"number","name":"occurrenceCount","label":"出现次数","readOnly":true},
        {"type":"number","name":"documentCount","label":"文档数","readOnly":true},
        {"type":"date","name":"createTime","label":"首次出现","readOnly":true,"includeTime":true},
        {"type":"date","name":"updateTime","label":"更新时间","readOnly":true,"includeTime":true}
      ],
      "listView": {
        "columns": ["knowledgeBase","kind","displayName","codeSuggestion","status","occurrenceCount","documentCount","suspectTargetCode","updateTime"],
        "defaultSort": "updateTime:desc",
        "searchableFields": ["displayName","codeSuggestion"],
        "filterableFields": ["kind","status"],
        "serverPagination": true
      },
      "actions": [
        {"key":"reject","label":"驳回","type":"single","execution":"sync",
         "endpoint":"/api/knowledge/ontology-candidates/actions/reject",
         "confirmMessage":"驳回后该写法再次出现时不计数，也不会自动生效，是否继续？",
         "visibleWhen":"$record.status === 'OBSERVING'","position":"rowAction"}
      ]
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
INSERT INTO sys_entity_def (slug, config, builtin, enabled)
VALUES (
    'knowledge-ontology-proposal',
    $json$
    {
      "kind": "code",
      "resource": "knowledge.knowledge-ontology-proposal",
      "accessMode": "admin-maintenance",
      "label": "本体变更提案",
      "labelPlural": "本体变更提案",
      "icon": "git-pull-request",
      "group": "knowledge",
      "groupLabel": "知识库",
      "description": "合并、重命名、删除、调整层级与约束的审核入口",
      "access": {"read": true, "create": true, "update": true, "delete": false},
      "fields": [
        {"type":"relationship","name":"knowledgeBase","label":"知识库","relationTo":"knowledge.knowledge-base","writeKey":"knowledgeBaseId","required":true,"readOnlyWhen":"$record.id != null"},
        {"type":"select","name":"changeType","label":"变更类型","required":true,"readOnlyWhen":"$record.id != null",
          "options":[{"label":"合并","value":"MERGE"},{"label":"重命名","value":"RENAME"},{"label":"删除","value":"DELETE"},
                     {"label":"调整父类型","value":"REPARENT"},{"label":"修改约束","value":"CHANGE_CONSTRAINT"}]},
        {"type":"select","name":"targetKind","label":"对象","required":true,"readOnlyWhen":"$record.id != null","options":[{"label":"实体类型","value":"ENTITY_TYPE"},{"label":"关系类型","value":"RELATION_TYPE"}]},
        {"type":"text","name":"sourceCode","label":"涉及项编码","required":true,"maxLength":48,"readOnlyWhen":"$record.id != null"},
        {"type":"text","name":"targetCode","label":"目标项编码","maxLength":48,"readOnlyWhen":"$record.id != null",
          "description":"合并的目标项，或调整父类型时的新父类型；留空表示改为根类型"},
        {"type":"json","name":"payload","label":"变更内容","valueType":"object","readOnlyWhen":"$record.id != null",
          "description":"重命名填 name/definition/inverseName；修改约束填 subjectTypeCodes/objectTypeCodes/allowsEntityObject/allowsLiteralObject/symmetric/inverseName"},
        {"type":"textarea","name":"reason","label":"理由","required":true,"rows":3,"maxLength":1000,"readOnlyWhen":"$record.id != null"},
        {"type":"json","name":"impact","label":"影响范围","readOnly":true},
        {"type":"number","name":"baseVersionNo","label":"基线版本","readOnly":true},
        {"type":"select","name":"origin","label":"来源","readOnly":true,
          "options":[{"label":"系统","value":"SYSTEM"},{"label":"管理员","value":"ADMIN"}]},
        {"type":"select","name":"status","label":"状态","readOnly":true,
          "options":[{"label":"待审核","value":"PENDING"},{"label":"已通过","value":"APPROVED"},{"label":"已应用","value":"APPLIED"},
                     {"label":"已驳回","value":"REJECTED"},{"label":"已失效","value":"EXPIRED"}]},
        {"type":"textarea","name":"reviewComment","label":"审核意见","rows":3,"maxLength":1000,"readOnlyWhen":"$record.status !== 'PENDING'",
          "description":"驳回前先填写并保存"},
        {"type":"date","name":"reviewedAt","label":"审核时间","readOnly":true,"includeTime":true},
        {"type":"date","name":"createTime","label":"创建时间","readOnly":true,"includeTime":true}
      ],
      "listView": {
        "columns": ["knowledgeBase","changeType","targetKind","sourceCode","targetCode","status","origin","baseVersionNo","createTime"],
        "defaultSort": "id:desc",
        "searchableFields": ["sourceCode","targetCode"],
        "filterableFields": ["status","changeType","targetKind","origin"],
        "serverPagination": true
      },
      "actions": [
        {"key":"approve","label":"通过","type":"single","execution":"sync",
         "endpoint":"/api/knowledge/ontology-proposals/actions/approve",
         "confirmMessage":"通过后将生成新本体版本并异步回填已有实例，是否继续？",
         "visibleWhen":"$record.status === 'PENDING'","position":"rowAction"},
        {"key":"reject","label":"驳回","type":"single","execution":"sync",
         "endpoint":"/api/knowledge/ontology-proposals/actions/reject",
         "confirmMessage":"请先在审核意见中填写驳回理由并保存。驳回后本体与实例不变，是否继续？",
         "visibleWhen":"$record.status === 'PENDING'","position":"rowAction"}
      ]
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
INSERT INTO sys_entity_def (slug, config, builtin, enabled)
VALUES (
    'knowledge-ontology-backfill',
    $json$
    {
      "kind": "code",
      "resource": "knowledge.knowledge-ontology-backfill",
      "accessMode": "admin-maintenance",
      "label": "本体回填",
      "labelPlural": "本体回填",
      "icon": "refresh-cw",
      "group": "knowledge",
      "groupLabel": "知识库",
      "description": "本体版本变化后把已有实体与事实收敛到当前本体；待执行或失败的回填可手动重试",
      "access": {"read": true, "create": false, "update": false, "delete": false},
      "fields": [
        {"type":"relationship","name":"knowledgeBase","label":"知识库","relationTo":"knowledge.knowledge-base","writeKey":"knowledgeBaseId","readOnly":true},
        {"type":"number","name":"targetVersionNo","label":"目标版本","readOnly":true},
        {"type":"text","name":"triggerKey","label":"触发键","readOnly":true},
        {"type":"select","name":"status","label":"状态","readOnly":true,
          "options":[{"label":"待执行","value":"PENDING"},{"label":"执行中","value":"RUNNING"},
                     {"label":"已完成","value":"SUCCEEDED"},{"label":"失败","value":"FAILED"}]},
        {"type":"number","name":"attempt","label":"执行次数","readOnly":true},
        {"type":"json","name":"affected","label":"影响计数","readOnly":true},
        {"type":"textarea","name":"errorMessage","label":"错误信息","readOnly":true,"rows":3},
        {"type":"date","name":"createTime","label":"登记时间","readOnly":true,"includeTime":true},
        {"type":"date","name":"startedAt","label":"开始时间","readOnly":true,"includeTime":true},
        {"type":"date","name":"finishedAt","label":"结束时间","readOnly":true,"includeTime":true}
      ],
      "listView": {
        "columns": ["knowledgeBase","targetVersionNo","triggerKey","status","attempt","errorMessage","finishedAt"],
        "defaultSort": "id:desc",
        "filterableFields": ["status"],
        "serverPagination": true
      },
      "actions": [
        {"key":"retry","label":"重试","type":"single","execution":"sync",
         "endpoint":"/api/knowledge/ontology-backfills/actions/retry",
         "confirmMessage":"将重新投递回填任务，回填期间会批量改写该知识库的实体与事实，是否继续？",
         "visibleWhen":"$record.status === 'PENDING' || $record.status === 'FAILED'","position":"rowAction"}
      ]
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

-- ============================================================
-- 知识库实体与事实只读列表（AAF-122 增量）：资源映射 v20 只读视图，主键为行号 row_no，stable_id 为业务 UUID。
-- 实体排除已合并实体；事实只含存在有效断言的当前事实。无表单编辑、无动作。
-- 实体类型、关系类型关系字段只用于筛选（hidden），列表展示名称列。
-- ============================================================

INSERT INTO sys_entity_def (slug, config, builtin, enabled)
VALUES (
    'knowledge-entity',
    $json$
    {
      "kind": "code",
      "resource": "knowledge.knowledge-entity",
      "accessMode": "admin-maintenance",
      "label": "实体",
      "labelPlural": "实体",
      "icon": "box",
      "group": "knowledge",
      "groupLabel": "知识库",
      "description": "抽取生成的知识库实体（已合并实体不列出）；实体由入库与本体回填维护，后台只读",
      "access": {"read": true, "create": false, "update": false, "delete": false},
      "fields": [
        {"type":"relationship","name":"knowledgeBase","label":"知识库","relationTo":"knowledge.knowledge-base","writeKey":"knowledgeBaseId","readOnly":true},
        {"type":"text","name":"canonicalName","label":"名称","readOnly":true},
        {"type":"relationship","name":"entityTypeId","label":"实体类型","relationTo":"knowledge.knowledge-entity-type","readOnly":true,"hidden":true,"dependsOn":{"field":"knowledgeBaseId","param":"knowledgeBaseId"}},
        {"type":"text","name":"entityTypeName","label":"实体类型","readOnly":true},
        {"type":"text","name":"entityTypeCode","label":"类型编码","readOnly":true},
        {"type":"textarea","name":"description","label":"描述","readOnly":true,"rows":3},
        {"type":"select","name":"reviewStatus","label":"复核状态","readOnly":true,
          "options":[{"label":"已确认","value":"RESOLVED"},{"label":"待复核","value":"REVIEW"}]},
        {"type":"text","name":"stableId","label":"实体 ID","readOnly":true},
        {"type":"date","name":"createTime","label":"创建时间","readOnly":true,"includeTime":true},
        {"type":"date","name":"updateTime","label":"更新时间","readOnly":true,"includeTime":true}
      ],
      "listView": {
        "columns": ["knowledgeBase","canonicalName","entityTypeName","entityTypeCode","reviewStatus","updateTime"],
        "defaultSort": "id:desc",
        "searchableFields": ["canonicalName","entityTypeName","entityTypeCode"],
        "filterableFields": ["canonicalName","reviewStatus"],
        "filterFields": ["knowledgeBase","entityTypeId","reviewStatus"],
        "serverPagination": true
      }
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
INSERT INTO sys_entity_def (slug, config, builtin, enabled)
VALUES (
    'knowledge-fact',
    $json$
    {
      "kind": "code",
      "resource": "knowledge.knowledge-fact",
      "accessMode": "admin-maintenance",
      "label": "事实",
      "labelPlural": "事实",
      "icon": "git-branch",
      "group": "knowledge",
      "groupLabel": "知识库",
      "description": "知识库事实（含已失效事实，状态=当前有效即存在有效断言）；已归类事实引用关系类型并投影图谱，未归类事实待候选生效后回填",
      "access": {"read": true, "create": false, "update": false, "delete": false},
      "fields": [
        {"type":"relationship","name":"knowledgeBase","label":"知识库","relationTo":"knowledge.knowledge-base","writeKey":"knowledgeBaseId","readOnly":true},
        {"type":"text","name":"subjectName","label":"主体","readOnly":true},
        {"type":"relationship","name":"subjectTypeId","label":"主体类型","relationTo":"knowledge.knowledge-entity-type","readOnly":true,"hidden":true,"dependsOn":{"field":"knowledgeBaseId","param":"knowledgeBaseId"}},
        {"type":"text","name":"subjectTypeName","label":"主体类型","readOnly":true},
        {"type":"relationship","name":"relationTypeId","label":"关系类型","relationTo":"knowledge.knowledge-relation-type","readOnly":true,"hidden":true,"dependsOn":{"field":"knowledgeBaseId","param":"knowledgeBaseId"}},
        {"type":"text","name":"relationName","label":"关系","readOnly":true},
        {"type":"text","name":"relationCode","label":"关系编码","readOnly":true},
        {"type":"text","name":"predicateText","label":"谓词","readOnly":true},
        {"type":"select","name":"classification","label":"分类","readOnly":true,
          "options":[{"label":"已归类","value":"CLASSIFIED"},{"label":"未归类","value":"UNCLASSIFIED"}]},
        {"type":"select","name":"objectKind","label":"客体类别","readOnly":true,
          "options":[{"label":"实体","value":"ENTITY"},{"label":"字面值","value":"LITERAL"}]},
        {"type":"text","name":"objectDisplay","label":"客体","readOnly":true},
        {"type":"text","name":"objectTypeName","label":"客体类型","readOnly":true},
        {"type":"number","name":"confidence","label":"置信度","readOnly":true},
        {"type":"select","name":"isCurrent","label":"状态","readOnly":true,
          "options":[{"label":"当前有效","value":"true"},{"label":"已失效","value":"false"}]},
        {"type":"text","name":"stableId","label":"事实 ID","readOnly":true},
        {"type":"date","name":"createTime","label":"创建时间","readOnly":true,"includeTime":true}
      ],
      "listView": {
        "columns": ["knowledgeBase","subjectName","relationName","predicateText","objectDisplay","classification","isCurrent","confidence","createTime"],
        "defaultSort": "id:desc",
        "searchableFields": ["subjectName","predicateText","objectDisplay","relationName"],
        "filterableFields": ["predicateText","classification","objectKind","isCurrent"],
        "filterFields": ["knowledgeBase","relationTypeId","subjectTypeId","classification","isCurrent"],
        "quickFilters": [
          {"label":"当前有效","conditions":[{"field":"isCurrent","operator":"eq","values":["true"]}],"defaultActive":true}
        ],
        "serverPagination": true
      }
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
