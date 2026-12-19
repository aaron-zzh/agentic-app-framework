package com.xuejiai.aaf.framework.engine.document;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.when;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.InjectMocks;
import org.mockito.Mock;

import com.xuejiai.aaf.test.BaseMockitoUnitTest;

/** 版本对象树 → 文档 JSON 拼装单元测试：以 DocObjectWriter.split 的结果为库中对象，验证拆分后拼回与快照同形。 */
class DocAssemblerTest extends BaseMockitoUnitTest {

    private static final String DOC_UID = "0193f000-0000-7000-8000-000000000001";

    @Mock private DocStore store;
    @InjectMocks private DocAssembler assembler;

    /** split 是纯计算，不访问数据库。 */
    private final DocObjectWriter writer = new DocObjectWriter(null);

    @Test
    @DisplayName("Given 单元表内容层（12 个单元，含分段）与 7 页分页视图 When 拆分后拼装 Then 与快照同形")
    void should_round_trip_unit_table_and_paged_view() {
        // 准备参数
        var content = unitTable(12);
        var layouts = pagedLayouts(7);
        var tree = writer.split("1", identity(), meta(), content, layouts);
        stubTree(tree);

        // 调用
        var doc = assembler.assemble(tree.rootHash());

        // 断言
        assertThat(doc).isEqualTo(snapshot(content, layouts));
        assertThat(doc).doesNotContainKey("schemaVersion");
    }

    @Test
    @DisplayName("Given 普通 JSON 内容层、无视图层 When 拆分后拼装 Then 内容层原样且没有 layouts")
    void should_round_trip_plain_json_without_layouts() {
        // 准备参数
        Map<String, Object> content =
                Map.of("blocks", List.of(Map.of("kind", "text", "id", "a", "text", "你好")));
        var tree = writer.split("1", identity(), meta(), content, null);
        stubTree(tree);

        // 调用
        var doc = assembler.assemble(tree.rootHash());

        // 断言
        assertThat(doc).isEqualTo(snapshot(content, null));
    }

    @Test
    @DisplayName("Given 对象树缺少子对象 When 拼装 Then 抛 IllegalStateException")
    void should_fail_when_object_missing() {
        // 准备参数
        var tree = writer.split("1", identity(), meta(), Map.of("a", 1), null);
        var partial =
                toStored(tree).entrySet().stream()
                        .filter(entry -> entry.getKey().equals(tree.rootHash()))
                        .collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue));
        when(store.findObjectTree(tree.rootHash())).thenReturn(partial);

        // 调用与断言
        assertThatThrownBy(() -> assembler.assemble(tree.rootHash()))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("版本对象缺失");
    }

    // ==================== 辅助 ====================

    private void stubTree(DocObjectTree tree) {
        when(store.findObjectTree(tree.rootHash())).thenReturn(toStored(tree));
    }

    private static Map<String, DocStoredObject> toStored(DocObjectTree tree) {
        var result = new LinkedHashMap<String, DocStoredObject>();
        tree.objects()
                .forEach(
                        (hash, object) ->
                                result.put(
                                        hash,
                                        new DocStoredObject(
                                                hash,
                                                object.kind(),
                                                object.bodyJson(),
                                                object.children())));
        return result;
    }

    /** 与 DocVersionWriter 写入的快照同形：身份、元数据、content、layouts。 */
    private static Map<String, Object> snapshot(Object content, Map<String, Object> layouts) {
        var doc = new LinkedHashMap<String, Object>(identity());
        doc.putAll(meta());
        doc.put("content", content);
        if (layouts != null) {
            doc.put("layouts", layouts);
        }
        return doc;
    }

    private static Map<String, Object> identity() {
        var identity = new LinkedHashMap<String, Object>();
        identity.put("uid", DOC_UID);
        identity.put("shortCode", "d-demo");
        identity.put("kind", "document");
        identity.put("typeName", "演示");
        return identity;
    }

    private static Map<String, Object> meta() {
        var meta = new LinkedHashMap<String, Object>();
        meta.put("title", "演示");
        meta.put("tags", List.of("课件"));
        meta.put("views", List.of("paged", "text"));
        return meta;
    }

    /** 根单元 root 下挂 count 个子单元。 */
    private static Map<String, Object> unitTable(int count) {
        var units = new LinkedHashMap<String, Object>();
        var children = new ArrayList<String>();
        for (var i = 0; i < count; i++) {
            var id = "u" + i;
            children.add(id);
            units.put(
                    id,
                    Map.of("id", id, "semantic", "text", "data", Map.of("text", "第 " + i + " 段")));
        }
        var root = new LinkedHashMap<String, Object>();
        root.put("id", "root");
        root.put("semantic", "section");
        root.put("data", Map.of("title", "根"));
        root.put("children", children);
        var all = new LinkedHashMap<String, Object>();
        all.put("root", root);
        all.putAll(units);
        var content = new LinkedHashMap<String, Object>();
        content.put("root", "root");
        content.put("units", all);
        content.put("relations", List.of(Map.of("from", "u0", "to", "u1", "type", "next")));
        return content;
    }

    private static Map<String, Object> pagedLayouts(int pageCount) {
        var pages = new ArrayList<Object>();
        for (var i = 0; i < pageCount; i++) {
            pages.add(Map.of("id", "p" + i, "durationMs", 1000 + i));
        }
        var paged = new LinkedHashMap<String, Object>();
        paged.put("design", Map.of("width", 1920, "height", 1080));
        paged.put("pages", pages);
        var layouts = new LinkedHashMap<String, Object>();
        layouts.put("paged", paged);
        layouts.put("text", Map.of("mode", "plain"));
        return layouts;
    }
}
