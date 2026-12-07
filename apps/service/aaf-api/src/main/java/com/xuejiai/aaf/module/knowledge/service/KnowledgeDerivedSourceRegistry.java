package com.xuejiai.aaf.module.knowledge.service;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import org.springframework.stereotype.Component;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.module.knowledge.api.KnowledgeDerivedSourceProvider;
import com.xuejiai.aaf.module.knowledge.domain.KnowledgeDocument;

/**
 * 派生来源提供者注册表：按来源键前缀找到派生文档的提供者。
 *
 * <p>启动时校验前缀非空、以 ":" 结尾、彼此不互为前缀，且不与文档库导入的保留前缀 {@code doc:} 互为前缀；校验失败启动失败。
 */
@Component
public class KnowledgeDerivedSourceRegistry {

    /** 派生文档与文档库导入共用的来源类型。 */
    static final String DERIVED_SOURCE_TYPE = "BUSINESS_OBJECT";

    /** 文档库导入来源键的保留前缀。 */
    static final String RESERVED_LIBRARY_PREFIX = "doc:";

    private final List<KnowledgeDerivedSourceProvider> providers;

    public KnowledgeDerivedSourceRegistry(List<KnowledgeDerivedSourceProvider> providers) {
        var checked = new ArrayList<KnowledgeDerivedSourceProvider>();
        for (var provider : providers) {
            var prefix = provider.sourceKeyPrefix();
            if (prefix == null || prefix.length() < 2 || !prefix.endsWith(":")) {
                throw new IllegalStateException("派生来源前缀必须非空且以 \":\" 结尾：" + prefix);
            }
            if (overlaps(prefix, RESERVED_LIBRARY_PREFIX)) {
                throw new IllegalStateException("派生来源前缀与文档库导入保留前缀冲突：" + prefix);
            }
            for (var existing : checked) {
                if (overlaps(prefix, existing.sourceKeyPrefix())) {
                    throw new IllegalStateException(
                            "派生来源前缀重复或互为前缀：%s、%s"
                                    .formatted(prefix, existing.sourceKeyPrefix()));
                }
            }
            if (provider.managedBy() == null || provider.managedBy().isBlank()) {
                throw new IllegalStateException("派生来源缺少维护方名称：" + prefix);
            }
            checked.add(provider);
        }
        this.providers = List.copyOf(checked);
    }

    /** 返回已登记前缀对应的提供者；前缀未登记时抛 BAD_REQUEST。 */
    public KnowledgeDerivedSourceProvider requireRegistered(String prefix) {
        return providers.stream()
                .filter(provider -> provider.sourceKeyPrefix().equals(prefix))
                .findFirst()
                .orElseThrow(
                        () -> new BusinessException(GlobalErrorCode.BAD_REQUEST, "未登记的派生来源"));
    }

    /** 文档为 BUSINESS_OBJECT 且来源键以已登记前缀开头时返回其提供者。 */
    public Optional<KnowledgeDerivedSourceProvider> find(KnowledgeDocument document) {
        if (document == null
                || !DERIVED_SOURCE_TYPE.equals(document.getSourceType())
                || document.getSourceKey() == null) {
            return Optional.empty();
        }
        return providers.stream()
                .filter(provider -> document.getSourceKey().startsWith(provider.sourceKeyPrefix()))
                .findFirst();
    }

    /** 派生文档的维护方名称；非派生文档为 null。 */
    public String managedBy(KnowledgeDocument document) {
        return find(document).map(KnowledgeDerivedSourceProvider::managedBy).orElse(null);
    }

    /** 派生文档拒绝知识库侧写操作，提示由维护方维护。 */
    public void requireNotDerived(KnowledgeDocument document) {
        var managedBy = managedBy(document);
        if (managedBy != null) {
            throw new BusinessException(
                    GlobalErrorCode.BAD_REQUEST, "该文档由%s维护，不能在知识库中修改".formatted(managedBy));
        }
    }

    private static boolean overlaps(String left, String right) {
        return left.startsWith(right) || right.startsWith(left);
    }
}
