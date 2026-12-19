package com.xuejiai.aaf.module.sdoc.doc.service;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;

import com.xuejiai.aaf.common.util.JsonUtils;
import com.xuejiai.aaf.framework.engine.document.DocGraphQuery;
import com.xuejiai.aaf.module.sdoc.doc.vo.SdocCompositionNodeVO;
import com.xuejiai.aaf.module.sdoc.doc.vo.SdocDocFilterInput;
import com.xuejiai.aaf.module.sdoc.doc.vo.SdocDocPageVO;
import com.xuejiai.aaf.module.sdoc.doc.vo.SdocDocVO;
import com.xuejiai.aaf.module.sdoc.doc.vo.SdocTypeVO;

import lombok.RequiredArgsConstructor;

/**
 * 智能文档读取：PostgreSQL 取文档头、快照、本人文档状态与一层反查，Neo4j 取组合树后回 PostgreSQL 鉴权并取标题。
 *
 * <p>全部读取经 {@link SdocDocQuery}，读取权限只在那里判定（简化版，完整方案见 document-tech.md「权限」）。
 */
@Service
@RequiredArgsConstructor
public class SdocDocService {

    /** 类型继承链上限，防止 extends 成环或过深。 */
    static final int MAX_TYPE_DEPTH = 8;

    private static final int DEFAULT_PAGE_SIZE = 50;

    private final SdocDocQuery docQuery;
    private final DocGraphQuery docGraphQuery;

    /** 按 uid 或短码读取；不存在、尚无版本或无权读取时为空。只读，打开记录见 {@link #markOpened}。 */
    public Optional<SdocDocVO> find(String ref) {
        if (ref == null || ref.isBlank()) {
            return Optional.empty();
        }
        return docQuery.findAll(SdocDocQuery.Criteria.byRef(ref.trim())).stream()
                .findFirst()
                .map(SdocDocService::toVO);
    }

    /** 记本人打开了这份文档；无权读取时不记，返回 false。 */
    public boolean markOpened(String ref) {
        if (ref == null || ref.isBlank()) {
            return false;
        }
        var row = docQuery.findAll(SdocDocQuery.Criteria.byRef(ref.trim())).stream().findFirst();
        row.ifPresent(found -> docQuery.touchOpened(found.id()));
        return row.isPresent();
    }

    /** 文档列表：按分区、类型（含子类型）、上级文档、标签、uid / 短码批量筛选，条件可组合；按上级文档列时按包含顺序。 */
    public SdocDocPageVO list(SdocDocFilterInput filter, Integer first, Integer offset) {
        var input = filter == null ? new SdocDocFilterInput(null, null, null, null, null) : filter;
        var refs = refsOf(input.refs());
        var criteria =
                new SdocDocQuery.Criteria(
                        null,
                        refs,
                        null,
                        input.section(),
                        blankToNull(input.type()),
                        null,
                        resolveParent(input.parent()),
                        null,
                        blankToNull(input.tag()));
        if (input.parent() != null && !input.parent().isBlank() && criteria.childrenOf() == null) {
            return new SdocDocPageVO(List.of(), 0);
        }
        var page =
                docQuery.find(
                        criteria,
                        first == null ? DEFAULT_PAGE_SIZE : first,
                        offset == null ? 0 : offset);
        return new SdocDocPageVO(
                page.rows().stream().map(SdocDocService::toVO).toList(), page.total());
    }

    /** 整份快照，按批取：GraphQL {@code doc} 字段。 */
    public Map<SdocDocVO, Object> snapshots(List<SdocDocVO> docs) {
        var json = docQuery.findSnapshots(docs.stream().map(SdocDocVO::docId).distinct().toList());
        var result = new LinkedHashMap<SdocDocVO, Object>();
        for (var doc : docs) {
            var text = json.get(doc.docId());
            if (text != null) {
                result.put(doc, JsonUtils.parseObject(text, Object.class));
            }
        }
        return result;
    }

