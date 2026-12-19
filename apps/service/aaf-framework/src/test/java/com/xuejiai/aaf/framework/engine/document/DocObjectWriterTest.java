package com.xuejiai.aaf.framework.engine.document;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.tuple;
import static org.assertj.core.api.InstanceOfAssertFactories.MAP;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.springframework.jdbc.core.JdbcTemplate;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.test.BaseMockitoUnitTest;

/** 文档 JSON → 版本对象树拆分单元测试（只测纯计算的 split，不访问数据库）。 */
class DocObjectWriterTest extends BaseMockitoUnitTest {

    private static final String SCHEMA_VERSION = "1";
    private static final String DOC_UID = "0193f000-0000-7000-8000-000000000001";

    @Mock private JdbcTemplate jdbcTemplate;
    @InjectMocks private DocObjectWriter writer;

    // ==================== 根对象 ====================

    @Test
    @DisplayName(
            "Given 文档身份与元数据 When 拆分 Then 根对象 doc 的 body 含 schemaVersion 与身份，子对象依次为 meta、内容层、layouts")
    void should_put_identity_into_root_body_when_split() {
        // 调用
        var tree =
                writer.split(
                        SCHEMA_VERSION, identity(), meta("演示"), Map.of("k", "v"), pagedLayouts(2));

        // 断言
        var root = tree.objects().get(tree.rootHash());
        assertThat(root.kind()).isEqualTo("doc");
        assertThat(root.body())
                .isEqualTo(
                        Map.of(
                                "schemaVersion", SCHEMA_VERSION,
                                "uid", DOC_UID,
                                "shortCode", "d-demo",
                                "kind", "doc",
                                "typeName", "演示文稿"));
        assertThat(root.children()).hasSize(3);
        assertThat(kindOf(tree, root.children().get(0))).isEqualTo("meta");
        assertThat(tree.objects().get(root.children().get(0)).body()).isEqualTo(meta("演示"));
        assertThat(kindOf(tree, root.children().get(1))).isEqualTo("json");
        assertThat(kindOf(tree, root.children().get(2))).isEqualTo("layouts");
    }

    @Test
    @DisplayName("Given 身份中 typeName 为空 When 拆分 Then 根对象 body 保留 typeName 为 null")
    void should_keep_null_type_name_in_root_body() {
        // 准备参数
        var identity = identity();
        identity.put("typeName", null);

        // 调用
        var tree = writer.split(SCHEMA_VERSION, identity, meta("演示"), null, null);

        // 断言
        var root = tree.objects().get(tree.rootHash());
        assertThat(root.body()).asInstanceOf(MAP).containsEntry("typeName", null);
        assertThat(root.bodyJson()).contains("\"typeName\":null");
    }

    @Test
    @DisplayName("Given 无视图层（null 或空对象） When 拆分 Then 根对象只有 meta 与内容层两个子对象")
    void should_omit_layouts_when_layouts_absent() {
        var withNull = writer.split(SCHEMA_VERSION, identity(), meta("演示"), null, null);
        var withEmpty = writer.split(SCHEMA_VERSION, identity(), meta("演示"), null, Map.of());

        assertThat(withNull.objects().get(withNull.rootHash()).children()).hasSize(2);
        assertThat(withEmpty.rootHash()).isEqualTo(withNull.rootHash());
    }

    // ==================== 内容层 ====================

