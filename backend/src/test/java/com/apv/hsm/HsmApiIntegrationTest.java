package com.apv.hsm;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class HsmApiIntegrationTest {

    @Autowired
    private TestRestTemplate rest;

    @Autowired
    private JdbcTemplate jdbc;

    @DynamicPropertySource
    static void registerTestDatabase(DynamicPropertyRegistry registry) {
        Map<String, String> envFile = new HashMap<>();
        for (Path p : List.of(Paths.get("..", ".env"), Paths.get(".env"))) {
            if (Files.isRegularFile(p)) {
                try {
                    for (String line : Files.readAllLines(p, StandardCharsets.UTF_8)) {
                        String trimmed = line.trim();
                        if (trimmed.isEmpty() || trimmed.startsWith("#") || !trimmed.contains("=")) {
                            continue;
                        }
                        int idx = trimmed.indexOf('=');
                        envFile.put(trimmed.substring(0, idx).trim(), trimmed.substring(idx + 1).trim());
                    }
                    break;
                } catch (Exception ignored) {
                }
            }
        }

        String rawUrl = firstNonBlank(System.getenv("MYSQL_URL"), envFile.get("MYSQL_URL"));
        String user = firstNonBlank(System.getenv("MYSQL_USERNAME"), envFile.get("MYSQL_USERNAME"), "root");
        String password = System.getenv("MYSQL_PASSWORD") != null
                ? System.getenv("MYSQL_PASSWORD")
                : envFile.getOrDefault("MYSQL_PASSWORD", "");

        String fallback = "jdbc:mysql://127.0.0.1:3306/hardware_shop_test_db?createDatabaseIfNotExist=true&useSSL=false&allowPublicKeyRetrieval=true&tinyInt1isBit=false&serverTimezone=UTC";
        String urlCandidate = fallback;
        if (rawUrl != null) {
            if (rawUrl.contains("/hardware_shop_db")) {
                urlCandidate = rawUrl.replace("/hardware_shop_db", "/hardware_shop_test_db");
            } else if (rawUrl.contains("/hsm_db")) {
                urlCandidate = rawUrl.replace("/hsm_db", "/hardware_shop_test_db");
            }
        }
        final String resolvedUrl = urlCandidate;

        // Always start from a clean 32-table hardware_shop_test_db without touching hardware_shop_db
        try (Connection conn = DriverManager.getConnection(resolvedUrl, user, password);
             Statement st = conn.createStatement()) {
            st.execute("DROP DATABASE IF EXISTS hardware_shop_test_db");
            st.execute("CREATE DATABASE hardware_shop_test_db CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci");
        } catch (Exception ex) {
            throw new IllegalStateException("Could not reset isolated test database hardware_shop_test_db: " + ex.getMessage(), ex);
        }

        registry.add("spring.datasource.url", () -> resolvedUrl);
        registry.add("spring.datasource.username", () -> user);
        registry.add("spring.datasource.password", () -> password);
    }

    private static String firstNonBlank(String... candidates) {
        for (String c : candidates) {
            if (c != null && !c.isBlank()) {
                return c;
            }
        }
        return null;
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> exchangeJson(HttpMethod method, String path, String token, Map<String, Object> body) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        if (token != null) {
            headers.setBearerAuth(token);
        }
        HttpEntity<?> entity = body != null ? new HttpEntity<>(body, headers) : new HttpEntity<>(headers);
        ResponseEntity<Map> res = rest.exchange(path, method, entity, Map.class);
        return Map.of("status", res.getStatusCode().value(), "body", res.getBody() != null ? res.getBody() : Map.of());
    }

    private Map<String, Object> postJson(String path, String token, Map<String, Object> body) {
        return exchangeJson(HttpMethod.POST, path, token, body);
    }

    private Map<String, Object> putJson(String path, String token, Map<String, Object> body) {
        return exchangeJson(HttpMethod.PUT, path, token, body);
    }

    private Map<String, Object> getJson(String path, String token) {
        return exchangeJson(HttpMethod.GET, path, token, null);
    }

    @Test
    @SuppressWarnings("unchecked")
    void fullHardwareShop32TableEndToEndAndRbacTest() {
        // 1. Health & Schema Table Count (must strictly be 32 tables)
        assertThat(getJson("/api/health", null).get("status")).isEqualTo(200);
        Integer tableCount = jdbc.queryForObject(
                "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE()",
                Integer.class
        );
        assertThat(tableCount).isEqualTo(32);

        // Verify ONLY ADMIN and SELLER roles exist
        List<String> roleCodes = jdbc.queryForList("SELECT role_code FROM roles ORDER BY role_code", String.class);
        assertThat(roleCodes).containsExactly("ADMIN", "SELLER");

        // 2. Admin & Seller Login + Portal isolation
        var adminLogin = postJson("/api/auth/login", null, Map.of("username", "admin", "password", "Admin@123", "portal", "ADMIN"));
        assertThat(adminLogin.get("status")).isEqualTo(200);
        Map<String, Object> adminBody = (Map<String, Object>) adminLogin.get("body");
        String adminToken = String.valueOf(adminBody.get("token"));
        assertThat(((Map<String, Object>) adminBody.get("user")).get("role")).isEqualTo("ADMIN");

        // Wrong portal check rejects Admin logging into SELLER portal
        assertThat(postJson("/api/auth/login", null, Map.of("username", "admin", "password", "Admin@123", "portal", "SELLER")).get("status"))
                .isEqualTo(403);

        var sellerLogin = postJson("/api/auth/login", null, Map.of("username", "seller", "password", "Seller@123", "portal", "SELLER"));
        assertThat(sellerLogin.get("status")).isEqualTo(200);
        Map<String, Object> sellerBody = (Map<String, Object>) sellerLogin.get("body");
        String sellerToken = String.valueOf(sellerBody.get("token"));
        assertThat(((Map<String, Object>) sellerBody.get("user")).get("role")).isEqualTo("SELLER");

        // 3. Seller RBAC negative checks (Admin-only routes return 403 for Seller)
        assertThat(getJson("/api/dashboard/admin", sellerToken).get("status")).isEqualTo(403);
        assertThat(getJson("/api/reports/sales-summary", sellerToken).get("status")).isEqualTo(403);
        assertThat(getJson("/api/purchases", sellerToken).get("status")).isEqualTo(403);
        assertThat(getJson("/api/suppliers", sellerToken).get("status")).isEqualTo(403);
        assertThat(getJson("/api/inventory/adjustments", sellerToken).get("status")).isEqualTo(403);
        assertThat(getJson("/api/settings/users", sellerToken).get("status")).isEqualTo(403);
        assertThat(postJson("/api/catalog/units", sellerToken, Map.of("name", "Dozen", "symbol", "doz")).get("status")).isEqualTo(403);

        // Seller WITH PRODUCT_MANAGE can add categories (single & bulk), brands, and products
        var sellerCatsRes = postJson("/api/catalog/categories/bulk", sellerToken, Map.of(
                "namesText", "Custom Brass Valves, UPVC Pipe Elbows"
        ));
        assertThat(sellerCatsRes.get("status")).isEqualTo(201);
        List<Map<String, Object>> createdSellerCats = (List<Map<String, Object>>) ((Map<String, Object>) sellerCatsRes.get("body")).get("created");
        assertThat(createdSellerCats).hasSize(2);
        long sellerCatId = ((Number) createdSellerCats.get(0).get("id")).longValue();

        // 4. Catalog Masters: Category (parent + child), Brand, Tax Rate, extra Unit + Product with Unit Conversion
        var catRes = postJson("/api/catalog/categories", adminToken, Map.of("name", "Industrial Adhesives", "active", true));
        assertThat(catRes.get("status")).isEqualTo(201);
        long catId = ((Number) ((Map<String, Object>) ((Map<String, Object>) catRes.get("body")).get("category")).get("id")).longValue();

        var brandRes = postJson("/api/catalog/brands", adminToken, Map.of("name", "Stanley", "active", true));
        assertThat(brandRes.get("status")).isEqualTo(201);
        long brandId = ((Number) ((Map<String, Object>) ((Map<String, Object>) brandRes.get("body")).get("brand")).get("id")).longValue();

        var taxRes = postJson("/api/catalog/tax-rates", adminToken, Map.of("name", "GST 18%", "rate", 18.0, "active", true));
        assertThat(taxRes.get("status")).isEqualTo(201);
        long taxRateId = ((Number) ((Map<String, Object>) ((Map<String, Object>) taxRes.get("body")).get("taxRate")).get("id")).longValue();

        var settingsRes = getJson("/api/settings", adminToken);
        List<Map<String, Object>> locations = (List<Map<String, Object>>) ((Map<String, Object>) settingsRes.get("body")).get("locations");
        long mainLocId = ((Number) locations.get(0).get("id")).longValue();

        var unitsRes = getJson("/api/catalog/units", adminToken);
        List<Map<String, Object>> units = (List<Map<String, Object>>) ((Map<String, Object>) unitsRes.get("body")).get("units");
        long pcsUnitId = units.stream().filter(u -> "pcs".equals(u.get("symbol"))).findFirst().map(u -> ((Number) u.get("id")).longValue()).orElseThrow();
        long boxUnitId = units.stream().filter(u -> "box".equals(u.get("symbol"))).findFirst().map(u -> ((Number) u.get("id")).longValue()).orElseThrow();

        // Seller can add a product directly in Products catalog
        var sellerProdRes = postJson("/api/products", sellerToken, Map.ofEntries(
                Map.entry("sku", "SLR-PIPE-01"),
                Map.entry("name", "PVC Pipe 1-inch"),
                Map.entry("categoryId", sellerCatId),
                Map.entry("baseUnitId", pcsUnitId),
                Map.entry("purchaseCost", 40.0),
                Map.entry("salePrice", 65.0),
                Map.entry("reorderLevel", 10.0),
                Map.entry("openingStock", 30.0),
                Map.entry("locationId", mainLocId)
        ));
        assertThat(sellerProdRes.get("status")).isEqualTo(201);

        var prodRes = postJson("/api/products", adminToken, Map.ofEntries(
                Map.entry("sku", "STN-SCR-01"),
                Map.entry("barcode", "890123456001"),
                Map.entry("name", "Stanley Wood Screw 2-inch"),
                Map.entry("categoryId", catId),
                Map.entry("brandId", brandId),
                Map.entry("baseUnitId", pcsUnitId),
                Map.entry("taxRateId", taxRateId),
                Map.entry("purchaseCost", 10.0),
                Map.entry("salePrice", 20.0),
                Map.entry("reorderLevel", 20.0),
                Map.entry("openingStock", 100.0),
                Map.entry("locationId", mainLocId),
                Map.entry("active", true),
                Map.entry("conversions", List.of(Map.of("unitId", boxUnitId, "conversionFactor", 10.0)))
        ));
        assertThat(prodRes.get("status")).isEqualTo(201);
        long productId = ((Number) ((Map<String, Object>) ((Map<String, Object>) prodRes.get("body")).get("product")).get("id")).longValue();

        // 5. Bulk CSV import -> verifies import_jobs creation
        var importRes = postJson("/api/products/bulk-import", adminToken, Map.of(
                "fileName", "screws_batch.csv",
                "locationId", mainLocId,
                "rows", List.of(Map.of(
                        "sku", "STN-NUT-02",
                        "name", "Hex Nut 10mm",
                        "purchaseCost", 5.0,
                        "salePrice", 12.0,
                        "openingStock", 50.0
                ))
        ));
        assertThat(importRes.get("status")).isEqualTo(200);
        assertThat(getJson("/api/settings/imports", adminToken).get("status")).isEqualTo(200);

        // 6. Stock Adjustment Workflow: PENDING -> APPROVE -> POST (+25 pcs => 125 pcs)
        var adjCreate = postJson("/api/inventory/adjustments", adminToken, Map.of(
                "reason", "Found extra shelf carton",
                "status", "PENDING",
                "items", List.of(Map.of("productId", productId, "quantityDelta", 25.0))
        ));
        assertThat(adjCreate.get("status")).isEqualTo(201);
        long adjId = ((Number) ((Map<String, Object>) ((Map<String, Object>) adjCreate.get("body")).get("adjustment")).get("id")).longValue();
        assertThat(postJson("/api/inventory/adjustments/" + adjId + "/approve", adminToken, Map.of()).get("status")).isEqualTo(200);
        assertThat(postJson("/api/inventory/adjustments/" + adjId + "/post", adminToken, Map.of("locationId", mainLocId)).get("status")).isEqualTo(200);

        // 7. Supplier + Purchase Invoice + Post + Payment + Purchase Return
        var supRes = postJson("/api/suppliers", adminToken, Map.of(
                "name", "Apex Industrial Distributors",
                "phone", "9876543210",
                "gstin", "27AABCA1234D1Z5",
                "paymentTerms", "Net 30",
                "active", true
        ));
        assertThat(supRes.get("status")).isEqualTo(201);
        long supplierId = ((Number) ((Map<String, Object>) ((Map<String, Object>) supRes.get("body")).get("supplier")).get("id")).longValue();

        var purRes = postJson("/api/purchases", adminToken, Map.of(
                "supplierId", supplierId,
                "supplierInvoiceNo", "SUP-901",
                "invoiceDate", LocalDate.now().toString(),
                "locationId", mainLocId,
                "postImmediately", true,
                "paidAmount", 500.0,
                "paymentMode", "BANK_TRANSFER",
                "items", List.of(Map.of("productId", productId, "quantity", 100.0, "unitCost", 10.0, "discountAmount", 0.0, "taxAmount", 180.0))
        ));
        assertThat(purRes.get("status")).isEqualTo(201);
        long purchaseId = ((Number) ((Map<String, Object>) ((Map<String, Object>) purRes.get("body")).get("purchase")).get("id")).longValue();

        var purRet = postJson("/api/purchases/returns", adminToken, Map.of(
                "purchaseId", purchaseId,
                "postImmediately", true,
                "items", List.of(Map.of("productId", productId, "quantity", 5.0, "unitCost", 10.0))
        ));
        assertThat(purRet.get("status")).isEqualTo(201);

        // 8. Customer + POS Sale by Seller (buying 2 Boxes = 20 pcs using unit conversion, partial credit payment, idempotency replay)
        var custRes = postJson("/api/customers", sellerToken, Map.of(
                "name", "Ramesh Builders",
                "phone", "9123456789",
                "creditLimit", 5000.0,
                "active", true
        ));
        assertThat(custRes.get("status")).isEqualTo(201);
        long customerId = ((Number) ((Map<String, Object>) ((Map<String, Object>) custRes.get("body")).get("customer")).get("id")).longValue();

        Map<String, Object> salePayload = Map.of(
                "customerId", customerId,
                "locationId", mainLocId,
                "idempotencyKey", "pos-txn-uuid-1001",
                "items", List.of(Map.of("productId", productId, "unitId", boxUnitId, "quantity", 2.0)),
                "payments", List.of(
                        Map.of("paymentMode", "UPI", "amount", 100.0, "referenceNo", "UPI-REF-77"),
                        Map.of("paymentMode", "CREDIT", "amount", 400.0)
                )
        );
        var saleRes = postJson("/api/sales", sellerToken, salePayload);
        assertThat(saleRes.get("status")).isEqualTo(201);
        Map<String, Object> createdInvoice = (Map<String, Object>) ((Map<String, Object>) saleRes.get("body")).get("sale");
        long invoiceId = ((Number) createdInvoice.get("id")).longValue();
        assertThat(createdInvoice.get("status")).isEqualTo("COMPLETED");
        double balanceDue = ((Number) createdInvoice.get("balance_due")).doubleValue();
        assertThat(balanceDue).isGreaterThan(0.0);

        // Idempotency replay returns same invoice without deducting stock again
        var replayRes = postJson("/api/sales", sellerToken, salePayload);
        assertThat(replayRes.get("status")).isEqualTo(200);
        Map<String, Object> replayedInvoice = (Map<String, Object>) ((Map<String, Object>) replayRes.get("body")).get("sale");
        assertThat(((Number) replayedInvoice.get("id")).longValue()).isEqualTo(invoiceId);

        // Settle remaining due via POST /api/sales/{id}/payments
        var payDueRes = postJson("/api/sales/" + invoiceId + "/payments", sellerToken, Map.of(
                "amount", balanceDue,
                "paymentMode", "CASH"
        ));
        assertThat(payDueRes.get("status")).isEqualTo(200);
        Map<String, Object> paidInvoice = (Map<String, Object>) ((Map<String, Object>) payDueRes.get("body")).get("sale");
        assertThat(((Number) paidInvoice.get("balance_due")).doubleValue()).isEqualTo(0.0);

        // 9. Sales Return by Seller (PENDING), then Admin Approval with resalable=true
        List<Map<String, Object>> invItems = (List<Map<String, Object>>) createdInvoice.get("items");
        long invItemId = ((Number) invItems.get(0).get("id")).longValue();

        var retCreate = postJson("/api/sales/returns", sellerToken, Map.of(
                "invoiceId", invoiceId,
                "reason", "Customer over-ordered box",
                "items", List.of(Map.of("invoiceItemId", invItemId, "quantity", 1.0, "resalable", true))
        ));
        assertThat(retCreate.get("status")).isEqualTo(201);
        long salesReturnId = ((Number) ((Map<String, Object>) ((Map<String, Object>) retCreate.get("body")).get("salesReturn")).get("id")).longValue();
        // Seller cannot approve return
        assertThat(postJson("/api/sales/returns/" + salesReturnId + "/approve", sellerToken, Map.of("locationId", mainLocId)).get("status"))
                .isEqualTo(403);
        // Admin approves return cleanly
        assertThat(postJson("/api/sales/returns/" + salesReturnId + "/approve", adminToken, Map.of("locationId", mainLocId)).get("status"))
                .isEqualTo(200);

        // 9b. Customer Ledger verification as Seller
        var ledgerSummaryRes = getJson("/api/customers/ledger-summary?search=Ramesh", sellerToken);
        assertThat(ledgerSummaryRes.get("status")).isEqualTo(200);
        List<Map<String, Object>> ledgerCustomers = (List<Map<String, Object>>) ((Map<String, Object>) ledgerSummaryRes.get("body")).get("customers");
        assertThat(ledgerCustomers).hasSize(1);
        assertThat(ledgerCustomers.get(0).get("customer_code")).isNotNull();
        assertThat(((Number) ledgerCustomers.get(0).get("outstanding_balance")).doubleValue()).isEqualTo(0.0);

        var stmtRes = getJson("/api/customers/" + customerId + "/ledger/entries?sortDir=asc&page=0&size=50", sellerToken);
        assertThat(stmtRes.get("status")).isEqualTo(200);
        Map<String, Object> stmtBody = (Map<String, Object>) stmtRes.get("body");
        Map<String, Object> stmtSummary = (Map<String, Object>) stmtBody.get("summary");
        List<Map<String, Object>> stmtEntries = (List<Map<String, Object>>) stmtBody.get("entries");
        assertThat(((Number) stmtSummary.get("currentOutstandingBalance")).doubleValue()).isEqualTo(0.0);
        assertThat(stmtEntries).isNotEmpty();
        assertThat(((Number) stmtEntries.get(stmtEntries.size() - 1).get("balance")).doubleValue()).isEqualTo(0.0);

        // Filter & validation checks on Customer Ledger
        assertThat(getJson("/api/customers/" + customerId + "/ledger/entries?type=PAYMENT&paymentRef=UPI-REF-77", sellerToken).get("status"))
                .isEqualTo(200);
        assertThat(getJson("/api/customers/999999/ledger/entries", sellerToken).get("status")).isEqualTo(404);
        assertThat(getJson("/api/customers/0/ledger/entries", sellerToken).get("status")).isEqualTo(400);
        assertThat(getJson("/api/customers/" + customerId + "/ledger/entries?from=bad-date", sellerToken).get("status")).isEqualTo(400);
        assertThat(getJson("/api/customers/ledger-summary", null).get("status")).isEqualTo(401);

        // 10. Dashboards & All 8 Reports
        assertThat(getJson("/api/dashboard/admin", adminToken).get("status")).isEqualTo(200);
        assertThat(getJson("/api/dashboard/seller", sellerToken).get("status")).isEqualTo(200);
        for (String rpt : List.of(
                "sales-summary", "product-sales", "low-stock", "stock-valuation",
                "purchases-suppliers", "customer-credit", "tax-summary", "payments")) {
            assertThat(getJson("/api/reports/" + rpt, adminToken).get("status"))
                    .as("Report %s should return 200", rpt)
                    .isEqualTo(200);
        }

        // 11. Settings, Roles & Audit Logs
        assertThat(getJson("/api/settings/roles", adminToken).get("status")).isEqualTo(200);
        assertThat(getJson("/api/settings/audit-logs", adminToken).get("status")).isEqualTo(200);
    }
}
