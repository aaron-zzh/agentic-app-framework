package com.xuejiai.aaf.module.sdoc.doc.service;

import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.common.util.JsonUtils;
import com.xuejiai.aaf.common.util.UuidV7;
import com.xuejiai.aaf.framework.engine.document.DocHeadRow;
import com.xuejiai.aaf.framework.engine.document.DocStore;
import com.xuejiai.aaf.framework.engine.document.DocValidator;
import com.xuejiai.aaf.framework.engine.document.DocVersionWrite;
import com.xuejiai.aaf.framework.engine.document.DocVersionWriter;
import com.xuejiai.aaf.framework.org.OrgContext;
import com.xuejiai.aaf.framework.security.OperatorContext;
import com.xuejiai.aaf.module.sdoc.doc.vo.SdocDocCreateInput;
import com.xuejiai.aaf.module.sdoc.doc.vo.SdocDocSaveInput;
import com.xuejiai.aaf.module.sdoc.doc.vo.SdocTypeVO;

import lombok.RequiredArgsConstructor;

/**
 * 智能文档写入（document-tech.md「接口」与「权限」简化版）：新建、创建副本、保存版本、垃圾箱、彻底删除与每人状态。
 *
 * <p>权限：新建与创建副本的文档为本人私有（PRIVATE，所有者为本人，组织与工作区取当前上下文）；保存、移入垃圾箱、恢复、删除只允许所有者，内置文档一律拒绝。
 * 定义文档（组件、模块、视图、插件、应用）的定义键按类型唯一，用户不能新建或复制。功能权限码在 GraphQL 方法上校验。
 *
 * <p>结构校验：新建与保存时内容层、视图层按类型 schema 校验（{@link DocValidator}）；创建副本照搬源文档当前版本，不再校验。
 *
 * <p>未包含：使用方回调、提案、分享；随后续任务补齐。
 */
@Service
@RequiredArgsConstructor
public class SdocDocWriteService {

    private static final String VISIBILITY_PRIVATE = "PRIVATE";
    private static final String STATUS_ACTIVE = "ACTIVE";
    private static final String STATUS_TRASHED = "TRASHED";
    private static final String AUTHOR_USER = "USER";
    private static final String SOURCE_COPY = "COPY";
    private static final String SOURCE_IMPORT = "IMPORT";
    private static final String SOURCE_AI = "AI";
    private static final String COPY_SUFFIX = "（副本）";

    /** 用户可新建的种类；类型、组件、插件属于定义，只由内置文档提供。 */
    private static final Set<String> USER_KINDS =
            Set.of("document", "template", "space", "knowledge", "annotation");

    /** 版本来源：用户保存时可选的值。 */
    private static final Set<String> SAVE_SOURCES = Set.of("EDIT", "SOURCE", "IMPORT", "TEMPLATE");

    /** 快照中由引擎重写或单独传入的键，不进元数据。 */
    private static final Set<String> IDENTITY_KEYS =
            Set.of("uid", "shortCode", "kind", "typeName", "content", "layouts");

    /** 每人或库中状态，不属于文档本体（部分内置 Markdown 误写在本体里）。 */
    private static final Set<String> STATE_KEYS =
            Set.of("favorite", "inInbox", "trashed", "revision", "updatedAt", "status");

    private static final String BASE62 =
            "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
    private static final int SHORT_CODE_LENGTH = 8;
    private static final int SHORT_CODE_ATTEMPTS = 5;
    private static final int MAX_BATCH = 200;
    private static final SecureRandom RANDOM = new SecureRandom();

    private final SdocDocQuery docQuery;
    private final SdocDocService sdocDocService;
    private final DocStore docStore;
    private final DocValidator docValidator;
    private final DocVersionWriter docVersionWriter;
    private final OperatorContext operatorContext;
    private final NamedParameterJdbcTemplate jdbcTemplate;

    // ---------------------------------------------------------------- 新建与创建副本