    @Test
    @DisplayName("Given 单元表内容层（不超过 5 个子项） When 拆分 Then 单元按树先序、未挂树单元其后、最后为 relations，且不分段")
    void should_order_units_preorder_and_relations_last_when_unit_table() {
        // 准备参数：r → [a, b]，a → [c]；orphan 不在树上
        var units = new LinkedHashMap<String, Object>();
        units.put("orphan", unit("orphan", List.of()));
        units.put("b", unit("b", List.of()));
        units.put("c", unit("c", List.of()));
        units.put("a", unit("a", List.of("c")));
        units.put("r", unit("r", List.of("a", "b")));
        var relations = List.of(Map.of("id", "rel-1", "type", "refers", "from", "a", "to", "b"));
        var content = new LinkedHashMap<String, Object>();
        content.put("root", "r");
        content.put("units", units);
        content.put("relations", relations);

        // 调用：5 个单元 + relations = 6 个子项会分段，这里先去掉 orphan 测不分段
        var small = new LinkedHashMap<String, Object>(content);
        var smallUnits = new LinkedHashMap<String, Object>(units);
        smallUnits.remove("orphan");
        small.put("units", smallUnits);
        var tree = writer.split(SCHEMA_VERSION, identity(), meta("演示"), small, null);

        // 断言
        var contentObject = rootChild(tree, 1);
        assertThat(contentObject.kind()).isEqualTo("content");
        assertThat(contentObject.body()).isEqualTo(Map.of("root", "r"));
        assertThat(contentObject.children()).hasSize(5);
        var children = contentObject.children().stream().map(h -> tree.objects().get(h)).toList();
        assertThat(children)
                .extracting(DocObject::kind)
                .containsExactly("unit", "unit", "unit", "unit", "relations");
        assertThat(children.subList(0, 4))
                .extracting(o -> (Object) ((Map<?, ?>) o.body()).get("id"))
                .containsExactly("r", "a", "c", "b");
        assertThat(children.get(4).body()).isEqualTo(relations);

        // 调用：含未挂树单元
        var full = writer.split(SCHEMA_VERSION, identity(), meta("演示"), content, null);

        // 断言：6 个子项按 5 切段，展开后顺序为 r、a、c、b、orphan、relations
        var leaves = expand(full, rootChild(full, 1).children());
        assertThat(leaves)
                .extracting(DocObject::kind)
                .containsExactly("unit", "unit", "unit", "unit", "unit", "relations");
        assertThat(leaves.subList(0, 5))
                .extracting(o -> (Object) ((Map<?, ?>) o.body()).get("id"))
                .containsExactly("r", "a", "c", "b", "orphan");
    }

    @Test
    @DisplayName("Given 单元表内容层无 relations When 拆分 Then 最后一个子对象为空数组的 relations")
    void should_append_empty_relations_when_relations_absent() {
        // 准备参数
        var content = new LinkedHashMap<String, Object>();
        content.put("root", "r");
        content.put("units", Map.of("r", unit("r", List.of())));

        // 调用
        var tree = writer.split(SCHEMA_VERSION, identity(), meta("演示"), content, null);

        // 断言
        var children = rootChild(tree, 1).children();
        var last = tree.objects().get(children.get(children.size() - 1));
        assertThat(last.kind()).isEqualTo("relations");
        assertThat(last.bodyJson()).isEqualTo("[]");
    }

    @Test
    @DisplayName("Given 非单元表内容层 When 拆分 Then 内容层为单个 json 对象，body 为整份内容")
    void should_store_single_json_object_when_not_unit_table() {
        // 准备参数：缺 root 的 units 也不算单元表
        var definition =
                Map.<String, Object>of("key", "sense.text", "props", Map.of("type", "object"));
        var noRoot = Map.<String, Object>of("units", Map.of("a", unit("a", List.of())));

        // 调用
        var tree = writer.split(SCHEMA_VERSION, identity(), meta("组件"), definition, null);
        var treeNoRoot = writer.split(SCHEMA_VERSION, identity(), meta("组件"), noRoot, null);

        // 断言
        var json = rootChild(tree, 1);
        assertThat(json.kind()).isEqualTo("json");
        assertThat(json.body()).isEqualTo(definition);
        assertThat(json.children()).isEmpty();
        assertThat(rootChild(treeNoRoot, 1).kind()).isEqualTo("json");
    }

    @Test
    @DisplayName("Given 无内容层 When 拆分 Then 内容层为空对象的 json")
    void should_store_empty_json_when_content_absent() {
        var tree = writer.split(SCHEMA_VERSION, identity(), meta("目录"), null, null);

        var json = rootChild(tree, 1);
        assertThat(json.kind()).isEqualTo("json");
        assertThat(json.bodyJson()).isEqualTo("{}");
        assertThat(json.children()).isEmpty();
    }

    // ==================== 视图层 ====================

    @Test
    @DisplayName("Given 分页视图与普通视图 When 拆分 Then 视图按键排序，分页 view body 不含 pages、每页为 page 子对象")
    void should_split_pages_out_of_paged_view() {
        // 准备参数
        var layouts = new LinkedHashMap<String, Object>();
        layouts.put("text", Map.of("mode", "flow"));
        layouts.putAll(pagedLayouts(3));

        // 调用
        var tree = writer.split(SCHEMA_VERSION, identity(), meta("演示"), null, layouts);

        // 断言
        var layoutsObject = rootChild(tree, 2);
        assertThat(layoutsObject.kind()).isEqualTo("layouts");
        assertThat(layoutsObject.bodyJson()).isEqualTo("{}");
        assertThat(layoutsObject.children()).hasSize(2);

        var paged = tree.objects().get(layoutsObject.children().get(0));
        assertThat(paged.kind()).isEqualTo("view");
        assertThat(paged.body())
                .isEqualTo(Map.of("key", "paged", "data", Map.of("design", design())));
        assertThat(paged.bodyJson()).doesNotContain("pages");
        assertThat(paged.children()).hasSize(3);
        assertThat(paged.children())
                .extracting(h -> tree.objects().get(h))
                .extracting(DocObject::kind, DocObject::body)
                .containsExactly(
                        tuple("page", page(1)), tuple("page", page(2)), tuple("page", page(3)));

        var text = tree.objects().get(layoutsObject.children().get(1));
        assertThat(text.kind()).isEqualTo("view");
        assertThat(text.body()).isEqualTo(Map.of("key", "text", "data", Map.of("mode", "flow")));
        assertThat(text.children()).isEmpty();
    }

