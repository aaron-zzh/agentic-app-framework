package com.xuejiai.aaf.framework.engine.knowledge.community;

import java.util.List;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;

import org.springframework.scheduling.TaskScheduler;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import com.xuejiai.aaf.framework.engine.knowledge.community.CommunityContracts.CommunityRunResult;
import com.xuejiai.aaf.framework.engine.knowledge.community.CommunityContracts.CommunityRunResult.Outcome;
import com.xuejiai.aaf.framework.engine.knowledge.community.KnowledgeCommunityStore.StaleBase;
import com.xuejiai.aaf.framework.engine.lease.DistributedLeasePort;
import com.xuejiai.aaf.framework.engine.lease.DistributedLeasePort.Lease;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/**
 * 社区重算调度：定时扫描待重算知识库，取得 {@code knowledge-community:{kbId}} 租约并定时续租，再交给 {@link
 * KnowledgeCommunityBuilder} 认领代际、计算与发布。
 *
 * <p>候选须满足防抖（标记满 {@code debounce}）、库内无待处理/处理中文档、无未完成图投影 outbox 且 NEO4J 投影已追平，避免在半张图上聚类。未取得租约返回
 * {@code SKIPPED_LEASE_HELD}；续租失败后 Builder 的 {@code requireCurrent} 守卫与 {@code lease_owner} 条件使后续写入失败，代际置 FAILED。
 *
 * <p>写法参照 aaf-api 的 {@code KnowledgeDocumentExecutionLeaseService}，framework 不依赖该类。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class KnowledgeCommunityScheduler {

    static final String LEASE_KEY_PREFIX = "knowledge-community:";

    private static final int BATCH_SIZE = 5;

    private final KnowledgeCommunityStore store;
    private final KnowledgeCommunityBuilder builder;
    private final DistributedLeasePort leasePort;
    private final TaskScheduler taskScheduler;
    private final KnowledgeCommunityProperties properties;

    private final String instanceId = UUID.randomUUID().toString();

    @Scheduled(
            fixedDelayString = "${aaf.knowledge.community.scan-delay-ms:60000}",
            initialDelayString = "${aaf.knowledge.community.initial-delay-ms:60000}")
    public void rebuildPending() {
        List<StaleBase> candidates;
        try {
            candidates = store.findStaleBases(properties.debounce(), BATCH_SIZE);
        } catch (RuntimeException failure) {
            log.warn("扫描待重算社区的知识库失败，原因={}", failure.getMessage());
            return;
        }
        for (var base : candidates) {
            try {
                var result = run(base);
                log.debug(
                        "社区重算结束，knowledgeBaseId={}, outcome={}", base.id(), result.outcome());
            } catch (RuntimeException failure) {
                log.warn(
                        "社区重算失败，保留待重算标记，knowledgeBaseId={}, 原因={}",
                        base.id(),
                        failure.getMessage());
            }
        }
    }

    /** 取得租约后执行一次计算；规模不足或无付费人时按读取值清除标记，等下一次图变更重新标记，避免每轮空转。 */
    CommunityRunResult run(StaleBase base) {
        var ownerId = instanceId + ':' + UUID.randomUUID();
        var acquired =
                leasePort.acquire(LEASE_KEY_PREFIX + base.id(), ownerId, properties.leaseTtl());
        if (acquired.isEmpty()) {
            return CommunityRunResult.skipped(base.id(), Outcome.SKIPPED_LEASE_HELD);
        }
        var lease = acquired.get();
        var currentLease = new AtomicReference<>(lease);
        var lost = new AtomicBoolean(false);
        ScheduledFuture<?> renewal = null;
        try {
            renewal = scheduleRenewal(base.id(), currentLease, lost);
            // 续租只延长有效期，fencingToken 不变；Builder 持有首次取得的租约做 requireCurrent 校验
            var result = builder.build(base.id(), lease);
            if (result.outcome() == Outcome.SKIPPED_TOO_SMALL
                    || result.outcome() == Outcome.SKIPPED_NO_PAYER) {
                store.clearStale(base.id(), base.staleAt());
            }
            return result;
        } finally {
            if (renewal != null) {
                renewal.cancel(false);
            }
            release(base.id(), currentLease.get());
        }
    }

    private ScheduledFuture<?> scheduleRenewal(
            Long knowledgeBaseId, AtomicReference<Lease> currentLease, AtomicBoolean lost) {
        return Objects.requireNonNull(
                taskScheduler.scheduleAtFixedRate(
                        () -> renew(knowledgeBaseId, currentLease, lost),
                        properties.leaseTtl().dividedBy(3)),
                "社区计算租约续期任务未创建");
    }

    private void renew(
            Long knowledgeBaseId, AtomicReference<Lease> currentLease, AtomicBoolean lost) {
        if (lost.get()) {
            return;
        }
        var current = currentLease.get();
        try {
            var renewed = leasePort.renew(current, properties.leaseTtl());
            if (renewed.isEmpty()) {
                lost.set(true);
                log.warn("社区计算租约续期失败，knowledgeBaseId={}", knowledgeBaseId);
                return;
            }
            currentLease.compareAndSet(current, renewed.get());
        } catch (RuntimeException failure) {
            lost.set(true);
            log.error("社区计算租约续期异常，knowledgeBaseId={}", knowledgeBaseId, failure);
        }
    }

    private void release(Long knowledgeBaseId, Lease lease) {
        try {
            leasePort.release(lease);
        } catch (RuntimeException failure) {
            log.warn("释放社区计算租约失败，knowledgeBaseId={}", knowledgeBaseId, failure);
        }
    }
}
