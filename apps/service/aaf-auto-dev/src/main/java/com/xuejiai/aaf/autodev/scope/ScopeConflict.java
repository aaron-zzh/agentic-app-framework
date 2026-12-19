package com.xuejiai.aaf.autodev.scope;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * 两个任务的写入范围是否冲突，决定它们能否同时运行。
 *
 * <p>判定偏保守，宁可少并发，也不放过冲突：取每个模式第一个通配符之前的字面前缀，转为路径段列表，任一方是另一方的前缀（含相等）即重叠；
 * 前缀为空表示整个项目，与任何任务冲突。路径段按小写比较，因为常见开发环境大小写不敏感。规划任务只读，没有范围，不与任何任务冲突。
 */
public final class ScopeConflict {

    private ScopeConflict() {}

    /**
     * @param exclusiveFiles 项目标记的独占文件模式，两个任务都可能改到同一个独占模式即冲突
     */
    public static boolean conflicts(
            List<String> scopeA, List<String> scopeB, List<String> exclusiveFiles) {
        if (scopeA.isEmpty() || scopeB.isEmpty()) {
            return false;
        }
        for (var a : scopeA) {
            for (var b : scopeB) {
                if (overlaps(prefix(a), prefix(b))) {
                    return true;
                }
            }
        }
        return sharesExclusive(scopeA, scopeB, exclusiveFiles);
    }

    private static boolean sharesExclusive(
            List<String> scopeA, List<String> scopeB, List<String> exclusiveFiles) {
        for (var exclusive : exclusiveFiles) {
            if (touches(scopeA, exclusive) && touches(scopeB, exclusive)) {
                return true;
            }
        }
        return false;
    }

    /** 任务的范围是否可能覆盖到该独占模式。 */
    private static boolean touches(List<String> scope, String exclusive) {
        var exclusivePrefix = prefix(exclusive);
        return scope.stream().anyMatch(pattern -> overlaps(prefix(pattern), exclusivePrefix));
    }

    private static boolean overlaps(List<String> a, List<String> b) {
        var common = Math.min(a.size(), b.size());
        return a.subList(0, common).equals(b.subList(0, common));
    }

    /** 第一个通配符之前的字面路径段。 */
    static List<String> prefix(String pattern) {
        var normalized = pattern.replace('\\', '/');
        if (normalized.startsWith("./")) {
            normalized = normalized.substring(2);
        }
        var segments = new ArrayList<String>();
        for (var segment : normalized.split("/")) {
            if (segment.isEmpty()) {
                continue;
            }
            if (hasWildcard(segment)) {
                break;
            }
            segments.add(segment.toLowerCase(Locale.ROOT));
        }
        return segments;
    }

    private static boolean hasWildcard(String segment) {
        return segment.indexOf('*') >= 0
                || segment.indexOf('?') >= 0
                || segment.indexOf('[') >= 0
                || segment.indexOf('{') >= 0;
    }
}
