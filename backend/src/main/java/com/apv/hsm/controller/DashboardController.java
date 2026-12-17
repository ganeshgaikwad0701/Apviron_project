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
import java.time.format.DateTimeFormatter;
import java.util.*;

@RestController
@RequestMapping("/api/dashboard")
public class DashboardController {

    private final JdbcTemplate jdbc;
    private final AuthService authService;

    public DashboardController(JdbcTemplate jdbc, AuthService authService) {
        this.jdbc = jdbc;
        this.authService = authService;
    }

    @GetMapping({"/admin", "/summary"})
    public Map<String, Object> adminSummary(
            HttpServletRequest req,
            @RequestParam(required = false) Long locationId
    ) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAdmin(user);

        LocalDate today = LocalDate.now(ZoneOffset.UTC);
        String todayStr = today.toString();
        String monthPrefix = todayStr.substring(0, 7);

        Map<String, Object> todaySales = jdbc.queryForMap(
                "SELECT COALESCE(SUM(grand_total), 0) AS total, COUNT(*) AS count FROM sales_invoices WHERE status IN ('COMPLETED', 'PARTIALLY_RETURNED') AND DATE(invoice_date) = ?",
                todayStr
        );
        Map<String, Object> monthlySales = jdbc.queryForMap(
                "SELECT COALESCE(SUM(grand_total), 0) AS total, COUNT(*) AS count FROM sales_invoices WHERE status IN ('COMPLETED', 'PARTIALLY_RETURNED') AND DATE_FORMAT(invoice_date, '%Y-%m') = ?",
                monthPrefix
        );

        Integer totalProducts = jdbc.queryForObject("SELECT COUNT(*) FROM products WHERE active = TRUE", Integer.class);

        String locClause = locationId != null ? " AND sb.location_id = ?" : "";
        Object[] locArr = locationId != null ? new Object[]{locationId} : new Object[]{};

        Map<String, Object> stockVal = jdbc.queryForMap(
                "SELECT COALESCE(SUM(sb.quantity_on_hand * p.purchase_cost), 0) AS costValue, COALESCE(SUM(sb.quantity_on_hand * p.sale_price), 0) AS saleValue FROM stock_balances sb JOIN products p ON p.id = sb.product_id WHERE p.active = TRUE" + locClause,
                locArr
        );

        List<Map<String, Object>> lowStockRows = jdbc.queryForList(
                """
                SELECT p.id, p.sku, p.name, c.name AS category_name, u.symbol AS unit_symbol,
                       p.reorder_level AS reorderLevel, COALESCE(SUM(sb.quantity_on_hand), 0) AS currentStock
                FROM products p
                JOIN categories c ON c.id = p.category_id
                JOIN units u ON u.id = p.base_unit_id
                LEFT JOIN stock_balances sb ON sb.product_id = p.id %s
                WHERE p.active = TRUE
                GROUP BY p.id
                HAVING COALESCE(SUM(sb.quantity_on_hand), 0) <= p.reorder_level
                ORDER BY (COALESCE(SUM(sb.quantity_on_hand), 0) - p.reorder_level) ASC
                LIMIT 20
                """.formatted(locClause),
                locArr
        );

        Map<String, Object> customerPending = jdbc.queryForMap(
                "SELECT COALESCE(SUM(balance_due), 0) AS total, COUNT(DISTINCT customer_id) AS count FROM sales_invoices WHERE balance_due > 0 AND status IN ('COMPLETED', 'PARTIALLY_RETURNED')"
        );

