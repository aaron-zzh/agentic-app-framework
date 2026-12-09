package com.xuejiai.aaf.module.asset.service;

import static com.xuejiai.aaf.common.exception.ExceptionUtil.exception;
import static com.xuejiai.aaf.module.asset.ErrorCodeConstants.ASSET_MODEL_DERIVED_IN_PROGRESS;
import static com.xuejiai.aaf.module.asset.ErrorCodeConstants.ASSET_MODEL_PARENT_DERIVED_IN_PROGRESS;
import static com.xuejiai.aaf.module.asset.ErrorCodeConstants.ASSET_MODEL_PARENT_VERSION_CONFLICT;

import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.stereotype.Service;

import com.xuejiai.aaf.common.exception.ErrorCode;
import com.xuejiai.aaf.framework.engine.meta.runtime.TaskExecutionInProgressException;
import com.xuejiai.aaf.module.asset.domain.AssetModel;
import com.xuejiai.aaf.module.asset.domain.AssetModelFormat;
import com.xuejiai.aaf.module.asset.repository.AssetModelRepository;
import com.xuejiai.aaf.module.asset.vo.AssetKnowledgeBindingVO;
import com.xuejiai.aaf.module.knowledge.api.KnowledgeDerivedDocumentApi;
import com.xuejiai.aaf.module.knowledge.api.KnowledgeDerivedDocumentApi.DerivedDocumentCommand;
import com.xuejiai.aaf.module.knowledge.api.KnowledgeDerivedDocumentApi.DerivedDocumentView;
import com.xuejiai.aaf.module.knowledge.api.KnowledgeDerivedDocumentApi.DerivedObjectRef;

import lombok.RequiredArgsConstructor;

/**
 * 资产与知识库派生文档的同步编排（AAF-133 D1、D3、D6、D13、D14、D19）。
 *
 * <ul>
 *   <li>绑定即"知识库中存在该资产来源键前缀的派生文档"，不建关系表（D1）
 *   <li>新增绑定与重入库需要写权限；重入库只作用于可写知识库，其余保留旧修订并标记内容过期（D13）
 *   <li>改名只改派生文档标题；解绑与删除系统撤回，均不要求写权限并记审计（D3、D6）
 *   <li>组成变化只重入库直接父模型（D19）
 * </ul>
 *
 * <p>写方法须在资产短事务内调用；派生文档处理中时整体回滚并返回 409（D12）。
 */
@Service
@RequiredArgsConstructor
public class AssetKnowledgeSyncService {

    private static final String REASON_RENAME = "资产改名";
    private static final String REASON_UNBIND = "资产解除知识库绑定";
    private static final String REASON_DELETE = "资产删除";

    private final KnowledgeDerivedDocumentApi derivedDocumentApi;
    private final AssetModelRepository repository;

    /** 资产的派生对象引用。 */
    public static DerivedObjectRef ref(AssetModel asset) {
        return new DerivedObjectRef(
                AssetModelDerivedSource.SOURCE_KEY_PREFIX, asset.getStableId().toString());
    }

    // ==================== 阶段一预检 ====================

    /** 创建预检：对目标知识库全部校验写权限（AC-10），解析前快速失败。 */
    public void requireWritable(Collection<Long> knowledgeBaseIds) {
        var targets = distinct(knowledgeBaseIds);
        if (!targets.isEmpty()) {
            derivedDocumentApi.requireWritable(targets);
        }
    }

    /** 更新预检：只对新增的绑定校验写权限；未提交目标集合时不校验。 */
    public void requireWritableAdditions(AssetModel asset, Collection<Long> knowledgeBaseIds) {
        if (knowledgeBaseIds == null) {
            return;
        }
        var additions = distinct(knowledgeBaseIds);
        additions.removeAll(boundKnowledgeBaseIds(asset));
        requireWritable(additions);
    }

    // ==================== 写入同步 ====================

    /**
     * 新建资产的绑定：解析成功时对每个目标知识库以当前修订建派生文档；解析失败时不同步并给出提示。
     *
     * @return 写操作提示
     */
    public List<String> bindCreated(AssetModel asset, Collection<Long> knowledgeBaseIds) {
        var targets = distinct(knowledgeBaseIds);
        if (targets.isEmpty()) {
            return List.of();
        }
        if (!asset.isParsed()) {
            return List.of(notParsedWarning());
        }
        targets.forEach(knowledgeBaseId -> ensure(asset, knowledgeBaseId));
        return List.of();
    }

