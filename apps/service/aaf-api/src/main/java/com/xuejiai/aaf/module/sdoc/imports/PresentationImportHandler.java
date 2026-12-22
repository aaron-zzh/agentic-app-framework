package com.xuejiai.aaf.module.sdoc.imports;

import static com.xuejiai.aaf.module.sdoc.imports.PresentationLayouts.obj;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.stereotype.Component;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.common.util.UuidV7;
import com.xuejiai.aaf.module.sdoc.imports.PresentationLayouts.Design;

/**
 * 演示（{@code t-presentation}）的导入处理器：读取结果套演示模板版式组装为演示。
 *
 * <ul>
 *   <li>单元树：根 section → 每个文件的部分（pdf 单元、封面 section、页 section 与章节 section）；多个文件时每个文件包一层以文件标题命名的
 *       section；
 *   <li>页 section 下为该页的标题、正文、图片与空讲稿 narration；
 *   <li>分页视图：每页按背景套版式——PDF 原页、整页图片、标题加正文，有封面时为封面页；视图级轨道放数字人；
 *   <li>设计尺寸：有封面或标题页时固定为标准比例，只有 PDF 页或图片页时按第一个文件的首页尺寸与舞台比例取；追加时沿用目标文档的设计尺寸；
 *   <li>素材引用平台文件（sys.file），外部图片引用地址（url）；合并后不超过 100 页。
 * </ul>
 *
 * 新建时多个文件按顺序合并为一份演示，课程设定写入根 section 的 {@code data.course}；追加时新页插在 {@link
 * SdocImportContext#position()} 页之后（为空时在末尾），新单元挂在根 section 末尾，不改课程设定。
 */
@Component
public class PresentationImportHandler implements SdocImportHandler {

    static final String TARGET_TYPE = "t-presentation";
    private static final List<String> VIEWS = List.of("paged", "outline", "text", "source");

    @Override
    public String targetType() {
        return TARGET_TYPE;
    }

    @Override
    public Set<String> formats() {
        return Set.of(MarkdownDeckReader.FORMAT, ImageDeckReader.FORMAT, PdfDeckReader.FORMAT);
    }

    @Override
    public SdocImportOutput create(SdocImportContext context) {
        var entries = context.entries();
        checkPageCount(0, context);
        var design = designOf(context);
        var units = new ArrayList<Map<String, Object>>();
        var rootChildren = new ArrayList<String>();
        var pages = new ArrayList<Map<String, Object>>();
        assembleAll(context, design, units, rootChildren, pages);
        var root = newId();
        // 课程设定写在内容根单元（AAF-144 #14414），没有时不写
        var course = context.course();
        units.add(
                unit(
                        root,
                        "section",
                        obj(
                                "title",
                                context.titleOrFirst(),
                                "course",
                                course.isEmpty() ? null : course),
                        rootChildren,
                        null));

        var meta = new LinkedHashMap<String, Object>();
        meta.put("title", context.titleOrFirst());
        meta.put("icon", "presentation");
        meta.put("summary", summaryOf(entries, pages.size()));
        meta.put("tags", List.of());
        meta.put("views", VIEWS);
        meta.put("defaultView", "paged");
        var layouts = new LinkedHashMap<String, Object>();
        layouts.put(
                "paged",
                obj(
                        "design", design.toMap(),
                        "pages", pages,
                        "tracks", List.of(PresentationLayouts.avatarTrack(design))));
        return new SdocImportOutput(
                meta, contentOf(root, units, List.of()), layouts, context.warnings());
    }

