-- ============================================================
-- AIGC 统一字典、内置配置与权限种子
-- 依赖 v7__aigc_schema.sql；只写最终 AIGC 字典、配置与权限。
-- ============================================================

-- ============================================================
-- 字典类型
-- ============================================================

INSERT INTO sys_dict_type (name, type, status, remark) VALUES
('AIGC 项目状态', 'aigc_project_status', 0, '项目生命周期状态'),
('AIGC 生产模式', 'aigc_production_mode', 0, '标准、短剧或漫剧生产模式'),
('AIGC 生成模式', 'aigc_generation_mode', 0, '手动或自动生成模式'),
('AIGC 对象类型', 'aigc_object_type', 0, '项目图谱对象类型'),
('AIGC 对象状态', 'aigc_object_status', 0, '项目图谱对象状态'),
('AIGC 对象来源', 'aigc_object_source', 0, '项目图谱对象来源'),
('AIGC 关系类型', 'aigc_relation_type', 0, '项目图谱语义关系类型'),
('AIGC 关系图层', 'aigc_relation_layer', 0, '项目图谱关系图层'),
('AIGC 执行状态', 'aigc_execution_status', 0, '统一执行状态'),
('AIGC 执行目标类型', 'aigc_execution_target_type', 0, 'Agent、Tool 或 Workflow'),
('AIGC 品牌资料类型', 'aigc_brand_profile_kind', 0, '品牌/IP 资料类型'),
('AIGC 配置状态', 'aigc_config_status', 0, '类型、蓝图、扩展和渠道配置状态'),
('AIGC 渠道', 'aigc_channel', 0, '内容发布渠道'),
('AIGC 品牌资料引用范围', 'aigc_profile_ref_scope', 0, '项目品牌资料主引用或辅助引用'),
('AIGC 对象版本状态', 'aigc_object_version_status', 0, '对象候选与采用状态'),
('AIGC 作品状态', 'aigc_work_status', 0, '作品收录、发布和归档状态'),
('AIGC 作品可见范围', 'aigc_work_visibility', 0, '作品个人、工作区或公开范围'),
('AIGC 发布状态', 'aigc_publication_status', 0, '渠道发布生命周期状态'),
('AIGC 时间线状态', 'aigc_timeline_status', 0, '轻时间线编辑和归档状态'),
('AIGC 时间线轨道类型', 'aigc_timeline_track_type', 0, '视频、语音、音乐、字幕和叠加轨道'),
('文案输出语言', 'ai.copywriting.output-locale', 0, '文案生成的受控输出语言'),
('AIGC 动作', 'aigc_action_key', 0, '内置动作展示标签')
ON CONFLICT DO NOTHING;

-- ============================================================
-- 字典数据
-- ============================================================

INSERT INTO sys_dict_data (dict_type, label, value, sort, color_type) VALUES
('ai.copywriting.output-locale', '英文', 'EN', 1, 'primary'),
('ai.copywriting.output-locale', '日文', 'JA', 2, 'info'),
('ai.copywriting.output-locale', '韩文', 'KO', 3, 'success'),
('ai.copywriting.output-locale', '法文', 'FR', 4, 'warning'),
('ai.copywriting.output-locale', '西班牙文', 'ES', 5, 'danger')
ON CONFLICT DO NOTHING;

INSERT INTO sys_dict_data (dict_type, label, value, sort, color_type) VALUES
('aigc_project_status', '配置中', 'CONFIGURING', 1, 'default'),
('aigc_project_status', '已物化', 'MATERIALIZED', 2, 'info'),
('aigc_project_status', '创作中', 'CREATING', 3, 'primary'),
('aigc_project_status', '执行中', 'EXECUTING', 4, 'primary'),
('aigc_project_status', '采用中', 'ADOPTING', 5, 'warning'),
('aigc_project_status', '审核中', 'REVIEWING', 6, 'warning'),
('aigc_project_status', '交付中', 'DELIVERING', 7, 'primary'),
('aigc_project_status', '已完成', 'COMPLETED', 8, 'success'),
('aigc_project_status', '已归档', 'ARCHIVED', 9, 'info')
ON CONFLICT DO NOTHING;

INSERT INTO sys_dict_data (dict_type, label, value, sort, color_type) VALUES
('aigc_production_mode', '标准', 'standard', 1, 'primary'),
('aigc_production_mode', '短剧', 'short_drama', 2, 'warning'),
('aigc_production_mode', '漫剧', 'motion_comic', 3, 'info'),
('aigc_generation_mode', '手动', 'manual', 1, 'default'),
('aigc_generation_mode', '自动', 'auto', 2, 'primary')
ON CONFLICT DO NOTHING;

INSERT INTO sys_dict_data (dict_type, label, value, sort, color_type) VALUES
('aigc_object_type', '简报', 'brief', 1, 'default'),
('aigc_object_type', '创意方向', 'creative_concept', 2, 'primary'),
('aigc_object_type', '内容包', 'deliverable_set', 3, 'success'),
('aigc_object_type', '图片交付物', 'image_deliverable', 4, 'warning'),
('aigc_object_type', '视频交付物', 'video_deliverable', 5, 'danger'),
('aigc_object_type', '文案交付物', 'copy_deliverable', 6, 'info'),
('aigc_object_type', '文章交付物', 'article_deliverable', 7, 'info'),
('aigc_object_type', '分集', 'episode', 8, 'primary'),
('aigc_object_type', '场次', 'scene', 9, 'primary'),
('aigc_object_type', '镜头', 'shot', 10, 'primary'),
('aigc_object_type', '镜头关键帧', 'shot_keyframe', 11, 'warning'),
('aigc_object_type', '角色', 'character', 12, 'primary'),
('aigc_object_type', '道具', 'prop', 13, 'default'),
('aigc_object_type', '审核', 'review', 14, 'success'),
('aigc_object_type', '画布节点', 'canvas_board', 15, 'info'),
('aigc_object_type', '楼盘资料', 'property_subject', 16, 'default'),
('aigc_object_type', '主张证据', 'claim_evidence', 17, 'default'),
('aigc_object_type', '选题', 'topic', 18, 'primary'),
('aigc_object_type', '来源资料集', 'source_material_set', 19, 'default'),
('aigc_object_type', '文章提纲', 'article_outline', 20, 'info'),
('aigc_object_type', 'SEO 元数据', 'seo_metadata', 21, 'warning'),
('aigc_object_type', '分发变体', 'distribution_variant', 22, 'success'),
('aigc_object_type', '音频交付物', 'audio_deliverable', 23, 'danger')
ON CONFLICT DO NOTHING;

INSERT INTO sys_dict_data (dict_type, label, value, sort, color_type) VALUES
('aigc_object_status', '空槽位', 'EMPTY', 1, 'default'),
('aigc_object_status', '存在候选', 'CANDIDATE_AVAILABLE', 2, 'warning'),
('aigc_object_status', '已采用', 'ADOPTED', 3, 'success'),
('aigc_object_source', '蓝图', 'blueprint', 1, 'primary'),
('aigc_object_source', '用户', 'user', 2, 'success'),
('aigc_object_source', '助手', 'assistant', 3, 'info'),
('aigc_object_source', '工作流', 'workflow', 4, 'warning'),
('aigc_object_source', '导入', 'import', 5, 'default')
ON CONFLICT DO NOTHING;

