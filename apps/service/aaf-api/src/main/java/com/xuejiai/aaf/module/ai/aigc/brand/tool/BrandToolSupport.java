package com.xuejiai.aaf.module.ai.aigc.brand.tool;

import java.math.BigInteger;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Supplier;

import com.xuejiai.aaf.framework.intelligent.agent.port.ToolInvocationPort.ToolInvocation;
import com.xuejiai.aaf.framework.org.OrgContext;
import com.xuejiai.aaf.framework.security.PermissionExecutionService;

/**
 * 品牌资料工具共用的受信范围与参数校验。
 *
 * <p>工具在 boundedElastic 线程执行，没有 HTTP 请求的安全与组织上下文：以 InvocationContext 冻结的
 * userId/tenantId/workspaceId 调用 {@link PermissionExecutionService#runAsOwner} 与 {@link
 * OrgContext#runIfAbsent} 建立上下文， 只以调用用户自己的身份执行 CRUD 安全管线，不提权、不接受模型传入的范围参数。
 */
final class BrandToolSupport {

    /** 品牌资料版本文本字段的数据库长度上限（VARCHAR(1000)）。 */
    static final int VERSION_TEXT_MAX = 1000;

    /** 品牌名称数据库长度上限。 */
    static final int NAME_MAX = 200;

    /** 行业数据库长度上限。 */
    static final int INDUSTRY_MAX = 64;

    private BrandToolSupport() {}

    /** InvocationContext 中服务端冻结的调用范围。 */
    record Scope(Long userId, Long orgId, Long workspaceId) {}

    static Scope scope(ToolInvocation invocation, String toolName) {
        var context = invocation.context();
        var workspaceId = context.workspaceId();
        if (workspaceId == null) {
            throw new IllegalArgumentException(toolName + " 需要 InvocationContext 绑定 workspaceId");
        }
        return new Scope(
                trustedId(context.userId().value(), "可信 userId"),
                trustedId(context.tenantId().value(), "可信 orgId"),
                workspaceId);
    }

    /** 以调用用户自己的身份与组织上下文执行。 */
    static <T> T runAsCaller(
            PermissionExecutionService permissionExecutionService,
            Scope scope,
            String toolName,
            Supplier<T> supplier) {
        return permissionExecutionService.runAsOwner(
                scope.userId(),
                "agent-tool:" + toolName,
                () -> OrgContext.runIfAbsent(scope.orgId(), scope.workspaceId(), supplier));
    }

    static void requireKnownArguments(
            Map<String, Object> arguments, Set<String> allowed, String toolName) {
        for (var key : arguments.keySet()) {
            if (!allowed.contains(key)) {
                throw new IllegalArgumentException(toolName + " 不接受参数: " + key);
            }
        }
    }

    /** 必填正整数参数。 */
    static long requiredPositiveLong(Map<String, Object> arguments, String field) {
        var value = optionalPositiveLong(arguments, field);
        if (value == null) {
            throw new IllegalArgumentException("缺少必填参数 " + field);
        }
        return value;
    }

    /** 可选正整数参数；未传返回 null。 */
    static Long optionalPositiveLong(Map<String, Object> arguments, String field) {
        if (!arguments.containsKey(field) || arguments.get(field) == null) {
            return null;
        }
        var value = integral(arguments.get(field), field);
        if (value < 1) {
            throw new IllegalArgumentException(field + " 必须是正整数");
        }
        return value;
    }

    /** 可选非负整数参数；未传返回 null。 */
    static Integer optionalNonNegativeInt(Map<String, Object> arguments, String field) {
        if (!arguments.containsKey(field) || arguments.get(field) == null) {
            return null;
        }
        var value = integral(arguments.get(field), field);
        if (value < 0 || value > Integer.MAX_VALUE) {
            throw new IllegalArgumentException(field + " 必须是非负整数");
        }
        return (int) value;
    }

    /**
     * 可选文本参数：未传返回 null；传入时去除首尾空白并校验长度，空串原样返回（由调用方解释为清空）。
     *
     * <p>长度按 Unicode 码点计算，与 PostgreSQL VARCHAR 的字符计数一致。
     */
    static String optionalText(Map<String, Object> arguments, String field, int maxLength) {
        if (!arguments.containsKey(field) || arguments.get(field) == null) {
            return null;
        }
        if (!(arguments.get(field) instanceof String text)) {
            throw new IllegalArgumentException(field + " 必须是字符串");
        }
        var trimmed = text.strip();
        if (trimmed.codePointCount(0, trimmed.length()) > maxLength) {
            throw new IllegalArgumentException(field + " 长度不能超过 " + maxLength);
        }
        return trimmed;
    }

    /** 可选正整数数组参数：未传返回 null；去重并保持顺序。 */
    static List<Long> optionalPositiveLongList(
            Map<String, Object> arguments, String field, int maxItems) {
        if (!arguments.containsKey(field) || arguments.get(field) == null) {
            return null;
        }
        if (!(arguments.get(field) instanceof List<?> items)) {
            throw new IllegalArgumentException(field + " 必须是整数数组");
        }
        if (items.size() > maxItems) {
            throw new IllegalArgumentException(field + " 最多 " + maxItems + " 项");
        }
        var values = new LinkedHashSet<Long>();
        for (var item : items) {
            var value = integral(item, field);
            if (value < 1) {
                throw new IllegalArgumentException(field + " 只能包含正整数");
            }
            values.add(value);
        }
        return new ArrayList<>(values);
    }

    private static long integral(Object value, String field) {
        return switch (value) {
            case Integer number -> number;
            case Long number -> number;
            case Short number -> number;
            case BigInteger number when number.bitLength() < Long.SIZE -> number.longValue();
            case Number number
                    when Double.isFinite(number.doubleValue())
                            && number.doubleValue() == Math.rint(number.doubleValue())
                            && Math.abs(number.doubleValue()) < 9.0e15 ->
                    number.longValue();
            case null, default -> throw new IllegalArgumentException(field + " 必须是整数");
        };
    }

    private static long trustedId(String value, String field) {
        Objects.requireNonNull(value, field + " 不能为空");
        try {
            var parsed = Long.parseLong(value);
            if (parsed > 0) {
                return parsed;
            }
        } catch (NumberFormatException ignored) {
            // 统一在下方拒绝无效稳定身份。
        }
        throw new IllegalStateException(field + " 不是正整数");
    }
}
