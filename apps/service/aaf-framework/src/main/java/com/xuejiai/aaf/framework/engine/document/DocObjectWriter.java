package com.xuejiai.aaf.framework.engine.document;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;

import lombok.RequiredArgsConstructor;

/**
 * 文档 JSON → 版本对象树（document-tech.md「版本对象」）：按对象种类拆分，子项超过 5 个按顺序切成 5 叉分段，规范化后计算哈希，只插入库中没有的对象。
 *
 * <p>拆分规则：
 *
 * <ul>
 *   <li>{@code doc}：body {@code {schemaVersion, uid, shortCode, kind,
 *       typeName}}（文档身份，版本自身即完整文档），子对象依次为 meta、内容层、layouts（无视图层时省略）
 *   <li>{@code meta}：文档元数据（标题、摘要、图标、标签、视图、默认视图、包含、meta）
 *   <li>内容层为单元表形态（{@code {root, units, relations}}）时为 {@code content}：body 为去掉 units、relations
 *       后的其余键，子对象为按单元树先序排列的 {@code unit}，未挂在树上的单元按原顺序排在其后，最后一个为 {@code relations}
 *   <li>其他形态的内容层为一个 {@code json} 对象，body 为整份内容层；没有内容层时为空对象
 *   <li>{@code layouts}：body 为空对象，子对象为各视图（按视图键排序）的 {@code view}；body 为 {@code {key, data}}， 分页视图（含
 *       pages 数组）的 data 不含 pages，各页为 {@code page} 子对象
 * </ul>
 */
@Component
@RequiredArgsConstructor
public class DocObjectWriter {

    /** 单个对象 body 上限 1 MB。 */
    static final int MAX_BODY_BYTES = 1024 * 1024;

    private final JdbcTemplate jdbcTemplate;

    /**
     * 拆分并计算哈希，不访问数据库。
     *
     * @param identity 文档身份（uid、shortCode、kind、typeName），写入根对象 {@code doc} 的 body，使版本自身即完整文档
     */
    public DocObjectTree split(
            String schemaVersion,
            Map<String, Object> identity,
            Map<String, Object> meta,
            Object content,
            Map<String, Object> layouts) {
        var objects = new LinkedHashMap<String, DocObject>();
        var rootChildren = new ArrayList<String>(3);
        rootChildren.add(add(objects, "meta", meta, List.of()));
        rootChildren.add(contentObject(objects, content));
        if (layouts != null && !layouts.isEmpty()) {
            rootChildren.add(layoutsObject(objects, layouts));
        }
        var rootBody = new LinkedHashMap<String, Object>();
        rootBody.put("schemaVersion", schemaVersion);
        rootBody.putAll(identity);
        var root = add(objects, "doc", rootBody, rootChildren);
        return new DocObjectTree(root, objects);
    }

    /** 只插入库中没有的对象；并发写入同一对象由 ON CONFLICT 兜底。 */
    public int persist(DocObjectTree tree) {
        var hashes = List.copyOf(tree.objects().keySet());
        var existing =
                new HashSet<>(
                        jdbcTemplate.queryForList(
                                """
                                SELECT encode(hash, 'hex') FROM sdoc_object
                                WHERE hash = ANY(ARRAY(SELECT decode(x, 'hex') FROM unnest(?::text[]) AS x))
                                """,
                                String.class,
                                textArray(hashes)));
        var fresh =
                tree.objects().values().stream().filter(o -> !existing.contains(o.hash())).toList();
        if (fresh.isEmpty()) {
            return 0;
        }
        jdbcTemplate.batchUpdate(
                """
                INSERT INTO sdoc_object (hash, kind, body, children)
                VALUES (decode(?, 'hex'), ?, ?::jsonb,
                        ARRAY(SELECT decode(x, 'hex') FROM unnest(?::text[]) WITH ORDINALITY AS t(x, n) ORDER BY n))
                ON CONFLICT (hash) DO NOTHING
                """,
                fresh,
                200,
                (ps, object) -> {
                    ps.setString(1, object.hash());
                    ps.setString(2, object.kind());
                    ps.setString(3, object.bodyJson());
                    ps.setString(4, textArray(object.children()));
                });
        return fresh.size();
    }

