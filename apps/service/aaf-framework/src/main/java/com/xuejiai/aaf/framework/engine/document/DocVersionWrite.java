package com.xuejiai.aaf.framework.engine.document;

import java.util.Map;
import java.util.UUID;

/**
 * 写入一个新版本的命令：文档不存在时按身份字段新建，存在时追加版本（身份字段以库中为准，kind 必须一致）。
 *
 * <p>本步只由内置文档入库使用；用户保存（鉴权、基线冲突、幂等、使用方回调）由后续 {@code DocEngine.saveVersion} 在此之上实现。
 *
 * @param uid 文档 uid
 * @param shortCode 短码
 * @param kind 种类
 * @param typeName 类型名，写入快照
 * @param typeId 业务类型文档 id；没有找到类型文档时为空
 * @param builtin 是否内置
 * @param builtinRevision 内置文档 revision
 * @param visibility SYSTEM / PRIVATE / WORKSPACE
 * @param orgId 组织；内置为空
 * @param workspaceId 工作区；内置为空
 * @param ownerId 所有者；内置为空
 * @param meta 元数据：title、summary、icon、tags、views、defaultView、contains、meta
 * @param content 内容层
 * @param layouts 视图层；没有时为空
 * @param source 版本来源：EDIT / SOURCE / IMPORT / TEMPLATE / COPY / BUILTIN / PROPOSAL
 * @param authorType USER / ASSISTANT / SYSTEM
 * @param authorId 作者；SYSTEM 为空
 * @param derivedFromId 来源文档 id（复制、套用模板、另存为）；只在新建时写入，追加版本时忽略
 * @param idempotencyKey 保存幂等键，同文档内唯一（重试同一次保存不产生第二个版本）；可为空
 */
public record DocVersionWrite(
        UUID uid,
        String shortCode,
        String kind,
        String typeName,
        Long typeId,
        boolean builtin,
        Integer builtinRevision,
        String visibility,
        Long orgId,
        Long workspaceId,
        Long ownerId,
        Map<String, Object> meta,
        Object content,
        Map<String, Object> layouts,
        String source,
        String authorType,
        Long authorId,
        Long derivedFromId,
        String idempotencyKey) {

    /** 换一个业务类型 id，其余不变（「类型的类型」入库后以自身为类型时用）。 */
    public DocVersionWrite withTypeId(Long newTypeId) {
        return new DocVersionWrite(
                uid,
                shortCode,
                kind,
                typeName,
                newTypeId,
                builtin,
                builtinRevision,
                visibility,
                orgId,
                workspaceId,
                ownerId,
                meta,
                content,
                layouts,
                source,
                authorType,
                authorId,
                derivedFromId,
                idempotencyKey);
    }
}