    /** 业务类型，按批取：同一页内相同类型只解析一次。没有类型或类型文档无权读取的文档不出现在结果中。 */
    public Map<SdocDocVO, SdocTypeVO> types(List<SdocDocVO> docs) {
        var typeUids =
                docs.stream()
                        .map(SdocDocVO::typeUid)
                        .filter(Objects::nonNull)
                        .map(UUID::fromString)
                        .collect(Collectors.toCollection(LinkedHashSet::new));
        var result = new LinkedHashMap<SdocDocVO, SdocTypeVO>();
        if (typeUids.isEmpty()) {
            return result;
        }
        var rows = docQuery.findAll(SdocDocQuery.Criteria.byUids(typeUids));
        var contents = contentsOf(rows);
        var resolved = new HashMap<String, SdocTypeVO>();
        for (var row : rows) {
            resolved.put(row.uid().toString(), resolveType(row, contents.get(row.id())));
        }
        for (var doc : docs) {
            var type = doc.typeUid() == null ? null : resolved.get(doc.typeUid());
            if (type != null) {
                result.put(doc, type);
            }
        }
        return result;
    }

    /** 按类型名解析业务类型（含继承来的 schema）；同名多份时内置优先。类型不存在或无权读取时为空。 */
    public Optional<SdocTypeVO> typeByName(String typeName) {
        if (typeName == null || typeName.isBlank()) {
            return Optional.empty();
        }
        return docQuery.findAll(SdocDocQuery.Criteria.typeDefinition(typeName.trim())).stream()
                .min(SdocDocService::builtinFirst)
                .map(this::resolveType);
    }

    /** 按类型文档 uid 解析业务类型（含继承来的 schema）；不存在或无权读取时为空。 */
    public Optional<SdocTypeVO> typeByUid(UUID typeUid) {
        if (typeUid == null) {
            return Optional.empty();
        }
        return docQuery.findAll(SdocDocQuery.Criteria.byUids(Set.of(typeUid))).stream()
                .findFirst()
                .map(this::resolveType);
    }

    private SdocTypeVO resolveType(SdocDocRow head) {
        return resolveType(head, contentsOf(List.of(head)).get(head.id()));
    }

    /** 包含本文档的父文档（完整文档，与 sdocDoc 同形），只返回有权读取的。 */
    public List<SdocDocVO> parents(SdocDocVO doc) {
        return docQuery
                .findAll(SdocDocQuery.Criteria.parentsOf(UUID.fromString(doc.uid())))
                .stream()
                .map(SdocDocService::toVO)
                .toList();
    }

    /** 组合树：Neo4j 给出结构，PostgreSQL 鉴权并补标题与种类；未入库或无权读取的子文档不返回。 */
    public List<SdocCompositionNodeVO> composition(SdocDocVO doc, int depth) {
        var composition = docGraphQuery.composition(UUID.fromString(doc.uid()), depth);
        var uids = new LinkedHashSet<UUID>();
        composition.entries().forEach(entry -> uids.add(entry.uid()));
        var readable =
                uids.isEmpty()
                        ? Map.<UUID, SdocDocRow>of()
                        : docQuery.findAll(SdocDocQuery.Criteria.byUids(uids)).stream()
                                .collect(Collectors.toMap(SdocDocRow::uid, Function.identity()));
        return composition.entries().stream()
                .filter(entry -> readable.containsKey(entry.uid()))
                .map(
                        entry -> {
                            var row = readable.get(entry.uid());
                            return new SdocCompositionNodeVO(
                                    entry.uid().toString(),
                                    entry.parentUid().toString(),
                                    nonNull(row.title()),
                                    row.kind(),
                                    entry.depth(),
                                    entry.order());
                        })
                .toList();
    }

    private SdocTypeVO resolveType(SdocDocRow head, Map<?, ?> headContent) {
        // 自身在前、祖先在后
        var chain = new ArrayList<Map<?, ?>>();
        var lineage = new ArrayList<String>();
        var seen = new HashSet<Long>();
        var current = Optional.of(head);
        Map<?, ?> content = headContent == null ? Map.of() : headContent;
        while (current.isPresent()
                && chain.size() < MAX_TYPE_DEPTH
                && seen.add(current.get().id())) {
            chain.add(content);
            lineage.add(current.get().shortCode());
            current =
                    content.get("extends") instanceof String parent && !parent.isBlank()
                            ? docQuery
                                    .findAll(SdocDocQuery.Criteria.typeDefinition(parent))
                                    .stream()
                                    .min(SdocDocService::builtinFirst)
                            : Optional.empty();
            if (current.isPresent()) {
                content =
                        contentsOf(List.of(current.get()))
                                .getOrDefault(current.get().id(), Map.of());
            }
        }
        return new SdocTypeVO(
                head.uid().toString(),
                head.shortCode(),
                nonNull(head.title()),
                nonNull(asString(chain.getFirst().get("typeName"))),
                nonNull(asString(inherited(chain, "baseKind"))),
                List.copyOf(lineage),
                stringList(inherited(chain, "views")),
                inherited(chain, "contentSchema"),
                inherited(chain, "layoutsSchema"),
                mergedFields(chain));
    }

