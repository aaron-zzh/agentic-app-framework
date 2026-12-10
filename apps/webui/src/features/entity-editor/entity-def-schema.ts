/**
 * EntityDef JSON Schema——供 Monaco Editor 校验和自动补全
 * @author AaronZZH & Kiro
 *
 * 基于 src/features/entity-engine/types/ 中的 TypeScript 类型手动映射为 JSON Schema。
 * Monaco 通过此 schema 提供实时校验、属性补全和文档提示。
 */

/** EntityDef JSON Schema 定义 */
export const entityDefJsonSchema = {
  $schema: "http://json-schema.org/draft-07/schema#",
  title: "EntityDef",
  description: "AAF 实体配置定义",
  type: "object",
  required: ["kind", "resource", "label", "fields", "listView"],
  properties: {
    kind: { type: "string", const: "code", description: "代码实体类型" },
    resource: { type: "string", description: "受信任代码资源标识" },
    label: { type: "string", description: "显示名称" },
    labelPlural: { type: "string", description: "复数名称" },
    icon: { type: "string", description: "侧边栏图标（lucide 图标名）" },
    group: { type: "string", description: "侧边栏分组（英文 slug）" },
    groupLabel: { type: "string", description: "分组显示名称" },
    description: { type: "string", description: "实体描述" },
    actions: {
      type: "array",
      description: "实体操作定义",
      items: { $ref: "#/definitions/EntityAction" }
    },
    customViews: {
      type: "array",
      description: "声明式自定义视图（组件由前端注册表按名称解析）",
      items: { $ref: "#/definitions/CustomView" }
    },
    mixins: { type: "array", items: { type: "string" }, description: "Mixin 名称列表" },
    extends: { type: "string", description: "继承的父实体 slug" },
    fields: {
      type: "array",
      description: "字段定义列表",
      items: { $ref: "#/definitions/FieldDef" }
    },
    listView: { $ref: "#/definitions/ListViewConfig" },
    formView: { $ref: "#/definitions/FormViewConfig" },
    kanbanView: { $ref: "#/definitions/KanbanViewConfig" },
    pivotView: { $ref: "#/definitions/PivotViewConfig" }
  },
  definitions: {
    CustomView: {
      type: "object",
      required: ["key", "label", "component", "scope"],
      properties: {
        key: {
          type: "string",
          description: "URL view 参数值；不得使用 list/form/kanban/pivot/calendar/canvas"
        },
        label: { type: "string", description: "切换按钮文案" },
        icon: { type: "string", description: "图标名称（lucide）" },
        component: { type: "string", description: "前端 registerCustomView 注册的组件名" },
        scope: { type: "string", enum: ["list", "record"], description: "列表页或记录详情页" }
      }
    },
    FieldDef: {
      type: "object",
      required: ["name", "type"],
      properties: {
        name: { type: "string", description: "字段标识" },
        type: {
          type: "string",
          enum: [
            "text",
            "textarea",
            "number",
            "email",
            "date",
            "checkbox",
            "select",
            "relationship",
            "recordReference",
            "richText",
            "json",
            "tags",
            "code",
            "upload",
            "group",
            "tabs",
            "row"
          ],
          description: "字段类型"
        },
        label: { type: "string", description: "显示标签" },
        required: { type: "boolean", description: "是否必填" },
        hidden: { type: "boolean", description: "是否隐藏" },
        readOnly: { type: "boolean", description: "是否只读" },
        displayModes: {
          type: "array",
          description: "显示的表单模式",
          items: { type: "string", enum: ["create", "edit"] }
        },
        visibleRoles: {
          type: "array",
          description: "拥有任一角色时才显示字段（仅控制前端展示）",
          items: { type: "string" }
        },
        placeholder: { type: "string", description: "占位文本" },
        description: { type: "string", description: "字段描述" },
        colSpan: {
          type: "string",
          enum: ["full"],
          description: "在两列表单网格中占满整行；缺省占一列"
        },
        visibleWhen: { type: "string", description: "条件可见性表达式" },
        clearWhenHidden: {
          type: "boolean",
          description: "visibleWhen 为假时以 null 提交该字段"
        },
        defaultValue: {
          description: "默认值；relationship 字段为目标记录 ID（如 stable_id），不在选项中时不预选"
        },
        readOnlyWhen: { type: "string", description: "条件只读表达式" },
        requiredWhen: { type: "string", description: "条件必填表达式" },
        options: {
          type: "array",
          description: "选项列表（select 类型）",
          items: {
            type: "object",
            required: ["label", "value"],
            properties: {
              label: { type: "string" },
              value: { type: "string" },
              color: { type: "string" },
              icon: { type: "string" }
            }
          }
        },
        multiple: { type: "boolean", description: "是否多选" },
        relationTo: { type: "string", description: "关联目标的受信任资源标识" },
        writeKey: {
          type: "string",
          description:
            "写入 DTO 的字段名（relationship/recordReference 为关联 ID，upload 为 fileId）"
        },
        displayField: { type: "string", description: "关联目标用于展示的字段" },
        excludeSelf: {
          type: "boolean",
          description: "relationship 编辑时从选项中去掉当前记录（自引用）"
        },
        optionParams: {
          type: "object",
          additionalProperties: { type: "string" },
          description: "relationship 选项请求附加的查询参数（如 operation=UPDATE 只列可写记录）"
        },
        dependsOn: {
          type: "object",
          required: ["field", "param"],
          properties: {
            field: { type: "string", description: "依赖字段的 name 或 writeKey" },
            param: { type: "string", description: "依赖值写入选项请求的查询参数名" }
          },
          description:
            "relationship 选项依赖同表单/筛选栏另一字段的值（与 optionParams 合并，依赖值为空时不传，变化时清空当前选择）"
        },
        idValueType: { type: "string", enum: ["number", "string"] },
        allowedEntitySlugs: { type: "array", items: { type: "string" } },
        excludeEntitySlugs: { type: "array", items: { type: "string" } },
        hasMany: { type: "boolean", description: "是否一对多" },
        maxLength: { type: "number", description: "最大长度（tags 为单个标签长度）" },
        maxItems: { type: "number", description: "tags 字段标签个数上限" },
        min: { type: "number", description: "最小值" },
        max: { type: "number", description: "最大值" },
        accept: { type: "string", description: "上传文件类型" },
        maxSize: { type: "number", description: "上传文件大小限制（字节）" },
        uploadEndpoint: {
          type: "string",
          description: "upload 专用上传端点（multipart）；指定时跳过 OSS 直传"
        },
        importFile: {
          type: "object",
          additionalProperties: false,
          properties: {
            accept: { type: "string", description: "文件选择框的 accept，缺省 .json" }
          },
          description: "json 字段显示“从文件导入”按钮，浏览器端读取本地 JSON 文件填入编辑器"
        },
        height: { type: "number", description: "json 字段编辑器高度（像素），缺省 240" },
        valueType: {
          type: "string",
          enum: ["object", "string"],
          description:
            "json 字段提交形态：object 提交解析后的值，string 提交文本；未声明时按初始值推断"
        }
      }
    },
    EntityAction: {
      type: "object",
      required: ["key", "label", "type", "endpoint", "position"],
      properties: {
        key: { type: "string", description: "稳定动作标识" },
        label: { type: "string", description: "操作显示名称" },
        icon: { type: "string", description: "图标名称" },
        type: { type: "string", enum: ["entity", "single", "batch"] },
        execution: { type: "string", enum: ["sync", "async"] },
        endpoint: { type: "string", description: "POST 动作端点" },
        confirmMessage: { type: "string", description: "执行前确认提示" },
        visibleWhen: { type: "string", description: "当前记录条件可见性表达式" },
        position: {
          type: "string",
          enum: ["formHeader", "listToolbar", "rowAction", "contextMenu"]
        }
      }
    },
    ListViewConfig: {
      type: "object",
      required: ["columns"],
      properties: {
        columns: {
          type: "array",
          items: {
            oneOf: [
              { type: "string" },
              {
                type: "object",
                required: ["name"],
                properties: {
                  name: { type: "string" },
                  width: { type: "string" },
                  fixed: { type: "string", enum: ["left", "right"] },
                  sortable: { type: "boolean" },
                  hidden: { type: "boolean" }
                }
              }
            ]
          },
          description: "列配置"
        },
        defaultSort: { type: "string", description: "默认排序" },
        searchableFields: { type: "array", items: { type: "string" } },
        filterableFields: { type: "array", items: { type: "string" } },
        filterFields: { type: "array", items: { type: "string" } },
        quickFilters: {
          type: "array",
          description: "快捷筛选；无值操作符（如 isNull）的 values 为空数组",
          items: {
            type: "object",
            required: ["label", "conditions"],
            properties: {
              label: { type: "string" },
              conditions: {
                type: "array",
                items: {
                  type: "object",
                  required: ["field", "operator", "values"],
                  properties: {
                    field: { type: "string" },
                    operator: { type: "string" },
                    values: { type: "array", items: { type: "string" } }
                  }
                }
              },
              defaultActive: {
                type: "boolean",
                description: "默认激活：首次打开且无筛选条件时自动套用"
              }
            }
          }
        },
        inlineEdit: { type: "boolean" },
        batchActions: { type: "array", items: { type: "string" } },
        pageSize: { type: "number" },
        draggable: { type: "boolean" },
        orderField: { type: "string" }
      }
    },
    FormViewConfig: {
      type: "object",
      properties: {
        layout: { type: "array", description: "表单布局" },
        autosave: {
          type: "object",
          properties: {
            enabled: { type: "boolean" },
            debounceMs: { type: "number" }
          }
        },
        labelLayout: { type: "string", enum: ["top", "left"] }
      }
    },
    KanbanViewConfig: {
      type: "object",
      required: ["statusField", "cardTitle"],
      properties: {
        statusField: { type: "string", description: "分列字段" },
        cardTitle: { type: "string", description: "卡片标题字段" },
        cardDescription: { type: "string" },
        cardAvatar: { type: "string" },
        columnOrder: { type: "array", items: { type: "string" } }
      }
    },
    PivotViewConfig: {
      type: "object",
      required: ["enabled", "dimensions", "measures"],
      properties: {
        enabled: { type: "boolean" },
        dimensions: { type: "array", items: { type: "string" } },
        measures: {
          type: "array",
          items: {
            type: "object",
            required: ["field", "aggregations"],
            properties: {
              field: { type: "string" },
              aggregations: {
                type: "array",
                items: { type: "string", enum: ["count", "sum", "avg", "min", "max"] }
              },
              label: { type: "string" }
            }
          }
        }
      }
    }
  }
} as const
