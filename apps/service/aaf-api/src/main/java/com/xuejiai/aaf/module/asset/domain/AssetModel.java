package com.xuejiai.aaf.module.asset.domain;

import static com.xuejiai.aaf.common.exception.ExceptionUtil.exception;

import java.util.List;
import java.util.Objects;
import java.util.UUID;

import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.annotations.SQLDelete;
import org.hibernate.type.SqlTypes;

import com.xuejiai.aaf.common.model.BaseEntity;
import com.xuejiai.aaf.framework.engine.knowledge.importer.ModelAssetProfile;
import com.xuejiai.aaf.module.asset.ErrorCodeConstants;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.Setter;

/**
 * 3D 模型资产：模型文件、元信息与解析概要的唯一真理源（AAF-133）。
 *
 * <p>知识库中的派生文档以 {@code asset-model:{stableId}:r{derivedRevision}} 为来源键；派生内容变化时修订号加一。
 * 解析状态、概要、模型名与节点名只能经 {@link #markParsed}、{@link #markFailed} 修改，父模型与挂载节点只能经 {@link #assignParent}
 * 修改。场景配置只能经 {@link #markParsed}（对齐）与 {@link #changeSceneConfig} 修改。
 */
@Getter
@Setter
@Entity
@Table(name = "asset_model")
@SQLDelete(
        sql = "UPDATE asset_model SET deleted = true, delete_time = CURRENT_TIMESTAMP WHERE id = ?")
public class AssetModel extends BaseEntity {

    /** parse_message 列长度 */
    private static final int PARSE_MESSAGE_MAX_LENGTH = 500;

    @Column(name = "stable_id", nullable = false, unique = true, updatable = false)
    private UUID stableId = UUID.randomUUID();

    /**
     * 乐观锁版本：覆盖 {@link BaseEntity} 中的普通版本列，使事务外解析后的写入在 flush 时校验版本。
     *
     * <p>写法与 {@code AigcProjectSchedule} 一致。
     */
    @Version
    @Column(name = "version", nullable = false)
    private Integer version = 0;

    /** 父模型 ID；为空表示完整模型，父子同工作区由复合外键保证 */
    @Column(name = "parent_id")
    private Long parentId;

    /** 在父模型中的挂载节点名；无父模型时必须为空 */
    @Column(name = "mount_node", length = 100)
    private String mountNode;

    @Column(name = "name", nullable = false, length = 200)
    private String name;

