package com.xuejiai.aaf.framework.engine.document;

import java.util.UUID;

/**
 * 文档图查询：数据来自 Neo4j 投影，只反映各文档当前版本，结果只含 uid 与结构，调用方回 PostgreSQL 鉴权并取内容。
 *
 * <p>本步只提供组合树；wouldCycle、backlinks、assetUsages、knowledgeOf 随后续任务补齐（document-tech.md「Java 接口」）。
 */
public interface DocGraphQuery {

    /** 组合树：沿 CONTAINS 展开 1..depth 层，depth 取 1-5。 */
    DocComposition composition(UUID docUid, int depth);
}
