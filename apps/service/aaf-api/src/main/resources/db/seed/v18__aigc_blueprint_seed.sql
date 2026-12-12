-- ============================================================
-- AIGC 内置项目蓝图种子
-- 本文件是内置项目蓝图唯一来源，依赖 v17 的项目类型、渠道与执行绑定。
-- 数字人蓝图引用的项目类型 digital_human_asset / digital_human_video 由 v24 写入；
-- 蓝图表与项目类型表之间没有外键，项目类型在运行期按 code 解析。
--
-- Blueprint 约定（与 AigcCatalogBlueprintCompiler 一致）：
--   - 每个蓝图一条 INSERT，六段 JSON 完整自带，不共用模板
--   - 动作只声明 actionKey 与槽位关系，执行目标由 aigc_execution_binding 按 action_key 解析
--   - 项目初始化字段只能使用平台固定字段（description / styleGuidance / deliveryRequirements 等），只写与平台基础字段的差异
--   - 槽位 semanticRole 取 STRUCTURE / WORKING_ARTIFACT / DELIVERABLE / EVIDENCE / REFERENCE
--   - 交付集合的根槽位使用 COMPOSITE_MANIFEST，成员槽位以它为 parentTemplateKey
--   - 营销蓝图只默认生成达成业务目标所需的最小交付，增值项默认 0 但允许用户追加
-- ============================================================

-- ============================================================
-- 新品推广：主图 + 卖点图组 + 种草文案，短视频渠道默认带 1 条视频
-- ============================================================

INSERT INTO aigc_project_blueprint
    (code, name, project_type_code, blueprint_version, production_mode, description, status,
     slot_template_spec, relation_spec, action_spec, deliverable_spec, process_policy, project_initialization)
VALUES
('new-product-standard', '新品推广标准蓝图', 'new_product', '1.0.0', 'standard',
 '新品推广默认内容包骨架', 'published',
 '{"slotTemplates":[
    {"templateKey":"concept","stableKeyPattern":"concept","objectType":"creative_concept","displayNamePattern":"创意方向","orderNo":20,"defaultCount":1,"minCount":1,"maxCount":1,"defaultContractRole":"REQUIRED","semanticRole":"WORKING_ARTIFACT","outputContract":"DOCUMENT_VERSION","userInstruction":{"instruction":"先读取项目资料与品牌资料，写出整体创意方向：产品定位、核心卖点、目标人群与视觉风格。文末输出一个 ```json 代码块，结构为 {\"style\":{\"theme\":\"整组视觉风格\"},\"pages\":[{\"index\":1,\"role\":\"本图作用，按顺序参考：主图、核心卖点、使用场景、细节参数\",\"headline\":\"图上主标题\",\"subheadline\":\"图上副标题\",\"blocks\":[{\"title\":\"画面内容\",\"items\":[\"画面要点\"]}],\"cta\":\"图上行动引导\"}]}，为每张推广图片逐项给出画面内容与图上文字，项数与项目中推广图片数量一致，index 从 1 开始与图片序号对应；缺少事实依据的项写 \"status\":\"NEEDS_INPUT\" 并在 \"missing\" 中说明缺什么。不得编造价格、数字等事实。"}},
    {"templateKey":"package","stableKeyPattern":"package","objectType":"deliverable_set","displayNamePattern":"交付内容包","orderNo":30,"defaultCount":1,"minCount":1,"maxCount":1,"defaultContractRole":"REQUIRED","semanticRole":"DELIVERABLE","outputContract":"COMPOSITE_MANIFEST"},
    {"templateKey":"image","stableKeyPattern":"deliverables.image.%02d","objectType":"image_deliverable","displayNamePattern":"推广图片 %02d","parentTemplateKey":"package","orderNo":40,"defaultCount":4,"minCount":1,"maxCount":9,"userAddable":true,"userRemovable":true,"defaultContractRole":"REQUIRED","semanticRole":"DELIVERABLE","outputContract":"MEDIA_VERSION","userInstruction":{"instruction":"生成一张推广图片。画面与图上文字以下方本图内容为准，同组图片保持一致的配色、字体层级与视觉风格。图上中文必须清晰可读，与本图内容逐字一致，不增删文字。"}},
    {"templateKey":"imageHighlight","stableKeyPattern":"deliverables.image.highlight","objectType":"image_deliverable","displayNamePattern":"合成海报图","description":"以推广图片全部实例为参考素材合成的汇总海报，依赖推广图片先完成","parentTemplateKey":"package","orderNo":50,"defaultCount":0,"minCount":0,"maxCount":1,"userAddable":true,"userRemovable":true,"defaultContractRole":"OPTIONAL","semanticRole":"DELIVERABLE","outputContract":"MEDIA_VERSION","initialPayload":{"layout":"grid","referenceRole":"source"},"userInstruction":{"instruction":"以已采用的全部推广图片为参考素材合成一张汇总海报：统一配色与字体层级，突出创意方向中的核心信息。图上中文清晰可读，不增加推广图片中没有的价格、数字等事实。"}},
    {"templateKey":"video","stableKeyPattern":"deliverables.video.%02d","objectType":"video_deliverable","displayNamePattern":"推广视频 %02d","parentTemplateKey":"package","orderNo":60,"defaultCount":1,"minCount":0,"maxCount":3,"userAddable":true,"userRemovable":true,"defaultContractRole":"OPTIONAL","semanticRole":"DELIVERABLE","outputContract":"MEDIA_VERSION","activationCondition":{"channelsAny":["douyin","wechat_channels","bilibili"]}},
    {"templateKey":"voiceover","stableKeyPattern":"deliverables.audio.voiceover","objectType":"audio_deliverable","displayNamePattern":"配音音频","description":"按推广文案生成的配音音频，依赖文案先完成","parentTemplateKey":"package","orderNo":70,"defaultCount":0,"minCount":0,"maxCount":2,"userAddable":true,"userRemovable":true,"defaultContractRole":"OPTIONAL","semanticRole":"DELIVERABLE","outputContract":"MEDIA_VERSION","userInstruction":{"instruction":"根据已采用的推广文案生成配音音频，语速自然，语气与创意方向的风格一致；只朗读文案正文，不添加文案中没有的内容。"}},
    {"templateKey":"copy","stableKeyPattern":"deliverables.copy","objectType":"copy_deliverable","displayNamePattern":"推广文案","parentTemplateKey":"package","orderNo":80,"defaultCount":1,"minCount":1,"maxCount":1,"defaultContractRole":"REQUIRED","semanticRole":"DELIVERABLE","outputContract":"DOCUMENT_VERSION","userInstruction":{"instruction":"根据已采用的创意方向撰写推广文案，按投放渠道的格式输出；价格、数字等事实只引用创意方向与项目资料中已有的内容。写成种草文案：从目标人群的使用场景切入，讲清核心卖点带来的体验。"}}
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
    {"key":"description"},
    {"key":"background"},
    {"key":"targetAudience"},
    {"key":"requirements"},
    {"key":"constraints"},
    {"key":"keyFacts","label":"价格与参数","description":"价格、规格、参数等必须准确的事实，每行一项；未提供的事实不会出现在内容中"},
    {"key":"keyMessages","label":"核心卖点","description":"每行一项，图片标题与文案从这里提炼","required":true},
    {"key":"styleGuidance"},
    {"key":"successCriteria"},
    {"key":"deliveryRequirements","aiAssist":false,"validation":{"selects":[
      {"key":"styleSnippetId","label":"视觉风格","source":"STYLE_SNIPPET","brandRuleKey":"defaultStyleSnippetId"}]}},
    {"key":"locale"},
    {"key":"additionalContext"}
  ],"documents":[
    {"key":"brief","role":"brief","label":"项目简报","referenceType":"PROJECT_DOCUMENT","aiAssist":true,"minCount":0,"maxCount":1,"orderNo":10},
    {"key":"references","role":"reference","label":"参考资料","referenceType":"EXTERNAL_REFERENCE","minCount":0,"maxCount":20,"orderNo":20}
  ]}'::jsonb)
