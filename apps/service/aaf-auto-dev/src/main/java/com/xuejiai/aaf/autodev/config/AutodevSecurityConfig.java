package com.xuejiai.aaf.autodev.config;

import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;

import com.xuejiai.aaf.autodev.task.TaskToolBridge;

/**
 * 任务工具回调端点的独立安全链：只匹配回调路径，不要求登录，因为调用方是 kiro-cli 启动的子进程，没有用户身份。
 *
 * <p>放行不等于不设防：控制器要求请求来自本机，并校验一次性令牌。其他路径不受这条链影响。
 */
@Configuration(proxyBeanMethods = false)
@ConditionalOnBooleanProperty(name = "aaf.autodev.enabled")
public class AutodevSecurityConfig {

    @Bean
    @Order(-90)
    public SecurityFilterChain autodevCallbackSecurityFilterChain(HttpSecurity http)
            throws Exception {
        http.securityMatcher(TaskToolBridge.CALLBACK_PATH)
                .csrf(csrf -> csrf.disable())
                .sessionManagement(
                        session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .requestCache(cache -> cache.disable())
                .authorizeHttpRequests(auth -> auth.anyRequest().permitAll());
        return http.build();
    }
}
