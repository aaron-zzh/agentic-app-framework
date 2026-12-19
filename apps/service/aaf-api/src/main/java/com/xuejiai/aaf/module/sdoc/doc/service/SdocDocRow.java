package com.xuejiai.aaf.module.sdoc.doc.service;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * {@link SdocDocQuery} 的一行：文档头、摘要（投影层 sdoc_node）与本人文档状态，均已通过读取权限判定；不含快照，快照另按批取。
 *
 * @param id 内部 id
 * @param uid 文档 uid
 * @param shortCode 短码
 * @param kind 种类
 * @param typeUid 类型文档 uid；没有类型时为空
 * @param typeName 类型名（快照）
 * @param title 标题
 * @param summary 摘要
 * @param icon 图标
 * @param tags 标签
 * @param builtin 是否内置
 * @param status ACTIVE / TRASHED
 * @param versionNo 当前版本号
 * @param updatedAt 文档头更新时间
 * @param favorite 本人收藏
 * @param inInbox 本人收集箱
 * @param owned 本人是否为所有者
 * @param total 符合条件的总数（窗口计数）
 */
public record SdocDocRow(
        long id,
        UUID uid,
        String shortCode,
        String kind,
        UUID typeUid,
        String typeName,
        String title,
        String summary,
        String icon,
        List<String> tags,
        boolean builtin,
        String status,
        int versionNo,
        Instant updatedAt,
        boolean favorite,
        boolean inInbox,
        boolean owned,
        int total) {}