    @Override
    public SdocImportOutput append(SdocImportContext context, Map<String, Object> target) {
        var content = target.get("content") instanceof Map<?, ?> map ? map : Map.of();
        var layouts = new LinkedHashMap<String, Object>();
        if (target.get("layouts") instanceof Map<?, ?> existing) {
            existing.forEach((key, value) -> layouts.put(String.valueOf(key), value));
        }
        var paged = new LinkedHashMap<String, Object>();
        if (layouts.get("paged") instanceof Map<?, ?> existing) {
            existing.forEach((key, value) -> paged.put(String.valueOf(key), value));
        }
        var existingPages = new ArrayList<Object>();
        if (paged.get("pages") instanceof List<?> list) {
            existingPages.addAll(list);
        }
        checkPageCount(existingPages.size(), context);
        var design =
                paged.containsKey("design") ? Design.of(paged.get("design")) : designOf(context);

        var units = new ArrayList<Map<String, Object>>();
        var newChildren = new ArrayList<String>();
        var newPages = new ArrayList<Map<String, Object>>();
        assembleAll(context, design, units, newChildren, newPages);

        // 内容层：原单元原样保留，新单元并入，新部分挂在根 section 末尾；没有根时新建
        var allUnits = new LinkedHashMap<String, Object>();
        if (content.get("units") instanceof Map<?, ?> existing) {
            existing.forEach((key, value) -> allUnits.put(String.valueOf(key), value));
        }
        var root = content.get("root") instanceof String id && allUnits.containsKey(id) ? id : null;
        if (root == null) {
            root = newId();
            allUnits.put(
                    root,
                    unit(
                            root,
                            "section",
                            obj("title", String.valueOf(target.getOrDefault("title", "演示"))),
                            new ArrayList<>(),
                            null));
        }
        var rootUnit = new LinkedHashMap<String, Object>();
        if (allUnits.get(root) instanceof Map<?, ?> existing) {
            existing.forEach((key, value) -> rootUnit.put(String.valueOf(key), value));
        }
        var children = new ArrayList<Object>();
        if (rootUnit.get("children") instanceof List<?> list) {
            children.addAll(list);
        }
        children.addAll(newChildren);
        rootUnit.put("children", children);
        allUnits.put(root, rootUnit);
        units.forEach(unit -> allUnits.put((String) unit.get("id"), unit));

        var newContent = new LinkedHashMap<String, Object>();
        content.forEach((key, value) -> newContent.put(String.valueOf(key), value));
        newContent.put("root", root);
        newContent.put("units", allUnits);
        if (!newContent.containsKey("relations")) {
            newContent.put("relations", List.of());
        }

        // 视图层：新页插在 position 页之后
        var position = context.position();
        var at =
                position == null
                        ? existingPages.size()
                        : Math.min(Math.max(position, 0), existingPages.size());
        existingPages.addAll(at, newPages);
        paged.put("design", paged.containsKey("design") ? paged.get("design") : design.toMap());
        paged.put("pages", existingPages);
        if (!paged.containsKey("tracks")) {
            paged.put("tracks", List.of(PresentationLayouts.avatarTrack(design)));
        }
        layouts.put("paged", paged);
        return new SdocImportOutput(target, newContent, layouts, context.warnings());
    }

    // ---------------------------------------------------------------- 组装

    /** 依次组装每个文件；多个文件时每个文件的部分包进一个以文件标题命名的 section。 */
    private static void assembleAll(
            SdocImportContext context,
            Design design,
            List<Map<String, Object>> units,
            List<String> rootChildren,
            List<Map<String, Object>> pages) {
        var entries = context.entries();
        for (var i = 0; i < entries.size(); i++) {
            context.checkCancelled();
            var deck = entries.get(i).deck();
            var children = new ArrayList<String>();
            assembleDeck(deck, design, units, children, pages);
            if (entries.size() == 1) {
                rootChildren.addAll(children);
            } else {
                var section = newId();
                units.add(unit(section, "section", obj("title", deck.title()), children, null));
                rootChildren.add(section);
            }
            context.progress(
                    i + 1, entries.size(), "组装 第 %d/%d 个文件".formatted(i + 1, entries.size()));
        }
    }

