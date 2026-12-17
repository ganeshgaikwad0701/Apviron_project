package com.apv.hsm.controller;

import com.apv.hsm.model.AuthUser;
import com.apv.hsm.service.AuthService;
import com.apv.hsm.service.DbHelper;
import com.apv.hsm.service.GstService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/reports")
public class ReportsController {

    private final JdbcTemplate jdbc;
    private final AuthService authService;

    public ReportsController(JdbcTemplate jdbc, AuthService authService) {
        this.jdbc = jdbc;
        this.authService = authService;
    }

    private String resolveFrom(String from) {
        if (from != null && !from.isBlank()) return from.substring(0, Math.min(10, from.length()));
        return LocalDate.now(ZoneOffset.UTC).minusDays(30).toString();
    }

    private String resolveTo(String to) {
        if (to != null && !to.isBlank()) return to.substring(0, Math.min(10, to.length()));
        return LocalDate.now(ZoneOffset.UTC).toString();
    }

    @GetMapping("/sales-summary")
    public Map<String, Object> salesSummary(
            HttpServletRequest req,
            @RequestParam(required = false) String from,
            @RequestParam(required = false) String to
    ) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAdmin(user);
        authService.requirePermission(user, "REPORT_VIEW");

        String f = resolveFrom(from);
        String t = resolveTo(to);

        List<Map<String, Object>> daily = jdbc.queryForList(
                """
                SELECT DATE_FORMAT(invoice_date, '%Y-%m-%d') AS date,
                       COUNT(*) AS billCount,
                       ROUND(SUM(subtotal), 2) AS subtotalAmount,
                       ROUND(SUM(discount_amount), 2) AS discountAmount,
                       ROUND(SUM(tax_amount), 2) AS taxAmount,
                       ROUND(SUM(grand_total), 2) AS grandTotal,
                       ROUND(SUM(paid_amount), 2) AS paidAmount,
                       ROUND(SUM(balance_due), 2) AS creditAmount
                FROM sales_invoices
                WHERE status IN ('COMPLETED', 'PARTIALLY_RETURNED')
                  AND DATE(invoice_date) BETWEEN ? AND ?
                GROUP BY DATE_FORMAT(invoice_date, '%Y-%m-%d')
                ORDER BY date DESC
                """,
                f, t
        );

        List<Map<String, Object>> monthly = jdbc.queryForList(
                """
                SELECT DATE_FORMAT(invoice_date, '%Y-%m') AS month,
                       COUNT(*) AS billCount,
                       ROUND(SUM(subtotal), 2) AS subtotalAmount,
                       ROUND(SUM(tax_amount), 2) AS taxAmount,
                       ROUND(SUM(grand_total), 2) AS grandTotal
                FROM sales_invoices
                WHERE status IN ('COMPLETED', 'PARTIALLY_RETURNED')
                  AND DATE(invoice_date) BETWEEN ? AND ?
                GROUP BY DATE_FORMAT(invoice_date, '%Y-%m')
                ORDER BY month DESC
                """,
                f, t
        );

