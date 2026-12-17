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
@RequestMapping("/api/products")
public class ProductController {

    private final JdbcTemplate jdbc;
    private final AuthService authService;
    private final AuditService auditService;
    private final DbHelper db;

    public ProductController(JdbcTemplate jdbc, AuthService authService, AuditService auditService, DbHelper db) {
        this.jdbc = jdbc;
        this.authService = authService;
        this.auditService = auditService;
        this.db = db;
    }

    @GetMapping
    public Map<String, Object> list(
            HttpServletRequest req,
            @RequestParam(required = false, defaultValue = "") String search,
            @RequestParam(required = false) Long categoryId,
            @RequestParam(required = false) Long brandId,
            @RequestParam(required = false, defaultValue = "false") boolean includeInactive,
            @RequestParam(required = false) Long locationId
    ) {
        AuthUser user = authService.requireAuth(req);
        authService.requirePermission(user, "PRODUCT_VIEW");

        List<String> where = new ArrayList<>();
        List<Object> params = new ArrayList<>();
        if (locationId != null) params.add(locationId);

        if (!includeInactive) {
            where.add("p.active = TRUE");
        }
        if (categoryId != null) {
            where.add("p.category_id = ?");
            params.add(categoryId);
        }
        if (brandId != null) {
            where.add("p.brand_id = ?");
            params.add(brandId);
        }
        if (!search.trim().isEmpty()) {
            where.add("(p.name LIKE ? OR p.sku LIKE ? OR p.barcode LIKE ? OR COALESCE(b.name, '') LIKE ?)");
            String like = "%" + search.trim() + "%";
            params.add(like);
            params.add(like);
            params.add(like);
            params.add(like);
        }

        String whereSql = where.isEmpty() ? "" : "WHERE " + String.join(" AND ", where);
        String locJoin = locationId != null ? " AND sb.location_id = ?" : "";

        List<Map<String, Object>> rows = jdbc.queryForList(
                """
                SELECT p.id, p.sku, p.barcode, p.name, p.category_id, c.name AS category_name,
                       p.brand_id, b.name AS brand_name, p.base_unit_id, u.name AS unit_name,
                       u.symbol AS unit_symbol, u.decimal_allowed,
                       p.tax_rate_id, tr.name AS tax_name, COALESCE(tr.rate, 0) AS tax_rate,
                       p.purchase_cost, p.sale_price, p.reorder_level, p.active, p.created_at, p.updated_at,
                       COALESCE(SUM(sb.quantity_on_hand), 0) AS total_stock
                FROM products p
                JOIN categories c ON c.id = p.category_id
                LEFT JOIN brands b ON b.id = p.brand_id
                JOIN units u ON u.id = p.base_unit_id
                LEFT JOIN tax_rates tr ON tr.id = p.tax_rate_id
                LEFT JOIN stock_balances sb ON sb.product_id = p.id %s
                %s
                GROUP BY p.id
                ORDER BY p.name ASC
                """.formatted(locJoin, whereSql),
                params.toArray()
        );

        List<Map<String, Object>> locLevels = jdbc.queryForList(
                """
                SELECT sb.product_id, sb.location_id, sl.code AS location_code, sl.name AS location_name, sb.quantity_on_hand
                FROM stock_balances sb
                JOIN stock_locations sl ON sl.id = sb.location_id
                ORDER BY sl.id ASC
                """
        );
        Map<Long, List<Map<String, Object>>> locMap = new HashMap<>();
        for (Map<String, Object> l : locLevels) {
            locMap.computeIfAbsent(DbHelper.asLong(l.get("product_id")), k -> new ArrayList<>()).add(l);
        }

        List<Map<String, Object>> convRows = jdbc.queryForList(
                """
                SELECT puc.id, puc.product_id, puc.unit_id, u.name AS unit_name, u.symbol AS unit_symbol,
                       u.decimal_allowed, puc.conversion_factor
                FROM product_unit_conversions puc
                JOIN units u ON u.id = puc.unit_id
                ORDER BY puc.conversion_factor ASC
                """
        );
        Map<Long, List<Map<String, Object>>> convMap = new HashMap<>();
        for (Map<String, Object> cv : convRows) {
            convMap.computeIfAbsent(DbHelper.asLong(cv.get("product_id")), k -> new ArrayList<>()).add(cv);
        }

        boolean includeCost = "ADMIN".equals(user.getRole()) || authService.hasPermission(user, "PRODUCT_MANAGE");
        for (Map<String, Object> r : rows) {
            long pid = DbHelper.asLong(r.get("id"));
            r.put("locationBalances", locMap.getOrDefault(pid, List.of()));
            r.put("conversions", convMap.getOrDefault(pid, List.of()));
            if (!includeCost) {
                r.put("purchase_cost", 0);
            }
        }

        return Map.of("products", rows);
    }

