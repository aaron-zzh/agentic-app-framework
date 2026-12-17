package com.xuejiai.aaf.framework.engine.document;

import java.util.UUID;

/**
 * 文档头的读取视图：sdoc_doc 加当前版本号、类型 uid、标题与类型名（取自投影）。内部 id 只在后端使用，不出接口。
 *
 * @param id 内部 id
 * @param uid 对外标识
 * @param shortCode 短码
 * @param kind 种类
 * @param typeUid 业务类型文档的 uid；没有类型时为空
 * @param typeName 类型名（快照中的 typeName）
 * @param title 标题（节点投影）
 * @param builtin 是否内置
 * @param visibility SYSTEM / PRIVATE / WORKSPACE
 * @param status ACTIVE / TRASHED
 * @param orgId 组织
 * @param workspaceId 工作区
 * @param ownerId 所有者
 * @param headVersionId 当前版本 id
 * @param versionNo 当前版本号；尚无版本时为空
 * @param builtinRevision 内置文档 revision
 */
public record DocHeadRow(
        Long id,
        UUID uid,
        String shortCode,
        String kind,
        UUID typeUid,
        String typeName,
        String title,
        boolean builtin,
        String visibility,
        String status,
        Long orgId,
        Long workspaceId,
        Long ownerId,
        Long headVersionId,
        Integer versionNo,
        Integer builtinRevision) {}
