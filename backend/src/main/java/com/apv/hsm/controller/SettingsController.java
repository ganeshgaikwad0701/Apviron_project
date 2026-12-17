package com.apv.hsm.controller;

import com.apv.hsm.exception.ApiException;
import com.apv.hsm.model.AuthUser;
import com.apv.hsm.service.AuditService;
import com.apv.hsm.service.AuthService;
import com.apv.hsm.service.DbHelper;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.*;

@RestController
@RequestMapping("/api/settings")
public class SettingsController {

    private final JdbcTemplate jdbc;
    private final AuthService authService;
    private final AuditService auditService;
    private final DbHelper db;

    public SettingsController(JdbcTemplate jdbc, AuthService authService, AuditService auditService, DbHelper db) {
        this.jdbc = jdbc;
        this.authService = authService;
        this.auditService = auditService;
        this.db = db;
    }

    @GetMapping
    public Map<String, Object> getAll(HttpServletRequest req) {
        AuthUser user = authService.requireAuth(req);
        List<Map<String, Object>> shopRows = jdbc.queryForList("SELECT * FROM shop_settings ORDER BY id ASC LIMIT 1");
        Map<String, Object> shop = shopRows.isEmpty() ? Map.of() : shopRows.get(0);

        Map<String, Object> resp = new LinkedHashMap<>();
        resp.put("shop", shop);
        resp.put("locations", jdbc.queryForList("SELECT * FROM stock_locations ORDER BY id ASC"));
        resp.put("taxRates", jdbc.queryForList("SELECT * FROM tax_rates ORDER BY rate ASC, id ASC"));

        if ("ADMIN".equals(user.getRole())) {
            resp.put("sequences", jdbc.queryForList("SELECT * FROM invoice_sequences ORDER BY id ASC"));
            resp.put("permissions", jdbc.queryForList("SELECT * FROM permissions ORDER BY id ASC"));
        }
        return resp;
    }

    @PutMapping("/shop")
    public Map<String, Object> updateShop(HttpServletRequest req, @RequestBody Map<String, Object> body) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAdmin(user);
        authService.requirePermission(user, "SETTINGS_MANAGE");

        List<Map<String, Object>> rows = jdbc.queryForList("SELECT * FROM shop_settings ORDER BY id ASC LIMIT 1");
        String shopName = DbHelper.asString(body.get("shop_name"), DbHelper.asString(body.get("shopName"), "My Hardware Shop")).trim();
        if (shopName.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Shop name is required");

        String address = DbHelper.asString(body.get("address"), "");
        String phone = DbHelper.asString(body.get("phone"), "");
        String gstin = DbHelper.asString(body.get("gstin"), "").trim().toUpperCase();
        String prefix = DbHelper.asString(body.get("invoice_prefix"), DbHelper.asString(body.get("invoicePrefix"), "INV")).trim();
        String printFmt = DbHelper.asString(body.get("print_format"), DbHelper.asString(body.get("printFormat"), "THERMAL_80")).trim().toUpperCase();
        if (!List.of("THERMAL_58", "THERMAL_80", "A4").contains(printFmt)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "print_format must be THERMAL_58, THERMAL_80, or A4");
        }
        String logoPath = DbHelper.asString(body.get("logo_path"), DbHelper.asString(body.get("logoPath"), ""));
        String billFooter = DbHelper.asString(body.get("bill_footer"), DbHelper.asString(body.get("billFooter"), ""));

