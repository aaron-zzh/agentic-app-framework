package com.xuejiai.aaf.framework.engine.knowledge.ontology;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.HashMap;
import java.util.Map;
import java.util.Set;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class OntologyHierarchyTest {

    private static final Set<String> PROTECTED = Set.of("OTHER");

    /** CONCEPT → DISEASE → CHRONIC_DISEASE；OTHER、PERSON 为根。 */
    private static OntologyHierarchy medical() {
        var parents = new HashMap<String, String>();
        parents.put("CONCEPT", null);
        parents.put("PERSON", null);
        parents.put("OTHER", null);
        parents.put("DISEASE", "CONCEPT");
        parents.put("CHRONIC_DISEASE", "DISEASE");
        return OntologyHierarchy.of(parents, PROTECTED);
    }

    @Test
    @DisplayName("Given 三层层级 When 查询深度与子树 Then 根为 1、子树高度按最深后代计算")
    void should_compute_depth_and_subtree_height_when_hierarchy_valid() {
        // 调用
        var hierarchy = medical();

        // 断言
        assertThat(hierarchy.depth("CONCEPT")).isEqualTo(1);
        assertThat(hierarchy.depth("CHRONIC_DISEASE")).isEqualTo(3);
        assertThat(hierarchy.subtreeHeight("CONCEPT")).isEqualTo(3);
        assertThat(hierarchy.subtreeHeight("CHRONIC_DISEASE")).isEqualTo(1);
        assertThat(hierarchy.descendants("CONCEPT"))
                .containsExactlyInAnyOrder("DISEASE", "CHRONIC_DISEASE");
    }

    @Test
    @DisplayName("Given 父子互指 When 构建层级 Then 以成环拒绝")
    void should_reject_when_hierarchy_has_cycle() {
        // 准备参数
        var parents = Map.of("A", "B", "B", "A");

        // 调用 + 断言
        assertThatThrownBy(() -> OntologyHierarchy.of(parents, PROTECTED))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("成环");
    }

    @Test
    @DisplayName("Given 把类型挂到自己的后代下 When 调整父类型 Then 以成环拒绝")
    void should_reject_when_reparent_under_own_descendant() {
        // 调用 + 断言
        assertThatThrownBy(() -> medical().withParent("DISEASE", "CHRONIC_DISEASE"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("成环");
    }

    @Test
    @DisplayName("Given 第三层类型 When 在其下新增子类型 Then 以超过 3 层拒绝")
    void should_reject_when_new_node_exceeds_max_depth() {
        // 调用 + 断言
        assertThatThrownBy(() -> medical().withNode("TYPE_TWO_DIABETES", "CHRONIC_DISEASE"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("超过 3 层");
    }

    @Test
    @DisplayName("Given 两层子树 When 改挂到第二层类型下 Then 整棵子树超深被拒")
    void should_reject_when_moved_subtree_exceeds_max_depth() {
        // 准备参数
        var hierarchy = medical().withNode("SYMPTOM", "PERSON");

        // 调用 + 断言：DISEASE 子树高 2，挂到深度 2 的 SYMPTOM 下最深为 4
        assertThatThrownBy(() -> hierarchy.withParent("DISEASE", "SYMPTOM"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("超过 3 层");
    }

    @Test
    @DisplayName("Given 两层子树 When 改挂到根类型下 Then 子树整体移动且深度重算")
    void should_move_subtree_when_reparent_within_depth() {
        // 调用
        var moved = medical().withParent("DISEASE", "PERSON");

        // 断言
        assertThat(moved.depth("DISEASE")).isEqualTo(2);
        assertThat(moved.depth("CHRONIC_DISEASE")).isEqualTo(3);
        assertThat(moved.descendants("PERSON"))
                .containsExactlyInAnyOrder("DISEASE", "CHRONIC_DISEASE");
        assertThat(moved.descendants("CONCEPT")).isEmpty();
    }

    @Test
    @DisplayName("Given 移除中间类型 When 子类型改挂到其父类型 Then 子类型深度减一")
    void should_rehang_children_when_node_removed() {
        // 调用
        var removed = medical().withoutNode("DISEASE", "CONCEPT");

        // 断言
        assertThat(removed.contains("DISEASE")).isFalse();
        assertThat(removed.depth("CHRONIC_DISEASE")).isEqualTo(2);
    }

    @Test
    @DisplayName("Given OTHER 受保护 When 作为父类型 Then 被拒")
    void should_reject_when_protected_type_used_as_parent() {
        // 调用 + 断言
        assertThatThrownBy(() -> medical().withNode("MISC", "OTHER"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("受保护类型不能作为父类型");
        assertThatThrownBy(() -> medical().withParent("DISEASE", "OTHER"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("受保护类型不能作为父类型");
    }

    @Test
    @DisplayName("Given OTHER 受保护 When 删除或移动 Then 被拒")
    void should_reject_when_protected_type_removed_or_moved() {
        // 调用 + 断言
        assertThatThrownBy(() -> medical().withoutNode("OTHER", null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("受保护类型");
        assertThatThrownBy(() -> medical().withParent("OTHER", "CONCEPT"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("受保护类型");
    }

    @Test
    @DisplayName("Given 父类型不存在 When 新增子类型 Then 被拒")
    void should_reject_when_parent_missing() {
        // 调用 + 断言
        assertThatThrownBy(() -> medical().withNode("DRUG", "MEDICINE"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("父类型不存在");
    }
}
