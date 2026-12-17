package com.apv.hsm.service;

import com.apv.hsm.exception.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Timestamp;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.*;

@Service
public class CustomerLedgerService {

    private static final Set<String> VALID_TYPES = Set.of("ALL", "SALE", "PAYMENT", "RETURN", "ADJUSTMENT");

    private final JdbcTemplate jdbc;

    public CustomerLedgerService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Map<String, Object> listCustomerSummary(String search) {
        String q = search != null ? search.trim() : "";

        String sql = """
                SELECT c.*,
                       CONCAT('CUST-', LPAD(c.id, 4, '0')) AS customer_code,
                       COALESCE((
                           SELECT SUM(si.grand_total)
                           FROM sales_invoices si
                           WHERE si.customer_id = c.id AND si.status <> 'CANCELLED'
                       ), 0) AS total_purchases,
                       COALESCE((
                           SELECT SUM(sp.amount)
                           FROM sales_payments sp
                           JOIN sales_invoices si ON si.id = sp.invoice_id
                           WHERE si.customer_id = c.id
                             AND si.status <> 'CANCELLED'
                             AND sp.payment_mode != 'CREDIT'
                       ), 0) AS total_payments,
                       COALESCE((
                           SELECT SUM(sr.total_amount)
                           FROM sales_returns sr
                           JOIN sales_invoices si ON si.id = sr.original_invoice_id
                           WHERE si.customer_id = c.id
                             AND si.status <> 'CANCELLED'
                             AND sr.status = 'APPROVED'
                       ), 0) AS total_returns,
                       COALESCE((
                           SELECT SUM(si.balance_due)
                           FROM sales_invoices si
                           WHERE si.customer_id = c.id AND si.status IN ('COMPLETED', 'PARTIALLY_RETURNED')
                       ), 0) AS outstanding_balance,
                       COALESCE((
                           SELECT COUNT(*)
                           FROM sales_invoices si
                           WHERE si.customer_id = c.id AND si.status <> 'CANCELLED'
                       ), 0) AS invoice_count,
                       (
                           SELECT MAX(ts) FROM (
                               SELECT si.invoice_date AS ts
                               FROM sales_invoices si
                               WHERE si.customer_id = c.id
                               UNION ALL
                               SELECT sp.paid_at AS ts
                               FROM sales_payments sp
                               JOIN sales_invoices si ON si.id = sp.invoice_id
                               WHERE si.customer_id = c.id AND sp.payment_mode != 'CREDIT'
                               UNION ALL
                               SELECT sr.created_at AS ts
                               FROM sales_returns sr
                               JOIN sales_invoices si ON si.id = sr.original_invoice_id
                               WHERE si.customer_id = c.id AND sr.status = 'APPROVED'
                           ) AS activity
                       ) AS last_transaction_date
                FROM customers c
                %s
                ORDER BY outstanding_balance DESC, c.active DESC, c.name ASC
                """;

        List<Map<String, Object>> rows;
        if (!q.isEmpty()) {
            String like = "%" + q + "%";
            String normalizedId = q.toUpperCase().replace("CUST-", "").replaceFirst("^0+(?!$)", "");
            Long exactId = null;
            if (normalizedId.matches("\\d+")) {
                try {
                    exactId = Long.parseLong(normalizedId);
                } catch (NumberFormatException ignored) {
                    exactId = null;
                }
            }
            String whereClause = """
                    WHERE (
                        c.name LIKE ?
                        OR COALESCE(c.phone, '') LIKE ?
                        OR COALESCE(c.gstin, '') LIKE ?
                        OR CONCAT('CUST-', LPAD(c.id, 4, '0')) LIKE ?
                        OR (? IS NOT NULL AND c.id = ?)
                    )
                    """;
            rows = jdbc.queryForList(sql.formatted(whereClause), like, like, like, like, exactId, exactId);
        } else {
            rows = jdbc.queryForList(sql.formatted(""));
        }

        BigDecimal totalPurchases = BigDecimal.ZERO;
        BigDecimal totalPayments = BigDecimal.ZERO;
        BigDecimal totalReturns = BigDecimal.ZERO;
        BigDecimal totalOutstanding = BigDecimal.ZERO;
        int customersWithDue = 0;
        int settledCustomers = 0;

        for (Map<String, Object> row : rows) {
            BigDecimal pur = bd(row.get("total_purchases"));
            BigDecimal pay = bd(row.get("total_payments"));
            BigDecimal ret = bd(row.get("total_returns"));
            BigDecimal out = bd(row.get("outstanding_balance"));

            row.put("total_purchases", pur.doubleValue());
            row.put("total_payments", pay.doubleValue());
            row.put("total_returns", ret.doubleValue());
            row.put("outstanding_balance", out.doubleValue());

            totalPurchases = totalPurchases.add(pur);
            totalPayments = totalPayments.add(pay);
            totalReturns = totalReturns.add(ret);
            totalOutstanding = totalOutstanding.add(out);

            if (out.compareTo(new BigDecimal("0.005")) > 0) {
                customersWithDue++;
                row.put("balance_status", "DUE_PENDING");
            } else {
                settledCustomers++;
                row.put("balance_status", "SETTLED");
            }
        }

        Map<String, Object> totals = new LinkedHashMap<>();
        totals.put("customerCount", rows.size());
        totals.put("customersWithDue", customersWithDue);
        totals.put("settledCustomers", settledCustomers);
        totals.put("totalPurchases", round(totalPurchases).doubleValue());
        totals.put("totalPayments", round(totalPayments).doubleValue());
        totals.put("totalReturns", round(totalReturns).doubleValue());
        totals.put("totalOutstanding", round(totalOutstanding).doubleValue());

        return Map.of("customers", rows, "totals", totals);
    }

