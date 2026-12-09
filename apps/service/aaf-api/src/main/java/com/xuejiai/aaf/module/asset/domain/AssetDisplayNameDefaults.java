package com.xuejiai.aaf.module.asset.domain;

import java.util.Locale;
import java.util.Map;
import java.util.Optional;

/**
 * 动画与表情的内置中文词表（AAF-133）：解析时为词表命中的原名自动填写显示名。
 *
 * <p>按原名大小写不敏感匹配，与前端 scene3d manifest 的显示名保持一致；词表没有的原名不写入，前端回退原名。
 */
public final class AssetDisplayNameDefaults {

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

    /** 表情原名（小写）→ 中文名。 */
    private static final Map<String, String> EXPRESSIONS =
            Map.of(
                    "angry", "生气",
                    "surprised", "惊讶",
                    "sad", "难过",
                    "happy", "开心",
                    "neutral", "平静");

    private AssetDisplayNameDefaults() {}

    /** 动画原名对应的内置中文名。 */
    public static Optional<String> animation(String name) {
        return lookup(ANIMATIONS, name);
    }

    /** 表情原名对应的内置中文名。 */
    public static Optional<String> expression(String name) {
        return lookup(EXPRESSIONS, name);
    }

    private static Optional<String> lookup(Map<String, String> dictionary, String name) {
        return name == null
                ? Optional.empty()
                : Optional.ofNullable(dictionary.get(name.toLowerCase(Locale.ROOT)));
    }
}
