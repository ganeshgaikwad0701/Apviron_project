package com.apv.hsm.service;

import org.springframework.stereotype.Service;

@Service
public class GstService {

    public static double round2(double n) {
        return Math.round((n + 1e-9) * 100.0) / 100.0;
    }

    public static double round3(double n) {
        return Math.round((n + 1e-9) * 1000.0) / 1000.0;
    }

    public record TaxLineResult(
            double grossAmount,
            double discountAmount,
            double taxableValue,
            double cgst,
            double sgst,
            double igst,
            double taxAmount,
            double lineTotal
    ) {}

    public TaxLineResult calculateLineTax(
            double quantity,
            double unitPrice,
            double discountPercent,
            double taxRate,
            boolean isInterState,
            boolean taxInclusive
    ) {
        double qty = Math.max(0, quantity);
        double price = Math.max(0, unitPrice);
        double discPct = Math.min(100, Math.max(0, discountPercent));
        double rate = Math.max(0, taxRate);

        double grossAmount = round2(qty * price);
        double discountAmount = round2(grossAmount * (discPct / 100.0));
        double afterDiscount = round2(grossAmount - discountAmount);

        double taxableValue;
        double taxAmount;
        double lineTotal;

        if (taxInclusive && rate > 0) {
            taxableValue = round2(afterDiscount / (1.0 + rate / 100.0));
            taxAmount = round2(afterDiscount - taxableValue);
            lineTotal = afterDiscount;
        } else {
            taxableValue = afterDiscount;
            taxAmount = round2(taxableValue * (rate / 100.0));
            lineTotal = round2(taxableValue + taxAmount);
        }

        double cgst = 0;
        double sgst = 0;
        double igst = 0;
        if (isInterState) {
            igst = taxAmount;
        } else {
            cgst = round2(taxAmount / 2.0);
            sgst = round2(taxAmount - cgst);
        }

        return new TaxLineResult(grossAmount, discountAmount, taxableValue, cgst, sgst, igst, taxAmount, lineTotal);
    }
}
