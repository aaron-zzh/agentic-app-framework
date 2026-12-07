package com.xuejiai.aaf.module.asset.service;

import static com.xuejiai.aaf.common.exception.ExceptionUtil.exception;
import static com.xuejiai.aaf.module.asset.ErrorCodeConstants.ASSET_MODEL_HAS_CHILDREN;
import static com.xuejiai.aaf.module.asset.ErrorCodeConstants.ASSET_MODEL_MOUNT_NODE_INVALID;
import static com.xuejiai.aaf.module.asset.ErrorCodeConstants.ASSET_MODEL_MOUNT_NODE_PARENT_UNPARSED;
import static com.xuejiai.aaf.module.asset.ErrorCodeConstants.ASSET_MODEL_MOUNT_NODE_WITHOUT_PARENT;
import static com.xuejiai.aaf.module.asset.ErrorCodeConstants.ASSET_MODEL_PARENT_CYCLE;
import static com.xuejiai.aaf.module.asset.ErrorCodeConstants.ASSET_MODEL_PARENT_NOT_FOUND;
import static com.xuejiai.aaf.module.asset.ErrorCodeConstants.ASSET_MODEL_PARENT_SELF;

import java.util.Collection;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;

import com.xuejiai.aaf.module.asset.domain.AssetModel;
import com.xuejiai.aaf.module.asset.repository.AssetModelRepository;

import lombok.RequiredArgsConstructor;

/**
 * 模型父子关系规则（D15～D17）。
 *
 * <p>层级锁与锁内重查只在调用方的短事务内使用；阶段一的预校验复用同一组规则，只用于快速失败。 父模型的可读性（同工作区、CRUD 读取范围）由调用方加载父模型时判断。
 */
@Service
@RequiredArgsConstructor
public class AssetModelHierarchyService {

    private final AssetModelRepository repository;

    /** 取工作区层级锁（事务级 advisory 锁）；创建带父、改父与删除在写入前调用。 */
    public void lock(Long workspaceId) {
        repository.lockHierarchy(Objects.requireNonNull(workspaceId, "workspaceId"));
    }

    /**
     * 校验父模型与挂载节点。
     *
     * @param child 当前资产；创建预校验时为 null（新资产没有子孙，无需自引用与循环检查）
     * @param parent 已按 CRUD 读取范围加载的父模型；为 null 表示完整模型
     * @param mountNode 规范化后的挂载节点
     * @param checkMountNode 仅在父模型或挂载节点本次变化时为 true（D17）
     */
    public void validateParent(
            AssetModel child, AssetModel parent, String mountNode, boolean checkMountNode) {
        if (parent == null) {
            if (mountNode != null) {
                throw exception(ASSET_MODEL_MOUNT_NODE_WITHOUT_PARENT);
            }
            return;
        }
        if (child != null && child.getId() != null) {
            if (Objects.equals(child.getId(), parent.getId())) {
                throw exception(ASSET_MODEL_PARENT_SELF);
            }
            if (!Objects.equals(child.getWorkspaceId(), parent.getWorkspaceId())) {
                throw exception(ASSET_MODEL_PARENT_NOT_FOUND);
            }
            if (repository.isAncestorOrSelf(
                    child.getId(), parent.getId(), parent.getWorkspaceId())) {
                throw exception(ASSET_MODEL_PARENT_CYCLE);
            }
        }
        if (checkMountNode && mountNode != null) {
            requireMountNode(parent, mountNode);
        }
    }

    /** 存在未删除的直接子模型时拒绝删除（AC-31），须在层级锁内调用。 */
    public void requireNoChildren(AssetModel model) {
        var children = repository.countByParentIdAndDeletedFalse(model.getId());
        if (children > 0) {
            throw exception(ASSET_MODEL_HAS_CHILDREN, children);
        }
    }

    /** 批量加载一组资产的父模型，按 ID 索引；已删除的父模型不返回。 */
    public Map<Long, AssetModel> loadParents(Collection<AssetModel> models) {
        var parentIds =
                models.stream()
                        .map(AssetModel::getParentId)
                        .filter(Objects::nonNull)
                        .collect(Collectors.toSet());
        if (parentIds.isEmpty()) {
            return Map.of();
        }
        return repository.findAllById(parentIds).stream()
                .filter(parent -> !Boolean.TRUE.equals(parent.getDeleted()))
                .collect(Collectors.toMap(AssetModel::getId, Function.identity()));
    }

    /** 挂载节点是否属于父模型当前节点名（D17 读时计算）；无挂载节点时为 null。 */
    public static Boolean mountNodeValid(AssetModel child, AssetModel parent) {
        if (child.getMountNode() == null) {
            return null;
        }
        return parent != null && parent.containsNode(child.getMountNode());
    }

    private static void requireMountNode(AssetModel parent, String mountNode) {
        // 父模型从未解析成功时 node_names 为空；曾解析成功后再失败的保留原节点名，仍可校验
        if (parent.getNodeNames() == null || parent.getNodeNames().isEmpty()) {
            throw exception(ASSET_MODEL_MOUNT_NODE_PARENT_UNPARSED);
        }
        if (!parent.containsNode(mountNode)) {
            throw exception(ASSET_MODEL_MOUNT_NODE_INVALID, mountNode, parent.getName());
        }
    }
}
