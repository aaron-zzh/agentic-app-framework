package com.xuejiai.aaf.module.sdoc.media;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** 起草讲稿的纯逻辑单元测试：技能输出解析、讲稿写入与 cue 对齐。 */
class TranscriptRunnerTest {

    @Test
    @DisplayName("Given 带代码块标记的技能输出 When 解析 Then 只取有页序的非空讲稿")
    void should_parse_drafts_when_output_wrapped() {
        // 调用
        var drafts =
                TranscriptRunner.parseDrafts(
                        "```json\n{\"pages\":[{\"index\":0,\"transcript\":\"第一页。\"},"
                                + "{\"index\":2,\"transcript\":\"\"},{\"transcript\":\"缺页序\"}]}\n```");

        // 断言
        assertThat(drafts).containsOnlyKeys(0);
        assertThat(drafts.get(0).transcript()).isEqualTo("第一页。");
        assertThat(drafts.get(0).risks()).isEmpty();
    }

    @Test
    @DisplayName("Given 带风险的技能输出 When 解析 Then 忽略未知与超时代码、按代码去重并截断说明")
    void should_parse_risks_when_output_has_risks() {
        // 准备参数
        var longNote = "很".repeat(50);

        // 调用
        var drafts =
                TranscriptRunner.parseDrafts(
                        "{\"pages\":[{\"index\":1,\"transcript\":\"讲稿。\",\"risks\":["
                                + "{\"code\":\"FABRICATION\",\"note\":\" 页面没有 80% 的出处 \"},"
                                + "{\"code\":\"FABRICATION\",\"note\":\"重复\"},"
                                + "{\"code\":\"OVERTIME\",\"note\":\"AI 不该标\"},"
                                + "{\"code\":\"UNKNOWN\"},"
                                + "{\"code\":\"JARGON\",\"note\":\""
                                + longNote
                                + "\"},"
                                + "{\"code\":\"ABRUPT\"}]}]}");

        // 断言
        var risks = drafts.get(1).risks();
        assertThat(risks.stream().map(risk -> risk.get("code")).toList())
                .containsExactly("FABRICATION", "JARGON", "ABRUPT");
        assertThat(risks.get(0)).containsEntry("note", "页面没有 80% 的出处");
        assertThat((String) risks.get(1).get("note")).hasSize(TranscriptRunner.MAX_RISK_NOTE);
        assertThat(risks.get(2)).containsEntry("note", "");
    }

    @Test
    @DisplayName("Given 非 JSON 或缺 pages 的输出 When 解析 Then 返回空")
    void should_return_empty_when_output_invalid() {
        assertThat(TranscriptRunner.parseDrafts("抱歉，我无法完成")).isEmpty();
        assertThat(TranscriptRunner.parseDrafts("{\"0\":\"旧格式\"}")).isEmpty();
        assertThat(TranscriptRunner.parseDrafts(null)).isEmpty();
    }

    @Test
    @DisplayName("Given 讲稿与元数据 When 写入 Then 记技能、助理与风险，审核回到待审核，整页音频作废、数字人标过期")
    void should_record_skill_and_assistant_when_apply_transcript() {
        // 准备参数
        var data = new LinkedHashMap<String, Object>();
        data.put("audio", Map.of("fileId", 1));
        data.put("audioHash", "h");
        data.put("avatar", Map.of("stale", false));
        data.put(
                "review",
                Map.of("status", "approved", "transcriptHash", "old", "by", 1, "at", "2026-12-20"));
        var risks = List.<Map<String, Object>>of(Map.of("code", "JARGON", "note", "RAG 未解释"));
        var meta =
                new TranscriptRunner.DraftMeta(
                        TranscriptRunner.SKILL_KEY, 2, "user.assistant.default.1", 7);

        // 调用
        var result = TranscriptRunner.applyTranscript(data, "第一句。", risks, "hash-1", meta, "n1");

        // 断言
        assertThat(result.get("transcriptMeta"))
                .isEqualTo(
                        Map.of(
                                "source",
                                "ai",
                                "inputHash",
                                "hash-1",
                                "skill",
                                TranscriptRunner.SKILL_KEY,
                                "skillVersion",
                                2,
                                "assistantId",
                                "user.assistant.default.1",
                                "assistantRevision",
                                7L,
                                "risks",
                                risks));
        assertThat(result.get("review")).isEqualTo(Map.of("status", "pending"));
        assertThat(result)
                .doesNotContainKeys("audio", "audioHash")
                .containsEntry("timing", "estimated");
        assertThat(result.get("avatar")).isEqualTo(Map.of("stale", Boolean.TRUE));
    }

    @Test
    @DisplayName("Given 旧 cue 与新讲稿 When 对齐 Then 文本未变的保留 id 与音频，变了的生成新 id 且无音频")
    void should_keep_audio_when_sentence_unchanged() {
        // 准备参数
        var kept = new LinkedHashMap<String, Object>();
        kept.put("id", "n1-c1");
        kept.put("text", "不变的句子。");
        kept.put("audio", Map.of("fileId", 1, "hash", "h"));
        kept.put("pauseMs", 500);
        var changed = new LinkedHashMap<String, Object>();
        changed.put("id", "n1-c2");
        changed.put("text", "旧句子。");
        changed.put("audio", Map.of("fileId", 2, "hash", "h2"));

        // 调用
        var merged =
                TranscriptRunner.mergeCues(
                        List.of(kept, changed),
                        NarrationText.estimateCues("不变的句子。新句子。", "n1"),
                        "n1");

        // 断言
        assertThat(merged).hasSize(2);
        assertThat(merged.get(0))
                .containsEntry("id", "n1-c1")
                .containsEntry("pauseMs", 500)
                .containsKey("audio");
        assertThat(merged.get(1).get("id")).isNotIn("n1-c1", "n1-c2");
        assertThat(merged.get(1)).doesNotContainKey("audio");
    }
}
