package com.xuejiai.aaf.framework.engine.document;

import java.util.UUID;

/**
 * 元数据 {@code contains} 中的一项包含关系。
 *
 * @param uid 由「文档 uid + 子文档 uid」派生的稳定关系 uid
 * @param toDocUid 子文档 uid
 * @param order 在 contains 中的序号，从 0 开始
 * @param mode HARD（固定版本）/ SOFT（跟随最新）
 * @param pinnedVersionNo 硬链接固定的版本号；软链接为空
 */
public record DocContainsLink(
        UUID uid, UUID toDocUid, int order, String mode, Integer pinnedVersionNo) {}
