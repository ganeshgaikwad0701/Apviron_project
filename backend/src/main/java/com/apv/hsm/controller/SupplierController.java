package com.apv.hsm.controller;

import com.apv.hsm.exception.ApiException;
import com.apv.hsm.model.AuthUser;
import com.apv.hsm.service.AuditService;
import com.apv.hsm.service.AuthService;
import com.apv.hsm.service.DbHelper;
import com.apv.hsm.service.GstService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/suppliers")
public class SupplierController {

    private final JdbcTemplate jdbc;
    private final AuthService authService;
    private final AuditService auditService;
    private final DbHelper db;

    public SupplierController(JdbcTemplate jdbc, AuthService authService, AuditService auditService, DbHelper db) {
        this.jdbc = jdbc;
        this.authService = authService;
        this.auditService = auditService;
        this.db = db;
    }

    @GetMapping
    public Map<String, Object> list(HttpServletRequest req) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAdmin(user);
        authService.requirePermission(user, "SUPPLIER_MANAGE");

        List<Map<String, Object>> rows = jdbc.queryForList(
                """
                SELECT s.*,
                       COALESCE((SELECT SUM(pi.total_amount) FROM purchase_invoices pi WHERE pi.supplier_id = s.id AND pi.status = 'POSTED'), 0) AS total_purchases,
                       COALESCE((SELECT SUM(pr.total_amount) FROM purchase_returns pr WHERE pr.supplier_id = s.id AND pr.status = 'POSTED'), 0) AS total_returns,
                       COALESCE((SELECT SUM(sp.amount) FROM supplier_payments sp WHERE sp.supplier_id = s.id), 0) AS total_paid
                FROM suppliers s
                ORDER BY s.active DESC, s.name ASC
                """
        );
        for (Map<String, Object> r : rows) {
            double pur = DbHelper.asDouble(r.get("total_purchases"));
            double ret = DbHelper.asDouble(r.get("total_returns"));
            double paid = DbHelper.asDouble(r.get("total_paid"));
            r.put("outstanding_balance", Math.max(0.0, GstService.round2(pur - ret - paid)));
        }
        return Map.of("suppliers", rows);
    }

    @GetMapping("/{id}/ledger")
    public Map<String, Object> ledger(HttpServletRequest req, @PathVariable long id) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAdmin(user);
        authService.requirePermission(user, "SUPPLIER_MANAGE");

        List<Map<String, Object>> rows = jdbc.queryForList("SELECT * FROM suppliers WHERE id = ?", id);
        if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "Supplier not found");
        Map<String, Object> supplier = rows.get(0);

        List<Map<String, Object>> purchases = jdbc.queryForList(
                "SELECT * FROM purchase_invoices WHERE supplier_id = ? ORDER BY invoice_date DESC, id DESC", id);
        List<Map<String, Object>> returns = jdbc.queryForList(
                "SELECT * FROM purchase_returns WHERE supplier_id = ? ORDER BY created_at DESC, id DESC", id);
        List<Map<String, Object>> payments = jdbc.queryForList(
                """
                SELECT sp.*, pi.purchase_no
                FROM supplier_payments sp
                LEFT JOIN purchase_invoices pi ON pi.id = sp.purchase_id
                WHERE sp.supplier_id = ?
                ORDER BY sp.paid_at DESC, sp.id DESC
                """,
                id
        );

        double totalPurchases = purchases.stream()
                .filter(p -> "POSTED".equals(p.get("status")))
                .mapToDouble(p -> DbHelper.asDouble(p.get("total_amount"))).sum();
        double totalReturns = returns.stream()
                .filter(rt -> "POSTED".equals(rt.get("status")))
                .mapToDouble(rt -> DbHelper.asDouble(rt.get("total_amount"))).sum();
        double totalPaid = payments.stream().mapToDouble(p -> DbHelper.asDouble(p.get("amount"))).sum();
        supplier.put("outstanding_balance", Math.max(0.0, GstService.round2(totalPurchases - totalReturns - totalPaid)));

        return Map.of(
                "supplier", supplier,
                "purchases", purchases,
                "returns", returns,
                "payments", payments
        );
    }

    @PostMapping
    public ResponseEntity<Map<String, Object>> create(HttpServletRequest req, @RequestBody Map<String, Object> b) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAdmin(user);
        authService.requirePermission(user, "SUPPLIER_MANAGE");

        String name = DbHelper.asString(b.get("name"), "").trim();
        if (name.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Supplier name is required");

        long id = db.insertAndGetId(
                "INSERT INTO suppliers (name, phone, email, gstin, address, payment_terms, active) VALUES (?, ?, ?, ?, ?, ?, TRUE)",
                name,
                DbHelper.asString(b.get("phone"), "").trim(),
                DbHelper.asString(b.get("email"), "").trim(),
                DbHelper.asString(b.get("gstin"), "").trim().toUpperCase(),
                DbHelper.asString(b.get("address"), "").trim(),
                DbHelper.asString(b.get("paymentTerms"), "").trim()
        );
        auditService.log(user.getId(), "CREATE_SUPPLIER", "SUPPLIER", id, Map.of("name", name));
        Map<String, Object> created = jdbc.queryForMap("SELECT * FROM suppliers WHERE id = ?", id);
        created.put("outstanding_balance", 0.0);
        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of("supplier", created));
    }

    @PutMapping("/{id}")
    public Map<String, Object> update(HttpServletRequest req, @PathVariable long id, @RequestBody Map<String, Object> b) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAdmin(user);
        authService.requirePermission(user, "SUPPLIER_MANAGE");

        List<Map<String, Object>> rows = jdbc.queryForList("SELECT * FROM suppliers WHERE id = ?", id);
        if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "Supplier not found");
        Map<String, Object> cur = rows.get(0);

        String name = DbHelper.asString(b.getOrDefault("name", cur.get("name")), "").trim();
        if (name.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Supplier name is required");
        boolean active = b.containsKey("active") ? DbHelper.asBool(b.get("active"), true) : DbHelper.asBool(cur.get("active"), true);

        jdbc.update(
                "UPDATE suppliers SET name = ?, phone = ?, email = ?, gstin = ?, address = ?, payment_terms = ?, active = ? WHERE id = ?",
                name,
                DbHelper.asString(b.getOrDefault("phone", cur.get("phone")), "").trim(),
                DbHelper.asString(b.getOrDefault("email", cur.get("email")), "").trim(),
                DbHelper.asString(b.getOrDefault("gstin", cur.get("gstin")), "").trim().toUpperCase(),
                DbHelper.asString(b.getOrDefault("address", cur.get("address")), "").trim(),
                DbHelper.asString(b.getOrDefault("paymentTerms", cur.get("payment_terms")), "").trim(),
                active,
                id
        );
        auditService.log(user.getId(), "UPDATE_SUPPLIER", "SUPPLIER", id, Map.of("name", name, "active", active));
        return Map.of("supplier", jdbc.queryForMap("SELECT * FROM suppliers WHERE id = ?", id));
    }

    @PostMapping("/{id}/payments")
    @Transactional
    public ResponseEntity<Map<String, Object>> paySupplier(
            HttpServletRequest req,
            @PathVariable long id,
            @RequestBody Map<String, Object> b
    ) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAdmin(user);
        authService.requirePermission(user, "PURCHASE_MANAGE");

        if (jdbc.queryForList("SELECT id FROM suppliers WHERE id = ?", id).isEmpty()) {
            throw new ApiException(HttpStatus.NOT_FOUND, "Supplier not found");
        }
        double amount = GstService.round2(DbHelper.asDouble(b, "amount", 0));
        if (amount <= 0) throw new ApiException(HttpStatus.BAD_REQUEST, "Payment amount must be greater than zero");

        Long purchaseId = b.get("purchaseId") != null && !String.valueOf(b.get("purchaseId")).isBlank()
                ? DbHelper.asLong(b.get("purchaseId")) : null;
        String mode = DbHelper.asString(b.get("paymentMode"), "BANK_TRANSFER").trim().toUpperCase();

        long payId = db.insertAndGetId(
                "INSERT INTO supplier_payments (supplier_id, purchase_id, amount, payment_mode, created_by) VALUES (?, ?, ?, ?, ?)",
                id, purchaseId, amount, mode, user.getId()
        );
        auditService.log(user.getId(), "SUPPLIER_PAYMENT", "SUPPLIER_PAYMENT", payId,
                Map.of("supplierId", id, "amount", amount, "mode", mode));

        return ResponseEntity.status(HttpStatus.CREATED)
                .body(Map.of("payment", jdbc.queryForMap("SELECT * FROM supplier_payments WHERE id = ?", payId)));
    }
}
