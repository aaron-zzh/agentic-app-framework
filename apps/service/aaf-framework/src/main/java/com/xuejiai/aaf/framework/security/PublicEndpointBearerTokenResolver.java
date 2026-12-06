package com.xuejiai.aaf.framework.security;

import java.util.ArrayList;
import java.util.List;

import org.springframework.http.HttpMethod;
import org.springframework.security.oauth2.server.resource.web.BearerTokenResolver;
import org.springframework.security.oauth2.server.resource.web.DefaultBearerTokenResolver;
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher;
import org.springframework.security.web.util.matcher.RequestMatcher;

import jakarta.servlet.http.HttpServletRequest;

/**
 * 公开接口的 Bearer Token 解析器——命中公开路由时忽略请求携带的 token。
 *
 * <p>{@code BearerTokenAuthenticationFilter} 在授权判断之前就会校验 token，即使路由是 {@code permitAll}， 浏览器残留的过期
 * token 也会让登录、注册等接口直接返回 401。公开接口本就不依赖调用方身份，因此跳过解析。
 *
 * <p>{@code excludedPaths} 中的接口仍需解析 token（如登出需要从 token 取当前用户清理会话）。
 *
 * @author AaronZZH
 */
public class PublicEndpointBearerTokenResolver implements BearerTokenResolver {

    private final BearerTokenResolver delegate = new DefaultBearerTokenResolver();

    private final List<RequestMatcher> publicMatchers;

    public PublicEndpointBearerTokenResolver(
            String[] publicPostPaths, String[] publicGetPaths, String... excludedPaths) {
        var excluded = List.of(excludedPaths);
        var matchers = new ArrayList<RequestMatcher>();
        for (String path : publicPostPaths) {
            if (!excluded.contains(path)) {
                matchers.add(
                        PathPatternRequestMatcher.withDefaults().matcher(HttpMethod.POST, path));
            }
        }
        for (String path : publicGetPaths) {
            if (!excluded.contains(path)) {
                matchers.add(
                        PathPatternRequestMatcher.withDefaults().matcher(HttpMethod.GET, path));
            }
        }
        this.publicMatchers = List.copyOf(matchers);
    }

    @Override
    public String resolve(HttpServletRequest request) {
        for (RequestMatcher matcher : publicMatchers) {
            if (matcher.matches(request)) {
                return null;
            }
        }
        return delegate.resolve(request);
    }
}
