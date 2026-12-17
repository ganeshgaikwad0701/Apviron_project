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
@RequestMapping("/api/sales")
public class SalesController {

    private final JdbcTemplate jdbc;
    private final AuthService authService;
    private final AuditService auditService;
    private final SchemaAndSeedService seedService;
    private final GstService gst;
    private final DbHelper db;

    public SalesController(
            JdbcTemplate jdbc,
            AuthService authService,
            AuditService auditService,
            SchemaAndSeedService seedService,
            GstService gst,
            DbHelper db
    ) {
        this.jdbc = jdbc;
        this.authService = authService;
        this.auditService = auditService;
        this.seedService = seedService;
        this.gst = gst;
        this.db = db;
    }

    private long resolveLocationId(Long locationId) {
        if (locationId != null && locationId > 0) return locationId;
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT id FROM stock_locations WHERE active = TRUE ORDER BY id ASC LIMIT 1");
        if (rows.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "No active stock location configured");
        return DbHelper.asLong(rows.get(0).get("id"));
    }

    private Map<String, Object> hydrateInvoice(Map<String, Object> row) {
        long sid = DbHelper.asLong(row.get("id"));
        row.put("items", jdbc.queryForList("SELECT * FROM sales_invoice_items WHERE invoice_id = ? ORDER BY id ASC", sid));
        row.put("payments", jdbc.queryForList("SELECT * FROM sales_payments WHERE invoice_id = ? ORDER BY id ASC", sid));
        return row;
    }

    @GetMapping
    public Map<String, Object> list(
            HttpServletRequest req,
            @RequestParam(required = false, defaultValue = "") String status,
            @RequestParam(required = false, defaultValue = "") String search
    ) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAnyPermission(user, "SALE_VIEW", "SALE_CREATE", "REPORT_VIEW");

        List<String> where = new ArrayList<>();
        List<Object> params = new ArrayList<>();
        if (!status.trim().isEmpty() && !"ALL".equalsIgnoreCase(status.trim())) {
            where.add("si.status = ?");
            params.add(status.trim().toUpperCase());
        }
        if (!search.trim().isEmpty()) {
            where.add("(si.invoice_no LIKE ? OR COALESCE(c.name, 'Walk-in Customer') LIKE ? OR COALESCE(c.phone, '') LIKE ?)");
            String like = "%" + search.trim() + "%";
            params.add(like);
            params.add(like);
            params.add(like);
        }
        String whereSql = where.isEmpty() ? "" : "WHERE " + String.join(" AND ", where);

