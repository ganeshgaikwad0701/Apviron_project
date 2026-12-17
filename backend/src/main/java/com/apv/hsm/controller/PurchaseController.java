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

import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.*;

@RestController
@RequestMapping("/api/purchases")
public class PurchaseController {

    private final JdbcTemplate jdbc;
    private final AuthService authService;
    private final AuditService auditService;
    private final SchemaAndSeedService seedService;
    private final DbHelper db;

    public PurchaseController(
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

    private long resolveLocationId(Long locationId) {
        if (locationId != null && locationId > 0) return locationId;
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT id FROM stock_locations WHERE active = TRUE ORDER BY id ASC LIMIT 1");
        if (rows.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "No active stock location found");
        return DbHelper.asLong(rows.get(0).get("id"));
    }

    @GetMapping
    public Map<String, Object> listInvoices(HttpServletRequest req, @RequestParam(required = false) Long supplierId) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAdmin(user);
        authService.requirePermission(user, "PURCHASE_MANAGE");

        List<Map<String, Object>> rows = supplierId != null
                ? jdbc.queryForList(
                        """
                        SELECT pi.*, s.name AS supplier_name, sl.name AS location_name, u.full_name AS created_by_name
                        FROM purchase_invoices pi
                        JOIN suppliers s ON s.id = pi.supplier_id
                        LEFT JOIN stock_locations sl ON sl.id = pi.location_id
                        JOIN users u ON u.id = pi.created_by
                        WHERE pi.supplier_id = ?
                        ORDER BY pi.invoice_date DESC, pi.id DESC
                        """,
                        supplierId
                )
                : jdbc.queryForList(
                        """
                        SELECT pi.*, s.name AS supplier_name, sl.name AS location_name, u.full_name AS created_by_name
                        FROM purchase_invoices pi
                        JOIN suppliers s ON s.id = pi.supplier_id
                        LEFT JOIN stock_locations sl ON sl.id = pi.location_id
                        JOIN users u ON u.id = pi.created_by
                        ORDER BY pi.invoice_date DESC, pi.id DESC
                        """
                );

        for (Map<String, Object> r : rows) {
            long pid = DbHelper.asLong(r.get("id"));
            r.put("items", jdbc.queryForList(
                    """
                    SELECT pii.*, p.sku, p.name AS product_name, un.symbol AS unit_symbol
                    FROM purchase_invoice_items pii
                    JOIN products p ON p.id = pii.product_id
                    JOIN units un ON un.id = p.base_unit_id
                    WHERE pii.purchase_id = ?
                    """,
                    pid
            ));
        }
        return Map.of("purchases", rows);
    }

    @PostMapping
    @Transactional
    @SuppressWarnings("unchecked")
    public ResponseEntity<Map<String, Object>> createInvoice(HttpServletRequest req, @RequestBody Map<String, Object> body) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAdmin(user);
        authService.requirePermission(user, "PURCHASE_MANAGE");

