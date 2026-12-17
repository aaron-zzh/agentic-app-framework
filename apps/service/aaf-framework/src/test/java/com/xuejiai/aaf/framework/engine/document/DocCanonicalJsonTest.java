package com.xuejiai.aaf.framework.engine.document;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import java.math.BigInteger;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** 规范化 JSON 与 SHA-256 单元测试。 */
class DocCanonicalJsonTest {

    @Test
    @DisplayName("Given 同一内容键顺序不同 When 规范化并计算哈希 Then 文本与哈希相同")
    void should_produce_same_text_and_hash_when_key_order_differs() {
        // 准备参数
        var inner1 = new LinkedHashMap<String, Object>();
        inner1.put("y", null);
        inner1.put("x", true);
        var a = new LinkedHashMap<String, Object>();
        a.put("b", inner1);
        a.put("a", 1);

        var inner2 = new LinkedHashMap<String, Object>();
        inner2.put("x", true);
        inner2.put("y", null);
        var b = new LinkedHashMap<String, Object>();
        b.put("a", 1);
        b.put("b", inner2);

        // 调用
        var textA = DocCanonicalJson.canonicalize(a);
        var textB = DocCanonicalJson.canonicalize(b);

        // 断言
        assertThat(textA).isEqualTo("{\"a\":1,\"b\":{\"x\":true,\"y\":null}}");
        assertThat(textB).isEqualTo(textA);
        assertThat(DocCanonicalJson.sha256(textB)).isEqualTo(DocCanonicalJson.sha256(textA));
    }

    @Test
    @DisplayName("Given 两份内容不同 When 计算哈希 Then 哈希不同")
    void should_produce_different_hash_when_content_differs() {
        var a = DocCanonicalJson.canonicalize(Map.of("title", "甲"));
        var b = DocCanonicalJson.canonicalize(Map.of("title", "乙"));

        assertThat(DocCanonicalJson.hex(DocCanonicalJson.sha256(a)))
                .isNotEqualTo(DocCanonicalJson.hex(DocCanonicalJson.sha256(b)));
    }

    @Test
    @DisplayName("Given 嵌套对象与数组 When 规范化 Then 对象键排序、数组保持原顺序")
    void should_sort_nested_keys_and_keep_array_order() {
        // 准备参数
        var nested = new LinkedHashMap<String, Object>();
        nested.put("z", List.of(3, 1, 2));
        nested.put("m", Map.of("k", List.of(Map.of("b", 2, "a", 1))));

        // 调用 + 断言
        assertThat(DocCanonicalJson.canonicalize(nested))
                .isEqualTo("{\"m\":{\"k\":[{\"a\":1,\"b\":2}]},\"z\":[3,1,2]}");
    }

    @Test
    @DisplayName("Given 数组元素顺序不同 When 计算哈希 Then 哈希不同")
    void should_produce_different_hash_when_array_order_differs() {
        var a = DocCanonicalJson.canonicalize(Map.of("list", List.of(1, 2)));
        var b = DocCanonicalJson.canonicalize(Map.of("list", List.of(2, 1)));

        assertThat(a).isNotEqualTo(b);
        assertThat(DocCanonicalJson.sha256(a)).isNotEqualTo(DocCanonicalJson.sha256(b));
    }

    @Test
    @DisplayName("Given 含中文、引号、反斜杠与控制字符的字符串 When 规范化 Then 只转义必要字符且结果稳定")
    void should_escape_string_stably() {
        // 准备参数：中文原样输出；引号、反斜杠、换行、制表转义；其余控制字符输出 \\u00xx（小写十六进制）
        var raw = "中文\"引号\"\\路径\n换行\t制表" + (char) 0x01 + (char) 0x1f + "/斜杠";

        // 调用
        var first = DocCanonicalJson.canonicalize(raw);
        var second = DocCanonicalJson.canonicalize(raw);

        // 断言
        assertThat(first).isEqualTo("\"中文\\\"引号\\\"\\\\路径\\n换行\\t制表\\u0001\\u001f/斜杠\"");
        assertThat(second).isEqualTo(first);
    }

    @Test
    @DisplayName("Given 任意规范化文本 When 计算 SHA-256 Then 为 32 字节、十六进制 64 位小写")
    void should_return_32_bytes_hash() {
        // 调用
        var hash = DocCanonicalJson.sha256(DocCanonicalJson.canonicalize(Map.of("a", 1)));
        var hex = DocCanonicalJson.hex(hash);

        // 断言
        assertThat(hash).hasSize(32);
        assertThat(hex).hasSize(64).matches("[0-9a-f]{64}");
    }

    @Test
    @DisplayName("Given 空对象 When 计算哈希 Then 与已知 SHA-256 一致")
    void should_match_known_sha256_of_empty_object() {
        // 准备参数：sha256("{}") 为公开已知值
        var text = DocCanonicalJson.canonicalize(Map.of());

        // 断言
        assertThat(text).isEqualTo("{}");
        assertThat(DocCanonicalJson.hex(DocCanonicalJson.sha256(text)))
                .isEqualTo("44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a");
    }

    @Test
    @DisplayName("Given 各种数字类型 When 规范化 Then 整数原样、取整浮点数按整数写法、负零为 0")
    void should_write_numbers_consistently() {
        // 准备参数
        var list =
                Arrays.<Object>asList(
                        1,
                        2L,
                        (short) 3,
                        new BigInteger("12345678901234567890"),
                        1.0d,
                        -0.0d,
                        new BigDecimal("2.50"),
                        0.5f,
                        null,
                        false);

        // 调用 + 断言
        assertThat(DocCanonicalJson.canonicalize(list))
                .isEqualTo("[1,2,3,12345678901234567890,1,0,2.5,0.5,null,false]");
    }

    @Test
    @DisplayName("Given NaN 或无穷大 When 规范化 Then 抛出参数异常")
    void should_throw_when_number_not_finite() {
        assertThatThrownBy(() -> DocCanonicalJson.canonicalize(List.of(Double.NaN)))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> DocCanonicalJson.canonicalize(List.of(Double.POSITIVE_INFINITY)))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    @DisplayName("Given 非 JSON 值类型 When 规范化 Then 抛出参数异常")
    void should_throw_when_value_type_unsupported() {
        var list = new ArrayList<Object>();
        list.add(new Object());

        assertThatThrownBy(() -> DocCanonicalJson.canonicalize(list))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("不支持规范化的 JSON 值类型");
    }
}
