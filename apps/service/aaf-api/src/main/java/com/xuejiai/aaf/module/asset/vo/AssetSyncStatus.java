package com.xuejiai.aaf.module.asset.vo;

import java.util.Collection;

/**
 * 资产在全部绑定知识库上的同步状态汇总，对应字典 {@code asset_sync_status}；只读计算，不落库。
 *
 * <p>优先级：同步失败 &gt; 内容过期 &gt; 同步中 &gt; 已同步；没有绑定为未同步。
 */
public enum AssetSyncStatus {
    /** 没有绑定知识库 */
    NONE,
    /** 存在待处理或处理中的派生文档 */
    SYNCING,
    /** 全部派生文档已完成且修订为最新 */
    SYNCED,
    /** 存在入库失败的派生文档 */
    FAILED,
    /** 存在修订落后于资产的派生文档（无写权限未重入库，D13） */
    STALE;

    /** 知识库文档状态：0 待处理、1 处理中、2 已完成、3 失败。 */
    private static final int DOCUMENT_FAILED = 3;

    private static final int DOCUMENT_COMPLETED = 2;

    /** 按绑定汇总同步状态。 */
    public static AssetSyncStatus summarize(Collection<AssetKnowledgeBindingVO> bindings) {
        if (bindings == null || bindings.isEmpty()) {
            return NONE;
        }
        var stale = false;
        var syncing = false;
        for (var binding : bindings) {
            var status = binding.status();
            if (status != null && status == DOCUMENT_FAILED) {
                return FAILED;
            }
            stale |= binding.stale();
            syncing |= status == null || status != DOCUMENT_COMPLETED;
        }
        if (stale) {
            return STALE;
        }
        return syncing ? SYNCING : SYNCED;
    }
}
