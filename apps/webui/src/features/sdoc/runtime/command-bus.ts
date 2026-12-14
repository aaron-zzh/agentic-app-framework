/**
 * 命令总线：工具箱、快捷键、助理产生的输入统一经此投递，组件不直接改文档，也不直接改座舱界面。
 * 投递到画板的是指令，由画板交给文档引擎执行；投递到外壳的是外壳操作（切换布局、属性区、主题等），
 * 只改座舱界面状态，不进入文档版本。当前为本地分发。
 *
 * @author AaronZZH & Kiro
 */

/** 投递目标：焦点画板、指定画板或外壳 */
export type CommandTarget =
  | { kind: "focused" }
  | { kind: "board"; boardId: string }
  | { kind: "shell" }

export interface SdocCommand {
  target: CommandTarget
  /** 指令名，如 magic.input、tool.pen；外壳操作以 shell. 开头，如 shell.layout */
  type: string
  payload?: Record<string, unknown>
}

export type CommandHandler = (command: SdocCommand) => void

export interface CommandBus {
  dispatch(command: SdocCommand): void
  /** 订阅全部指令，返回取消订阅函数 */
  subscribe(handler: CommandHandler): () => void
}

export function createLocalCommandBus(): CommandBus {
  const handlers = new Set<CommandHandler>()
  return {
    dispatch(command) {
      for (const handler of handlers) handler(command)
    },
    subscribe(handler) {
      handlers.add(handler)
      return () => {
        handlers.delete(handler)
      }
    }
  }
}
