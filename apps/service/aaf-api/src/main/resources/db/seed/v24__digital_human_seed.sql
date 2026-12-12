-- ============================================================
-- 数字人种子数据：项目类型 / 权限 / 视频执行绑定 / 字典
-- 依赖: v7__aigc_schema.sql, v17__aigc_content_studio_seed.sql, v19__digital_human_schema.sql
-- 数字人蓝图统一放在 v18__aigc_blueprint_seed.sql
-- ============================================================

-- ============================================================
-- 项目类型配置
-- ============================================================

INSERT INTO aigc_project_type
    (code, name, description, default_channels, default_production_mode, sort_order, status)
VALUES
    ('digital_human_asset', '数字人资产', '数字人形象生成', '[]'::jsonb, 'standard', 9, 'published'),
    ('digital_human_video', '数字人视频', '数字人营销视频生成', '["douyin","wechat_channels"]'::jsonb, 'standard', 10, 'published')
ON CONFLICT DO NOTHING;

-- ============================================================
-- 权限配置
-- ============================================================

INSERT INTO sys_permission_code (name, code, module, resource, action, status)
VALUES
    ('创建数字人资产', 'aigc:digital-human-asset:create', 'aigc', 'digital-human-asset', 'create', 0),
    ('创建数字人视频', 'aigc:digital-human-video:create', 'aigc', 'digital-human-video', 'create', 0),
    ('查看数字人', 'digital-human:digital-human:read', 'digital-human', 'digital-human', 'read', 0),
    ('创建数字人', 'digital-human:digital-human:create', 'digital-human', 'digital-human', 'create', 0),
    ('更新数字人', 'digital-human:digital-human:update', 'digital-human', 'digital-human', 'update', 0),
    ('删除数字人', 'digital-human:digital-human:delete', 'digital-human', 'digital-human', 'delete', 0),
    ('导出数字人', 'digital-human:digital-human:export', 'digital-human', 'digital-human', 'export', 0),
    ('切换数字人音色', 'digital-human:digital-human:change-voice', 'digital-human', 'digital-human', 'change-voice', 0),
    ('关联助理', 'digital-human:digital-human:link-assistant', 'digital-human', 'digital-human', 'link-assistant', 0),
    ('归档数字人', 'digital-human:digital-human:archive', 'digital-human', 'digital-human', 'archive', 0),
    ('恢复数字人', 'digital-human:digital-human:restore', 'digital-human', 'digital-human', 'restore', 0),
    ('查看预设音色', 'digital-human:preset-voice:read', 'digital-human', 'preset-voice', 'read', 0),
    ('导出预设音色', 'digital-human:preset-voice:export', 'digital-human', 'preset-voice', 'export', 0),
    ('查看数字人积分记录', 'digital-human:credit-consumption:read', 'digital-human', 'credit-consumption', 'read', 0),
    ('导出数字人积分记录', 'digital-human:credit-consumption:export', 'digital-human', 'credit-consumption', 'export', 0)
ON CONFLICT (code) WHERE deleted = FALSE DO NOTHING;

-- ============================================================
-- 角色权限绑定
-- ============================================================

INSERT INTO sys_role_permission (role_id, permission_id)
SELECT role.id, permission.id
FROM sys_role role
JOIN sys_permission_code permission ON permission.module IN ('digital-human')
WHERE role.code IN ('admin', 'super_admin', 'member', 'org_admin')
ON CONFLICT DO NOTHING;

-- ============================================================
-- 数字人视频执行绑定
-- ============================================================
-- 仅对 digital_human_video 项目覆盖通用的 video.generate 绑定（priority 高于 v17 的 aigc.video.generate）。
-- 目标 digital_human_video_generation 由 DigitalHumanVideoGenerationAdapter 执行：
--   - 单场景且 ≤15 秒：直接调用阿里云
--   - 其余：每个场景用阿里云出片，再调用 Hyperframes 合成
-- 提供商地址、超时、密钥属于运行配置，接入真实调用时放入 Spring 配置，不放在绑定表。
-- estimated_credits 仅用于预算校验；实际消耗以执行记录为准。
INSERT INTO aigc_execution_binding
    (action_key, project_type_code, target_type, target_ref, binding_version, priority,
     confirmation_required, estimated_credits, status)
VALUES
('video.generate', 'digital_human_video', 'tool', 'digital_human_video_generation', '1.0.0', 10, TRUE, 50.00, 'published')
ON CONFLICT DO NOTHING;

-- ==================== 数字人模块字典 ====================

-- 字典类型
INSERT INTO sys_dict_type (name, type, status, remark) VALUES
('数字人状态', 'digital_human_status', 0, '对应 DigitalHumanStatusEnum'),
('数字人生成来源', 'digital_human_generation_source', 0, '对应 GenerationSourceEnum'),
('视频提供商', 'digital_human_video_provider', 0, '对应 VideoProviderEnum'),
('音色供应商', 'digital_human_voice_provider', 0, '对应 VoiceProviderEnum')
ON CONFLICT DO NOTHING;

-- digital_human_status 数字人状态（与 DigitalHumanStatusEnum 一致）
INSERT INTO sys_dict_data (dict_type, label, value, sort, color_type) VALUES
('digital_human_status', '活跃',   'active',    1, 'success'),
('digital_human_status', '已归档', 'archived',  2, 'default')
ON CONFLICT DO NOTHING;

-- digital_human_generation_source 数字人生成来源（与 GenerationSourceEnum 一致）
INSERT INTO sys_dict_data (dict_type, label, value, sort, color_type) VALUES
('digital_human_generation_source', '手动创建', 'manual',        1, 'primary'),
('digital_human_generation_source', 'AI 生成',  'ai_generated',  2, 'success'),
('digital_human_generation_source', '导入',     'imported',      3, 'info'),
('digital_human_generation_source', '模板克隆', 'template',      4, 'default')
ON CONFLICT DO NOTHING;

-- digital_human_video_provider 视频提供商（与 VideoProviderEnum 一致）
INSERT INTO sys_dict_data (dict_type, label, value, sort, color_type) VALUES
('digital_human_video_provider', '阿里云',       'aliyun',       1, 'primary'),
('digital_human_video_provider', 'Hyperframes', 'hyperframes',  2, 'success')
ON CONFLICT DO NOTHING;

-- digital_human_voice_provider 音色供应商（与 VoiceProviderEnum 一致）
INSERT INTO sys_dict_data (dict_type, label, value, sort, color_type) VALUES
('digital_human_voice_provider', '阿里云',   'aliyun',  1, 'primary'),
('digital_human_voice_provider', 'Azure',   'azure',   2, 'info'),
('digital_human_voice_provider', '自定义',   'custom',  3, 'default')
ON CONFLICT DO NOTHING;
