package com.xuejiai.aaf.framework.engine.knowledge.importer;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.ConstructorBinding;

/**
 * 文档导入解析期资源限制配置——AAF-114 #11410 加固各 {@link DocumentImporter} 的解析边界。
 *
 * <p>{@code maxModelBytes} 为 glTF 模型上限（AAF-131），框架中性键 {@code
 * aaf.knowledge.document-import.max-model-bytes}；解析与业务侧模型上传校验共用同一上限。
 */
@ConfigurationProperties(prefix = "aaf.knowledge.document-import")
public record DocumentImportLimits(
        int maxPdfPages,
        long parseTimeoutMillis,
        long maxCharacters,
        int maxZipEntries,
        long maxModelBytes) {

    /** 存在无参构造器时须显式指定绑定构造器，否则 Spring Boot 按 JavaBean 绑定，记录无 setter 导致配置值被忽略。 */
    @ConstructorBinding
    public DocumentImportLimits {
        if (maxPdfPages <= 0) maxPdfPages = 200;
        if (parseTimeoutMillis <= 0) parseTimeoutMillis = 30_000;
        if (maxCharacters <= 0) maxCharacters = 200_000;
        if (maxZipEntries <= 0) maxZipEntries = 1000;
        if (maxModelBytes <= 0) maxModelBytes = 50L * 1024 * 1024;
    }

    public DocumentImportLimits() {
        this(0, 0, 0, 0, 0);
    }
}
