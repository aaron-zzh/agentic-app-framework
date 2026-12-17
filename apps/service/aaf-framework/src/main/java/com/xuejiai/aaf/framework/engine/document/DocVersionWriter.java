package com.xuejiai.aaf.framework.engine.document;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.common.util.JsonUtils;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/**
 * 写入一个新版本（document-tech.md「版本保存」的引擎部分，本步最小实现）：同一 PostgreSQL 事务内完成对象树、版本、当前指针、contains
 * 关系与包含校验、同步投影（快照、文档节点、关系）、投影进度与 graph outbox。
 *
 * <p>未包含：鉴权、基线冲突、幂等键、结构校验（DocValidator）、单元行与字段索引投影、使用方回调、提案，随 saveSdocVersion 任务补齐。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class DocVersionWriter {

    /** 文档 JSON 格式版本。 */
    public static final String SCHEMA_VERSION = "1";

    static final String PROJECTOR_SNAPSHOT = "snapshot";
    static final String PROJECTOR_NODE = "node";
    static final String PROJECTOR_LINK = "link";
    static final String PROJECTOR_GRAPH = "graph";

    /** 定义文档：按内容取定义键（content.key 或 content.app.key）的种类。 */
    private static final Set<String> DEFINITION_KINDS = Set.of("widget", "plugin", "template");

    private final DocStore store;
    private final DocObjectWriter objectWriter;
    private final DocLinkExtractor linkExtractor;

    @Transactional
    public DocWriteResult write(DocVersionWrite cmd) {
        var lock = store.lockHead(cmd.uid());
        var created = lock.isEmpty();
        long docId;
        int versionNo;
        Long parentVersionId;
        if (created) {
            docId = store.insertHead(cmd);
            versionNo = 1;
            parentVersionId = null;
        } else {
            var head = lock.get();
            if (!head.kind().equals(cmd.kind())) {
                throw new BusinessException(
                        GlobalErrorCode.BAD_REQUEST,
                        "文档种类创建后不可变：" + cmd.uid() + " " + head.kind() + " → " + cmd.kind());
            }
            docId = head.id();
            versionNo = head.maxVersionNo() + 1;
            parentVersionId = head.headVersionId();
        }
        // 「类型的类型」：它定义的类型名就是自己的 typeName，类型即自身，入库前还没有 id 可查，在此以自身 id 回填
        if (cmd.typeId() == null && definesOwnType(cmd)) {
            cmd = cmd.withTypeId(docId);
        }

        var tree =
                objectWriter.split(
                        SCHEMA_VERSION, identity(cmd), cmd.meta(), cmd.content(), cmd.layouts());
        var newObjects = objectWriter.persist(tree);
        var versionId =
                store.insertVersion(
                        docId, versionNo, parentVersionId, tree.rootHash(), SCHEMA_VERSION, cmd);
        store.moveHead(docId, versionId, cmd);

        var links = linkExtractor.extractContains(cmd.uid(), cmd.meta().get("contains"));
        store.replaceContainsLinks(docId, links, cmd.workspaceId());
        linkExtractor.checkContainment(docId);

        store.upsertSnapshot(docId, versionId, JsonUtils.toJsonString(snapshot(cmd)));
        store.upsertDocNode(docId, versionId, nodeRow(cmd));
        for (var projector : List.of(PROJECTOR_SNAPSHOT, PROJECTOR_NODE, PROJECTOR_LINK)) {
            store.upsertProjectionState(docId, projector, versionId);
        }
        store.insertOutbox(docId, versionId, PROJECTOR_GRAPH, "UPSERT");

        log.debug(
                "文档版本已写入 uid={} versionNo={} 新对象={}/{}",
                cmd.uid(),
                versionNo,
                newObjects,
                tree.objects().size());
        return new DocWriteResult(docId, versionId, versionNo, created, newObjects);
    }

    /** 是否为「类型的类型」：类型文档，且它定义的类型名就是自己的 typeName。 */
    private static boolean definesOwnType(DocVersionWrite cmd) {
        return "type".equals(cmd.kind())
                && cmd.typeName() != null
                && cmd.content() instanceof Map<?, ?> content
                && cmd.typeName().equals(content.get("typeName"));
    }

    /** 文档身份：随版本保存（根对象）并放在快照最前；创建后不变，与 sdoc_doc 的同名列一致。 */
    private static Map<String, Object> identity(DocVersionWrite cmd) {
        var identity = new LinkedHashMap<String, Object>();
        identity.put("uid", cmd.uid().toString());
        identity.put("shortCode", cmd.shortCode());
        identity.put("kind", cmd.kind());
        if (cmd.typeName() != null) {
            identity.put("typeName", cmd.typeName());
        }
        return identity;
    }

    /** 整份文档 JSON：身份字段在前，随后为元数据、content、layouts。 */
    private Map<String, Object> snapshot(DocVersionWrite cmd) {
        var doc = new LinkedHashMap<String, Object>(identity(cmd));
        doc.putAll(cmd.meta());
        doc.put("content", cmd.content() == null ? Map.of() : cmd.content());
        if (cmd.layouts() != null && !cmd.layouts().isEmpty()) {
            doc.put("layouts", cmd.layouts());
        }
        return doc;
    }

    private DocStore.DocNodeRow nodeRow(DocVersionWrite cmd) {
        var meta = cmd.meta();
        return new DocStore.DocNodeRow(
                cmd.kind(),
                cmd.typeId(),
                defKey(cmd.kind(), cmd.content()),
                text(meta.get("title")),
                text(meta.get("summary")),
                text(meta.get("icon")),
                tags(meta.get("tags")),
                JsonUtils.toJsonString(fields(meta.get("meta"))),
                cmd.visibility(),
                cmd.builtin(),
                cmd.orgId(),
                cmd.workspaceId(),
                cmd.ownerId());
    }

    /** 组件、模块、视图、插件取 content.key；应用取 content.app.key。定义键按类型唯一，复制前据此拒绝定义文档。 */
    public static String defKey(String kind, Object content) {
        if (!DEFINITION_KINDS.contains(kind) || !(content instanceof Map<?, ?> map)) {
            return null;
        }
        if (map.get("key") instanceof String key && !key.isBlank()) {
            return key;
        }
        if (map.get("app") instanceof Map<?, ?> app
                && app.get("key") instanceof String key
                && !key.isBlank()) {
            return key;
        }
        return null;
    }

    /** 文档字段值：meta.fields（对象），没有时为空对象。 */
    private static Object fields(Object docMeta) {
        if (docMeta instanceof Map<?, ?> map && map.get("fields") instanceof Map<?, ?> fields) {
            return fields;
        }
        return Map.of();
    }

    private static List<String> tags(Object value) {
        if (!(value instanceof List<?> list)) {
            return List.of();
        }
        return list.stream().filter(item -> item != null).map(String::valueOf).toList();
    }

    private static String text(Object value) {
        return value == null ? null : String.valueOf(value);
    }
}