    /** 同名类型有多份时内置优先、id 小者优先（与入库时按类型名找类型一致）。 */
    private static int builtinFirst(SdocDocRow a, SdocDocRow b) {
        if (a.builtin() != b.builtin()) {
            return a.builtin() ? -1 : 1;
        }
        return Long.compare(a.id(), b.id());
    }

    /** 上级文档的 uid：接受 uid 或短码；不存在或无权读取时为空。 */
    private UUID resolveParent(String parent) {
        if (parent == null || parent.isBlank()) {
            return null;
        }
        return docQuery.findAll(SdocDocQuery.Criteria.byRef(parent.trim())).stream()
                .findFirst()
                .map(SdocDocRow::uid)
                .orElse(null);
    }

    /** 批量取参数：去空白、去重，至多一页上限个。 */
    private static List<String> refsOf(List<String> refs) {
        if (refs == null) {
            return null;
        }
        return refs.stream()
                .filter(Objects::nonNull)
                .map(String::trim)
                .filter(ref -> !ref.isEmpty())
                .distinct()
                .limit(SdocDocQuery.MAX_PAGE_SIZE)
                .toList();
    }

    /** 这些文档快照中的内容层，按内部 id；内容不是对象的不出现。 */
    private Map<Long, Map<?, ?>> contentsOf(List<SdocDocRow> rows) {
        var json = docQuery.findSnapshots(rows.stream().map(SdocDocRow::id).toList());
        var result = new HashMap<Long, Map<?, ?>>();
        json.forEach(
                (id, text) -> {
                    var snapshot = JsonUtils.parseObject(text, Map.class);
                    if (snapshot != null && snapshot.get("content") instanceof Map<?, ?> content) {
                        result.put(id, content);
                    }
                });
        return result;
    }

    /** 沿继承链取第一个声明了该键的值（自身优先）；内置文档入库校验也用它。 */
    static Object inherited(List<Map<?, ?>> chain, String key) {
        return chain.stream()
                .map(content -> content.get(key))
                .filter(Objects::nonNull)
                .findFirst()
                .orElse(null);
    }

    /** 字段按 id 合并：祖先先放，子类型同 id 覆盖，保持首次出现的顺序。 */
    private static List<Object> mergedFields(List<Map<?, ?>> chain) {
        var merged = new LinkedHashMap<Object, Object>();
        for (var i = chain.size() - 1; i >= 0; i--) {
            if (chain.get(i).get("fields") instanceof List<?> fields) {
                for (var field : fields) {
                    var id = field instanceof Map<?, ?> map ? map.get("id") : null;
                    merged.put(id == null ? field : id, field);
                }
            }
        }
        return List.copyOf(merged.values());
    }

    private static SdocDocVO toVO(SdocDocRow row) {
        return new SdocDocVO(
                row.id(),
                row.uid().toString(),
                row.shortCode(),
                row.kind(),
                row.typeUid() == null ? null : row.typeUid().toString(),
                row.typeName(),
                nonNull(row.title()),
                nonNull(row.summary()),
                row.icon(),
                row.tags(),
                row.builtin(),
                row.status(),
                row.versionNo(),
                row.updatedAt() == null ? null : row.updatedAt().toString(),
                row.favorite(),
                row.inInbox(),
                row.owned());
    }

    private static List<String> stringList(Object value) {
        return value instanceof List<?> list
                ? list.stream().filter(String.class::isInstance).map(String.class::cast).toList()
                : List.of();
    }

    private static String asString(Object value) {
        return value instanceof String text ? text : null;
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private static String nonNull(String value) {
        return value == null ? "" : value;
    }
}