        List<Map<String, Object>> rows = jdbc.queryForList(
                """
                SELECT si.*, COALESCE(c.name, 'Walk-in Customer') AS customer_name,
                       COALESCE(c.phone, '') AS customer_phone,
                       COALESCE(c.gstin, '') AS customer_gstin,
                       u.full_name AS created_by_name
                FROM sales_invoices si
                LEFT JOIN customers c ON c.id = si.customer_id
                JOIN users u ON u.id = si.created_by
                %s
                ORDER BY si.invoice_date DESC, si.id DESC
                LIMIT 200
                """.formatted(whereSql),
                params.toArray()
        );
        for (Map<String, Object> r : rows) {
            hydrateInvoice(r);
        }
        return Map.of("sales", rows);
    }

    @GetMapping("/{id}")
    public Map<String, Object> getOne(HttpServletRequest req, @PathVariable long id) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAnyPermission(user, "SALE_VIEW", "SALE_CREATE", "REPORT_VIEW");

        List<Map<String, Object>> rows = jdbc.queryForList(
                """
                SELECT si.*, COALESCE(c.name, 'Walk-in Customer') AS customer_name,
                       COALESCE(c.phone, '') AS customer_phone,
                       COALESCE(c.gstin, '') AS customer_gstin,
                       u.full_name AS created_by_name
                FROM sales_invoices si
                LEFT JOIN customers c ON c.id = si.customer_id
                JOIN users u ON u.id = si.created_by
                WHERE si.id = ?
                """,
                id
        );
        if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "Invoice not found");
        return Map.of("sale", hydrateInvoice(rows.get(0)));
    }

    @PostMapping
    @Transactional
    @SuppressWarnings("unchecked")
    public ResponseEntity<Map<String, Object>> create(HttpServletRequest req, @RequestBody Map<String, Object> body) {
        AuthUser user = authService.requireAuth(req);
        authService.requirePermission(user, "SALE_CREATE");

        String idempKey = DbHelper.asString(body.get("idempotencyKey"), "").trim();
        if (!idempKey.isEmpty()) {
            List<Map<String, Object>> existing = jdbc.queryForList(
                    """
                    SELECT si.*, COALESCE(c.name, 'Walk-in Customer') AS customer_name,
                           COALESCE(c.phone, '') AS customer_phone,
                           COALESCE(c.gstin, '') AS customer_gstin,
                           u.full_name AS created_by_name
                    FROM sales_invoices si
                    LEFT JOIN customers c ON c.id = si.customer_id
                    JOIN users u ON u.id = si.created_by
                    WHERE si.idempotency_key = ?
                    """,
                    idempKey
            );
            if (!existing.isEmpty()) {
                return ResponseEntity.ok(Map.of("sale", hydrateInvoice(existing.get(0))));
            }
        }

        if (!(body.get("items") instanceof List<?> rawItems) || rawItems.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "At least one product item is required");
        }

        long locationId = resolveLocationId(body.get("locationId") != null ? DbHelper.asLong(body.get("locationId")) : null);
        Long customerId = body.get("customerId") != null && !String.valueOf(body.get("customerId")).isBlank()
                ? DbHelper.asLong(body.get("customerId")) : null;
        Map<String, Object> overrideAuth = body.get("overrideAuth") instanceof Map<?, ?> m ? (Map<String, Object>) m : null;

        Map<String, Object> customer = null;
        if (customerId != null) {
            List<Map<String, Object>> custRows = jdbc.queryForList(
                    """
                    SELECT c.*,
                           COALESCE((SELECT SUM(si.balance_due) FROM sales_invoices si WHERE si.customer_id = c.id AND si.status IN ('COMPLETED', 'PARTIALLY_RETURNED')), 0) AS outstanding_balance
                    FROM customers c WHERE c.id = ? AND c.active = TRUE
                    """,
                    customerId
            );
            if (custRows.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Selected customer is inactive or not found");
            customer = custRows.get(0);
        }

        record PreparedLine(
                long productId, String nameSnapshot, String skuSnapshot, String unitSnapshot,
                double quantity, double baseQty, double unitPrice, double discountAmount,
                double taxRate, double taxAmount, double lineTotal
        ) {}

        List<PreparedLine> lines = new ArrayList<>();
        double subtotal = 0;
        double discountTotal = 0;
        double taxTotal = 0;
        double grandTotal = 0;

        for (Object obj : rawItems) {
            Map<String, Object> it = (Map<String, Object>) obj;
            long pid = DbHelper.asLong(it, "productId", 0);
            double qty = DbHelper.asDouble(it, "quantity", 0);
            if (pid <= 0 || qty <= 0) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "Each line item must specify a valid product and quantity > 0");
            }

            List<Map<String, Object>> pRows = jdbc.queryForList(
                    """
                    SELECT p.*, u.symbol AS base_unit_symbol, COALESCE(tr.rate, 0) AS tax_rate
                    FROM products p
                    JOIN units u ON u.id = p.base_unit_id
                    LEFT JOIN tax_rates tr ON tr.id = p.tax_rate_id AND tr.active = TRUE
                    WHERE p.id = ? AND p.active = TRUE
                    """,
                    pid
            );
            if (pRows.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Product unavailable: " + pid);
            Map<String, Object> p = pRows.get(0);

            long baseUnitId = DbHelper.asLong(p.get("base_unit_id"));
            Long unitId = it.get("unitId") != null && !String.valueOf(it.get("unitId")).isBlank()
                    ? DbHelper.asLong(it.get("unitId")) : baseUnitId;
            double conversionFactor = 1.0;
            String unitSnapshot = String.valueOf(p.get("base_unit_symbol"));

            if (!unitId.equals(baseUnitId)) {
                List<Map<String, Object>> cvRows = jdbc.queryForList(
                        """
                        SELECT puc.conversion_factor, u.symbol
                        FROM product_unit_conversions puc
                        JOIN units u ON u.id = puc.unit_id
                        WHERE puc.product_id = ? AND puc.unit_id = ?
                        """,
                        pid, unitId
                );
                if (cvRows.isEmpty()) {
                    throw new ApiException(HttpStatus.BAD_REQUEST, "Unsupported unit conversion for product " + p.get("name"));
                }
                conversionFactor = DbHelper.asDouble(cvRows.get(0).get("conversion_factor"));
                unitSnapshot = String.valueOf(cvRows.get(0).get("symbol"));
            }

            double catalogPrice = GstService.round2(DbHelper.asDouble(p.get("sale_price")) * conversionFactor);
            double unitPrice = it.containsKey("unitPrice") ? Math.max(0, DbHelper.asDouble(it, "unitPrice", catalogPrice)) : catalogPrice;
            if (Math.abs(unitPrice - catalogPrice) > 0.01) {
                authService.authorizeOrOverride(user, "SALE_DISCOUNT_APPROVE", overrideAuth);
            }

            double discPct = Math.max(0, Math.min(100, DbHelper.asDouble(it, "discountPercent", 0)));
            double lineGross = GstService.round2(qty * unitPrice);
            double lineDisc = it.containsKey("discountAmount")
                    ? Math.min(lineGross, Math.max(0, GstService.round2(DbHelper.asDouble(it, "discountAmount", 0))))
                    : GstService.round2(lineGross * (discPct / 100.0));
            if (lineDisc > 0 && !authService.hasPermission(user, "SALE_DISCOUNT_APPROVE")) {
                authService.authorizeOrOverride(user, "SALE_DISCOUNT_APPROVE", overrideAuth);
            }

            double lineTaxable = GstService.round2(lineGross - lineDisc);
            double taxRate = DbHelper.asDouble(p.get("tax_rate"));
            double lineTax = GstService.round2(lineTaxable * (taxRate / 100.0));
            double lineTotal = GstService.round2(lineTaxable + lineTax);
            double baseQty = GstService.round3(qty * conversionFactor);

            // Check available stock (schema enforces quantity_on_hand >= 0)
            List<Map<String, Object>> balRows = jdbc.queryForList(
                    "SELECT quantity_on_hand FROM stock_balances WHERE product_id = ? AND location_id = ? FOR UPDATE",
                    pid, locationId
            );
            double avail = balRows.isEmpty() ? 0.0 : DbHelper.asDouble(balRows.get(0).get("quantity_on_hand"));
            if (avail < baseQty) {
                throw new ApiException(HttpStatus.BAD_REQUEST,
                        "Insufficient stock for " + p.get("name") + " (available: " + avail + ", required: " + baseQty + ")");
            }

            subtotal = GstService.round2(subtotal + lineGross);
            discountTotal = GstService.round2(discountTotal + lineDisc);
            taxTotal = GstService.round2(taxTotal + lineTax);
            grandTotal = GstService.round2(grandTotal + lineTotal);

            lines.add(new PreparedLine(
                    pid,
                    String.valueOf(p.get("name")),
                    String.valueOf(p.get("sku")),
                    unitSnapshot,
                    qty,
                    baseQty,
                    unitPrice,
                    lineDisc,
                    taxRate,
                    lineTax,
                    lineTotal
            ));
        }

        // Invoice-level discount
        double extraDisc = Math.max(0, GstService.round2(DbHelper.asDouble(body, "invoiceDiscount", 0)));
        if (extraDisc > 0) {
            authService.authorizeOrOverride(user, "SALE_DISCOUNT_APPROVE", overrideAuth);
            double maxExtra = GstService.round2(grandTotal);
            extraDisc = Math.min(extraDisc, maxExtra);
            discountTotal = GstService.round2(discountTotal + extraDisc);
            grandTotal = GstService.round2(grandTotal - extraDisc);
        }

        // Parse payments
        double paidAmount = 0;
        double creditRequested = 0;
        record PayEntry(String mode, double amount, String referenceNo) {}
        List<PayEntry> payEntries = new ArrayList<>();

        if (body.get("payments") instanceof List<?> rawPays && !rawPays.isEmpty()) {
            for (Object po : rawPays) {
                Map<String, Object> pm = (Map<String, Object>) po;
                String mode = DbHelper.asString(pm.get("paymentMode"), DbHelper.asString(pm.get("mode"), "CASH")).trim().toUpperCase();
                double amt = GstService.round2(DbHelper.asDouble(pm, "amount", 0));
                String ref = DbHelper.asString(pm.get("referenceNo"), "").trim();
                if (amt <= 0) continue;
                if ("CREDIT".equals(mode)) {
                    creditRequested = GstService.round2(creditRequested + amt);
                } else {
                    paidAmount = GstService.round2(paidAmount + amt);
                }
                payEntries.add(new PayEntry(mode, amt, ref));
            }
        } else {
            paidAmount = grandTotal;
            payEntries.add(new PayEntry("CASH", grandTotal, ""));
        }

        if (GstService.round2(paidAmount + creditRequested) + 0.05 < grandTotal) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Total payment + credit does not cover invoice grand total");
        }
        double balanceDue = GstService.round2(Math.max(0, grandTotal - paidAmount));
        if (balanceDue > 0) {
            if (customer == null) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "Select a registered customer for credit sales");
            }
            double limit = DbHelper.asDouble(customer.get("credit_limit"));
            double existingDue = DbHelper.asDouble(customer.get("outstanding_balance"));
            if (limit > 0 && GstService.round2(existingDue + balanceDue) > limit) {
                throw new ApiException(HttpStatus.BAD_REQUEST,
                        "Customer credit limit exceeded (limit: " + limit + ", projected due: " + GstService.round2(existingDue + balanceDue) + ")");
            }
        }

        List<Map<String, Object>> shopRows = jdbc.queryForList("SELECT invoice_prefix FROM shop_settings ORDER BY id ASC LIMIT 1");
        String prefix = shopRows.isEmpty() ? "INV" : DbHelper.asString(shopRows.get(0).get("invoice_prefix"), "INV");
        String invoiceNo = seedService.nextDocumentNumber("SALES_INVOICE", prefix);

        long invoiceId = db.insertAndGetId(
                """
                INSERT INTO sales_invoices (
                  invoice_no, customer_id, subtotal, discount_amount, tax_amount,
                  grand_total, paid_amount, balance_due, status, idempotency_key, created_by
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'COMPLETED', ?, ?)
                """,
                invoiceNo, customerId, subtotal, discountTotal, taxTotal,
                grandTotal, paidAmount, balanceDue, idempKey.isEmpty() ? null : idempKey, user.getId()
        );

        for (PreparedLine line : lines) {
            jdbc.update(
                    """
                    INSERT INTO sales_invoice_items (
                      invoice_id, product_id, product_name_snapshot, sku_snapshot, unit_snapshot,
                      quantity, unit_price, discount_amount, tax_rate_snapshot, line_total
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    invoiceId, line.productId(), line.nameSnapshot(), line.skuSnapshot(), line.unitSnapshot(),
                    line.quantity(), line.unitPrice(), line.discountAmount(), line.taxRate(), line.lineTotal()
            );

            jdbc.update(
                    "UPDATE stock_balances SET quantity_on_hand = ROUND(quantity_on_hand - ?, 3) WHERE product_id = ? AND location_id = ?",
                    line.baseQty(), line.productId(), locationId
            );
            jdbc.update(
                    "INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by) VALUES (?, ?, 'SALE', ?, 'SALES_INVOICE', ?, ?, ?)",
                    line.productId(), locationId, -line.baseQty(), invoiceId, "Sale " + invoiceNo, user.getId()
            );
        }

        for (PayEntry pe : payEntries) {
            jdbc.update(
                    "INSERT INTO sales_payments (invoice_id, payment_mode, amount, reference_no) VALUES (?, ?, ?, ?)",
                    invoiceId, pe.mode(), pe.amount(), pe.referenceNo().isEmpty() ? null : pe.referenceNo()
            );
        }

        auditService.log(user.getId(), "CREATE_SALE_INVOICE", "SALES_INVOICE", invoiceId,
                Map.of("invoiceNo", invoiceNo, "grandTotal", grandTotal, "balanceDue", balanceDue));

        return ResponseEntity.status(HttpStatus.CREATED).body(getOne(req, invoiceId));
    }

    @PostMapping("/{id}/payments")
    @Transactional
    public Map<String, Object> recordPayment(HttpServletRequest req, @PathVariable long id, @RequestBody Map<String, Object> body) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAnyPermission(user, "SALE_CREATE", "CUSTOMER_MANAGE");

        List<Map<String, Object>> rows = jdbc.queryForList("SELECT * FROM sales_invoices WHERE id = ? FOR UPDATE", id);
        if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "Sales invoice not found");
        Map<String, Object> inv = rows.get(0);
        String st = String.valueOf(inv.get("status"));
        if ("CANCELLED".equals(st) || "RETURNED".equals(st)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Cannot collect payment on cancelled or fully returned invoice");
        }
        double due = DbHelper.asDouble(inv.get("balance_due"));
        double amount = GstService.round2(DbHelper.asDouble(body, "amount", 0));
        if (amount <= 0) throw new ApiException(HttpStatus.BAD_REQUEST, "Payment amount must be greater than zero");
        if (amount > due + 0.01) throw new ApiException(HttpStatus.BAD_REQUEST, "Amount exceeds remaining balance due (" + due + ")");

        String mode = DbHelper.asString(body.get("paymentMode"), "CASH").trim().toUpperCase();
        if ("CREDIT".equals(mode)) throw new ApiException(HttpStatus.BAD_REQUEST, "Select CASH, UPI, CARD, or BANK_TRANSFER");
        String refNo = DbHelper.asString(body.get("referenceNo"), "").trim();

        jdbc.update(
                "INSERT INTO sales_payments (invoice_id, payment_mode, amount, reference_no) VALUES (?, ?, ?, ?)",
                id, mode, amount, refNo.isEmpty() ? null : refNo
        );

        double nextPaid = GstService.round2(DbHelper.asDouble(inv.get("paid_amount")) + amount);
        double nextDue = GstService.round2(Math.max(0, due - amount));
        jdbc.update("UPDATE sales_invoices SET paid_amount = ?, balance_due = ? WHERE id = ?", nextPaid, nextDue, id);

        auditService.log(user.getId(), "RECORD_SALE_PAYMENT", "SALES_INVOICE", id,
                Map.of("invoiceNo", inv.get("invoice_no"), "amount", amount, "mode", mode));

        return getOne(req, id);
    }

    @PostMapping("/{id}/cancel")
    @Transactional
    @SuppressWarnings("unchecked")
    public Map<String, Object> cancel(HttpServletRequest req, @PathVariable long id, @RequestBody(required = false) Map<String, Object> body) {
        AuthUser user = authService.requireAuth(req);
        Map<String, Object> overrideAuth = body != null && body.get("overrideAuth") instanceof Map<?, ?> m ? (Map<String, Object>) m : null;
        AuthUser authorizer = authService.authorizeOrOverride(user, "SALE_VOID", overrideAuth);

        List<Map<String, Object>> rows = jdbc.queryForList("SELECT * FROM sales_invoices WHERE id = ? FOR UPDATE", id);
        if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "Sales invoice not found");
        Map<String, Object> inv = rows.get(0);
        if ("CANCELLED".equals(inv.get("status"))) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Invoice is already cancelled");
        }

        long locationId = resolveLocationId(body != null && body.get("locationId") != null ? DbHelper.asLong(body.get("locationId")) : null);
        String reason = body != null ? DbHelper.asString(body.get("reason"), "Invoice voided").trim() : "Invoice voided";

        List<Map<String, Object>> items = jdbc.queryForList("SELECT * FROM sales_invoice_items WHERE invoice_id = ?", id);
        for (Map<String, Object> it : items) {
            long pid = DbHelper.asLong(it.get("product_id"));
            double qty = DbHelper.asDouble(it.get("quantity"));
            double factor = 1.0;
            String unitSnap = DbHelper.asString(it.get("unit_snapshot"), "");
            List<Map<String, Object>> convRows = jdbc.queryForList(
                    """
                    SELECT puc.conversion_factor
                    FROM product_unit_conversions puc
                    JOIN units u ON u.id = puc.unit_id
                    WHERE puc.product_id = ? AND u.symbol = ?
                    """,
                    pid, unitSnap
            );
            if (!convRows.isEmpty()) factor = DbHelper.asDouble(convRows.get(0).get("conversion_factor"));
            double restoreBaseQty = GstService.round3(qty * factor);

            jdbc.update(
                    "INSERT INTO stock_balances (product_id, location_id, quantity_on_hand) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE quantity_on_hand = ROUND(quantity_on_hand + ?, 3)",
                    pid, locationId, restoreBaseQty, restoreBaseQty
            );
            jdbc.update(
                    "INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by) VALUES (?, ?, 'SALES_RETURN', ?, 'SALES_INVOICE_VOID', ?, ?, ?)",
                    pid, locationId, restoreBaseQty, id, "Voided " + inv.get("invoice_no") + ": " + reason, user.getId()
            );
        }

        jdbc.update("UPDATE sales_invoices SET status = 'CANCELLED', balance_due = 0 WHERE id = ?", id);
        auditService.log(authorizer.getId(), "VOID_SALE_INVOICE", "SALES_INVOICE", id,
                Map.of("invoiceNo", inv.get("invoice_no"), "reason", reason, "requestedBy", user.getUsername()));
        return Map.of("ok", true);
    }

    // ---- Sales Returns ----
    @GetMapping("/returns")
    public Map<String, Object> listReturns(HttpServletRequest req) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAnyPermission(user, "SALE_VIEW", "RETURN_CREATE", "RETURN_APPROVE");

        List<Map<String, Object>> returns = jdbc.queryForList(
                """
                SELECT sr.*, si.invoice_no, u.full_name AS created_by_name
                FROM sales_returns sr
                JOIN sales_invoices si ON si.id = sr.original_invoice_id
                JOIN users u ON u.id = sr.created_by
                ORDER BY sr.created_at DESC, sr.id DESC
                """
        );
        for (Map<String, Object> rt : returns) {
            long rid = DbHelper.asLong(rt.get("id"));
            rt.put("items", jdbc.queryForList(
                    """
                    SELECT sri.*, sii.product_id, sii.product_name_snapshot, sii.sku_snapshot, sii.unit_snapshot
                    FROM sales_return_items sri
                    JOIN sales_invoice_items sii ON sii.id = sri.invoice_item_id
                    WHERE sri.return_id = ?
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
        authService.requireAnyPermission(user, "RETURN_CREATE", "RETURN_APPROVE");

        long invoiceId = DbHelper.asLong(body, "invoiceId", 0);
        List<Map<String, Object>> invRows = jdbc.queryForList("SELECT * FROM sales_invoices WHERE id = ?", invoiceId);
        if (invRows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "Original invoice not found");
        Map<String, Object> inv = invRows.get(0);
        String st = String.valueOf(inv.get("status"));
        if ("CANCELLED".equals(st) || "RETURNED".equals(st)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Cannot create return for cancelled or fully returned invoice");
        }
        if (!(body.get("items") instanceof List<?> rawItems) || rawItems.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Return items are required");
        }

        String returnNo = seedService.nextDocumentNumber("SALES_RETURN", "SRT");
        String reason = DbHelper.asString(body.get("reason"), "Customer return").trim();

        long retId = db.insertAndGetId(
                "INSERT INTO sales_returns (return_no, original_invoice_id, reason, total_amount, status, created_by) VALUES (?, ?, ?, 0, 'PENDING', ?)",
                returnNo, invoiceId, reason, user.getId()
        );

        double totalRefund = 0.0;
        for (Object obj : rawItems) {
            Map<String, Object> it = (Map<String, Object>) obj;
            long itemId = DbHelper.asLong(it, "invoiceItemId", 0);
            double qty = DbHelper.asDouble(it, "quantity", 0);
            boolean resalable = DbHelper.asBool(it.get("resalable"), true);
            if (itemId <= 0 || qty <= 0) continue;

            List<Map<String, Object>> iiRows = jdbc.queryForList(
                    "SELECT * FROM sales_invoice_items WHERE id = ? AND invoice_id = ?", itemId, invoiceId);
            if (iiRows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "Invoice item not found: " + itemId);
            Map<String, Object> ii = iiRows.get(0);

            Double alreadyRet = jdbc.queryForObject(
                    """
                    SELECT COALESCE(SUM(sri.quantity), 0)
                    FROM sales_return_items sri
                    JOIN sales_returns sr ON sr.id = sri.return_id
                    WHERE sri.invoice_item_id = ? AND sr.status IN ('PENDING', 'APPROVED')
                    """,
                    Double.class,
                    itemId
            );
            double origQty = DbHelper.asDouble(ii.get("quantity"));
            double remaining = GstService.round3(origQty - (alreadyRet != null ? alreadyRet : 0.0));
            if (qty > remaining + 0.001) {
                throw new ApiException(HttpStatus.BAD_REQUEST,
                        "Return quantity exceeds remaining quantity (" + remaining + ") for " + ii.get("product_name_snapshot"));
            }

            double unitNet = DbHelper.asDouble(ii.get("line_total")) / origQty;
            double refundAmt = GstService.round2(unitNet * qty);
            totalRefund = GstService.round2(totalRefund + refundAmt);

            jdbc.update(
                    "INSERT INTO sales_return_items (return_id, invoice_item_id, quantity, refund_amount, resalable) VALUES (?, ?, ?, ?, ?)",
                    retId, itemId, qty, refundAmt, resalable
            );
        }

        if (totalRefund <= 0) throw new ApiException(HttpStatus.BAD_REQUEST, "No valid return quantity provided");
        jdbc.update("UPDATE sales_returns SET total_amount = ? WHERE id = ?", totalRefund, retId);

        auditService.log(user.getId(), "CREATE_SALES_RETURN", "SALES_RETURN", retId,
                Map.of("returnNo", returnNo, "invoiceId", invoiceId, "totalAmount", totalRefund));

        boolean approveNow = DbHelper.asBool(body.get("approveImmediately"), false);
        if (approveNow) {
            Map<String, Object> overrideAuth = body.get("overrideAuth") instanceof Map<?, ?> m ? (Map<String, Object>) m : null;
            AuthUser approver = authService.authorizeOrOverride(user, "RETURN_APPROVE", overrideAuth);
            long locId = resolveLocationId(body.get("locationId") != null ? DbHelper.asLong(body.get("locationId")) : null);
            executeApproveReturn(retId, locId, approver);
        }

        return ResponseEntity.status(HttpStatus.CREATED)
                .body(Map.of("salesReturn", jdbc.queryForMap("SELECT * FROM sales_returns WHERE id = ?", retId)));
    }

    @PostMapping("/returns/{id}/approve")
    @Transactional
    @SuppressWarnings("unchecked")
    public Map<String, Object> approveReturn(
            HttpServletRequest req,
            @PathVariable long id,
            @RequestBody(required = false) Map<String, Object> body
    ) {
        AuthUser user = authService.requireAuth(req);
        Map<String, Object> overrideAuth = body != null && body.get("overrideAuth") instanceof Map<?, ?> m ? (Map<String, Object>) m : null;
        AuthUser approver = authService.authorizeOrOverride(user, "RETURN_APPROVE", overrideAuth);
        long locId = resolveLocationId(body != null && body.get("locationId") != null ? DbHelper.asLong(body.get("locationId")) : null);
        return executeApproveReturn(id, locId, approver);
    }

    @PostMapping("/returns/{id}/reject")
    @Transactional
    public Map<String, Object> rejectReturn(HttpServletRequest req, @PathVariable long id) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAdmin(user);
        authService.requirePermission(user, "RETURN_APPROVE");

        List<Map<String, Object>> rows = jdbc.queryForList("SELECT * FROM sales_returns WHERE id = ?", id);
        if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "Sales return not found");
        if (!"PENDING".equals(rows.get(0).get("status"))) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Only PENDING returns can be rejected");
        }
        jdbc.update("UPDATE sales_returns SET status = 'REJECTED' WHERE id = ?", id);
        auditService.log(user.getId(), "REJECT_SALES_RETURN", "SALES_RETURN", id, null);
        return Map.of("salesReturn", jdbc.queryForMap("SELECT * FROM sales_returns WHERE id = ?", id));
    }

    private Map<String, Object> executeApproveReturn(long retId, long locId, AuthUser approver) {
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT * FROM sales_returns WHERE id = ? FOR UPDATE", retId);
        if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "Sales return not found");
        Map<String, Object> sr = rows.get(0);
        if (!"PENDING".equals(sr.get("status"))) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Return is already " + sr.get("status"));
        }

        long invoiceId = DbHelper.asLong(sr.get("original_invoice_id"));
        Map<String, Object> inv = jdbc.queryForMap("SELECT * FROM sales_invoices WHERE id = ? FOR UPDATE", invoiceId);

        List<Map<String, Object>> items = jdbc.queryForList(
                """
                SELECT sri.*, sii.product_id, sii.unit_snapshot
                FROM sales_return_items sri
                JOIN sales_invoice_items sii ON sii.id = sri.invoice_item_id
                WHERE sri.return_id = ?
                """,
                retId
        );

        for (Map<String, Object> it : items) {
            if (DbHelper.asBool(it.get("resalable"), false)) {
                long pid = DbHelper.asLong(it.get("product_id"));
                double qty = DbHelper.asDouble(it.get("quantity"));
                double factor = 1.0;
                List<Map<String, Object>> cv = jdbc.queryForList(
                        """
                        SELECT puc.conversion_factor
                        FROM product_unit_conversions puc
                        JOIN units u ON u.id = puc.unit_id
                        WHERE puc.product_id = ? AND u.symbol = ?
                        """,
                        pid, it.get("unit_snapshot")
                );
                if (!cv.isEmpty()) factor = DbHelper.asDouble(cv.get(0).get("conversion_factor"));
                double baseQty = GstService.round3(qty * factor);

                jdbc.update(
                        "INSERT INTO stock_balances (product_id, location_id, quantity_on_hand) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE quantity_on_hand = ROUND(quantity_on_hand + ?, 3)",
                        pid, locId, baseQty, baseQty
                );
                jdbc.update(
                        "INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by) VALUES (?, ?, 'SALES_RETURN', ?, 'SALES_RETURN', ?, ?, ?)",
                        pid, locId, baseQty, retId, "Sales return " + sr.get("return_no"), approver.getId()
                );
            }
        }

        jdbc.update("UPDATE sales_returns SET status = 'APPROVED' WHERE id = ?", retId);

        Double totalSoldQty = jdbc.queryForObject(
                "SELECT COALESCE(SUM(quantity), 0) FROM sales_invoice_items WHERE invoice_id = ?", Double.class, invoiceId);
        Double totalApprovedReturned = jdbc.queryForObject(
                """
                SELECT COALESCE(SUM(sri.quantity), 0)
                FROM sales_return_items sri
                JOIN sales_returns sr ON sr.id = sri.return_id
                WHERE sr.original_invoice_id = ? AND sr.status = 'APPROVED'
                """,
                Double.class, invoiceId
        );
        boolean fullReturn = totalSoldQty != null && totalApprovedReturned != null && totalApprovedReturned >= totalSoldQty - 0.001;
        String nextStatus = fullReturn ? "RETURNED" : "PARTIALLY_RETURNED";

        double refundAmt = DbHelper.asDouble(sr.get("total_amount"));
        double nextDue = GstService.round2(Math.max(0, DbHelper.asDouble(inv.get("balance_due")) - refundAmt));
        jdbc.update("UPDATE sales_invoices SET status = ?, balance_due = ? WHERE id = ?", nextStatus, nextDue, invoiceId);

        auditService.log(approver.getId(), "APPROVE_SALES_RETURN", "SALES_RETURN", retId,
                Map.of("returnNo", sr.get("return_no"), "refundAmount", refundAmt, "invoiceStatus", nextStatus));
        return Map.of("salesReturn", jdbc.queryForMap("SELECT * FROM sales_returns WHERE id = ?", retId));
    }
}