    public Map<String, Object> getCustomerStatement(
            long customerId,
            String fromStr,
            String toStr,
            String typeStr,
            String invoiceNoQuery,
            String paymentRefQuery,
            String sortDir,
            int page,
            int size
    ) {
        if (customerId <= 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Customer ID must be a positive number");
        }

        List<Map<String, Object>> customerRows = jdbc.queryForList(
                """
                SELECT c.*,
                       CONCAT('CUST-', LPAD(c.id, 4, '0')) AS customer_code,
                       COALESCE((
                           SELECT SUM(si.balance_due)
                           FROM sales_invoices si
                           WHERE si.customer_id = c.id AND si.status IN ('COMPLETED', 'PARTIALLY_RETURNED')
                       ), 0) AS outstanding_balance
                FROM customers c
                WHERE c.id = ?
                """,
                customerId
        );
        if (customerRows.isEmpty()) {
            throw new ApiException(HttpStatus.NOT_FOUND, "Customer not found");
        }
        Map<String, Object> customer = new LinkedHashMap<>(customerRows.get(0));
        BigDecimal currentOutstanding = round(bd(customer.get("outstanding_balance")));
        customer.put("outstanding_balance", currentOutstanding.doubleValue());

        LocalDate fromDate = parseOptionalDate(fromStr, "from");
        LocalDate toDate = parseOptionalDate(toStr, "to");
        if (fromDate != null && toDate != null && fromDate.isAfter(toDate)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "'from' date cannot be after 'to' date");
        }

        String normalizedType = typeStr != null && !typeStr.isBlank() ? typeStr.trim().toUpperCase() : "ALL";
        if (!VALID_TYPES.contains(normalizedType)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Unsupported transaction type filter: " + typeStr);
        }

        String normalizedSortDir = "asc".equalsIgnoreCase(sortDir) ? "asc" : "desc";
        int safePage = Math.max(0, page);
        int safeSize = Math.max(1, Math.min(size, 1000));
        String invFilter = invoiceNoQuery != null ? invoiceNoQuery.trim().toLowerCase() : "";
        String payFilter = paymentRefQuery != null ? paymentRefQuery.trim().toLowerCase() : "";

