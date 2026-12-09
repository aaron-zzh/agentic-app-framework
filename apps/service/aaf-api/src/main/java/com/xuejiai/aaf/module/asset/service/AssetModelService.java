package com.xuejiai.aaf.module.asset.service;

import static com.xuejiai.aaf.common.exception.ExceptionUtil.exception;
import static com.xuejiai.aaf.module.asset.ErrorCodeConstants.ASSET_MODEL_NOT_PARSED;
import static com.xuejiai.aaf.module.asset.ErrorCodeConstants.ASSET_MODEL_PARENT_NOT_FOUND;
import static com.xuejiai.aaf.module.asset.ErrorCodeConstants.ASSET_MODEL_REPLACE_PARSE_FAILED;
import static com.xuejiai.aaf.module.asset.ErrorCodeConstants.ASSET_MODEL_VERSION_CONFLICT;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Supplier;

import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.common.model.SpecificationBuilder;
import com.xuejiai.aaf.framework.crud.BaseCrudService;
import com.xuejiai.aaf.framework.crud.definition.CrudOperation;
import com.xuejiai.aaf.framework.crud.dto.ResourceRefDTO;
import com.xuejiai.aaf.framework.crud.enforcement.AccessMode;
import com.xuejiai.aaf.framework.engine.knowledge.importer.ModelAssetProfile;
import com.xuejiai.aaf.module.asset.AssetModelCrudConfiguration;
import com.xuejiai.aaf.module.asset.domain.AssetModel;
import com.xuejiai.aaf.module.asset.domain.AssetModelFormat;
import com.xuejiai.aaf.module.asset.domain.AssetSceneConfig;
import com.xuejiai.aaf.module.asset.repository.AssetModelRepository;
import com.xuejiai.aaf.module.asset.vo.AssetKnowledgeBindingVO;
import com.xuejiai.aaf.module.asset.vo.AssetModelCreateDTO;
import com.xuejiai.aaf.module.asset.vo.AssetModelFileVO;
import com.xuejiai.aaf.module.asset.vo.AssetModelPageDTO;
import com.xuejiai.aaf.module.asset.vo.AssetModelUpdateDTO;
import com.xuejiai.aaf.module.asset.vo.AssetModelVO;
import com.xuejiai.aaf.module.asset.vo.AssetSyncStatus;
import com.xuejiai.aaf.module.system.file.api.FileReference;
import com.xuejiai.aaf.module.system.file.api.FileStoragePort;

import lombok.RequiredArgsConstructor;
import tools.jackson.databind.JsonNode;

