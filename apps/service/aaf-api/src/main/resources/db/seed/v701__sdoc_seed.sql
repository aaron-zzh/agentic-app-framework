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

-- admin 默认 Assistant 关联的讲解数字人（放在 v701：digital_human 表由 v19 建立，admin 默认助理副本由 v12 建立）：在线演示与视频课程（AAF-144）默认用它的形象图生成口型视频、用它关联的助理写讲稿。
-- 形象图为 CDN 公网地址，数字人视频生成可直接使用；与助理双向绑定（digital_human.assistant_id）。
INSERT INTO digital_human (
    org_id, name, description, tags, avatar_image_url, appearance, voice_config,
    assistant_id, status, owner_id, create_by, create_by_type, create_time, update_time, deleted
)
SELECT
    (SELECT o.id FROM sys_organization o WHERE o.type = 'personal' AND o.owner_id = admin_user.id AND o.deleted = FALSE LIMIT 1),
    '讲解老师',
    '在线演示与视频课程的默认讲解数字人',
    '["讲解","教学"]',
    'https://cdn.aaronzzh.cn/video/dh-2.jpg',
    '{"style":"讲解"}',
    '{"provider":"aliyun","speechRate":0,"pitchRate":0,"volume":50}',
    admin_copy.id,
    'active',
    admin_user.id,
    admin_user.id,
    'USER',
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP,
    FALSE
FROM ai_assistant admin_copy
JOIN sys_user admin_user ON admin_user.id = admin_copy.user_id AND admin_user.username = 'admin'
WHERE admin_copy.code = 'user.assistant.default.' || admin_user.id
  AND admin_copy.is_default = TRUE
  AND admin_copy.deleted = FALSE
  AND NOT EXISTS (
      SELECT 1 FROM digital_human dh
      WHERE dh.assistant_id = admin_copy.id AND dh.deleted = FALSE
  );
