/**
 * 资产模块：3D 模型资产的上传校验、解析概要、父子关系与知识库派生同步（AAF-133）。
 *
 * <p>资产是真理源，知识库文档是资产的派生副本。依赖规则：本模块只经 {@code module.knowledge.api} 与知识库交互； {@code
 * module.knowledge} 不得依赖本模块。
 */
package com.xuejiai.aaf.module.asset;
