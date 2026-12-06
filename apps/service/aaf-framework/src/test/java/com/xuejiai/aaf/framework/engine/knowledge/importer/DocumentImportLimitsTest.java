package com.xuejiai.aaf.framework.engine.knowledge.importer;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Map;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.boot.context.properties.source.MapConfigurationPropertySource;

class DocumentImportLimitsTest {

    @Test
    @DisplayName("Given 配置 max-model-bytes When 绑定导入限制 Then 取配置值且其余项保持默认")
    void should_bind_max_model_bytes_when_configured() {
        // 准备参数
        var source =
                new MapConfigurationPropertySource(
                        Map.of("aaf.knowledge.document-import.max-model-bytes", "1024"));

        // 调用
        var limits =
                new Binder(source)
                        .bindOrCreate("aaf.knowledge.document-import", DocumentImportLimits.class);

        // 断言
        assertThat(limits.maxModelBytes()).isEqualTo(1024L);
        assertThat(limits.maxPdfPages()).isEqualTo(200);
        assertThat(limits.maxZipEntries()).isEqualTo(1000);
    }

    @Test
    @DisplayName("Given 未配置 When 使用默认导入限制 Then 模型上限为 50 MB")
    void should_default_max_model_bytes_to_50_mb() {
        // 调用 + 断言
        assertThat(new DocumentImportLimits().maxModelBytes()).isEqualTo(50L * 1024 * 1024);
    }
}
