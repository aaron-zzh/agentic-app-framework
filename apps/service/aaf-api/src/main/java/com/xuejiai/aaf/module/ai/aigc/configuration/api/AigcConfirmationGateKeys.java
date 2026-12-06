package com.xuejiai.aaf.module.ai.aigc.configuration.api;

import java.util.Set;

/**
 * 蓝图 processPolicy.confirmationGateKeys 的门键词汇（唯一定义处）。
 *
 * <p>合法门键只有四类：
 *
 * <ul>
 *   <li>蓝图已声明的 actionKey（如 {@code package.generate}）：执行该动作前须人工确认；
 *   <li>{@code <槽位 templateKey>.adopt}：该槽位的候选须人工确认采用，未设此门的蓝图槽位由系统默认采用首个候选；
 *   <li>{@code <槽位 templateKey>.publish}：该槽位发布须人工确认；
 *   <li>平台生命周期键：{@link #PROJECT_ARCHIVE}、{@link #PROJECT_COMPLETE}。
 * </ul>
 *
 * <p>autoActionKeys 不属于本词汇，仍只能引用蓝图已声明的 actionKey。
 */
public final class AigcConfirmationGateKeys {

    /** 项目归档须确认。 */
    public static final String PROJECT_ARCHIVE = "project.archive";

    /** 项目完成须确认。 */
    public static final String PROJECT_COMPLETE = "project.complete";

    private static final String ADOPT_SUFFIX = ".adopt";
    private static final String PUBLISH_SUFFIX = ".publish";
    private static final Set<String> LIFECYCLE_KEYS = Set.of(PROJECT_ARCHIVE, PROJECT_COMPLETE);

    private AigcConfirmationGateKeys() {}

    /** 槽位候选须人工确认采用的门键。 */
    public static String adoptGate(String templateKey) {
        return templateKey + ADOPT_SUFFIX;
    }

    /** 槽位发布须人工确认的门键。 */
    public static String publishGate(String templateKey) {
        return templateKey + PUBLISH_SUFFIX;
    }

    /** 判断门键是否属于词汇：已声明动作、已存在槽位的 adopt/publish 门或平台生命周期键。 */
    public static boolean isValid(
            String gateKey, Set<String> actionKeys, Set<String> templateKeys) {
        if (gateKey == null || gateKey.isBlank()) {
            return false;
        }
        if (actionKeys.contains(gateKey) || LIFECYCLE_KEYS.contains(gateKey)) {
            return true;
        }
        return slotGate(gateKey, ADOPT_SUFFIX, templateKeys)
                || slotGate(gateKey, PUBLISH_SUFFIX, templateKeys);
    }

    private static boolean slotGate(String gateKey, String suffix, Set<String> templateKeys) {
        return gateKey.endsWith(suffix)
                && templateKeys.contains(gateKey.substring(0, gateKey.length() - suffix.length()));
    }
}
