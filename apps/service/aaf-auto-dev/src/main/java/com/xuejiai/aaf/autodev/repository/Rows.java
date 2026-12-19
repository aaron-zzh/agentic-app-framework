package com.xuejiai.aaf.autodev.repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;

/** 结果集读取与参数转换的公共小工具，仓库层内部使用。 */
final class Rows {

    private Rows() {}

    /** 读取 timestamptz 列。PostgreSQL 驱动不支持直接读成 {@link Instant}，经 OffsetDateTime 转换。 */
    static Instant instant(ResultSet rs, String column) throws SQLException {
        var value = rs.getObject(column, OffsetDateTime.class);
        return value == null ? null : value.toInstant();
    }

    /** 读取 text[] 列，空值按空列表处理。 */
    static List<String> textList(ResultSet rs, String column) throws SQLException {
        var array = rs.getArray(column);
        if (array == null) {
            return List.of();
        }
        try {
            return List.of((String[]) array.getArray());
        } finally {
            array.free();
        }
    }

    /** 读取可空的 bigint 列。 */
    static Long nullableLong(ResultSet rs, String column) throws SQLException {
        long value = rs.getLong(column);
        return rs.wasNull() ? null : value;
    }

    /** 读取可空的 double 列。 */
    static Double nullableDouble(ResultSet rs, String column) throws SQLException {
        double value = rs.getDouble(column);
        return rs.wasNull() ? null : value;
    }

    /** 读取枚举列，库里的值与枚举常量名一致。 */
    static <E extends Enum<E>> E enumValue(ResultSet rs, String column, Class<E> type)
            throws SQLException {
        var value = rs.getString(column);
        return value == null ? null : Enum.valueOf(type, value);
    }

    /** 列表转成可绑定到 text[] 参数的数组。 */
    static String[] toArray(List<String> values) {
        return values == null ? new String[0] : values.toArray(String[]::new);
    }

    /** 枚举集合转成名称数组，用于 IN 参数。 */
    static List<String> names(java.util.Collection<? extends Enum<?>> values) {
        return values.stream().map(Enum::name).toList();
    }
}
