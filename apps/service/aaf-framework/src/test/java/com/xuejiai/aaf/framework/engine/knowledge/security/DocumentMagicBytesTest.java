package com.xuejiai.aaf.framework.engine.knowledge.security;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.charset.StandardCharsets;
import java.util.Arrays;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class DocumentMagicBytesTest {

    @Test
    @DisplayName("Given PDF 魔数字节 When 校验 pdf 扩展名 Then 返回 true")
    void should_return_true_when_pdf_magic_matches() {
        // 准备参数
        var content = "%PDF-1.7\n其余内容".getBytes(StandardCharsets.US_ASCII);

        // 调用 + 断言
        assertThat(DocumentMagicBytes.matches(content, "pdf")).isTrue();
    }

    @Test
    @DisplayName("Given 非 PDF 内容 When 校验 pdf 扩展名 Then 返回 false")
    void should_return_false_when_pdf_magic_mismatches() {
        // 准备参数
        var content = "这不是 PDF 文件".getBytes(StandardCharsets.UTF_8);

        // 调用 + 断言
        assertThat(DocumentMagicBytes.matches(content, "pdf")).isFalse();
    }

    @Test
    @DisplayName("Given ZIP 魔数字节 When 校验 docx 扩展名 Then 返回 true")
    void should_return_true_when_docx_magic_matches() {
        // 准备参数
        var content = new byte[] {0x50, 0x4b, 0x03, 0x04, 0x00, 0x00};

        // 调用 + 断言
        assertThat(DocumentMagicBytes.matches(content, "docx")).isTrue();
    }

    @Test
    @DisplayName("Given 非 ZIP 内容 When 校验 docx 扩展名 Then 返回 false")
    void should_return_false_when_docx_magic_mismatches() {
        // 准备参数
        var content = "普通文本".getBytes(StandardCharsets.UTF_8);

        // 调用 + 断言
        assertThat(DocumentMagicBytes.matches(content, "docx")).isFalse();
    }

    @Test
    @DisplayName("Given UTF-8 可解码文本 When 校验 txt/md/html 扩展名 Then 返回 true")
    void should_return_true_when_plain_text_decodable() {
        // 准备参数
        var content = "普通文本内容".getBytes(StandardCharsets.UTF_8);

        // 调用 + 断言
        assertThat(DocumentMagicBytes.matches(content, "txt")).isTrue();
        assertThat(DocumentMagicBytes.matches(content, "md")).isTrue();
        assertThat(DocumentMagicBytes.matches(content, "html")).isTrue();
    }

    @Test
    @DisplayName("Given 非法 UTF-8 字节序列 When 校验 txt 扩展名 Then 返回 false")
    void should_return_false_when_plain_text_not_decodable() {
        // 准备参数：0xFF 0xFE 不是合法 UTF-8 序列
        var content = new byte[] {(byte) 0xff, (byte) 0xfe, 0x00, 0x01};

        // 调用 + 断言
        assertThat(DocumentMagicBytes.matches(content, "txt")).isFalse();
    }

    @Test
    @DisplayName("Given 不支持的扩展名 When 校验 Then 返回 false")
    void should_return_false_when_extension_unsupported() {
        // 准备参数
        var content = "任意内容".getBytes(StandardCharsets.UTF_8);

        // 调用 + 断言
        assertThat(DocumentMagicBytes.matches(content, "exe")).isFalse();
    }

    @Test
    @DisplayName("Given magic 为 glTF 且版本为 2 的 12 字节头 When 校验 glb Then 返回 true")
    void should_return_true_when_glb_header_valid() {
        // 调用 + 断言
        assertThat(DocumentMagicBytes.matches(glbHeader(2), "glb")).isTrue();
        assertThat(DocumentMagicBytes.matches(glbHeader(2), "GLB")).isTrue();
    }

    @Test
    @DisplayName("Given glb 头版本不是 2、magic 不符或不足 12 字节 When 校验 glb Then 返回 false")
    void should_return_false_when_glb_header_invalid() {
        // 准备参数
        var wrongMagic = glbHeader(2);
        wrongMagic[0] = 'x';
        var truncated = Arrays.copyOf(glbHeader(2), 8);

        // 调用 + 断言
        assertThat(DocumentMagicBytes.matches(glbHeader(1), "glb")).isFalse();
        assertThat(DocumentMagicBytes.matches(wrongMagic, "glb")).isFalse();
        assertThat(DocumentMagicBytes.matches(truncated, "glb")).isFalse();
        assertThat(
                        DocumentMagicBytes.matches(
                                "%PDF-1.7 伪造".getBytes(StandardCharsets.UTF_8), "glb"))
                .isFalse();
    }

    @Test
    @DisplayName("Given asset.version 为 2.0 的 JSON When 校验 gltf Then 返回 true")
    void should_return_true_when_gltf_json_valid() {
        // 准备参数
        var content =
                """
                {"asset":{"version":"2.0","generator":"测试"},"nodes":[]}
                """
                        .getBytes(StandardCharsets.UTF_8);

        // 调用 + 断言
        assertThat(DocumentMagicBytes.matches(content, "gltf")).isTrue();
    }

    @Test
    @DisplayName("Given 版本非 2.0、缺 asset、非法 JSON 或二进制 When 校验 gltf Then 返回 false")
    void should_return_false_when_gltf_json_invalid() {
        // 调用 + 断言
        assertThat(DocumentMagicBytes.matches(utf8("{\"asset\":{\"version\":\"1.0\"}}"), "gltf"))
                .isFalse();
        assertThat(DocumentMagicBytes.matches(utf8("{\"asset\":{\"version\":2.0}}"), "gltf"))
                .isFalse();
        assertThat(DocumentMagicBytes.matches(utf8("{\"nodes\":[]}"), "gltf")).isFalse();
        assertThat(DocumentMagicBytes.matches(utf8("不是 JSON"), "gltf")).isFalse();
        assertThat(DocumentMagicBytes.matches(utf8("[1,2]"), "gltf")).isFalse();
        assertThat(DocumentMagicBytes.matches(glbHeader(2), "gltf")).isFalse();
    }

    private static byte[] glbHeader(int version) {
        // magic "glTF" + 小端 uint32 版本 + 小端 uint32 总长度
        return new byte[] {'g', 'l', 'T', 'F', (byte) version, 0, 0, 0, 0x64, 0, 0, 0};
    }

    private static byte[] utf8(String text) {
        return text.getBytes(StandardCharsets.UTF_8);
    }
}
