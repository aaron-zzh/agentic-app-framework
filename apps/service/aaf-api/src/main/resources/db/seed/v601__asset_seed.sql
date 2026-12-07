-- ============================================================
-- 资产模块 module/asset 权限码、菜单与字典（AAF-133）
-- 授权范围与知识库写权限一致：member、org_admin、admin、super_admin；
-- user、guest 不授予，知识库使用者凭知识库读权限预览派生文档。
-- ============================================================

-- ==================== 资产权限 ====================
-- 读取权限段沿用 CRUD catalog 的 read；reparse、resync 等动作复用 update，不单设权限码。

INSERT INTO sys_permission_code (name, code, module, resource, action, status)
VALUES
    ('3D 模型读取', 'asset:model:read', 'asset', 'model', 'read', 0),
    ('3D 模型创建', 'asset:model:create', 'asset', 'model', 'create', 0),
    ('3D 模型更新', 'asset:model:update', 'asset', 'model', 'update', 0),
    ('3D 模型删除', 'asset:model:delete', 'asset', 'model', 'delete', 0)
ON CONFLICT (code) WHERE deleted = FALSE DO UPDATE
SET name = EXCLUDED.name,
    module = EXCLUDED.module,
    resource = EXCLUDED.resource,
    action = EXCLUDED.action,
    status = EXCLUDED.status,
    update_time = CURRENT_TIMESTAMP;

INSERT INTO sys_role_permission (role_id, permission_id)
SELECT role.id, permission.id
FROM sys_role role
JOIN sys_permission_code permission
    ON permission.code IN (
        'asset:model:read',
        'asset:model:create',
        'asset:model:update',
        'asset:model:delete'
    )
WHERE role.code IN ('member', 'org_admin', 'admin', 'super_admin')
ON CONFLICT DO NOTHING;

-- ==================== 菜单：资产管理 / 3D 模型 ====================

INSERT INTO sys_menu (parent_id, title, path, icon, sort_order, menu_type, visible)
SELECT NULL, '资产管理', NULL, 'box', 36, 'GROUP', TRUE
WHERE NOT EXISTS (
    SELECT 1
    FROM sys_menu
    WHERE parent_id IS NULL AND title = '资产管理' AND deleted = FALSE
);

WITH asset_group AS (
    SELECT id
    FROM sys_menu
    WHERE parent_id IS NULL AND title = '资产管理' AND deleted = FALSE
)
INSERT INTO sys_menu
    (parent_id, title, path, icon, sort_order, menu_type, visible, permission_code)
SELECT asset_group.id,
       '3D 模型',
       '/module/asset-model',
       'box',
       1,
       'MENU',
       TRUE,
       'asset:model:read'
FROM asset_group
WHERE NOT EXISTS (
    SELECT 1
    FROM sys_menu menu
    WHERE menu.path = '/module/asset-model' AND menu.deleted = FALSE
);

INSERT INTO sys_role_menu (role_id, menu_id)
SELECT role.id, menu.id
FROM sys_role role
JOIN sys_menu menu
    ON menu.path = '/module/asset-model'
       OR (menu.parent_id IS NULL AND menu.title = '资产管理')
WHERE role.code IN ('member', 'org_admin', 'admin', 'super_admin')
  AND menu.deleted = FALSE
ON CONFLICT DO NOTHING;

-- ==================== asset_parse_status 解析状态 ====================
-- 解析在写库前完成，只有两种对外可见状态。
INSERT INTO sys_dict_type (name, type, status, remark) VALUES
('3D 模型解析状态', 'asset_parse_status', 0, '解析在请求内、写库前完成，无中间状态')
ON CONFLICT DO NOTHING;
INSERT INTO sys_dict_data (dict_type, label, value, sort, color_type) VALUES
('asset_parse_status', '解析成功', 'PARSED', 1, 'success'),
('asset_parse_status', '解析失败', 'FAILED', 2, 'danger')
ON CONFLICT DO NOTHING;

-- ==================== asset_model_format 模型格式 ====================
INSERT INTO sys_dict_type (name, type, status, remark) VALUES
('3D 模型格式', 'asset_model_format', 0, NULL)
ON CONFLICT DO NOTHING;
INSERT INTO sys_dict_data (dict_type, label, value, sort, color_type) VALUES
('asset_model_format', 'GLB', 'GLB', 1, 'primary'),
('asset_model_format', 'glTF', 'GLTF', 2, 'info')
ON CONFLICT DO NOTHING;

-- ==================== asset_sync_status 同步状态汇总 ====================
-- 全部绑定知识库的派生文档状态汇总，只读计算不落库；优先级：同步失败 > 内容过期 > 同步中 > 已同步，无绑定为未同步。
INSERT INTO sys_dict_type (name, type, status, remark) VALUES
('3D 模型同步状态', 'asset_sync_status', 0, '全部绑定知识库的同步状态汇总，读时计算')
ON CONFLICT DO NOTHING;
INSERT INTO sys_dict_data (dict_type, label, value, sort, color_type) VALUES
('asset_sync_status', '未同步', 'NONE', 1, 'default'),
('asset_sync_status', '同步中', 'SYNCING', 2, 'primary'),
('asset_sync_status', '已同步', 'SYNCED', 3, 'success'),
('asset_sync_status', '同步失败', 'FAILED', 4, 'danger'),
('asset_sync_status', '内容过期', 'STALE', 5, 'warning')
ON CONFLICT DO NOTHING;
