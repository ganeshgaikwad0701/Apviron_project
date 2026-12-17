package com.apv.hsm.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.stereotype.Component;

import java.sql.PreparedStatement;
import java.sql.Statement;
import java.sql.Types;
import java.util.Map;

@Component
public class DbHelper {
    private final JdbcTemplate jdbc;

    public DbHelper(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public long insertAndGetId(String sql, Object... args) {
        KeyHolder keyHolder = new GeneratedKeyHolder();
        jdbc.update(con -> {
            PreparedStatement ps = con.prepareStatement(sql, Statement.RETURN_GENERATED_KEYS);
            for (int i = 0; i < args.length; i++) {
                Object val = args[i];
                if (val == null) {
                    ps.setNull(i + 1, Types.NULL);
                } else {
                    ps.setObject(i + 1, val);
                }
            }
            return ps;
        }, keyHolder);
        Number key = keyHolder.getKey();
        return key != null ? key.longValue() : 0L;
    }

    public static double asDouble(Object v) {
        return v instanceof Number n ? n.doubleValue() : (v != null ? Double.parseDouble(String.valueOf(v)) : 0.0);
    }

    public static double asDouble(Map<String, Object> m, String key, double fallback) {
        Object v = m.get(key);
        if (v == null) return fallback;
        if (v instanceof Number n) return n.doubleValue();
        try {
            return Double.parseDouble(String.valueOf(v));
        } catch (Exception e) {
            return fallback;
        }
    }

    public static long asLong(Object v) {
        return v instanceof Number n ? n.longValue() : (v != null ? Long.parseLong(String.valueOf(v)) : 0L);
    }

    public static long asLong(Map<String, Object> m, String key, long fallback) {
        Object v = m.get(key);
        if (v == null) return fallback;
        if (v instanceof Number n) return n.longValue();
        try {
            return Long.parseLong(String.valueOf(v));
        } catch (Exception e) {
            return fallback;
        }
    }

    public static int asInt(Object v) {
        if (v instanceof Boolean b) return b ? 1 : 0;
        return v instanceof Number n ? n.intValue() : (v != null ? Integer.parseInt(String.valueOf(v)) : 0);
    }

    public static String asString(Object v, String fallback) {
        return v != null ? String.valueOf(v) : fallback;
    }

    public static boolean asBool(Object v, boolean fallback) {
        if (v == null) return fallback;
        if (v instanceof Boolean b) return b;
        if (v instanceof Number n) return n.intValue() != 0;
        return Boolean.parseBoolean(String.valueOf(v));
    }
}
