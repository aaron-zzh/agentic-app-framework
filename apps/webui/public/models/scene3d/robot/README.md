# RobotExpressive 演示模型

3D 场景页不再内置模型文件（AAF-133 D27），模型与场景配置都来自资产管理中的 3D 模型资产。演示前请按以下步骤准备：

- 在资产管理（3D 模型）中上传 `RobotExpressive.glb`，等待解析完成。
- 在该资产的编辑表单中，对"场景配置"字段使用"从文件导入"，选择 `apps/service/aaf-api/src/test/resources/gltf/RobotExpressive.scene-config.json（模型文件同目录 RobotExpressive.glb）`，保存后部件面板即显示供应商、总成等演示属性。不导入时预览与操作照常可用，中文名按默认词表生成。
- 打开 Studio「3D 场景」，在右上角选择该模型。

模型来源：

- 来源：three.js 官方示例 `examples/models/gltf/RobotExpressive/RobotExpressive.glb`（https://github.com/mrdoob/three.js/tree/dev/examples/models/gltf/RobotExpressive）
- 作者：Tomás Laulhé（Quaternius），three.js 示例版本由 Don McCurdy 调整
- 许可：CC0 1.0（公共领域，可自由使用、修改与分发）
