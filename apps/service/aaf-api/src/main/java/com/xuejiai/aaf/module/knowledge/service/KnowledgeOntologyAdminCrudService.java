package com.xuejiai.aaf.module.knowledge.service;

import static com.xuejiai.aaf.common.exception.ExceptionUtil.exception;

import java.util.List;

import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.transaction.annotation.Transactional;

import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.common.model.BaseEntity;
import com.xuejiai.aaf.common.model.PageParam;
import com.xuejiai.aaf.common.model.PageResult;
import com.xuejiai.aaf.framework.crud.BaseCrudService;
import com.xuejiai.aaf.framework.crud.definition.CrudOperation;
import com.xuejiai.aaf.framework.crud.dto.ResourceRefDTO;
import com.xuejiai.aaf.framework.crud.enforcement.AccessMode;
import com.xuejiai.aaf.framework.crud.filter.CrudFilter;
import com.xuejiai.aaf.framework.security.OperatorContext;

/**
 * 本体后台资源的公共读取入口。
 *
 * <p>本体资源（含实体、事实只读列表）只服务管理后台，读取与选择器一律走 {@link AccessMode#ADMIN_MAINTENANCE}：要求 {@code
 * system:knowledge-base:read} 与知识库维护模式权限，保留与知识库一致的租户范围。资源未声明个人范围，若按 DEFAULT
 * 读取会让同组织普通成员看到他人私有知识库的本体，因此不提供 DEFAULT 读取路径。写动作另需知识库对象级 UPDATE 授权，见 {@link
 * #requireActionTarget(Long)}。
 */
@Transactional(readOnly = true)
public abstract class KnowledgeOntologyAdminCrudService<E extends BaseEntity, V, C, U>
        extends BaseCrudService<E, V, C, U, PageParam> {

    private final KnowledgeBaseService knowledgeBaseService;
    private final OperatorContext operatorContext;

    protected KnowledgeOntologyAdminCrudService(
            KnowledgeBaseService knowledgeBaseService, OperatorContext operatorContext) {
        this.knowledgeBaseService = knowledgeBaseService;
        this.operatorContext = operatorContext;
    }

    @Override
    public PageResult<V> page(PageParam request) {
        return pageWithAccess(request, AccessMode.ADMIN_MAINTENANCE);
    }

    @Override
    public PageResult<V> queryWindow(PageParam request, String fieldSet, List<CrudFilter> filters) {
        return queryWindowWithAccess(request, fieldSet, filters, AccessMode.ADMIN_MAINTENANCE);
    }

    @Override
    public V getById(Long id) {
        return getByIdWithAccess(id, "detail", CrudOperation.GET, AccessMode.ADMIN_MAINTENANCE);
    }

    @Override
    public V getById(Long id, String queryToken, String fieldSet) {
        return getByIdWithAccess(
                id, queryToken, fieldSet, CrudOperation.GET, AccessMode.ADMIN_MAINTENANCE);
    }

    /** 选择器同样只走维护模式，供后台关系筛选使用。 */
    @Override
    public List<ResourceRefDTO> options(String keyword, Integer limit) {
        return optionsWithAccess(keyword, limit, AccessMode.ADMIN_MAINTENANCE);
    }

    /**
     * 只列指定知识库的选择器选项（实体类型、关系类型按筛选栏/表单的知识库联动）。
     *
     * <p>知识库引用为 Long id 或 stable_id；先按维护模式校验选项权限，再校验知识库可读，无权或不存在返回空。排序与资源默认排序一致（id 倒序）。
     */
    public List<ResourceRefDTO> options(String keyword, Integer limit, String knowledgeBaseRef) {
        var decision = enforce(CrudOperation.OPTIONS, AccessMode.ADMIN_MAINTENANCE);
        var knowledgeBaseId = knowledgeBaseService.findOntologyReadableId(knowledgeBaseRef);
        if (knowledgeBaseId.isEmpty()) {
            return List.of();
        }
        var safeLimit = limit == null ? 20 : Math.max(1, Math.min(limit, 100));
        Specification<E> inKnowledgeBase =
                (root, query, cb) -> cb.equal(root.get("knowledgeBaseId"), knowledgeBaseId.get());
        return getRepository()
                .findAll(
                        Specification.allOf(
                                decision.scopeSpecification(),
                                buildOptionSpec(keyword),
                                inKnowledgeBase),
                        PageRequest.of(0, safeLimit, Sort.by("id").descending()))
                .getContent()
                .stream()
                .map(this::toOption)
                .toList();
    }

    /** 本体类型选项文案：中文名（编码），如“包含（CONTAINS）”；无中文名时只显示编码。 */
    protected static String typeOptionLabel(String displayName, String code) {
        if (displayName == null || displayName.isBlank()) {
            return code;
        }
        return "%s（%s）".formatted(displayName, code);
    }

    @Override
    protected E toEntity(C createDTO) {
        throw exception(GlobalErrorCode.CRUD_READONLY_CREATE_UNSUPPORTED);
    }

    @Override
    protected void updateEntity(E entity, U updateDTO) {
        throw exception(GlobalErrorCode.CRUD_READONLY_UPDATE_UNSUPPORTED);
    }

    /** 动作入口：按维护模式读取记录（租户范围与对象级读授权），再校验当前用户可维护其所属知识库。 */
    protected final E requireActionTarget(Long id) {
        var entity = requireEntity(id, CrudOperation.GET, AccessMode.ADMIN_MAINTENANCE);
        requireKnowledgeBaseMaintainable(knowledgeBaseIdOf(entity));
        return entity;
    }

    /** 知识库对象级授权：system:knowledge-base:update + 维护模式 + 知识库租户范围与对象级策略。 */
    protected final void requireKnowledgeBaseMaintainable(Long knowledgeBaseId) {
        if (knowledgeBaseId == null) {
            throw exception(GlobalErrorCode.FORBIDDEN);
        }
        knowledgeBaseService.requireOntologyMaintainable(knowledgeBaseId);
    }

    protected final Long currentUserId() {
        return operatorContext
                .currentOwnerId()
                .orElseThrow(() -> exception(GlobalErrorCode.UNAUTHORIZED));
    }

    /** 记录所属知识库 ID。 */
    protected abstract Long knowledgeBaseIdOf(E entity);

    @Override
    protected List<String> optionSearchFields() {
        return List.of("code", "displayName");
    }
}
