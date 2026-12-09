package com.xuejiai.aaf.module.ai.role;

import java.util.List;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.common.util.JsonUtils;

/** ai_role.welcome_suggestions 的 JSON 对象数组读写与校验。 */
final class RoleWelcomeSuggestionJson {

    /** 单个角色最多配置的建议数量。 */
    static final int MAX_ITEMS = 6;

    /** 单条建议 prompt 的最大字数。 */
    static final int MAX_PROMPT_LENGTH = 100;

    private RoleWelcomeSuggestionJson() {}

    /** 校验后序列化；空集合写 null，表示未配置。 */
    static String write(List<RoleWelcomeSuggestion> suggestions) {
        if (suggestions == null || suggestions.isEmpty()) {
            return null;
        }
        if (suggestions.size() > MAX_ITEMS) {
            throw new BusinessException(
                    GlobalErrorCode.BAD_REQUEST, "欢迎建议最多 %d 项".formatted(MAX_ITEMS));
        }
        var normalized =
                suggestions.stream()
                        .map(RoleWelcomeSuggestionJson::normalize)
                        .toList();
        return JsonUtils.toJsonString(normalized);
    }

    static List<RoleWelcomeSuggestion> read(String json) {
        if (json == null || json.isBlank()) {
            return List.of();
        }
        try {
            return JsonUtils.parseArray(json, RoleWelcomeSuggestion.class);
        } catch (RuntimeException failure) {
            throw new IllegalStateException("ai_role.welcome_suggestions 必须是建议对象 JSON 数组", failure);
        }
    }

    private static RoleWelcomeSuggestion normalize(RoleWelcomeSuggestion suggestion) {
        var prompt = suggestion == null ? null : trimToNull(suggestion.prompt());
        if (prompt == null) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "欢迎建议的 prompt 不能为空");
        }
        if (prompt.codePointCount(0, prompt.length()) > MAX_PROMPT_LENGTH) {
            throw new BusinessException(
                    GlobalErrorCode.BAD_REQUEST,
                    "欢迎建议的 prompt 不能超过 %d 字".formatted(MAX_PROMPT_LENGTH));
        }
        return new RoleWelcomeSuggestion(
                prompt, trimToNull(suggestion.title()), trimToNull(suggestion.description()));
    }

    private static String trimToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}
