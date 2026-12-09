package com.xuejiai.aaf.module.asset.repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.xuejiai.aaf.framework.crud.CrudEntityRepository;
import com.xuejiai.aaf.module.asset.domain.AssetModel;

/**
 * 3D 模型资产仓储。
 *
 * <p>按 stable_id 与 parent_id 的查询不带租户条件：派生来源加载、知识库侧预览与组成生成在 {@code OrgContext.runIgnoring}
 * 内调用；管理后台读取走 BaseCrud 租户管线。
 */
public interface AssetModelRepository extends CrudEntityRepository<AssetModel> {

    Optional<AssetModel> findByStableIdAndDeletedFalse(UUID stableId);

    /** 按 stable_id 批量读取未删除资产；知识库卡片概要批量接口使用。 */
    List<AssetModel> findByStableIdInAndDeletedFalse(Collection<UUID> stableIds);

    /** 3D 场景读取（D30）：在当前组织过滤下按工作区、stable_id 与解析状态读取，不在 runIgnoring 内调用。 */
    Optional<AssetModel> findByStableIdAndWorkspaceIdAndParseStatusAndDeletedFalse(
            UUID stableId, Long workspaceId, String parseStatus);

    /** 3D 场景资产列表（D30）：当前工作区指定解析状态的资产，按更新时间倒序；不在 runIgnoring 内调用。 */
    List<AssetModel> findByWorkspaceIdAndParseStatusAndDeletedFalseOrderByUpdateTimeDesc(
            Long workspaceId, String parseStatus);

    /** 未删除的直接子模型数量；删除父模型前在层级锁内调用。 */
    long countByParentIdAndDeletedFalse(Long parentId);

    /** 指定解析状态的未删除直接子模型；组成生成只取 PARSED。 */
    List<AssetModel> findByParentIdAndParseStatusAndDeletedFalse(Long parentId, String parseStatus);

    /**
     * 从 {@code startId} 沿 parent_id 向上的祖先链（含自身）是否经过 {@code candidateId}。
     *
     * <p>设置父模型时以新父模型为起点、本资产为候选，命中即会形成循环；层级不设上限，以路径数组防御脏数据中的环。
     */
    @Query(
            value =
                    """
                    WITH RECURSIVE chain(id, parent_id, path) AS (
                        SELECT id, parent_id, ARRAY[id]
                          FROM asset_model
                         WHERE id = :startId AND workspace_id = :workspaceId AND deleted = FALSE
                        UNION ALL
                        SELECT m.id, m.parent_id, c.path || m.id
                          FROM asset_model m
                          JOIN chain c ON m.id = c.parent_id
                         WHERE m.workspace_id = :workspaceId AND m.deleted = FALSE
                           AND m.id <> ALL (c.path)
                    )
                    SELECT EXISTS (SELECT 1 FROM chain WHERE id = :candidateId)
                    """,
            nativeQuery = true)
    boolean isAncestorOrSelf(
            @Param("candidateId") Long candidateId,
            @Param("startId") Long startId,
            @Param("workspaceId") Long workspaceId);

    /** 工作区级层级变更串行化：事务级 advisory 锁，随事务结束释放；创建带父、改父与删除在写入前调用。 */
    @Query(
            value =
                    """
                    SELECT 1
                    FROM pg_advisory_xact_lock(
                        hashtextextended(concat('asset_model_tree:', cast(:workspaceId as text)), 0))
                    """,
            nativeQuery = true)
    int lockHierarchy(@Param("workspaceId") Long workspaceId);
}
