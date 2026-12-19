package com.xuejiai.aaf.autodev.session;

import java.util.Queue;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.atomic.AtomicBoolean;

import lombok.extern.slf4j.Slf4j;

/**
 * 按提交顺序逐个执行任务的串行执行器，任务跑在虚拟线程上。
 *
 * <p>ACP 的回调在读线程上，不能阻塞，而落库是阻塞的。把回调里的工作交给它，既保证同一会话的更新按到达顺序处理，又不拖慢读取。
 *
 * <p>创建后处于关闭状态，提交的任务先排队，{@link #open()} 之后才开始执行。会话 ID 要等 {@code session/new} 返回才知道，在此之前到达的更新靠它排队等待。
 */
@Slf4j
final class SerialExecutor {

    private final Queue<Runnable> tasks = new ConcurrentLinkedQueue<>();
    private final AtomicBoolean running = new AtomicBoolean();
    private volatile boolean opened;

    /** 开始执行已排队和之后提交的任务。 */
    void open() {
        opened = true;
        schedule();
    }

    void execute(Runnable task) {
        tasks.add(task);
        schedule();
    }

    /** 在此之前提交的任务全部执行完后完成，用于结束前确认事件都已落库。 */
    CompletableFuture<Void> idle() {
        var barrier = new CompletableFuture<Void>();
        execute(() -> barrier.complete(null));
        return barrier;
    }

    private void schedule() {
        if (opened && running.compareAndSet(false, true)) {
            Thread.ofVirtual().start(this::drain);
        }
    }

    private void drain() {
        try {
            Runnable task;
            while ((task = tasks.poll()) != null) {
                try {
                    task.run();
                } catch (RuntimeException e) {
                    // 一个任务失败不能让后面的更新全部丢失
                    log.error("会话事件处理失败", e);
                }
            }
        } finally {
            running.set(false);
            if (!tasks.isEmpty()) {
                schedule();
            }
        }
    }
}