INSERT INTO sys_dict_data (dict_type, label, value, sort, color_type) VALUES
('aigc_relation_type', '包含', 'contains', 1, 'primary'),
('aigc_relation_type', '约束', 'constrains', 2, 'warning'),
('aigc_relation_type', '派生', 'derives', 3, 'success'),
('aigc_relation_type', '引用', 'references', 4, 'info'),
('aigc_relation_type', '组成', 'composes', 5, 'primary'),
('aigc_relation_type', '顺序', 'orders', 6, 'default'),
('aigc_relation_type', '变体', 'variant', 7, 'warning'),
('aigc_relation_type', '执行依赖', 'execution_depends', 8, 'danger'),
('aigc_relation_layer', '领域关系', 'domain', 1, 'primary'),
('aigc_relation_layer', '引用关系', 'reference', 2, 'info'),
('aigc_relation_layer', '故事顺序', 'story_order', 3, 'warning'),
('aigc_relation_layer', '执行依赖', 'execution', 4, 'danger')
ON CONFLICT DO NOTHING;

INSERT INTO sys_dict_data (dict_type, label, value, sort, color_type) VALUES
('aigc_execution_status', '待绑定', 'PENDING_BIND', 1, 'default'),
('aigc_execution_status', '待执行', 'PENDING', 2, 'default'),
('aigc_execution_status', '执行中', 'RUNNING', 3, 'primary'),
('aigc_execution_status', '已成功', 'SUCCEEDED', 4, 'success'),
('aigc_execution_status', '部分成功', 'PARTIALLY_SUCCEEDED', 5, 'warning'),
('aigc_execution_status', '已失败', 'FAILED', 6, 'danger'),
('aigc_execution_status', '已取消', 'CANCELED', 7, 'info'),
('aigc_execution_target_type', 'Agent', 'agent', 1, 'primary'),
('aigc_execution_target_type', 'Tool', 'tool', 2, 'warning'),
('aigc_execution_target_type', 'Workflow', 'workflow', 3, 'info')
ON CONFLICT DO NOTHING;

INSERT INTO sys_dict_data (dict_type, label, value, sort, color_type) VALUES
('aigc_brand_profile_kind', '企业品牌', 'enterprise', 1, 'primary'),
('aigc_brand_profile_kind', '子品牌', 'sub_brand', 2, 'info'),
('aigc_brand_profile_kind', '产品线', 'product_line', 3, 'success'),
('aigc_brand_profile_kind', '个人 IP', 'personal_ip', 4, 'warning'),
('aigc_config_status', '草稿', 'draft', 1, 'default'),
('aigc_config_status', '验证', 'verifying', 2, 'warning'),
('aigc_config_status', '已发布', 'published', 3, 'success'),
('aigc_config_status', '已弃用', 'deprecated', 4, 'info'),
('aigc_config_status', '已撤回', 'withdrawn', 5, 'danger')
ON CONFLICT DO NOTHING;

INSERT INTO sys_dict_data (dict_type, label, value, sort, color_type) VALUES
('aigc_channel', '小红书', 'xiaohongshu', 1, 'danger'),
('aigc_channel', '抖音', 'douyin', 2, 'default'),
('aigc_channel', '视频号', 'wechat_channels', 3, 'success'),
('aigc_channel', '公众号', 'wechat_mp', 4, 'success'),
('aigc_channel', '线下海报', 'offline_poster', 5, 'warning'),
('aigc_channel', '哔哩哔哩', 'bilibili', 6, 'primary'),
('aigc_channel', '网站/博客', 'website', 7, 'info'),
('aigc_channel', '淘宝', 'taobao', 8, 'warning'),
('aigc_profile_ref_scope', '主资料', 'primary', 1, 'primary'),
('aigc_profile_ref_scope', '辅助资料', 'auxiliary', 2, 'info')
ON CONFLICT DO NOTHING;

INSERT INTO sys_dict_data (dict_type, label, value, sort, color_type) VALUES
('aigc_object_version_status', '候选', 'candidate', 1, 'warning'),
('aigc_object_version_status', '已采用', 'adopted', 2, 'success'),
('aigc_object_version_status', '已否决', 'rejected', 3, 'danger'),
('aigc_object_version_status', '已被取代', 'superseded', 4, 'info'),
('aigc_work_status', '已收录', 'COLLECTED', 1, 'primary'),
('aigc_work_status', '已发布', 'PUBLISHED', 2, 'success'),
('aigc_work_status', '已归档', 'ARCHIVED', 3, 'info'),
('aigc_work_visibility', '仅自己', 'PRIVATE', 1, 'default'),
('aigc_work_visibility', '工作区', 'WORKSPACE', 2, 'primary'),
('aigc_work_visibility', '公开', 'PUBLIC', 3, 'success'),
('aigc_publication_status', '待发布', 'PENDING', 1, 'default'),
('aigc_publication_status', '已排期', 'SCHEDULED', 2, 'info'),
('aigc_publication_status', '发布中', 'PUBLISHING', 3, 'primary'),
('aigc_publication_status', '已发布', 'SUCCEEDED', 4, 'success'),
('aigc_publication_status', '失败', 'FAILED', 5, 'danger'),
('aigc_publication_status', '已取消', 'CANCELED', 6, 'info'),
('aigc_timeline_status', '草稿', 'draft', 1, 'default'),
('aigc_timeline_status', '已归档', 'archived', 2, 'info'),
('aigc_timeline_track_type', '视频', 'VIDEO', 1, 'primary'),
('aigc_timeline_track_type', '语音', 'VOICE', 2, 'info'),
('aigc_timeline_track_type', '音乐', 'MUSIC', 3, 'success'),
('aigc_timeline_track_type', '字幕', 'SUBTITLE', 4, 'warning'),
('aigc_timeline_track_type', '叠加层', 'OVERLAY', 5, 'default'),
('aigc_action_key', '完善简报', 'brief.refine', 1, 'default'),
('aigc_action_key', '生成创意方向', 'concept.generate', 2, 'primary'),
('aigc_action_key', '生成文案', 'copy.generate', 3, 'info'),
('aigc_action_key', '生成图片', 'image.generate', 4, 'warning'),
('aigc_action_key', '生成合成海报图', 'image.highlight_generate', 5, 'warning'),
('aigc_action_key', '局部修改图片', 'image.edit', 6, 'warning'),
('aigc_action_key', '重新生成交付物', 'deliverable.regenerate', 7, 'primary'),
('aigc_action_key', '生成文章提纲', 'outline.generate', 8, 'info'),
('aigc_action_key', '撰写文章草稿', 'article.draft', 9, 'primary'),
('aigc_action_key', '改写文章', 'article.rewrite', 10, 'warning'),
('aigc_action_key', '优化文章 SEO', 'article.seo_optimize', 11, 'success'),
('aigc_action_key', '生成视频', 'video.generate', 12, 'danger'),
('aigc_action_key', '生成交付包', 'package.generate', 13, 'primary')
ON CONFLICT DO NOTHING;

-- ============================================================
-- 内置项目类型
-- ============================================================

INSERT INTO aigc_project_type
    (code, name, icon, description, brief_placeholder, default_channels,
     default_production_mode, quick_entry, builtin, sort_order, status)
