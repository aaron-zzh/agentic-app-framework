package com.xuejiai.aaf.autodev.task.vo;

import jakarta.validation.constraints.Size;

/** 退回任务的请求，原因可以为空。 */
public record RejectDTO(@Size(max = 500) String reason) {}
