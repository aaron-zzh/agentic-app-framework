package com.xuejiai.aaf.module.asset.service;

import static com.xuejiai.aaf.common.exception.ExceptionUtil.exception;
import static com.xuejiai.aaf.module.asset.ErrorCodeConstants.ASSET_MODEL_FILE_CONTENT_INVALID;
import static com.xuejiai.aaf.module.asset.ErrorCodeConstants.ASSET_MODEL_FILE_TOO_LARGE;
import static com.xuejiai.aaf.module.asset.ErrorCodeConstants.ASSET_MODEL_FILE_TYPE_UNSUPPORTED;

import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.security.DigestInputStream;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;

import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.framework.engine.knowledge.importer.DocumentImportLimits;
import com.xuejiai.aaf.framework.engine.knowledge.security.DocumentMagicBytes;
import com.xuejiai.aaf.framework.storage.StorageException;
import com.xuejiai.aaf.framework.storage.UploadLimits;
import com.xuejiai.aaf.module.asset.domain.AssetModelFormat;
import com.xuejiai.aaf.module.asset.vo.AssetModelFileVO;
import com.xuejiai.aaf.module.system.file.api.FileStoragePort;
import com.xuejiai.aaf.module.system.file.enums.FileStoragePurpose;

import lombok.RequiredArgsConstructor;

/**
 * 模型文件上传与校验。
 *
 * <p>上传端点与资产创建、替换共用同一套规则：大小不超过 {@link DocumentImportLimits#maxModelBytes()}、MIME 属于 {@link
 * AssetModelFormat}、文件头符合 {@link DocumentMagicBytes} 的 glb/gltf 规则。{@link #resolveModelFile}
 * 重读存储对象文件头， 不信任登记的 MIME，覆盖不经上传端点（如 OSS 预签名直传）进入的文件。
 */
@Service
@RequiredArgsConstructor
public class AssetModelFileService {

    private static final long BYTES_PER_MB = 1024L * 1024;
    private static final int READ_BUFFER_SIZE = 8192;

    private final FileStoragePort fileStoragePort;
    private final DocumentImportLimits importLimits;

