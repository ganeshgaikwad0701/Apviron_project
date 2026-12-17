package com.apv.hsm.controller;

import com.apv.hsm.exception.ApiException;
import com.apv.hsm.model.AuthUser;
import com.apv.hsm.service.*;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.*;

@RestController
@RequestMapping("/api/inventory")
public class InventoryController {

    private final JdbcTemplate jdbc;
    private final AuthService authService;
    private final AuditService auditService;
    private final SchemaAndSeedService seedService;
    private final DbHelper db;

    public InventoryController(
            JdbcTemplate jdbc,
            AuthService authService,
            AuditService auditService,
            SchemaAndSeedService seedService,
            DbHelper db
    ) {
        this.jdbc = jdbc;
        this.authService = authService;
        this.auditService = auditService;
        this.seedService = seedService;
        this.db = db;
    }

    private long resolveDefaultLocationId(Long locationId) {
        if (locationId != null && locationId > 0) return locationId;
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT id FROM stock_locations WHERE active = TRUE ORDER BY id ASC LIMIT 1");
        if (rows.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "No active stock location configured");
        return DbHelper.asLong(rows.get(0).get("id"));
    }

    // ---- Stock Locations ----
    @GetMapping("/locations")
    public Map<String, Object> listLocations(HttpServletRequest req) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAdmin(user);
        authService.requirePermission(user, "STOCK_VIEW");
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT id, code, name, active FROM stock_locations ORDER BY id ASC");
        return Map.of("locations", rows);
    }

    @PostMapping("/locations")
    @Transactional
    public ResponseEntity<Map<String, Object>> createLocation(HttpServletRequest req, @RequestBody Map<String, Object> body) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAdmin(user);
        authService.requirePermission(user, "SETTINGS_MANAGE");

        String code = DbHelper.asString(body.get("code"), "").trim().toUpperCase();
        String name = DbHelper.asString(body.get("name"), "").trim();
        if (code.isEmpty() || name.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Location code and name are required");
        }
        if (!jdbc.queryForList("SELECT id FROM stock_locations WHERE code = ?", code).isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Location code already exists: " + code);
        }

        long id = db.insertAndGetId("INSERT INTO stock_locations (code, name, active) VALUES (?, ?, TRUE)", code, name);
        List<Map<String, Object>> products = jdbc.queryForList("SELECT id FROM products");
        for (Map<String, Object> p : products) {
            jdbc.update("INSERT IGNORE INTO stock_balances (product_id, location_id, quantity_on_hand) VALUES (?, ?, 0)",
                    DbHelper.asLong(p.get("id")), id);
        }
        auditService.log(user.getId(), "CREATE_LOCATION", "STOCK_LOCATION", id, Map.of("code", code, "name", name));
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(Map.of("location", jdbc.queryForMap("SELECT * FROM stock_locations WHERE id = ?", id)));
    }

    @PutMapping("/locations/{id}")
    public Map<String, Object> updateLocation(HttpServletRequest req, @PathVariable long id, @RequestBody Map<String, Object> body) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAdmin(user);
        authService.requirePermission(user, "SETTINGS_MANAGE");

        List<Map<String, Object>> existing = jdbc.queryForList("SELECT * FROM stock_locations WHERE id = ?", id);
        if (existing.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "Location not found");
        Map<String, Object> cur = existing.get(0);

        String code = DbHelper.asString(body.getOrDefault("code", cur.get("code")), "").trim().toUpperCase();
        String name = DbHelper.asString(body.getOrDefault("name", cur.get("name")), "").trim();
        boolean active = body.containsKey("active") ? DbHelper.asBool(body.get("active"), true) : DbHelper.asBool(cur.get("active"), true);

        jdbc.update("UPDATE stock_locations SET code = ?, name = ?, active = ? WHERE id = ?", code, name, active, id);
        auditService.log(user.getId(), "UPDATE_LOCATION", "STOCK_LOCATION", id, Map.of("code", code, "active", active));
        return Map.of("location", jdbc.queryForMap("SELECT * FROM stock_locations WHERE id = ?", id));
    }

    // ---- Stock Balances ----
    @GetMapping("/balances")
    public Map<String, Object> balances(
            HttpServletRequest req,
            @RequestParam(required = false) Long locationId,
            @RequestParam(required = false, defaultValue = "") String search,
            @RequestParam(required = false, defaultValue = "false") boolean lowOnly
    ) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAdmin(user);
        authService.requirePermission(user, "STOCK_VIEW");

        List<String> where = new ArrayList<>();
        List<Object> params = new ArrayList<>();
        where.add("p.active = TRUE");
        if (locationId != null) {
            where.add("sb.location_id = ?");
            params.add(locationId);
        }
        if (!search.trim().isEmpty()) {
            where.add("(p.name LIKE ? OR p.sku LIKE ? OR p.barcode LIKE ?)");
            String like = "%" + search.trim() + "%";
            params.add(like);
            params.add(like);
            params.add(like);
        }

        List<Map<String, Object>> rows = jdbc.queryForList(
                """
                SELECT sb.product_id, sb.location_id, sb.quantity_on_hand, sb.updated_at,
                       p.sku, p.barcode, p.name AS product_name, c.name AS category_name,
                       COALESCE(b.name, '') AS brand_name, u.symbol AS unit_symbol,
                       p.purchase_cost, p.sale_price, p.reorder_level,
                       sl.code AS location_code, sl.name AS location_name,
                       ROUND(sb.quantity_on_hand * p.purchase_cost, 2) AS cost_valuation,
                       ROUND(sb.quantity_on_hand * p.sale_price, 2) AS sale_valuation
                FROM stock_balances sb
                JOIN products p ON p.id = sb.product_id
                JOIN categories c ON c.id = p.category_id
                LEFT JOIN brands b ON b.id = p.brand_id
                JOIN units u ON u.id = p.base_unit_id
                JOIN stock_locations sl ON sl.id = sb.location_id
                WHERE %s
                ORDER BY p.name ASC, sl.id ASC
                """.formatted(String.join(" AND ", where)),
                params.toArray()
        );

        List<Map<String, Object>> filtered = lowOnly
                ? rows.stream().filter(r -> DbHelper.asDouble(r.get("quantity_on_hand")) <= DbHelper.asDouble(r.get("reorder_level"))).toList()
                : rows;

        double totalCost = filtered.stream().mapToDouble(r -> DbHelper.asDouble(r.get("cost_valuation"))).sum();
        double totalSale = filtered.stream().mapToDouble(r -> DbHelper.asDouble(r.get("sale_valuation"))).sum();

        return Map.of(
                "balances", filtered,
                "summary", Map.of(
                        "totalCostValue", GstService.round2(totalCost),
                        "totalSaleValue", GstService.round2(totalSale),
                        "rowCount", filtered.size()
                )
        );
    }

    // ---- Stock Movements ----
    @GetMapping("/movements")
    public Map<String, Object> movements(
            HttpServletRequest req,
            @RequestParam(required = false) Long productId,
            @RequestParam(required = false) Long locationId,
            @RequestParam(required = false, defaultValue = "") String movementType,
            @RequestParam(required = false, defaultValue = "150") int limit
    ) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAdmin(user);
        authService.requirePermission(user, "STOCK_VIEW");

        int safeLimit = Math.min(500, Math.max(20, limit));
        List<String> where = new ArrayList<>();
        List<Object> params = new ArrayList<>();
        if (productId != null) {
            where.add("sm.product_id = ?");
            params.add(productId);
        }
        if (locationId != null) {
            where.add("sm.location_id = ?");
            params.add(locationId);
        }
        if (!movementType.trim().isEmpty() && !"ALL".equalsIgnoreCase(movementType.trim())) {
            where.add("sm.movement_type = ?");
            params.add(movementType.trim().toUpperCase());
        }
        String whereSql = where.isEmpty() ? "" : "WHERE " + String.join(" AND ", where);
        params.add(safeLimit);

        List<Map<String, Object>> rows = jdbc.queryForList(
                """
                SELECT sm.*, p.name AS product_name, p.sku, u.symbol AS unit_symbol,
                       sl.name AS location_name, sl.code AS location_code,
                       usr.full_name AS created_by_name
                FROM stock_movements sm
                JOIN products p ON p.id = sm.product_id
                JOIN units u ON u.id = p.base_unit_id
                JOIN stock_locations sl ON sl.id = sm.location_id
                LEFT JOIN users usr ON usr.id = sm.created_by
                %s
                ORDER BY sm.created_at DESC, sm.id DESC
                LIMIT ?
                """.formatted(whereSql),
                params.toArray()
        );
        return Map.of("movements", rows);
    }

    // ---- Stock Adjustments (DRAFT / PENDING -> APPROVED / REJECTED -> POSTED) ----
    @GetMapping("/adjustments")
    public Map<String, Object> listAdjustments(HttpServletRequest req) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAdmin(user);
        authService.requirePermission(user, "STOCK_VIEW");

        List<Map<String, Object>> adjustments = jdbc.queryForList(
                """
                SELECT sa.*, cu.full_name AS created_by_name, au.full_name AS approved_by_name
                FROM stock_adjustments sa
                JOIN users cu ON cu.id = sa.created_by
                LEFT JOIN users au ON au.id = sa.approved_by
                ORDER BY sa.created_at DESC, sa.id DESC
                LIMIT 100
                """
        );
        for (Map<String, Object> adj : adjustments) {
            long aid = DbHelper.asLong(adj.get("id"));
            adj.put("items", jdbc.queryForList(
                    """
                    SELECT sai.*, p.sku, p.name AS product_name, u.symbol AS unit_symbol
                    FROM stock_adjustment_items sai
                    JOIN products p ON p.id = sai.product_id
                    JOIN units u ON u.id = p.base_unit_id
                    WHERE sai.adjustment_id = ?
                    """,
                    aid
            ));
        }
        return Map.of("adjustments", adjustments);
    }

    @PostMapping("/adjustments")
    @Transactional
    @SuppressWarnings("unchecked")
    public ResponseEntity<Map<String, Object>> createAdjustment(HttpServletRequest req, @RequestBody Map<String, Object> body) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAdmin(user);
        authService.requirePermission(user, "STOCK_ADJUST");

        String reason = DbHelper.asString(body.get("reason"), "").trim();
        if (reason.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Adjustment reason is required");
        if (!(body.get("items") instanceof List<?> rawItems) || rawItems.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "At least one adjustment item is required");
        }

        String requestedStatus = DbHelper.asString(body.get("status"), "PENDING").trim().toUpperCase();
        String initialStatus = List.of("DRAFT", "PENDING").contains(requestedStatus) ? requestedStatus : "PENDING";
        String adjNo = seedService.nextDocumentNumber("STOCK_ADJUSTMENT", "ADJ");

        long adjId = db.insertAndGetId(
                "INSERT INTO stock_adjustments (adjustment_no, reason, status, created_by) VALUES (?, ?, ?, ?)",
                adjNo, reason, initialStatus, user.getId()
        );

        for (Object o : rawItems) {
            Map<String, Object> it = (Map<String, Object>) o;
            long pid = DbHelper.asLong(it, "productId", 0);
            double delta = DbHelper.asDouble(it, "quantityDelta", 0);
            if (pid <= 0 || delta == 0) continue;
            jdbc.update(
                    "INSERT INTO stock_adjustment_items (adjustment_id, product_id, quantity_delta) VALUES (?, ?, ?)",
                    adjId, pid, delta
            );
        }

        auditService.log(user.getId(), "CREATE_STOCK_ADJUSTMENT", "STOCK_ADJUSTMENT", adjId,
                Map.of("adjustmentNo", adjNo, "status", initialStatus));

        boolean postNow = DbHelper.asBool(body.get("postImmediately"), false);
        if (postNow && authService.hasPermission(user, "STOCK_ADJUST_APPROVE")) {
            long locId = resolveDefaultLocationId(body.get("locationId") != null ? DbHelper.asLong(body.get("locationId")) : null);
            jdbc.update("UPDATE stock_adjustments SET status = 'APPROVED', approved_by = ? WHERE id = ?", user.getId(), adjId);
            executePostAdjustment(adjId, locId, user);
        }

        return ResponseEntity.status(HttpStatus.CREATED)
                .body(Map.of("adjustment", jdbc.queryForMap("SELECT * FROM stock_adjustments WHERE id = ?", adjId)));
    }

    @PostMapping("/adjustments/{id}/approve")
    @Transactional
    public Map<String, Object> approveAdjustment(HttpServletRequest req, @PathVariable long id) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAdmin(user);
        authService.requirePermission(user, "STOCK_ADJUST_APPROVE");

        List<Map<String, Object>> rows = jdbc.queryForList("SELECT * FROM stock_adjustments WHERE id = ?", id);
        if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "Adjustment not found");
        String st = String.valueOf(rows.get(0).get("status"));
        if (!"DRAFT".equals(st) && !"PENDING".equals(st)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Only DRAFT or PENDING adjustments can be approved");
        }
        jdbc.update("UPDATE stock_adjustments SET status = 'APPROVED', approved_by = ? WHERE id = ?", user.getId(), id);
        auditService.log(user.getId(), "APPROVE_STOCK_ADJUSTMENT", "STOCK_ADJUSTMENT", id, null);
        return Map.of("adjustment", jdbc.queryForMap("SELECT * FROM stock_adjustments WHERE id = ?", id));
    }

    @PostMapping("/adjustments/{id}/reject")
    @Transactional
    public Map<String, Object> rejectAdjustment(HttpServletRequest req, @PathVariable long id) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAdmin(user);
        authService.requirePermission(user, "STOCK_ADJUST_APPROVE");

        List<Map<String, Object>> rows = jdbc.queryForList("SELECT * FROM stock_adjustments WHERE id = ?", id);
        if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "Adjustment not found");
        String st = String.valueOf(rows.get(0).get("status"));
        if ("POSTED".equals(st)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Posted adjustments cannot be rejected");
        }
        jdbc.update("UPDATE stock_adjustments SET status = 'REJECTED', approved_by = ? WHERE id = ?", user.getId(), id);
        auditService.log(user.getId(), "REJECT_STOCK_ADJUSTMENT", "STOCK_ADJUSTMENT", id, null);
        return Map.of("adjustment", jdbc.queryForMap("SELECT * FROM stock_adjustments WHERE id = ?", id));
    }

    @PostMapping("/adjustments/{id}/post")
    @Transactional
    public Map<String, Object> postAdjustment(
            HttpServletRequest req,
            @PathVariable long id,
            @RequestBody(required = false) Map<String, Object> body
    ) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAdmin(user);
        authService.requirePermission(user, "STOCK_ADJUST_APPROVE");

        long locId = resolveDefaultLocationId(body != null && body.get("locationId") != null ? DbHelper.asLong(body.get("locationId")) : null);
        return executePostAdjustment(id, locId, user);
    }

    private Map<String, Object> executePostAdjustment(long adjId, long locId, AuthUser user) {
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT * FROM stock_adjustments WHERE id = ? FOR UPDATE", adjId);
        if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "Adjustment not found");
        Map<String, Object> adj = rows.get(0);
        String st = String.valueOf(adj.get("status"));
        if (!"APPROVED".equals(st)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Adjustment must be APPROVED before posting (current: " + st + ")");
        }

        List<Map<String, Object>> items = jdbc.queryForList(
                "SELECT * FROM stock_adjustment_items WHERE adjustment_id = ?", adjId);
        if (items.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Adjustment has no items");

        String reason = DbHelper.asString(adj.get("reason"), "Stock adjustment");
        String movType = reason.toLowerCase().contains("damage") ? "DAMAGE" : "ADJUSTMENT";

        for (Map<String, Object> it : items) {
            long pid = DbHelper.asLong(it.get("product_id"));
            double delta = DbHelper.asDouble(it.get("quantity_delta"));

            List<Map<String, Object>> curRows = jdbc.queryForList(
                    "SELECT quantity_on_hand FROM stock_balances WHERE product_id = ? AND location_id = ? FOR UPDATE",
                    pid, locId
            );
            double curQty = curRows.isEmpty() ? 0.0 : DbHelper.asDouble(curRows.get(0).get("quantity_on_hand"));
            double nextQty = GstService.round3(curQty + delta);
            if (nextQty < 0) {
                throw new ApiException(HttpStatus.BAD_REQUEST,
                        "Stock balance cannot become negative for product ID " + pid + " (current: " + curQty + ", delta: " + delta + ")");
            }
            jdbc.update(
                    "INSERT INTO stock_balances (product_id, location_id, quantity_on_hand) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE quantity_on_hand = VALUES(quantity_on_hand)",
                    pid, locId, nextQty
            );
            jdbc.update(
                    "INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by) VALUES (?, ?, ?, ?, 'STOCK_ADJUSTMENT', ?, ?, ?)",
                    pid, locId, movType, delta, adjId, adj.get("adjustment_no") + ": " + reason, user.getId()
            );
        }

        jdbc.update("UPDATE stock_adjustments SET status = 'POSTED' WHERE id = ?", adjId);
        auditService.log(user.getId(), "POST_STOCK_ADJUSTMENT", "STOCK_ADJUSTMENT", adjId,
                Map.of("adjustmentNo", adj.get("adjustment_no"), "locationId", locId));
        return Map.of("adjustment", jdbc.queryForMap("SELECT * FROM stock_adjustments WHERE id = ?", adjId));
    }
}
