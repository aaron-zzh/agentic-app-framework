package com.xuejiai.aaf.autodev.task;

import com.xuejiai.aaf.autodev.model.DevTask;

/** 发给 kiro-cli 的指令模板。 */
final class TaskPrompts {

    private TaskPrompts() {}

    /** 规划任务：只读代码，把需求拆成小任务并通过工具提交。 */
    static String plan(DevTask task) {
        return """
                你是本项目的任务规划者。请阅读项目代码，把下面的需求拆成若干个小任务，并且必须通过 dev_task_propose 工具提交，\
                不要只在文字里描述。你只能读取代码，不要修改任何文件。

                拆分规则：
                - 一个任务只做一件事，完成后能独立通过项目的验证命令。
                - 一个任务只属于一个层：后端、前端、文档、配置。需要跨层的改动拆成多个任务。
                - 预计修改的文件不超过 10 个，超过就继续拆。
                - 每个任务必须给出写入范围：它允许修改的路径，相对于项目根目录，可以用通配符，如 apps/service/x/**。\
                范围要尽量小，不同任务的范围尽量不重叠。
                - 前后端要并发时先拆出契约任务（接口定义、共享类型、数据结构），后端任务和前端任务都依赖它。
                - 依赖用任务标题引用，只能引用列表中排在前面的任务。
                - 每个任务写清完成标准，让执行者和审核人都能判断是否做完。

                需求：%s

                %s
                """
                .formatted(task.title(), task.description());
    }

    /** 执行任务：只改范围内的文件，完成后汇报。 */
    static String execute(DevTask task) {
        return """
                请完成下面这个开发任务。

                任务：%s

                说明：
                %s

                完成标准：
                %s

                你只能修改这些路径下的文件：%s
                不要修改范围之外的文件，不要执行 git commit、git push，不要删除目录。改动由系统统一提交。
                完成后请调用 dev_task_report 工具，汇报做了什么，以及遗留的问题。
                """
                .formatted(
                        task.title(),
                        blankAs(task.description(), "（无）"),
                        blankAs(task.acceptance(), "（无）"),
                        String.join("、", task.writeScope()));
    }

    private static String blankAs(String text, String fallback) {
        return text == null || text.isBlank() ? fallback : text;
    }
}