    /**
     * 上传模型文件：先按声明大小判断超限（不读取内容），再校验文件头，最后以规范化 MIME 和模型专用限制走统一上传策略。
     *
     * <p>校验全部在写存储之前完成，失败不留存储对象；上传仍经 UploadPolicy 校验类型白名单与主动内容。
     */
    public AssetModelFileVO upload(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw exception(GlobalErrorCode.BAD_REQUEST);
        }
        var format =
                AssetModelFormat.fromFileName(file.getOriginalFilename())
                        .orElseThrow(() -> exception(ASSET_MODEL_FILE_TYPE_UNSUPPORTED));
        requireWithinLimit(file.getSize());
        if (!DocumentMagicBytes.matches(readUploadHeader(file, format), format.extension())) {
            throw exception(ASSET_MODEL_FILE_CONTENT_INVALID);
        }
        var limits = new UploadLimits(AssetModelFormat.contentTypes(), maxModelBytes());
        var stored =
                fileStoragePort.uploadCurrent(
                        new ContentTypeOverrideFile(file, format.contentType()),
                        FileStoragePurpose.MASTER,
                        limits);
        return new AssetModelFileVO(
                stored.fileId(),
                stored.originalName(),
                format.name(),
                stored.size(),
                stored.contentHash());
    }

    /**
     * 解析创建或替换资产时提交的 fileId。
     *
     * <ol>
     *   <li>只接受当前操作者上传的文件，他人 fileId 按不存在拒绝
     *   <li>登记大小不超过上限，登记 MIME 属于 {@link AssetModelFormat}
     *   <li>打开存储对象重新读取文件头校验（GLB 读 12 字节，glTF 读全文）
     *   <li>contentHash 取登记值，为空时读流计算 SHA-256
     * </ol>
     */
    public ResolvedModelFile resolveModelFile(Long fileId) {
        if (fileId == null) {
            throw exception(GlobalErrorCode.BAD_REQUEST);
        }
        var stored = fileStoragePort.requireCurrentOwner(fileId);
        requireWithinLimit(stored.size());
        var format =
                AssetModelFormat.fromContentType(stored.mimeType())
                        .orElseThrow(() -> exception(ASSET_MODEL_FILE_TYPE_UNSUPPORTED));
        var contentHash = verifyStoredContent(stored.key(), format, stored.contentHash());
        return new ResolvedModelFile(
                stored.fileId(),
                stored.key(),
                stored.originalName(),
                format,
                stored.size(),
                contentHash);
    }

    /** 重读存储对象校验文件头；登记哈希为空时顺带计算 SHA-256，读取总量不超过上限。返回内容哈希。 */
    private String verifyStoredContent(String key, AssetModelFormat format, String storedHash) {
        var digest = storedHash == null || storedHash.isBlank() ? sha256() : null;
        try (var raw = fileStoragePort.openByKey(key)) {
            InputStream input = digest == null ? raw : new DigestInputStream(raw, digest);
            var head =
                    format == AssetModelFormat.GLB
                            ? input.readNBytes(DocumentMagicBytes.GLB_HEADER_LENGTH)
                            : readBounded(input);
            if (!DocumentMagicBytes.matches(head, format.extension())) {
                throw exception(ASSET_MODEL_FILE_CONTENT_INVALID);
            }
            if (digest == null) {
                return storedHash;
            }
            drainBounded(input, head.length);
            return HexFormat.of().formatHex(digest.digest());
        } catch (IOException failure) {
            throw new StorageException("模型文件读取失败", failure);
        }
    }

    /** 丢弃剩余内容（仅用于计算哈希）；累计字节超过上限时拒绝。 */
    private void drainBounded(InputStream input, long alreadyRead) throws IOException {
        var total = alreadyRead;
        var buffer = new byte[READ_BUFFER_SIZE];
        int read;
        while ((read = input.read(buffer)) != -1) {
            total += read;
            if (total > maxModelBytes()) {
                throw tooLarge();
            }
        }
    }

    /** 读取 glTF 全文用于文件头校验；超过上限时拒绝。 */
    private byte[] readBounded(InputStream input) throws IOException {
        var max = maxModelBytes();
        var bytes = input.readNBytes((int) Math.min(max + 1, Integer.MAX_VALUE - 8));
        if (bytes.length > max) {
            throw tooLarge();
        }
        return bytes;
    }

    private byte[] readUploadHeader(MultipartFile file, AssetModelFormat format) {
        try {
            if (format == AssetModelFormat.GLB) {
                try (var input = file.getInputStream()) {
                    return input.readNBytes(DocumentMagicBytes.GLB_HEADER_LENGTH);
                }
            }
            // glTF 为 JSON，需全文校验 asset.version；此时声明大小已确认不超限
            return file.getBytes();
        } catch (IOException failure) {
            throw new StorageException("模型文件读取失败", failure);
        }
    }

    private void requireWithinLimit(long size) {
        if (size > maxModelBytes()) {
            throw tooLarge();
        }
    }

    private RuntimeException tooLarge() {
        return exception(ASSET_MODEL_FILE_TOO_LARGE, maxModelBytes() / BYTES_PER_MB);
    }

    private long maxModelBytes() {
        return importLimits.maxModelBytes();
    }

    private static MessageDigest sha256() {
        try {
            return MessageDigest.getInstance("SHA-256");
        } catch (NoSuchAlgorithmException failure) {
            throw new IllegalStateException("运行环境不支持 SHA-256", failure);
        }
    }

    /** 以规范化 MIME 替换浏览器上报值的上传文件视图，其余行为委托原文件。 */
    private record ContentTypeOverrideFile(MultipartFile delegate, String contentType)
            implements MultipartFile {

        @Override
        public String getName() {
            return delegate.getName();
        }

        @Override
        public String getOriginalFilename() {
            return delegate.getOriginalFilename();
        }

        @Override
        public String getContentType() {
            return contentType;
        }

        @Override
        public boolean isEmpty() {
            return delegate.isEmpty();
        }

        @Override
        public long getSize() {
            return delegate.getSize();
        }

        @Override
        public byte[] getBytes() throws IOException {
            return delegate.getBytes();
        }

        @Override
        public InputStream getInputStream() throws IOException {
            return delegate.getInputStream();
        }

        @Override
        public void transferTo(File dest) throws IOException {
            delegate.transferTo(dest);
        }
    }
}