        return Map.of("daily", daily, "monthly", monthly, "from", f, "to", t);
    }

    @GetMapping("/product-sales")
    public Map<String, Object> productSales(
            HttpServletRequest req,
            @RequestParam(required = false) String from,
            @RequestParam(required = false) String to
    ) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAdmin(user);
        authService.requirePermission(user, "REPORT_VIEW");

        String f = resolveFrom(from);
        String t = resolveTo(to);

        List<Map<String, Object>> rows = jdbc.queryForList(
                """
                SELECT sii.product_id AS productId, sii.sku_snapshot AS sku, sii.product_name_snapshot AS productName,
                       c.name AS categoryName, COALESCE(b.name, '') AS brandName, u.symbol AS unitSymbol,
                       ROUND(SUM(sii.quantity), 3) AS qtySold,
                       ROUND(SUM(sii.line_total), 2) AS revenueTotal,
                       ROUND(SUM(sii.quantity * p.purchase_cost), 2) AS estimatedCost
                FROM sales_invoice_items sii
                JOIN sales_invoices si ON si.id = sii.invoice_id
                JOIN products p ON p.id = sii.product_id
                JOIN categories c ON c.id = p.category_id
                LEFT JOIN brands b ON b.id = p.brand_id
                JOIN units u ON u.id = p.base_unit_id
                WHERE si.status IN ('COMPLETED', 'PARTIALLY_RETURNED')
                  AND DATE(si.invoice_date) BETWEEN ? AND ?
                GROUP BY sii.product_id, sii.sku_snapshot, sii.product_name_snapshot, c.name, b.name, u.symbol
                ORDER BY revenueTotal DESC
                """,
                f, t
        );
        for (Map<String, Object> r : rows) {
            double rev = DbHelper.asDouble(r.get("revenueTotal"));
            double cost = DbHelper.asDouble(r.get("estimatedCost"));
            double profit = GstService.round2(rev - cost);
            double marginPct = rev > 0 ? GstService.round2((profit / rev) * 100.0) : 0.0;
            r.put("estimatedProfit", profit);
            r.put("marginPercent", marginPct);
        }
        return Map.of("rows", rows, "from", f, "to", t);
    }

    @GetMapping("/low-stock")
    public Map<String, Object> lowStock(HttpServletRequest req, @RequestParam(required = false) Long locationId) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAdmin(user);
        authService.requirePermission(user, "REPORT_VIEW");

        String locClause = locationId != null ? " AND sb.location_id = ?" : "";
        Object[] params = locationId != null ? new Object[]{locationId} : new Object[]{};

        List<Map<String, Object>> rows = jdbc.queryForList(
                """
                SELECT p.id, p.sku, p.name, c.name AS categoryName, COALESCE(b.name, '') AS brandName,
                       u.symbol AS unitSymbol, p.reorder_level AS reorderLevel, p.purchase_cost AS purchaseCost,
                       COALESCE(SUM(sb.quantity_on_hand), 0) AS currentStock
                FROM products p
                JOIN categories c ON c.id = p.category_id
                LEFT JOIN brands b ON b.id = p.brand_id
                JOIN units u ON u.id = p.base_unit_id
                LEFT JOIN stock_balances sb ON sb.product_id = p.id %s
                WHERE p.active = TRUE
                GROUP BY p.id
                HAVING COALESCE(SUM(sb.quantity_on_hand), 0) <= p.reorder_level
                ORDER BY (COALESCE(SUM(sb.quantity_on_hand), 0) - p.reorder_level) ASC
                """.formatted(locClause),
                params
        );
        for (Map<String, Object> r : rows) {
            double deficit = Math.max(0, GstService.round2(DbHelper.asDouble(r.get("reorderLevel")) * 2 - DbHelper.asDouble(r.get("currentStock"))));
            r.put("suggestedOrderQty", deficit);
            r.put("estimatedOrderCost", GstService.round2(deficit * DbHelper.asDouble(r.get("purchaseCost"))));
        }
        return Map.of("rows", rows);
    }

    @GetMapping("/stock-valuation")
    public Map<String, Object> stockValuation(HttpServletRequest req, @RequestParam(required = false) Long locationId) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAdmin(user);
        authService.requirePermission(user, "REPORT_VIEW");

        String locClause = locationId != null ? " AND sb.location_id = ?" : "";
        Object[] params = locationId != null ? new Object[]{locationId} : new Object[]{};

        List<Map<String, Object>> rows = jdbc.queryForList(
                """
                SELECT p.id, p.sku, p.name, c.name AS categoryName, u.symbol AS unitSymbol,
                       p.purchase_cost AS purchaseCost, p.sale_price AS salePrice,
                       COALESCE(SUM(sb.quantity_on_hand), 0) AS quantityOnHand,
                       ROUND(COALESCE(SUM(sb.quantity_on_hand), 0) * p.purchase_cost, 2) AS costValue,
                       ROUND(COALESCE(SUM(sb.quantity_on_hand), 0) * p.sale_price, 2) AS saleValue
                FROM products p
                JOIN categories c ON c.id = p.category_id
                JOIN units u ON u.id = p.base_unit_id
                LEFT JOIN stock_balances sb ON sb.product_id = p.id %s
                WHERE p.active = TRUE
                GROUP BY p.id
                ORDER BY costValue DESC
                """.formatted(locClause),
                params
        );
        double costTot = rows.stream().mapToDouble(r -> DbHelper.asDouble(r.get("costValue"))).sum();
        double saleTot = rows.stream().mapToDouble(r -> DbHelper.asDouble(r.get("saleValue"))).sum();

        return Map.of(
                "rows", rows,
                "totals", Map.of("costValue", GstService.round2(costTot), "saleValue", GstService.round2(saleTot))
        );
    }

    @GetMapping("/purchases-suppliers")
    public Map<String, Object> purchasesSuppliers(
            HttpServletRequest req,
            @RequestParam(required = false) String from,
            @RequestParam(required = false) String to
    ) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAdmin(user);
        authService.requirePermission(user, "REPORT_VIEW");

        String f = resolveFrom(from);
        String t = resolveTo(to);

        List<Map<String, Object>> purchases = jdbc.queryForList(
                """
                SELECT pi.id, pi.purchase_no AS purchaseNo, pi.supplier_invoice_no AS supplierInvoiceNo,
                       pi.invoice_date AS invoiceDate, pi.status, pi.total_amount AS totalAmount, s.name AS supplierName
                FROM purchase_invoices pi
                JOIN suppliers s ON s.id = pi.supplier_id
                WHERE pi.invoice_date BETWEEN ? AND ?
                ORDER BY pi.invoice_date DESC, pi.id DESC
                """,
                f, t
        );

        List<Map<String, Object>> suppliers = jdbc.queryForList(
                """
                SELECT s.id, s.name, s.phone, s.gstin, s.payment_terms AS paymentTerms,
                       COALESCE((SELECT SUM(pi.total_amount) FROM purchase_invoices pi WHERE pi.supplier_id = s.id AND pi.status = 'POSTED'), 0) AS totalPurchases,
                       COALESCE((SELECT SUM(pr.total_amount) FROM purchase_returns pr WHERE pr.supplier_id = s.id AND pr.status = 'POSTED'), 0) AS totalReturns,
                       COALESCE((SELECT SUM(sp.amount) FROM supplier_payments sp WHERE sp.supplier_id = s.id), 0) AS totalPaid
                FROM suppliers s
                WHERE s.active = TRUE
                ORDER BY s.name ASC
                """
        );
        for (Map<String, Object> s : suppliers) {
            double out = GstService.round2(
                    DbHelper.asDouble(s.get("totalPurchases"))
                            - DbHelper.asDouble(s.get("totalReturns"))
                            - DbHelper.asDouble(s.get("totalPaid"))
            );
            s.put("outstandingBalance", Math.max(0.0, out));
        }
        return Map.of("purchases", purchases, "supplierBalances", suppliers, "from", f, "to", t);
    }

    @GetMapping("/customer-credit")
    public Map<String, Object> customerCredit(HttpServletRequest req) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAdmin(user);
        authService.requirePermission(user, "REPORT_VIEW");

        List<Map<String, Object>> customers = jdbc.queryForList(
                """
                SELECT c.id, c.name, c.phone, c.gstin, c.credit_limit AS creditLimit,
                       COALESCE((SELECT SUM(si.balance_due) FROM sales_invoices si WHERE si.customer_id = c.id AND si.status IN ('COMPLETED', 'PARTIALLY_RETURNED')), 0) AS outstandingBalance
                FROM customers c
                WHERE c.active = TRUE
                ORDER BY outstandingBalance DESC, c.name ASC
                """
        );
        List<Map<String, Object>> openCreditInvoices = jdbc.queryForList(
                """
                SELECT si.id, si.invoice_no AS invoiceNo, COALESCE(c.name, 'Walk-in') AS customerName,
                       si.invoice_date AS invoiceDate, si.grand_total AS grandTotal,
                       si.paid_amount AS paidAmount, si.balance_due AS balanceDue, si.status
                FROM sales_invoices si
                LEFT JOIN customers c ON c.id = si.customer_id
                WHERE si.balance_due > 0 AND si.status IN ('COMPLETED', 'PARTIALLY_RETURNED')
                ORDER BY si.invoice_date ASC
                """
        );
        return Map.of("customers", customers, "openCreditInvoices", openCreditInvoices);
    }

    @GetMapping("/tax-summary")
    public Map<String, Object> taxSummary(
            HttpServletRequest req,
            @RequestParam(required = false) String from,
            @RequestParam(required = false) String to
    ) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAdmin(user);
        authService.requirePermission(user, "REPORT_VIEW");

        String f = resolveFrom(from);
        String t = resolveTo(to);

        List<Map<String, Object>> outputByRate = jdbc.queryForList(
                """
                SELECT sii.tax_rate_snapshot AS taxRate,
                       ROUND(SUM((sii.quantity * sii.unit_price) - sii.discount_amount), 2) AS taxableValue,
                       ROUND(SUM(sii.line_total - ((sii.quantity * sii.unit_price) - sii.discount_amount)), 2) AS taxAmount,
                       ROUND(SUM(sii.line_total), 2) AS invoiceValue
                FROM sales_invoice_items sii
                JOIN sales_invoices si ON si.id = sii.invoice_id
                WHERE si.status IN ('COMPLETED', 'PARTIALLY_RETURNED')
                  AND DATE(si.invoice_date) BETWEEN ? AND ?
                GROUP BY sii.tax_rate_snapshot
                ORDER BY sii.tax_rate_snapshot ASC
                """,
                f, t
        );

        Map<String, Object> inputSummary = jdbc.queryForMap(
                """
                SELECT ROUND(COALESCE(SUM(pii.tax_amount), 0), 2) AS totalInputTax,
                       ROUND(COALESCE(SUM(pii.line_total), 0), 2) AS totalPurchaseValue
                FROM purchase_invoice_items pii
                JOIN purchase_invoices pi ON pi.id = pii.purchase_id
                WHERE pi.status = 'POSTED'
                  AND pi.invoice_date BETWEEN ? AND ?
                """,
                f, t
        );

        return Map.of("outputByRate", outputByRate, "inputSummary", inputSummary, "from", f, "to", t);
    }

    @GetMapping("/payments")
    public Map<String, Object> paymentsSummary(
            HttpServletRequest req,
            @RequestParam(required = false) String from,
            @RequestParam(required = false) String to
    ) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAdmin(user);
        authService.requirePermission(user, "REPORT_VIEW");

        String f = resolveFrom(from);
        String t = resolveTo(to);

        List<Map<String, Object>> paymentSummary = jdbc.queryForList(
                """
                SELECT sp.payment_mode AS mode,
                       COUNT(DISTINCT sp.invoice_id) AS transactionCount,
                       ROUND(SUM(sp.amount), 2) AS totalAmount
                FROM sales_payments sp
                JOIN sales_invoices si ON si.id = sp.invoice_id
                WHERE si.status IN ('COMPLETED', 'PARTIALLY_RETURNED')
                  AND DATE(sp.paid_at) BETWEEN ? AND ?
                GROUP BY sp.payment_mode
                ORDER BY totalAmount DESC
                """,
                f, t
        );
        return Map.of("paymentSummary", paymentSummary, "from", f, "to", t);
    }
}