/**
 * 3D 模型资产 CRUD 服务。
 *
 * <p>读取经 BaseCrud 租户管线（WORKSPACE_REQUIRED）。创建、更新与重新解析按两阶段执行（D12）：
 *
 * <ol>
 *   <li>阶段一（无事务）：权限预检、文件校验、父模型预校验、模型解析；不持有数据库连接做解析
 *   <li>阶段二（短事务）：经 BaseCrud 安全管线写入；带乐观锁版本的操作在锁定记录后比对版本，不等返回 409
 * </ol>
 *
 * <p>替换文件解析失败时拒绝本次替换（D11）。层级变更（创建带父、改父、删除）在阶段二取工作区层级锁后重查（D16）。
 * 知识库同步（绑定差集、修订入库、改名、撤回、父模型重入库）在同一短事务内经 {@link AssetKnowledgeSyncService} 执行， 跳过的知识库与父模型内容过期以
 * warnings 随写操作响应返回（D13、D19）。
 */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class AssetModelService
        extends BaseCrudService<
                AssetModel,
                AssetModelVO,
                AssetModelCreateDTO,
                AssetModelUpdateDTO,
                AssetModelPageDTO> {

    private static final String ENTITY_NAME = "3D 模型";
    private static final int NAME_MAX_LENGTH = 200;
    private static final String FILE_REFERENCE_TYPE = "asset_model";
    private static final String FILE_REFERENCE_FIELD = "file";
    private static final String FILE_REFERENCE_PURPOSE = "MASTER";
    private static final String DETAIL_FIELD_SET = "detail";

    private final AssetModelRepository repository;
    private final AssetModelFileService fileService;
    private final AssetModelParser parser;
    private final AssetModelHierarchyService hierarchyService;
    private final AssetKnowledgeSyncService syncService;
    private final FileStoragePort fileStoragePort;
    private final TransactionTemplate transactionTemplate;

    @Override
    protected AssetModelRepository getRepository() {
        return repository;
    }

    // ==================== 创建 ====================

    /**
     * 创建资产：阶段一校验文件、预校验父模型并解析；阶段二经 {@code createEntityWithAccess} 写入。
     *
     * <p>解析失败的资产以 FAILED 保存并带原因（AC-03）。名称为空时取模型名，再缺省取文件名去扩展名。
     */
    @Override
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public AssetModelVO create(AssetModelCreateDTO request) {
        // 解析前先做请求级创建权限与知识库写权限预检，无权请求不付解析成本（AC-10）
        enforce(CrudOperation.CREATE, AccessMode.DEFAULT);
        var file = fileService.resolveModelFile(request.fileId());
        syncService.requireWritable(request.knowledgeBaseIds());
        var mountNode = AssetModel.normalizeMountNode(request.mountNode());
        hierarchyService.validateParent(
                null,
                request.parentId() == null ? null : requireParent(request.parentId()),
                mountNode,
                true);
        var parsed = parser.parse(file.filePath(), file.fileName(), file.format());

        var entity = new AssetModel();
        entity.replaceFile(
                file.fileId(),
                file.filePath(),
                file.fileName(),
                file.format(),
                file.size(),
                file.contentHash());
        applyParseResult(entity, parsed);
        if (hasSceneConfig(request.sceneConfig())) {
            // 管理员提交的配置覆盖在对齐生成的默认配置之上；键须属于本次解析结果
            entity.changeSceneConfig(
                    entity.getSceneConfig()
                            .overlay(
                                    AssetSceneConfig.validated(
                                            request.sceneConfig(), entity.getProfile())));
        }
        entity.setDescription(normalizeDescription(request.description()));
        entity.setTags(normalizeTags(request.tags()));
        entity.setName(resolveName(request.name(), entity));
        return inTransaction(
                () -> {
                    createEntityWithAccess(entity, request, AccessMode.DEFAULT);
                    var warnings =
                            new ArrayList<>(
                                    syncService.bindCreated(entity, request.knowledgeBaseIds()));
                    if (entity.isParsed() && entity.getParentId() != null) {
                        warnings.addAll(syncService.syncParents(List.of(entity.getParentId())));
                    }
                    return withWarnings(toVO(entity), warnings);
                });
    }

    /**
     * 创建写入后：持有文件引用；带父模型时取层级锁、锁内重查后设置父模型。
     *
     * <p>父模型在保存后设置，此时租户字段已由 BaseCrud 写入，可按同工作区校验；随后 flush 使返回的乐观锁版本与库中一致。
     */
    @Override
    protected void afterCreate(AssetModel entity, AssetModelCreateDTO request) {
        fileStoragePort.retain(entity.getFileId(), fileReference(entity));
        if (request.parentId() == null) {
            return;
        }
        hierarchyService.lock(entity.getWorkspaceId());
        var mountNode = AssetModel.normalizeMountNode(request.mountNode());
        var parent = requireParent(request.parentId());
        hierarchyService.validateParent(entity, parent, mountNode, true);
        entity.assignParent(parent.getId(), mountNode);
        repository.flush();
    }

    @Override
    protected AssetModel toEntity(AssetModelCreateDTO request) {
        // 创建需事务外解析，只经 create 的两阶段流程
        throw exception(GlobalErrorCode.CRUD_OPERATION_UNSUPPORTED, ENTITY_NAME, "批量创建");
    }

    // ==================== 更新 ====================

    /**
     * 更新资产：阶段一校验版本、解析替换文件、预校验层级；阶段二以具名 UPDATE 在锁定记录后重新比对版本并写入。
     *
     * <ul>
     *   <li>替换文件的内容哈希与当前相同视为未换文件（AC-12）；不同则解析，失败返回 400 且资产不变（D11）
     *   <li>描述、场景配置中的四组中文名或文件内容变化时派生修订号加一，同一次更新只加一次；动画播放行为与业务属性变化只保存（D31）
     *   <li>场景配置按本次写入后的概要校验；与库中当前值相同视为未提交，替换文件时按新概要对齐：保留仍存在的原名，移除不存在的，按内置词表补齐
     *   <li>parentId、mountNode 按提交值整体生效；只在两者变化时校验，父模型变化时取层级锁（D16、D17）
     * </ul>
     */
    @Override
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public AssetModelVO update(Long id, AssetModelUpdateDTO request) {
        var current = requireEntity(id, CrudOperation.UPDATE, AccessMode.DEFAULT);
        requireVersion(current, request.expectedVersion());
        syncService.requireWritableAdditions(current, request.knowledgeBaseIds());
        var mountNode = AssetModel.normalizeMountNode(request.mountNode());
        validateHierarchyChange(current, request.parentId(), mountNode, false);
        var replacement = prepareReplacement(current, request.fileId());
        var sceneConfig =
                submittedSceneConfig(
                        current,
                        request.sceneConfig(),
                        replacement != null
                                ? replacement.parsed().profile()
                                : current.getProfile());
        var previousFileId = current.getFileId();
        var before = new AtomicReference<Snapshot>();

        var plan =
                new CustomUpdatePlan<AssetModel, AssetModelUpdateDTO, Void, AssetModel>(
                        AssetModelCrudConfiguration.COMMAND_UPDATE,
                        modifiedFields(request),
                        (entity, command) -> {
                            requireVersion(entity, command.expectedVersion());
                            before.set(Snapshot.of(entity));
                            validateHierarchyChange(entity, command.parentId(), mountNode, true);
                        },
                        (entity, command) ->
                                applyUpdate(entity, command, mountNode, replacement, sceneConfig),
                        (entity, command) -> {
                            if (replacement != null) {
                                fileStoragePort.retain(entity.getFileId(), fileReference(entity));
                                fileStoragePort.release(previousFileId, fileReference(entity));
                            }
                            return null;
                        },
                        true,
                        (entity, command, ignored) -> repository.flush(),
                        (entity, command, ignored) -> entity);
        return inTransaction(
                () -> {
                    var entity = executeCustomUpdateCommand(id, request, plan);
                    return synchronize(before.get(), entity, request.knowledgeBaseIds());
                });
    }

    @Override
    protected void updateEntity(AssetModel entity, AssetModelUpdateDTO request) {
        // 更新需事务外解析，只经 update 的两阶段流程
        throw exception(GlobalErrorCode.CRUD_OPERATION_UNSUPPORTED, ENTITY_NAME, "更新");
    }

    // ==================== 重新解析 ====================

    /**
     * 对当前文件重新解析。
     *
     * <ul>
     *   <li>PARSED → PARSED：更新概要、模型名与节点名，场景配置按新概要对齐，修订号加一
     *   <li>FAILED → PARSED：只更新状态、概要与场景配置对齐，修订号不变
     *   <li>→ FAILED：保留原概要、模型名、节点名与修订号，只记失败原因
     * </ul>
     *
     * <p>阶段一读取到的版本在阶段二锁定后比对，期间资产被修改返回 409。修订加一时可写绑定以新修订重新入库； 父模型的组成因此变化时（FAILED → PARSED
     * 或模型名变化）父模型重入库（D19）。
     */
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public AssetModelVO reparse(Long id) {
        var current = requireEntity(id, CrudOperation.UPDATE, AccessMode.DEFAULT);
        var result =
                parser.parse(
                        current.getFilePath(),
                        current.getFileName(),
                        AssetModelFormat.valueOf(current.getFormat()));
        var before = new AtomicReference<Snapshot>();
        var plan =
                new CustomUpdatePlan<AssetModel, ReparseCommand, Void, AssetModel>(
                        AssetModelCrudConfiguration.COMMAND_REPARSE,
                        Set.of("fileId"),
                        (entity, command) -> {
                            requireVersion(entity, command.version());
                            before.set(Snapshot.of(entity));
                        },
                        (entity, command) -> applyReparse(entity, result),
                        (entity, command) -> null,
                        true,
                        (entity, command, ignored) -> repository.flush(),
                        (entity, command, ignored) -> entity);
        return inTransaction(
                () -> {
                    var entity =
                            executeCustomUpdateCommand(
                                    id, new ReparseCommand(id, current.getVersion()), plan);
                    return synchronize(before.get(), entity, null);
                });
    }

    /** 重新解析命令：读取时的乐观锁版本参与授权摘要。 */
    public record ReparseCommand(Long id, Integer version) {}

    // ==================== 重新同步 ====================

    /**
     * 重新同步：修订号加一，可写绑定以新修订重新入库（含已完成与失败的派生文档），不可写绑定跳过并在 warnings 中提示（AC-15、D13）。
     *
     * <p>只允许解析成功的资产；父模型带当前组成重新入库。
     */
    @Transactional
    public AssetModelVO resync(Long id) {
        var plan =
                new CustomUpdatePlan<AssetModel, ResyncCommand, List<String>, AssetModelVO>(
                        AssetModelCrudConfiguration.COMMAND_RESYNC,
                        Set.of("knowledgeBaseIds"),
                        (entity, command) -> {
                            if (!entity.isParsed()) {
                                throw exception(ASSET_MODEL_NOT_PARSED);
                            }
                        },
                        (entity, command) -> {},
                        (entity, command) -> syncService.resync(entity),
                        true,
                        (entity, command, warnings) -> repository.flush(),
                        (entity, command, warnings) -> withWarnings(toVO(entity), warnings));
        return executeCustomUpdateCommand(id, new ResyncCommand(id), plan);
    }

    /** 重新同步命令。 */
    public record ResyncCommand(Long id) {}

    // ==================== 删除 ====================

    /** 删除前取层级锁，存在未删除子模型时拒绝（AC-31）；随后撤回全部派生文档（AC-14，系统执行）。 */
    @Override
    protected void beforeDelete(AssetModel entity) {
        hierarchyService.lock(entity.getWorkspaceId());
        hierarchyService.requireNoChildren(entity);
        syncService.revokeAll(entity);
    }

    /**
     * 软删除后释放文件引用；解析成功的子模型被删除时父模型重入库（AC-32）。
     *
     * <p>release 只删除引用行并在无引用时标记延期删除，不删除存储对象，随删除事务一起提交或回滚。 删除接口不返回记录，父模型内容过期提示不随响应返回，可在父模型同步状态中看到。
     */
    @Override
    protected void afterDelete(AssetModel entity) {
        fileStoragePort.release(entity.getFileId(), fileReference(entity));
        if (entity.isParsed() && entity.getParentId() != null) {
            syncService.syncParents(List.of(entity.getParentId()));
        }
    }

    // ==================== 文件 ====================

    /** 管理后台预览：按 CRUD 读取范围加载资产后打开模型文件。 */
    public AssetModelFileContent openFile(Long id) {
        var entity = requireEntity(id);
        var format = AssetModelFormat.valueOf(entity.getFormat());
        return new AssetModelFileContent(
                fileStoragePort.openByKey(entity.getFilePath()),
                entity.getFileName(),
                format.contentType(),
                entity.getFileSize());
    }

    // ==================== 视图 ====================

    @Override
    protected AssetModelVO toVO(AssetModel entity) {
        return toVOList(List.of(entity), DETAIL_FIELD_SET).getFirst();
    }

    /**
     * 按当前页的 parent_id 集合一次查询父模型，填写 parentName 与 mountNodeValid；按当前页资产的来源键前缀一次查询派生文档，汇总
     * syncStatus。详情另填 knowledgeBaseIds 与 knowledgeBindings。均不逐行查询。
     */
    @Override
    protected List<AssetModelVO> toVOList(List<AssetModel> entities, String fieldSet) {
        Map<Long, AssetModel> parents = hierarchyService.loadParents(entities);
        var bindings = syncService.bindings(entities);
        var detail = DETAIL_FIELD_SET.equals(fieldSet);
        return entities.stream()
                .map(
                        entity ->
                                assemble(
                                        entity,
                                        entity.getParentId() == null
                                                ? null
                                                : parents.get(entity.getParentId()),
                                        bindings.getOrDefault(entity.getStableId(), List.of()),
                                        detail))
                .toList();
    }

    /** 组装视图。warnings 只在写操作响应中由 {@link #withWarnings} 填写，此处留空。 */
    private AssetModelVO assemble(
            AssetModel entity,
            AssetModel parent,
            List<AssetKnowledgeBindingVO> bindings,
            boolean detail) {
        var profile = entity.getProfile();
        var knowledgeBases = detail ? knowledgeBaseRefs(bindings) : null;
        return new AssetModelVO(
                entity.getId(),
                entity.getStableId(),
                entity.getVersion(),
                entity.getName(),
                entity.getDescription(),
                entity.getTags(),
                entity.getFileName(),
                entity.getFormat(),
                entity.getFileSize(),
                entity.getContentHash(),
                detail
                        ? new AssetModelFileVO(
                                entity.getFileId(),
                                entity.getFileName(),
                                entity.getFormat(),
                                entity.getFileSize(),
                                entity.getContentHash())
                        : null,
                profile,
                entity.getSceneConfig(),
                profile == null ? null : profile.parts(),
                profile == null ? null : profile.materials(),
                profile == null ? null : profile.animations(),
                profile == null ? null : profile.bones(),
                entity.getParseStatus(),
                entity.getParseMessage(),
                entity.getDerivedRevision(),
                entity.getParentId(),
                parent == null ? null : parent.getName(),
                detail && entity.getParentId() != null
                        ? new ResourceRefDTO(
                                entity.getParentId(),
                                parent == null ? null : parent.getName(),
                                null)
                        : null,
                entity.getMountNode(),
                AssetModelHierarchyService.mountNodeValid(entity, parent),
                AssetSyncStatus.summarize(bindings).name(),
                knowledgeBases == null
                        ? null
                        : knowledgeBases.stream().map(ResourceRefDTO::id).toList(),
                knowledgeBases,
                detail ? bindings : null,
                null,
                entity.getCreateTime(),
                entity.getUpdateTime());
    }

    /** 绑定知识库的关系字段回显：每个知识库一项，名称取绑定中的知识库名。 */
    private static List<ResourceRefDTO> knowledgeBaseRefs(List<AssetKnowledgeBindingVO> bindings) {
        var refs = new LinkedHashMap<Long, ResourceRefDTO>();
        for (var binding : bindings) {
            refs.putIfAbsent(
                    binding.knowledgeBaseId(),
                    new ResourceRefDTO(
                            binding.knowledgeBaseId(), binding.knowledgeBaseName(), null));
        }
        return List.copyOf(refs.values());
    }

    /** 写操作响应：附带提示（无写权限跳过的知识库、父模型内容过期、解析失败不同步）。 */
    private static AssetModelVO withWarnings(AssetModelVO vo, List<String> warnings) {
        return new AssetModelVO(
                vo.id(),
                vo.stableId(),
                vo.version(),
                vo.name(),
                vo.description(),
                vo.tags(),
                vo.fileName(),
                vo.format(),
                vo.fileSize(),
                vo.contentHash(),
                vo.file(),
                vo.profile(),
                vo.sceneConfig(),
                vo.partCount(),
                vo.materialCount(),
                vo.animationCount(),
                vo.boneCount(),
                vo.parseStatus(),
                vo.parseMessage(),
                vo.derivedRevision(),
                vo.parentId(),
                vo.parentName(),
                vo.parent(),
                vo.mountNode(),
                vo.mountNodeValid(),
                vo.syncStatus(),
                vo.knowledgeBaseIds(),
                vo.knowledgeBases(),
                vo.knowledgeBindings(),
                List.copyOf(warnings),
                vo.createTime(),
                vo.updateTime());
    }

    @Override
    protected Specification<AssetModel> buildSpec(AssetModelPageDTO request) {
        return SpecificationBuilder.<AssetModel>builder()
                .likeIfPresent("name", request.getName())
                .eqIfPresent("format", request.getFormat())
                .eqIfPresent("parseStatus", request.getParseStatus())
                .eqIfPresent("parentId", request.getParentId())
                .build();
    }

    @Override
    protected List<String> optionSearchFields() {
        return List.of("name");
    }

    // ==================== 内部 ====================

    /** 写入前的资产状态，用于判断改名、内容与组成变化。 */
    private record Snapshot(
            Long parentId,
            String mountNode,
            String modelName,
            String name,
            int revision,
            boolean parsed) {

        static Snapshot of(AssetModel entity) {
            return new Snapshot(
                    entity.getParentId(),
                    entity.getMountNode(),
                    entity.getModelName(),
                    entity.getName(),
                    entity.getDerivedRevision(),
                    entity.isParsed());
        }
    }

    /**
     * 更新与重新解析后的知识库同步：资产自身（改名、绑定差集、修订变化重入库）与受影响的直接父模型（D19），提示随响应返回。
     *
     * @param knowledgeBaseIds 完整目标绑定；null 表示不改绑定
     */
    private AssetModelVO synchronize(
            Snapshot before, AssetModel entity, List<Long> knowledgeBaseIds) {
        var warnings =
                new ArrayList<>(
                        syncService.syncUpdated(
                                entity,
                                knowledgeBaseIds,
                                entity.getDerivedRevision() > before.revision(),
                                !Objects.equals(before.name(), entity.getName())));
        warnings.addAll(syncService.syncParents(affectedParents(before, entity)));
        return withWarnings(toVO(entity), warnings);
    }

    /**
     * 组成变化影响的直接父模型（D19）：父模型的组成只含解析成功的直接子模型，按模型名与挂载节点生成。
     *
     * <ul>
     *   <li>改挂：原父模型（原先在其组成中时）与新父模型
     *   <li>父模型不变：子模型变为解析成功，或挂载节点、模型名变化
     *   <li>改名、描述、标签不影响父模型
     * </ul>
     */
    private static Set<Long> affectedParents(Snapshot before, AssetModel after) {
        var parents = new LinkedHashSet<Long>();
        if (!Objects.equals(before.parentId(), after.getParentId())) {
            if (before.parentId() != null && before.parsed()) {
                parents.add(before.parentId());
            }
            if (after.getParentId() != null && after.isParsed()) {
                parents.add(after.getParentId());
            }
        } else if (after.getParentId() != null
                && after.isParsed()
                && (!before.parsed()
                        || !Objects.equals(before.mountNode(), after.getMountNode())
                        || !Objects.equals(before.modelName(), after.getModelName()))) {
            parents.add(after.getParentId());
        }
        return parents;
    }

    /** 替换文件的阶段一结果：已通过校验与解析的新文件。 */
    private record Replacement(ResolvedModelFile file, AssetModelParseResult.Parsed parsed) {}

    /** 解析替换文件；未提交、同一文件或内容哈希相同返回 null，解析失败拒绝本次替换（D11）。 */
    private Replacement prepareReplacement(AssetModel current, Long fileId) {
        if (fileId == null || fileId.equals(current.getFileId())) {
            return null;
        }
        var file = fileService.resolveModelFile(fileId);
        if (file.contentHash().equals(current.getContentHash())) {
            return null;
        }
        return switch (parser.parse(file.filePath(), file.fileName(), file.format())) {
            case AssetModelParseResult.Parsed parsed -> new Replacement(file, parsed);
            case AssetModelParseResult.Failed failed ->
                    throw exception(ASSET_MODEL_REPLACE_PARSE_FAILED, failed.message());
        };
    }

    private void applyUpdate(
            AssetModel entity,
            AssetModelUpdateDTO request,
            String mountNode,
            Replacement replacement,
            AssetSceneConfig sceneConfig) {
        var contentChanged = false;
        if (replacement != null) {
            var file = replacement.file();
            entity.replaceFile(
                    file.fileId(),
                    file.filePath(),
                    file.fileName(),
                    file.format(),
                    file.size(),
                    file.contentHash());
            applyParseResult(entity, replacement.parsed());
            contentChanged = true;
        }
        // 场景配置已在阶段一按本次写入后的概要校验；阶段二版本一致保证概要未变。只有中文名变化计为内容变化（D31）
        if (sceneConfig != null && entity.changeSceneConfig(sceneConfig)) {
            contentChanged = true;
        }
        if (request.description() != null) {
            var description = normalizeDescription(request.description());
            if (!Objects.equals(description, entity.getDescription())) {
                entity.setDescription(description);
                contentChanged = true;
            }
        }
        if (request.tags() != null) {
            entity.setTags(normalizeTags(request.tags()));
        }
        if (request.name() != null) {
            entity.setName(resolveName(request.name(), entity));
        }
        entity.assignParent(request.parentId(), mountNode);
        if (contentChanged) {
            entity.nextRevision();
        }
    }

    private static void applyReparse(AssetModel entity, AssetModelParseResult result) {
        switch (result) {
            case AssetModelParseResult.Parsed parsed -> {
                var wasParsed = entity.isParsed();
                applyParseResult(entity, parsed);
                if (wasParsed) {
                    entity.nextRevision();
                }
            }
            case AssetModelParseResult.Failed failed -> entity.markFailed(failed.message());
        }
    }

    private static void applyParseResult(AssetModel entity, AssetModelParseResult result) {
        switch (result) {
            case AssetModelParseResult.Parsed parsed ->
                    entity.markParsed(parsed.profile(), parsed.modelName(), parsed.nodeNames());
            case AssetModelParseResult.Failed failed -> entity.markFailed(failed.message());
        }
    }

    /**
     * 层级变化校验：父模型与挂载节点都未变化时跳过（D17）。
     *
     * @param locked 阶段二传 true：父模型变化时先取层级锁再重查；阶段一预校验传 false
     */
    private void validateHierarchyChange(
            AssetModel entity, Long parentId, String mountNode, boolean locked) {
        var parentChanged = !Objects.equals(entity.getParentId(), parentId);
        if (!parentChanged && Objects.equals(entity.getMountNode(), mountNode)) {
            return;
        }
        if (parentChanged && locked) {
            hierarchyService.lock(entity.getWorkspaceId());
        }
        var parent = parentId == null ? null : requireParent(parentId);
        hierarchyService.validateParent(entity, parent, mountNode, true);
    }

    /** 按 CRUD 读取范围加载父模型；跨工作区、无权读取或已删除均按不存在处理（AC-26）。 */
    private AssetModel requireParent(Long parentId) {
        if (!isReadable(parentId)) {
            throw exception(ASSET_MODEL_PARENT_NOT_FOUND);
        }
        return repository
                .findById(parentId)
                .filter(parent -> !Boolean.TRUE.equals(parent.getDeleted()))
                .orElseThrow(() -> exception(ASSET_MODEL_PARENT_NOT_FOUND));
    }

    private static void requireVersion(AssetModel entity, Integer expectedVersion) {
        if (expectedVersion == null || !expectedVersion.equals(entity.getVersion())) {
            throw exception(ASSET_MODEL_VERSION_CONFLICT);
        }
    }

    /** 请求是否提交了场景配置：缺省与 JSON null 均视为未提交。 */
    private static boolean hasSceneConfig(JsonNode submitted) {
        return submitted != null && !submitted.isNull();
    }

    /**
     * 更新请求的场景配置（D25）：未提交或与库中当前值相同时返回 null（视为未提交，替换文件时由解析对齐处理），否则按本次写入后的概要校验。
     *
     * @param profile 本次写入后的解析概要（替换文件时为新文件）
     */
    private static AssetSceneConfig submittedSceneConfig(
            AssetModel current, JsonNode submitted, ModelAssetProfile profile) {
        if (!hasSceneConfig(submitted)) {
            return null;
        }
        var parsed = AssetSceneConfig.fromJson(submitted);
        if (parsed.equals(current.getSceneConfig())) {
            return null;
        }
        return parsed.checkedAgainst(profile);
    }

    /** 具名 UPDATE 声明的修改字段：提交的非空字段，parentId、mountNode 按提交值整体生效，总是声明。 */
    private static Set<String> modifiedFields(AssetModelUpdateDTO request) {
        var fields = new LinkedHashSet<>(List.of("expectedVersion", "parentId", "mountNode"));
        if (request.fileId() != null) {
            fields.add("fileId");
        }
        if (request.name() != null) {
            fields.add("name");
        }
        if (request.description() != null) {
            fields.add("description");
        }
        if (request.tags() != null) {
            fields.add("tags");
        }
        if (request.knowledgeBaseIds() != null) {
            fields.add("knowledgeBaseIds");
        }
        if (hasSceneConfig(request.sceneConfig())) {
            fields.add("sceneConfig");
        }
        return Set.copyOf(fields);
    }

    /** 名称为空时取模型名，再缺省取文件名去扩展名；超长截断。 */
    private static String resolveName(String requested, AssetModel entity) {
        var name = requested == null ? "" : requested.strip();
        if (name.isEmpty()) {
            var modelName = entity.getModelName();
            name =
                    modelName != null && !modelName.isBlank()
                            ? modelName
                            : baseName(entity.getFileName());
        }
        return name.length() > NAME_MAX_LENGTH ? name.substring(0, NAME_MAX_LENGTH) : name;
    }

    private static String baseName(String fileName) {
        var dot = fileName.lastIndexOf('.');
        return dot > 0 ? fileName.substring(0, dot) : fileName;
    }

    private static String normalizeDescription(String description) {
        if (description == null) {
            return null;
        }
        var normalized = description.strip();
        return normalized.isEmpty() ? null : normalized;
    }

    private static List<String> normalizeTags(List<String> tags) {
        if (tags == null) {
            return List.of();
        }
        return tags.stream()
                .filter(Objects::nonNull)
                .map(String::strip)
                .filter(tag -> !tag.isEmpty())
                .distinct()
                .toList();
    }

    private static FileReference fileReference(AssetModel entity) {
        return new FileReference(
                FILE_REFERENCE_TYPE, entity.getId(), FILE_REFERENCE_FIELD, FILE_REFERENCE_PURPOSE);
    }

    private <T> T inTransaction(Supplier<T> action) {
        return transactionTemplate.execute(status -> action.get());
    }
}
