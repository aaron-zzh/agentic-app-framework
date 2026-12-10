package com.xuejiai.aaf.module.asset.domain;

import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * 3D 场景配置的内置词表（AAF-133 D24）：解析时为新出现的原名生成默认配置。
 *
 * <ul>
 *   <li>部件：通用人形/机械部位词，去掉 {@code .L}/{@code .R}/{@code _L}/{@code _R}/{@code Left}/{@code Right}
 *       后缀后小写匹配，再按后缀加"左"/"右"前缀，如 {@code Hand.R} → 右手
 *   <li>动画：中文名与播放行为（循环、停在末帧）
 *   <li>表情：中文名
 *   <li>材质不内置：材质名多为无语义名，猜错比不填更糟
 * </ul>
 *
 * <p>均按原名大小写不敏感匹配；未命中时中文名为空，前端回退原名。
 */
public final class AssetSceneConfigDefaults {

    /** 部件原名（去左右后缀、小写）→ 中文名。 */
    private static final Map<String, String> PARTS =
            Map.ofEntries(
                    Map.entry("torso", "躯干"),
                    Map.entry("body", "身体"),
                    Map.entry("chest", "胸部"),
                    Map.entry("abdomen", "腹部"),
                    Map.entry("hips", "髋部"),
                    Map.entry("hip", "髋部"),
                    Map.entry("head", "头部"),
                    Map.entry("neck", "颈部"),
                    Map.entry("shoulder", "肩"),
                    Map.entry("arm", "臂"),
                    Map.entry("upperarm", "上臂"),
                    Map.entry("lowerarm", "前臂"),
                    Map.entry("forearm", "前臂"),
                    Map.entry("hand", "手"),
                    Map.entry("palm", "手掌"),
                    Map.entry("finger", "手指"),
                    Map.entry("leg", "腿"),
                    Map.entry("upperleg", "大腿"),
                    Map.entry("thigh", "大腿"),
                    Map.entry("lowerleg", "小腿"),
                    Map.entry("calf", "小腿"),
                    Map.entry("foot", "脚"),
                    Map.entry("eye", "眼睛"));

    /** 左右后缀（小写）→ 中文前缀，按顺序匹配。 */
    private static final List<Map.Entry<String, String>> SIDE_SUFFIXES =
            List.of(
                    Map.entry(".l", "左"),
                    Map.entry(".r", "右"),
                    Map.entry("_l", "左"),
                    Map.entry("_r", "右"),
                    Map.entry("left", "左"),
                    Map.entry("right", "右"));

    /** 动画原名（小写）→ 中文名。 */
    private static final Map<String, String> ANIMATIONS =
            Map.ofEntries(
                    Map.entry("idle", "待机"),
                    Map.entry("walking", "行走"),
                    Map.entry("walk", "行走"),
                    Map.entry("running", "奔跑"),
                    Map.entry("run", "奔跑"),
                    Map.entry("dance", "跳舞"),
                    Map.entry("wave", "挥手"),
                    Map.entry("punch", "出拳"),
                    Map.entry("thumbsup", "点赞"),
                    Map.entry("yes", "点头"),
                    Map.entry("no", "摇头"),
                    Map.entry("jump", "跳跃"),
                    Map.entry("walkjump", "边走边跳"),
                    Map.entry("sitting", "坐下"),
                    Map.entry("sit", "坐下"),
                    Map.entry("standing", "起立"),
                    Map.entry("stand", "起立"),
                    Map.entry("death", "倒地"),
                    Map.entry("die", "倒地"));

    /** 循环播放的动画（小写）。 */
    private static final Set<String> LOOPING_ANIMATIONS =
            Set.of("idle", "walking", "walk", "running", "run", "dance");

    /** 不循环且停在末帧的动画（小写）。 */
    private static final Set<String> HOLDING_ANIMATIONS = Set.of("sitting", "sit", "death", "die");

    /** 表情原名（小写）→ 中文名。 */
    private static final Map<String, String> EXPRESSIONS =
            Map.of(
                    "angry", "生气",
                    "surprised", "惊讶",
                    "sad", "难过",
                    "happy", "开心",
                    "neutral", "平静");

    private AssetSceneConfigDefaults() {}

    /** 部件原名对应的内置中文名，识别左右后缀。 */
    public static Optional<String> part(String name) {
        if (name == null) {
            return Optional.empty();
        }
        var lower = name.strip().toLowerCase(Locale.ROOT);
        for (var suffix : SIDE_SUFFIXES) {
            if (lower.length() > suffix.getKey().length() && lower.endsWith(suffix.getKey())) {
                var base =
                        trimSeparators(
                                lower.substring(0, lower.length() - suffix.getKey().length()));
                var word = PARTS.get(base);
                if (word != null) {
                    return Optional.of(suffix.getValue() + word);
                }
            }
        }
        return Optional.ofNullable(PARTS.get(lower));
    }

    /** 动画原名对应的默认配置：中文名（未命中为空）与播放行为，播放行为总是显式给出。 */
    public static AssetSceneConfig.AnimationConfig animation(String name) {
        var lower = name == null ? "" : name.toLowerCase(Locale.ROOT);
        return new AssetSceneConfig.AnimationConfig(
                ANIMATIONS.get(lower),
                LOOPING_ANIMATIONS.contains(lower),
                HOLDING_ANIMATIONS.contains(lower));
    }

    /** 表情原名对应的内置中文名。 */
    public static Optional<String> expression(String name) {
        return name == null
                ? Optional.empty()
                : Optional.ofNullable(EXPRESSIONS.get(name.toLowerCase(Locale.ROOT)));
    }

    /** 去掉 "Hand_Left" 一类名称在左右词前残留的分隔符。 */
    private static String trimSeparators(String value) {
        var end = value.length();
        while (end > 0 && ".-_ ".indexOf(value.charAt(end - 1)) >= 0) {
            end--;
        }
        return value.substring(0, end);
    }
}
