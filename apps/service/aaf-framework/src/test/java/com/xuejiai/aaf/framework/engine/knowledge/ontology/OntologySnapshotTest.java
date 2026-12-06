package com.xuejiai.aaf.framework.engine.knowledge.ontology;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;

class OntologySnapshotTest {

    private static final Long KB = 7L;
    private static final UUID VERSION = UUID.fromString("00000000-0000-0000-0000-0000000000a1");

    /** v20 触发器在真实 PostgreSQL 上为默认本体生成的版本 1 规范化文本与 snapshot_digest（12-06 采样）。 */
    private static final String DEFAULT_V1_DIGEST =
            "dfe188a0edb7b6386cd2e5041690d388d459a02574bb8984f33ad93ea1724df3";

    private static EntityTypeDef type(String code, String parent, int depth) {
        return new EntityTypeDef(
                UUID.nameUUIDFromBytes(code.getBytes(StandardCharsets.UTF_8)),
                code,
                code.toLowerCase(),
                "定义：" + code,
                parent,
                depth);
    }

    private static List<EntityTypeDef> medicalTypes() {
        return List.of(
                type("CONCEPT", null, 1),
                type("OTHER", null, 1),
                type("DISEASE", "CONCEPT", 2),
                type("CHRONIC_DISEASE", "DISEASE", 3),
                type("SYMPTOM", "CONCEPT", 2));
    }

    private static RelationTypeDef causes(Set<String> subjects, Set<String> objects) {
        return new RelationTypeDef(
                UUID.nameUUIDFromBytes("CAUSES".getBytes(StandardCharsets.UTF_8)),
                "CAUSES",
                "引发",
                "主体导致客体出现",
                subjects,
                objects,
                true,
                false,
                false,
                "由…引发");
    }

    private static OntologySnapshot snapshot(int versionNo, List<EntityTypeDef> types) {
        return OntologySnapshot.create(
                KB,
                VERSION,
                versionNo,
                types,
                List.of(causes(Set.of("DISEASE", "SYMPTOM"), Set.of("DISEASE"))),
                Map.of("OLD_DISEASE", "DISEASE"),
                Map.of());
    }

    @Test
    @DisplayName("Given 三层类型 When 展开父类型 Then 返回自身与全部后代")
    void should_return_self_and_descendants_when_expand_type() {
        // 调用
        var snapshot = snapshot(3, medicalTypes());

        // 断言
        assertThat(snapshot.withDescendants("CONCEPT"))
                .containsExactlyInAnyOrder("CONCEPT", "DISEASE", "CHRONIC_DISEASE", "SYMPTOM");
        assertThat(snapshot.withDescendants("DISEASE"))
                .containsExactlyInAnyOrder("DISEASE", "CHRONIC_DISEASE");
        assertThat(snapshot.withDescendants("CHRONIC_DISEASE")).containsExactly("CHRONIC_DISEASE");
        assertThat(snapshot.withDescendants("UNKNOWN")).isEmpty();
    }

    @Test
    @DisplayName("Given 三层类型 When 判断子类型 Then 自身与后代为真，祖先、兄弟与未知编码为假")
    void should_judge_subtype_by_ancestry() {
        // 调用
        var snapshot = snapshot(3, medicalTypes());

        // 断言
        assertThat(snapshot.isSubtypeOf("CHRONIC_DISEASE", "CONCEPT")).isTrue();
        assertThat(snapshot.isSubtypeOf("CHRONIC_DISEASE", "DISEASE")).isTrue();
        assertThat(snapshot.isSubtypeOf("DISEASE", "DISEASE")).isTrue();
        assertThat(snapshot.isSubtypeOf("DISEASE", "CHRONIC_DISEASE")).isFalse();
        assertThat(snapshot.isSubtypeOf("SYMPTOM", "DISEASE")).isFalse();
        assertThat(snapshot.isSubtypeOf("OTHER", "CONCEPT")).isFalse();
        assertThat(snapshot.isSubtypeOf("UNKNOWN", "CONCEPT")).isFalse();
    }

    @Test
    @DisplayName("Given 相同内容但项与约束顺序不同 When 生成快照 Then 规范化 JSON 与摘要相同")
    void should_produce_same_digest_when_content_same_but_order_differs() {
        // 准备参数
        var reversed = new ArrayList<>(medicalTypes()).reversed();
        var first = snapshot(3, medicalTypes());
        var second =
                OntologySnapshot.create(
                        KB,
                        VERSION,
                        3,
                        reversed,
                        List.of(causes(Set.of("SYMPTOM", "DISEASE"), Set.of("DISEASE"))),
                        Map.of("OLD_DISEASE", "DISEASE"),
                        Map.of());

        // 断言
        assertThat(second.canonicalJson()).isEqualTo(first.canonicalJson());
        assertThat(second.digest()).isEqualTo(first.digest()).hasSize(64);
        assertThat(first.canonicalJson())
                .startsWith("{\"entityTypes\":[{\"code\":\"CHRONIC_DISEASE\"")
                .contains("\"subjectTypeCodes\":[\"DISEASE\",\"SYMPTOM\"]")
                .contains(
                        "\"redirects\":{\"entityTypes\":{\"OLD_DISEASE\":\"DISEASE\"},\"relationTypes\":{}}")
                .endsWith("\"versionNo\":3}");
    }

    @Test
    @DisplayName("Given 内容相同版本号不同 When 生成快照 Then 摘要不同")
    void should_produce_different_digest_when_version_no_differs() {
        // 断言
        assertThat(snapshot(4, medicalTypes()).digest())
                .isNotEqualTo(snapshot(3, medicalTypes()).digest());
    }

    @Test
    @DisplayName("Given 存储的快照 JSON When 解析 Then 往返后摘要一致；摘要被篡改时拒绝")
    void should_round_trip_and_reject_tampered_digest() {
        // 准备参数
        var original = snapshot(3, medicalTypes());

        // 调用
        var parsed =
                OntologySnapshot.parse(KB, VERSION, original.digest(), original.canonicalJson());

        // 断言
        assertThat(parsed).isEqualTo(original);
        assertThat(parsed.relationType("CAUSES").orElseThrow().inverseName()).isEqualTo("由…引发");
        assertThatThrownBy(
                        () ->
                                OntologySnapshot.parse(
                                        KB, VERSION, "0".repeat(64), original.canonicalJson()))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("摘要不一致");
    }

    @Test
    @DisplayName("Given v20 触发器生成的默认本体版本 1 When Java 解析并重新规范化 Then 文本与摘要逐字一致")
    void should_match_trigger_canonical_form_when_parse_default_version() throws Exception {
        // 准备参数
        var canonical =
                new ClassPathResource("knowledge/ontology/default-ontology-v1.canonical.json")
                        .getContentAsString(StandardCharsets.UTF_8)
                        .strip();

        // 调用
        var parsed = OntologySnapshot.parse(KB, VERSION, DEFAULT_V1_DIGEST, canonical);

        // 断言
        assertThat(parsed.canonicalJson()).isEqualTo(canonical);
        assertThat(parsed.versionNo()).isEqualTo(1);
        assertThat(parsed.entityTypes())
                .extracting(EntityTypeDef::code)
                .containsExactly(
                        "CONCEPT",
                        "DOCUMENT",
                        "EVENT",
                        "LOCATION",
                        "METRIC",
                        "ORGANIZATION",
                        "OTHER",
                        "PERSON",
                        "PRODUCT",
                        "ROLE",
                        "SYSTEM",
                        "TECHNOLOGY");
        assertThat(parsed.relationTypes()).isEmpty();
    }
}
