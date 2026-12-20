package com.xuejiai.aaf.module.sdoc.media;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;

import java.net.URI;
import java.util.Map;
import java.util.Set;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.xuejiai.aaf.module.system.file.api.FileStoragePort;

/** 演示素材读取的纯逻辑：外部地址白名单与来源分流（不发网络请求）。 */
class SdocAssetsTest {

    private final FileStoragePort fileStorage = mock(FileStoragePort.class);
    private final SdocAssets assets =
            new SdocAssets(
                    fileStorage,
                    " CDN.Example.com , other.example.com",
                    "https://cdn.example.com/");

    @Test
    @DisplayName("Given 白名单 When 判断外部地址 Then 只放行 https 且主机在名单内")
    void should_trust_only_https_whitelisted_hosts() {
        assertThat(assets.trusted(URI.create("https://cdn.example.com/a.wav"))).isTrue();
        assertThat(assets.trusted(URI.create("https://other.example.com/a.pdf"))).isTrue();
        assertThat(assets.trusted(URI.create("http://cdn.example.com/a.wav"))).isFalse();
        assertThat(assets.trusted(URI.create("https://evil.example.com/a.wav"))).isFalse();
        assertThat(assets.trusted(URI.create("https://cdn.example.com.evil.com/a.wav"))).isFalse();
    }

    @Test
    @DisplayName("Given 不在白名单的外部地址或后端读不到的来源 When 读取 Then 返回空且不访问存储")
    void should_return_null_when_source_unreadable() {
        assertThat(
                        assets.read(
                                Map.of("source", "url", "id", "https://evil.example.com/a.wav"),
                                Set.of(1L)))
                .isNull();
        assertThat(assets.read(Map.of("source", "local", "id", "x"), Set.of(1L))).isNull();
        assertThat(assets.read(Map.of("source", "url"), Set.of(1L))).isNull();
        verifyNoInteractions(fileStorage);
    }

    @Test
    @DisplayName("Given 素材引用 When 取缓存键 Then 为来源加 id，缺字段为空")
    void should_build_key_when_asset_complete() {
        assertThat(SdocAssets.keyOf(Map.of("source", "sys.file", "id", "12")))
                .isEqualTo("sys.file:12");
        assertThat(SdocAssets.keyOf(Map.of("source", "url"))).isNull();
    }
}