        // Fetch authoritative customer accounting records
        List<Map<String, Object>> invoices = jdbc.queryForList(
                """
                SELECT si.*,
                       u.full_name AS created_by_name,
                       (SELECT COUNT(*) FROM sales_invoice_items sii WHERE sii.invoice_id = si.id) AS item_count
                FROM sales_invoices si
                JOIN users u ON u.id = si.created_by
                WHERE si.customer_id = ?
                ORDER BY si.invoice_date ASC, si.id ASC
                """,
                customerId
        );

        List<Map<String, Object>> payments = jdbc.queryForList(
                """
                SELECT sp.*, si.invoice_no, si.status AS invoice_status
                FROM sales_payments sp
                JOIN sales_invoices si ON si.id = sp.invoice_id
                WHERE si.customer_id = ? AND sp.payment_mode != 'CREDIT'
                ORDER BY sp.paid_at ASC, sp.id ASC
                """,
                customerId
        );

        List<Map<String, Object>> returns = jdbc.queryForList(
                """
                SELECT sr.*, si.invoice_no, si.status AS invoice_status
                FROM sales_returns sr
                JOIN sales_invoices si ON si.id = sr.original_invoice_id
                WHERE si.customer_id = ?
                ORDER BY sr.created_at ASC, sr.id ASC
                """,
                customerId
        );

        Map<Long, BigDecimal> paidSumByInvoice = new HashMap<>();
        for (Map<String, Object> sp : payments) {
            long invId = DbHelper.asLong(sp.get("invoice_id"));
            paidSumByInvoice.merge(invId, round(bd(sp.get("amount"))), BigDecimal::add);
        }

        Map<Long, BigDecimal> approvedReturnSumByInvoice = new HashMap<>();
        Map<Long, Map<String, Object>> lastApprovedReturnByInvoice = new HashMap<>();
        int pendingReturnsCount = 0;
        BigDecimal pendingReturnsAmount = BigDecimal.ZERO;

        for (Map<String, Object> sr : returns) {
            String st = String.valueOf(sr.get("status"));
            if ("APPROVED".equalsIgnoreCase(st)) {
                long invId = DbHelper.asLong(sr.get("original_invoice_id"));
                approvedReturnSumByInvoice.merge(invId, round(bd(sr.get("total_amount"))), BigDecimal::add);
                lastApprovedReturnByInvoice.put(invId, sr);
            } else if ("PENDING".equalsIgnoreCase(st)) {
                pendingReturnsCount++;
                pendingReturnsAmount = pendingReturnsAmount.add(round(bd(sr.get("total_amount"))));
            }
        }

        List<RawEntry> timeline = new ArrayList<>();
        BigDecimal allTimePurchases = BigDecimal.ZERO;
        BigDecimal allTimePayments = BigDecimal.ZERO;
        BigDecimal allTimeReturns = BigDecimal.ZERO;

