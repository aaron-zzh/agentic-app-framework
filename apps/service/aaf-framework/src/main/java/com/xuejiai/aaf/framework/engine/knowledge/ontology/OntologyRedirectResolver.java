package com.xuejiai.aaf.framework.engine.knowledge.ontology;

import java.util.Collection;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;

/**
 * 本体项重定向链解析（纯函数）：快照构建与回填共用。
 *
 * <p>对每个非生效项沿 {@code redirect_to_id} 前进，直到遇到生效项；链路终止于没有重定向的非生效项（关系类型 DELETED）时结果为 null。链路成环立即失败。
 */
public final class OntologyRedirectResolver {

    private OntologyRedirectResolver() {}

    /**
     * @return 非生效项 ID → 最终生效项 ID（无法到达生效项时值为 null）；生效项不在结果中
     * @throws IllegalStateException 重定向成环
     */
    public static <T> Map<UUID, UUID> resolve(
            Collection<T> rows,
            Function<T, UUID> id,
            Function<T, String> status,
            Function<T, UUID> redirectTo) {
        var byId = new HashMap<UUID, T>();
        rows.forEach(row -> byId.put(id.apply(row), row));
        var result = new HashMap<UUID, UUID>();
        for (var row : rows) {
            if (OntologyStore.ACTIVE.equals(status.apply(row))) {
                continue;
            }
            var visited = new HashSet<UUID>();
            var current = row;
            while (current != null && !OntologyStore.ACTIVE.equals(status.apply(current))) {
                if (!visited.add(id.apply(current))) {
                    throw new IllegalStateException("本体重定向成环: " + id.apply(row));
                }
                var target = redirectTo.apply(current);
                current = target == null ? null : byId.get(target);
            }
            result.put(id.apply(row), current == null ? null : id.apply(current));
        }
        return Collections.unmodifiableMap(result);
    }
}
