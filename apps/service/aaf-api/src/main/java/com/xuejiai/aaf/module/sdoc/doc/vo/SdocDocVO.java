package com.xuejiai.aaf.module.sdoc.doc.vo;

import java.util.List;

/**
 * GraphQL {@code SdocDoc} 的摘要部分。
 *
 * <p>{@code doc}、{@code type} 由控制器 {@code @BatchMapping} 按批加载，{@code parents}、{@code composition} 由
 * {@code @SchemaMapping} 解析；{@code docId}、{@code typeUid} 只供解析子字段，不在 schema 中暴露。
 *
 * @param docId 内部 id
 * @param uid 文档 uid
 * @param shortCode 短码
 * @param kind 种类
 * @param typeUid 业务类型文档 uid；没有类型时为空
 * @param typeName 类型名
 * @param title 标题
 * @param summary 摘要
 * @param icon 图标
 * @param tags 标签
 * @param builtin 是否内置
 * @param status ACTIVE / TRASHED
 * @param versionNo 当前版本号
 * @param updatedAt 更新时间（ISO-8601）
 * @param favorite 本人收藏
 * @param inInbox 本人收集箱
 * @param owned 本人是否为所有者（可修改、移入垃圾箱、在其中导入追加）
 */
public record SdocDocVO(
        Long docId,
        String uid,
        String shortCode,
        String kind,
        String typeUid,
        String typeName,
        String title,
        String summary,
        String icon,
        List<String> tags,
        boolean builtin,
        String status,
        int versionNo,
        String updatedAt,
        boolean favorite,
        boolean inInbox,
        boolean owned) {}
