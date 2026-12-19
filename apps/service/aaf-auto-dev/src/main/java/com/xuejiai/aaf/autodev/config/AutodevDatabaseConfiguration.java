package com.xuejiai.aaf.autodev.config;

import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** 本地自动化开发的独立数据库配置，仅在 {@code aaf.autodev.enabled=true} 时生效。 */
@Configuration(proxyBeanMethods = false)
@EnableConfigurationProperties(AutodevProperties.class)
@ConditionalOnBooleanProperty(name = "aaf.autodev.enabled")
public class AutodevDatabaseConfiguration {

    /** 容器关闭时由 Spring 调用 {@link AutodevDatabase#close()} 释放连接池。 */
    @Bean
    public AutodevDatabase autodevDatabase(AutodevProperties properties) {
        return new AutodevDatabase(properties.datasource());
    }
}
