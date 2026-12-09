package com.xuejiai.aaf.module.knowledge.api;

import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 由业务对象派生的知识文档的维护入口；派生文档在知识库侧只读，只能经此接口变更。
 *
 * <p>所有方法只作用于 source_type=BUSINESS_OBJECT 且来源键以已登记 {@link KnowledgeDerivedSourceProvider}
 * 前缀开头的文档；入参前缀未登记时抛 BAD_REQUEST，文档库导入（doc:）等其他来源不受此接口影响。只供派生提供方模块调用。
 */
public interface KnowledgeDerivedDocumentApi {

    /** 校验当前操作者对每个知识库有写权限（UPDATE，默认访问模式）；任一不满足即抛异常。用于解析前快速失败。 */
    void requireWritable(Collection<Long> knowledgeBaseIds);

    /** 返回其中当前操作者有写权限的知识库 ID；不抛异常。用于重入库只作用于可写知识库。 */
    Set<Long> filterWritable(Collection<Long> knowledgeBaseIds);

    /**
     * 让知识库中该对象的派生文档对齐到给定修订。
     *
     * <p>同来源键文档已存在时只同步标题与大小（幂等，含 PENDING 文档）；否则在执行租约内撤回该库中同对象前缀的旧派生文档，再新建 PENDING
     * 文档并在事务提交后入队。内部再次校验当前操作者对该知识库有 UPDATE 权限。旧文档正在处理时抛 {@code
     * TaskExecutionInProgressException}，调用方转 409。须在事务中调用。
     */
    DerivedDocumentView ensure(DerivedDocumentCommand command);

    /** 系统更新该对象全部派生文档的标题，不重入库、不产生费用；不要求写权限，记操作审计。 */
    void rename(DerivedObjectRef ref, String title, String reason);

    /**
     * 系统撤回指定知识库中该对象的全部派生文档：清理分块、向量、事实与图投影。
     *
     * <p>不要求当前操作者对该知识库仍有写权限，记操作审计；不存在时静默返回。文档正在处理时抛 {@code
     * TaskExecutionInProgressException}。须在事务中调用。
     */
    void revoke(Long knowledgeBaseId, DerivedObjectRef ref, String reason);

    /** 跨知识库列出该对象的全部派生文档；无读权限的知识库名称以"无权查看的知识库"代替。 */
    List<DerivedDocumentView> list(DerivedObjectRef ref);

    /**
     * {@link #list} 的批量版本：一次查询同一提供者下多个对象的派生文档，按对象 ID 分组；没有派生文档的对象不出现在结果中。 用于列表页按当前页汇总同步状态，避免逐行查询。
     */
    Map<String, List<DerivedDocumentView>> listByObjects(
            String providerPrefix, Collection<String> objectIds);

    /** 知识库侧读取：校验知识库读权限、文档属于该库、来源键以 providerPrefix 开头且为 BUSINESS_OBJECT；否则拒绝或不存在。 */
    DerivedDocumentView requireReadable(
            Long knowledgeBaseId, Long documentId, String providerPrefix);

    /** 批量版本：校验知识库读权限一次，只返回其中属于该库且满足前缀与来源类型的文档。 */
    List<DerivedDocumentView> listReadable(
            Long knowledgeBaseId, Collection<Long> documentIds, String providerPrefix);

    /** 派生对象引用：providerPrefix 如 "asset-model:"，objectId 如资产 stable_id（不得含 ":"）。 */
    record DerivedObjectRef(String providerPrefix, String objectId) {

        /** 对象前缀 "{providerPrefix}{objectId}:"，用于在库内定位该对象的所有修订。 */
        public String objectPrefix() {
            return providerPrefix + objectId + ":";
        }

        /** 指定修订的来源键 "{objectPrefix}r{revision}"。 */
        public String sourceKey(int revision) {
            return objectPrefix() + "r" + revision;
        }
    }

    record DerivedDocumentCommand(
            Long knowledgeBaseId,
            DerivedObjectRef ref,
            int revision,
            String title,
            String fileType,
            long fileSize) {}

    record DerivedDocumentView(
            Long documentId,
            Long knowledgeBaseId,
            String knowledgeBaseName,
            String sourceKey,
            int revision,
            Integer status,
            String errorMessage,
            LocalDateTime updateTime) {}
}