        List<Map<String, Object>> supBalances = jdbc.queryForList(
                """
                SELECT s.id,
                       COALESCE((SELECT SUM(pi.total_amount) FROM purchase_invoices pi WHERE pi.supplier_id = s.id AND pi.status = 'POSTED'), 0)
                       - COALESCE((SELECT SUM(pr.total_amount) FROM purchase_returns pr WHERE pr.supplier_id = s.id AND pr.status = 'POSTED'), 0)
                       - COALESCE((SELECT SUM(sp.amount) FROM supplier_payments sp WHERE sp.supplier_id = s.id), 0) AS outstanding
                FROM suppliers s
                WHERE s.active = TRUE
                """
        );
        double supplierOutTotal = supBalances.stream()
                .mapToDouble(r -> Math.max(0.0, DbHelper.asDouble(r.get("outstanding")))).sum();
        long supplierOutCount = supBalances.stream()
                .filter(r -> DbHelper.asDouble(r.get("outstanding")) > 0.01).count();

        Integer pendingAdjCount = jdbc.queryForObject(
                "SELECT COUNT(*) FROM stock_adjustments WHERE status IN ('DRAFT', 'PENDING', 'APPROVED')", Integer.class);
        Integer pendingRetCount = jdbc.queryForObject(
                "SELECT COUNT(*) FROM sales_returns WHERE status = 'PENDING'", Integer.class);

        List<Map<String, Object>> recentTransactions = jdbc.queryForList(
                """
                SELECT si.id, si.invoice_no AS invoiceNo, si.status, si.grand_total AS grandTotal,
                       si.paid_amount AS paidAmount, si.balance_due AS balanceDue,
                       si.invoice_date AS invoiceDate, COALESCE(c.name, 'Walk-in Customer') AS customerName,
                       u.full_name AS createdByName
                FROM sales_invoices si
                LEFT JOIN customers c ON c.id = si.customer_id
                JOIN users u ON u.id = si.created_by
                ORDER BY si.invoice_date DESC, si.id DESC
                LIMIT 10
                """
        );

        DateTimeFormatter lblFmt = DateTimeFormatter.ofPattern("dd MMM", Locale.ENGLISH);
        List<Map<String, Object>> chartDays = new ArrayList<>();
        for (int i = 13; i >= 0; i--) {
            LocalDate d = today.minusDays(i);
            String iso = d.toString();
            Double sTot = jdbc.queryForObject(
                    "SELECT COALESCE(SUM(grand_total), 0) FROM sales_invoices WHERE status IN ('COMPLETED', 'PARTIALLY_RETURNED') AND DATE(invoice_date) = ?",
                    Double.class, iso
            );
            Double pTot = jdbc.queryForObject(
                    "SELECT COALESCE(SUM(total_amount), 0) FROM purchase_invoices WHERE status = 'POSTED' AND invoice_date = ?",
                    Double.class, iso
            );
            Map<String, Object> pt = new LinkedHashMap<>();
            pt.put("date", iso);
            pt.put("label", d.format(lblFmt));
            pt.put("sales", Math.round(sTot != null ? sTot : 0.0));
            pt.put("purchases", Math.round(pTot != null ? pTot : 0.0));
            chartDays.add(pt);
        }

        List<Map<String, Object>> categoryValuation = jdbc.queryForList(
                """
                SELECT c.name AS category,
                       COALESCE(SUM(sb.quantity_on_hand * p.purchase_cost), 0) AS value,
                       COUNT(DISTINCT p.id) AS skuCount
                FROM products p
                JOIN categories c ON c.id = p.category_id
                LEFT JOIN stock_balances sb ON sb.product_id = p.id %s
                WHERE p.active = TRUE
                GROUP BY c.id, c.name
                ORDER BY value DESC
                LIMIT 6
                """.formatted(locClause),
                locArr
        );

