package com.xuejiai.aaf.framework.engine.document;

import java.util.List;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;

import lombok.Getter;

/** 文档内容不符合类型 schema：BAD_REQUEST，附字段级问题（GraphQL 中放在 {@code extensions.issues}）。 */
@Getter
public class DocValidationException extends BusinessException {

    private final transient List<DocValidationIssue> issues;

    public DocValidationException(String message, List<DocValidationIssue> issues) {
        super(GlobalErrorCode.BAD_REQUEST, message);
        this.issues = List.copyOf(issues);
    }
}