VALUES
('new_product', '新品推广', 'sparkles', '围绕新品建立图文与视频推广内容包',
 '产品是什么？核心卖点、价格或活动信息是什么？', '["xiaohongshu","douyin"]'::jsonb,
 'standard', TRUE, TRUE, 1, 'published'),
('promotion', '活动促销', 'badge-percent', '围绕营销活动生成多渠道促销内容',
 '活动时间、优惠、门店/渠道和目标人群是什么？', '["xiaohongshu","douyin","wechat_mp"]'::jsonb,
 'standard', TRUE, TRUE, 2, 'published'),
('brand_visual', '品牌视觉', 'palette', '更新品牌视觉和渠道视觉交付物',
 '希望更新哪些视觉元素？哪些必须保持不变？', '["offline_poster"]'::jsonb,
 'standard', TRUE, TRUE, 3, 'published'),
('store', '门店宣传', 'store', '为门店到店转化创建宣传内容包',
 '门店位置、主推服务、到店理由和活动信息是什么？', '["xiaohongshu","douyin","offline_poster"]'::jsonb,
 'standard', TRUE, TRUE, 4, 'published'),
('social', '社媒内容', 'megaphone', '持续生产社交媒体内容',
 '本周想传播什么主题？面向谁？希望用户做什么？', '["xiaohongshu","wechat_channels"]'::jsonb,
 'standard', TRUE, TRUE, 5, 'published'),
('personal_ip', '个人 IP 内容', 'user-round', '围绕个人 IP 观点和故事创建内容',
 '这期想表达什么观点或故事？发布到哪里？', '["xiaohongshu","douyin"]'::jsonb,
 'standard', TRUE, TRUE, 6, 'published'),
('blog_content', 'AI 博客', 'notebook-pen', '围绕选题、来源、提纲、正文、SEO 和发布建立长内容生产项目',
 '想写什么主题？目标读者、核心观点、关键词和参考资料是什么？', '["website","wechat_mp"]'::jsonb,
 'standard', TRUE, TRUE, 7, 'published'),
('narrative_series', '系列叙事内容', 'clapperboard', '按分集、场次与镜头组织系列叙事内容',
 '这个系列讲什么故事？共几集？每集时长和风格是什么？', '["douyin","bilibili"]'::jsonb,
 'short_drama', FALSE, TRUE, 8, 'published'),
('service_promo', '产品服务宣传页', 'layout-template', '把产品或服务做成小红书或淘宝的宣传图组与发布文案',
 '主推什么产品或服务？面向谁？核心卖点、价格和咨询方式是什么？', '["xiaohongshu"]'::jsonb,
 'standard', TRUE, TRUE, 9, 'published')
ON CONFLICT DO NOTHING;

-- ============================================================
-- 内置项目蓝图
-- ============================================================

INSERT INTO aigc_project_blueprint
    (code, name, project_type_code, blueprint_version, production_mode, description, status,
     slot_template_spec, relation_spec, action_spec, deliverable_spec, process_policy, project_initialization)
SELECT seed.code, seed.name, seed.project_type_code, '1.0.0', seed.production_mode,
       seed.description, 'published',
       '{"slotTemplates":[
          {"templateKey":"concept","stableKeyPattern":"concept","objectType":"creative_concept","displayNamePattern":"创意方向","orderNo":20,"defaultCount":1,"minCount":1,"maxCount":1,"defaultContractRole":"REQUIRED","semanticRole":"WORKING_ARTIFACT","outputContract":"DOCUMENT_VERSION","userInstruction":{"instruction":"先读取项目资料与品牌资料，写出整体创意方向：主题、受众洞察、核心信息与视觉风格。文末输出一个 ```json 代码块，结构为 {\"style\":{\"theme\":\"整组视觉风格\"},\"pages\":[{\"index\":1,\"role\":\"本图作用\",\"headline\":\"图上主标题\",\"subheadline\":\"图上副标题\",\"blocks\":[{\"title\":\"画面内容\",\"items\":[\"画面要点\"]}],\"cta\":\"图上行动引导\"}]}，为每张推广图片逐项给出画面内容与图上文字，项数与项目中推广图片数量一致，index 从 1 开始与图片序号对应；缺少事实依据的项写 \"status\":\"NEEDS_INPUT\" 并在 \"missing\" 中说明缺什么。不得编造价格、数字等事实。"}},
          {"templateKey":"package","stableKeyPattern":"package","objectType":"deliverable_set","displayNamePattern":"交付内容包","orderNo":30,"defaultCount":1,"minCount":1,"maxCount":1,"defaultContractRole":"REQUIRED","semanticRole":"DELIVERABLE","outputContract":"COMPOSITE_MANIFEST"},
          {"templateKey":"image","stableKeyPattern":"deliverables.image.%02d","objectType":"image_deliverable","displayNamePattern":"推广图片 %02d","parentTemplateKey":"package","orderNo":40,"defaultCount":4,"minCount":1,"maxCount":12,"userAddable":true,"userRemovable":true,"defaultContractRole":"REQUIRED","semanticRole":"DELIVERABLE","outputContract":"MEDIA_VERSION","userInstruction":{"instruction":"生成一张推广图片。画面与图上文字以下方本图内容为准，同组图片保持一致的配色、字体层级与视觉风格。图上中文必须清晰可读，与本图内容逐字一致，不增删文字。"}},
          {"templateKey":"imageHighlight","stableKeyPattern":"deliverables.image.highlight","objectType":"image_deliverable","displayNamePattern":"合成海报图","description":"以推广图片全部实例为参考素材合成的汇总海报，依赖推广图片先完成","parentTemplateKey":"package","orderNo":50,"defaultCount":1,"minCount":0,"maxCount":1,"defaultContractRole":"OPTIONAL","semanticRole":"DELIVERABLE","outputContract":"MEDIA_VERSION","initialPayload":{"layout":"grid","referenceRole":"source"}},
          {"templateKey":"video","stableKeyPattern":"deliverables.video.%02d","objectType":"video_deliverable","displayNamePattern":"推广视频 %02d","parentTemplateKey":"package","orderNo":60,"defaultCount":1,"minCount":0,"maxCount":3,"userAddable":true,"userRemovable":true,"defaultContractRole":"OPTIONAL","semanticRole":"DELIVERABLE","outputContract":"MEDIA_VERSION","activationCondition":{"channelsAny":["douyin","wechat_channels","bilibili"]}},
          {"templateKey":"voiceover","stableKeyPattern":"deliverables.audio.voiceover","objectType":"audio_deliverable","displayNamePattern":"配音音频","description":"按推广文案生成的配音音频，依赖文案先完成","parentTemplateKey":"package","orderNo":70,"defaultCount":0,"minCount":0,"maxCount":2,"userAddable":true,"userRemovable":true,"defaultContractRole":"OPTIONAL","semanticRole":"DELIVERABLE","outputContract":"MEDIA_VERSION"},
          {"templateKey":"copy","stableKeyPattern":"deliverables.copy","objectType":"copy_deliverable","displayNamePattern":"推广文案","parentTemplateKey":"package","orderNo":80,"defaultCount":1,"minCount":1,"maxCount":1,"defaultContractRole":"REQUIRED","semanticRole":"DELIVERABLE","outputContract":"DOCUMENT_VERSION","userInstruction":{"instruction":"根据已采用的创意方向撰写推广文案，按投放渠道的格式输出；价格、数字等事实只引用创意方向与项目资料中已有的内容。"}}
        ]}'::jsonb,
       '{"relations":[
          {"sourceTemplateKey":"concept","targetTemplateKey":"package","type":"constrains"},
          {"sourceTemplateKey":"image","targetTemplateKey":"imageHighlight","type":"derives"}
        ]}'::jsonb,
       '{"actions":[
          {"actionKey":"concept.generate","targetTemplateKey":"concept","isDefault":true},
          {"actionKey":"package.generate","targetTemplateKey":"package","dependencyTemplateKeys":["concept"],"confirmationPolicy":"REQUIRED","isDefault":true},
          {"actionKey":"image.generate","targetTemplateKey":"image","dependencyTemplateKeys":["concept"],"isDefault":true,"inputPreset":{"pagePlanExcerpt":true,"useChannelSize":true}},
          {"actionKey":"image.highlight_generate","targetTemplateKey":"imageHighlight","dependencyTemplateKeys":["concept","image"],"isDefault":true},
          {"actionKey":"video.generate","targetTemplateKey":"video","dependencyTemplateKeys":["concept"],"isDefault":true},
          {"actionKey":"audio.generate","targetTemplateKey":"voiceover","dependencyTemplateKeys":["copy"],"isDefault":true},
          {"actionKey":"copy.generate","targetTemplateKey":"copy","dependencyTemplateKeys":["concept"],"isDefault":true}
        ]}'::jsonb,
       '{"sets":[{"setTemplateKey":"package","allowedSlotTemplateKeys":["image","imageHighlight","video","voiceover","copy"],"allowedCustomObjectTypes":["image_deliverable","video_deliverable","audio_deliverable","copy_deliverable"],"defaultUserAddedContractRole":"OPTIONAL","completionMode":"ALL_REQUIRED","reviewMode":"PROJECT","publicationPolicy":"OPTIONAL"}]}'::jsonb,
       '{"reviewRequired":true,"publicationPolicy":"OPTIONAL","autoActionKeys":[],"confirmationGateKeys":["concept.adopt","package.generate","project.archive"]}'::jsonb,
       '{"fields":[
          {"key":"description","label":"项目简介","description":"项目目标与简要说明","valueType":"TEXTAREA","required":true,"aiAssist":true,"orderNo":10},
          {"key":"background","label":"项目背景","valueType":"TEXTAREA","aiAssist":true,"orderNo":20},
          {"key":"targetAudience","label":"目标受众","valueType":"TEXTAREA","aiAssist":true,"orderNo":30},
          {"key":"requirements","label":"项目要求","valueType":"STRING_LIST","aiAssist":true,"affectsStructure":true,"orderNo":40},
          {"key":"constraints","label":"限制条件","valueType":"STRING_LIST","aiAssist":true,"orderNo":50},
          {"key":"keyFacts","label":"关键事实","valueType":"STRING_LIST","aiAssist":true,"orderNo":60},
          {"key":"keyMessages","label":"关键信息","valueType":"STRING_LIST","aiAssist":true,"orderNo":70},
          {"key":"styleGuidance","label":"风格要求","valueType":"TEXTAREA","aiAssist":true,"orderNo":80},
          {"key":"successCriteria","label":"成功标准","valueType":"STRING_LIST","aiAssist":true,"orderNo":90},
          {"key":"deliveryRequirements","label":"交付要求","valueType":"JSON","aiAssist":true,"affectsStructure":true,"orderNo":100},
          {"key":"locale","label":"语言地区","valueType":"TEXT","orderNo":110},
          {"key":"additionalContext","label":"补充上下文","valueType":"TEXTAREA","aiAssist":true,"orderNo":120}
        ],"documents":[
          {"key":"brief","role":"brief","label":"项目简报","referenceType":"PROJECT_DOCUMENT","aiAssist":true,"minCount":0,"maxCount":1,"orderNo":10},
          {"key":"references","role":"reference","label":"参考资料","referenceType":"EXTERNAL_REFERENCE","minCount":0,"maxCount":20,"orderNo":20}
        ]}'::jsonb
