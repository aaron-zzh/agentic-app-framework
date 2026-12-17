package com.xuejiai.aaf.module.sdoc.doc.vo;

/**
 * GraphQL {@code SdocCompositionNode}：组合树中的一个位置。
 *
 * @param uid 子文档 uid
 * @param parentUid 直接父文档 uid
 * @param title 标题
 * @param kind 种类
 * @param depth 距根的层数，从 1 开始
 * @param order 在父文档 contains 中的序号
 */
public record SdocCompositionNodeVO(
        String uid, String parentUid, String title, String kind, int depth, int order) {}