    // ==================== 5 叉分段 ====================

    @Test
    @DisplayName("Given 恰好 5 页 When 拆分 Then 视图直接挂 5 个 page，不分段")
    void should_not_segment_when_children_not_more_than_five() {
        var tree = writer.split(SCHEMA_VERSION, identity(), meta("演示"), null, pagedLayouts(5));

        var view = firstView(tree);
        assertThat(view.children()).hasSize(5);
        assertThat(view.children()).allMatch(h -> "page".equals(kindOf(tree, h)));
        assertThat(tree.objects().values()).noneMatch(o -> "segment".equals(o.kind()));
    }

    @Test
    @DisplayName("Given 12 页 When 拆分 Then 视图挂 3 个分段（5、5、2），展开后页序不变")
    void should_segment_into_five_ary_when_twelve_children() {
        // 调用
        var tree = writer.split(SCHEMA_VERSION, identity(), meta("演示"), null, pagedLayouts(12));

        // 断言
        var view = firstView(tree);
        assertThat(view.children()).hasSize(3);
        var segments = view.children().stream().map(h -> tree.objects().get(h)).toList();
        assertThat(segments).extracting(DocObject::kind).containsOnly("segment");
        assertThat(segments).extracting(s -> s.children().size()).containsExactly(5, 5, 2);
        assertThat(segments).allMatch(s -> "{}".equals(s.bodyJson()));
        assertThat(expand(tree, view.children()))
                .extracting(DocObject::body)
                .containsExactlyElementsOf(pages(12));
    }

    @Test
    @DisplayName("Given 30 页与 26 个单元 When 拆分 Then 分段逐层向上，所有对象子项不超过 5")
    void should_keep_every_object_fanout_within_five_when_many_children() {
        // 调用
        var tree =
                writer.split(
                        SCHEMA_VERSION,
                        identity(),
                        meta("演示"),
                        unitContent(25, -1),
                        pagedLayouts(30));

        // 断言：30 页 → 6 段 → 2 段（5、1）
        var view = firstView(tree);
        assertThat(view.children()).hasSize(2);
        var top = view.children().stream().map(h -> tree.objects().get(h)).toList();
        assertThat(top).extracting(DocObject::kind).containsOnly("segment");
        assertThat(top).extracting(s -> s.children().size()).containsExactly(5, 1);
        assertThat(top.get(0).children()).allMatch(h -> "segment".equals(kindOf(tree, h)));
        assertThat(expand(tree, view.children()))
                .extracting(DocObject::body)
                .containsExactlyElementsOf(pages(30));

        // 断言：26 个单元 + relations = 27 → 6 段 → 2 段
        assertThat(expand(tree, rootChild(tree, 1).children())).hasSize(27);
        assertThat(tree.objects().values())
                .allMatch(o -> o.children().size() <= DocObject.MAX_FANOUT);
    }

    // ==================== 结构共享 ====================

    @Test
    @DisplayName("Given 完全相同的输入 When 两次拆分 Then 根哈希与对象集合相同")
    void should_produce_same_root_hash_when_input_identical() {
        var a =
                writer.split(
                        SCHEMA_VERSION,
                        identity(),
                        meta("演示"),
                        unitContent(7, -1),
                        pagedLayouts(12));
        var b =
                writer.split(
                        SCHEMA_VERSION,
                        identity(),
                        meta("演示"),
                        unitContent(7, -1),
                        pagedLayouts(12));

        assertThat(b.rootHash()).isEqualTo(a.rootHash());
        assertThat(b.objects().keySet()).isEqualTo(a.objects().keySet());
    }