FROM (VALUES
    ('new-product-standard','新品推广标准蓝图','new_product','standard','新品推广默认内容包骨架'),
    ('promotion-standard','活动促销标准蓝图','promotion','standard','活动促销默认内容包骨架'),
    ('brand-visual-standard','品牌视觉标准蓝图','brand_visual','standard','品牌视觉默认内容包骨架'),
    ('store-standard','门店宣传标准蓝图','store','standard','门店宣传默认内容包骨架'),
    ('social-standard','社媒内容标准蓝图','social','standard','社媒内容默认内容包骨架'),
    ('personal-ip-standard','个人 IP 内容标准蓝图','personal_ip','standard','个人 IP 内容默认内容包骨架'),
    ('narrative-series-short-drama','系列短剧蓝图','narrative_series','short_drama','系列叙事短剧默认骨架')
) AS seed(code,name,project_type_code,production_mode,description)
ON CONFLICT DO NOTHING;

INSERT INTO aigc_project_blueprint
    (code, name, project_type_code, blueprint_version, production_mode, description, status,
     slot_template_spec, relation_spec, action_spec, deliverable_spec, process_policy, project_initialization)
VALUES
('ai-blog-standard', 'AI 博客标准蓝图', 'blog_content', '1.0.0', 'standard',
 '选题、来源、提纲、正文、SEO、封面和分发变体的长内容骨架', 'published',
 '{"slotTemplates":[
    {"templateKey":"topic","stableKeyPattern":"topic","objectType":"topic","displayNamePattern":"文章选题","orderNo":20,"defaultCount":1,"minCount":1,"maxCount":1,"defaultContractRole":"REQUIRED","semanticRole":"WORKING_ARTIFACT","outputContract":"DOCUMENT_VERSION"},
    {"templateKey":"sources","stableKeyPattern":"sources","objectType":"source_material_set","displayNamePattern":"来源资料","orderNo":30,"defaultCount":1,"minCount":1,"maxCount":1,"defaultContractRole":"REQUIRED","semanticRole":"REFERENCE","outputContract":"DOCUMENT_VERSION"},
    {"templateKey":"outline","stableKeyPattern":"outline","objectType":"article_outline","displayNamePattern":"文章提纲","orderNo":40,"defaultCount":1,"minCount":1,"maxCount":1,"defaultContractRole":"REQUIRED","semanticRole":"WORKING_ARTIFACT","outputContract":"DOCUMENT_VERSION"},
    {"templateKey":"manifest","stableKeyPattern":"deliverable.manifest","objectType":"deliverable_set","displayNamePattern":"博客交付清单","orderNo":45,"defaultCount":1,"minCount":1,"maxCount":1,"defaultContractRole":"REQUIRED","semanticRole":"DELIVERABLE","outputContract":"COMPOSITE_MANIFEST"},
    {"templateKey":"article","stableKeyPattern":"article","objectType":"article_deliverable","displayNamePattern":"博客文章","parentTemplateKey":"manifest","orderNo":50,"defaultCount":1,"minCount":1,"maxCount":1,"defaultContractRole":"REQUIRED","semanticRole":"DELIVERABLE","outputContract":"DOCUMENT_VERSION"},
    {"templateKey":"cover","stableKeyPattern":"article.cover","objectType":"image_deliverable","displayNamePattern":"文章封面","parentTemplateKey":"manifest","orderNo":60,"defaultCount":1,"minCount":1,"maxCount":1,"defaultContractRole":"REQUIRED","semanticRole":"DELIVERABLE","outputContract":"MEDIA_VERSION"},
    {"templateKey":"variant","stableKeyPattern":"article.variant.%02d","objectType":"distribution_variant","displayNamePattern":"分发变体 %02d","parentTemplateKey":"manifest","orderNo":70,"defaultCount":1,"minCount":1,"maxCount":8,"userAddable":true,"userRemovable":true,"defaultContractRole":"OPTIONAL","semanticRole":"DELIVERABLE","outputContract":"DOCUMENT_VERSION"}
  ]}'::jsonb,
 '{"relations":[
    {"sourceTemplateKey":"topic","targetTemplateKey":"outline","type":"derives"},
    {"sourceTemplateKey":"sources","targetTemplateKey":"article","type":"constrains"},
    {"sourceTemplateKey":"outline","targetTemplateKey":"article","type":"derives"}
  ]}'::jsonb,
 '{"actions":[
    {"actionKey":"outline.generate","targetTemplateKey":"outline","dependencyTemplateKeys":["topic","sources"],"isDefault":true},
    {"actionKey":"article.draft","targetTemplateKey":"article","dependencyTemplateKeys":["outline","sources"],"isDefault":true},
    {"actionKey":"article.rewrite","targetTemplateKey":"article"},
    {"actionKey":"article.seo_optimize","targetTemplateKey":"article"},
    {"actionKey":"image.generate","targetTemplateKey":"cover","dependencyTemplateKeys":["article"],"isDefault":true}
  ]}'::jsonb,
 '{"sets":[{"setTemplateKey":"manifest","allowedSlotTemplateKeys":["article","cover","variant"],"allowedCustomObjectTypes":["article_deliverable","image_deliverable","distribution_variant"],"defaultUserAddedContractRole":"OPTIONAL","completionMode":"ALL_REQUIRED","reviewMode":"PROJECT","publicationPolicy":"OPTIONAL"}]}'::jsonb,
 '{"reviewRequired":true,"publicationPolicy":"OPTIONAL","autoActionKeys":[],"confirmationGateKeys":["outline.adopt","article.adopt","article.publish","project.archive"]}'::jsonb,
 '{"fields":[
    {"key":"description","label":"项目简介","description":"文章目标与简要说明","valueType":"TEXTAREA","required":true,"aiAssist":true,"orderNo":10},
    {"key":"background","label":"创作背景","valueType":"TEXTAREA","aiAssist":true,"orderNo":20},
    {"key":"targetAudience","label":"目标读者","valueType":"TEXTAREA","aiAssist":true,"orderNo":30},
    {"key":"requirements","label":"文章要求","valueType":"STRING_LIST","aiAssist":true,"affectsStructure":true,"orderNo":40},
    {"key":"constraints","label":"限制条件","valueType":"STRING_LIST","aiAssist":true,"orderNo":50},
    {"key":"keyFacts","label":"关键事实","valueType":"STRING_LIST","aiAssist":true,"orderNo":60},
    {"key":"keyMessages","label":"核心观点","valueType":"STRING_LIST","aiAssist":true,"orderNo":70},
    {"key":"styleGuidance","label":"文风要求","valueType":"TEXTAREA","aiAssist":true,"orderNo":80},
    {"key":"successCriteria","label":"成功标准","valueType":"STRING_LIST","aiAssist":true,"orderNo":90},
    {"key":"deliveryRequirements","label":"交付要求","valueType":"JSON","aiAssist":true,"affectsStructure":true,"orderNo":100},
    {"key":"locale","label":"语言地区","valueType":"TEXT","orderNo":110},
    {"key":"additionalContext","label":"补充上下文","valueType":"TEXTAREA","aiAssist":true,"orderNo":120}
  ],"documents":[
    {"key":"brief","role":"brief","label":"项目简报","referenceType":"PROJECT_DOCUMENT","aiAssist":true,"minCount":0,"maxCount":1,"orderNo":10},
    {"key":"references","role":"source","label":"来源资料","referenceType":"EXTERNAL_REFERENCE","minCount":0,"maxCount":20,"orderNo":20}
  ]}'::jsonb)