ON CONFLICT DO NOTHING;

-- ============================================================
-- 活动促销：主海报 + 优惠机制 + 活动规则，文案突出时间与优惠
-- ============================================================

INSERT INTO aigc_project_blueprint
    (code, name, project_type_code, blueprint_version, production_mode, description, status,
     slot_template_spec, relation_spec, action_spec, deliverable_spec, process_policy, project_initialization)
VALUES
('promotion-standard', '活动促销标准蓝图', 'promotion', '1.0.0', 'standard',
 '活动促销默认内容包骨架', 'published',
 '{"slotTemplates":[
    {"templateKey":"concept","stableKeyPattern":"concept","objectType":"creative_concept","displayNamePattern":"创意方向","orderNo":20,"defaultCount":1,"minCount":1,"maxCount":1,"defaultContractRole":"REQUIRED","semanticRole":"WORKING_ARTIFACT","outputContract":"DOCUMENT_VERSION","userInstruction":{"instruction":"先读取项目资料与品牌资料，写出整体创意方向：活动利益点、时效与紧迫感、目标人群与视觉风格。文末输出一个 ```json 代码块，结构为 {\"style\":{\"theme\":\"整组视觉风格\"},\"pages\":[{\"index\":1,\"role\":\"本图作用，按顺序参考：主海报、优惠机制、活动规则\",\"headline\":\"图上主标题\",\"subheadline\":\"图上副标题\",\"blocks\":[{\"title\":\"画面内容\",\"items\":[\"画面要点\"]}],\"cta\":\"图上行动引导\"}]}，为每张推广图片逐项给出画面内容与图上文字，项数与项目中推广图片数量一致，index 从 1 开始与图片序号对应；缺少事实依据的项写 \"status\":\"NEEDS_INPUT\" 并在 \"missing\" 中说明缺什么。不得编造价格、数字等事实。"}},
    {"templateKey":"package","stableKeyPattern":"package","objectType":"deliverable_set","displayNamePattern":"交付内容包","orderNo":30,"defaultCount":1,"minCount":1,"maxCount":1,"defaultContractRole":"REQUIRED","semanticRole":"DELIVERABLE","outputContract":"COMPOSITE_MANIFEST"},
    {"templateKey":"image","stableKeyPattern":"deliverables.image.%02d","objectType":"image_deliverable","displayNamePattern":"推广图片 %02d","parentTemplateKey":"package","orderNo":40,"defaultCount":3,"minCount":1,"maxCount":9,"userAddable":true,"userRemovable":true,"defaultContractRole":"REQUIRED","semanticRole":"DELIVERABLE","outputContract":"MEDIA_VERSION","userInstruction":{"instruction":"生成一张推广图片。画面与图上文字以下方本图内容为准，同组图片保持一致的配色、字体层级与视觉风格。图上中文必须清晰可读，与本图内容逐字一致，不增删文字。"}},
    {"templateKey":"imageHighlight","stableKeyPattern":"deliverables.image.highlight","objectType":"image_deliverable","displayNamePattern":"合成海报图","description":"以推广图片全部实例为参考素材合成的汇总海报，依赖推广图片先完成","parentTemplateKey":"package","orderNo":50,"defaultCount":0,"minCount":0,"maxCount":1,"userAddable":true,"userRemovable":true,"defaultContractRole":"OPTIONAL","semanticRole":"DELIVERABLE","outputContract":"MEDIA_VERSION","initialPayload":{"layout":"grid","referenceRole":"source"},"userInstruction":{"instruction":"以已采用的全部推广图片为参考素材合成一张汇总海报：统一配色与字体层级，突出创意方向中的核心信息。图上中文清晰可读，不增加推广图片中没有的价格、数字等事实。"}},
    {"templateKey":"video","stableKeyPattern":"deliverables.video.%02d","objectType":"video_deliverable","displayNamePattern":"推广视频 %02d","parentTemplateKey":"package","orderNo":60,"defaultCount":1,"minCount":0,"maxCount":3,"userAddable":true,"userRemovable":true,"defaultContractRole":"OPTIONAL","semanticRole":"DELIVERABLE","outputContract":"MEDIA_VERSION","activationCondition":{"channelsAny":["douyin","wechat_channels"]}},
    {"templateKey":"voiceover","stableKeyPattern":"deliverables.audio.voiceover","objectType":"audio_deliverable","displayNamePattern":"配音音频","description":"按推广文案生成的配音音频，依赖文案先完成","parentTemplateKey":"package","orderNo":70,"defaultCount":0,"minCount":0,"maxCount":2,"userAddable":true,"userRemovable":true,"defaultContractRole":"OPTIONAL","semanticRole":"DELIVERABLE","outputContract":"MEDIA_VERSION","userInstruction":{"instruction":"根据已采用的推广文案生成配音音频，语速自然，语气与创意方向的风格一致；只朗读文案正文，不添加文案中没有的内容。"}},
    {"templateKey":"copy","stableKeyPattern":"deliverables.copy","objectType":"copy_deliverable","displayNamePattern":"推广文案","parentTemplateKey":"package","orderNo":80,"defaultCount":1,"minCount":1,"maxCount":1,"defaultContractRole":"REQUIRED","semanticRole":"DELIVERABLE","outputContract":"DOCUMENT_VERSION","userInstruction":{"instruction":"根据已采用的创意方向撰写推广文案，按投放渠道的格式输出；价格、数字等事实只引用创意方向与项目资料中已有的内容。开头突出活动时间与优惠力度，写清参与方式与截止时间。"}}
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
    {"key":"description"},
    {"key":"background"},
    {"key":"targetAudience"},
    {"key":"requirements"},
    {"key":"constraints","label":"活动规则与限制","description":"参与门槛、限购、适用范围、不可叠加等规则，每行一项"},
    {"key":"keyFacts","label":"活动时间与优惠","description":"活动起止时间、优惠方式与力度，每行一项；未提供的事实不会出现在内容中","required":true},
    {"key":"keyMessages"},
    {"key":"styleGuidance"},
    {"key":"successCriteria"},
    {"key":"deliveryRequirements","aiAssist":false,"validation":{"selects":[
      {"key":"styleSnippetId","label":"视觉风格","source":"STYLE_SNIPPET","brandRuleKey":"defaultStyleSnippetId"}]}},
    {"key":"locale"},
    {"key":"additionalContext"}
  ],"documents":[
    {"key":"brief","role":"brief","label":"项目简报","referenceType":"PROJECT_DOCUMENT","aiAssist":true,"minCount":0,"maxCount":1,"orderNo":10},
    {"key":"references","role":"reference","label":"参考资料","referenceType":"EXTERNAL_REFERENCE","minCount":0,"maxCount":20,"orderNo":20}
  ]}'::jsonb)
ON CONFLICT DO NOTHING;

-- ============================================================
-- 品牌视觉：主视觉 KV + 延展物料，只出图，文案默认不生成
-- ============================================================

