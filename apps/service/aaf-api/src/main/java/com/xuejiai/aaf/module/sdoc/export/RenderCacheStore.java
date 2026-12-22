package com.xuejiai.aaf.module.sdoc.export;

import java.util.Optional;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;

import lombok.RequiredArgsConstructor;

/** {@code sdoc_render_cache} 的读写（AAF-144 #14413）：导出片段的缓存键 → 平台文件 id，按所有者隔离。 */
@Component
@RequiredArgsConstructor
class RenderCacheStore {

    /** 一条缓存。 */
    record Entry(long id, long fileId) {}

    private final NamedParameterJdbcTemplate jdbcTemplate;

    Optional<Entry> find(long ownerId, String hash) {
        return jdbcTemplate
                .query(
                        "SELECT id, file_id FROM sdoc_render_cache WHERE owner_id = :ownerId AND hash = :hash",
                        params(ownerId, hash),
                        (rs, rowNum) -> new Entry(rs.getLong("id"), rs.getLong("file_id")))
                .stream()
                .findFirst();
    }

    /**
     * 记一条缓存；同一键已有记录（并发导出同一片段）时不覆盖。
     *
     * @return 新记录的 id；已有记录时为空
     */
    Optional<Long> insertIfAbsent(long ownerId, String hash, long fileId) {
        return jdbcTemplate
                .queryForList(
                        """
                        INSERT INTO sdoc_render_cache (owner_id, hash, file_id)
                        VALUES (:ownerId, :hash, :fileId)
                        ON CONFLICT (owner_id, hash) DO NOTHING
                        RETURNING id
                        """,
                        params(ownerId, hash).addValue("fileId", fileId),
                        Long.class)
                .stream()
                .findFirst();
    }

    /** 删掉一条缓存（文件已读不到时）。 */
    void delete(long id) {
        jdbcTemplate.update(
                "DELETE FROM sdoc_render_cache WHERE id = :id",
                new MapSqlParameterSource("id", id));
    }

    private static MapSqlParameterSource params(long ownerId, String hash) {
        return new MapSqlParameterSource().addValue("ownerId", ownerId).addValue("hash", hash);
    }
}