ON CONFLICT DO NOTHING;

-- 产品服务宣传页：页面规划文档是逐页文字的唯一真理源，宣传页图像按规划逐页生成，每次出 2 张候选供选择
INSERT INTO aigc_project_blueprint
    (code, name, project_type_code, blueprint_version, production_mode, description, status,
     slot_template_spec, relation_spec, action_spec, deliverable_spec, process_policy, project_initialization)
VALUES
('service-promo-carousel', '产品服务宣传页蓝图', 'service_promo', '1.0.0', 'standard',
 '页面规划、1~9 张宣传页与发布文案的图组骨架', 'published',
 '{"slotTemplates":[
    {"templateKey":"pagePlan","stableKeyPattern":"page_plan","objectType":"creative_concept","displayNamePattern":"页面规划","description":"整组视觉风格与逐页结构化内容（标题、副标题、内容块、CTA），宣传页文字以它为准","orderNo":20,"defaultCount":1,"minCount":1,"maxCount":1,"defaultContractRole":"REQUIRED","semanticRole":"WORKING_ARTIFACT","outputContract":"DOCUMENT_VERSION","userInstruction":{"instruction":"按项目的宣传场景与页面要求规划整组宣传页：先检索产品服务资料，再确定整组风格，逐页写出页面角色、标题、副标题、内容块与 CTA，页数与项目中的宣传页数量一致；缺少事实依据的页面标记 NEEDS_INPUT。"}},
    {"templateKey":"package","stableKeyPattern":"package","objectType":"deliverable_set","displayNamePattern":"宣传页交付包","orderNo":30,"defaultCount":1,"minCount":1,"maxCount":1,"defaultContractRole":"REQUIRED","semanticRole":"DELIVERABLE","outputContract":"COMPOSITE_MANIFEST"},
    {"templateKey":"page","stableKeyPattern":"deliverables.page.%02d","objectType":"image_deliverable","displayNamePattern":"宣传页 %02d","description":"按页面规划同序号页面生成，每次产出 2 张候选","parentTemplateKey":"package","orderNo":40,"defaultCount":5,"minCount":1,"maxCount":9,"userAddable":true,"userRemovable":true,"defaultContractRole":"REQUIRED","semanticRole":"DELIVERABLE","outputContract":"MEDIA_VERSION","userInstruction":{"instruction":"生成一张产品服务宣传页。版式按本页页面角色排布，与同组其他页保持一致的配色、字体层级与卡片样式。画面中的中文文字必须与下方页面内容逐字一致、清晰可读，不增删文字。左上角留出品牌 logo 区域、右上角留出页码区域，这两处不绘制任何文字或图形。"}},
    {"templateKey":"copy","stableKeyPattern":"deliverables.copy","objectType":"copy_deliverable","displayNamePattern":"发布文案","description":"标题、正文、话题标签与 CTA","parentTemplateKey":"package","orderNo":50,"defaultCount":1,"minCount":1,"maxCount":1,"defaultContractRole":"REQUIRED","semanticRole":"DELIVERABLE","outputContract":"DOCUMENT_VERSION","userInstruction":{"instruction":"根据已采用的页面规划撰写发布文案，按投放渠道的格式输出标题、正文、话题标签与 CTA；价格与数字只引用页面规划中已有的内容。"}}
  ]}'::jsonb,
 '{"relations":[
    {"sourceTemplateKey":"pagePlan","targetTemplateKey":"page","type":"derives"},
    {"sourceTemplateKey":"pagePlan","targetTemplateKey":"copy","type":"derives"}
  ]}'::jsonb,
 '{"actions":[
    {"actionKey":"concept.generate","targetTemplateKey":"pagePlan","isDefault":true},
    {"actionKey":"image.generate","targetTemplateKey":"page","dependencyTemplateKeys":["pagePlan"],"isDefault":true,"inputPreset":{"imageCount":2,"useChannelSize":true,"pagePlanExcerpt":true}},
    {"actionKey":"image.edit","targetTemplateKey":"page","inputPreset":{"useChannelSize":true,"pagePlanExcerpt":true}},
    {"actionKey":"copy.generate","targetTemplateKey":"copy","dependencyTemplateKeys":["pagePlan"],"isDefault":true}
  ]}'::jsonb,
 '{"sets":[{"setTemplateKey":"package","allowedSlotTemplateKeys":["page","copy"],"allowedCustomObjectTypes":["image_deliverable","copy_deliverable"],"defaultUserAddedContractRole":"OPTIONAL","completionMode":"ALL_REQUIRED","reviewMode":"PROJECT","publicationPolicy":"OPTIONAL"}]}'::jsonb,
 '{"reviewRequired":true,"publicationPolicy":"OPTIONAL","autoActionKeys":[],"confirmationGateKeys":["pagePlan.adopt","project.archive"]}'::jsonb,
 '{"fields":[
    {"key":"description","label":"主推产品 / 服务","description":"本次宣传的产品或服务，可多项，每项一行：名称 + 一句话介绍","valueType":"TEXTAREA","required":true,"aiAssist":true,"orderNo":10},
    {"key":"targetAudience","label":"目标客户","description":"谁会买、在什么场景下需要","valueType":"TEXTAREA","required":true,"aiAssist":true,"orderNo":20},
    {"key":"keyMessages","label":"核心卖点","description":"每行一项，页面标题与要点从这里提炼","valueType":"STRING_LIST","required":true,"aiAssist":true,"orderNo":30},
    {"key":"keyFacts","label":"价格与关键事实","description":"价格、周期、资质、案例数据等必须准确的事实，每行一项；AI 只从品牌资料、项目资料或你填写的内容中摘录，未提供的事实不会出现在页面中","valueType":"STRING_LIST","aiAssist":true,"orderNo":40},
    {"key":"requirements","label":"页面要求","description":"每行一项，如：需要案例页、需要交易须知、不要价格","valueType":"STRING_LIST","aiAssist":true,"affectsStructure":true,"orderNo":50},
    {"key":"additionalContext","label":"行动引导","description":"咨询方式与 CTA，如：私信咨询、预约演示、点击购买","valueType":"TEXTAREA","aiAssist":true,"orderNo":60},
    {"key":"styleGuidance","label":"风格补充","description":"在所选风格之外的视觉要求","valueType":"TEXTAREA","aiAssist":true,"orderNo":70},
    {"key":"deliveryRequirements","label":"宣传设置","description":"宣传场景与视觉风格；风格优先取品牌资料中的默认风格，未选品牌时使用该模板的首个内置风格","valueType":"JSON","affectsStructure":true,"orderNo":80,"validation":{"selects":[
      {"key":"scenario","label":"宣传场景","default":"xiaohongshu_lead","options":[
        {"value":"xiaohongshu_lead","label":"小红书获客"},
        {"value":"taobao_main","label":"淘宝主图"},
        {"value":"case_collection","label":"案例合集"},
        {"value":"full_intro","label":"完整介绍"}]},
      {"key":"styleSnippetId","label":"视觉风格","source":"STYLE_SNIPPET","brandRuleKey":"defaultStyleSnippetId"}]}},
    {"key":"constraints","label":"限制条件","valueType":"STRING_LIST","aiAssist":true,"orderNo":90},
    {"key":"locale","label":"语言地区","valueType":"TEXT","orderNo":100}
  ],"documents":[
    {"key":"brief","role":"brief","label":"项目简报","referenceType":"PROJECT_DOCUMENT","aiAssist":true,"minCount":0,"maxCount":1,"orderNo":10},
    {"key":"references","role":"reference","label":"产品服务资料","referenceType":"EXTERNAL_REFERENCE","minCount":0,"maxCount":10,"orderNo":20}
  ]}'::jsonb)