    @PostMapping
    @Transactional
    @SuppressWarnings("unchecked")
    public ResponseEntity<Map<String, Object>> create(HttpServletRequest req, @RequestBody Map<String, Object> body) {
        AuthUser user = authService.requireAuth(req);
        authService.requirePermission(user, "PRODUCT_MANAGE");

        String name = DbHelper.asString(body.get("name"), "").trim();
        String sku = DbHelper.asString(body.get("sku"), "").trim().toUpperCase();
        Long categoryId = body.get("categoryId") != null && !String.valueOf(body.get("categoryId")).isBlank()
                ? DbHelper.asLong(body.get("categoryId")) : null;
        Long baseUnitId = body.get("baseUnitId") != null && !String.valueOf(body.get("baseUnitId")).isBlank()
                ? DbHelper.asLong(body.get("baseUnitId")) : null;

        if (name.isEmpty() || sku.isEmpty() || categoryId == null || baseUnitId == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Product name, SKU, category, and base unit are required");
        }
        if (!jdbc.queryForList("SELECT id FROM products WHERE sku = ?", sku).isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "SKU already exists: " + sku);
        }

        String barcode = DbHelper.asString(body.get("barcode"), "").trim();
        String finalBarcode = barcode.isEmpty() ? null : barcode;
        if (finalBarcode != null && !jdbc.queryForList("SELECT id FROM products WHERE barcode = ?", finalBarcode).isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Barcode already exists: " + finalBarcode);
        }

        Long brandId = body.get("brandId") != null && !String.valueOf(body.get("brandId")).isBlank()
                ? DbHelper.asLong(body.get("brandId")) : null;
        Long taxRateId = body.get("taxRateId") != null && !String.valueOf(body.get("taxRateId")).isBlank()
                ? DbHelper.asLong(body.get("taxRateId")) : null;

        double purchaseCost = Math.max(0, DbHelper.asDouble(body, "purchaseCost", 0));
        double salePrice = Math.max(0, DbHelper.asDouble(body, "salePrice", 0));
        double reorderLevel = Math.max(0, DbHelper.asDouble(body, "reorderLevel", 0));
        boolean active = !body.containsKey("active") || DbHelper.asBool(body.get("active"), true);