    /** 一个 Deck 的单元与页（逐段对应前端 assembleDeck）。 */
    private static void assembleDeck(
            Deck deck,
            Design design,
            List<Map<String, Object>> units,
            List<String> rootChildren,
            List<Map<String, Object>> pages) {
        String pdfUnit = null;
        if (deck.pdf() != null) {
            pdfUnit = newId();
            units.add(
                    unit(
                            pdfUnit,
                            "pdf",
                            obj(
                                    "asset", fileAsset(deck.pdf().fileId(), "document"),
                                    "pageCount", deck.pdf().pageCount(),
                                    "pageSizes",
                                            deck.pdf().pageSizes().stream()
                                                    .map(
                                                            size ->
                                                                    obj(
                                                                            "width",
                                                                            size.width(),
                                                                            "height",
                                                                            size.height()))
                                                    .toList()),
                            null,
                            "pdf"));
            rootChildren.add(pdfUnit);
        }

        if (deck.cover() != null) {
            var section = newId();
            var title = newId();
            var subtitle = newId();
            units.add(unit(section, "section", obj("title", "封面"), List.of(title, subtitle), null));
            units.add(
                    unit(
                            title,
                            "heading",
                            obj("text", deck.cover().title(), "level", 1),
                            null,
                            "cover.title"));
            units.add(
                    unit(
                            subtitle,
                            "text",
                            obj(
                                    "paragraphs",
                                    List.of(obj("text", nullToEmpty(deck.cover().subtitle())))),
                            null,
                            "cover.subtitle"));
            rootChildren.add(section);
            pages.add(PresentationLayouts.coverPage(newId(), title, subtitle, design));
        }

        var pageSections = new ArrayList<String>();
        for (var i = 0; i < deck.pages().size(); i++) {
            var page = deck.pages().get(i);
            var section = newId();
            var voice = newId();
            var children = new ArrayList<String>();
            String titleUnit = null;
            String textUnit = null;
            String imageUnit = null;
            if (page.title() != null && !page.title().isEmpty()) {
                titleUnit = newId();
                units.add(
                        unit(
                                titleUnit,
                                "heading",
                                obj("text", page.title(), "level", 2),
                                null,
                                null));
                children.add(titleUnit);
            }
            if (!page.texts().isEmpty()) {
                textUnit = newId();
                units.add(
                        unit(
                                textUnit,
                                "text",
                                obj(
                                        "paragraphs",
                                        page.texts().stream()
                                                .map(
                                                        text ->
                                                                obj(
                                                                        "text",
                                                                        text.text(),
                                                                        "level",
                                                                        text.level()))
                                                .toList()),
                                null,
                                null));
                children.add(textUnit);
            }
            if (page.background() instanceof Deck.ImageBackground image) {
                imageUnit = newId();
                units.add(unit(imageUnit, "image", obj("asset", imageAsset(image)), null, null));
                children.add(imageUnit);
            } else if (page.imageUrl() != null) {
                imageUnit = newId();
                units.add(
                        unit(
                                imageUnit,
                                "image",
                                obj(
                                        "asset",
                                        obj(
                                                "source", "url",
                                                "id", page.imageUrl(),
                                                "hint", obj("mediaType", "image"))),
                                null,
                                null));
                children.add(imageUnit);
            }
            children.add(voice);
            var sectionTitle =
                    page.title() != null && !page.title().isEmpty()
                            ? page.title()
                            : "第 %d 页".formatted(i + 1);
            units.add(unit(section, "section", obj("title", sectionTitle), children, null));
            units.add(
                    unit(
                            voice,
                            "narration",
                            obj("transcript", "", "cues", List.of(), "timing", "estimated"),
                            null,
                            null));
            pageSections.add(section);

            var pageId = newId();
            if (page.background() instanceof Deck.PdfPageBackground pdfPage && pdfUnit != null) {
                pages.add(
                        PresentationLayouts.pdfPageWithCaption(
                                pageId, pdfUnit, voice, section, pdfPage.page(), design));
            } else if (page.background() instanceof Deck.ImageBackground && imageUnit != null) {
                pages.add(
                        PresentationLayouts.imagePageWithCaption(
                                pageId, imageUnit, voice, section, design));
            } else {
                // 标题页：没有标题时补一个「第 N 页」标题
                var heading = titleUnit;
                if (heading == null) {
                    heading = newId();
                    units.add(
                            unit(
                                    heading,
                                    "heading",
                                    obj("text", "第 %d 页".formatted(i + 1), "level", 2),
                                    null,
                                    null));
                }
                pages.add(
                        PresentationLayouts.titledPage(
                                pageId, heading, textUnit, imageUnit, voice, section, design));
            }
        }

        // 章节（PDF 书签）：每章包含从它的页到下一章之前的页；第一章之前的页直接挂在上层
        var chapters = deck.chapters();
        var firstChapterPage =
                chapters.isEmpty() ? pageSections.size() + 1 : chapters.getFirst().page();
        rootChildren.addAll(
                pageSections.subList(0, clamp(firstChapterPage - 1, pageSections.size())));
        for (var i = 0; i < chapters.size(); i++) {
            var chapter = chapters.get(i);
            var end =
                    (i + 1 < chapters.size() ? chapters.get(i + 1).page() : pageSections.size() + 1)
                            - 1;
            var from = clamp(chapter.page() - 1, pageSections.size());
            var to = Math.max(from, clamp(end, pageSections.size()));
            var id = newId();
            units.add(
                    unit(
                            id,
                            "section",
                            obj("title", chapter.title()),
                            new ArrayList<>(pageSections.subList(from, to)),
                            null));
            rootChildren.add(id);
        }
    }