        for (Map<String, Object> si : invoices) {
            long invId = DbHelper.asLong(si.get("id"));
            String invNo = DbHelper.asString(si.get("invoice_no"), "INV-" + invId);
            String invStatus = DbHelper.asString(si.get("status"), "COMPLETED");
            int itemCount = DbHelper.asInt(si.get("item_count"));
            BigDecimal grandTotal = round(bd(si.get("grand_total")));
            BigDecimal balanceDue = round(bd(si.get("balance_due")));
            LocalDateTime invTs = toLocalDateTime(si.get("invoice_date"));
            LocalDateTime invUpdatedTs = toLocalDateTime(si.get("updated_at"));
            if (invUpdatedTs == null) invUpdatedTs = invTs;

            if (!"CANCELLED".equalsIgnoreCase(invStatus)) {
                allTimePurchases = allTimePurchases.add(grandTotal);
            }

            String desc = "Sales Invoice " + invNo
                    + " (" + itemCount + (itemCount == 1 ? " item" : " items") + ")"
                    + ("CANCELLED".equalsIgnoreCase(invStatus) ? " [Cancelled / Void]"
                    : "PARTIALLY_RETURNED".equalsIgnoreCase(invStatus) ? " [Partial Return]"
                    : "RETURNED".equalsIgnoreCase(invStatus) ? " [Returned]" : "");

            timeline.add(new RawEntry(
                    "SALE-" + invId,
                    "SALE",
                    1,
                    invTs,
                    invId,
                    invNo,
                    invId,
                    invNo,
                    invStatus,
                    null,
                    null,
                    null,
                    null,
                    desc,
                    grandTotal,
                    BigDecimal.ZERO
            ));

            BigDecimal paidForInv = paidSumByInvoice.getOrDefault(invId, BigDecimal.ZERO);
            BigDecimal retSum = approvedReturnSumByInvoice.getOrDefault(invId, BigDecimal.ZERO);

            if (!"CANCELLED".equalsIgnoreCase(invStatus)) {
                allTimePayments = allTimePayments.add(paidForInv);
                allTimeReturns = allTimeReturns.add(retSum);

                if (retSum.compareTo(BigDecimal.ZERO) > 0) {
                    BigDecimal unpaidByPayments = grandTotal.subtract(paidForInv).max(BigDecimal.ZERO);
                    BigDecimal creditedAgainstDue = unpaidByPayments.subtract(balanceDue).max(BigDecimal.ZERO);
                    BigDecimal refundSettledAtCounter = round(retSum.subtract(creditedAgainstDue).max(BigDecimal.ZERO));

                    if (refundSettledAtCounter.compareTo(new BigDecimal("0.01")) >= 0) {
                        Map<String, Object> lastRet = lastApprovedReturnByInvoice.get(invId);
                        long retId = lastRet != null ? DbHelper.asLong(lastRet.get("id")) : invId;
                        String retNo = lastRet != null ? DbHelper.asString(lastRet.get("return_no"), "SRT-" + retId) : "SRT";
                        LocalDateTime retTs = lastRet != null ? toLocalDateTime(lastRet.get("created_at")) : invUpdatedTs;

                        timeline.add(new RawEntry(
                                "ADJ-REF-" + invId + "-" + retId,
                                "ADJUSTMENT",
                                4,
                                retTs,
                                invId,
                                retNo + "-REF",
                                invId,
                                invNo,
                                invStatus,
                                null,
                                null,
                                retNo,
                                retId,
                                "Return Refund Settled (" + retNo + " against settled " + invNo + ")",
                                refundSettledAtCounter,
                                BigDecimal.ZERO
                        ));
                    }
                }
            } else {
                // Cancelled invoice sets balance_due = 0: reverse any unpaid credit portion cleanly
                BigDecimal voidCreditAdj = round(grandTotal.subtract(paidForInv).subtract(retSum).max(BigDecimal.ZERO));
                if (voidCreditAdj.compareTo(new BigDecimal("0.01")) >= 0) {
                    timeline.add(new RawEntry(
                            "ADJ-VOID-" + invId,
                            "ADJUSTMENT",
                            4,
                            invUpdatedTs,
                            invId,
                            "VOID-" + invNo,
                            invId,
                            invNo,
                            invStatus,
                            null,
                            null,
                            invNo,
                            null,
                            "Invoice Void Reversal Adjustment (" + invNo + ")",
                            BigDecimal.ZERO,
                            voidCreditAdj
                    ));
                }
            }
        }

