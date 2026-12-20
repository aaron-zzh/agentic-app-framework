-- ============================================================
-- 智能文档 module/sdoc 权限码（AAF-134）
-- 读取授予全部内置业务角色（含只读的 user、guest，内置文档人人可读）；
-- 新建、更新、删除、分享授予 member、org_admin、admin、super_admin。
-- 功能权限只回答「能不能用这项功能」；具体某份文档能否读写由 SdocDocService 按可见性、组织、工作区与所有者判定。
-- 数字座舱是工作区页面，不在管理后台挂菜单。
-- ============================================================

INSERT INTO sys_permission_code (name, code, module, resource, action, status)
VALUES
    ('智能文档读取', 'sdoc:doc:read', 'sdoc', 'doc', 'read', 0),
    ('智能文档创建', 'sdoc:doc:create', 'sdoc', 'doc', 'create', 0),
    ('智能文档更新', 'sdoc:doc:update', 'sdoc', 'doc', 'update', 0),
    ('智能文档删除', 'sdoc:doc:delete', 'sdoc', 'doc', 'delete', 0),
    ('智能文档分享', 'sdoc:doc:share', 'sdoc', 'doc', 'share', 0)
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
JOIN sys_permission_code permission ON permission.code = 'sdoc:doc:read'
WHERE role.code IN ('user', 'guest', 'member', 'org_admin', 'admin', 'super_admin')
ON CONFLICT DO NOTHING;

INSERT INTO sys_role_permission (role_id, permission_id)
SELECT role.id, permission.id
FROM sys_role role
JOIN sys_permission_code permission
    ON permission.code IN (
        'sdoc:doc:create',
        'sdoc:doc:update',
        'sdoc:doc:delete',
        'sdoc:doc:share'
    )
WHERE role.code IN ('member', 'org_admin', 'admin', 'super_admin')
ON CONFLICT DO NOTHING;

-- 平台数字人「零」（放在 v701：digital_human 表由 v19 建立，用户默认助理模板由 v12 建立）：不属于任何组织与用户（org_id、owner_id 为空），
-- 所有登录用户可见、可用、不可修改；在线演示与视频课程（AAF-144）默认用它的形象图生成口型视频。
-- 关联用户默认助理模板（system.assistant.default-user）：模板不由用户维护，写讲稿时落到用户自己的默认助理副本。
-- 形象图为 CDN 公网地址，数字人视频生成可直接使用。
INSERT INTO digital_human (
    org_id, name, description, tags, avatar_image_url, appearance, voice_config,
    assistant_id, status, owner_id, create_by, create_by_type, create_time, update_time, deleted
)
SELECT
    NULL,
    '零',
    '平台默认讲解数字人，在线演示与视频课程默认使用',
    '["讲解","教学"]',
    'https://cdn.aaronzzh.cn/video/dh-2.jpg',
    '{"style":"讲解"}',
    '{"provider":"aliyun","speechRate":0,"pitchRate":0,"volume":50}',
    template.id,
    'active',
    NULL,
    NULL,
    NULL,
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP,
    FALSE
FROM ai_assistant template
WHERE template.code = 'system.assistant.default-user'
  AND template.deleted = FALSE
  AND NOT EXISTS (
      SELECT 1 FROM digital_human dh
      WHERE dh.org_id IS NULL AND dh.owner_id IS NULL AND dh.name = '零' AND dh.deleted = FALSE
  );
