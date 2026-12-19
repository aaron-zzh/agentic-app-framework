package com.xuejiai.aaf.framework.engine.document;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Component;

import com.xuejiai.aaf.common.util.JsonUtils;

import lombok.RequiredArgsConstructor;

/**
 * 版本对象树 → 文档 JSON（document-tech.md「组件」中的 DocAssembler），{@link DocObjectWriter}
 * 拆分的逆过程：读历史版本时用，当前版本读快照不走这里。
 *
 * <p>拼出的文档与快照同形：身份字段（去掉 schemaVersion）、元数据、content、layouts（有视图层时）。分段对象 {@code segment}
 * 展开为原顺序；单元表形态的内容层按单元的 {@code id} 还原 {@code units}，单元顺序为单元树先序；分页视图的各页还原为 {@code pages}。对象键的顺序以
 * JSONB 存储为准，与写入时可能不同。
 *
 * <p>已知差异：分页视图的 {@code pages} 为空数组时拆分后不留痕迹，拼回后没有 {@code pages} 键。
 */
@Component
@RequiredArgsConstructor
public class DocAssembler {

    private final DocStore store;

    /** 按根对象哈希拼装整份文档；对象缺失（库损坏）时抛 IllegalStateException。 */
    public Map<String, Object> assemble(String rootHash) {
        var objects = store.findObjectTree(rootHash);
        var root = require(objects, rootHash, "doc");
        var doc = new LinkedHashMap<String, Object>(mapOf(body(root)));
        doc.remove("schemaVersion");
        var children = root.children();
        if (children.size() < 2) {
            throw new IllegalStateException("版本根对象缺少元数据或内容层：" + rootHash);
        }
        doc.putAll(mapOf(body(require(objects, children.get(0), "meta"))));
        doc.put("content", content(objects, require(objects, children.get(1), null)));
        if (children.size() > 2) {
            doc.put("layouts", layouts(objects, require(objects, children.get(2), "layouts")));
        }
        return doc;
    }

    private Object content(Map<String, DocStoredObject> objects, DocStoredObject object) {
        if ("json".equals(object.kind())) {
            return body(object);
        }
        if (!"content".equals(object.kind())) {
            throw new IllegalStateException("内容层对象种类不对：" + object.kind());
        }
        var content = new LinkedHashMap<String, Object>(mapOf(body(object)));
        var units = new LinkedHashMap<String, Object>();
        Object relations = List.of();
        for (var child : flatten(objects, object.children())) {
            switch (child.kind()) {
                case "unit" -> {
                    var unit = body(child);
                    if (unit instanceof Map<?, ?> map && map.get("id") instanceof String id) {
                        units.put(id, unit);
                    }
                }
                case "relations" -> relations = body(child);
                default -> throw new IllegalStateException("内容层子对象种类不对：" + child.kind());
            }
        }
        content.put("units", units);
        content.put("relations", relations);
        return content;
    }

    private Map<String, Object> layouts(
            Map<String, DocStoredObject> objects, DocStoredObject object) {
        var layouts = new LinkedHashMap<String, Object>();
        for (var view : flatten(objects, object.children())) {
            var body = mapOf(body(view));
            if (!(body.get("key") instanceof String key)) {
                throw new IllegalStateException("视图对象缺少 key：" + view.hash());
            }
            var data = body.get("data");
            if (!view.children().isEmpty()) {
                var paged = new LinkedHashMap<String, Object>(mapOf(data));
                var pages = new ArrayList<Object>();
                for (var page : flatten(objects, view.children())) {
                    pages.add(body(page));
                }
                paged.put("pages", pages);
                data = paged;
            }
            layouts.put(key, data);
        }
        return layouts;
    }

    /** 展开分段：segment 换成它的子对象（可多层），其余原样，保持顺序。 */
    private List<DocStoredObject> flatten(
            Map<String, DocStoredObject> objects, List<String> hashes) {
        var result = new ArrayList<DocStoredObject>(hashes.size());
        for (var hash : hashes) {
            var object = require(objects, hash, null);
            if ("segment".equals(object.kind())) {
                result.addAll(flatten(objects, object.children()));
            } else {
                result.add(object);
            }
        }
        return result;
    }

    private static DocStoredObject require(
            Map<String, DocStoredObject> objects, String hash, String expectedKind) {
        var object = objects.get(hash);
        if (object == null) {
            throw new IllegalStateException("版本对象缺失：" + hash);
        }
        if (expectedKind != null && !expectedKind.equals(object.kind())) {
            throw new IllegalStateException(
                    "版本对象种类不对：" + hash + " 应为 " + expectedKind + "，实为 " + object.kind());
        }
        return object;
    }

    private static Object body(DocStoredObject object) {
        return JsonUtils.parseObject(object.bodyJson(), Object.class);
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> mapOf(Object value) {
        return value instanceof Map<?, ?> map ? (Map<String, Object>) map : Map.of();
    }
}