        long supplierId = DbHelper.asLong(body, "supplierId", 0);
        if (supplierId <= 0 || jdbc.queryForList("SELECT id FROM suppliers WHERE id = ?", supplierId).isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Valid supplier is required");
        }
        if (!(body.get("items") instanceof List<?> rawItems) || rawItems.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "At least one purchase item is required");
        }

        long locationId = resolveLocationId(body.get("locationId") != null ? DbHelper.asLong(body.get("locationId")) : null);
        String invDate = DbHelper.asString(body.get("invoiceDate"), LocalDate.now(ZoneOffset.UTC).toString()).trim();
        String supplierInvoiceNo = DbHelper.asString(body.get("supplierInvoiceNo"), "").trim();
        boolean postNow = !body.containsKey("postImmediately") || DbHelper.asBool(body.get("postImmediately"), true);
        String purchaseNo = seedService.nextDocumentNumber("PURCHASE", "PUR");

        long purchaseId = db.insertAndGetId(
                "INSERT INTO purchase_invoices (purchase_no, supplier_id, supplier_invoice_no, invoice_date, location_id, total_amount, status, created_by) VALUES (?, ?, ?, ?, ?, 0, 'DRAFT', ?)",
                purchaseNo, supplierId, supplierInvoiceNo.isEmpty() ? null : supplierInvoiceNo, invDate, locationId, user.getId()
        );

        double totalAmount = 0.0;
        for (Object obj : rawItems) {
            Map<String, Object> l = (Map<String, Object>) obj;
            long prodId = DbHelper.asLong(l, "productId", 0);
            double qty = DbHelper.asDouble(l, "quantity", 0);
            double unitCost = Math.max(0, DbHelper.asDouble(l, "unitCost", 0));
            double discountAmt = Math.max(0, DbHelper.asDouble(l, "discountAmount", 0));
            double taxAmt = Math.max(0, DbHelper.asDouble(l, "taxAmount", 0));
            if (prodId <= 0 || qty <= 0) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "Each purchase item must have a valid product and quantity > 0");
            }
            double lineTotal = GstService.round2(Math.max(0, qty * unitCost - discountAmt) + taxAmt);
            totalAmount = GstService.round2(totalAmount + lineTotal);

            jdbc.update(
                    "INSERT INTO purchase_invoice_items (purchase_id, product_id, quantity, unit_cost, discount_amount, tax_amount, line_total) VALUES (?, ?, ?, ?, ?, ?, ?)",
                    purchaseId, prodId, qty, unitCost, discountAmt, taxAmt, lineTotal
            );
        }

        jdbc.update("UPDATE purchase_invoices SET total_amount = ? WHERE id = ?", totalAmount, purchaseId);
        auditService.log(user.getId(), "CREATE_PURCHASE", "PURCHASE_INVOICE", purchaseId,
                Map.of("purchaseNo", purchaseNo, "totalAmount", totalAmount));

        if (postNow) {
            executePostPurchase(purchaseId, user);
        }

        double paidAmount = GstService.round2(Math.max(0, DbHelper.asDouble(body, "paidAmount", 0)));
        if (paidAmount > 0 && postNow) {
            String mode = DbHelper.asString(body.get("paymentMode"), "BANK_TRANSFER").trim().toUpperCase();
            jdbc.update(
                    "INSERT INTO supplier_payments (supplier_id, purchase_id, amount, payment_mode, created_by) VALUES (?, ?, ?, ?, ?)",
                    supplierId, purchaseId, paidAmount, mode, user.getId()
            );
        }

        return ResponseEntity.status(HttpStatus.CREATED)
                .body(Map.of("purchase", jdbc.queryForMap("SELECT * FROM purchase_invoices WHERE id = ?", purchaseId)));
    }

    @PostMapping("/{id}/post")
    @Transactional
    public Map<String, Object> postInvoice(HttpServletRequest req, @PathVariable long id) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAdmin(user);
        authService.requirePermission(user, "PURCHASE_MANAGE");
        return executePostPurchase(id, user);
    }

    private Map<String, Object> executePostPurchase(long id, AuthUser user) {
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT * FROM purchase_invoices WHERE id = ? FOR UPDATE", id);
        if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "Purchase invoice not found");
        Map<String, Object> inv = rows.get(0);
        if (!"DRAFT".equals(inv.get("status"))) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Only DRAFT purchase invoices can be posted");
        }
        long locId = resolveLocationId(inv.get("location_id") != null ? DbHelper.asLong(inv.get("location_id")) : null);
        List<Map<String, Object>> items = jdbc.queryForList("SELECT * FROM purchase_invoice_items WHERE purchase_id = ?", id);
        if (items.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Purchase invoice has no line items");

        for (Map<String, Object> it : items) {
            long pid = DbHelper.asLong(it.get("product_id"));
            double qty = DbHelper.asDouble(it.get("quantity"));
            double cost = DbHelper.asDouble(it.get("unit_cost"));

            List<Map<String, Object>> balRows = jdbc.queryForList(
                    "SELECT quantity_on_hand FROM stock_balances WHERE product_id = ? AND location_id = ? FOR UPDATE", pid, locId);
            double cur = balRows.isEmpty() ? 0.0 : DbHelper.asDouble(balRows.get(0).get("quantity_on_hand"));
            double next = GstService.round3(cur + qty);
            jdbc.update(
                    "INSERT INTO stock_balances (product_id, location_id, quantity_on_hand) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE quantity_on_hand = VALUES(quantity_on_hand)",
                    pid, locId, next
            );
            jdbc.update(
                    "INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by) VALUES (?, ?, 'PURCHASE', ?, 'PURCHASE_INVOICE', ?, ?, ?)",
                    pid, locId, qty, id, "Purchase " + inv.get("purchase_no"), user.getId()
            );
            if (cost > 0) {
                jdbc.update("UPDATE products SET purchase_cost = ? WHERE id = ?", cost, pid);
            }
        }

        jdbc.update("UPDATE purchase_invoices SET status = 'POSTED' WHERE id = ?", id);
        auditService.log(user.getId(), "POST_PURCHASE", "PURCHASE_INVOICE", id, Map.of("purchaseNo", inv.get("purchase_no")));
        return Map.of("purchase", jdbc.queryForMap("SELECT * FROM purchase_invoices WHERE id = ?", id));
    }

    @PostMapping("/{id}/cancel")
    @Transactional
    public Map<String, Object> cancelInvoice(HttpServletRequest req, @PathVariable long id) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAdmin(user);
        authService.requirePermission(user, "PURCHASE_MANAGE");

        List<Map<String, Object>> rows = jdbc.queryForList("SELECT * FROM purchase_invoices WHERE id = ? FOR UPDATE", id);
        if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "Purchase invoice not found");
        Map<String, Object> inv = rows.get(0);
        String st = String.valueOf(inv.get("status"));
        if ("CANCELLED".equals(st)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Purchase invoice is already cancelled");
        }

        if ("POSTED".equals(st)) {
            long locId = resolveLocationId(inv.get("location_id") != null ? DbHelper.asLong(inv.get("location_id")) : null);
            List<Map<String, Object>> items = jdbc.queryForList("SELECT * FROM purchase_invoice_items WHERE purchase_id = ?", id);
            for (Map<String, Object> it : items) {
                long pid = DbHelper.asLong(it.get("product_id"));
                double qty = DbHelper.asDouble(it.get("quantity"));
                List<Map<String, Object>> balRows = jdbc.queryForList(
                        "SELECT quantity_on_hand FROM stock_balances WHERE product_id = ? AND location_id = ? FOR UPDATE", pid, locId);
                double cur = balRows.isEmpty() ? 0.0 : DbHelper.asDouble(balRows.get(0).get("quantity_on_hand"));
                double next = GstService.round3(cur - qty);
                if (next < 0) {
                    throw new ApiException(HttpStatus.BAD_REQUEST,
                            "Cannot cancel posted purchase: stock already consumed for product ID " + pid);
                }
                jdbc.update("UPDATE stock_balances SET quantity_on_hand = ? WHERE product_id = ? AND location_id = ?", next, pid, locId);
                jdbc.update(
                        "INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by) VALUES (?, ?, 'ADJUSTMENT', ?, 'PURCHASE_INVOICE_CANCEL', ?, ?, ?)",
                        pid, locId, -qty, id, "Cancelled " + inv.get("purchase_no"), user.getId()
                );
            }
        }

        jdbc.update("UPDATE purchase_invoices SET status = 'CANCELLED' WHERE id = ?", id);
        auditService.log(user.getId(), "CANCEL_PURCHASE", "PURCHASE_INVOICE", id, Map.of("purchaseNo", inv.get("purchase_no")));
        return Map.of("ok", true);
    }

    // ---- Purchase Returns ----
    @GetMapping("/returns")
    public Map<String, Object> listReturns(HttpServletRequest req) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAdmin(user);
        authService.requirePermission(user, "PURCHASE_MANAGE");

        List<Map<String, Object>> returns = jdbc.queryForList(
                """
                SELECT pr.*, s.name AS supplier_name, pi.purchase_no, u.full_name AS created_by_name
                FROM purchase_returns pr
                JOIN suppliers s ON s.id = pr.supplier_id
                JOIN purchase_invoices pi ON pi.id = pr.purchase_id
                LEFT JOIN users u ON u.id = pr.created_by
                ORDER BY pr.created_at DESC, pr.id DESC
                """
        );
        for (Map<String, Object> rt : returns) {
            long rid = DbHelper.asLong(rt.get("id"));
            rt.put("items", jdbc.queryForList(
                    """
                    SELECT pri.*, p.sku, p.name AS product_name, un.symbol AS unit_symbol
                    FROM purchase_return_items pri
                    JOIN products p ON p.id = pri.product_id
                    JOIN units un ON un.id = p.base_unit_id
                    WHERE pri.return_id = ?
                    """,
                    rid
            ));
        }
        return Map.of("returns", returns);
    }

    @PostMapping("/returns")
    @Transactional
    @SuppressWarnings("unchecked")
    public ResponseEntity<Map<String, Object>> createReturn(HttpServletRequest req, @RequestBody Map<String, Object> body) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAdmin(user);
        authService.requirePermission(user, "PURCHASE_MANAGE");

        long purchaseId = DbHelper.asLong(body, "purchaseId", 0);
        List<Map<String, Object>> purRows = jdbc.queryForList("SELECT * FROM purchase_invoices WHERE id = ?", purchaseId);
        if (purRows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "Purchase invoice not found");
        Map<String, Object> pur = purRows.get(0);
        if (!"POSTED".equals(pur.get("status"))) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Can only return against POSTED purchase invoices");
        }
        if (!(body.get("items") instanceof List<?> rawItems) || rawItems.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Return items are required");
        }

        String returnNo = seedService.nextDocumentNumber("PURCHASE_RETURN", "PRT");
        long supplierId = DbHelper.asLong(pur.get("supplier_id"));
        boolean postNow = !body.containsKey("postImmediately") || DbHelper.asBool(body.get("postImmediately"), true);

        long retId = db.insertAndGetId(
                "INSERT INTO purchase_returns (return_no, supplier_id, purchase_id, total_amount, status, created_by) VALUES (?, ?, ?, 0, 'DRAFT', ?)",
                returnNo, supplierId, purchaseId, user.getId()
        );

        double total = 0.0;
        for (Object obj : rawItems) {
            Map<String, Object> it = (Map<String, Object>) obj;
            long prodId = DbHelper.asLong(it, "productId", 0);
            double qty = DbHelper.asDouble(it, "quantity", 0);
            double unitCost = Math.max(0, DbHelper.asDouble(it, "unitCost", 0));
            if (prodId <= 0 || qty <= 0) continue;
            total = GstService.round2(total + qty * unitCost);
            jdbc.update(
                    "INSERT INTO purchase_return_items (return_id, product_id, quantity, unit_cost) VALUES (?, ?, ?, ?)",
                    retId, prodId, qty, unitCost
            );
        }
        if (total <= 0) throw new ApiException(HttpStatus.BAD_REQUEST, "Valid return items with quantity > 0 are required");
        jdbc.update("UPDATE purchase_returns SET total_amount = ? WHERE id = ?", total, retId);

        if (postNow) {
            long locId = resolveLocationId(pur.get("location_id") != null ? DbHelper.asLong(pur.get("location_id")) : null);
            List<Map<String, Object>> retItems = jdbc.queryForList("SELECT * FROM purchase_return_items WHERE return_id = ?", retId);
            for (Map<String, Object> ri : retItems) {
                long pid = DbHelper.asLong(ri.get("product_id"));
                double qty = DbHelper.asDouble(ri.get("quantity"));
                List<Map<String, Object>> balRows = jdbc.queryForList(
                        "SELECT quantity_on_hand FROM stock_balances WHERE product_id = ? AND location_id = ? FOR UPDATE", pid, locId);
                double cur = balRows.isEmpty() ? 0.0 : DbHelper.asDouble(balRows.get(0).get("quantity_on_hand"));
                double next = GstService.round3(cur - qty);
                if (next < 0) {
                    throw new ApiException(HttpStatus.BAD_REQUEST, "Insufficient stock balance to return product ID " + pid);
                }
                jdbc.update("UPDATE stock_balances SET quantity_on_hand = ? WHERE product_id = ? AND location_id = ?", next, pid, locId);
                jdbc.update(
                        "INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by) VALUES (?, ?, 'PURCHASE_RETURN', ?, 'PURCHASE_RETURN', ?, ?, ?)",
                        pid, locId, -qty, retId, "Purchase return " + returnNo, user.getId()
                );
            }
            jdbc.update("UPDATE purchase_returns SET status = 'POSTED' WHERE id = ?", retId);
        }

        auditService.log(user.getId(), "CREATE_PURCHASE_RETURN", "PURCHASE_RETURN", retId,
                Map.of("returnNo", returnNo, "purchaseId", purchaseId, "totalAmount", total));
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(Map.of("purchaseReturn", jdbc.queryForMap("SELECT * FROM purchase_returns WHERE id = ?", retId)));
    }
}
