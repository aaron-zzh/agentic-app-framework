package com.xuejiai.aaf.module.sdoc.media;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Arrays;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.module.system.file.api.FileStoragePort;
import com.xuejiai.aaf.module.system.file.api.StoredFile;

import lombok.extern.slf4j.Slf4j;

/**
 * 演示素材读取（AAF-144）：讲稿页面图、数字人、导出视频在后端读取文档里的素材引用 {@code {source, id}}。
 *
 * <ul>
 *   <li>{@code sys.file}：平台文件，上传者须在允许集合内（任务所有者或文档所有者）；
 *   <li>{@code url}：外部地址，仅 https 且主机在 {@code aaf.sdoc.assets.trusted-hosts} 白名单内；
 *   <li>{@code static}：站点静态资源路径，按 {@code aaf.sdoc.assets.static-base} 拼成地址后同 url 校验；
 *   <li>其他来源（如浏览器本地 local）后端读不到，返回空。
 * </ul>
 *
 * <p>下载不跟随跳转（避免被引到白名单外），超过上限即中止。不可读时返回空，由调用方决定跳过或报错。
 */
@Slf4j
@Component
public class SdocAssets {

    /** 单个素材上限。 */
    public static final long MAX_BYTES = 100L * 1024 * 1024;

    private static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(10);
    private static final Duration READ_TIMEOUT = Duration.ofSeconds(60);

    private final FileStoragePort fileStorage;
    private final Set<String> trustedHosts;
    private final String staticBase;
    private final HttpClient http =
            HttpClient.newBuilder()
                    .connectTimeout(CONNECT_TIMEOUT)
                    .followRedirects(HttpClient.Redirect.NEVER)
                    .build();

    public SdocAssets(
            FileStoragePort fileStorage,
            @Value("${aaf.sdoc.assets.trusted-hosts:}") String trustedHosts,
            @Value("${aaf.sdoc.assets.static-base:}") String staticBase) {
        this.fileStorage = fileStorage;
        this.trustedHosts =
                Arrays.stream(trustedHosts.split(","))
                        .map(host -> host.trim().toLowerCase(Locale.ROOT))
                        .filter(host -> !host.isEmpty())
                        .collect(Collectors.toUnmodifiableSet());
        this.staticBase = staticBase.strip().replaceAll("/+$", "");
    }

    /**
     * 生成文件在文件管理中显示的名称：演示标题（去掉文件名不允许的字符，最长 60 字，空时为「演示」）+ 后缀。
     *
     * @param title 快照中的标题
     * @param suffix 后缀，如 {@code .mp4}、{@code -第 1 页数字人.mp4}
     */
    public static String fileName(Object title, String suffix) {
        var base =
                title == null
                        ? ""
                        : title.toString().replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", " ").strip();
        if (base.isEmpty()) {
            base = "演示";
        }
        if (base.codePointCount(0, base.length()) > 60) {
            base = base.substring(0, base.offsetByCodePoints(0, 60));
        }
        return base + suffix;
    }

    /** 素材缓存键：{@code 来源:id}；不是素材引用时为空。 */
    public static String keyOf(Map<?, ?> asset) {
        if (asset == null || asset.get("source") == null || asset.get("id") == null) {
            return null;
        }
        return asset.get("source") + ":" + asset.get("id");
    }

    /**
     * 读取素材字节。
     *
     * @param asset 素材引用 {@code {source, id}}
     * @param allowedUploaders 平台文件允许的上传者
     * @return 字节；来源不支持、不在白名单、不可读或超过上限时为空
     */
    public byte[] read(Map<?, ?> asset, Set<Long> allowedUploaders) {
        if (asset == null || asset.get("id") == null) {
            return null;
        }
        var id = asset.get("id").toString();
        return switch (String.valueOf(asset.get("source"))) {
            case "sys.file" -> platformBytes(id, allowedUploaders);
            case "url" -> remoteBytes(id);
            case "static" ->
                    staticBase.isEmpty()
                            ? null
                            : remoteBytes(staticBase + (id.startsWith("/") ? id : "/" + id));
            default -> null;
        };
    }

    /** 平台文件：上传者须在允许集合内；不满足或不存在时为空。 */
    public StoredFile allowedFile(String fileId, Set<Long> allowedUploaders) {
        try {
            var stored = fileStorage.get(Long.valueOf(fileId));
            if (stored == null
                    || stored.uploaderId() == null
                    || !allowedUploaders.contains(stored.uploaderId())) {
                log.warn("跳过不属于文档或任务所有者的文件 fileId={}", fileId);
                return null;
            }
            return stored;
        } catch (NumberFormatException | BusinessException unavailable) {
            return null;
        }
    }

    private byte[] platformBytes(String fileId, Set<Long> allowedUploaders) {
        var stored = allowedFile(fileId, allowedUploaders);
        if (stored == null || stored.size() > MAX_BYTES) {
            return null;
        }
        try (var in = fileStorage.openByKey(stored.key())) {
            return in.readAllBytes();
        } catch (IOException | RuntimeException unreadable) {
            log.warn("读取素材失败 fileId={}: {}", fileId, unreadable.getMessage());
            return null;
        }
    }

    /** 外部地址是否可下载：https 且主机在白名单内。 */
    boolean trusted(URI uri) {
        return "https".equalsIgnoreCase(uri.getScheme())
                && uri.getHost() != null
                && trustedHosts.contains(uri.getHost().toLowerCase(Locale.ROOT));
    }

    private byte[] remoteBytes(String url) {
        URI uri;
        try {
            // 非 ASCII 路径（如中文文件名）按 UTF-8 转义后再请求
            uri = URI.create(URI.create(url.replace(" ", "%20")).toASCIIString());
        } catch (IllegalArgumentException invalid) {
            return null;
        }
        if (!trusted(uri)) {
            log.warn("外部素材不在白名单内，跳过 url={}", url);
            return null;
        }
        try {
            var request = HttpRequest.newBuilder(uri).timeout(READ_TIMEOUT).GET().build();
            var response = http.send(request, HttpResponse.BodyHandlers.ofInputStream());
            try (var body = response.body()) {
                if (response.statusCode() != 200) {
                    log.warn("外部素材下载失败 status={} url={}", response.statusCode(), url);
                    return null;
                }
                return readLimited(body);
            }
        } catch (IOException failure) {
            log.warn("外部素材下载失败 url={}: {}", url, failure.getMessage());
            return null;
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            return null;
        }
    }

    private static byte[] readLimited(InputStream in) throws IOException {
        var out = new ByteArrayOutputStream();
        var chunk = new byte[8192];
        long total = 0;
        int read;
        while ((read = in.read(chunk)) != -1) {
            total += read;
            if (total > MAX_BYTES) {
                log.warn("外部素材超过 {} 字节，已中止", MAX_BYTES);
                return null;
            }
            out.write(chunk, 0, read);
        }
        return out.toByteArray();
    }
}
