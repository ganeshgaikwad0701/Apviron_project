package com.apv.hsm.service;

import jakarta.annotation.PostConstruct;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;

@Service
public class SchemaAndSeedService {

    private final JdbcTemplate jdbc;
    private final AuthService authService;
    private final AuditService auditService;
    private final DbHelper db;

    @Value("${hsm.seed.admin.password:Admin@123}")
    private String defaultAdminPassword;

    @Value("${hsm.seed.seller.password:Seller@123}")
    private String defaultSellerPassword;

    public SchemaAndSeedService(
            JdbcTemplate jdbc,
            AuthService authService,
            AuditService auditService,
            DbHelper db
    ) {
        this.jdbc = jdbc;
        this.authService = authService;
        this.auditService = auditService;
        this.db = db;
    }

    @PostConstruct
    public void init() {
        ensureTablesExistIfEmpty();
        ensureReferenceDataAndUsers();
    }

    private void ensureTablesExistIfEmpty() {
        Integer usersTableExists = jdbc.queryForObject(
                "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'users'",
                Integer.class
        );
        if (usersTableExists != null && usersTableExists > 0) {
            return;
        }
        try {
            ClassPathResource resource = new ClassPathResource("schema_hardware_shop_db.sql");
            String rawSql = new String(resource.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
            StringBuilder cleaned = new StringBuilder();
            for (String line : rawSql.split("\\R")) {
                String trimmed = line.trim();
                if (!trimmed.startsWith("--") && !trimmed.isEmpty()) {
                    cleaned.append(line).append('\n');
                }
            }
            for (String stmt : cleaned.toString().split(";")) {
                String sql = stmt.trim();
                if (sql.isEmpty()) {
                    continue;
                }
                String upper = sql.toUpperCase();
                if (upper.startsWith("CREATE DATABASE") || upper.startsWith("USE ")) {
                    continue;
                }
                jdbc.execute(sql);
            }
        } catch (Exception ex) {
            throw new IllegalStateException("Failed to initialize hardware_shop_db tables: " + ex.getMessage(), ex);
        }
    }

    @Transactional
    public void ensureReferenceDataAndUsers() {
        // Ensure ONLY ADMIN and SELLER roles exist cleanly
        jdbc.update(
                "INSERT IGNORE INTO roles (role_code, role_name, description) VALUES (?, ?, ?)",
                "ADMIN", "Administrator", "Users, settings, approvals, masters and reports"
        );
        jdbc.update(
                "INSERT IGNORE INTO roles (role_code, role_name, description) VALUES (?, ?, ?)",
                "SELLER", "Seller / Sales", "POS, customers, sales and permitted returns"
        );
        // Remove any legacy non-ADMIN/SELLER role mappings safely if present
        jdbc.update("DELETE FROM roles WHERE role_code NOT IN ('ADMIN', 'SELLER')");

        List<String[]> perms = List.of(
                new String[]{"USER_MANAGE", "Create, update and deactivate users and roles"},
                new String[]{"SETTINGS_MANAGE", "Shop profile, tax, invoice sequence settings"},
                new String[]{"PRODUCT_VIEW", "View and search products"},
                new String[]{"PRODUCT_MANAGE", "Create, edit, deactivate and import products"},
                new String[]{"CUSTOMER_MANAGE", "Create and edit customers"},
                new String[]{"SUPPLIER_MANAGE", "Create and edit suppliers"},
                new String[]{"STOCK_VIEW", "View stock balances and ledger"},
                new String[]{"STOCK_ADJUST", "Create stock adjustments and opening stock"},
                new String[]{"STOCK_ADJUST_APPROVE", "Approve stock adjustments"},
                new String[]{"PURCHASE_MANAGE", "Create and post purchases, supplier payments and returns"},
                new String[]{"SALE_CREATE", "Create sales and accept payments"},
                new String[]{"SALE_VIEW", "View and reprint invoices"},
                new String[]{"SALE_DISCOUNT_APPROVE", "Approve discounts above seller limit"},
                new String[]{"SALE_VOID", "Cancel or void invoices"},
                new String[]{"RETURN_CREATE", "Create sales returns"},
                new String[]{"RETURN_APPROVE", "Approve sales returns"},
                new String[]{"REPORT_VIEW", "View reports and dashboards"},
                new String[]{"REPORT_EXPORT", "Export reports"},
                new String[]{"AUDIT_VIEW", "View audit logs"}
        );
        for (String[] p : perms) {
            jdbc.update("INSERT IGNORE INTO permissions (permission_code, description) VALUES (?, ?)", p[0], p[1]);
        }

        // Ensure ADMIN has all permissions
        jdbc.update(
                """
                INSERT IGNORE INTO role_permissions (role_id, permission_id)
                SELECT r.id, p.id FROM roles r CROSS JOIN permissions p WHERE r.role_code = 'ADMIN'
                """
        );

        // Seed SELLER default permissions if none set yet
        Integer sellerPermCount = jdbc.queryForObject(
                """
                SELECT COUNT(*) FROM role_permissions rp
                JOIN roles r ON r.id = rp.role_id
                WHERE r.role_code = 'SELLER'
                """,
                Integer.class
        );
        if (sellerPermCount == null || sellerPermCount == 0) {
            jdbc.update(
                    """
                    INSERT IGNORE INTO role_permissions (role_id, permission_id)
                    SELECT r.id, p.id FROM roles r JOIN permissions p
                      ON p.permission_code IN ('PRODUCT_VIEW','PRODUCT_MANAGE','CUSTOMER_MANAGE','SALE_CREATE','SALE_VIEW','RETURN_CREATE')
                    WHERE r.role_code = 'SELLER'
                    """
            );
        }

        // Seed standard hardware categories if empty so Product creation has ready categories
        Integer catCount = jdbc.queryForObject("SELECT COUNT(*) FROM categories", Integer.class);
        if (catCount == null || catCount == 0) {
            for (String catName : List.of(
                    "Hand Tools",
                    "Power Tools",
                    "Fasteners & Screws",
                    "Plumbing & Pipes",
                    "Electrical & Wiring",
                    "Paints & Adhesives",
                    "Locks & Door Hardware",
                    "Safety & PPE",
                    "Cement & Building Materials",
                    "General Hardware"
            )) {
                jdbc.update("INSERT INTO categories (name, parent_id, active) VALUES (?, NULL, TRUE)", catName);
            }
        }

        // Default location, shop_settings, sequences, units if empty
        Integer locCount = jdbc.queryForObject("SELECT COUNT(*) FROM stock_locations", Integer.class);
        if (locCount == null || locCount == 0) {
            jdbc.update("INSERT IGNORE INTO stock_locations (code, name, active) VALUES ('MAIN', 'Main Shop', TRUE)");
        }

        Integer shopCount = jdbc.queryForObject("SELECT COUNT(*) FROM shop_settings", Integer.class);
        if (shopCount == null || shopCount == 0) {
            jdbc.update(
                    "INSERT INTO shop_settings (shop_name, invoice_prefix, print_format) VALUES ('My Hardware Shop', 'INV', 'THERMAL_80')"
            );
        }

        String fy = currentFinancialYear();
        for (String docType : List.of("SALES_INVOICE", "PURCHASE", "SALES_RETURN", "PURCHASE_RETURN", "STOCK_ADJUSTMENT")) {
            jdbc.update(
                    "INSERT IGNORE INTO invoice_sequences (document_type, financial_year, last_number) VALUES (?, ?, 0)",
                    docType, fy
            );
        }

        // Seed initial Admin and Seller users if missing
        Long adminRoleId = jdbc.queryForObject("SELECT id FROM roles WHERE role_code = 'ADMIN'", Long.class);
        Long sellerRoleId = jdbc.queryForObject("SELECT id FROM roles WHERE role_code = 'SELLER'", Long.class);

        Integer adminUsers = jdbc.queryForObject(
                "SELECT COUNT(*) FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE r.role_code = 'ADMIN'",
                Integer.class
        );
        if ((adminUsers == null || adminUsers == 0)
                && jdbc.queryForList("SELECT id FROM users WHERE username = 'admin'").isEmpty()) {
            long adminId = db.insertAndGetId(
                    "INSERT INTO users (username, password_hash, full_name, active) VALUES (?, ?, ?, TRUE)",
                    "admin", authService.hashPassword(defaultAdminPassword), "Shop Administrator"
            );
            jdbc.update("INSERT IGNORE INTO user_roles (user_id, role_id) VALUES (?, ?)", adminId, adminRoleId);
            auditService.log(adminId, "SEED_ADMIN_USER", "USER", adminId, Map.of("username", "admin"));
        }

        Integer sellerUsers = jdbc.queryForObject(
                "SELECT COUNT(*) FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE r.role_code = 'SELLER'",
                Integer.class
        );
        if ((sellerUsers == null || sellerUsers == 0)
                && jdbc.queryForList("SELECT id FROM users WHERE username = 'seller'").isEmpty()) {
            long sellerId = db.insertAndGetId(
                    "INSERT INTO users (username, password_hash, full_name, active) VALUES (?, ?, ?, TRUE)",
                    "seller", authService.hashPassword(defaultSellerPassword), "Counter Seller"
            );
            jdbc.update("INSERT IGNORE INTO user_roles (user_id, role_id) VALUES (?, ?)", sellerId, sellerRoleId);
            auditService.log(sellerId, "SEED_SELLER_USER", "USER", sellerId, Map.of("username", "seller"));
        }
    }

    public String currentFinancialYear() {
        LocalDate now = LocalDate.now(ZoneOffset.UTC);
        int year = now.getYear();
        int month = now.getMonthValue();
        int startYear = month >= 4 ? year : year - 1;
        int endShort = (startYear + 1) % 100;
        return String.format("%d-%02d", startYear, endShort);
    }

    @Transactional
    public String nextDocumentNumber(String documentType, String prefix) {
        String fy = currentFinancialYear();
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT id, last_number FROM invoice_sequences WHERE document_type = ? AND financial_year = ? FOR UPDATE",
                documentType, fy
        );
        long next;
        if (rows.isEmpty()) {
            next = 1L;
            jdbc.update(
                    "INSERT INTO invoice_sequences (document_type, financial_year, last_number) VALUES (?, ?, ?)",
                    documentType, fy, next
            );
        } else {
            next = DbHelper.asLong(rows.get(0).get("last_number")) + 1L;
            jdbc.update(
                    "UPDATE invoice_sequences SET last_number = ? WHERE id = ?",
                    next, DbHelper.asLong(rows.get(0).get("id"))
            );
        }
        String cleanPrefix = (prefix != null && !prefix.isBlank()) ? prefix.trim() : "DOC";
        return String.format("%s-%04d", cleanPrefix, next);
    }
}