    /**
     * 资产更新后的同步：改名 → rename；目标集合差集 → 新增 ensure、移除 revoke；内容变化 → 保留的绑定中可写的以新修订 ensure， 不可写的标记过期（D13）。
     *
     * @param knowledgeBaseIds 完整目标集合；null 表示不改绑定
     * @param contentChanged 本次派生修订号已加一
     * @param nameChanged 资产名称变化
     * @return 写操作提示
     */
    public List<String> syncUpdated(
            AssetModel asset,
            Collection<Long> knowledgeBaseIds,
            boolean contentChanged,
            boolean nameChanged) {
        var assetRef = ref(asset);
        var bindings = derivedDocumentApi.list(assetRef);
        if (nameChanged && !bindings.isEmpty()) {
            derivedDocumentApi.rename(assetRef, asset.getName(), REASON_RENAME);
        }
        var bound = knowledgeBaseIds(bindings);
        var retained = new LinkedHashSet<>(bound);
        var warnings = new ArrayList<String>();
        if (knowledgeBaseIds != null) {
            var targets = distinct(knowledgeBaseIds);
            for (var knowledgeBaseId : bound) {
                if (!targets.contains(knowledgeBaseId)) {
                    revoke(
                            knowledgeBaseId,
                            assetRef,
                            REASON_UNBIND,
                            ASSET_MODEL_DERIVED_IN_PROGRESS);
                    retained.remove(knowledgeBaseId);
                }
            }
            targets.removeAll(bound);
            if (!targets.isEmpty()) {
                if (asset.isParsed()) {
                    targets.forEach(knowledgeBaseId -> ensure(asset, knowledgeBaseId));
                } else {
                    warnings.add(notParsedWarning());
                }
            }
        }
        if (contentChanged && asset.isParsed()) {
            var skipped = reingest(asset, retained, ASSET_MODEL_DERIVED_IN_PROGRESS);
            warnings.addAll(staleWarnings(null, bindings, skipped));
        }
        return List.copyOf(warnings);
    }

    /**
     * 重新同步：修订号加一，可写绑定以新修订重新入库，不可写绑定标记过期（AC-15、D13）。须在资产已加锁的事务内调用。
     *
     * @return 写操作提示
     */
    public List<String> resync(AssetModel asset) {
        var bindings = derivedDocumentApi.list(ref(asset));
        asset.nextRevision();
        var skipped = reingest(asset, knowledgeBaseIds(bindings), ASSET_MODEL_DERIVED_IN_PROGRESS);
        return staleWarnings(null, bindings, skipped);
    }

    /** 删除资产前撤回全部派生文档（AC-14），系统执行，不要求写权限（D6）。 */
    public void revokeAll(AssetModel asset) {
        var assetRef = ref(asset);
        knowledgeBaseIds(derivedDocumentApi.list(assetRef))
                .forEach(
                        knowledgeBaseId ->
                                revoke(
                                        knowledgeBaseId,
                                        assetRef,
                                        REASON_DELETE,
                                        ASSET_MODEL_DERIVED_IN_PROGRESS));
    }

    /**
     * 组成变化后重入库受影响的直接父模型（D19）：每个父模型修订加一一次，可写绑定以新修订 ensure，不可写的标记过期。
     *
     * <p>只处理解析成功且未删除的父模型；父模型被并发修改或其派生文档处理中时整体 409。
     *
     * @return 写操作提示（父模型内容过期）
     */
    public List<String> syncParents(Collection<Long> parentIds) {
        var ids = distinct(parentIds);
        if (ids.isEmpty()) {
            return List.of();
        }
        var warnings = new ArrayList<String>();
        for (var parent : repository.findAllById(ids)) {
            if (Boolean.TRUE.equals(parent.getDeleted()) || !parent.isParsed()) {
                continue;
            }
            var bindings = derivedDocumentApi.list(ref(parent));
            parent.nextRevision();
            try {
                repository.saveAndFlush(parent);
            } catch (OptimisticLockingFailureException conflict) {
                throw exception(ASSET_MODEL_PARENT_VERSION_CONFLICT);
            }
            var skipped =
                    reingest(
                            parent,
                            knowledgeBaseIds(bindings),
                            ASSET_MODEL_PARENT_DERIVED_IN_PROGRESS);
            warnings.addAll(staleWarnings(parent.getName(), bindings, skipped));
        }
        return List.copyOf(warnings);
    }

    // ==================== 读取 ====================