        long shopId;
        if (rows.isEmpty()) {
            shopId = db.insertAndGetId(
                    "INSERT INTO shop_settings (shop_name, address, phone, gstin, invoice_prefix, print_format, logo_path, bill_footer) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                    shopName, address, phone, gstin, prefix, printFmt, logoPath, billFooter
            );
        } else {
            shopId = DbHelper.asLong(rows.get(0).get("id"));
            jdbc.update(
                    "UPDATE shop_settings SET shop_name = ?, address = ?, phone = ?, gstin = ?, invoice_prefix = ?, print_format = ?, logo_path = ?, bill_footer = ? WHERE id = ?",
                    shopName, address, phone, gstin, prefix, printFmt, logoPath, billFooter, shopId
            );
        }
        auditService.log(user.getId(), "UPDATE_SHOP_SETTINGS", "SHOP_SETTINGS", shopId,
                Map.of("shopName", shopName, "printFormat", printFmt));
        return Map.of("shop", jdbc.queryForMap("SELECT * FROM shop_settings WHERE id = ?", shopId));
    }

    @GetMapping("/sequences")
    public Map<String, Object> listSequences(HttpServletRequest req) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAdmin(user);
        authService.requirePermission(user, "SETTINGS_MANAGE");
        return Map.of("sequences", jdbc.queryForList("SELECT * FROM invoice_sequences ORDER BY financial_year DESC, document_type ASC"));
    }

    @PutMapping("/sequences/{id}")
    public Map<String, Object> updateSequence(HttpServletRequest req, @PathVariable long id, @RequestBody Map<String, Object> body) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAdmin(user);
        authService.requirePermission(user, "SETTINGS_MANAGE");

        if (jdbc.queryForList("SELECT id FROM invoice_sequences WHERE id = ?", id).isEmpty()) {
            throw new ApiException(HttpStatus.NOT_FOUND, "Invoice sequence not found");
        }
        long lastNumber = Math.max(0, DbHelper.asLong(body, "lastNumber", DbHelper.asLong(body, "last_number", 0)));
        jdbc.update("UPDATE invoice_sequences SET last_number = ? WHERE id = ?", lastNumber, id);
        auditService.log(user.getId(), "UPDATE_INVOICE_SEQUENCE", "INVOICE_SEQUENCE", id, Map.of("lastNumber", lastNumber));
        return Map.of("sequence", jdbc.queryForMap("SELECT * FROM invoice_sequences WHERE id = ?", id));
    }

    // ---- Users & Roles Management ----
    @GetMapping("/users")
    public Map<String, Object> listUsers(HttpServletRequest req) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAdmin(user);
        authService.requirePermission(user, "USER_MANAGE");

        List<Map<String, Object>> rows = jdbc.queryForList(
                """
                SELECT u.id, u.username, u.full_name, u.active, u.last_login_at, u.created_at, u.updated_at,
                       r.id AS role_id, r.role_code, r.role_name
                FROM users u
                JOIN user_roles ur ON ur.user_id = u.id
                JOIN roles r ON r.id = ur.role_id
                WHERE r.role_code IN ('ADMIN', 'SELLER')
                ORDER BY u.id ASC
                """
        );
        return Map.of("users", rows);
    }

    @PostMapping("/users")
    @Transactional
    public ResponseEntity<Map<String, Object>> createUser(HttpServletRequest req, @RequestBody Map<String, Object> body) {
        AuthUser caller = authService.requireAuth(req);
        authService.requireAdmin(caller);
        authService.requirePermission(caller, "USER_MANAGE");

        String username = DbHelper.asString(body.get("username"), "").trim();
        String fullName = DbHelper.asString(body.get("fullName"), "").trim();
        String roleCode = DbHelper.asString(body.get("role"), "").trim().toUpperCase();
        String password = DbHelper.asString(body.get("password"), "");

        if (username.isEmpty() || fullName.isEmpty() || roleCode.isEmpty() || password.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Username, full name, role, and password are required");
        }
        if (!authService.isSupportedRole(roleCode)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Invalid role: only ADMIN and SELLER are supported");
        }
        if (!jdbc.queryForList("SELECT id FROM users WHERE username = ?", username).isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Username already exists: " + username);
        }

        List<Map<String, Object>> roles = jdbc.queryForList("SELECT id FROM roles WHERE role_code = ?", roleCode);
        if (roles.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Role not found: " + roleCode);
        long roleId = DbHelper.asLong(roles.get(0).get("id"));
        boolean active = !body.containsKey("active") || DbHelper.asBool(body.get("active"), true);

        long uid = db.insertAndGetId(
                "INSERT INTO users (username, password_hash, full_name, active) VALUES (?, ?, ?, ?)",
                username, authService.hashPassword(password), fullName, active
        );
        jdbc.update("INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)", uid, roleId);

        auditService.log(caller.getId(), "CREATE_USER", "USER", uid, Map.of("username", username, "role", roleCode));
        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of("user", authService.loadActiveUserById(uid)));
    }

    @PutMapping("/users/{id}")
    @Transactional
    public Map<String, Object> updateUser(HttpServletRequest req, @PathVariable long id, @RequestBody Map<String, Object> body) {
        AuthUser caller = authService.requireAuth(req);
        authService.requireAdmin(caller);
        authService.requirePermission(caller, "USER_MANAGE");

        List<Map<String, Object>> existing = jdbc.queryForList("SELECT * FROM users WHERE id = ?", id);
        if (existing.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "User not found");
        Map<String, Object> cur = existing.get(0);

        List<String> curRoles = jdbc.queryForList(
                "SELECT r.role_code FROM roles r JOIN user_roles ur ON ur.role_id = r.id WHERE ur.user_id = ?",
                String.class, id
        );
        String currentRole = curRoles.contains("ADMIN") ? "ADMIN" : "SELLER";

        String fullName = DbHelper.asString(body.getOrDefault("fullName", cur.get("full_name")), "").trim();
        if (fullName.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Full name is required");
        String nextRole = DbHelper.asString(body.getOrDefault("role", currentRole), currentRole).trim().toUpperCase();
        if (!authService.isSupportedRole(nextRole)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Invalid role: only ADMIN and SELLER are supported");
        }
        boolean active = body.containsKey("active") ? DbHelper.asBool(body.get("active"), true) : DbHelper.asBool(cur.get("active"), true);

        if ("ADMIN".equals(currentRole) && (!"ADMIN".equals(nextRole) || !active)) {
            Integer otherActiveAdmins = jdbc.queryForObject(
                    """
                    SELECT COUNT(*) FROM users u
                    JOIN user_roles ur ON ur.user_id = u.id
                    JOIN roles r ON r.id = ur.role_id
                    WHERE r.role_code = 'ADMIN' AND u.active = TRUE AND u.id != ?
                    """,
                    Integer.class, id
            );
            if (otherActiveAdmins == null || otherActiveAdmins == 0) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "At least one active Admin user must remain enabled");
            }
        }

        String newPass = DbHelper.asString(body.get("password"), "");
        if (!newPass.isEmpty()) {
            jdbc.update("UPDATE users SET full_name = ?, active = ?, password_hash = ? WHERE id = ?",
                    fullName, active, authService.hashPassword(newPass), id);
        } else {
            jdbc.update("UPDATE users SET full_name = ?, active = ? WHERE id = ?", fullName, active, id);
        }

        long roleId = jdbc.queryForObject("SELECT id FROM roles WHERE role_code = ?", Long.class, nextRole);
        jdbc.update("DELETE FROM user_roles WHERE user_id = ?", id);
        jdbc.update("INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)", id, roleId);

        auditService.log(caller.getId(), "UPDATE_USER", "USER", id,
                Map.of("username", cur.get("username"), "role", nextRole, "active", active));
        return Map.of("ok", true);
    }

    @GetMapping("/roles")
    public Map<String, Object> listRoles(HttpServletRequest req) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAdmin(user);
        authService.requirePermission(user, "USER_MANAGE");

        List<Map<String, Object>> roles = jdbc.queryForList(
                "SELECT id, role_code, role_name, description FROM roles WHERE role_code IN ('ADMIN', 'SELLER') ORDER BY id ASC"
        );
        for (Map<String, Object> r : roles) {
            long rid = DbHelper.asLong(r.get("id"));
            r.put("permissions", jdbc.queryForList(
                    "SELECT p.permission_code FROM permissions p JOIN role_permissions rp ON rp.permission_id = p.id WHERE rp.role_id = ? ORDER BY p.id ASC",
                    String.class, rid
            ));
        }
        List<Map<String, Object>> allPermissions = jdbc.queryForList("SELECT id, permission_code, description FROM permissions ORDER BY id ASC");
        return Map.of("roles", roles, "permissions", allPermissions);
    }

    @PutMapping("/roles/{id}/permissions")
    @Transactional
    @SuppressWarnings("unchecked")
    public Map<String, Object> updateRolePermissions(
            HttpServletRequest req,
            @PathVariable long id,
            @RequestBody Map<String, Object> body
    ) {
        AuthUser caller = authService.requireAuth(req);
        authService.requireAdmin(caller);
        authService.requirePermission(caller, "USER_MANAGE");

        List<Map<String, Object>> rows = jdbc.queryForList("SELECT * FROM roles WHERE id = ?", id);
        if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "Role not found");
        String roleCode = String.valueOf(rows.get(0).get("role_code"));
        if ("ADMIN".equals(roleCode)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "ADMIN role always retains all permissions");
        }
        if (!(body.get("permissions") instanceof List<?> rawPerms)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "permissions list is required");
        }
        List<String> validCodes = rawPerms.stream()
                .map(String::valueOf)
                .filter(AuthService.SELLER_ELIGIBLE_PERMISSIONS::contains)
                .distinct()
                .toList();

        jdbc.update("DELETE FROM role_permissions WHERE role_id = ?", id);
        for (String code : validCodes) {
            List<Map<String, Object>> pRows = jdbc.queryForList("SELECT id FROM permissions WHERE permission_code = ?", code);
            if (!pRows.isEmpty()) {
                jdbc.update("INSERT IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)",
                        id, DbHelper.asLong(pRows.get(0).get("id")));
            }
        }
        auditService.log(caller.getId(), "UPDATE_ROLE_PERMISSIONS", "ROLE", id, Map.of("roleCode", roleCode, "permissions", validCodes));
        return Map.of("ok", true, "permissions", validCodes);
    }

    // ---- Audit Logs & Import Jobs ----
    @GetMapping("/audit-logs")
    public Map<String, Object> auditLogs(
            HttpServletRequest req,
            @RequestParam(required = false, defaultValue = "") String entityType,
            @RequestParam(required = false, defaultValue = "150") int limit
    ) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAdmin(user);
        authService.requirePermission(user, "AUDIT_VIEW");
        int safeLimit = Math.min(500, Math.max(20, limit));

        List<Map<String, Object>> logs;
        if (!entityType.trim().isEmpty() && !"ALL".equalsIgnoreCase(entityType.trim())) {
            logs = jdbc.queryForList(
                    """
                    SELECT al.*, COALESCE(u.username, 'system') AS username, COALESCE(u.full_name, 'System') AS full_name
                    FROM audit_logs al
                    LEFT JOIN users u ON u.id = al.user_id
                    WHERE al.entity_type = ?
                    ORDER BY al.created_at DESC, al.id DESC
                    LIMIT ?
                    """,
                    entityType.trim().toUpperCase(), safeLimit
            );
        } else {
            logs = jdbc.queryForList(
                    """
                    SELECT al.*, COALESCE(u.username, 'system') AS username, COALESCE(u.full_name, 'System') AS full_name
                    FROM audit_logs al
                    LEFT JOIN users u ON u.id = al.user_id
                    ORDER BY al.created_at DESC, al.id DESC
                    LIMIT ?
                    """,
                    safeLimit
            );
        }
        return Map.of("logs", logs);
    }

    @GetMapping("/imports")
    public Map<String, Object> listImports(HttpServletRequest req) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAdmin(user);
        authService.requirePermission(user, "PRODUCT_MANAGE");

        List<Map<String, Object>> jobs = jdbc.queryForList(
                """
                SELECT ij.*, u.full_name AS created_by_name, u.username AS created_by_username
                FROM import_jobs ij
                JOIN users u ON u.id = ij.created_by
                ORDER BY ij.created_at DESC, ij.id DESC
                LIMIT 100
                """
        );
        return Map.of("imports", jobs);
    }
}