INSERT INTO aigc_project_blueprint
    (code, name, project_type_code, blueprint_version, production_mode, description, status,
     slot_template_spec, relation_spec, action_spec, deliverable_spec, process_policy, project_initialization)
VALUES
('brand-visual-standard', '品牌视觉标准蓝图', 'brand_visual', '1.0.0', 'standard',
 '品牌视觉默认内容包骨架', 'published',
 '{"slotTemplates":[
    {"templateKey":"concept","stableKeyPattern":"concept","objectType":"creative_concept","displayNamePattern":"创意方向","orderNo":20,"defaultCount":1,"minCount":1,"maxCount":1,"defaultContractRole":"REQUIRED","semanticRole":"WORKING_ARTIFACT","outputContract":"DOCUMENT_VERSION","userInstruction":{"instruction":"先读取项目资料与品牌资料，写出整体创意方向：品牌调性、视觉语言、必须保留的元素与可以变化的元素。文末输出一个 ```json 代码块，结构为 {\"style\":{\"theme\":\"整组视觉风格\"},\"pages\":[{\"index\":1,\"role\":\"本图作用，按顺序参考：主视觉 KV、延展物料\",\"headline\":\"图上主标题\",\"subheadline\":\"图上副标题\",\"blocks\":[{\"title\":\"画面内容\",\"items\":[\"画面要点\"]}],\"cta\":\"图上行动引导\"}]}，为每张推广图片逐项给出画面内容与图上文字，项数与项目中推广图片数量一致，index 从 1 开始与图片序号对应；缺少事实依据的项写 \"status\":\"NEEDS_INPUT\" 并在 \"missing\" 中说明缺什么。不得编造价格、数字等事实。"}},
    {"templateKey":"package","stableKeyPattern":"package","objectType":"deliverable_set","displayNamePattern":"交付内容包","orderNo":30,"defaultCount":1,"minCount":1,"maxCount":1,"defaultContractRole":"REQUIRED","semanticRole":"DELIVERABLE","outputContract":"COMPOSITE_MANIFEST"},
    {"templateKey":"image","stableKeyPattern":"deliverables.image.%02d","objectType":"image_deliverable","displayNamePattern":"推广图片 %02d","parentTemplateKey":"package","orderNo":40,"defaultCount":3,"minCount":1,"maxCount":12,"userAddable":true,"userRemovable":true,"defaultContractRole":"REQUIRED","semanticRole":"DELIVERABLE","outputContract":"MEDIA_VERSION","userInstruction":{"instruction":"生成一张推广图片。画面与图上文字以下方本图内容为准，同组图片保持一致的配色、字体层级与视觉风格。图上中文必须清晰可读，与本图内容逐字一致，不增删文字。"}},
    {"templateKey":"copy","stableKeyPattern":"deliverables.copy","objectType":"copy_deliverable","displayNamePattern":"推广文案","parentTemplateKey":"package","orderNo":80,"defaultCount":0,"minCount":0,"maxCount":1,"userAddable":true,"userRemovable":true,"defaultContractRole":"OPTIONAL","semanticRole":"DELIVERABLE","outputContract":"DOCUMENT_VERSION","userInstruction":{"instruction":"根据已采用的创意方向撰写推广文案，按投放渠道的格式输出；价格、数字等事实只引用创意方向与项目资料中已有的内容。围绕品牌调性写简短的视觉说明或标语，不展开促销信息。"}}
  ]}'::jsonb,
 '{"relations":[
    {"sourceTemplateKey":"concept","targetTemplateKey":"package","type":"constrains"}
  ]}'::jsonb,
 '{"actions":[
    {"actionKey":"concept.generate","targetTemplateKey":"concept","isDefault":true},
    {"actionKey":"package.generate","targetTemplateKey":"package","dependencyTemplateKeys":["concept"],"confirmationPolicy":"REQUIRED","isDefault":true},
    {"actionKey":"image.generate","targetTemplateKey":"image","dependencyTemplateKeys":["concept"],"isDefault":true,"inputPreset":{"pagePlanExcerpt":true,"useChannelSize":true}},
    {"actionKey":"copy.generate","targetTemplateKey":"copy","dependencyTemplateKeys":["concept"],"isDefault":true}
  ]}'::jsonb,
 '{"sets":[{"setTemplateKey":"package","allowedSlotTemplateKeys":["image","copy"],"allowedCustomObjectTypes":["image_deliverable","copy_deliverable"],"defaultUserAddedContractRole":"OPTIONAL","completionMode":"ALL_REQUIRED","reviewMode":"PROJECT","publicationPolicy":"OPTIONAL"}]}'::jsonb,
 '{"reviewRequired":true,"publicationPolicy":"OPTIONAL","autoActionKeys":[],"confirmationGateKeys":["concept.adopt","package.generate","project.archive"]}'::jsonb,
 '{"fields":[
    {"key":"description"},
    {"key":"background"},
    {"key":"targetAudience"},
    {"key":"requirements"},
    {"key":"constraints","label":"必须保持不变的元素","description":"logo、标准色、字体、版式等不可改动的元素，每行一项","required":true},
    {"key":"keyFacts"},
    {"key":"keyMessages"},
    {"key":"styleGuidance","label":"视觉方向","description":"希望呈现的调性与氛围，以及允许变化的视觉元素"},
    {"key":"successCriteria"},
    {"key":"deliveryRequirements","aiAssist":false,"validation":{"selects":[
      {"key":"styleSnippetId","label":"视觉风格","source":"STYLE_SNIPPET","brandRuleKey":"defaultStyleSnippetId"}]}},
    {"key":"locale"},
    {"key":"additionalContext"}
  ],"documents":[
    {"key":"brief","role":"brief","label":"项目简报","referenceType":"PROJECT_DOCUMENT","aiAssist":true,"minCount":0,"maxCount":1,"orderNo":10},
    {"key":"references","role":"reference","label":"参考资料","referenceType":"EXTERNAL_REFERENCE","minCount":0,"maxCount":20,"orderNo":20}
  ]}'::jsonb)
ON CONFLICT DO NOTHING;

-- ============================================================
-- 门店宣传：门头环境 + 主推服务 + 到店信息，文案做到店引导
-- ============================================================

INSERT INTO aigc_project_blueprint
    (code, name, project_type_code, blueprint_version, production_mode, description, status,
     slot_template_spec, relation_spec, action_spec, deliverable_spec, process_policy, project_initialization)