        long pid = db.insertAndGetId(
                """
                INSERT INTO products (
                  sku, barcode, name, category_id, brand_id, base_unit_id, tax_rate_id,
                  purchase_cost, sale_price, reorder_level, active
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                sku, finalBarcode, name, categoryId, brandId, baseUnitId, taxRateId,
                purchaseCost, salePrice, reorderLevel, active
        );

        // Save secondary unit conversions if provided
        if (body.get("conversions") instanceof List<?> convList) {
            for (Object item : convList) {
                Map<String, Object> cm = (Map<String, Object>) item;
                Long unitId = cm.get("unitId") != null ? DbHelper.asLong(cm.get("unitId")) : null;
                double factor = DbHelper.asDouble(cm, "conversionFactor", 0);
                if (unitId != null && factor > 0 && !unitId.equals(baseUnitId)) {
                    jdbc.update(
                            "INSERT INTO product_unit_conversions (product_id, unit_id, conversion_factor) VALUES (?, ?, ?)",
                            pid, unitId, factor
                    );
                }
            }
        }

        // Initialize stock_balances for active stock locations
        long targetLocationId = DbHelper.asLong(body, "locationId", 0);
        if (targetLocationId == 0) {
            List<Map<String, Object>> locs = jdbc.queryForList("SELECT id FROM stock_locations ORDER BY id ASC LIMIT 1");
            targetLocationId = locs.isEmpty() ? 1L : DbHelper.asLong(locs.get(0).get("id"));
        }
        double openingStock = Math.max(0, DbHelper.asDouble(body, "openingStock", 0));

        List<Map<String, Object>> allLocations = jdbc.queryForList("SELECT id FROM stock_locations");
        for (Map<String, Object> loc : allLocations) {
            long lid = DbHelper.asLong(loc.get("id"));
            double qty = (lid == targetLocationId) ? openingStock : 0.0;
            jdbc.update(
                    "INSERT IGNORE INTO stock_balances (product_id, location_id, quantity_on_hand) VALUES (?, ?, ?)",
                    pid, lid, qty
            );
        }
        if (openingStock > 0) {
            jdbc.update(
                    "INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by) VALUES (?, ?, 'OPENING', ?, 'PRODUCT', ?, 'Opening stock at creation', ?)",
                    pid, targetLocationId, openingStock, pid, user.getId()
            );
        }

        auditService.log(user.getId(), "CREATE_PRODUCT", "PRODUCT", pid, Map.of("sku", sku, "name", name));
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(Map.of("product", jdbc.queryForMap("SELECT * FROM products WHERE id = ?", pid)));
    }

    @PutMapping("/{id}")
    @Transactional
    @SuppressWarnings("unchecked")
    public Map<String, Object> update(HttpServletRequest req, @PathVariable long id, @RequestBody Map<String, Object> body) {
        AuthUser user = authService.requireAuth(req);
        authService.requirePermission(user, "PRODUCT_MANAGE");

        List<Map<String, Object>> rows = jdbc.queryForList("SELECT * FROM products WHERE id = ?", id);
        if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "Product not found");
        Map<String, Object> cur = rows.get(0);

        String sku = DbHelper.asString(body.getOrDefault("sku", cur.get("sku")), "").trim().toUpperCase();
        String name = DbHelper.asString(body.getOrDefault("name", cur.get("name")), "").trim();
        if (sku.isEmpty() || name.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "SKU and product name are required");
        }
        String rawBarcode = body.containsKey("barcode")
                ? DbHelper.asString(body.get("barcode"), "").trim()
                : DbHelper.asString(cur.get("barcode"), "").trim();
        String finalBarcode = rawBarcode.isEmpty() ? null : rawBarcode;

        Long categoryId = body.containsKey("categoryId") && body.get("categoryId") != null
                ? DbHelper.asLong(body.get("categoryId")) : DbHelper.asLong(cur.get("category_id"));
        Long brandId = body.containsKey("brandId")
                ? (body.get("brandId") != null && !String.valueOf(body.get("brandId")).isBlank() ? DbHelper.asLong(body.get("brandId")) : null)
                : (cur.get("brand_id") != null ? DbHelper.asLong(cur.get("brand_id")) : null);
        Long baseUnitId = body.containsKey("baseUnitId") && body.get("baseUnitId") != null
                ? DbHelper.asLong(body.get("baseUnitId")) : DbHelper.asLong(cur.get("base_unit_id"));
        Long taxRateId = body.containsKey("taxRateId")
                ? (body.get("taxRateId") != null && !String.valueOf(body.get("taxRateId")).isBlank() ? DbHelper.asLong(body.get("taxRateId")) : null)
                : (cur.get("tax_rate_id") != null ? DbHelper.asLong(cur.get("tax_rate_id")) : null);

        double purchaseCost = body.containsKey("purchaseCost")
                ? Math.max(0, DbHelper.asDouble(body, "purchaseCost", 0))
                : DbHelper.asDouble(cur.get("purchase_cost"));
        double salePrice = body.containsKey("salePrice")
                ? Math.max(0, DbHelper.asDouble(body, "salePrice", 0))
                : DbHelper.asDouble(cur.get("sale_price"));
        double reorderLevel = body.containsKey("reorderLevel")
                ? Math.max(0, DbHelper.asDouble(body, "reorderLevel", 0))
                : DbHelper.asDouble(cur.get("reorder_level"));
        boolean active = body.containsKey("active")
                ? DbHelper.asBool(body.get("active"), true)
                : DbHelper.asBool(cur.get("active"), true);

        jdbc.update(
                """
                UPDATE products
                SET sku = ?, barcode = ?, name = ?, category_id = ?, brand_id = ?, base_unit_id = ?, tax_rate_id = ?,
                    purchase_cost = ?, sale_price = ?, reorder_level = ?, active = ?
                WHERE id = ?
                """,
                sku, finalBarcode, name, categoryId, brandId, baseUnitId, taxRateId,
                purchaseCost, salePrice, reorderLevel, active, id
        );

        if (body.get("conversions") instanceof List<?> convList) {
            jdbc.update("DELETE FROM product_unit_conversions WHERE product_id = ?", id);
            for (Object item : convList) {
                Map<String, Object> cm = (Map<String, Object>) item;
                Long unitId = cm.get("unitId") != null ? DbHelper.asLong(cm.get("unitId")) : null;
                double factor = DbHelper.asDouble(cm, "conversionFactor", 0);
                if (unitId != null && factor > 0 && !unitId.equals(baseUnitId)) {
                    jdbc.update(
                            "INSERT INTO product_unit_conversions (product_id, unit_id, conversion_factor) VALUES (?, ?, ?)",
                            id, unitId, factor
                    );
                }
            }
        }

        auditService.log(user.getId(), "UPDATE_PRODUCT", "PRODUCT", id, Map.of("sku", sku, "salePrice", salePrice));
        return Map.of("product", jdbc.queryForMap("SELECT * FROM products WHERE id = ?", id));
    }

    @PatchMapping("/{id}/status")
    public Map<String, Object> toggleStatus(HttpServletRequest req, @PathVariable long id, @RequestBody Map<String, Object> body) {
        AuthUser user = authService.requireAuth(req);
        authService.requirePermission(user, "PRODUCT_MANAGE");

        if (jdbc.queryForList("SELECT id FROM products WHERE id = ?", id).isEmpty()) {
            throw new ApiException(HttpStatus.NOT_FOUND, "Product not found");
        }
        boolean active = DbHelper.asBool(body.get("active"), true);
        jdbc.update("UPDATE products SET active = ? WHERE id = ?", active, id);
        auditService.log(user.getId(), active ? "ACTIVATE_PRODUCT" : "DEACTIVATE_PRODUCT", "PRODUCT", id, Map.of("active", active));
        return Map.of("ok", true, "active", active);
    }

    @PostMapping("/bulk-import")
    @Transactional
    @SuppressWarnings("unchecked")
    public Map<String, Object> bulkImport(HttpServletRequest req, @RequestBody Map<String, Object> body) {
        AuthUser user = authService.requireAuth(req);
        authService.requirePermission(user, "PRODUCT_MANAGE");

        if (!(body.get("rows") instanceof List<?> rawRows) || rawRows.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Import rows array is required");
        }
        String fileName = DbHelper.asString(body.get("fileName"), "products_import.csv").trim();
        long locationId = DbHelper.asLong(body, "locationId", 0);
        if (locationId == 0) {
            List<Map<String, Object>> locs = jdbc.queryForList("SELECT id FROM stock_locations ORDER BY id ASC LIMIT 1");
            locationId = locs.isEmpty() ? 1L : DbHelper.asLong(locs.get(0).get("id"));
        }

        long jobId = db.insertAndGetId(
                "INSERT INTO import_jobs (file_name, status, total_rows, success_rows, error_rows, created_by) VALUES (?, 'PROCESSING', ?, 0, 0, ?)",
                fileName, rawRows.size(), user.getId()
        );

        int createdCount = 0;
        int updatedCount = 0;
        int errorCount = 0;
        List<String> errors = new ArrayList<>();

        Long defaultUnitId = jdbc.queryForObject("SELECT id FROM units ORDER BY id ASC LIMIT 1", Long.class);
        List<Map<String, Object>> allLocs = jdbc.queryForList("SELECT id FROM stock_locations");

        for (int i = 0; i < rawRows.size(); i++) {
            Map<String, Object> r = (Map<String, Object>) rawRows.get(i);
            String name = DbHelper.asString(r.get("name"), "").trim();
            String sku = DbHelper.asString(r.get("sku"), "").trim().toUpperCase();
            String categoryName = DbHelper.asString(r.getOrDefault("category", "General"), "").trim();
            if (name.isEmpty() || sku.isEmpty()) {
                errorCount++;
                errors.add("Row " + (i + 1) + ": missing SKU or name");
                continue;
            }
            if (categoryName.isEmpty()) categoryName = "General";

            try {
                // Resolve or create category
                List<Map<String, Object>> cats = jdbc.queryForList(
                        "SELECT id FROM categories WHERE LOWER(name) = LOWER(?) AND parent_id IS NULL LIMIT 1", categoryName);
                long categoryId = cats.isEmpty()
                        ? db.insertAndGetId("INSERT INTO categories (name, parent_id, active) VALUES (?, NULL, TRUE)", categoryName)
                        : DbHelper.asLong(cats.get(0).get("id"));

                // Resolve or create brand
                Long brandId = null;
                String brandName = DbHelper.asString(r.get("brand"), "").trim();
                if (!brandName.isEmpty()) {
                    List<Map<String, Object>> brands = jdbc.queryForList(
                            "SELECT id FROM brands WHERE LOWER(name) = LOWER(?) LIMIT 1", brandName);
                    brandId = brands.isEmpty()
                            ? db.insertAndGetId("INSERT INTO brands (name, active) VALUES (?, TRUE)", brandName)
                            : DbHelper.asLong(brands.get(0).get("id"));
                }

                // Resolve unit by name or symbol
                String unitHint = DbHelper.asString(r.get("unit"), "").trim();
                Long unitId = defaultUnitId;
                if (!unitHint.isEmpty()) {
                    List<Map<String, Object>> uRows = jdbc.queryForList(
                            "SELECT id FROM units WHERE LOWER(name) = LOWER(?) OR LOWER(symbol) = LOWER(?) LIMIT 1",
                            unitHint, unitHint);
                    if (!uRows.isEmpty()) {
                        unitId = DbHelper.asLong(uRows.get(0).get("id"));
                    }
                }

                // Resolve tax rate if exact percentage exists
                Long taxRateId = null;
                if (r.containsKey("taxRate") && !String.valueOf(r.get("taxRate")).isBlank()) {
                    double rate = DbHelper.asDouble(r, "taxRate", -1);
                    if (rate >= 0) {
                        List<Map<String, Object>> trRows = jdbc.queryForList(
                                "SELECT id FROM tax_rates WHERE rate = ? LIMIT 1", rate);
                        if (!trRows.isEmpty()) taxRateId = DbHelper.asLong(trRows.get(0).get("id"));
                    }
                }

                String barcodeRaw = DbHelper.asString(r.get("barcode"), "").trim();
                String barcode = barcodeRaw.isEmpty() ? null : barcodeRaw;
                double purchaseCost = Math.max(0, DbHelper.asDouble(r, "purchaseCost", DbHelper.asDouble(r, "purchasePrice", 0)));
                double salePrice = Math.max(0, DbHelper.asDouble(r, "salePrice", DbHelper.asDouble(r, "retailPrice", 0)));
                double reorder = Math.max(0, DbHelper.asDouble(r, "reorderLevel", 0));
                double opening = Math.max(0, DbHelper.asDouble(r, "openingStock", 0));

                List<Map<String, Object>> existing = jdbc.queryForList("SELECT id FROM products WHERE sku = ?", sku);
                if (existing.isEmpty()) {
                    long pid = db.insertAndGetId(
                            """
                            INSERT INTO products (
                              sku, barcode, name, category_id, brand_id, base_unit_id, tax_rate_id,
                              purchase_cost, sale_price, reorder_level, active
                            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, TRUE)
                            """,
                            sku, barcode, name, categoryId, brandId, unitId, taxRateId, purchaseCost, salePrice, reorder
                    );
                    for (Map<String, Object> loc : allLocs) {
                        long lid = DbHelper.asLong(loc.get("id"));
                        jdbc.update("INSERT IGNORE INTO stock_balances (product_id, location_id, quantity_on_hand) VALUES (?, ?, ?)",
                                pid, lid, lid == locationId ? opening : 0.0);
                    }
                    if (opening > 0) {
                        jdbc.update(
                                "INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by) VALUES (?, ?, 'OPENING', ?, 'IMPORT_JOB', ?, 'CSV bulk import opening stock', ?)",
                                pid, locationId, opening, jobId, user.getId()
                        );
                    }
                    createdCount++;
                } else {
                    long pid = DbHelper.asLong(existing.get(0).get("id"));
                    jdbc.update(
                            "UPDATE products SET name = ?, barcode = COALESCE(?, barcode), category_id = ?, brand_id = ?, base_unit_id = ?, tax_rate_id = COALESCE(?, tax_rate_id), purchase_cost = ?, sale_price = ?, reorder_level = ? WHERE id = ?",
                            name, barcode, categoryId, brandId, unitId, taxRateId, purchaseCost, salePrice, reorder, pid
                    );
                    updatedCount++;
                }
            } catch (Exception ex) {
                errorCount++;
                errors.add("Row " + (i + 1) + " (" + sku + "): " + ex.getMessage());
            }
        }

        int successCount = createdCount + updatedCount;
        String status = errorCount == 0 ? "COMPLETED" : (successCount > 0 ? "COMPLETED_WITH_ERRORS" : "FAILED");
        jdbc.update(
                "UPDATE import_jobs SET status = ?, success_rows = ?, error_rows = ? WHERE id = ?",
                status, successCount, errorCount, jobId
        );
        auditService.log(user.getId(), "BULK_IMPORT_PRODUCTS", "IMPORT_JOB", jobId,
                Map.of("fileName", fileName, "createdCount", createdCount, "updatedCount", updatedCount, "errorCount", errorCount));

        return Map.of(
                "jobId", jobId,
                "status", status,
                "createdCount", createdCount,
                "updatedCount", updatedCount,
                "errorCount", errorCount,
                "errors", errors
        );
    }
}
