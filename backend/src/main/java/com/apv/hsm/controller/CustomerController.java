package com.apv.hsm.controller;

import com.apv.hsm.exception.ApiException;
import com.apv.hsm.model.AuthUser;
import com.apv.hsm.service.AuditService;
import com.apv.hsm.service.AuthService;
import com.apv.hsm.service.CustomerLedgerService;
import com.apv.hsm.service.DbHelper;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/customers")
public class CustomerController {

    private final JdbcTemplate jdbc;
    private final AuthService authService;
    private final AuditService auditService;
    private final DbHelper db;
    private final CustomerLedgerService customerLedgerService;

    public CustomerController(
            JdbcTemplate jdbc,
            AuthService authService,
            AuditService auditService,
            DbHelper db,
            CustomerLedgerService customerLedgerService
    ) {
        this.jdbc = jdbc;
        this.authService = authService;
        this.auditService = auditService;
        this.db = db;
        this.customerLedgerService = customerLedgerService;
    }

    @GetMapping
    public Map<String, Object> list(HttpServletRequest req, @RequestParam(required = false, defaultValue = "") String search) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAnyPermission(user, "CUSTOMER_MANAGE", "SALE_CREATE", "REPORT_VIEW");

        String baseSql = """
                SELECT c.*,
                       COALESCE((SELECT SUM(si.balance_due) FROM sales_invoices si WHERE si.customer_id = c.id AND si.status IN ('COMPLETED', 'PARTIALLY_RETURNED')), 0) AS outstanding_balance,
                       COALESCE((SELECT COUNT(*) FROM sales_invoices si WHERE si.customer_id = c.id AND si.status IN ('COMPLETED', 'PARTIALLY_RETURNED')), 0) AS invoice_count
                FROM customers c
                """;
        List<Map<String, Object>> rows;
        if (!search.trim().isEmpty()) {
            String like = "%" + search.trim() + "%";
            rows = jdbc.queryForList(
                    baseSql + " WHERE (c.name LIKE ? OR COALESCE(c.phone, '') LIKE ? OR COALESCE(c.gstin, '') LIKE ?) ORDER BY c.active DESC, c.name ASC",
                    like, like, like
            );
        } else {
            rows = jdbc.queryForList(baseSql + " ORDER BY c.active DESC, c.name ASC");
        }
        return Map.of("customers", rows);
    }

    @GetMapping("/{id}/ledger")
    public Map<String, Object> ledger(HttpServletRequest req, @PathVariable long id) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAnyPermission(user, "CUSTOMER_MANAGE", "SALE_VIEW", "REPORT_VIEW");

        List<Map<String, Object>> rows = jdbc.queryForList(
                """
                SELECT c.*,
                       COALESCE((SELECT SUM(si.balance_due) FROM sales_invoices si WHERE si.customer_id = c.id AND si.status IN ('COMPLETED', 'PARTIALLY_RETURNED')), 0) AS outstanding_balance
                FROM customers c WHERE c.id = ?
                """,
                id
        );
        if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "Customer not found");

        List<Map<String, Object>> invoices = jdbc.queryForList(
                "SELECT id, invoice_no, invoice_date, subtotal, discount_amount, tax_amount, grand_total, paid_amount, balance_due, status, created_at FROM sales_invoices WHERE customer_id = ? ORDER BY invoice_date DESC, id DESC",
                id
        );
        List<Map<String, Object>> payments = jdbc.queryForList(
                """
                SELECT sp.*, si.invoice_no
                FROM sales_payments sp
                JOIN sales_invoices si ON si.id = sp.invoice_id
                WHERE si.customer_id = ? AND sp.payment_mode != 'CREDIT'
                ORDER BY sp.paid_at DESC, sp.id DESC
                """,
                id
        );

        return Map.of(
                "customer", rows.get(0),
                "invoices", invoices,
                "payments", payments
        );
    }

    @GetMapping("/ledger-summary")
    public Map<String, Object> ledgerSummary(
            HttpServletRequest req,
            @RequestParam(required = false, defaultValue = "") String search
    ) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAnyPermission(user, "CUSTOMER_MANAGE", "SALE_VIEW", "REPORT_VIEW");
        return customerLedgerService.listCustomerSummary(search);
    }

    @GetMapping("/{id}/ledger/entries")
    public Map<String, Object> ledgerEntries(
            HttpServletRequest req,
            @PathVariable long id,
            @RequestParam(required = false, defaultValue = "") String from,
            @RequestParam(required = false, defaultValue = "") String to,
            @RequestParam(required = false, defaultValue = "ALL") String type,
            @RequestParam(required = false, defaultValue = "") String invoiceNo,
            @RequestParam(required = false, defaultValue = "") String paymentRef,
            @RequestParam(required = false, defaultValue = "desc") String sortDir,
            @RequestParam(required = false, defaultValue = "0") int page,
            @RequestParam(required = false, defaultValue = "15") int size
    ) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAnyPermission(user, "CUSTOMER_MANAGE", "SALE_VIEW", "REPORT_VIEW");
        return customerLedgerService.getCustomerStatement(id, from, to, type, invoiceNo, paymentRef, sortDir, page, size);
    }

    @PostMapping
    public ResponseEntity<Map<String, Object>> create(HttpServletRequest req, @RequestBody Map<String, Object> b) {
        AuthUser user = authService.requireAuth(req);
        authService.requirePermission(user, "CUSTOMER_MANAGE");

        String name = DbHelper.asString(b.get("name"), "").trim();
        if (name.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Customer name is required");

        long id = db.insertAndGetId(
                "INSERT INTO customers (name, phone, gstin, address, credit_limit, active) VALUES (?, ?, ?, ?, ?, TRUE)",
                name,
                DbHelper.asString(b.get("phone"), "").trim(),
                DbHelper.asString(b.get("gstin"), "").trim().toUpperCase(),
                DbHelper.asString(b.get("address"), "").trim(),
                Math.max(0, DbHelper.asDouble(b, "creditLimit", 0))
        );
        auditService.log(user.getId(), "CREATE_CUSTOMER", "CUSTOMER", id, Map.of("name", name));
        Map<String, Object> created = jdbc.queryForMap("SELECT * FROM customers WHERE id = ?", id);
        created.put("outstanding_balance", 0.0);
        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of("customer", created));
    }

    @PutMapping("/{id}")
    public Map<String, Object> update(HttpServletRequest req, @PathVariable long id, @RequestBody Map<String, Object> b) {
        AuthUser user = authService.requireAuth(req);
        authService.requirePermission(user, "CUSTOMER_MANAGE");

        List<Map<String, Object>> rows = jdbc.queryForList("SELECT * FROM customers WHERE id = ?", id);
        if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "Customer not found");
        Map<String, Object> cur = rows.get(0);

        String name = DbHelper.asString(b.getOrDefault("name", cur.get("name")), "").trim();
        if (name.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Customer name is required");
        boolean active = b.containsKey("active") ? DbHelper.asBool(b.get("active"), true) : DbHelper.asBool(cur.get("active"), true);

        jdbc.update(
                "UPDATE customers SET name = ?, phone = ?, gstin = ?, address = ?, credit_limit = ?, active = ? WHERE id = ?",
                name,
                DbHelper.asString(b.getOrDefault("phone", cur.get("phone")), "").trim(),
                DbHelper.asString(b.getOrDefault("gstin", cur.get("gstin")), "").trim().toUpperCase(),
                DbHelper.asString(b.getOrDefault("address", cur.get("address")), "").trim(),
                b.containsKey("creditLimit") ? Math.max(0, DbHelper.asDouble(b, "creditLimit", 0)) : DbHelper.asDouble(cur.get("credit_limit")),
                active,
                id
        );
        auditService.log(user.getId(), "UPDATE_CUSTOMER", "CUSTOMER", id, Map.of("name", name, "active", active));
        return Map.of("customer", jdbc.queryForMap("SELECT * FROM customers WHERE id = ?", id));
    }
}