        for (Map<String, Object> sp : payments) {
            long payId = DbHelper.asLong(sp.get("id"));
            long invId = DbHelper.asLong(sp.get("invoice_id"));
            String invNo = DbHelper.asString(sp.get("invoice_no"), "INV-" + invId);
            String invStatus = DbHelper.asString(sp.get("invoice_status"), "COMPLETED");
            String mode = DbHelper.asString(sp.get("payment_mode"), "CASH").toUpperCase();
            String refNo = DbHelper.asString(sp.get("reference_no"), "").trim();
            BigDecimal amt = round(bd(sp.get("amount")));
            LocalDateTime paidTs = toLocalDateTime(sp.get("paid_at"));

            String txnId = !refNo.isEmpty() ? refNo : String.format("PAY-%04d", payId);
            String desc = "Payment (" + mode + ") against " + invNo + (!refNo.isEmpty() ? " · Ref: " + refNo : "");

            timeline.add(new RawEntry(
                    "PAY-" + payId,
                    "PAYMENT",
                    2,
                    paidTs,
                    invId,
                    txnId,
                    invId,
                    invNo,
                    invStatus,
                    payId,
                    mode,
                    !refNo.isEmpty() ? refNo : null,
                    null,
                    desc,
                    BigDecimal.ZERO,
                    amt
            ));
        }

        for (Map<String, Object> sr : returns) {
            if (!"APPROVED".equalsIgnoreCase(String.valueOf(sr.get("status")))) {
                continue;
            }
            long retId = DbHelper.asLong(sr.get("id"));
            long invId = DbHelper.asLong(sr.get("original_invoice_id"));
            String invNo = DbHelper.asString(sr.get("invoice_no"), "INV-" + invId);
            String invStatus = DbHelper.asString(sr.get("invoice_status"), "PARTIALLY_RETURNED");
            String retNo = DbHelper.asString(sr.get("return_no"), "SRT-" + retId);
            String reason = DbHelper.asString(sr.get("reason"), "").trim();
            BigDecimal amt = round(bd(sr.get("total_amount")));
            LocalDateTime retTs = toLocalDateTime(sr.get("created_at"));

            String desc = "Sales Return " + retNo + " against " + invNo + (!reason.isEmpty() ? " — " + reason : "");

            timeline.add(new RawEntry(
                    "RET-" + retId,
                    "RETURN",
                    3,
                    retTs,
                    invId,
                    retNo,
                    invId,
                    invNo,
                    invStatus,
                    null,
                    null,
                    retNo,
                    retId,
                    desc,
                    BigDecimal.ZERO,
                    amt
            ));
        }

        // Strict chronological ordering for accurate running balance calculation
        timeline.sort(
                Comparator.comparing((RawEntry e) -> e.timestamp, Comparator.nullsFirst(Comparator.naturalOrder()))
                        .thenComparingLong(e -> e.invoiceId)
                        .thenComparingInt(e -> e.typePriority)
                        .thenComparing(e -> e.id)
        );

        BigDecimal running = BigDecimal.ZERO;
        LocalDateTime lastTransactionDate = null;
        for (RawEntry e : timeline) {
            running = round(running.add(e.debit).subtract(e.credit));
            e.runningBalance = running;
            if (e.timestamp != null && (lastTransactionDate == null || e.timestamp.isAfter(lastTransactionDate))) {
                lastTransactionDate = e.timestamp;
            }
        }

        LocalDateTime fromStart = fromDate != null ? fromDate.atStartOfDay() : null;
        LocalDateTime toEnd = toDate != null ? toDate.atTime(LocalTime.MAX) : null;

        BigDecimal openingBalance = BigDecimal.ZERO;
        if (fromStart != null) {
            for (RawEntry e : timeline) {
                if (e.timestamp != null && e.timestamp.isBefore(fromStart)) {
                    openingBalance = e.runningBalance;
                } else if (e.timestamp != null && !e.timestamp.isBefore(fromStart)) {
                    break;
                }
            }
        }
        openingBalance = round(openingBalance);

        List<RawEntry> filtered = new ArrayList<>();
        BigDecimal filteredDebit = BigDecimal.ZERO;
        BigDecimal filteredCredit = BigDecimal.ZERO;

