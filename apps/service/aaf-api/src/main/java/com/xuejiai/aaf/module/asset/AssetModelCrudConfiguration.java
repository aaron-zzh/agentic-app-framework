package com.xuejiai.aaf.module.asset;

import static com.xuejiai.aaf.common.exception.ExceptionUtil.exception;

import java.lang.reflect.RecordComponent;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.domain.Sort;

import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.framework.crud.definition.CrudCapabilityDefinition;
import com.xuejiai.aaf.framework.crud.definition.CrudMutationDefinition;
import com.xuejiai.aaf.framework.crud.definition.CrudOperation;
import com.xuejiai.aaf.framework.crud.definition.CrudQueryDefinition;
import com.xuejiai.aaf.framework.crud.definition.CrudResourceDefinition;
import com.xuejiai.aaf.framework.crud.definition.CrudResourceDescriptor;
import com.xuejiai.aaf.framework.crud.definition.CrudResourceTypeContract;
import com.xuejiai.aaf.framework.crud.definition.CrudViewDefinition;
import com.xuejiai.aaf.framework.crud.definition.PersonalScope;
import com.xuejiai.aaf.framework.crud.definition.ResourceKey;
import com.xuejiai.aaf.framework.crud.definition.TenantScope;
import com.xuejiai.aaf.framework.crud.filter.CrudFilter;
import com.xuejiai.aaf.framework.crud.filter.CrudFilterField;
import com.xuejiai.aaf.framework.crud.filter.CrudFilterOperator;
import com.xuejiai.aaf.framework.crud.filter.CrudFilterSchema;
import com.xuejiai.aaf.framework.crud.filter.DateTimeFilterVariable;
import com.xuejiai.aaf.framework.crud.resource.CrudResourceDefinitionProvider;
import com.xuejiai.aaf.framework.crud.resource.CrudResourceDefinitions;
import com.xuejiai.aaf.module.asset.controller.AssetModelController;
import com.xuejiai.aaf.module.asset.domain.AssetModel;
import com.xuejiai.aaf.module.asset.domain.AssetModelFormat;
import com.xuejiai.aaf.module.asset.domain.AssetParseStatus;
import com.xuejiai.aaf.module.asset.vo.AssetModelUpdateDTO;

/**
 * 3D 模型资产 CRUD 资源注册。
 *
 * <p>租户范围 WORKSPACE_REQUIRED：读写只在当前工作区内，跨工作区不可见；创建时由 BaseCrud 写入 org_id 与 workspace_id。
 * 批量删除、归档、恢复、导入导出与聚合不开放：删除需在层级锁内检查子模型。
 */
@Configuration(proxyBeanMethods = false)
public class AssetModelCrudConfiguration {

    public static final ResourceKey KEY = ResourceKey.of("asset.asset-model");
    public static final String BASE_PATH = "/api/asset/models";
    public static final String PERMISSION_PREFIX = "asset:model";

    /**
     * 两阶段更新：事务外解析后在短事务内以具名 UPDATE 写入，字段与更新 DTO 一致。
     *
     * <p>标准 PUT 由服务改走此命令，以便把阶段一的解析结果带入同一授权管线。
     */
    public static final String COMMAND_UPDATE = "ASSET_MODEL_UPDATE";

    /** 重新解析当前文件；逻辑上修改由文件派生的解析结果，按 fileId 字段授权。 */
    public static final String COMMAND_REPARSE = "ASSET_MODEL_REPARSE";

    /** 重新同步：以新修订重新入库已绑定的知识库；按 knowledgeBaseIds 字段授权。 */
    public static final String COMMAND_RESYNC = "ASSET_MODEL_RESYNC";

    private static final CrudResourceTypeContract<AssetModel> TYPES =
            CrudResourceTypeContract.fromCrudController(
                    AssetModelController.class, AssetModel.class);