    @Test
    @DisplayName("Given 输入的键顺序不同 When 拆分 Then 根哈希相同")
    void should_produce_same_root_hash_when_key_order_differs() {
        // 准备参数
        var metaReordered = new LinkedHashMap<String, Object>();
        metaReordered.put("tags", List.of("a"));
        metaReordered.put("title", "演示");
        var identityReordered = new LinkedHashMap<String, Object>();
        identityReordered.put("typeName", "演示文稿");
        identityReordered.put("kind", "doc");
        identityReordered.put("shortCode", "d-demo");
        identityReordered.put("uid", DOC_UID);

        // 调用
        var a = writer.split(SCHEMA_VERSION, identity(), meta("演示"), null, null);
        var b = writer.split(SCHEMA_VERSION, identityReordered, metaReordered, null, null);

        // 断言
        assertThat(b.rootHash()).isEqualTo(a.rootHash());
    }

    @Test
    @DisplayName("Given 12 页的文档 When 只改第 7 页后再拆分 Then 只有该页及其到根路径上的对象哈希变化")
    void should_share_unchanged_objects_when_one_page_changed() {
        // 准备参数
        var before = pagedLayouts(12);
        var after = pagedLayouts(12);
        @SuppressWarnings("unchecked")
        var afterPages = (List<Object>) ((Map<String, Object>) after.get("paged")).get("pages");
        afterPages.set(6, Map.of("id", "p7", "title", "第 7 页（改）"));

        // 调用
        var a = writer.split(SCHEMA_VERSION, identity(), meta("演示"), unitContent(7, -1), before);
        var b = writer.split(SCHEMA_VERSION, identity(), meta("演示"), unitContent(7, -1), after);

        // 断言：新增对象恰为 page、所在 segment、view、layouts、doc
        var added = difference(b, a);
        assertThat(added)
                .extracting(DocObject::kind)
                .containsExactlyInAnyOrder("page", "segment", "view", "layouts", "doc");
        assertThat(added)
                .filteredOn(o -> "page".equals(o.kind()))
                .extracting(DocObject::body)
                .containsExactly(Map.of("id", "p7", "title", "第 7 页（改）"));
        assertThat(difference(a, b)).hasSize(5);
        assertThat(b.rootHash()).isNotEqualTo(a.rootHash());

        // 断言：meta 与内容层原样共用
        assertThat(rootChild(b, 0).hash()).isEqualTo(rootChild(a, 0).hash());
        assertThat(rootChild(b, 1).hash()).isEqualTo(rootChild(a, 1).hash());
        // 断言：视图的另两个分段原样共用
        var segA = firstView(a).children();
        var segB = firstView(b).children();
        assertThat(segB.get(0)).isEqualTo(segA.get(0));
        assertThat(segB.get(1)).isNotEqualTo(segA.get(1));
        assertThat(segB.get(2)).isEqualTo(segA.get(2));
    }

    @Test
    @DisplayName("Given 8 个单元的文档 When 只改一个单元后再拆分 Then 只有该单元、所在分段、content 与 doc 变化")
    void should_share_unchanged_objects_when_one_unit_changed() {
        // 准备参数：根 u0 + 7 个子单元 + relations = 9 个子项 → 两段（5、4）；u6 在第二段
        var before = unitContent(7, -1);
        var after = unitContent(7, 6);

        // 调用
        var a = writer.split(SCHEMA_VERSION, identity(), meta("演示"), before, pagedLayouts(3));
        var b = writer.split(SCHEMA_VERSION, identity(), meta("演示"), after, pagedLayouts(3));

        // 断言
        assertThat(difference(b, a))
                .extracting(DocObject::kind)
                .containsExactlyInAnyOrder("unit", "segment", "content", "doc");
        assertThat(rootChild(b, 0).hash()).isEqualTo(rootChild(a, 0).hash());
        assertThat(rootChild(b, 2).hash()).isEqualTo(rootChild(a, 2).hash());
    }

    // ==================== 对象登记与上限 ====================

    @Test
    @DisplayName("Given 任意文档 When 拆分 Then 对象按后序登记（子对象先于父对象），根对象最后")
    void should_register_objects_in_post_order() {
        // 调用
        var tree =
                writer.split(
                        SCHEMA_VERSION,
                        identity(),
                        meta("演示"),
                        unitContent(7, -1),
                        pagedLayouts(12));

        // 断言
        var seen = new HashSet<String>();
        for (var object : tree.objects().values()) {
            assertThat(seen).containsAll(object.children());
            seen.add(object.hash());
        }
        var hashes = new ArrayList<>(tree.objects().keySet());
        assertThat(hashes.get(hashes.size() - 1)).isEqualTo(tree.rootHash());
    }

