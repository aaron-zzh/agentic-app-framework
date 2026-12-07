package com.xuejiai.aaf.module.knowledge.api;

import java.io.IOException;

import com.xuejiai.aaf.framework.engine.knowledge.importer.ImportResult;

/**
 * 派生文档的内容提供者。知识库处理 source_type=BUSINESS_OBJECT 且来源键匹配前缀的文档时，由提供者给出导入结果，不读存储文件。
 *
 * <p>前缀在全部提供者中唯一、以 ":" 结尾、不得与知识库保留前缀（文档库导入 "doc:"）互为前缀，启动时校验。
 */
public interface KnowledgeDerivedSourceProvider {

    /** 来源键前缀，如 "asset-model:"。 */
    String sourceKeyPrefix();

    /** 维护方显示名，如 "资产管理"；知识库据此提示"由{managedBy}维护"并拒绝写操作。 */
    String managedBy();

    /**
     * 按来源键生成派生内容（取来源对象当前内容，不按修订号取历史）。
     *
     * <p>来源对象不存在、已删除或不可用时抛 {@code NonRetryableTaskException}；解析异常按 IOException 抛出，由管道判文档失败。
     */
    ImportResult load(String sourceKey) throws IOException;
}
