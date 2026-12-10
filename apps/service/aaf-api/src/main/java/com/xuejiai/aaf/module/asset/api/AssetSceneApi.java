package com.xuejiai.aaf.module.asset.api;

import java.io.InputStream;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * 供 3D 场景读取已解析资产（AAF-133 D28、D30）：已登录 + 当前工作区 + PARSED，不要求资产权限码。
 *
 * <p>调用方负责登录校验（控制器 {@code isAuthenticated()}，工具以调用者身份执行）；实现只在 {@code OrgContext} 当前组织与工作区范围内读取，
 * 无当前工作区时一律为空。结果只含场景展示字段，不含文件路径、哈希、修订号、知识库绑定等资产管理字段。
 */
public interface AssetSceneApi {

    /** 当前工作区已解析资产的简要列表，按更新时间倒序。 */
    List<SceneAssetSummary> listParsed();

    /** 按 stable_id 组装场景清单；不存在、未解析、已删除或不属于当前工作区时为空。 */
    Optional<SceneManifest> findManifest(UUID stableId);

    /** 打开场景用模型文件；条件同 {@link #findManifest}，不满足时为空。调用方负责关闭流。 */
    Optional<SceneModelFile> openFile(UUID stableId);

    /**
     * @param parentStableId 父模型 stable_id；完整模型为 null
     */
    record SceneAssetSummary(UUID stableId, String name, UUID parentStableId) {}

    /** 场景文件流；scene3d 不依赖 asset 的 service 包，故不直接返回资产管理侧的文件内容类型。 */
    record SceneModelFile(InputStream content, String fileName, String contentType, long size) {}
}
