package com.xuejiai.aaf.framework.engine.document;

import java.util.List;
import java.util.UUID;

/**
 * 组合树（来自 Neo4j 投影，只反映各文档当前版本）。只含 uid 与结构，标题与鉴权由调用方回 PostgreSQL 取。
 *
 * @param rootUid 根文档
 * @param depth 展开深度
 * @param entries 按深度、父文档、顺序排列的路径终点；同一文档经多条路径到达时出现多次
 */
public record DocComposition(UUID rootUid, int depth, List<Entry> entries) {

    /**
     * 组合树中的一个位置。
     *
     * @param uid 子文档
     * @param parentUid 直接父文档
     * @param depth 距根的层数，从 1 开始
     * @param order 在父文档 contains 中的序号
     */
    public record Entry(UUID uid, UUID parentUid, int depth, int order) {}
}