VALUES
('store-standard', '门店宣传标准蓝图', 'store', '1.0.0', 'standard',
 '门店宣传默认内容包骨架', 'published',
 '{"slotTemplates":[
    {"templateKey":"concept","stableKeyPattern":"concept","objectType":"creative_concept","displayNamePattern":"创意方向","orderNo":20,"defaultCount":1,"minCount":1,"maxCount":1,"defaultContractRole":"REQUIRED","semanticRole":"WORKING_ARTIFACT","outputContract":"DOCUMENT_VERSION","userInstruction":{"instruction":"先读取项目资料与品牌资料，写出整体创意方向：到店理由、门店氛围、到店信息与视觉风格。文末输出一个 ```json 代码块，结构为 {\"style\":{\"theme\":\"整组视觉风格\"},\"pages\":[{\"index\":1,\"role\":\"本图作用，按顺序参考：门头与环境、主推服务、到店信息\",\"headline\":\"图上主标题\",\"subheadline\":\"图上副标题\",\"blocks\":[{\"title\":\"画面内容\",\"items\":[\"画面要点\"]}],\"cta\":\"图上行动引导\"}]}，为每张推广图片逐项给出画面内容与图上文字，项数与项目中推广图片数量一致，index 从 1 开始与图片序号对应；缺少事实依据的项写 \"status\":\"NEEDS_INPUT\" 并在 \"missing\" 中说明缺什么。不得编造价格、数字等事实。"}},
    {"templateKey":"package","stableKeyPattern":"package","objectType":"deliverable_set","displayNamePattern":"交付内容包","orderNo":30,"defaultCount":1,"minCount":1,"maxCount":1,"defaultContractRole":"REQUIRED","semanticRole":"DELIVERABLE","outputContract":"COMPOSITE_MANIFEST"},
    {"templateKey":"image","stableKeyPattern":"deliverables.image.%02d","objectType":"image_deliverable","displayNamePattern":"推广图片 %02d","parentTemplateKey":"package","orderNo":40,"defaultCount":3,"minCount":1,"maxCount":9,"userAddable":true,"userRemovable":true,"defaultContractRole":"REQUIRED","semanticRole":"DELIVERABLE","outputContract":"MEDIA_VERSION","userInstruction":{"instruction":"生成一张推广图片。画面与图上文字以下方本图内容为准，同组图片保持一致的配色、字体层级与视觉风格。图上中文必须清晰可读，与本图内容逐字一致，不增删文字。"}},
    {"templateKey":"video","stableKeyPattern":"deliverables.video.%02d","objectType":"video_deliverable","displayNamePattern":"推广视频 %02d","parentTemplateKey":"package","orderNo":60,"defaultCount":1,"minCount":0,"maxCount":3,"userAddable":true,"userRemovable":true,"defaultContractRole":"OPTIONAL","semanticRole":"DELIVERABLE","outputContract":"MEDIA_VERSION","activationCondition":{"channelsAny":["douyin","wechat_channels"]}},
    {"templateKey":"voiceover","stableKeyPattern":"deliverables.audio.voiceover","objectType":"audio_deliverable","displayNamePattern":"配音音频","description":"按推广文案生成的配音音频，依赖文案先完成","parentTemplateKey":"package","orderNo":70,"defaultCount":0,"minCount":0,"maxCount":2,"userAddable":true,"userRemovable":true,"defaultContractRole":"OPTIONAL","semanticRole":"DELIVERABLE","outputContract":"MEDIA_VERSION","userInstruction":{"instruction":"根据已采用的推广文案生成配音音频，语速自然，语气与创意方向的风格一致；只朗读文案正文，不添加文案中没有的内容。"}},
    {"templateKey":"copy","stableKeyPattern":"deliverables.copy","objectType":"copy_deliverable","displayNamePattern":"推广文案","parentTemplateKey":"package","orderNo":80,"defaultCount":1,"minCount":1,"maxCount":1,"defaultContractRole":"REQUIRED","semanticRole":"DELIVERABLE","outputContract":"DOCUMENT_VERSION","userInstruction":{"instruction":"根据已采用的创意方向撰写推广文案，按投放渠道的格式输出；价格、数字等事实只引用创意方向与项目资料中已有的内容。侧重到店引导：写清到店理由，结尾给出门店地址与营业时间。"}}
  ]}'::jsonb,
 '{"relations":[
    {"sourceTemplateKey":"concept","targetTemplateKey":"package","type":"constrains"}
  ]}'::jsonb,
 '{"actions":[
    {"actionKey":"concept.generate","targetTemplateKey":"concept","isDefault":true},
    {"actionKey":"package.generate","targetTemplateKey":"package","dependencyTemplateKeys":["concept"],"confirmationPolicy":"REQUIRED","isDefault":true},
    {"actionKey":"image.generate","targetTemplateKey":"image","dependencyTemplateKeys":["concept"],"isDefault":true,"inputPreset":{"pagePlanExcerpt":true,"useChannelSize":true}},
    {"actionKey":"video.generate","targetTemplateKey":"video","dependencyTemplateKeys":["concept"],"isDefault":true},
    {"actionKey":"audio.generate","targetTemplateKey":"voiceover","dependencyTemplateKeys":["copy"],"isDefault":true},
    {"actionKey":"copy.generate","targetTemplateKey":"copy","dependencyTemplateKeys":["concept"],"isDefault":true}
  ]}'::jsonb,
 '{"sets":[{"setTemplateKey":"package","allowedSlotTemplateKeys":["image","video","voiceover","copy"],"allowedCustomObjectTypes":["image_deliverable","video_deliverable","audio_deliverable","copy_deliverable"],"defaultUserAddedContractRole":"OPTIONAL","completionMode":"ALL_REQUIRED","reviewMode":"PROJECT","publicationPolicy":"OPTIONAL"}]}'::jsonb,
 '{"reviewRequired":true,"publicationPolicy":"OPTIONAL","autoActionKeys":[],"confirmationGateKeys":["concept.adopt","package.generate","project.archive"]}'::jsonb,
 '{"fields":[
    {"key":"description"},
    {"key":"background"},
    {"key":"targetAudience"},
    {"key":"requirements"},
    {"key":"constraints"},
    {"key":"keyFacts","label":"门店地址与营业时间","description":"门店地址、营业时间、联系方式等到店信息，每行一项；未提供的事实不会出现在内容中","required":true},
    {"key":"keyMessages","label":"到店理由","description":"顾客为什么要来，如主推服务、特色、活动，每行一项"},
    {"key":"styleGuidance"},
    {"key":"successCriteria"},
    {"key":"deliveryRequirements","aiAssist":false,"validation":{"selects":[
      {"key":"styleSnippetId","label":"视觉风格","source":"STYLE_SNIPPET","brandRuleKey":"defaultStyleSnippetId"}]}},
    {"key":"locale"},
    {"key":"additionalContext"}
  ],"documents":[
    {"key":"brief","role":"brief","label":"项目简报","referenceType":"PROJECT_DOCUMENT","aiAssist":true,"minCount":0,"maxCount":1,"orderNo":10},
    {"key":"references","role":"reference","label":"参考资料","referenceType":"EXTERNAL_REFERENCE","minCount":0,"maxCount":20,"orderNo":20}
  ]}'::jsonb)
ON CONFLICT DO NOTHING;

-- ============================================================
-- 社媒内容：封面 + 内容页 + 结尾互动页的图文笔记，文案带话题标签
-- ============================================================

INSERT INTO aigc_project_blueprint
    (code, name, project_type_code, blueprint_version, production_mode, description, status,
     slot_template_spec, relation_spec, action_spec, deliverable_spec, process_policy, project_initialization)
