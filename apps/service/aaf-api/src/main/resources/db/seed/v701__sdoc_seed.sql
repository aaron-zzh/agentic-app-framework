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