        List<Map<String, Object>> notifications = new ArrayList<>();
        for (int i = 0; i < Math.min(4, lowStockRows.size()); i++) {
            Map<String, Object> item = lowStockRows.get(i);
            double cur = DbHelper.asDouble(item.get("currentStock"));
            notifications.add(Map.of(
                    "id", "low-" + item.get("id"),
                    "type", cur <= 0 ? "danger" : "warning",
                    "title", "Low stock: " + item.get("name"),
                    "detail", cur + " " + item.get("unit_symbol") + " left (reorder ≤ " + item.get("reorderLevel") + ")",
                    "target", "inventory"
            ));
        }
        if (pendingAdjCount != null && pendingAdjCount > 0) {
            notifications.add(Map.of(
                    "id", "adj-pending",
                    "type", "info",
                    "title", pendingAdjCount + " stock adjustment(s) awaiting action",
                    "detail", "Review and post pending stock adjustments",
                    "target", "inventory"
            ));
        }
        if (pendingRetCount != null && pendingRetCount > 0) {
            notifications.add(Map.of(
                    "id", "ret-pending",
                    "type", "warning",
                    "title", pendingRetCount + " sales return(s) pending approval",
                    "detail", "Inspect return requests in Sales & Returns",
                    "target", "sales"
            ));
        }

        Map<String, Object> kpis = new LinkedHashMap<>();
        kpis.put("todaySales", DbHelper.asDouble(todaySales.get("total")));
        kpis.put("todayBills", DbHelper.asLong(todaySales.get("count")));
        kpis.put("monthlySales", DbHelper.asDouble(monthlySales.get("total")));
        kpis.put("monthlyBills", DbHelper.asLong(monthlySales.get("count")));
        kpis.put("totalProducts", totalProducts != null ? totalProducts : 0);
        kpis.put("totalStockValue", DbHelper.asDouble(stockVal.get("costValue")));
        kpis.put("totalSaleValue", DbHelper.asDouble(stockVal.get("saleValue")));
        kpis.put("lowStockCount", lowStockRows.size());
        kpis.put("pendingCustomerCredit", DbHelper.asDouble(customerPending.get("total")));
        kpis.put("pendingCustomerCount", DbHelper.asLong(customerPending.get("count")));
        kpis.put("supplierOutstanding", GstService.round2(supplierOutTotal));
        kpis.put("supplierOutstandingCount", supplierOutCount);
        kpis.put("pendingAdjustmentsCount", pendingAdjCount != null ? pendingAdjCount : 0);
        kpis.put("pendingReturnsCount", pendingRetCount != null ? pendingRetCount : 0);

