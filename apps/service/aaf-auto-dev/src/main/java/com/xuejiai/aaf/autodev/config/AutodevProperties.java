package com.xuejiai.aaf.autodev.config;

import java.nio.file.Path;
import java.util.List;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * 本地自动化开发配置，前缀 {@code aaf.autodev}。
 *
 * <p>该前缀下还有代码生成、Git 等其他键，由各自的 {@code @Value} 读取，这里只声明本功能的字段。
 *
 * @param enabled 总开关，默认关闭；关闭时不连接独立数据库，也不注册相关组件
 * @param allowedRoots 项目允许所在的根目录，项目路径规范化后必须落在其中
 * @param worktreeRoot 任务工作目录的根目录；为空时由使用方决定默认位置
 * @param datasource 独立数据库连接
 */
@ConfigurationProperties(prefix = "aaf.autodev")
public record AutodevProperties(
        boolean enabled, List<Path> allowedRoots, Path worktreeRoot, Datasource datasource) {

    public AutodevProperties {
        allowedRoots = allowedRoots == null ? List.of() : List.copyOf(allowedRoots);
        datasource = datasource == null ? new Datasource(null, null, null, 0) : datasource;
    }

    /**
     * 独立数据库连接，库本身需要预先创建，如 {@code aaf_autodev}。
     *
     * @param url JDBC 地址
     * @param maxPoolSize 连接池上限，未配置时为 5
     */
    public record Datasource(String url, String username, String password, int maxPoolSize) {

        public Datasource {
            maxPoolSize = maxPoolSize <= 0 ? 5 : maxPoolSize;
        }
    }
}
