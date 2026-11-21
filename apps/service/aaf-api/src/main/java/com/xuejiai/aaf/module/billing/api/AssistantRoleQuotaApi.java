package com.xuejiai.aaf.module.billing.api;

/** 助理角色数上限只读契约；角色数是瞬时上限，不走权益累计扣减。 */
public interface AssistantRoleQuotaApi {

    /**
     * 读取用户当前订阅授予的单个助理角色数上限。
     *
     * <p>返回 {@code -1} 表示不限制；权益记录缺失或额度非正时返回 {@code 0}。本方法只读当前 {@code total}，不消费也不修改额度。
     */
    long assistantRoleLimit(Long userId);
}