VALUES
('social-standard', '社媒内容标准蓝图', 'social', '1.0.0', 'standard',
 '社媒内容默认内容包骨架', 'published',
 '{"slotTemplates":[
    {"templateKey":"concept","stableKeyPattern":"concept","objectType":"creative_concept","displayNamePattern":"创意方向","orderNo":20,"defaultCount":1,"minCount":1,"maxCount":1,"defaultContractRole":"REQUIRED","semanticRole":"WORKING_ARTIFACT","outputContract":"DOCUMENT_VERSION","userInstruction":{"instruction":"先读取项目资料与品牌资料，写出整体创意方向：本期主题、受众洞察、互动目标与视觉风格。文末输出一个 ```json 代码块，结构为 {\"style\":{\"theme\":\"整组视觉风格\"},\"pages\":[{\"index\":1,\"role\":\"本图作用，按顺序参考：封面、内容页（中间各张）、结尾互动页\",\"headline\":\"图上主标题\",\"subheadline\":\"图上副标题\",\"blocks\":[{\"title\":\"画面内容\",\"items\":[\"画面要点\"]}],\"cta\":\"图上行动引导\"}]}，为每张推广图片逐项给出画面内容与图上文字，项数与项目中推广图片数量一致，index 从 1 开始与图片序号对应；缺少事实依据的项写 \"status\":\"NEEDS_INPUT\" 并在 \"missing\" 中说明缺什么。不得编造价格、数字等事实。"}},
    {"templateKey":"package","stableKeyPattern":"package","objectType":"deliverable_set","displayNamePattern":"交付内容包","orderNo":30,"defaultCount":1,"minCount":1,"maxCount":1,"defaultContractRole":"REQUIRED","semanticRole":"DELIVERABLE","outputContract":"COMPOSITE_MANIFEST"},
    {"templateKey":"image","stableKeyPattern":"deliverables.image.%02d","objectType":"image_deliverable","displayNamePattern":"推广图片 %02d","parentTemplateKey":"package","orderNo":40,"defaultCount":6,"minCount":1,"maxCount":9,"userAddable":true,"userRemovable":true,"defaultContractRole":"REQUIRED","semanticRole":"DELIVERABLE","outputContract":"MEDIA_VERSION","userInstruction":{"instruction":"生成一张推广图片。画面与图上文字以下方本图内容为准，同组图片保持一致的配色、字体层级与视觉风格。图上中文必须清晰可读，与本图内容逐字一致，不增删文字。"}},
    {"templateKey":"video","stableKeyPattern":"deliverables.video.%02d","objectType":"video_deliverable","displayNamePattern":"推广视频 %02d","parentTemplateKey":"package","orderNo":60,"defaultCount":1,"minCount":0,"maxCount":3,"userAddable":true,"userRemovable":true,"defaultContractRole":"OPTIONAL","semanticRole":"DELIVERABLE","outputContract":"MEDIA_VERSION","activationCondition":{"channelsAny":["wechat_channels","douyin"]}},
    {"templateKey":"voiceover","stableKeyPattern":"deliverables.audio.voiceover","objectType":"audio_deliverable","displayNamePattern":"配音音频","description":"按推广文案生成的配音音频，依赖文案先完成","parentTemplateKey":"package","orderNo":70,"defaultCount":0,"minCount":0,"maxCount":2,"userAddable":true,"userRemovable":true,"defaultContractRole":"OPTIONAL","semanticRole":"DELIVERABLE","outputContract":"MEDIA_VERSION","userInstruction":{"instruction":"根据已采用的推广文案生成配音音频，语速自然，语气与创意方向的风格一致；只朗读文案正文，不添加文案中没有的内容。"}},
    {"templateKey":"copy","stableKeyPattern":"deliverables.copy","objectType":"copy_deliverable","displayNamePattern":"推广文案","parentTemplateKey":"package","orderNo":80,"defaultCount":1,"minCount":1,"maxCount":1,"defaultContractRole":"REQUIRED","semanticRole":"DELIVERABLE","outputContract":"DOCUMENT_VERSION","userInstruction":{"instruction":"根据已采用的创意方向撰写推广文案，按投放渠道的格式输出；价格、数字等事实只引用创意方向与项目资料中已有的内容。结尾给出互动引导，并附上与本期主题相关的话题标签。"}}
  ]}'::jsonb,
 '{"relations":[
    {"sourceTemplateKey":"concept","targetTemplateKey":"package","type":"constrains"}
  ]}'::jsonb,
 '{"actions":[
    {"actionKey":"concept.generate","targetTemplateKey":"concept","isDefault":true},
    {"actionKey":"package.generate","targetTemplateKey":"package","dependencyTemplateKeys":["concept"],"confirmationPolicy":"REQUIRED","isDefault":true},
    {"actionKey":"image.generate","targetTemplateKey":"image","dependencyTemplateKeys":["concept"],"isDefault":true,"inputPreset":{"pagePlanExcerpt":true,"useChannelSize":true}},
    {"actionKey":"video.generate","targetTemplateKey":"video","dependencyTemplateKeys":["concept"],"isDefault":true},
    {"actionKey":"audio.generate","targetTemplateKey":"voiceover","dependencyTemplateKeys":["copy"],"isDefault":true},
    {"actionKey":"copy.generate","targetTemplateKey":"copy","dependencyTemplateKeys":["concept"],"isDefault":true}
  ]}'::jsonb,
 '{"sets":[{"setTemplateKey":"package","allowedSlotTemplateKeys":["image","video","voiceover","copy"],"allowedCustomObjectTypes":["image_deliverable","video_deliverable","audio_deliverable","copy_deliverable"],"defaultUserAddedContractRole":"OPTIONAL","completionMode":"ALL_REQUIRED","reviewMode":"PROJECT","publicationPolicy":"OPTIONAL"}]}'::jsonb,
 '{"reviewRequired":true,"publicationPolicy":"OPTIONAL","autoActionKeys":[],"confirmationGateKeys":["concept.adopt","package.generate","project.archive"]}'::jsonb,
 '{"fields":[
    {"key":"description"},
    {"key":"background"},
    {"key":"targetAudience"},
    {"key":"requirements"},
    {"key":"constraints"},
    {"key":"keyFacts"},
    {"key":"keyMessages","label":"本期主题","description":"本期要传播的主题与要点，每行一项","required":true},
    {"key":"styleGuidance"},
    {"key":"successCriteria"},
    {"key":"deliveryRequirements","aiAssist":false,"validation":{"selects":[
      {"key":"styleSnippetId","label":"视觉风格","source":"STYLE_SNIPPET","brandRuleKey":"defaultStyleSnippetId"}]}},
    {"key":"locale"},
    {"key":"additionalContext","label":"希望用户做什么","description":"互动目标，如评论、收藏、私信、到店"}
  ],"documents":[
    {"key":"brief","role":"brief","label":"项目简报","referenceType":"PROJECT_DOCUMENT","aiAssist":true,"minCount":0,"maxCount":1,"orderNo":10},
    {"key":"references","role":"reference","label":"参考资料","referenceType":"EXTERNAL_REFERENCE","minCount":0,"maxCount":20,"orderNo":20}
  ]}'::jsonb)
ON CONFLICT DO NOTHING;

-- ============================================================
-- 个人 IP 内容：观点或故事口播稿为主交付，默认带 1 张封面与配音
-- ============================================================

INSERT INTO aigc_project_blueprint
    (code, name, project_type_code, blueprint_version, production_mode, description, status,
     slot_template_spec, relation_spec, action_spec, deliverable_spec, process_policy, project_initialization)