    /** 新建本人私有文档（uid 由前端生成）；任一份不合法则整批不写入。 */
    @Transactional
    public List<UUID> create(List<SdocDocCreateInput> inputs) {
        var userId = requireUser();
        if (inputs == null || inputs.isEmpty()) {
            return List.of();
        }
        if (inputs.size() > MAX_BATCH) {
            throw new BusinessException(
                    GlobalErrorCode.BAD_REQUEST, "一次至多新建 " + MAX_BATCH + " 份文档");
        }
        var uids = new ArrayList<UUID>(inputs.size());
        for (var input : inputs) {
            var uid = parseUid(input.uid());
            if (docStore.lockHead(uid).isPresent()) {
                throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "文档 uid 已存在：" + uid);
            }
            var kind = input.kind();
            if (kind == null || !USER_KINDS.contains(kind)) {
                throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "不能新建该种类的文档：" + kind);
            }
            rejectDefinition(kind, input.content());
            var typeName = blankToNull(input.typeName());
            Long typeId = null;
            if (typeName != null) {
                typeId =
                        docStore.findTypeDocId(typeName)
                                .orElseThrow(
                                        () ->
                                                new BusinessException(
                                                        GlobalErrorCode.BAD_REQUEST,
                                                        "类型不存在：" + typeName));
            }
            var derivedFromId = derivedFromIdOf(input.derivedFrom());
            var layouts = layoutsOf(input.layouts());
            validate(sdocDocService.typeByName(typeName), input.content(), layouts);
            docVersionWriter.write(
                    new DocVersionWrite(
                            uid,
                            newShortCode(),
                            kind,
                            typeName,
                            typeId,
                            false,
                            null,
                            VISIBILITY_PRIVATE,
                            OrgContext.getCurrentOrgId(),
                            OrgContext.getCurrentWorkspaceId(),
                            userId,
                            metaOf(input.meta()),
                            input.content(),
                            layouts,
                            sourceOf(input.source(), derivedFromId == null ? "EDIT" : "TEMPLATE"),
                            AUTHOR_USER,
                            userId,
                            derivedFromId,
                            null));
            uids.add(uid);
        }
        return uids;
    }

    /**
     * 创建副本：把一份可读的文档（内置或本人的）复制成本人的私有文档。复制当前版本的元数据、内容层与视图层；包含关系照搬（子文档是引用，不随之复制）；垃圾箱中的文档、定义文档不能复制。
     *
     * @param title 新标题；为空时为「原标题（副本）」
     * @return 新文档 uid
     */
    @Transactional
    public UUID copy(String ref, String title) {
        var userId = requireUser();
        var source = readable(ref);
        if (STATUS_TRASHED.equals(source.status())) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "垃圾箱中的文档不能创建副本，请先恢复");
        }
        var snapshot = snapshotOf(source);
        var content = snapshot.get("content");
        rejectDefinition(source.kind(), content);
        var meta = metaOf(snapshot);
        meta.put(
                "title",
                title == null || title.isBlank() ? source.title() + COPY_SUFFIX : title.trim());
        var uid = UuidV7.next();
        docVersionWriter.write(
                new DocVersionWrite(
                        uid,
                        newShortCode(),
                        source.kind(),
                        source.typeName(),
                        typeIdOf(source.typeUid()),
                        false,
                        null,
                        VISIBILITY_PRIVATE,
                        OrgContext.getCurrentOrgId(),
                        OrgContext.getCurrentWorkspaceId(),
                        userId,
                        meta,
                        content,
                        layoutsOf(snapshot.get("layouts")),
                        SOURCE_COPY,
                        AUTHOR_USER,
                        userId,
                        source.id(),
                        null));
        return uid;
    }

    // ---------------------------------------------------------------- 保存版本

    /**
     * 保存新版本：只允许所有者保存未进垃圾箱的非内置文档；基线版本号须等于当前版本号，否则冲突（409）；同一幂等键重复提交不产生第二个版本。身份（短码、种类、类型）与归属不随保存改变。
     *
     * @return 文档 uid
     */
    @Transactional
    public UUID save(SdocDocSaveInput input) {
        var userId = requireUser();
        var head = owned(List.of(input.ref())).getFirst();
        if (!STATUS_ACTIVE.equals(head.status())) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "垃圾箱中的文档不能保存，请先恢复");
        }
        var lock =
                docStore.lockHead(head.uid())
                        .orElseThrow(
                                () -> new BusinessException(GlobalErrorCode.NOT_FOUND, "文档不存在"));
        var idempotencyKey = blankToNull(input.idempotencyKey());
        if (idempotencyKey != null && versionExists(lock.id(), idempotencyKey)) {
            return head.uid();
        }
        if (input.baseVersionNo() == null || input.baseVersionNo() != lock.maxVersionNo()) {
            throw new BusinessException(
                    409,
                    "文档已有更新的版本（当前第 "
                            + lock.maxVersionNo()
                            + " 版，你基于第 "
                            + input.baseVersionNo()
                            + " 版修改），请刷新后再保存");
        }
        var meta = metaOf(input.meta());
        if (!(meta.get("title") instanceof String title) || title.isBlank()) {
            meta.put("title", head.title() == null ? "" : head.title());
        }
        var layouts = layoutsOf(input.layouts());
        validate(sdocDocService.typeByUid(head.typeUid()), input.content(), layouts);
        docVersionWriter.write(
                new DocVersionWrite(
                        head.uid(),
                        head.shortCode(),
                        head.kind(),
                        head.typeName(),
                        typeIdOf(head.typeUid()),
                        false,
                        null,
                        head.visibility(),
                        head.orgId(),
                        head.workspaceId(),
                        head.ownerId(),
                        meta,
                        input.content(),
                        layouts,
                        sourceOf(input.source(), "EDIT"),
                        AUTHOR_USER,
                        userId,
                        null,
                        idempotencyKey));
        return head.uid();
    }

    // ---------------------------------------------------------------- 导入（服务端任务调用）

    /**
     * 导入组装出的整份文档。
     *
     * @param meta 元数据（可含身份键，写入时去掉）
     * @param content 内容层
     * @param layouts 视图层；没有时为空
     */
    public record ImportDraft(
            Map<String, Object> meta, Object content, Map<String, Object> layouts) {}

    /**
     * 导入写入结果。
     *
     * @param docId 文档内部 id
     * @param uid 文档 uid
     * @param versionNo 写入（或此前已写入）的版本号
     */
    public record ImportWritten(long docId, UUID uid, int versionNo) {}

    /**
     * 导入为新文档（AAF-143）：以当前用户（任务所有者）身份新建本人私有文档，写第 1 版，来源 IMPORT；按类型 schema 校验。
     *
     * <p>幂等：uid 由任务首次执行时生成并记下，重试沿用；该 uid 已存在且其版本带同一幂等键时直接返回该版本，不再写。
     *
     * @param uid 新文档 uid
     * @param typeName 业务类型名
     * @param idempotencyKey 版本幂等键（任务 uid）
     */
    @Transactional
    public ImportWritten createFromImport(
            UUID uid, String typeName, ImportDraft draft, String idempotencyKey) {
        var userId = requireUser();
        var existing = docStore.lockHead(uid);
        if (existing.isPresent()) {
            var docId = existing.get().id();
            return versionNoOf(docId, idempotencyKey)
                    .map(versionNo -> new ImportWritten(docId, uid, versionNo))
                    .orElseThrow(
                            () ->
                                    new BusinessException(
                                            GlobalErrorCode.BAD_REQUEST, "文档 uid 已存在：" + uid));
        }
        var type =
                sdocDocService
                        .typeByName(typeName)
                        .orElseThrow(
                                () ->
                                        new BusinessException(
                                                GlobalErrorCode.BAD_REQUEST, "类型不存在：" + typeName));
        var kind = type.baseKind();
        if (kind == null || !USER_KINDS.contains(kind)) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "不能新建该种类的文档：" + kind);
        }
        rejectDefinition(kind, draft.content());
        var typeId =
                docStore.findTypeDocId(typeName)
                        .orElseThrow(
                                () ->
                                        new BusinessException(
                                                GlobalErrorCode.BAD_REQUEST, "类型不存在：" + typeName));
        var layouts = layoutsOf(draft.layouts());
        validate(Optional.of(type), draft.content(), layouts);
        var result =
                docVersionWriter.write(
                        new DocVersionWrite(
                                uid,
                                newShortCode(),
                                kind,
                                typeName,
                                typeId,
                                false,
                                null,
                                VISIBILITY_PRIVATE,
                                OrgContext.getCurrentOrgId(),
                                OrgContext.getCurrentWorkspaceId(),
                                userId,
                                metaOf(draft.meta()),
                                draft.content(),
                                layouts,
                                SOURCE_IMPORT,
                                AUTHOR_USER,
                                userId,
                                null,
                                idempotencyKey));
        return new ImportWritten(result.docId(), uid, result.versionNo());
    }

    /**
     * 导入追加到已有文档（AAF-143）：锁文档头后读保存时的最新快照，交给 merge 合并，再写新版本（来源
     * IMPORT）。追加只增不改，总以最新版本为基线，不覆盖用户在导入期间的修改。
     *
     * <p>权限与保存相同：只允许所有者追加未进垃圾箱的非内置文档。幂等：已有带同一幂等键的版本时直接返回该版本，不再合并。
     *
     * @param ref 目标文档 uid 或短码
     * @param idempotencyKey 版本幂等键（任务 uid）
     * @param merge 最新快照（含元数据、content、layouts）→ 合并后的整份文档；在锁内调用
     */
    @Transactional
    public ImportWritten appendFromImport(
            String ref, String idempotencyKey, Function<Map<String, Object>, ImportDraft> merge) {
        return mergeLatest(ref, SOURCE_IMPORT, idempotencyKey, merge, "垃圾箱中的文档不能追加导入，请先恢复");
    }

    /**
     * 服务端任务改写已有文档（AAF-144 讲稿、配音、数字人）：与 {@link #appendFromImport} 相同的锁头、读最新快照、合并、校验与写版本，来源 AI。
     *
     * <p>以保存时的最新版本为基线，merge 只改本任务处理的部分；已有带同一幂等键的版本时直接返回该版本。
     *
     * @param ref 目标文档 uid 或短码
     * @param idempotencyKey 版本幂等键（如 {@code media:{任务 uid}}）
     * @param merge 最新快照 → 修改后的整份文档；在锁内调用
     */
    @Transactional
    public ImportWritten mergeFromJob(
            String ref, String idempotencyKey, Function<Map<String, Object>, ImportDraft> merge) {
        return mergeLatest(ref, SOURCE_AI, idempotencyKey, merge, "垃圾箱中的文档不能修改，请先恢复");
    }

    private ImportWritten mergeLatest(
            String ref,
            String source,
            String idempotencyKey,
            Function<Map<String, Object>, ImportDraft> merge,
            String trashedMessage) {
        var userId = requireUser();
        var head = owned(List.of(ref)).getFirst();
        if (!STATUS_ACTIVE.equals(head.status())) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, trashedMessage);
        }
        var lock =
                docStore.lockHead(head.uid())
                        .orElseThrow(
                                () -> new BusinessException(GlobalErrorCode.NOT_FOUND, "文档不存在"));
        var done = versionNoOf(lock.id(), idempotencyKey);
        if (done.isPresent()) {
            return new ImportWritten(lock.id(), head.uid(), done.get());
        }
        var snapshot = new LinkedHashMap<String, Object>();
        docStore.findSnapshotJson(lock.id())
                .map(json -> JsonUtils.parseObject(json, Map.class))
                .ifPresent(
                        map ->
                                ((Map<?, ?>) map)
                                        .forEach(
                                                (key, value) ->
                                                        snapshot.put(String.valueOf(key), value)));
        var draft = merge.apply(snapshot);
        var meta = metaOf(draft.meta());
        if (!(meta.get("title") instanceof String title) || title.isBlank()) {
            meta.put("title", head.title() == null ? "" : head.title());
        }
        var layouts = layoutsOf(draft.layouts());
        validate(sdocDocService.typeByUid(head.typeUid()), draft.content(), layouts);
        var result =
                docVersionWriter.write(
                        new DocVersionWrite(
                                head.uid(),
                                head.shortCode(),
                                head.kind(),
                                head.typeName(),
                                typeIdOf(head.typeUid()),
                                false,
                                null,
                                head.visibility(),
                                head.orgId(),
                                head.workspaceId(),
                                head.ownerId(),
                                meta,
                                draft.content(),
                                layouts,
                                source,
                                AUTHOR_USER,
                                userId,
                                null,
                                idempotencyKey));
        return new ImportWritten(result.docId(), head.uid(), result.versionNo());
    }

    // ---------------------------------------------------------------- 垃圾箱与删除

    /** 移入垃圾箱（已在垃圾箱的不变）；只允许所有者，内置文档拒绝。 */
    @Transactional
    public int trash(List<String> refs) {
        var ids = owned(refs).stream().map(DocHeadRow::id).toList();
        return updateStatus(ids, STATUS_TRASHED, "trashed_time = CURRENT_TIMESTAMP");
    }

    /** 从垃圾箱恢复。 */
    @Transactional
    public int restore(List<String> refs) {
        var ids = owned(refs).stream().map(DocHeadRow::id).toList();
        return updateStatus(ids, STATUS_ACTIVE, "trashed_time = NULL");
    }

    /** 彻底删除：只能删除垃圾箱中的文档（软删除，短码不回收）；同时删去每人状态并让图投影移除节点。 */
    @Transactional
    public int delete(List<String> refs) {
        var heads = owned(refs);
        var notTrashed =
                heads.stream().filter(head -> !STATUS_TRASHED.equals(head.status())).toList();
        if (!notTrashed.isEmpty()) {
            throw new BusinessException(
                    GlobalErrorCode.BAD_REQUEST, "只能彻底删除垃圾箱中的文档：" + notTrashed.getFirst().title());
        }
        var ids = heads.stream().map(DocHeadRow::id).toList();
        var params = auditParams(ids);
        var count =
                jdbcTemplate.update(
                        """
                        UPDATE sdoc_doc
                        SET deleted = TRUE, delete_time = CURRENT_TIMESTAMP, version = version + 1,
                            update_by = :userId, update_by_type = 'USER', update_time = CURRENT_TIMESTAMP
                        WHERE id IN (:ids)
                        """,
                        params);
        jdbcTemplate.update(
                """
                UPDATE sdoc_doc_user SET deleted = TRUE, delete_time = CURRENT_TIMESTAMP
                WHERE doc_id IN (:ids) AND deleted = FALSE
                """,
                params);
        ids.forEach(id -> docStore.insertOutbox(id, null, "graph", "DELETE"));
        return count;
    }

    // ---------------------------------------------------------------- 每人状态

    /** 收藏、收集箱：只改给出的项（为空的不变）；任何可读文档都可以收藏。 */
    @Transactional
    public void setUserState(String ref, Boolean favorite, Boolean inInbox) {
        var userId = requireUser();
        var doc = readable(ref);
        if (favorite == null && inInbox == null) {
            return;
        }
        var params =
                new MapSqlParameterSource()
                        .addValue("docId", doc.id())
                        .addValue("userId", userId)
                        .addValue("favorite", favorite)
                        .addValue("inInbox", inInbox)
                        .addValue("orgId", OrgContext.getCurrentOrgId())
                        .addValue("workspaceId", OrgContext.getCurrentWorkspaceId());
        jdbcTemplate.update(
                """
                INSERT INTO sdoc_doc_user
                    (doc_id, user_id, favorite, in_inbox, org_id, workspace_id, owner_id, create_by, update_by)
                VALUES (:docId, :userId, COALESCE(CAST(:favorite AS BOOLEAN), FALSE),
                        COALESCE(CAST(:inInbox AS BOOLEAN), FALSE), CAST(:orgId AS BIGINT),
                        CAST(:workspaceId AS BIGINT), :userId, :userId, :userId)
                ON CONFLICT (doc_id, user_id) DO UPDATE
                SET favorite = COALESCE(CAST(:favorite AS BOOLEAN), sdoc_doc_user.favorite),
                    in_inbox = COALESCE(CAST(:inInbox AS BOOLEAN), sdoc_doc_user.in_inbox),
                    deleted = FALSE, update_by = :userId, update_time = CURRENT_TIMESTAMP
                """,
                params);
    }

    // ---------------------------------------------------------------- 内部

    private Long requireUser() {
        return operatorContext
                .currentOwnerId()
                .orElseThrow(() -> new BusinessException(GlobalErrorCode.UNAUTHORIZED, "未登录"));
    }

    /** 可读的文档（读取权限见 SdocDocQuery）；不存在或无权读取即 NOT_FOUND。 */
    private SdocDocRow readable(String ref) {
        if (ref == null || ref.isBlank()) {
            throw new BusinessException(GlobalErrorCode.NOT_FOUND, "文档不存在或无权读取");
        }
        return docQuery.findAll(SdocDocQuery.Criteria.byRef(ref.trim())).stream()
                .findFirst()
                .orElseThrow(() -> new BusinessException(GlobalErrorCode.NOT_FOUND, "文档不存在或无权读取"));
    }

    /** 本人所有、可修改的文档头：须可读（组织与工作区范围）、非内置、所有者为本人；任一份不满足即整批拒绝。不存在与无权一律 NOT_FOUND，内置文档 FORBIDDEN。 */
    private List<DocHeadRow> owned(List<String> refs) {
        var userId = requireUser();
        var distinct =
                refs == null
                        ? List.<String>of()
                        : refs.stream()
                                .filter(ref -> ref != null && !ref.isBlank())
                                .map(String::trim)
                                .distinct()
                                .toList();
        if (distinct.isEmpty()) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "没有指定文档");
        }
        if (distinct.size() > MAX_BATCH) {
            throw new BusinessException(
                    GlobalErrorCode.BAD_REQUEST, "一次至多处理 " + MAX_BATCH + " 份文档");
        }
        var readableRows =
                docQuery.findAll(
                        new SdocDocQuery.Criteria(
                                null, distinct, null, null, null, null, null, null, null));
        if (readableRows.size() != distinct.size()) {
            throw new BusinessException(GlobalErrorCode.NOT_FOUND, "部分文档不存在或无权修改");
        }
        var heads =
                docStore.findHeads(readableRows.stream().map(SdocDocRow::uid).toList()).values();
        for (var head : heads) {
            if (head.builtin()) {
                throw new BusinessException(
                        GlobalErrorCode.FORBIDDEN, "内置文档只读：「" + head.title() + "」，可先创建副本");
            }
            if (!userId.equals(head.ownerId())) {
                throw new BusinessException(GlobalErrorCode.NOT_FOUND, "部分文档不存在或无权修改");
            }
        }
        return List.copyOf(heads);
    }

    private int updateStatus(List<Long> ids, String status, String extraSet) {
        var params = auditParams(ids).addValue("status", status);
        var count =
                jdbcTemplate.update(
                        """
                        UPDATE sdoc_doc
                        SET status = :status, %s, version = version + 1,
                            update_by = :userId, update_by_type = 'USER', update_time = CURRENT_TIMESTAMP
                        WHERE id IN (:ids) AND status <> :status
                        """
                                .formatted(extraSet),
                        params);
        // 投影层的节点状态与文档头一致
        jdbcTemplate.update("UPDATE sdoc_node SET status = :status WHERE doc_id IN (:ids)", params);
        return count;
    }

    private MapSqlParameterSource auditParams(List<Long> ids) {
        return new MapSqlParameterSource().addValue("ids", ids).addValue("userId", requireUser());
    }

    private boolean versionExists(long docId, String idempotencyKey) {
        return !jdbcTemplate
                .queryForList(
                        "SELECT 1 FROM sdoc_version WHERE doc_id = :docId AND idempotency_key = :key",
                        new MapSqlParameterSource()
                                .addValue("docId", docId)
                                .addValue("key", idempotencyKey),
                        Integer.class)
                .isEmpty();
    }

    /** 带该幂等键的版本号；没有时为空。 */
    private Optional<Integer> versionNoOf(long docId, String idempotencyKey) {
        if (idempotencyKey == null) {
            return Optional.empty();
        }
        return jdbcTemplate
                .queryForList(
                        "SELECT version_no FROM sdoc_version WHERE doc_id = :docId AND idempotency_key = :key",
                        new MapSqlParameterSource()
                                .addValue("docId", docId)
                                .addValue("key", idempotencyKey),
                        Integer.class)
                .stream()
                .findFirst();
    }

    private Map<?, ?> snapshotOf(SdocDocRow source) {
        var json = docQuery.findSnapshots(List.of(source.id())).get(source.id());
        var snapshot = json == null ? null : JsonUtils.parseObject(json, Map.class);
        if (snapshot == null) {
            throw new BusinessException(GlobalErrorCode.NOT_FOUND, "文档尚无可复制的版本");
        }
        return snapshot;
    }

    /** 定义键按类型唯一，用户不能新建或复制定义文档。 */
    private static void rejectDefinition(String kind, Object content) {
        if (DocVersionWriter.defKey(kind, content) != null) {
            throw new BusinessException(
                    GlobalErrorCode.BAD_REQUEST, "定义文档（组件、模块、视图、插件、应用）的键须唯一，不能新建或复制");
        }
    }

    /** 元数据：去掉身份键与每人状态键，其余原样保留（title、summary、icon、tags、views、defaultView、contains、meta 等）。 */
    private static LinkedHashMap<String, Object> metaOf(Object value) {
        var meta = new LinkedHashMap<String, Object>();
        if (value instanceof Map<?, ?> map) {
            map.forEach(
                    (key, item) -> {
                        if (key instanceof String name
                                && !IDENTITY_KEYS.contains(name)
                                && !STATE_KEYS.contains(name)) {
                            meta.put(name, item);
                        }
                    });
        }
        return meta;
    }

    private static Map<String, Object> layoutsOf(Object value) {
        if (!(value instanceof Map<?, ?> map) || map.isEmpty()) {
            return null;
        }
        var layouts = new LinkedHashMap<String, Object>();
        map.forEach((key, layout) -> layouts.put(String.valueOf(key), layout));
        return layouts;
    }

    /**
     * 按类型 schema 校验内容层与视图层（{@link DocValidator}）；没有类型或类型未声明 schema 的层不校验，不合法抛 BAD_REQUEST 并附字段级问题。
     */
    private void validate(Optional<SdocTypeVO> type, Object content, Object layouts) {
        type.ifPresent(
                resolved ->
                        docValidator.validate(
                                resolved.typeName(),
                                resolved.contentSchema(),
                                resolved.layoutsSchema(),
                                content,
                                layouts));
    }

    /** 业务类型文档 id；类型文档已不在库中时为空。 */
    private Long typeIdOf(Object typeUid) {
        if (typeUid == null) {
            return null;
        }
        return docStore.findHead(typeUid.toString()).map(DocHeadRow::id).orElse(null);
    }

    /** 来源文档（套用模板、导入等）的 id：须可读；为空时无来源。 */
    private Long derivedFromIdOf(String ref) {
        return ref == null || ref.isBlank() ? null : readable(ref).id();
    }

    private static String sourceOf(String source, String fallback) {
        if (source == null || source.isBlank()) {
            return fallback;
        }
        if (!SAVE_SOURCES.contains(source)) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "版本来源不合法：" + source);
        }
        return source;
    }

    private static UUID parseUid(String value) {
        try {
            return UUID.fromString(value);
        } catch (IllegalArgumentException | NullPointerException e) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "uid 不合法：" + value);
        }
    }

    /** 8 位 base62 随机短码；与已有短码冲突时重试（唯一索引兜底）。 */
    private String newShortCode() {
        for (var attempt = 0; attempt < SHORT_CODE_ATTEMPTS; attempt++) {
            var code = new StringBuilder(SHORT_CODE_LENGTH);
            for (var i = 0; i < SHORT_CODE_LENGTH; i++) {
                code.append(BASE62.charAt(RANDOM.nextInt(BASE62.length())));
            }
            if (docStore.findHead(code.toString()).isEmpty()) {
                return code.toString();
            }
        }
        throw new BusinessException(GlobalErrorCode.INTERNAL_SERVER_ERROR, "短码生成失败，请重试");
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}