ON CONFLICT DO NOTHING;

-- ============================================================
-- 内置渠道规格
-- ============================================================

INSERT INTO aigc_channel_spec
    (code, name, spec_version, aspect_ratio, width, height, max_duration_seconds,
     copy_structure, required_disclaimers, export_format, sort_order, status)
VALUES
('xiaohongshu', '小红书', '1.0.0', '3:4', 1080, 1440, 300,
 '{"parts":["title","body","tags","cta"]}'::jsonb, NULL, 'png,jpg,mp4,txt', 1, 'published'),
('douyin', '抖音', '1.0.0', '9:16', 1080, 1920, 300,
 '{"parts":["hook","body","cta","tags"]}'::jsonb, NULL, 'mp4,png,txt', 2, 'published'),
('wechat_channels', '视频号', '1.0.0', '9:16', 1080, 1920, 300,
 '{"parts":["title","body","cta"]}'::jsonb, NULL, 'mp4,png,txt', 3, 'published'),
('wechat_mp', '公众号', '1.0.0', NULL, 900, NULL, NULL,
 '{"parts":["title","lead","sections","cta"]}'::jsonb, NULL, 'html,md,png', 4, 'published'),
('offline_poster', '线下海报', '1.0.0', '2:3', 2480, 3508, NULL,
 '{"parts":["headline","selling_points","cta","disclaimer"]}'::jsonb, NULL, 'png,pdf', 5, 'published'),
('bilibili', '哔哩哔哩', '1.0.0', '16:9', 1920, 1080, 7200,
 '{"parts":["title","description","chapters","tags"]}'::jsonb, NULL, 'mp4,png,txt', 6, 'published'),
('website', '网站/博客', '1.0.0', NULL, 1200, NULL, NULL,
 '{"parts":["title","summary","sections","citations","seo","cta"]}'::jsonb, NULL, 'html,md,json,png', 7, 'published'),
('taobao', '淘宝', '1.0.0', '1:1', 800, 800, NULL,
 '{"parts":["title","selling_points","service_notice","cta"]}'::jsonb, NULL, 'png,jpg,txt', 8, 'published')
ON CONFLICT DO NOTHING;

-- ============================================================
-- 内置执行绑定
-- ============================================================

INSERT INTO aigc_execution_binding
    (action_key, target_type, target_ref, binding_version, priority,
     confirmation_required, estimated_credits, status)