        for (RawEntry e : timeline) {
            if (fromStart != null && (e.timestamp == null || e.timestamp.isBefore(fromStart))) {
                continue;
            }
            if (toEnd != null && (e.timestamp == null || e.timestamp.isAfter(toEnd))) {
                continue;
            }
            if (!"ALL".equals(normalizedType) && !normalizedType.equalsIgnoreCase(e.type)) {
                continue;
            }
            if (!invFilter.isEmpty()) {
                boolean matchesInv = containsIgnoreCase(e.invoiceNo, invFilter)
                        || containsIgnoreCase(e.transactionId, invFilter);
                if (!matchesInv) continue;
            }
            if (!payFilter.isEmpty()) {
                boolean matchesPay = containsIgnoreCase(e.referenceNo, payFilter)
                        || containsIgnoreCase(e.paymentMode, payFilter)
                        || containsIgnoreCase(e.transactionId, payFilter)
                        || containsIgnoreCase(e.description, payFilter);
                if (!matchesPay) continue;
            }

            filtered.add(e);
            filteredDebit = filteredDebit.add(e.debit);
            filteredCredit = filteredCredit.add(e.credit);
        }

        filteredDebit = round(filteredDebit);
        filteredCredit = round(filteredCredit);

        BigDecimal periodClosingBalance = round(openingBalance.add(filteredDebit).subtract(filteredCredit));
        boolean hasExtraNonDateFilters = !"ALL".equals(normalizedType) || !invFilter.isEmpty() || !payFilter.isEmpty();
        if (hasExtraNonDateFilters && toEnd == null && fromStart == null) {
            periodClosingBalance = round(filteredDebit.subtract(filteredCredit));
        }

        if ("desc".equals(normalizedSortDir)) {
            Collections.reverse(filtered);
        }

        int totalElements = filtered.size();
        int totalPages = totalElements == 0 ? 1 : (int) Math.ceil((double) totalElements / safeSize);
        if (safePage >= totalPages) {
            safePage = Math.max(0, totalPages - 1);
        }
        int startIdx = safePage * safeSize;
        int endIdx = Math.min(totalElements, startIdx + safeSize);

        List<Map<String, Object>> entryDtos = new ArrayList<>();
        for (RawEntry e : filtered.subList(startIdx, endIdx)) {
            entryDtos.add(e.toMap());
        }

        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("openingBalance", openingBalance.doubleValue());
        summary.put("totalDebit", filteredDebit.doubleValue());
        summary.put("totalCredit", filteredCredit.doubleValue());
        summary.put("periodClosingBalance", periodClosingBalance.doubleValue());
        summary.put("currentOutstandingBalance", currentOutstanding.doubleValue());
        summary.put("hasPendingBalance", currentOutstanding.compareTo(new BigDecimal("0.005")) > 0);
        summary.put("balanceStatus", currentOutstanding.compareTo(new BigDecimal("0.005")) > 0 ? "DUE_PENDING" : "SETTLED");
        summary.put("lastTransactionDate", lastTransactionDate != null ? lastTransactionDate.toString() : null);
        summary.put("totalPurchases", round(allTimePurchases).doubleValue());
        summary.put("totalPayments", round(allTimePayments).doubleValue());
        summary.put("totalReturns", round(allTimeReturns).doubleValue());
        summary.put("pendingReturnsCount", pendingReturnsCount);
        summary.put("pendingReturnsAmount", round(pendingReturnsAmount).doubleValue());
        summary.put("totalTimelineEntries", timeline.size());

        Map<String, Object> pagination = new LinkedHashMap<>();
        pagination.put("page", safePage);
        pagination.put("size", safeSize);
        pagination.put("totalElements", totalElements);
        pagination.put("totalPages", totalPages);

        Map<String, Object> appliedFilters = new LinkedHashMap<>();
        appliedFilters.put("from", fromDate != null ? fromDate.toString() : "");
        appliedFilters.put("to", toDate != null ? toDate.toString() : "");
        appliedFilters.put("type", normalizedType);
        appliedFilters.put("invoiceNo", invoiceNoQuery != null ? invoiceNoQuery.trim() : "");
        appliedFilters.put("paymentRef", paymentRefQuery != null ? paymentRefQuery.trim() : "");
        appliedFilters.put("sortDir", normalizedSortDir);