    /**
     * 按页批量取绑定：一次查询当前页全部资产的派生文档；stale 为派生文档修订落后于资产当前修订。
     *
     * @return 按资产 stable_id 索引；无绑定的资产为空列表
     */
    public Map<UUID, List<AssetKnowledgeBindingVO>> bindings(Collection<AssetModel> assets) {
        if (assets.isEmpty()) {
            return Map.of();
        }
        var objectIds = assets.stream().map(asset -> asset.getStableId().toString()).toList();
        var views =
                derivedDocumentApi.listByObjects(
                        AssetModelDerivedSource.SOURCE_KEY_PREFIX, objectIds);
        var result = new LinkedHashMap<UUID, List<AssetKnowledgeBindingVO>>();
        for (var asset : assets) {
            var revision = asset.getDerivedRevision() == null ? 1 : asset.getDerivedRevision();
            result.put(
                    asset.getStableId(),
                    views.getOrDefault(asset.getStableId().toString(), List.of()).stream()
                            .map(view -> toBinding(view, revision))
                            .toList());
        }
        return result;
    }

    // ==================== 内部 ====================

    /** 对可写知识库以资产当前修订 ensure；返回因无写权限跳过的知识库 ID。 */
    private Set<Long> reingest(
            AssetModel asset, Collection<Long> knowledgeBaseIds, ErrorCode inProgress) {
        if (knowledgeBaseIds.isEmpty()) {
            return Set.of();
        }
        var writable = derivedDocumentApi.filterWritable(knowledgeBaseIds);
        var skipped = new LinkedHashSet<Long>();
        for (var knowledgeBaseId : knowledgeBaseIds) {
            if (writable.contains(knowledgeBaseId)) {
                ensure(asset, knowledgeBaseId, inProgress);
            } else {
                skipped.add(knowledgeBaseId);
            }
        }
        return skipped;
    }

    private void ensure(AssetModel asset, Long knowledgeBaseId) {
        ensure(asset, knowledgeBaseId, ASSET_MODEL_DERIVED_IN_PROGRESS);
    }

    private void ensure(AssetModel asset, Long knowledgeBaseId, ErrorCode inProgress) {
        var command =
                new DerivedDocumentCommand(
                        knowledgeBaseId,
                        ref(asset),
                        asset.getDerivedRevision(),
                        asset.getName(),
                        AssetModelFormat.valueOf(asset.getFormat()).extension(),
                        asset.getFileSize());
        try {
            derivedDocumentApi.ensure(command);
        } catch (TaskExecutionInProgressException processing) {
            throw exception(inProgress);
        }
    }

    private void revoke(
            Long knowledgeBaseId, DerivedObjectRef assetRef, String reason, ErrorCode inProgress) {
        try {
            derivedDocumentApi.revoke(knowledgeBaseId, assetRef, reason);
        } catch (TaskExecutionInProgressException processing) {
            throw exception(inProgress);
        }
    }

    private Set<Long> boundKnowledgeBaseIds(AssetModel asset) {
        return knowledgeBaseIds(derivedDocumentApi.list(ref(asset)));
    }

    private static Set<Long> knowledgeBaseIds(List<DerivedDocumentView> views) {
        return views.stream()
                .map(DerivedDocumentView::knowledgeBaseId)
                .collect(Collectors.toCollection(LinkedHashSet::new));
    }

    private static LinkedHashSet<Long> distinct(Collection<Long> ids) {
        var result = new LinkedHashSet<Long>();
        if (ids != null) {
            ids.stream().filter(Objects::nonNull).forEach(result::add);
        }
        return result;
    }

    private static AssetKnowledgeBindingVO toBinding(DerivedDocumentView view, int revision) {
        return new AssetKnowledgeBindingVO(
                view.knowledgeBaseId(),
                view.knowledgeBaseName(),
                view.documentId(),
                view.status(),
                view.errorMessage(),
                view.revision() < revision,
                view.updateTime());
    }

    /**
     * 内容过期提示（D13）。
     *
     * @param parentName 父模型名称；为 null 表示资产自身
     */
    private static List<String> staleWarnings(
            String parentName, List<DerivedDocumentView> bindings, Set<Long> skipped) {
        if (skipped.isEmpty()) {
            return List.of();
        }
        var names =
                bindings.stream()
                        .filter(view -> skipped.contains(view.knowledgeBaseId()))
                        .map(view -> "「" + view.knowledgeBaseName() + "」")
                        .distinct()
                        .collect(Collectors.joining("、"));
        var subject = parentName == null ? "" : "父模型「" + parentName + "」在";
        return List.of(subject + "知识库" + names + "中内容过期：你对这些知识库没有写权限，内容未更新；需由有写权限的用户重新同步");
    }

    private static String notParsedWarning() {
        return "解析失败的资产不会同步到知识库";
    }
}