VALUES
('image.generate', 'tool', 'aigc.image.generate', '1.0.0', 0, TRUE, 10.00, 'published'),
('image.highlight_generate', 'tool', 'aigc.image.generate', '1.0.0', 0, TRUE, 10.00, 'published'),
('image.edit', 'tool', 'aigc.image.edit', '1.0.0', 0, TRUE, 10.00, 'published'),
('video.generate', 'tool', 'aigc.video.generate', '1.0.0', 0, TRUE, 30.00, 'published'),
('audio.generate', 'tool', 'aigc.audio.generate', '1.0.0', 0, TRUE, 8.00, 'published'),
('package.generate', 'workflow', 'aigc.package.generate', '1.0.0', 0, TRUE, 50.00, 'published'),
('brief.refine', 'agent', 'aigc.brief.refine', '1.0.0', 0, FALSE, 3.00, 'published'),
('concept.generate', 'agent', 'aigc.concept.generate', '1.0.0', 0, TRUE, 5.00, 'published'),
('copy.generate', 'agent', 'aigc.copy.generate', '1.0.0', 0, FALSE, 4.00, 'published'),
('outline.generate', 'agent', 'aigc.outline.generate', '1.0.0', 0, FALSE, 4.00, 'published'),
('article.draft', 'agent', 'aigc.article.draft', '1.0.0', 0, TRUE, 8.00, 'published'),
('article.rewrite', 'agent', 'aigc.article.rewrite', '1.0.0', 0, TRUE, 6.00, 'published'),
('article.seo_optimize', 'agent', 'aigc.article.seo-optimize', '1.0.0', 0, FALSE, 4.00, 'published')
ON CONFLICT DO NOTHING;

-- ============================================================
-- ============================================================
-- AIGC 资源权限
-- CRUD 权限与 Resource capability 对齐；业务命令单独声明。
-- ============================================================


-- ============================================================
-- 内置创作片段
-- owner_id 为空表示平台内置，只读；is_public=true 允许所有创作者复用。
-- ============================================================

INSERT INTO aigc_snippet
    (org_id, workspace_id, builtin_code, name, category, content,
     reference_media_version_ids, variable_slots, project_type_code, use_count,
     is_public, owner_id)
SELECT organization.id,
       NULL,
       seed.builtin_code,
       seed.name,
       seed.category,
       seed.content,
       '[]'::jsonb,
       NULL,
       seed.project_type_code,
       0,
       TRUE,
       NULL
FROM sys_organization organization
CROSS JOIN (VALUES
    ('cinematic-lighting', '电影感光影', '风格',
     '电影级布光，柔和体积光与自然阴影，冷暖色调平衡，层次丰富，高动态范围，画面具有叙事感',
     NULL::varchar),
    ('commercial-product-shot', '商业产品棚拍', '产品',
     '专业商业产品摄影，主体居中，材质纹理清晰，干净渐变背景，柔光箱反射，高级广告质感，细节锐利',
     'new_product'::varchar),
    ('natural-portrait', '自然人像质感', '人像',
     '自然真实的人像摄影，肤色准确，保留细腻皮肤纹理，眼神清晰，柔和轮廓光，浅景深，背景虚化自然',
     'personal_ip'::varchar),
    ('golden-ratio-composition', '黄金比例构图', '构图',
     '黄金比例构图，视觉焦点明确，前中后景层次分明，主体与留白平衡，引导线自然，画面稳定且富有张力',
     NULL::varchar),
    ('high-quality-details', '高质量细节增强', '画质',
     '高清细节，边缘干净，纹理真实，光照一致，色彩自然，避免过度锐化与塑料质感，专业级成片质量',
     NULL::varchar),
    ('promo-dark-tech-purple', '暗黑科技紫', '风格',
     '纯黑到深紫渐变背景，霓虹紫描边的半透明玻璃卡片，3D 紫色图标插画置于发光圆台上，白色粗体中文大标题配紫色渐变强调字，信息分区清晰，科技感强',
     'service_promo'::varchar),
    ('promo-deep-blue-tech', '深蓝科技光效', '风格',
     '深蓝色背景配蓝色粒子光线与网络连线，发光芯片或立体字主视觉，白色粗体大标题，圆角半透明信息卡片，蓝紫光效点缀，商务科技氛围',
     'service_promo'::varchar),
    ('promo-light-clean-card', '浅色清爽卡片', '风格',
     '浅灰蓝或淡蓝白背景，白色圆角卡片带柔和投影，彩色扁平小图标，深蓝色粗体标题，少量蓝色强调字，留白充足，亲和易读',
     'service_promo'::varchar),
    ('promo-minimal-business', '蓝白极简商务', '风格',
     '浅灰白背景，细线分隔与小号英文章节标签，深色细体大标题，2×2 或列表式白色卡片，配色克制，杂志式极简排版',
     'service_promo'::varchar)
) AS seed(builtin_code, name, category, content, project_type_code)
WHERE organization.deleted = FALSE
ON CONFLICT (org_id, builtin_code) WHERE deleted = FALSE AND builtin_code IS NOT NULL
DO NOTHING;

