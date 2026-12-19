package com.xuejiai.aaf.autodev.task;

import org.springframework.ai.tool.ToolCallbackProvider;
import org.springframework.ai.tool.method.MethodToolCallbackProvider;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import com.xuejiai.aaf.framework.engine.tool.ToolRegistry;
import com.xuejiai.aaf.framework.engine.tool.ToolRiskLevel;
import com.xuejiai.aaf.framework.engine.tool.ToolType;

import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;

/**
 * 开发任务工具的注册与风险等级。启动任务会在本机调用 kiro-cli 修改代码，定为高风险，走框架现有的人工确认。
 *
 * <p>工具放在本模块里：架构约束禁止业务包依赖 aaf-auto-dev，所以不能放到 aaf-api。
 */
@Configuration
@ConditionalOnBooleanProperty(name = "aaf.autodev.enabled")
@RequiredArgsConstructor
public class DevTaskToolConfiguration {

    private final DevTaskTools devTaskTools;
    private final ToolRegistry toolRegistry;

    @Bean
    public ToolCallbackProvider devTaskToolCallbackProvider() {
        return MethodToolCallbackProvider.builder().toolObjects(devTaskTools).build();
    }

    @PostConstruct
    void registerMeta() {
        register(DevTaskTools.PROJECT_LIST, "列出开发项目", ToolRiskLevel.LOW, true);
        register(DevTaskTools.TASK_LIST, "列出项目的开发任务", ToolRiskLevel.LOW, true);
        register(DevTaskTools.TASK_STATUS, "查询开发任务的状态与结果", ToolRiskLevel.LOW, true);
        register(DevTaskTools.TASK_CREATE, "创建开发任务草稿", ToolRiskLevel.MEDIUM, false);
        register(DevTaskTools.TASK_START, "启动开发任务", ToolRiskLevel.HIGH, false);
    }

    private void register(
            String name, String description, ToolRiskLevel riskLevel, boolean readOnly) {
        toolRegistry.registerMeta(
                new ToolRegistry.ToolMeta(
                        name,
                        description,
                        ToolRegistry.SOURCE_LOCAL,
                        ToolType.FUNCTION,
                        riskLevel,
                        readOnly,
                        "{\"type\":\"object\"}"));
    }
}
