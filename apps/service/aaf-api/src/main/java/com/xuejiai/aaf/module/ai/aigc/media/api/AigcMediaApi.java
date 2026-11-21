package com.xuejiai.aaf.module.ai.aigc.media.api;

import java.util.List;

/** AIGC 生成子域写入持久媒体的统一接口。 */
public interface AigcMediaApi {
    AigcMediaView createFromGeneratedFile(AigcGeneratedMediaCommand command);

    AigcMediaView createFromUploadedFile(AigcUploadedMediaCommand command);

    AigcMediaView getByVersionId(Long mediaVersionId, Long userId);

    /** 按生成子任务查询其产出的全部媒体当前版本，按创建顺序返回（首张即主输出）。 */
    List<Long> findCurrentVersionIdsBySourceTask(Long sourceTaskId, Long userId);

    void lockMediaForReference(Long mediaId, Long userId);

    void deleteExclusiveGeneratedByProject(Long projectId);
}
