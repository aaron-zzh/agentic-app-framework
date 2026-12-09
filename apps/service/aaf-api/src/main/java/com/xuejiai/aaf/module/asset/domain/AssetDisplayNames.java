package com.xuejiai.aaf.module.asset.domain;

import static com.xuejiai.aaf.common.exception.ExceptionUtil.exception;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;

import com.xuejiai.aaf.framework.engine.knowledge.importer.ModelAssetProfile;
import com.xuejiai.aaf.module.asset.ErrorCodeConstants;

/**
 * 动画与表情的中文显示名（AAF-133），持久化为 {@code asset_model.display_names}，结构 {@code
 * {"animations":{"Wave":"挥手"},"expressions":{"Angry":"生气"}}}。
 *
 * <p>键为解析得到的原名（动画为 {@link ModelAssetProfile#animationDrivenParts()} 的键，表情为 {@link
 * ModelAssetProfile#expressionNames()} 的元素），只为有显示名的原名写入；没有显示名的原名由前端回退原名。
 */
public record AssetDisplayNames(Map<String, String> animations, Map<String, String> expressions) {

    public static final String ANIMATIONS = "animations";
    public static final String EXPRESSIONS = "expressions";

    /** 显示名长度上限（字符）。 */
    public static final int MAX_LENGTH = 32;

    private static final AssetDisplayNames EMPTY = new AssetDisplayNames(Map.of(), Map.of());

    public AssetDisplayNames {
        animations = copy(animations);
        expressions = copy(expressions);
    }

    public static AssetDisplayNames empty() {
        return EMPTY;
    }

    /**
     * 校验管理员提交的显示名：只允许 animations、expressions 两个键；值为去首尾空白后非空、不超过 {@link #MAX_LENGTH}
     * 字符的字符串；原名必须属于 profile 的动画或表情。
     *
     * @param profile 本次写入后资产的解析概要；为空时任何原名都不合法
     */
    public static AssetDisplayNames validated(
            Map<String, Map<String, String>> submitted, ModelAssetProfile profile) {
        if (submitted == null) {
            return EMPTY;
        }
        for (var key : submitted.keySet()) {
            if (!ANIMATIONS.equals(key) && !EXPRESSIONS.equals(key)) {
                throw invalid("只允许 animations、expressions，不支持 " + key);
            }
        }
        return new AssetDisplayNames(
                validatedGroup(
                        "动画", submitted.get(ANIMATIONS), Set.copyOf(animationNames(profile))),
                validatedGroup(
                        "表情", submitted.get(EXPRESSIONS), Set.copyOf(expressionNames(profile))));
    }

    /**
     * 解析后对齐：保留新文件中仍存在的原名的已有显示名，移除不存在的原名，没有显示名的原名按内置词表补齐（词表没有的不写入）。
     * 结果按模型中的原名顺序排列。
     */
    public AssetDisplayNames reconcile(ModelAssetProfile profile) {
        return new AssetDisplayNames(
                aligned(animations, animationNames(profile), AssetDisplayNameDefaults::animation),
                aligned(
                        expressions,
                        expressionNames(profile),
                        AssetDisplayNameDefaults::expression));
    }

    /** 以提交的显示名覆盖当前同名原名的显示名，其余保留（创建时覆盖在词表补齐结果之上）。 */
    public AssetDisplayNames overlay(AssetDisplayNames submitted) {
        var mergedAnimations = new LinkedHashMap<>(animations);
        mergedAnimations.putAll(submitted.animations());
        var mergedExpressions = new LinkedHashMap<>(expressions);
        mergedExpressions.putAll(submitted.expressions());
        return new AssetDisplayNames(mergedAnimations, mergedExpressions);
    }

    /** profile 中的动画原名，按动画下标顺序。 */
    public static List<String> animationNames(ModelAssetProfile profile) {
        if (profile == null || profile.animationDrivenParts() == null) {
            return List.of();
        }
        return List.copyOf(profile.animationDrivenParts().keySet());
    }

    /** profile 中的表情原名，按首次出现顺序。 */
    public static List<String> expressionNames(ModelAssetProfile profile) {
        if (profile == null || profile.expressionNames() == null) {
            return List.of();
        }
        return List.copyOf(profile.expressionNames());
    }

    private static Map<String, String> validatedGroup(
            String label, Map<String, String> group, Set<String> allowed) {
        if (group == null) {
            return Map.of();
        }
        var result = new LinkedHashMap<String, String>();
        group.forEach(
                (name, value) -> {
                    if (name == null || !allowed.contains(name)) {
                        throw invalid(label + " " + name + " 不在当前模型中");
                    }
                    var display = value == null ? "" : value.strip();
                    if (display.isEmpty()) {
                        throw invalid(label + " " + name + " 的显示名不能为空");
                    }
                    if (display.length() > MAX_LENGTH) {
                        throw invalid(label + " " + name + " 的显示名超过 " + MAX_LENGTH + " 个字符");
                    }
                    result.put(name, display);
                });
        return result;
    }

    private static Map<String, String> aligned(
            Map<String, String> current,
            List<String> names,
            Function<String, Optional<String>> defaults) {
        var result = new LinkedHashMap<String, String>();
        for (var name : names) {
            var display = current.get(name);
            if (display == null) {
                display = defaults.apply(name).orElse(null);
            }
            if (display != null) {
                result.put(name, display);
            }
        }
        return result;
    }

    private static Map<String, String> copy(Map<String, String> source) {
        if (source == null || source.isEmpty()) {
            return Map.of();
        }
        var result = new LinkedHashMap<String, String>();
        source.forEach(
                (name, value) -> {
                    if (name != null && value != null) {
                        result.put(name, value);
                    }
                });
        return Collections.unmodifiableMap(result);
    }

    private static RuntimeException invalid(String reason) {
        return exception(ErrorCodeConstants.ASSET_MODEL_DISPLAY_NAME_INVALID, reason);
    }
}
