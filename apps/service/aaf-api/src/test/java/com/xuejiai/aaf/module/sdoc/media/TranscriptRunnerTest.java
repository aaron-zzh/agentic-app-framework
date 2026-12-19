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
        assertThat(drafts).containsOnly(Map.entry(0, "第一页。"));
    }

    @Test
    @DisplayName("Given 非 JSON 或缺 pages 的输出 When 解析 Then 返回空")
    void should_return_empty_when_output_invalid() {
        assertThat(TranscriptRunner.parseDrafts("抱歉，我无法完成")).isEmpty();
        assertThat(TranscriptRunner.parseDrafts("{\"0\":\"旧格式\"}")).isEmpty();
        assertThat(TranscriptRunner.parseDrafts(null)).isEmpty();
    }

    @Test
    @DisplayName("Given 讲稿与元数据 When 写入 Then 记技能与助理，整页音频作废、数字人标过期")
    void should_record_skill_and_assistant_when_apply_transcript() {
        // 准备参数
        var data = new LinkedHashMap<String, Object>();
        data.put("audio", Map.of("fileId", 1));
        data.put("audioHash", "h");
        data.put("avatar", Map.of("stale", false));
        var meta =
                new TranscriptRunner.DraftMeta(
                        TranscriptRunner.SKILL_KEY, 2, "user.assistant.default.1", 7);

        // 调用
        var result = TranscriptRunner.applyTranscript(data, "第一句。", "hash-1", meta, "n1");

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
                                7L));
        assertThat(result)
                .doesNotContainKeys("audio", "audioHash")
                .containsEntry("timing", "estimated");
        assertThat((Map<?, ?>) result.get("avatar")).containsEntry("stale", Boolean.TRUE);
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