    @SuppressWarnings("unchecked")
    private String contentObject(Map<String, DocObject> objects, Object content) {
        if (content instanceof Map<?, ?> map
                && map.get("units") instanceof Map<?, ?> units
                && map.get("root") instanceof String root) {
            var unitMap = (Map<String, Object>) units;
            var children = new ArrayList<String>(unitMap.size() + 1);
            var visited = new HashSet<String>();
            preorder(root, unitMap, visited, children, objects);
            unitMap.forEach(
                    (id, unit) -> {
                        if (visited.add(id)) {
                            children.add(add(objects, "unit", unit, List.of()));
                        }
                    });
            var relations = map.get("relations");
            children.add(
                    add(
                            objects,
                            "relations",
                            relations == null ? List.of() : relations,
                            List.of()));
            var body = new LinkedHashMap<String, Object>((Map<String, Object>) map);
            body.remove("units");
            body.remove("relations");
            return add(objects, "content", body, segment(objects, children));
        }
        return add(objects, "json", content == null ? Map.of() : content, List.of());
    }

    /** 单元树先序；按 children 中的单元 ID 递归，防环。 */
    private void preorder(
            String id,
            Map<String, Object> units,
            Set<String> visited,
            List<String> out,
            Map<String, DocObject> objects) {
        var unit = units.get(id);
        if (unit == null || !visited.add(id)) {
            return;
        }
        out.add(add(objects, "unit", unit, List.of()));
        if (unit instanceof Map<?, ?> unitMap && unitMap.get("children") instanceof List<?> kids) {
            for (var kid : kids) {
                if (kid instanceof String kidId) {
                    preorder(kidId, units, visited, out, objects);
                }
            }
        }
    }

    @SuppressWarnings("unchecked")
    private String layoutsObject(Map<String, DocObject> objects, Map<String, Object> layouts) {
        var views = new ArrayList<String>(layouts.size());
        for (var entry : new TreeMap<>(layouts).entrySet()) {
            var key = entry.getKey();
            var view = entry.getValue();
            if (view instanceof Map<?, ?> viewMap
                    && viewMap.get("pages") instanceof List<?> pages) {
                var data = new LinkedHashMap<String, Object>((Map<String, Object>) viewMap);
                data.remove("pages");
                var pageHashes = new ArrayList<String>(pages.size());
                for (var page : pages) {
                    pageHashes.add(add(objects, "page", page, List.of()));
                }
                views.add(add(objects, "view", viewBody(key, data), segment(objects, pageHashes)));
            } else {
                views.add(add(objects, "view", viewBody(key, view), List.of()));
            }
        }
        return add(objects, "layouts", Map.of(), segment(objects, views));
    }

    private Map<String, Object> viewBody(String key, Object data) {
        var body = new LinkedHashMap<String, Object>(2);
        body.put("key", key);
        body.put("data", data);
        return body;
    }

    /** 超过 5 个子项时按顺序每 5 个切一个 segment，逐层向上直到不超过 5 个。 */
    private List<String> segment(Map<String, DocObject> objects, List<String> hashes) {
        var level = hashes;
        while (level.size() > DocObject.MAX_FANOUT) {
            var next =
                    new ArrayList<String>(
                            (level.size() + DocObject.MAX_FANOUT - 1) / DocObject.MAX_FANOUT);
            for (var i = 0; i < level.size(); i += DocObject.MAX_FANOUT) {
                var group = level.subList(i, Math.min(i + DocObject.MAX_FANOUT, level.size()));
                next.add(add(objects, "segment", Map.of(), List.copyOf(group)));
            }
            level = next;
        }
        return level;
    }

    /** 计算哈希并登记对象；同一内容只登记一次。 */
    private String add(
            Map<String, DocObject> objects, String kind, Object body, List<String> children) {
        var envelope = new LinkedHashMap<String, Object>(3);
        envelope.put("kind", kind);
        envelope.put("body", body);
        envelope.put("children", children);
        var hash =
                DocCanonicalJson.hex(
                        DocCanonicalJson.sha256(DocCanonicalJson.canonicalize(envelope)));
        if (!objects.containsKey(hash)) {
            var bodyJson = DocCanonicalJson.canonicalize(body);
            if (bodyJson.getBytes(StandardCharsets.UTF_8).length > MAX_BODY_BYTES) {
                throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "文档对象超过 1 MB 上限：" + kind);
            }
            objects.put(hash, new DocObject(hash, kind, body, bodyJson, List.copyOf(children)));
        }
        return hash;
    }

    /** 十六进制哈希列表 → PostgreSQL text[] 字面量；元素只含 [0-9a-f]，无需转义。 */
    private static String textArray(List<String> hexes) {
        return "{" + String.join(",", hexes) + "}";
    }
}