INSERT INTO sys_permission_code (name, code, module, resource, action, status)
VALUES
    ('品牌/IP 资料读取', 'aigc:brand-profile:read', 'aigc', 'brand-profile', 'read', 0),
    ('品牌/IP 资料创建', 'aigc:brand-profile:create', 'aigc', 'brand-profile', 'create', 0),
    ('品牌/IP 资料更新', 'aigc:brand-profile:update', 'aigc', 'brand-profile', 'update', 0),
    ('品牌/IP 资料删除', 'aigc:brand-profile:delete', 'aigc', 'brand-profile', 'delete', 0),
    ('品牌/IP 资料导出', 'aigc:brand-profile:export', 'aigc', 'brand-profile', 'export', 0),
    ('项目类型读取', 'aigc:project-type:read', 'aigc', 'project-type', 'read', 0),
    ('项目类型创建', 'aigc:project-type:create', 'aigc', 'project-type', 'create', 0),
    ('项目类型更新', 'aigc:project-type:update', 'aigc', 'project-type', 'update', 0),
    ('项目类型删除', 'aigc:project-type:delete', 'aigc', 'project-type', 'delete', 0),
    ('项目类型导出', 'aigc:project-type:export', 'aigc', 'project-type', 'export', 0),
    ('项目蓝图读取', 'aigc:blueprint:read', 'aigc', 'blueprint', 'read', 0),
    ('项目蓝图创建', 'aigc:blueprint:create', 'aigc', 'blueprint', 'create', 0),
    ('项目蓝图更新', 'aigc:blueprint:update', 'aigc', 'blueprint', 'update', 0),
    ('项目蓝图删除', 'aigc:blueprint:delete', 'aigc', 'blueprint', 'delete', 0),
    ('项目蓝图导出', 'aigc:blueprint:export', 'aigc', 'blueprint', 'export', 0),
    ('渠道规格读取', 'aigc:channel-spec:read', 'aigc', 'channel-spec', 'read', 0),
    ('渠道规格创建', 'aigc:channel-spec:create', 'aigc', 'channel-spec', 'create', 0),
    ('渠道规格更新', 'aigc:channel-spec:update', 'aigc', 'channel-spec', 'update', 0),
    ('渠道规格删除', 'aigc:channel-spec:delete', 'aigc', 'channel-spec', 'delete', 0),
    ('渠道规格导出', 'aigc:channel-spec:export', 'aigc', 'channel-spec', 'export', 0),
    ('创作项目读取', 'aigc:project:read', 'aigc', 'project', 'read', 0),
    ('创作项目更新', 'aigc:project:update', 'aigc', 'project', 'update', 0),
    ('创作项目导出', 'aigc:project:export', 'aigc', 'project', 'export', 0),
    ('执行记录读取', 'aigc:execution-run:read', 'aigc', 'execution-run', 'read', 0),
    ('执行记录导出', 'aigc:execution-run:export', 'aigc', 'execution-run', 'export', 0),
    ('执行绑定读取', 'aigc:execution-binding:read', 'aigc', 'execution-binding', 'read', 0),
    ('执行绑定创建', 'aigc:execution-binding:create', 'aigc', 'execution-binding', 'create', 0),
    ('执行绑定更新', 'aigc:execution-binding:update', 'aigc', 'execution-binding', 'update', 0),
    ('执行绑定删除', 'aigc:execution-binding:delete', 'aigc', 'execution-binding', 'delete', 0),
    ('执行绑定导出', 'aigc:execution-binding:export', 'aigc', 'execution-binding', 'export', 0),
    ('生成任务读取', 'aigc:task:read', 'aigc', 'task', 'read', 0),
    ('素材读取', 'aigc:media:read', 'aigc', 'media', 'read', 0),
    ('素材更新', 'aigc:media:update', 'aigc', 'media', 'update', 0),
    ('素材删除', 'aigc:media:delete', 'aigc', 'media', 'delete', 0),
    ('资产读取', 'aigc:asset:read', 'aigc', 'asset', 'read', 0),
    ('资产创建', 'aigc:asset:create', 'aigc', 'asset', 'create', 0),
    ('资产更新', 'aigc:asset:update', 'aigc', 'asset', 'update', 0),
    ('资产标签维护', 'aigc:asset:tag', 'aigc', 'asset', 'tag', 0),
    ('资产删除', 'aigc:asset:delete', 'aigc', 'asset', 'delete', 0),
    ('资产分类读取', 'aigc:asset-category:read', 'aigc', 'asset-category', 'read', 0),
    ('资产分类创建', 'aigc:asset-category:create', 'aigc', 'asset-category', 'create', 0),
    ('资产分类更新', 'aigc:asset-category:update', 'aigc', 'asset-category', 'update', 0),
    ('资产分类删除', 'aigc:asset-category:delete', 'aigc', 'asset-category', 'delete', 0),
    ('资产分类导出', 'aigc:asset-category:export', 'aigc', 'asset-category', 'export', 0),
    ('资产标签读取', 'aigc:asset-tag:read', 'aigc', 'asset-tag', 'read', 0),
    ('资产标签创建', 'aigc:asset-tag:create', 'aigc', 'asset-tag', 'create', 0),
    ('资产标签更新', 'aigc:asset-tag:update', 'aigc', 'asset-tag', 'update', 0),
    ('资产标签删除', 'aigc:asset-tag:delete', 'aigc', 'asset-tag', 'delete', 0),
    ('资产标签导出', 'aigc:asset-tag:export', 'aigc', 'asset-tag', 'export', 0),
    ('资产集合读取', 'aigc:asset-collection:read', 'aigc', 'asset-collection', 'read', 0),
    ('资产集合创建', 'aigc:asset-collection:create', 'aigc', 'asset-collection', 'create', 0),
    ('资产集合更新', 'aigc:asset-collection:update', 'aigc', 'asset-collection', 'update', 0),
    ('资产集合删除', 'aigc:asset-collection:delete', 'aigc', 'asset-collection', 'delete', 0),
    ('资产集合导出', 'aigc:asset-collection:export', 'aigc', 'asset-collection', 'export', 0),
    ('作品读取', 'aigc:work:read', 'aigc', 'work', 'read', 0),
    ('作品更新', 'aigc:work:update', 'aigc', 'work', 'update', 0),
    ('作品导出', 'aigc:work:export', 'aigc', 'work', 'export', 0),
    ('时间线读取', 'aigc:timeline:read', 'aigc', 'timeline', 'read', 0),
    ('时间线删除', 'aigc:timeline:delete', 'aigc', 'timeline', 'delete', 0),
    ('时间线导出', 'aigc:timeline:export', 'aigc', 'timeline', 'export', 0),
    ('创作片段读取', 'aigc:snippet:read', 'aigc', 'snippet', 'read', 0),
    ('创作片段创建', 'aigc:snippet:create', 'aigc', 'snippet', 'create', 0),
    ('创作片段更新', 'aigc:snippet:update', 'aigc', 'snippet', 'update', 0),
    ('创作片段删除', 'aigc:snippet:delete', 'aigc', 'snippet', 'delete', 0),
    ('创作片段导出', 'aigc:snippet:export', 'aigc', 'snippet', 'export', 0)
ON CONFLICT (code) WHERE deleted = FALSE DO NOTHING;

INSERT INTO sys_permission_code (name, code, module, resource, action, status)
VALUES
    ('创建创作项目', 'aigc:project:create', 'aigc', 'project', 'create', 0),
    ('执行创作项目动作', 'aigc:project:action', 'aigc', 'project', 'action', 0),
    ('采用项目对象版本', 'aigc:object-version:adopt', 'aigc', 'object-version', 'adopt', 0),
    ('审核项目交付清单', 'aigc:project:review', 'aigc', 'project', 'review', 0),
    ('推进项目生命周期', 'aigc:project:lifecycle', 'aigc', 'project', 'lifecycle', 0),
    ('执行生成动作', 'aigc:execution-run:execute', 'aigc', 'execution-run', 'execute', 0),
    ('提交生成任务', 'aigc:task:submit', 'aigc', 'task', 'submit', 0),
    ('取消生成任务', 'aigc:task:cancel', 'aigc', 'task', 'cancel', 0),
    ('维护资产集合成员', 'aigc:asset-collection:item', 'aigc', 'asset-collection', 'item', 0),
    ('收录作品', 'aigc:work:collect', 'aigc', 'work', 'collect', 0),
    ('创建作品', 'aigc:work:create', 'aigc', 'work', 'create', 0),
    ('发布作品', 'aigc:work:publish', 'aigc', 'work', 'publish', 0),
    ('归档作品', 'aigc:work:archive', 'aigc', 'work', 'archive', 0),
    ('创建时间线', 'aigc:timeline:create', 'aigc', 'timeline', 'create', 0),
    ('更新时间线编排', 'aigc:timeline:update', 'aigc', 'timeline', 'update', 0)
ON CONFLICT (code) WHERE deleted = FALSE DO NOTHING;

INSERT INTO sys_role_permission (role_id, permission_id)
SELECT role.id, permission.id
FROM sys_role role
JOIN sys_permission_code permission ON permission.module = 'aigc'
WHERE role.code IN ('admin', 'super_admin')
   OR (
       role.code IN ('member', 'org_admin')
       AND NOT (
           permission.resource IN (
               'project-type',
               'blueprint',
               'channel-spec',
               'execution-binding'
           )
           AND permission.action IN ('create', 'update', 'delete', 'publish')
       )
   )
ON CONFLICT DO NOTHING;