    @Column(name = "description", length = 2000)
    private String description;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "tags", nullable = false, columnDefinition = "jsonb")
    private List<String> tags = List.of();

    /** 3D 场景配置；解析成功时经 {@link #markParsed} 对齐，管理员经 {@link #changeSceneConfig} 修改 */
    @Setter(AccessLevel.NONE)
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "scene_config", nullable = false, columnDefinition = "jsonb")
    private AssetSceneConfig sceneConfig = AssetSceneConfig.empty();

    /** 系统文件 ID，经 FileStoragePort.retain 持有引用 */
    @Column(name = "file_id", nullable = false)
    private Long fileId;

    @Column(name = "file_path", nullable = false, length = 1000)
    private String filePath;

    /** 上传时的原文件名，作为模型名缺省来源 */
    @Column(name = "file_name", nullable = false, length = 255)
    private String fileName;

    /** {@link AssetModelFormat} 名称 */
    @Column(name = "format", nullable = false, length = 8)
    private String format;

    @Column(name = "file_size", nullable = false)
    private Long fileSize;

    /** 文件内容 SHA-256 */
    @Column(name = "content_hash", nullable = false, length = 64)
    private String contentHash;

    /** 解析概要；从未解析成功时为空 */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "profile", columnDefinition = "jsonb")
    private ModelAssetProfile profile;

    /** 解析得到的模型名，即图谱 MODEL 实体名 */
    @Column(name = "model_name", length = 60)
    private String modelName;

    /** 解析得到的部件与骨骼节点名，用于校验子模型挂载节点 */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "node_names", columnDefinition = "jsonb")
    private List<String> nodeNames;

    /** {@link AssetParseStatus} 名称 */
    @Column(name = "parse_status", nullable = false, length = 16)
    private String parseStatus;

    @Column(name = "parse_message", length = PARSE_MESSAGE_MAX_LENGTH)
    private String parseMessage;

    /** 派生内容修订号，从 1 开始 */
    @Column(name = "derived_revision", nullable = false)
    private Integer derivedRevision = 1;

    /** 缩略图路径，本期不生成 */
    @Column(name = "thumbnail_path", length = 1000)
    private String thumbnailPath;

    /** 派生内容修订号加一；描述、文件内容、组成变化、重新解析或重新同步时调用。 */
    public void nextRevision() {
        derivedRevision = Math.incrementExact(derivedRevision == null ? 1 : derivedRevision);
    }

    /**
     * 记录解析成功：写入概要、模型名与节点名，清空失败原因；场景配置按新概要对齐（保留仍存在的原名的已有配置、移除不存在的、按词表补默认配置）。
     */
    public void markParsed(ModelAssetProfile profile, String modelName, List<String> nodeNames) {
        this.profile = Objects.requireNonNull(profile, "profile");
        this.modelName = Objects.requireNonNull(modelName, "modelName");
        this.nodeNames = nodeNames == null ? List.of() : List.copyOf(nodeNames);
        this.parseStatus = AssetParseStatus.PARSED.name();
        this.parseMessage = null;
        this.sceneConfig = currentSceneConfig().reconcile(profile);
    }

    /**
     * 修改场景配置；调用方已按当前概要校验。
     *
     * @return 派生内容是否变化：只比较进入派生文档的四组中文名（D31），变化时调用方递增派生修订号；播放行为与业务属性变化只保存不入库
     */
    public boolean changeSceneConfig(AssetSceneConfig sceneConfig) {
        var next = Objects.requireNonNull(sceneConfig, "sceneConfig");
        var current = currentSceneConfig();
        if (next.equals(current)) {
            return false;
        }
        this.sceneConfig = next;
        return !next.knowledgeNames().equals(current.knowledgeNames());
    }

    private AssetSceneConfig currentSceneConfig() {
        return sceneConfig == null ? AssetSceneConfig.empty() : sceneConfig;
    }

    /** 记录解析失败：保留曾解析成功的概要、模型名与节点名，只更新状态与原因。 */
    public void markFailed(String message) {
        this.parseStatus = AssetParseStatus.FAILED.name();
        this.parseMessage = truncate(message);
    }

    /** 替换模型文件；解析结果由调用方随后经 {@link #markParsed} 或 {@link #markFailed} 写入。 */
    public void replaceFile(
            Long fileId,
            String filePath,
            String fileName,
            AssetModelFormat format,
            long fileSize,
            String contentHash) {
        this.fileId = Objects.requireNonNull(fileId, "fileId");
        this.filePath = Objects.requireNonNull(filePath, "filePath");
        this.fileName = Objects.requireNonNull(fileName, "fileName");
        this.format = Objects.requireNonNull(format, "format").name();
        this.fileSize = fileSize;
        this.contentHash = Objects.requireNonNull(contentHash, "contentHash");
    }

    /**
     * 设置父模型与挂载节点，空白挂载节点视为未填写。
     *
     * <p>父模型存在性、循环与挂载节点取值由层级服务在层级锁内校验；本方法只守护"无父模型不能填挂载节点"。
     */
    public void assignParent(Long parentId, String mountNode) {
        var normalizedMountNode = normalizeMountNode(mountNode);
        if (parentId == null && normalizedMountNode != null) {
            throw exception(ErrorCodeConstants.ASSET_MODEL_MOUNT_NODE_WITHOUT_PARENT);
        }
        this.parentId = parentId;
        this.mountNode = normalizedMountNode;
    }

    /** 挂载节点规范化：去首尾空白，空白视为未填写。 */
    public static String normalizeMountNode(String mountNode) {
        return mountNode == null || mountNode.isBlank() ? null : mountNode.trim();
    }

    /** 是否解析成功。 */
    public boolean isParsed() {
        return AssetParseStatus.PARSED.name().equals(parseStatus);
    }

    /** 节点名是否属于本模型最近一次成功解析的部件与骨骼节点。 */
    public boolean containsNode(String nodeName) {
        return nodeName != null && nodeNames != null && nodeNames.contains(nodeName);
    }

    private static String truncate(String message) {
        if (message == null || message.length() <= PARSE_MESSAGE_MAX_LENGTH) {
            return message;
        }
        return message.substring(0, PARSE_MESSAGE_MAX_LENGTH);
    }
}
