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

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/catalog")
public class CatalogController {

    private final JdbcTemplate jdbc;
    private final AuthService authService;
    private final AuditService auditService;
    private final DbHelper db;

    public CatalogController(JdbcTemplate jdbc, AuthService authService, AuditService auditService, DbHelper db) {
        this.jdbc = jdbc;
        this.authService = authService;
        this.auditService = auditService;
        this.db = db;
    }

    // ---- Categories ----
    @GetMapping("/categories")
    public Map<String, Object> listCategories(HttpServletRequest req) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAnyPermission(user, "PRODUCT_VIEW", "PRODUCT_MANAGE");
        List<Map<String, Object>> rows = jdbc.queryForList(
                """
                SELECT c.id, c.name, c.parent_id, p.name AS parent_name, c.active, c.created_at, c.updated_at,
                       (SELECT COUNT(*) FROM products pr WHERE pr.category_id = c.id) AS product_count
                FROM categories c
                LEFT JOIN categories p ON p.id = c.parent_id
                ORDER BY COALESCE(p.name, c.name) ASC, c.parent_id IS NOT NULL ASC, c.name ASC
                """
        );
        return Map.of("categories", rows);
    }

    @PostMapping("/categories")
    public ResponseEntity<Map<String, Object>> createCategory(HttpServletRequest req, @RequestBody Map<String, Object> body) {
        AuthUser user = authService.requireAuth(req);
        authService.requirePermission(user, "PRODUCT_MANAGE");

        String name = DbHelper.asString(body.get("name"), "").trim();
        if (name.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Category name is required");
        Long parentId = body.get("parentId") != null && !String.valueOf(body.get("parentId")).isBlank()
                ? DbHelper.asLong(body.get("parentId")) : null;
        boolean active = !body.containsKey("active") || DbHelper.asBool(body.get("active"), true);

        if (parentId == null) {
            List<Map<String, Object>> dup = jdbc.queryForList(
                    "SELECT id FROM categories WHERE LOWER(name) = LOWER(?) AND parent_id IS NULL", name);
            if (!dup.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Root category '" + name + "' already exists");
        } else {
            List<Map<String, Object>> dup = jdbc.queryForList(
                    "SELECT id FROM categories WHERE LOWER(name) = LOWER(?) AND parent_id = ?", name, parentId);
            if (!dup.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Subcategory '" + name + "' already exists");
        }

        long id = db.insertAndGetId(
                "INSERT INTO categories (name, parent_id, active) VALUES (?, ?, ?)",
                name, parentId, active
        );
        auditService.log(user.getId(), "CREATE_CATEGORY", "CATEGORY", id, Map.of("name", name, "parentId", parentId != null ? parentId : 0));
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(Map.of("category", jdbc.queryForMap("SELECT * FROM categories WHERE id = ?", id)));
    }

    @PostMapping("/categories/bulk")
    @Transactional
    @SuppressWarnings("unchecked")
    public ResponseEntity<Map<String, Object>> bulkCreateCategories(HttpServletRequest req, @RequestBody Map<String, Object> body) {
        AuthUser user = authService.requireAuth(req);
        authService.requirePermission(user, "PRODUCT_MANAGE");

        Long parentId = body.get("parentId") != null && !String.valueOf(body.get("parentId")).isBlank()
                ? DbHelper.asLong(body.get("parentId")) : null;
        List<String> names = new ArrayList<>();
        if (body.get("names") instanceof List<?> rawList) {
            for (Object o : rawList) {
                String n = String.valueOf(o).trim();
                if (!n.isEmpty()) names.add(n);
            }
        }
        String rawText = DbHelper.asString(body.get("namesText"), "");
        if (!rawText.isBlank()) {
            for (String token : rawText.split("[,\\r\\n]+")) {
                String n = token.trim();
                if (!n.isEmpty()) names.add(n);
            }
        }
        if (names.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Provide at least one category name");
        }

        List<Map<String, Object>> created = new ArrayList<>();
        List<String> skipped = new ArrayList<>();
        for (String name : names.stream().distinct().toList()) {
            List<Map<String, Object>> dup = parentId == null
                    ? jdbc.queryForList("SELECT id FROM categories WHERE LOWER(name) = LOWER(?) AND parent_id IS NULL", name)
                    : jdbc.queryForList("SELECT id FROM categories WHERE LOWER(name) = LOWER(?) AND parent_id = ?", name, parentId);
            if (!dup.isEmpty()) {
                skipped.add(name);
                continue;
            }
            long id = db.insertAndGetId(
                    "INSERT INTO categories (name, parent_id, active) VALUES (?, ?, TRUE)",
                    name, parentId
            );
            auditService.log(user.getId(), "CREATE_CATEGORY", "CATEGORY", id, Map.of("name", name, "parentId", parentId != null ? parentId : 0));
            created.add(jdbc.queryForMap("SELECT * FROM categories WHERE id = ?", id));
        }
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(Map.of("created", created, "skipped", skipped));
    }

    @PutMapping("/categories/{id}")
    public Map<String, Object> updateCategory(HttpServletRequest req, @PathVariable long id, @RequestBody Map<String, Object> body) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAdmin(user);
        authService.requirePermission(user, "PRODUCT_MANAGE");

        List<Map<String, Object>> existing = jdbc.queryForList("SELECT * FROM categories WHERE id = ?", id);
        if (existing.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "Category not found");
        Map<String, Object> cur = existing.get(0);

        String name = DbHelper.asString(body.getOrDefault("name", cur.get("name")), "").trim();
        if (name.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Category name is required");
        Long parentId = body.containsKey("parentId")
                ? (body.get("parentId") != null && !String.valueOf(body.get("parentId")).isBlank() ? DbHelper.asLong(body.get("parentId")) : null)
                : (cur.get("parent_id") != null ? DbHelper.asLong(cur.get("parent_id")) : null);
        if (parentId != null && parentId == id) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Category cannot be its own parent");
        }
        boolean active = body.containsKey("active") ? DbHelper.asBool(body.get("active"), true) : DbHelper.asBool(cur.get("active"), true);

        jdbc.update("UPDATE categories SET name = ?, parent_id = ?, active = ? WHERE id = ?", name, parentId, active, id);
        auditService.log(user.getId(), "UPDATE_CATEGORY", "CATEGORY", id, Map.of("name", name, "active", active));
        return Map.of("category", jdbc.queryForMap("SELECT * FROM categories WHERE id = ?", id));
    }

    // ---- Brands ----
    @GetMapping("/brands")
    public Map<String, Object> listBrands(HttpServletRequest req) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAnyPermission(user, "PRODUCT_VIEW", "PRODUCT_MANAGE");
        List<Map<String, Object>> rows = jdbc.queryForList(
                """
                SELECT b.id, b.name, b.active,
                       (SELECT COUNT(*) FROM products p WHERE p.brand_id = b.id) AS product_count
                FROM brands b
                ORDER BY b.name ASC
                """
        );
        return Map.of("brands", rows);
    }

    @PostMapping("/brands")
    public ResponseEntity<Map<String, Object>> createBrand(HttpServletRequest req, @RequestBody Map<String, Object> body) {
        AuthUser user = authService.requireAuth(req);
        authService.requirePermission(user, "PRODUCT_MANAGE");

        String name = DbHelper.asString(body.get("name"), "").trim();
        if (name.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Brand name is required");
        boolean active = !body.containsKey("active") || DbHelper.asBool(body.get("active"), true);
        if (!jdbc.queryForList("SELECT id FROM brands WHERE LOWER(name) = LOWER(?)", name).isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Brand '" + name + "' already exists");
        }

        long id = db.insertAndGetId("INSERT INTO brands (name, active) VALUES (?, ?)", name, active);
        auditService.log(user.getId(), "CREATE_BRAND", "BRAND", id, Map.of("name", name));
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(Map.of("brand", jdbc.queryForMap("SELECT * FROM brands WHERE id = ?", id)));
    }

    @PutMapping("/brands/{id}")
    public Map<String, Object> updateBrand(HttpServletRequest req, @PathVariable long id, @RequestBody Map<String, Object> body) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAdmin(user);
        authService.requirePermission(user, "PRODUCT_MANAGE");

        List<Map<String, Object>> existing = jdbc.queryForList("SELECT * FROM brands WHERE id = ?", id);
        if (existing.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "Brand not found");
        Map<String, Object> cur = existing.get(0);

        String name = DbHelper.asString(body.getOrDefault("name", cur.get("name")), "").trim();
        if (name.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Brand name is required");
        boolean active = body.containsKey("active") ? DbHelper.asBool(body.get("active"), true) : DbHelper.asBool(cur.get("active"), true);

        jdbc.update("UPDATE brands SET name = ?, active = ? WHERE id = ?", name, active, id);
        auditService.log(user.getId(), "UPDATE_BRAND", "BRAND", id, Map.of("name", name, "active", active));
        return Map.of("brand", jdbc.queryForMap("SELECT * FROM brands WHERE id = ?", id));
    }

    // ---- Units ----
    @GetMapping("/units")
    public Map<String, Object> listUnits(HttpServletRequest req) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAnyPermission(user, "PRODUCT_VIEW", "PRODUCT_MANAGE", "SALE_CREATE");
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT id, name, symbol, decimal_allowed FROM units ORDER BY id ASC");
        return Map.of("units", rows);
    }

    @PostMapping("/units")
    public ResponseEntity<Map<String, Object>> createUnit(HttpServletRequest req, @RequestBody Map<String, Object> body) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAdmin(user);
        authService.requirePermission(user, "PRODUCT_MANAGE");

        String name = DbHelper.asString(body.get("name"), "").trim();
        String symbol = DbHelper.asString(body.get("symbol"), "").trim();
        if (name.isEmpty() || symbol.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Unit name and symbol are required");
        }
        boolean decimalAllowed = DbHelper.asBool(body.containsKey("decimalAllowed") ? body.get("decimalAllowed") : body.get("decimal_allowed"), false);
        long id = db.insertAndGetId("INSERT INTO units (name, symbol, decimal_allowed) VALUES (?, ?, ?)", name, symbol, decimalAllowed);
        auditService.log(user.getId(), "CREATE_UNIT", "UNIT", id, Map.of("name", name, "symbol", symbol));
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(Map.of("unit", jdbc.queryForMap("SELECT * FROM units WHERE id = ?", id)));
    }

    @PutMapping("/units/{id}")
    public Map<String, Object> updateUnit(HttpServletRequest req, @PathVariable long id, @RequestBody Map<String, Object> body) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAdmin(user);
        authService.requirePermission(user, "PRODUCT_MANAGE");

        List<Map<String, Object>> existing = jdbc.queryForList("SELECT * FROM units WHERE id = ?", id);
        if (existing.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "Unit not found");
        Map<String, Object> cur = existing.get(0);

        String name = DbHelper.asString(body.getOrDefault("name", cur.get("name")), "").trim();
        String symbol = DbHelper.asString(body.getOrDefault("symbol", cur.get("symbol")), "").trim();
        boolean decimalAllowed = body.containsKey("decimalAllowed") || body.containsKey("decimal_allowed")
                ? DbHelper.asBool(body.containsKey("decimalAllowed") ? body.get("decimalAllowed") : body.get("decimal_allowed"), false)
                : DbHelper.asBool(cur.get("decimal_allowed"), false);

        jdbc.update("UPDATE units SET name = ?, symbol = ?, decimal_allowed = ? WHERE id = ?", name, symbol, decimalAllowed, id);
        auditService.log(user.getId(), "UPDATE_UNIT", "UNIT", id, Map.of("name", name, "symbol", symbol));
        return Map.of("unit", jdbc.queryForMap("SELECT * FROM units WHERE id = ?", id));
    }

    // ---- Tax Rates ----
    @GetMapping("/tax-rates")
    public Map<String, Object> listTaxRates(HttpServletRequest req) {
        authService.requireAuth(req);
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT id, name, rate, active FROM tax_rates ORDER BY rate ASC, id ASC");
        return Map.of("taxRates", rows);
    }

    @PostMapping("/tax-rates")
    public ResponseEntity<Map<String, Object>> createTaxRate(HttpServletRequest req, @RequestBody Map<String, Object> body) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAdmin(user);
        authService.requirePermission(user, "SETTINGS_MANAGE");

        String name = DbHelper.asString(body.get("name"), "").trim();
        double rate = DbHelper.asDouble(body, "rate", -1);
        if (name.isEmpty() || rate < 0 || rate > 100) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Tax rate name and percentage (0 to 100) are required");
        }
        boolean active = !body.containsKey("active") || DbHelper.asBool(body.get("active"), true);
        long id = db.insertAndGetId("INSERT INTO tax_rates (name, rate, active) VALUES (?, ?, ?)", name, rate, active);
        auditService.log(user.getId(), "CREATE_TAX_RATE", "TAX_RATE", id, Map.of("name", name, "rate", rate));
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(Map.of("taxRate", jdbc.queryForMap("SELECT * FROM tax_rates WHERE id = ?", id)));
    }

    @PutMapping("/tax-rates/{id}")
    public Map<String, Object> updateTaxRate(HttpServletRequest req, @PathVariable long id, @RequestBody Map<String, Object> body) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAdmin(user);
        authService.requirePermission(user, "SETTINGS_MANAGE");

        List<Map<String, Object>> existing = jdbc.queryForList("SELECT * FROM tax_rates WHERE id = ?", id);
        if (existing.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "Tax rate not found");
        Map<String, Object> cur = existing.get(0);

        String name = DbHelper.asString(body.getOrDefault("name", cur.get("name")), "").trim();
        double rate = body.containsKey("rate") ? DbHelper.asDouble(body, "rate", 0) : DbHelper.asDouble(cur.get("rate"));
        if (name.isEmpty() || rate < 0 || rate > 100) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Tax rate must be between 0 and 100");
        }
        boolean active = body.containsKey("active") ? DbHelper.asBool(body.get("active"), true) : DbHelper.asBool(cur.get("active"), true);

        jdbc.update("UPDATE tax_rates SET name = ?, rate = ?, active = ? WHERE id = ?", name, rate, active, id);
        auditService.log(user.getId(), "UPDATE_TAX_RATE", "TAX_RATE", id, Map.of("name", name, "rate", rate, "active", active));
        return Map.of("taxRate", jdbc.queryForMap("SELECT * FROM tax_rates WHERE id = ?", id));
    }
}