        return Map.of(
                "customer", customer,
                "summary", summary,
                "entries", entryDtos,
                "pagination", pagination,
                "appliedFilters", appliedFilters
        );
    }

    private static LocalDate parseOptionalDate(String val, String fieldName) {
        if (val == null || val.isBlank()) return null;
        try {
            return LocalDate.parse(val.trim());
        } catch (Exception ex) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Invalid '" + fieldName + "' date format (expected yyyy-MM-dd)");
        }
    }

    private static boolean containsIgnoreCase(String value, String lowerQuery) {
        return value != null && value.toLowerCase().contains(lowerQuery);
    }

    private static LocalDateTime toLocalDateTime(Object v) {
        if (v == null) return null;
        if (v instanceof LocalDateTime ldt) return ldt;
        if (v instanceof Timestamp ts) return ts.toLocalDateTime();
        if (v instanceof java.util.Date d) return new Timestamp(d.getTime()).toLocalDateTime();
        String s = String.valueOf(v).trim();
        if (s.isEmpty()) return null;
        try {
            return LocalDateTime.parse(s.replace(' ', 'T'));
        } catch (Exception ignored) {
            return null;
        }
    }

    private static BigDecimal bd(Object v) {
        if (v == null) return BigDecimal.ZERO;
        if (v instanceof BigDecimal b) return b;
        if (v instanceof Number n) return BigDecimal.valueOf(n.doubleValue());
        try {
            return new BigDecimal(String.valueOf(v).trim());
        } catch (Exception e) {
            return BigDecimal.ZERO;
        }
    }

    private static BigDecimal round(BigDecimal v) {
        return v.setScale(2, RoundingMode.HALF_UP);
    }

    private static final class RawEntry {
        final String id;
        final String type;
        final int typePriority;
        final LocalDateTime timestamp;
        final long invoiceId;
        final String transactionId;
        final Long relatedInvoiceId;
        final String invoiceNo;
        final String invoiceStatus;
        final Long paymentId;
        final String paymentMode;
        final String referenceNo;
        final Long returnId;
        final String description;
        final BigDecimal debit;
        final BigDecimal credit;
        BigDecimal runningBalance = BigDecimal.ZERO;

        RawEntry(
                String id,
                String type,
                int typePriority,
                LocalDateTime timestamp,
                long invoiceId,
                String transactionId,
                Long relatedInvoiceId,
                String invoiceNo,
                String invoiceStatus,
                Long paymentId,
                String paymentMode,
                String referenceNo,
                Long returnId,
                String description,
                BigDecimal debit,
                BigDecimal credit
        ) {
            this.id = id;
            this.type = type;
            this.typePriority = typePriority;
            this.timestamp = timestamp;
            this.invoiceId = invoiceId;
            this.transactionId = transactionId;
            this.relatedInvoiceId = relatedInvoiceId;
            this.invoiceNo = invoiceNo;
            this.invoiceStatus = invoiceStatus;
            this.paymentId = paymentId;
            this.paymentMode = paymentMode;
            this.referenceNo = referenceNo;
            this.returnId = returnId;
            this.description = description;
            this.debit = debit;
            this.credit = credit;
        }

        Map<String, Object> toMap() {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", id);
            m.put("type", type);
            m.put("date", timestamp != null ? timestamp.toString() : null);
            m.put("transactionId", transactionId);
            m.put("invoiceId", relatedInvoiceId);
            m.put("invoiceNo", invoiceNo);
            m.put("invoiceStatus", invoiceStatus);
            m.put("paymentId", paymentId);
            m.put("paymentMode", paymentMode);
            m.put("referenceNo", referenceNo);
            m.put("returnId", returnId);
            m.put("description", description);
            m.put("debit", round(debit).doubleValue());
            m.put("credit", round(credit).doubleValue());
            m.put("balance", round(runningBalance).doubleValue());
            return m;
        }
    }
}
