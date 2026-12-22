package com.xuejiai.aaf.framework.task;

import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;

import com.xuejiai.aaf.framework.engine.task.agent.AgentTaskRuntime;
import com.xuejiai.aaf.framework.engine.task.agent.RetryScheduler;
import com.xuejiai.aaf.framework.engine.task.agent.SpringTaskSchedulerRetryScheduler;

/** 任务调度自动配置。 */
@Configuration
@EnableConfigurationProperties(TaskProperties.class)
public class TaskAutoConfiguration {

    @Bean
    public TaskScheduler taskScheduler() {
        var scheduler = new ThreadPoolTaskScheduler();
        scheduler.setVirtualThreads(true);
        scheduler.setThreadNamePrefix("aaf-task-");
        // 不设 waitForTasksToCompleteOnShutdown：设为 true 会把停止推迟到 destroy 阶段，
        // 此时 LettuceConnectionFactory 已在生命周期 stop 阶段停掉，定时任务仍会访问 Redis 而报错。
        // 默认行为在 stop 阶段（早于 Redis 连接工厂）先停止触发新任务，并等待在途任务结束。
        scheduler.setAwaitTerminationSeconds(30);
        return scheduler;
    }

    @Bean
    @ConditionalOnMissingBean(RetryScheduler.class)
    public RetryScheduler retryScheduler(
            TaskScheduler taskScheduler, ObjectProvider<AgentTaskRuntime> runtimeProvider) {
        return new SpringTaskSchedulerRetryScheduler(taskScheduler, runtimeProvider);
    }
}