VALUES
('personal-ip-standard', '个人 IP 内容标准蓝图', 'personal_ip', '1.0.0', 'standard',
 '个人 IP 内容默认内容包骨架', 'published',
 '{"slotTemplates":[
    {"templateKey":"concept","stableKeyPattern":"concept","objectType":"creative_concept","displayNamePattern":"创意方向","orderNo":20,"defaultCount":1,"minCount":1,"maxCount":1,"defaultContractRole":"REQUIRED","semanticRole":"WORKING_ARTIFACT","outputContract":"DOCUMENT_VERSION","userInstruction":{"instruction":"先读取项目资料与品牌资料，写出整体创意方向：这期要表达的观点或故事、与人设一致的表达方式和视觉风格。文末输出一个 ```json 代码块，结构为 {\"style\":{\"theme\":\"整组视觉风格\"},\"pages\":[{\"index\":1,\"role\":\"本图作用，按顺序参考：封面\",\"headline\":\"图上主标题\",\"subheadline\":\"图上副标题\",\"blocks\":[{\"title\":\"画面内容\",\"items\":[\"画面要点\"]}],\"cta\":\"图上行动引导\"}]}，为每张推广图片逐项给出画面内容与图上文字，项数与项目中推广图片数量一致，index 从 1 开始与图片序号对应；缺少事实依据的项写 \"status\":\"NEEDS_INPUT\" 并在 \"missing\" 中说明缺什么。不得编造价格、数字等事实。"}},
    {"templateKey":"package","stableKeyPattern":"package","objectType":"deliverable_set","displayNamePattern":"交付内容包","orderNo":30,"defaultCount":1,"minCount":1,"maxCount":1,"defaultContractRole":"REQUIRED","semanticRole":"DELIVERABLE","outputContract":"COMPOSITE_MANIFEST"},
    {"templateKey":"image","stableKeyPattern":"deliverables.image.%02d","objectType":"image_deliverable","displayNamePattern":"推广图片 %02d","parentTemplateKey":"package","orderNo":40,"defaultCount":1,"minCount":1,"maxCount":9,"userAddable":true,"userRemovable":true,"defaultContractRole":"REQUIRED","semanticRole":"DELIVERABLE","outputContract":"MEDIA_VERSION","userInstruction":{"instruction":"生成一张推广图片。画面与图上文字以下方本图内容为准，同组图片保持一致的配色、字体层级与视觉风格。图上中文必须清晰可读，与本图内容逐字一致，不增删文字。"}},
    {"templateKey":"video","stableKeyPattern":"deliverables.video.%02d","objectType":"video_deliverable","displayNamePattern":"推广视频 %02d","parentTemplateKey":"package","orderNo":60,"defaultCount":0,"minCount":0,"maxCount":3,"userAddable":true,"userRemovable":true,"defaultContractRole":"OPTIONAL","semanticRole":"DELIVERABLE","outputContract":"MEDIA_VERSION"},
    {"templateKey":"voiceover","stableKeyPattern":"deliverables.audio.voiceover","objectType":"audio_deliverable","displayNamePattern":"配音音频","description":"按推广文案生成的配音音频，依赖文案先完成","parentTemplateKey":"package","orderNo":70,"defaultCount":1,"minCount":0,"maxCount":2,"userAddable":true,"userRemovable":true,"defaultContractRole":"OPTIONAL","semanticRole":"DELIVERABLE","outputContract":"MEDIA_VERSION","userInstruction":{"instruction":"根据已采用的推广文案生成配音音频，语速自然，语气与创意方向的风格一致；只朗读文案正文，不添加文案中没有的内容。"}},
    {"templateKey":"copy","stableKeyPattern":"deliverables.copy","objectType":"copy_deliverable","displayNamePattern":"推广文案","parentTemplateKey":"package","orderNo":80,"defaultCount":1,"minCount":1,"maxCount":1,"defaultContractRole":"REQUIRED","semanticRole":"DELIVERABLE","outputContract":"DOCUMENT_VERSION","userInstruction":{"instruction":"根据已采用的创意方向撰写推广文案，按投放渠道的格式输出；价格、数字等事实只引用创意方向与项目资料中已有的内容。这是本期主交付：以第一人称写成观点或故事口播稿，语气贴合人设，可直接用于配音。"}}
  ]}'::jsonb,
 '{"relations":[
    {"sourceTemplateKey":"concept","targetTemplateKey":"package","type":"constrains"}
  ]}'::jsonb,
 '{"actions":[
    {"actionKey":"concept.generate","targetTemplateKey":"concept","isDefault":true},
    {"actionKey":"package.generate","targetTemplateKey":"package","dependencyTemplateKeys":["concept"],"confirmationPolicy":"REQUIRED","isDefault":true},
    {"actionKey":"image.generate","targetTemplateKey":"image","dependencyTemplateKeys":["concept"],"isDefault":true,"inputPreset":{"pagePlanExcerpt":true,"useChannelSize":true}},
    {"actionKey":"video.generate","targetTemplateKey":"video","dependencyTemplateKeys":["concept"],"isDefault":true},
    {"actionKey":"audio.generate","targetTemplateKey":"voiceover","dependencyTemplateKeys":["copy"],"isDefault":true},
    {"actionKey":"copy.generate","targetTemplateKey":"copy","dependencyTemplateKeys":["concept"],"isDefault":true}
  ]}'::jsonb,
 '{"sets":[{"setTemplateKey":"package","allowedSlotTemplateKeys":["image","video","voiceover","copy"],"allowedCustomObjectTypes":["image_deliverable","video_deliverable","audio_deliverable","copy_deliverable"],"defaultUserAddedContractRole":"OPTIONAL","completionMode":"ALL_REQUIRED","reviewMode":"PROJECT","publicationPolicy":"OPTIONAL"}]}'::jsonb,
 '{"reviewRequired":true,"publicationPolicy":"OPTIONAL","autoActionKeys":[],"confirmationGateKeys":["concept.adopt","package.generate","project.archive"]}'::jsonb,
 '{"fields":[
    {"key":"description"},
    {"key":"background"},
    {"key":"targetAudience"},
    {"key":"requirements"},
    {"key":"constraints"},
    {"key":"keyFacts"},
    {"key":"keyMessages","label":"观点或故事","description":"这期要表达的观点或要讲的故事，每行一项","required":true},
    {"key":"styleGuidance","label":"人设与语气","description":"人设定位、说话语气与常用表达"},
    {"key":"successCriteria"},
    {"key":"deliveryRequirements","aiAssist":false,"validation":{"selects":[
      {"key":"styleSnippetId","label":"视觉风格","source":"STYLE_SNIPPET","brandRuleKey":"defaultStyleSnippetId"}]}},
    {"key":"locale"},
    {"key":"additionalContext"}
  ],"documents":[
    {"key":"brief","role":"brief","label":"项目简报","referenceType":"PROJECT_DOCUMENT","aiAssist":true,"minCount":0,"maxCount":1,"orderNo":10},
    {"key":"references","role":"reference","label":"参考资料","referenceType":"EXTERNAL_REFERENCE","minCount":0,"maxCount":20,"orderNo":20}
  ]}'::jsonb)
ON CONFLICT DO NOTHING;

-- ============================================================
-- AI 博客：提纲、正文、SEO、封面与分发变体
-- ============================================================

INSERT INTO aigc_project_blueprint
    (code, name, project_type_code, blueprint_version, production_mode, description, status,
     slot_template_spec, relation_spec, action_spec, deliverable_spec, process_policy, project_initialization)