        Map<String, Object> resp = new LinkedHashMap<>();
        resp.put("kpis", kpis);
        resp.put("lowStockProducts", lowStockRows);
        resp.put("recentTransactions", recentTransactions);
        resp.put("salesPurchaseChart", chartDays);
        resp.put("categoryValuation", categoryValuation);
        resp.put("notifications", notifications);
        return resp;
    }

    @GetMapping("/seller")
    public Map<String, Object> sellerSummary(
            HttpServletRequest req,
            @RequestParam(required = false) Long locationId
    ) {
        AuthUser user = authService.requireAuth(req);
        authService.requireAnyPermission(user, "SALE_CREATE", "PRODUCT_VIEW");

        LocalDate today = LocalDate.now(ZoneOffset.UTC);
        String todayStr = today.toString();
        String monthPrefix = todayStr.substring(0, 7);

        Map<String, Object> todaySales = jdbc.queryForMap(
                "SELECT COALESCE(SUM(grand_total), 0) AS total, COUNT(*) AS count FROM sales_invoices WHERE created_by = ? AND status IN ('COMPLETED', 'PARTIALLY_RETURNED') AND DATE(invoice_date) = ?",
                user.getId(), todayStr
        );
        Map<String, Object> monthlySales = jdbc.queryForMap(
                "SELECT COALESCE(SUM(grand_total), 0) AS total, COUNT(*) AS count FROM sales_invoices WHERE created_by = ? AND status IN ('COMPLETED', 'PARTIALLY_RETURNED') AND DATE_FORMAT(invoice_date, '%Y-%m') = ?",
                user.getId(), monthPrefix
        );

        Integer pendingReturnsCount = jdbc.queryForObject(
                "SELECT COUNT(*) FROM sales_returns WHERE created_by = ? AND status = 'PENDING'",
                Integer.class, user.getId()
        );
        Integer activeProductsCount = jdbc.queryForObject("SELECT COUNT(*) FROM products WHERE active = TRUE", Integer.class);
        Map<String, Object> customerDue = jdbc.queryForMap(
                "SELECT COALESCE(SUM(balance_due), 0) AS total, COUNT(*) AS count FROM sales_invoices WHERE created_by = ? AND balance_due > 0 AND status IN ('COMPLETED', 'PARTIALLY_RETURNED')",
                user.getId()
        );

        String locJoin = locationId != null ? " AND sb.location_id = ?" : "";
        Object[] locArr = locationId != null ? new Object[]{locationId} : new Object[]{};
        List<Map<String, Object>> lowStockAlerts = jdbc.queryForList(
                """
                SELECT p.id, p.sku, p.name, u.symbol AS unit_symbol, p.reorder_level AS reorderLevel,
                       p.sale_price AS salePrice, COALESCE(SUM(sb.quantity_on_hand), 0) AS currentStock
                FROM products p
                JOIN units u ON u.id = p.base_unit_id
                LEFT JOIN stock_balances sb ON sb.product_id = p.id %s
                WHERE p.active = TRUE
                GROUP BY p.id
                HAVING COALESCE(SUM(sb.quantity_on_hand), 0) <= p.reorder_level
                ORDER BY (COALESCE(SUM(sb.quantity_on_hand), 0) - p.reorder_level) ASC
                LIMIT 8
                """.formatted(locJoin),
                locArr
        );

        List<Map<String, Object>> recentTransactions = jdbc.queryForList(
                """
                SELECT si.id, si.invoice_no AS invoiceNo, si.status, si.grand_total AS grandTotal,
                       si.paid_amount AS paidAmount, si.balance_due AS balanceDue,
                       si.invoice_date AS invoiceDate, COALESCE(c.name, 'Walk-in Customer') AS customerName
                FROM sales_invoices si
                LEFT JOIN customers c ON c.id = si.customer_id
                WHERE si.created_by = ?
                ORDER BY si.invoice_date DESC, si.id DESC
                LIMIT 10
                """,
                user.getId()
        );

        List<Map<String, Object>> notifications = new ArrayList<>();
        for (int i = 0; i < Math.min(5, lowStockAlerts.size()); i++) {
            Map<String, Object> item = lowStockAlerts.get(i);
            double cur = DbHelper.asDouble(item.get("currentStock"));
            notifications.add(Map.of(
                    "id", "low-" + item.get("id"),
                    "type", cur <= 0 ? "danger" : "warning",
                    "title", "Low stock: " + item.get("name"),
                    "detail", cur + " " + item.get("unit_symbol") + " remaining (reorder ≤ " + item.get("reorderLevel") + ")",
                    "target", "products"
            ));
        }

        Map<String, Object> kpis = new LinkedHashMap<>();
        kpis.put("todaySales", DbHelper.asDouble(todaySales.get("total")));
        kpis.put("todayBills", DbHelper.asLong(todaySales.get("count")));
        kpis.put("monthlySales", DbHelper.asDouble(monthlySales.get("total")));
        kpis.put("monthlyBills", DbHelper.asLong(monthlySales.get("count")));
        kpis.put("pendingReturnsCount", pendingReturnsCount != null ? pendingReturnsCount : 0);
        kpis.put("creditInvoicesCount", DbHelper.asLong(customerDue.get("count")));
        kpis.put("creditDueTotal", DbHelper.asDouble(customerDue.get("total")));
        kpis.put("activeProductsCount", activeProductsCount != null ? activeProductsCount : 0);
        kpis.put("lowStockCount", lowStockAlerts.size());

        Map<String, Object> resp = new LinkedHashMap<>();
        resp.put("kpis", kpis);
        resp.put("lowStockAlerts", lowStockAlerts);
        resp.put("recentTransactions", recentTransactions);
        resp.put("notifications", notifications);
        return resp;
    }
}
