package com.xuejiai.aaf.module.asset.domain;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class AssetModelFormatTest {

    @Test
    @DisplayName("Given glb 与 gltf 文件名 When 识别格式 Then 返回格式与规范化 MIME，大小写不敏感")
    void should_resolve_format_when_model_file_name() {
        // 调用 + 断言
        assertThat(AssetModelFormat.fromFileName("RobotExpressive.GLB"))
                .contains(AssetModelFormat.GLB);
        assertThat(AssetModelFormat.GLB.contentType()).isEqualTo("model/gltf-binary");
        assertThat(AssetModelFormat.fromExtension("gltf")).contains(AssetModelFormat.GLTF);
        assertThat(AssetModelFormat.GLTF.contentType()).isEqualTo("model/gltf+json");
        assertThat(AssetModelFormat.contentTypes())
                .containsExactlyInAnyOrder("model/gltf-binary", "model/gltf+json");
    }

    @Test
    @DisplayName("Given 非模型或无扩展名文件 When 识别格式 Then 返回空")
    void should_return_empty_when_not_model_file() {
        // 调用 + 断言
        assertThat(AssetModelFormat.fromFileName("manual.pdf")).isEmpty();
        assertThat(AssetModelFormat.fromFileName("model")).isEmpty();
        assertThat(AssetModelFormat.fromExtension(null)).isEmpty();
    }
}
