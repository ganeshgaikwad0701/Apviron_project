package com.apv.hsm.service;

import com.apv.hsm.exception.ApiException;
import com.apv.hsm.model.AuthUser;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class AuthService {

    public static final Set<String> ALLOWED_ROLES = Set.of("ADMIN", "SELLER");

    public static final Set<String> SELLER_ELIGIBLE_PERMISSIONS = Set.of(
            "PRODUCT_VIEW",
            "PRODUCT_MANAGE",
            "CUSTOMER_MANAGE",
            "SALE_CREATE",
            "SALE_VIEW",
            "RETURN_CREATE"
    );

    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;
    private final BCryptPasswordEncoder passwordEncoder = new BCryptPasswordEncoder();
    private final byte[] tokenSecretBytes;
    private final Map<String, Long> revokedTokens = new ConcurrentHashMap<>();

    public AuthService(
            JdbcTemplate jdbc,
            ObjectMapper mapper,
            @Value("${hsm.auth.token-secret:apv-hsm-hardware-shop-token-signing-secret-2026}") String tokenSecret
    ) {
        this.jdbc = jdbc;
        this.mapper = mapper;
        this.tokenSecretBytes = tokenSecret.getBytes(StandardCharsets.UTF_8);
    }

    public String hashPassword(String rawPassword) {
        return passwordEncoder.encode(rawPassword);
    }

    public boolean verifyPassword(String rawPassword, String storedHash) {
        if (rawPassword == null || storedHash == null || storedHash.isBlank()) {
            return false;
        }
        return passwordEncoder.matches(rawPassword, storedHash);
    }

    public boolean isSupportedRole(String role) {
        return role != null && ALLOWED_ROLES.contains(role.trim().toUpperCase());
    }

    public String createToken(long userId) {
        try {
            long exp = Instant.now().plus(24, ChronoUnit.HOURS).getEpochSecond();
            String jti = UUID.randomUUID().toString();
            String payloadJson = mapper.writeValueAsString(Map.of(
                    "uid", userId,
                    "exp", exp,
                    "jti", jti
            ));
            String payloadB64 = Base64.getUrlEncoder().withoutPadding()
                    .encodeToString(payloadJson.getBytes(StandardCharsets.UTF_8));
            String sigB64 = sign(payloadB64);
            return "HSM." + payloadB64 + "." + sigB64;
        } catch (Exception e) {
            throw new IllegalStateException("Token generation failed", e);
        }
    }

    public void revokeToken(String token) {
        if (token == null || token.isBlank()) return;
        try {
            Map<String, Object> claims = parseAndVerifyClaims(token);
            String jti = String.valueOf(claims.get("jti"));
            long exp = DbHelper.asLong(claims.get("exp"));
            revokedTokens.put(jti, exp);
            long now = Instant.now().getEpochSecond();
            revokedTokens.entrySet().removeIf(e -> e.getValue() < now);
        } catch (Exception ignored) {
            // ignore already invalid token on logout
        }
    }

    private String sign(String payloadB64) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(tokenSecretBytes, "HmacSHA256"));
        byte[] sig = mac.doFinal(payloadB64.getBytes(StandardCharsets.UTF_8));
        return Base64.getUrlEncoder().withoutPadding().encodeToString(sig);
    }

    private Map<String, Object> parseAndVerifyClaims(String token) {
        String[] parts = token.split("\\.");
        if (parts.length != 3 || !"HSM".equals(parts[0])) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "Invalid authentication token");
        }
        try {
            String expectedSig = sign(parts[1]);
            if (!MessageDigest.isEqual(
                    expectedSig.getBytes(StandardCharsets.UTF_8),
                    parts[2].getBytes(StandardCharsets.UTF_8))) {
                throw new ApiException(HttpStatus.UNAUTHORIZED, "Invalid authentication signature");
            }
            byte[] decoded = Base64.getUrlDecoder().decode(parts[1]);
            Map<String, Object> claims = mapper.readValue(decoded, new TypeReference<>() {});
            long exp = DbHelper.asLong(claims.get("exp"));
            if (exp < Instant.now().getEpochSecond()) {
                throw new ApiException(HttpStatus.UNAUTHORIZED, "Session expired, please log in again");
            }
            String jti = String.valueOf(claims.get("jti"));
            if (revokedTokens.containsKey(jti)) {
                throw new ApiException(HttpStatus.UNAUTHORIZED, "Session logged out, please sign in again");
            }
            return claims;
        } catch (ApiException ex) {
            throw ex;
        } catch (Exception e) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "Malformed authentication token");
        }
    }

    public AuthUser loadActiveUserById(long userId) {
        List<Map<String, Object>> users = jdbc.queryForList(
                "SELECT id, username, full_name, active, last_login_at FROM users WHERE id = ?",
                userId
        );
        if (users.isEmpty()) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "User not found");
        }
        return hydrateAuthUser(users.get(0));
    }

    public AuthUser hydrateAuthUser(Map<String, Object> userRow) {
        long uid = DbHelper.asLong(userRow.get("id"));
        boolean active = DbHelper.asBool(userRow.get("active"), false);
        if (!active) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "User account is inactive");
        }

        List<String> roleCodes = jdbc.queryForList(
                """
                SELECT r.role_code
                FROM roles r
                JOIN user_roles ur ON ur.role_id = r.id
                WHERE ur.user_id = ?
                ORDER BY CASE WHEN r.role_code = 'ADMIN' THEN 0 ELSE 1 END, r.id ASC
                """,
                String.class,
                uid
        );

        List<String> supportedRoles = roleCodes.stream()
                .map(r -> r != null ? r.trim().toUpperCase() : "")
                .filter(this::isSupportedRole)
                .distinct()
                .toList();

        if (supportedRoles.isEmpty()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "This account role is not active. Only Admin and Seller accounts can access HSM.");
        }

        String primaryRole = supportedRoles.contains("ADMIN") ? "ADMIN" : "SELLER";

        List<String> perms;
        if ("ADMIN".equals(primaryRole)) {
            perms = jdbc.queryForList("SELECT permission_code FROM permissions ORDER BY id ASC", String.class);
        } else {
            perms = jdbc.queryForList(
                    """
                    SELECT DISTINCT p.permission_code
                    FROM permissions p
                    JOIN role_permissions rp ON rp.permission_id = p.id
                    JOIN roles r ON r.id = rp.role_id
                    WHERE r.role_code = 'SELLER'
                    ORDER BY p.permission_code ASC
                    """,
                    String.class
            ).stream().filter(SELLER_ELIGIBLE_PERMISSIONS::contains).toList();
        }

        AuthUser u = new AuthUser();
        u.setId(uid);
        u.setUsername(String.valueOf(userRow.get("username")));
        u.setFullName(String.valueOf(userRow.get("full_name")));
        u.setRole(primaryRole);
        u.setRoles(supportedRoles);
        u.setPermissions(perms);
        u.setActive(true);
        Object lastLogin = userRow.get("last_login_at");
        u.setLastLoginAt(lastLogin != null ? String.valueOf(lastLogin) : null);
        return u;
    }

    public AuthUser requireAuth(HttpServletRequest req) {
        Object cached = req.getAttribute("HSM_AUTH_USER");
        if (cached instanceof AuthUser cachedUser) {
            return cachedUser;
        }
        String header = req.getHeader("Authorization");
        if (header == null || !header.startsWith("Bearer ")) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "Authentication required");
        }
        String token = header.substring(7).trim();
        if (token.isEmpty()) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "Authentication required");
        }
        Map<String, Object> claims = parseAndVerifyClaims(token);
        long uid = DbHelper.asLong(claims.get("uid"));
        AuthUser user = loadActiveUserById(uid);
        req.setAttribute("HSM_AUTH_USER", user);
        return user;
    }

    public boolean hasPermission(AuthUser user, String perm) {
        if (user == null || !isSupportedRole(user.getRole())) return false;
        if ("ADMIN".equals(user.getRole())) return true;
        return user.getPermissions() != null && user.getPermissions().contains(perm);
    }

    public void requireAdmin(AuthUser user) {
        if (user == null || !"ADMIN".equals(user.getRole())) {
            throw new ApiException(HttpStatus.FORBIDDEN, "Admin access required");
        }
    }

    public void requirePermission(AuthUser user, String perm) {
        if (!hasPermission(user, perm)) {
            throw new ApiException(
                    HttpStatus.FORBIDDEN,
                    "Permission denied: requires '" + perm + "'",
                    Map.of("requiredPermission", perm)
            );
        }
    }

    public void requireAnyPermission(AuthUser user, String... perms) {
        for (String perm : perms) {
            if (hasPermission(user, perm)) return;
        }
        throw new ApiException(HttpStatus.FORBIDDEN, "Permission denied");
    }

    public AuthUser authorizeOrOverride(AuthUser user, String perm, Map<String, Object> overrideAuth) {
        if (hasPermission(user, perm)) {
            return user;
        }
        if (overrideAuth == null
                || overrideAuth.get("username") == null
                || overrideAuth.get("password") == null
                || String.valueOf(overrideAuth.get("username")).trim().isEmpty()
                || String.valueOf(overrideAuth.get("password")).trim().isEmpty()) {
            throw new ApiException(
                    HttpStatus.FORBIDDEN,
                    "Permission '" + perm + "' required. Provide Admin credentials to authorize.",
                    Map.of("requiresOverride", true, "permission", perm)
            );
        }
        String supUsername = String.valueOf(overrideAuth.get("username")).trim();
        String supPass = String.valueOf(overrideAuth.get("password"));

        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT id, username, password_hash, full_name, active, last_login_at FROM users WHERE username = ? AND active = TRUE",
                supUsername
        );
        if (rows.isEmpty()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "Authorizing account not found or inactive");
        }
        Map<String, Object> supRow = rows.get(0);
        if (!verifyPassword(supPass, String.valueOf(supRow.get("password_hash")))) {
            throw new ApiException(HttpStatus.FORBIDDEN, "Invalid authorizing password");
        }
        AuthUser sup = hydrateAuthUser(supRow);
        if (!hasPermission(sup, perm)) {
            throw new ApiException(HttpStatus.FORBIDDEN, "Selected user does not have '" + perm + "' permission");
        }
        return sup;
    }
}