VALUES
('ai-blog-standard', 'AI 博客标准蓝图', 'blog_content', '1.0.0', 'standard',
 '提纲、正文、SEO、封面和分发变体的长内容骨架；选题取项目简介，来源取项目资料', 'published',
 '{"slotTemplates":[
    {"templateKey":"outline","stableKeyPattern":"outline","objectType":"article_outline","displayNamePattern":"文章提纲","orderNo":40,"defaultCount":1,"minCount":1,"maxCount":1,"defaultContractRole":"REQUIRED","semanticRole":"WORKING_ARTIFACT","outputContract":"DOCUMENT_VERSION","userInstruction":{"instruction":"先读取项目简介与项目资料（来源资料文档），确定文章选题与核心观点，写出文章提纲：标题、目标读者、各章节标题与要点，并注明每节引用的资料来源。事实与数据只引用项目资料中已有的内容，缺少依据的章节标注待补充，不得编造。"}},
    {"templateKey":"manifest","stableKeyPattern":"deliverable.manifest","objectType":"deliverable_set","displayNamePattern":"博客交付清单","orderNo":45,"defaultCount":1,"minCount":1,"maxCount":1,"defaultContractRole":"REQUIRED","semanticRole":"DELIVERABLE","outputContract":"COMPOSITE_MANIFEST"},
    {"templateKey":"article","stableKeyPattern":"article","objectType":"article_deliverable","displayNamePattern":"博客文章","parentTemplateKey":"manifest","orderNo":50,"defaultCount":1,"minCount":1,"maxCount":1,"defaultContractRole":"REQUIRED","semanticRole":"DELIVERABLE","outputContract":"DOCUMENT_VERSION","userInstruction":{"instruction":"根据已采用的文章提纲撰写完整博客正文：按提纲章节展开，开头点明主题，结尾给出总结或行动引导。引用的事实与数据只取自项目资料并注明来源，读不到的不写。"}},
    {"templateKey":"cover","stableKeyPattern":"article.cover","objectType":"image_deliverable","displayNamePattern":"文章封面","parentTemplateKey":"manifest","orderNo":60,"defaultCount":1,"minCount":1,"maxCount":1,"defaultContractRole":"REQUIRED","semanticRole":"DELIVERABLE","outputContract":"MEDIA_VERSION","userInstruction":{"instruction":"根据已采用的博客文章生成一张文章封面图：画面表现文章主题与核心观点，构图简洁，适合作为文章头图。如需图上文字只使用文章标题，中文清晰可读。"}},
    {"templateKey":"variant","stableKeyPattern":"article.variant.%02d","objectType":"distribution_variant","displayNamePattern":"分发变体 %02d","parentTemplateKey":"manifest","orderNo":70,"defaultCount":1,"minCount":1,"maxCount":8,"userAddable":true,"userRemovable":true,"defaultContractRole":"OPTIONAL","semanticRole":"DELIVERABLE","outputContract":"DOCUMENT_VERSION"}
  ]}'::jsonb,
 '{"relations":[
    {"sourceTemplateKey":"outline","targetTemplateKey":"article","type":"derives"}
  ]}'::jsonb,
 '{"actions":[
    {"actionKey":"outline.generate","targetTemplateKey":"outline","requiredContextKeys":["description"],"isDefault":true},
    {"actionKey":"article.draft","targetTemplateKey":"article","dependencyTemplateKeys":["outline"],"isDefault":true},
    {"actionKey":"article.rewrite","targetTemplateKey":"article"},
    {"actionKey":"article.seo_optimize","targetTemplateKey":"article"},
    {"actionKey":"image.generate","targetTemplateKey":"cover","dependencyTemplateKeys":["article"],"isDefault":true}
  ]}'::jsonb,
 '{"sets":[{"setTemplateKey":"manifest","allowedSlotTemplateKeys":["article","cover","variant"],"allowedCustomObjectTypes":["article_deliverable","image_deliverable","distribution_variant"],"defaultUserAddedContractRole":"OPTIONAL","completionMode":"ALL_REQUIRED","reviewMode":"PROJECT","publicationPolicy":"OPTIONAL"}]}'::jsonb,
 '{"reviewRequired":true,"publicationPolicy":"OPTIONAL","autoActionKeys":[],"confirmationGateKeys":["outline.adopt","article.adopt","article.publish","project.archive"]}'::jsonb,
 '{"fields":[
    {"key":"description","description":"文章目标与简要说明"},
    {"key":"background","label":"创作背景"},
    {"key":"targetAudience","label":"目标读者"},
    {"key":"requirements","label":"文章要求"},
    {"key":"constraints"},
    {"key":"keyFacts"},
    {"key":"keyMessages","label":"核心观点"},
    {"key":"styleGuidance","label":"文风要求"},
    {"key":"successCriteria"},
    {"key":"deliveryRequirements"},
    {"key":"locale"},
    {"key":"additionalContext"}
  ],"documents":[
    {"key":"brief","role":"brief","label":"项目简报","referenceType":"PROJECT_DOCUMENT","aiAssist":true,"minCount":0,"maxCount":1,"orderNo":10},
    {"key":"references","role":"source","label":"来源资料","referenceType":"EXTERNAL_REFERENCE","minCount":0,"maxCount":20,"orderNo":20}
  ]}'::jsonb)
ON CONFLICT DO NOTHING;

-- ============================================================
-- 产品服务宣传页：页面规划文档是逐页文字的唯一真理源，宣传页图像按规划逐页生成，每次出 2 张候选供选择
-- ============================================================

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
    {"key":"description","label":"主推产品 / 服务","description":"本次宣传的产品或服务，可多项，每项一行：名称 + 一句话介绍"},
    {"key":"targetAudience","label":"目标客户","description":"谁会买、在什么场景下需要","required":true,"orderNo":20},
    {"key":"keyMessages","label":"核心卖点","description":"每行一项，页面标题与要点从这里提炼","required":true,"orderNo":30},
    {"key":"keyFacts","label":"价格与关键事实","description":"价格、周期、资质、案例数据等必须准确的事实，每行一项；AI 只从品牌资料、项目资料或你填写的内容中摘录，未提供的事实不会出现在页面中","orderNo":40},
    {"key":"requirements","label":"页面要求","description":"每行一项，如：需要案例页、需要交易须知、不要价格","orderNo":50},
    {"key":"additionalContext","label":"行动引导","description":"咨询方式与 CTA，如：私信咨询、预约演示、点击购买","orderNo":60},
    {"key":"styleGuidance","label":"风格补充","description":"在所选风格之外的视觉要求","orderNo":70},
    {"key":"deliveryRequirements","label":"宣传设置","description":"宣传场景与视觉风格；风格优先取品牌资料中的默认风格，未选品牌时默认使用暗黑科技紫","aiAssist":false,"orderNo":80,"validation":{"selects":[
      {"key":"scenario","label":"宣传场景","default":"xiaohongshu_lead","options":[
        {"value":"xiaohongshu_lead","label":"小红书获客"},
        {"value":"taobao_main","label":"淘宝主图"},
        {"value":"case_collection","label":"案例合集"},
        {"value":"full_intro","label":"完整介绍"}]},
      {"key":"styleSnippetId","label":"视觉风格","source":"STYLE_SNIPPET","brandRuleKey":"defaultStyleSnippetId","default":"promo-dark-tech-purple"}]}},
    {"key":"constraints","orderNo":90},
    {"key":"locale","orderNo":100}
  ],"documents":[
    {"key":"brief","role":"brief","label":"项目简报","referenceType":"PROJECT_DOCUMENT","aiAssist":true,"minCount":0,"maxCount":1,"orderNo":10},
    {"key":"references","role":"reference","label":"产品服务资料","referenceType":"EXTERNAL_REFERENCE","minCount":0,"maxCount":10,"orderNo":20}
  ]}'::jsonb)
ON CONFLICT DO NOTHING;

-- ============================================================
-- 数字人资产生成 Blueprint
-- 形象生成复用平台 image.generate 绑定（aigc.image.generate），参考图通过动作附件传入
-- ============================================================