    @Test
    @DisplayName("Given 任意对象 When 拆分 Then 对象哈希与登记键一致、bodyJson 为 body 的规范化文本")
    void should_keep_hash_key_and_canonical_body_consistent() {
        var tree =
                writer.split(
                        SCHEMA_VERSION,
                        identity(),
                        meta("演示"),
                        unitContent(3, -1),
                        pagedLayouts(2));

        tree.objects()
                .forEach(
                        (key, object) -> {
                            assertThat(object.hash()).isEqualTo(key).matches("[0-9a-f]{64}");
                            assertThat(object.bodyJson())
                                    .isEqualTo(DocCanonicalJson.canonicalize(object.body()));
                        });
    }

    @Test
    @DisplayName("Given 单个对象 body 超过 1 MB When 拆分 Then 抛出 BAD_REQUEST 业务异常")
    void should_throw_when_body_exceeds_one_megabyte() {
        // 准备参数
        var huge = "x".repeat(DocObjectWriter.MAX_BODY_BYTES);

        // 调用 + 断言
        assertThatThrownBy(() -> writer.split(SCHEMA_VERSION, identity(), meta(huge), null, null))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("1 MB")
                .hasMessageContaining("meta")
                .extracting("code")
                .isEqualTo(GlobalErrorCode.BAD_REQUEST.code());
    }

    // ==================== 辅助 ====================

    private static Map<String, Object> identity() {
        var identity = new LinkedHashMap<String, Object>();
        identity.put("uid", DOC_UID);
        identity.put("shortCode", "d-demo");
        identity.put("kind", "doc");
        identity.put("typeName", "演示文稿");
        return identity;
    }

    private static Map<String, Object> meta(String title) {
        var meta = new LinkedHashMap<String, Object>();
        meta.put("title", title);
        meta.put("tags", List.of("a"));
        return meta;
    }

    private static Map<String, Object> unit(String id, List<String> children) {
        var unit = new LinkedHashMap<String, Object>();
        unit.put("id", id);
        unit.put("semantic", "section");
        unit.put("data", Map.of("text", "单元 " + id));
        unit.put("children", children);
        return unit;
    }

    /** 根 u0 下挂 u1..u{childCount}；changedIndex ≥ 1 时改该单元的文本。 */
    private static Map<String, Object> unitContent(int childCount, int changedIndex) {
        var units = new LinkedHashMap<String, Object>();
        var rootChildren = new ArrayList<String>();
        for (var i = 1; i <= childCount; i++) {
            rootChildren.add("u" + i);
        }
        units.put("u0", unit("u0", rootChildren));
        for (var i = 1; i <= childCount; i++) {
            var unit = unit("u" + i, List.of());
            if (i == changedIndex) {
                unit.put("data", Map.of("text", "已修改"));
            }
            units.put("u" + i, unit);
        }
        var content = new LinkedHashMap<String, Object>();
        content.put("root", "u0");
        content.put("units", units);
        content.put("relations", List.of());
        return content;
    }

    private static Map<String, Object> design() {
        return Map.of("width", 1920, "height", 1080);
    }

    private static Map<String, Object> page(int no) {
        return Map.of("id", "p" + no, "title", "第 " + no + " 页");
    }

    private static List<Object> pages(int count) {
        var pages = new ArrayList<Object>(count);
        for (var i = 1; i <= count; i++) {
            pages.add(page(i));
        }
        return pages;
    }

    /** 返回可变 Map，便于测试中修改某一页。 */
    private static Map<String, Object> pagedLayouts(int pageCount) {
        var view = new LinkedHashMap<String, Object>();
        view.put("design", design());
        view.put("pages", pages(pageCount));
        var layouts = new LinkedHashMap<String, Object>();
        layouts.put("paged", view);
        return layouts;
    }

    private static String kindOf(DocObjectTree tree, String hash) {
        return tree.objects().get(hash).kind();
    }

    private static DocObject rootChild(DocObjectTree tree, int index) {
        return tree.objects().get(tree.objects().get(tree.rootHash()).children().get(index));
    }

    private static DocObject firstView(DocObjectTree tree) {
        return tree.objects().get(rootChild(tree, 2).children().get(0));
    }

    /** 展开 segment，得到有序的真实子对象。 */
    private static List<DocObject> expand(DocObjectTree tree, List<String> children) {
        var out = new ArrayList<DocObject>();
        for (var hash : children) {
            var object = tree.objects().get(hash);
            if ("segment".equals(object.kind())) {
                out.addAll(expand(tree, object.children()));
            } else {
                out.add(object);
            }
        }
        return out;
    }

    /** left 中有而 right 中没有的对象。 */
    private static List<DocObject> difference(DocObjectTree left, DocObjectTree right) {
        Set<String> rightKeys = right.objects().keySet();
        return left.objects().values().stream().filter(o -> !rightKeys.contains(o.hash())).toList();
    }
}
