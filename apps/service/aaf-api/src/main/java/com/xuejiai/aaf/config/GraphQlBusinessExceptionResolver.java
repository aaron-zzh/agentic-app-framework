package com.xuejiai.aaf.config;

import java.util.Map;

import org.springframework.graphql.execution.DataFetcherExceptionResolverAdapter;
import org.springframework.graphql.execution.ErrorType;
import org.springframework.stereotype.Component;

import com.xuejiai.aaf.common.exception.BusinessException;

import graphql.GraphQLError;
import graphql.GraphqlErrorBuilder;
import graphql.schema.DataFetchingEnvironment;

/**
 * GraphQL 中的业务异常 → {@code errors[]}：message 为业务提示，{@code extensions.code} 按 HTTP 语义取 BAD_REQUEST /
 * UNAUTHORIZED / FORBIDDEN / NOT_FOUND / CONFLICT（见 document-tech.md「接口」的错误约定）。其他异常仍按 Spring
 * GraphQL 默认处理（不外泄内部信息）。
 */
@Component
public class GraphQlBusinessExceptionResolver extends DataFetcherExceptionResolverAdapter {

    @Override
    protected GraphQLError resolveToSingleError(Throwable ex, DataFetchingEnvironment env) {
        if (!(ex instanceof BusinessException business)) {
            return null;
        }
        var code =
                switch (business.getHttpStatus()) {
                    case 401 -> "UNAUTHORIZED";
                    case 403 -> "FORBIDDEN";
                    case 404 -> "NOT_FOUND";
                    case 409 -> "CONFLICT";
                    default -> "BAD_REQUEST";
                };
        var errorType =
                switch (business.getHttpStatus()) {
                    case 401 -> ErrorType.UNAUTHORIZED;
                    case 403 -> ErrorType.FORBIDDEN;
                    case 404 -> ErrorType.NOT_FOUND;
                    default -> ErrorType.BAD_REQUEST;
                };
        return GraphqlErrorBuilder.newError(env)
                .errorType(errorType)
                .message(business.getMessage())
                .extensions(Map.of("code", code, "bizCode", business.getCode()))
                .build();
    }
}
