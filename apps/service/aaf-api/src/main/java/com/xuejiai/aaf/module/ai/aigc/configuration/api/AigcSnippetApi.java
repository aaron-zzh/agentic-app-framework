package com.xuejiai.aaf.module.ai.aigc.configuration.api;

import java.util.List;
import java.util.Optional;

/** 创作片段跨子模块只读边界：生成链按片段 ID 取风格文本与参考图。 */
public interface AigcSnippetApi {

    /** 读取用户可用的片段：本人创建或公开（含平台内置），否则抛出 NOT_FOUND。 */
    SnippetView requireUsable(Long snippetId, Long userId);

    /** 按组织与内置编码查找平台内置片段 ID。 */
    Optional<Long> findBuiltinId(Long orgId, String builtinCode);

    record SnippetView(Long id, String name, String content, List<Long> referenceMediaVersionIds) {

        public SnippetView {
            referenceMediaVersionIds =
                    referenceMediaVersionIds == null
                            ? List.of()
                            : List.copyOf(referenceMediaVersionIds);
        }
    }
}