    // ---------------------------------------------------------------- 工具

    /** 设计尺寸：有封面或标题页时为 16:9；只有 PDF 页或图片页时按第一个文件的首页尺寸与舞台比例取。 */
    private static Design designOf(SdocImportContext context) {
        var textual =
                context.entries().stream()
                        .map(SdocImportContext.Entry::deck)
                        .anyMatch(
                                deck ->
                                        deck.cover() != null
                                                || deck.pages().stream()
                                                        .anyMatch(
                                                                page -> page.background() == null));
        var firstSize =
                context.entries().isEmpty()
                        ? null
                        : context.entries().getFirst().deck().firstSize();
        return textual || firstSize == null
                ? PresentationLayouts.DESIGN_16_9
                : PresentationLayouts.designFor(firstSize, context.ratio());
    }

    /** 合并后（含封面页）不超过 100 页。 */
    private static void checkPageCount(int existing, SdocImportContext context) {
        var added =
                context.entries().stream()
                        .map(SdocImportContext.Entry::deck)
                        .mapToInt(deck -> deck.pages().size() + (deck.cover() != null ? 1 : 0))
                        .sum();
        if (existing + added > Deck.MAX_PAGES) {
            throw new BusinessException(
                    GlobalErrorCode.BAD_REQUEST,
                    "合并后共 %d 页，超过演示上限 %d 页，请减少文件或拆分导入".formatted(existing + added, Deck.MAX_PAGES));
        }
    }

    private static String summaryOf(List<SdocImportContext.Entry> entries, int pageCount) {
        if (entries.stream().allMatch(entry -> ImageDeckReader.FORMAT.equals(entry.format()))) {
            return "由 %d 张图片导入".formatted(entries.size());
        }
        if (entries.size() == 1) {
            return "由 %s 导入，共 %d 页".formatted(entries.getFirst().file().name(), pageCount);
        }
        return "由 %d 个文件导入，共 %d 页".formatted(entries.size(), pageCount);
    }

    private static Map<String, Object> contentOf(
            String root, List<Map<String, Object>> units, List<Object> relations) {
        var byId = new LinkedHashMap<String, Object>();
        units.forEach(unit -> byId.put((String) unit.get("id"), unit));
        return obj("root", root, "units", byId, "relations", relations);
    }

    private static Map<String, Object> unit(
            String id,
            String semantic,
            Map<String, Object> data,
            List<String> children,
            String slot) {
        return obj(
                "id", id, "semantic", semantic, "slot", slot, "data", data, "children", children);
    }

    private static Map<String, Object> fileAsset(Long fileId, String mediaType) {
        return obj(
                "source",
                "sys.file",
                "id",
                String.valueOf(fileId),
                "hint",
                obj("mediaType", mediaType));
    }

    /** 导入图片的素材引用：平台文件，带像素尺寸。 */
    static Map<String, Object> imageAsset(Deck.ImageBackground image) {
        return obj(
                "source", "sys.file",
                "id", String.valueOf(image.fileId()),
                "hint",
                        obj(
                                "mediaType",
                                "image",
                                "width",
                                image.width(),
                                "height",
                                image.height()));
    }

    private static int clamp(int value, int max) {
        return Math.min(Math.max(value, 0), max);
    }

    private static String nullToEmpty(String value) {
        return value == null ? "" : value;
    }

    private static String newId() {
        return UuidV7.next().toString();
    }
}