INSERT INTO aigc_project_blueprint
    (code, name, project_type_code, blueprint_version, production_mode, description, status,
     slot_template_spec, relation_spec, action_spec, deliverable_spec, process_policy, project_initialization)
VALUES
('digital-human-asset-generation', '数字人资产生成', 'digital_human_asset', '1.0.0', 'standard',
 '通过提示词或参考图生成数字人形象，配合预设音色创建完整的数字人资产', 'published',
 '{"slotTemplates":[
    {"templateKey":"digital_human_asset","stableKeyPattern":"digital_human_asset","objectType":"deliverable_set","displayNamePattern":"数字人资产包","orderNo":10,"defaultCount":1,"minCount":1,"maxCount":1,"defaultContractRole":"REQUIRED","semanticRole":"DELIVERABLE","outputContract":"COMPOSITE_MANIFEST"},
    {"templateKey":"avatar_image","stableKeyPattern":"avatar_image","objectType":"image_deliverable","displayNamePattern":"数字人形象","description":"正面、中性背景、适合视频生成的 1:1 形象图","parentTemplateKey":"digital_human_asset","orderNo":20,"defaultCount":1,"minCount":1,"maxCount":1,"defaultContractRole":"REQUIRED","semanticRole":"DELIVERABLE","outputContract":"MEDIA_VERSION"}
  ]}'::jsonb,
 '{"relations":[]}'::jsonb,
 '{"actions":[
    {"actionKey":"image.generate","targetTemplateKey":"avatar_image","requiredContextKeys":["description"],"isDefault":true,"inputPreset":{"width":1024,"height":1024,"quality":"hd"}}
  ]}'::jsonb,
 '{"sets":[
    {"setTemplateKey":"digital_human_asset","allowedSlotTemplateKeys":["avatar_image"],"completionMode":"ALL_REQUIRED","reviewMode":"NONE","publicationPolicy":"NONE","postDeliveryAction":{"type":"create_digital_human","endpoint":"POST /api/digital-humans","inputMapping":{"name":"{{project.name}}","description":"{{appearance_prompt}}","avatarImageUrl":"{{avatar_image.adoptedVersion.url}}","appearance":{"prompt":"{{appearance_prompt}}","style":"AI 生成","gender":"{{gender}}","age":"{{age}}"},"voiceConfig":{"provider":"aliyun","presetVoiceId":"{{preset_voice}}","speechRate":0,"pitchRate":0,"volume":50},"tags":[],"generationSource":"aigc_project","aigcProjectId":"{{project.id}}"},"successMessage":"数字人已创建！[查看详情](/digital-humans/{{response.id}})","errorMessage":"数字人创建失败，请联系管理员"}}
  ]}'::jsonb,
 '{"reviewRequired":false,"publicationPolicy":"NONE","autoActionKeys":["image.generate"],"confirmationGateKeys":["avatar_image.adopt"]}'::jsonb,
 '{"fields":[
    {"key":"description","label":"形象描述","description":"描述越详细，生成效果越好。包括年龄、性别、发型、服装、表情等；参考图在生成动作中作为附件上传","validation":{"minLength":10,"maxLength":500}},
    {"key":"deliveryRequirements","label":"数字人设置","description":"JSON 对象：presetVoiceId（预设音色 ID，必填）、gender（female / male / neutral，可选）、age（18 ~ 65，可选）","required":true,"aiAssist":false,"affectsStructure":false,"orderNo":20}
  ],"documents":[]}'::jsonb)
ON CONFLICT DO NOTHING;

-- ============================================================
-- 数字人营销视频生成 Blueprint
-- 脚本是工作产物（JSON：totalDuration + scenes），由人工或助理产出并采纳；
-- 视频动作绑定 digital_human_video_generation（绑定见 v24），直接消费脚本的 scenes，不再二次拆分
-- ============================================================

INSERT INTO aigc_project_blueprint
    (code, name, project_type_code, blueprint_version, production_mode, description, status,
     slot_template_spec, relation_spec, action_spec, deliverable_spec, process_policy, project_initialization)
VALUES
('digital-human-marketing-video', '数字人营销视频', 'digital_human_video', '1.0.0', 'standard',
 '使用数字人生成营销视频内容，按脚本场景生成并合成', 'published',
 '{"slotTemplates":[
    {"templateKey":"script","stableKeyPattern":"script","objectType":"video_script","displayNamePattern":"视频脚本","description":"JSON 文档：{totalDuration, scenes:[{order, title, content, duration, sceneDescription}]}，单场景时长不超过 15 秒","orderNo":10,"defaultCount":1,"minCount":1,"maxCount":1,"defaultContractRole":"REQUIRED","semanticRole":"WORKING_ARTIFACT","outputContract":"DOCUMENT_VERSION"},
    {"templateKey":"marketing_video_package","stableKeyPattern":"marketing_video_package","objectType":"deliverable_set","displayNamePattern":"营销视频包","orderNo":20,"defaultCount":1,"minCount":1,"maxCount":1,"defaultContractRole":"REQUIRED","semanticRole":"DELIVERABLE","outputContract":"COMPOSITE_MANIFEST"},
    {"templateKey":"video","stableKeyPattern":"video","objectType":"video_deliverable","displayNamePattern":"数字人视频","parentTemplateKey":"marketing_video_package","orderNo":30,"defaultCount":1,"minCount":1,"maxCount":1,"defaultContractRole":"REQUIRED","semanticRole":"DELIVERABLE","outputContract":"MEDIA_VERSION"}
  ]}'::jsonb,
 '{"relations":[
    {"sourceTemplateKey":"script","targetTemplateKey":"video","type":"derives"}
  ]}'::jsonb,
 '{"actions":[
    {"actionKey":"video.generate","targetTemplateKey":"video","dependencyTemplateKeys":["script"],"requiredContextKeys":["deliveryRequirements"],"isDefault":true}
  ]}'::jsonb,
 '{"sets":[
    {"setTemplateKey":"marketing_video_package","allowedSlotTemplateKeys":["video"],"completionMode":"ALL_REQUIRED","reviewMode":"NONE","publicationPolicy":"NONE","postDeliveryAction":{"type":"update_digital_human_stats","endpoint":"POST /api/digital-humans/{{digital_human.id}}/usage-stats","inputMapping":{"videoCount":1,"duration":"{{video.adoptedVersion.metadata.duration}}","creditsConsumed":"{{project.totalCreditsConsumed}}"},"successMessage":"视频已生成！[下载视频]({{video.adoptedVersion.url}})"}}
  ]}'::jsonb,
 '{"reviewRequired":false,"publicationPolicy":"NONE","autoActionKeys":[],"confirmationGateKeys":["script.adopt"]}'::jsonb,
 '{"fields":[
    {"key":"description","label":"视频主题","description":"描述视频要表达的主题内容","validation":{"minLength":10,"maxLength":500}},
    {"key":"styleGuidance","label":"视频风格","description":"professional（专业）/ casual（休闲）/ energetic（活力）","valueType":"TEXT","aiAssist":false,"orderNo":20},
    {"key":"deliveryRequirements","label":"视频设置","description":"JSON 对象：digitalHumanId（数字人 ID，必填）、targetDuration（目标总时长，5 ~ 600 秒）、aspectRatio（16:9 / 9:16 / 1:1，缺省 16:9）","required":true,"aiAssist":false,"affectsStructure":false,"orderNo":30}
  ],"documents":[]}'::jsonb)
ON CONFLICT DO NOTHING;