    private static final CrudViewDefinition VIEW =
            CrudViewDefinition.forTypes(TYPES)
                    .withFieldSet(
                            "list",
                            Set.of(
                                    "id",
                                    "version",
                                    "name",
                                    "format",
                                    "fileSize",
                                    "parseStatus",
                                    "partCount",
                                    "materialCount",
                                    "animationCount",
                                    "boneCount",
                                    "parentId",
                                    "parentName",
                                    "mountNode",
                                    "mountNodeValid",
                                    "syncStatus",
                                    "updateTime"))
                    .withFieldSet("picker", Set.of("id", "name", "parseStatus"));

    public static final CrudResourceDefinition<AssetModel> DEFINITION =
            CrudResourceDefinition.standard(
                    KEY,
                    TYPES,
                    new CrudResourceDescriptor("3D 模型", BASE_PATH, PERMISSION_PREFIX),
                    CrudCapabilityDefinition.forTypes(TYPES)
                            .without(
                                    CrudOperation.DELETE_BATCH,
                                    CrudOperation.ARCHIVE,
                                    CrudOperation.RESTORE,
                                    CrudOperation.IMPORT,
                                    CrudOperation.EXPORT,
                                    CrudOperation.GROUP),
                    new CrudQueryDefinition<>(
                            CrudFilterSchema.of(
                                    CrudFilterField.text("name"),
                                    CrudFilterField.enumValues(
                                            "format", names(AssetModelFormat.values())),
                                    CrudFilterField.enumValues(
                                            "parseStatus", names(AssetParseStatus.values())),
                                    parentIdFilter(),
                                    CrudFilterField.localDateTime(
                                            "updateTime", DateTimeFilterVariable.values())),
                            Set.of("id", "name", "fileSize", "createTime", "updateTime"),
                            Sort.by("updateTime").descending()),
                    CrudMutationDefinition.forTypes(TYPES)
                            .withCustomUpdateCommands(
                                    Map.of(
                                            COMMAND_UPDATE,
                                            updateFields(),
                                            COMMAND_REPARSE,
                                            Set.of("fileId"),
                                            COMMAND_RESYNC,
                                            Set.of("knowledgeBaseIds"))),
                    VIEW,
                    TenantScope.WORKSPACE_REQUIRED,
                    PersonalScope.none());

    @Bean
    CrudResourceDefinitionProvider<?> assetModelResource() {
        return CrudResourceDefinitions.bindCrud(DEFINITION, AssetModelController.class);
    }

    /** 父模型筛选：等于（子模型列表、按父模型筛选）与为空（"完整模型"快速筛选）。 */
    private static CrudFilterField<AssetModel> parentIdFilter() {
        return new CrudFilterField<>(
                "parentId",
                (builder, filter, context) -> {
                    switch (filter.operator()) {
                        case EQ -> builder.eqIfPresent("parentId", singleId(filter));
                        case IS_NULL -> {
                            if (!filter.values().isEmpty()) {
                                throw exception(GlobalErrorCode.BAD_REQUEST);
                            }
                            builder.isNull("parentId");
                        }
                        default -> throw exception(GlobalErrorCode.BAD_REQUEST);
                    }
                },
                List.of(CrudFilterOperator.EQ, CrudFilterOperator.IS_NULL),
                List.of());
    }

    private static Long singleId(CrudFilter filter) {
        if (filter.values().size() != 1) {
            throw exception(GlobalErrorCode.BAD_REQUEST);
        }
        try {
            return Long.valueOf(filter.values().getFirst().trim());
        } catch (NumberFormatException e) {
            throw exception(GlobalErrorCode.BAD_REQUEST);
        }
    }

    private static Set<String> updateFields() {
        return Arrays.stream(AssetModelUpdateDTO.class.getRecordComponents())
                .map(RecordComponent::getName)
                .collect(Collectors.toUnmodifiableSet());
    }

    private static Set<String> names(Enum<?>[] values) {
        return Arrays.stream(values).map(Enum::name).collect(Collectors.toUnmodifiableSet());
    }
}
