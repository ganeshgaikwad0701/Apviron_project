-- =====================================================================
-- SOHAN HARDWARE MANAGEMENT SYSTEM — COMPLETE PROJECT DATASET
-- Target  : MySQL 8.4 / 8.0 (hardware_shop_db)
-- Usage   : Idempotent dataset covering Identity, Shop Settings,
--           Catalog Masters, Multi-Unit Products, Multi-Location Stock,
--           Procurement, Sales POS, Returns, Ledgers, Audit & Imports.
-- Safety  : Preserves existing admin/seller accounts & existing records.
-- =====================================================================

USE hardware_shop_db;
SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 1;

-- Resolve core actor users
SET @admin_id = COALESCE((SELECT id FROM users WHERE username = 'admin' LIMIT 1), (SELECT MIN(id) FROM users));
SET @seller_id = COALESCE((SELECT id FROM users WHERE username = 'seller' LIMIT 1), @admin_id);

-- ---------------------------------------------------------------------
-- 1. SHOP SETTINGS (Sohan Hardware Branding)
-- ---------------------------------------------------------------------
UPDATE shop_settings
SET shop_name = 'Sohan Hardware',
    address = 'Plot 14, Market Yard Road, Hardware Market, Pune - 411037',
    phone = '+91 98220 45120',
    gstin = '27AABCS1429B1Z5',
    invoice_prefix = 'INV',
    print_format = 'THERMAL_80',
    bill_footer = 'Thank you for shopping at Sohan Hardware! Build Better, Live Stronger.'
WHERE id = (SELECT min_id FROM (SELECT MIN(id) AS min_id FROM shop_settings) AS t);

-- ---------------------------------------------------------------------
-- 2. CATALOG MASTERS (Subcategories, Brands, Extra Units, Tax Slabs)
-- ---------------------------------------------------------------------
INSERT IGNORE INTO categories (name, parent_id, active)
SELECT 'CPVC & UPVC Pipes', id, TRUE FROM categories WHERE name = 'Plumbing & Pipes' AND parent_id IS NULL LIMIT 1;
INSERT IGNORE INTO categories (name, parent_id, active)
SELECT 'Pipe Fittings & Valves', id, TRUE FROM categories WHERE name = 'Plumbing & Pipes' AND parent_id IS NULL LIMIT 1;
INSERT IGNORE INTO categories (name, parent_id, active)
SELECT 'Nuts, Bolts & Washers', id, TRUE FROM categories WHERE name = 'Fasteners & Screws' AND parent_id IS NULL LIMIT 1;
INSERT IGNORE INTO categories (name, parent_id, active)
SELECT 'Wood & Drywall Screws', id, TRUE FROM categories WHERE name = 'Fasteners & Screws' AND parent_id IS NULL LIMIT 1;
INSERT IGNORE INTO categories (name, parent_id, active)
SELECT 'Steel Bars & Sections', id, TRUE FROM categories WHERE name = 'Cement & Building Materials' AND parent_id IS NULL LIMIT 1;
INSERT IGNORE INTO categories (name, parent_id, active)
SELECT 'Wires, Cables & Conduits', id, TRUE FROM categories WHERE name = 'Electrical & Wiring' AND parent_id IS NULL LIMIT 1;
INSERT IGNORE INTO brands (name, active) VALUES ('Astral', TRUE);
INSERT IGNORE INTO brands (name, active) VALUES ('Supreme', TRUE);
INSERT IGNORE INTO brands (name, active) VALUES ('Stanley', TRUE);
INSERT IGNORE INTO brands (name, active) VALUES ('Bosch', TRUE);
INSERT IGNORE INTO brands (name, active) VALUES ('Taparia', TRUE);
INSERT IGNORE INTO brands (name, active) VALUES ('Finolex', TRUE);
INSERT IGNORE INTO brands (name, active) VALUES ('Polycab', TRUE);
INSERT IGNORE INTO brands (name, active) VALUES ('Asian Paints', TRUE);
INSERT IGNORE INTO brands (name, active) VALUES ('Pidilite', TRUE);
INSERT IGNORE INTO brands (name, active) VALUES ('Godrej', TRUE);
INSERT IGNORE INTO units (name, symbol, decimal_allowed) VALUES ('Foot', 'ft', 1);
INSERT IGNORE INTO units (name, symbol, decimal_allowed) VALUES ('Dozen', 'doz', 0);
INSERT IGNORE INTO units (name, symbol, decimal_allowed) VALUES ('Bag', 'bag', 0);
INSERT INTO tax_rates (name, rate, active) SELECT 'GST 0% (Exempt)', 0.0000, TRUE FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM tax_rates WHERE rate = 0.0000);
INSERT INTO tax_rates (name, rate, active) SELECT 'GST 5%', 5.0000, TRUE FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM tax_rates WHERE rate = 5.0000);
INSERT INTO tax_rates (name, rate, active) SELECT 'GST 12%', 12.0000, TRUE FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM tax_rates WHERE rate = 12.0000);
INSERT INTO tax_rates (name, rate, active) SELECT 'GST 18%', 18.0000, TRUE FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM tax_rates WHERE rate = 18.0000);
INSERT INTO tax_rates (name, rate, active) SELECT 'GST 28%', 28.0000, TRUE FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM tax_rates WHERE rate = 28.0000);
INSERT IGNORE INTO stock_locations (code, name, active) VALUES ('MAIN', 'Main Shop', TRUE);
INSERT IGNORE INTO stock_locations (code, name, active) VALUES ('GODOWN', 'Pipe & Steel Godown', TRUE);
INSERT IGNORE INTO stock_locations (code, name, active) VALUES ('COUNTER', 'Tools & Electrical Desk', TRUE);

-- Resolve Location, Unit & Tax Rate variables
SET @loc_MAIN = (SELECT id FROM stock_locations WHERE code = 'MAIN' LIMIT 1);
SET @loc_GODOWN = (SELECT id FROM stock_locations WHERE code = 'GODOWN' LIMIT 1);
SET @loc_COUNTER = (SELECT id FROM stock_locations WHERE code = 'COUNTER' LIMIT 1);
SET @tax_0 = (SELECT id FROM tax_rates WHERE rate = 0.0000 LIMIT 1);
SET @tax_5 = (SELECT id FROM tax_rates WHERE rate = 5.0000 LIMIT 1);
SET @tax_12 = (SELECT id FROM tax_rates WHERE rate = 12.0000 LIMIT 1);
SET @tax_18 = (SELECT id FROM tax_rates WHERE rate = 18.0000 LIMIT 1);
SET @tax_28 = (SELECT id FROM tax_rates WHERE rate = 28.0000 LIMIT 1);

-- ---------------------------------------------------------------------
-- 3. PRODUCTS & UNIT CONVERSIONS (27 SKUs across all categories)
-- ---------------------------------------------------------------------
INSERT IGNORE INTO products (sku, barcode, name, category_id, brand_id, base_unit_id, tax_rate_id, purchase_cost, sale_price, reorder_level, active)
VALUES ('SH-PLB-001', '890101000101', 'Astral CPVC Pipe 1 Inch (3m Length)', (SELECT id FROM categories WHERE name = 'CPVC & UPVC Pipes' LIMIT 1), (SELECT id FROM brands WHERE name = 'Astral' LIMIT 1), (SELECT id FROM units WHERE symbol = 'pcs' LIMIT 1), @tax_18, 215.00, 295.00, 15.000, 1);
SET @p_cpvc_1 = (SELECT id FROM products WHERE sku = 'SH-PLB-001' LIMIT 1);
INSERT IGNORE INTO product_unit_conversions (product_id, unit_id, conversion_factor)
VALUES (@p_cpvc_1, (SELECT id FROM units WHERE symbol = 'box' LIMIT 1), 10.000);
INSERT IGNORE INTO products (sku, barcode, name, category_id, brand_id, base_unit_id, tax_rate_id, purchase_cost, sale_price, reorder_level, active)
VALUES ('SH-PLB-002', '890101000102', 'Supreme UPVC Pipe 2 Inch (10 ft)', (SELECT id FROM categories WHERE name = 'CPVC & UPVC Pipes' LIMIT 1), (SELECT id FROM brands WHERE name = 'Supreme' LIMIT 1), (SELECT id FROM units WHERE symbol = 'pcs' LIMIT 1), @tax_18, 340.00, 460.00, 10.000, 1);
SET @p_upvc_2 = (SELECT id FROM products WHERE sku = 'SH-PLB-002' LIMIT 1);
INSERT IGNORE INTO product_unit_conversions (product_id, unit_id, conversion_factor)
VALUES (@p_upvc_2, (SELECT id FROM units WHERE symbol = 'box' LIMIT 1), 5.000);
INSERT IGNORE INTO products (sku, barcode, name, category_id, brand_id, base_unit_id, tax_rate_id, purchase_cost, sale_price, reorder_level, active)
VALUES ('SH-PLB-003', '890101000103', 'Astral CPVC Elbow 90 Deg 1 Inch', (SELECT id FROM categories WHERE name = 'Pipe Fittings & Valves' LIMIT 1), (SELECT id FROM brands WHERE name = 'Astral' LIMIT 1), (SELECT id FROM units WHERE symbol = 'pcs' LIMIT 1), @tax_18, 22.00, 35.00, 40.000, 1);
SET @p_elbow = (SELECT id FROM products WHERE sku = 'SH-PLB-003' LIMIT 1);
INSERT IGNORE INTO product_unit_conversions (product_id, unit_id, conversion_factor)
VALUES (@p_elbow, (SELECT id FROM units WHERE symbol = 'pkt' LIMIT 1), 25.000);
INSERT IGNORE INTO products (sku, barcode, name, category_id, brand_id, base_unit_id, tax_rate_id, purchase_cost, sale_price, reorder_level, active)
VALUES ('SH-PLB-004', '890101000104', 'Heavy Brass Ball Valve 1 Inch', (SELECT id FROM categories WHERE name = 'Pipe Fittings & Valves' LIMIT 1), (SELECT id FROM brands WHERE name = 'Supreme' LIMIT 1), (SELECT id FROM units WHERE symbol = 'pcs' LIMIT 1), @tax_18, 290.00, 420.00, 8.000, 1);
SET @p_valve = (SELECT id FROM products WHERE sku = 'SH-PLB-004' LIMIT 1);
INSERT IGNORE INTO product_unit_conversions (product_id, unit_id, conversion_factor)
VALUES (@p_valve, (SELECT id FROM units WHERE symbol = 'box' LIMIT 1), 10.000);
INSERT IGNORE INTO products (sku, barcode, name, category_id, brand_id, base_unit_id, tax_rate_id, purchase_cost, sale_price, reorder_level, active)
VALUES ('SH-PLB-005', '890101000105', 'PTFE Thread Seal Teflon Tape 12mm', (SELECT id FROM categories WHERE name = 'Pipe Fittings & Valves' LIMIT 1), (SELECT id FROM brands WHERE name = 'Pidilite' LIMIT 1), (SELECT id FROM units WHERE symbol = 'pcs' LIMIT 1), @tax_12, 12.00, 25.00, 30.000, 1);
SET @p_teflon = (SELECT id FROM products WHERE sku = 'SH-PLB-005' LIMIT 1);
INSERT IGNORE INTO product_unit_conversions (product_id, unit_id, conversion_factor)
VALUES (@p_teflon, (SELECT id FROM units WHERE symbol = 'box' LIMIT 1), 20.000);
INSERT IGNORE INTO products (sku, barcode, name, category_id, brand_id, base_unit_id, tax_rate_id, purchase_cost, sale_price, reorder_level, active)
VALUES ('SH-STL-001', '890101000201', 'MS Square Tube 25x25mm 16G', (SELECT id FROM categories WHERE name = 'Steel Bars & Sections' LIMIT 1), NULL, (SELECT id FROM units WHERE symbol = 'ft' LIMIT 1), @tax_18, 42.00, 58.00, 100.000, 1);
SET @p_ms_tube = (SELECT id FROM products WHERE sku = 'SH-STL-001' LIMIT 1);
INSERT IGNORE INTO products (sku, barcode, name, category_id, brand_id, base_unit_id, tax_rate_id, purchase_cost, sale_price, reorder_level, active)
VALUES ('SH-STL-002', '890101000202', 'TMT Steel Bar Fe550D 12mm', (SELECT id FROM categories WHERE name = 'Steel Bars & Sections' LIMIT 1), NULL, (SELECT id FROM units WHERE symbol = 'kg' LIMIT 1), @tax_18, 61.00, 74.00, 150.000, 1);
SET @p_tmt_12 = (SELECT id FROM products WHERE sku = 'SH-STL-002' LIMIT 1);
INSERT IGNORE INTO products (sku, barcode, name, category_id, brand_id, base_unit_id, tax_rate_id, purchase_cost, sale_price, reorder_level, active)
VALUES ('SH-CBM-001', '890101000203', 'OPC 53 Grade Grey Cement 50kg Bag', (SELECT id FROM categories WHERE name = 'Cement & Building Materials' LIMIT 1), NULL, (SELECT id FROM units WHERE symbol = 'bag' LIMIT 1), @tax_28, 345.00, 410.00, 15.000, 1);
SET @p_cement = (SELECT id FROM products WHERE sku = 'SH-CBM-001' LIMIT 1);
INSERT IGNORE INTO products (sku, barcode, name, category_id, brand_id, base_unit_id, tax_rate_id, purchase_cost, sale_price, reorder_level, active)
VALUES ('SH-CBM-002', '890101000204', 'Dr. Fixit LW+ Waterproofing Liquid', (SELECT id FROM categories WHERE name = 'Cement & Building Materials' LIMIT 1), (SELECT id FROM brands WHERE name = 'Pidilite' LIMIT 1), (SELECT id FROM units WHERE symbol = 'L' LIMIT 1), @tax_18, 125.00, 175.00, 12.000, 1);
SET @p_fixit = (SELECT id FROM products WHERE sku = 'SH-CBM-002' LIMIT 1);
INSERT IGNORE INTO product_unit_conversions (product_id, unit_id, conversion_factor)
VALUES (@p_fixit, (SELECT id FROM units WHERE symbol = 'box' LIMIT 1), 12.000);
INSERT IGNORE INTO products (sku, barcode, name, category_id, brand_id, base_unit_id, tax_rate_id, purchase_cost, sale_price, reorder_level, active)
VALUES ('SH-FST-001', '890101000301', 'GI Hex Bolt & Nut M10x50mm', (SELECT id FROM categories WHERE name = 'Nuts, Bolts & Washers' LIMIT 1), NULL, (SELECT id FROM units WHERE symbol = 'pcs' LIMIT 1), @tax_18, 11.00, 18.00, 80.000, 1);
SET @p_bolt_m10 = (SELECT id FROM products WHERE sku = 'SH-FST-001' LIMIT 1);
INSERT IGNORE INTO product_unit_conversions (product_id, unit_id, conversion_factor)
VALUES (@p_bolt_m10, (SELECT id FROM units WHERE symbol = 'pkt' LIMIT 1), 50.000);
INSERT IGNORE INTO product_unit_conversions (product_id, unit_id, conversion_factor)
VALUES (@p_bolt_m10, (SELECT id FROM units WHERE symbol = 'box' LIMIT 1), 200.000);
INSERT IGNORE INTO products (sku, barcode, name, category_id, brand_id, base_unit_id, tax_rate_id, purchase_cost, sale_price, reorder_level, active)
VALUES ('SH-FST-002', '890101000302', 'SS Flat Washer 10mm Grade 304', (SELECT id FROM categories WHERE name = 'Nuts, Bolts & Washers' LIMIT 1), NULL, (SELECT id FROM units WHERE symbol = 'pkt' LIMIT 1), @tax_18, 45.00, 75.00, 15.000, 1);
SET @p_washer = (SELECT id FROM products WHERE sku = 'SH-FST-002' LIMIT 1);
INSERT IGNORE INTO product_unit_conversions (product_id, unit_id, conversion_factor)
VALUES (@p_washer, (SELECT id FROM units WHERE symbol = 'box' LIMIT 1), 20.000);
INSERT IGNORE INTO products (sku, barcode, name, category_id, brand_id, base_unit_id, tax_rate_id, purchase_cost, sale_price, reorder_level, active)
VALUES ('SH-FST-003', '890101000303', 'Drywall Black Gypsum Screw 25mm', (SELECT id FROM categories WHERE name = 'Wood & Drywall Screws' LIMIT 1), NULL, (SELECT id FROM units WHERE symbol = 'pkt' LIMIT 1), @tax_18, 65.00, 110.00, 20.000, 1);
SET @p_gypsum = (SELECT id FROM products WHERE sku = 'SH-FST-003' LIMIT 1);
INSERT IGNORE INTO product_unit_conversions (product_id, unit_id, conversion_factor)
VALUES (@p_gypsum, (SELECT id FROM units WHERE symbol = 'box' LIMIT 1), 10.000);
INSERT IGNORE INTO products (sku, barcode, name, category_id, brand_id, base_unit_id, tax_rate_id, purchase_cost, sale_price, reorder_level, active)
VALUES ('SH-FST-004', '890101000304', 'Galvanized Roofing Nail 2 Inch', (SELECT id FROM categories WHERE name = 'Fasteners & Screws' LIMIT 1), NULL, (SELECT id FROM units WHERE symbol = 'kg' LIMIT 1), @tax_18, 95.00, 145.00, 20.000, 1);
SET @p_roofnail = (SELECT id FROM products WHERE sku = 'SH-FST-004' LIMIT 1);
INSERT IGNORE INTO products (sku, barcode, name, category_id, brand_id, base_unit_id, tax_rate_id, purchase_cost, sale_price, reorder_level, active)
VALUES ('SH-HTL-001', '890101000401', 'Stanley Claw Hammer 16oz Fiberglass', (SELECT id FROM categories WHERE name = 'Hand Tools' LIMIT 1), (SELECT id FROM brands WHERE name = 'Stanley' LIMIT 1), (SELECT id FROM units WHERE symbol = 'pcs' LIMIT 1), @tax_18, 320.00, 475.00, 6.000, 1);
SET @p_hammer = (SELECT id FROM products WHERE sku = 'SH-HTL-001' LIMIT 1);
INSERT IGNORE INTO products (sku, barcode, name, category_id, brand_id, base_unit_id, tax_rate_id, purchase_cost, sale_price, reorder_level, active)
VALUES ('SH-HTL-002', '890101000402', 'Taparia 8-in-1 Insulated Screwdriver Set', (SELECT id FROM categories WHERE name = 'Hand Tools' LIMIT 1), (SELECT id FROM brands WHERE name = 'Taparia' LIMIT 1), (SELECT id FROM units WHERE symbol = 'set' LIMIT 1), @tax_18, 210.00, 310.00, 8.000, 1);
SET @p_screwdrv = (SELECT id FROM products WHERE sku = 'SH-HTL-002' LIMIT 1);
INSERT IGNORE INTO products (sku, barcode, name, category_id, brand_id, base_unit_id, tax_rate_id, purchase_cost, sale_price, reorder_level, active)
VALUES ('SH-HTL-003', '890101000403', 'Taparia Combination Spanner Set 12 Pcs', (SELECT id FROM categories WHERE name = 'Hand Tools' LIMIT 1), (SELECT id FROM brands WHERE name = 'Taparia' LIMIT 1), (SELECT id FROM units WHERE symbol = 'set' LIMIT 1), @tax_18, 640.00, 890.00, 4.000, 1);
SET @p_spanner = (SELECT id FROM products WHERE sku = 'SH-HTL-003' LIMIT 1);
INSERT IGNORE INTO products (sku, barcode, name, category_id, brand_id, base_unit_id, tax_rate_id, purchase_cost, sale_price, reorder_level, active)
VALUES ('SH-PTL-001', '890101000501', 'Bosch GSB 500W Impact Drill Kit', (SELECT id FROM categories WHERE name = 'Power Tools' LIMIT 1), (SELECT id FROM brands WHERE name = 'Bosch' LIMIT 1), (SELECT id FROM units WHERE symbol = 'pcs' LIMIT 1), @tax_18, 2450.00, 3250.00, 4.000, 1);
SET @p_drill = (SELECT id FROM products WHERE sku = 'SH-PTL-001' LIMIT 1);
INSERT IGNORE INTO products (sku, barcode, name, category_id, brand_id, base_unit_id, tax_rate_id, purchase_cost, sale_price, reorder_level, active)
VALUES ('SH-PTL-002', '890101000502', 'Bosch Abrasive Cutting Disc 4 Inch', (SELECT id FROM categories WHERE name = 'Power Tools' LIMIT 1), (SELECT id FROM brands WHERE name = 'Bosch' LIMIT 1), (SELECT id FROM units WHERE symbol = 'pcs' LIMIT 1), @tax_18, 24.00, 40.00, 30.000, 1);
SET @p_disc = (SELECT id FROM products WHERE sku = 'SH-PTL-002' LIMIT 1);
INSERT IGNORE INTO product_unit_conversions (product_id, unit_id, conversion_factor)
VALUES (@p_disc, (SELECT id FROM units WHERE symbol = 'box' LIMIT 1), 25.000);
INSERT IGNORE INTO products (sku, barcode, name, category_id, brand_id, base_unit_id, tax_rate_id, purchase_cost, sale_price, reorder_level, active)
VALUES ('SH-ELC-001', '890101000601', 'Finolex FR PVC House Wire 1.5 sq.mm', (SELECT id FROM categories WHERE name = 'Wires, Cables & Conduits' LIMIT 1), (SELECT id FROM brands WHERE name = 'Finolex' LIMIT 1), (SELECT id FROM units WHERE symbol = 'm' LIMIT 1), @tax_18, 16.50, 24.00, 90.000, 1);
SET @p_wire15 = (SELECT id FROM products WHERE sku = 'SH-ELC-001' LIMIT 1);
INSERT IGNORE INTO product_unit_conversions (product_id, unit_id, conversion_factor)
VALUES (@p_wire15, (SELECT id FROM units WHERE symbol = 'roll' LIMIT 1), 90.000);
INSERT IGNORE INTO products (sku, barcode, name, category_id, brand_id, base_unit_id, tax_rate_id, purchase_cost, sale_price, reorder_level, active)
VALUES ('SH-ELC-002', '890101000602', 'Polycab 3-Core Flat Cable 2.5 sq.mm', (SELECT id FROM categories WHERE name = 'Wires, Cables & Conduits' LIMIT 1), (SELECT id FROM brands WHERE name = 'Polycab' LIMIT 1), (SELECT id FROM units WHERE symbol = 'm' LIMIT 1), @tax_18, 48.00, 68.00, 50.000, 1);
SET @p_cable25 = (SELECT id FROM products WHERE sku = 'SH-ELC-002' LIMIT 1);
INSERT IGNORE INTO product_unit_conversions (product_id, unit_id, conversion_factor)
VALUES (@p_cable25, (SELECT id FROM units WHERE symbol = 'roll' LIMIT 1), 100.000);
INSERT IGNORE INTO products (sku, barcode, name, category_id, brand_id, base_unit_id, tax_rate_id, purchase_cost, sale_price, reorder_level, active)
VALUES ('SH-ELC-003', '890101000603', '20A Modular Power Switch & Socket Box', (SELECT id FROM categories WHERE name = 'Electrical & Wiring' LIMIT 1), (SELECT id FROM brands WHERE name = 'Finolex' LIMIT 1), (SELECT id FROM units WHERE symbol = 'pcs' LIMIT 1), @tax_18, 145.00, 220.00, 10.000, 1);
SET @p_socket = (SELECT id FROM products WHERE sku = 'SH-ELC-003' LIMIT 1);
INSERT IGNORE INTO product_unit_conversions (product_id, unit_id, conversion_factor)
VALUES (@p_socket, (SELECT id FROM units WHERE symbol = 'box' LIMIT 1), 10.000);
INSERT IGNORE INTO products (sku, barcode, name, category_id, brand_id, base_unit_id, tax_rate_id, purchase_cost, sale_price, reorder_level, active)
VALUES ('SH-PNT-001', '890101000701', 'Asian Paints Apex Exterior Emulsion 4L', (SELECT id FROM categories WHERE name = 'Paints & Adhesives' LIMIT 1), (SELECT id FROM brands WHERE name = 'Asian Paints' LIMIT 1), (SELECT id FROM units WHERE symbol = 'pcs' LIMIT 1), @tax_28, 1180.00, 1560.00, 5.000, 1);
SET @p_paint4l = (SELECT id FROM products WHERE sku = 'SH-PNT-001' LIMIT 1);
INSERT IGNORE INTO products (sku, barcode, name, category_id, brand_id, base_unit_id, tax_rate_id, purchase_cost, sale_price, reorder_level, active)
VALUES ('SH-PNT-002', '890101000702', 'Pidilite Fevicol SH Wood Adhesive', (SELECT id FROM categories WHERE name = 'Paints & Adhesives' LIMIT 1), (SELECT id FROM brands WHERE name = 'Pidilite' LIMIT 1), (SELECT id FROM units WHERE symbol = 'kg' LIMIT 1), @tax_18, 210.00, 295.00, 10.000, 1);
SET @p_fevicol = (SELECT id FROM products WHERE sku = 'SH-PNT-002' LIMIT 1);
INSERT IGNORE INTO products (sku, barcode, name, category_id, brand_id, base_unit_id, tax_rate_id, purchase_cost, sale_price, reorder_level, active)
VALUES ('SH-LCK-001', '890101000801', 'Godrej Nav-Tal 7-Lever Padlock 65mm', (SELECT id FROM categories WHERE name = 'Locks & Door Hardware' LIMIT 1), (SELECT id FROM brands WHERE name = 'Godrej' LIMIT 1), (SELECT id FROM units WHERE symbol = 'pcs' LIMIT 1), @tax_18, 390.00, 540.00, 5.000, 1);
SET @p_padlock = (SELECT id FROM products WHERE sku = 'SH-LCK-001' LIMIT 1);
INSERT IGNORE INTO product_unit_conversions (product_id, unit_id, conversion_factor)
VALUES (@p_padlock, (SELECT id FROM units WHERE symbol = 'box' LIMIT 1), 6.000);
INSERT IGNORE INTO products (sku, barcode, name, category_id, brand_id, base_unit_id, tax_rate_id, purchase_cost, sale_price, reorder_level, active)
VALUES ('SH-SAF-001', '890101000901', 'Industrial HDPE Safety Helmet Yellow', (SELECT id FROM categories WHERE name = 'Safety & PPE' LIMIT 1), NULL, (SELECT id FROM units WHERE symbol = 'pcs' LIMIT 1), @tax_12, 110.00, 175.00, 10.000, 1);
SET @p_helmet = (SELECT id FROM products WHERE sku = 'SH-SAF-001' LIMIT 1);
INSERT IGNORE INTO product_unit_conversions (product_id, unit_id, conversion_factor)
VALUES (@p_helmet, (SELECT id FROM units WHERE symbol = 'doz' LIMIT 1), 12.000);
INSERT IGNORE INTO products (sku, barcode, name, category_id, brand_id, base_unit_id, tax_rate_id, purchase_cost, sale_price, reorder_level, active)
VALUES ('SH-GEN-001', '890101001001', 'GI Binding Wire 20 Gauge Coil', (SELECT id FROM categories WHERE name = 'General Hardware' LIMIT 1), NULL, (SELECT id FROM units WHERE symbol = 'kg' LIMIT 1), @tax_5, 68.00, 95.00, 25.000, 1);
SET @p_bindwire = (SELECT id FROM products WHERE sku = 'SH-GEN-001' LIMIT 1);
INSERT IGNORE INTO products (sku, barcode, name, category_id, brand_id, base_unit_id, tax_rate_id, purchase_cost, sale_price, reorder_level, active)
VALUES ('SH-LCK-999', '890101009999', 'Brass Rim Mortise Lock (Discontinued)', (SELECT id FROM categories WHERE name = 'Locks & Door Hardware' LIMIT 1), (SELECT id FROM brands WHERE name = 'Godrej' LIMIT 1), (SELECT id FROM units WHERE symbol = 'pcs' LIMIT 1), @tax_18, 450.00, 620.00, 2.000, 0);
SET @p_old_lock = (SELECT id FROM products WHERE sku = 'SH-LCK-999' LIMIT 1);

-- Ensure stock_balances rows exist for every product x location
INSERT IGNORE INTO stock_balances (product_id, location_id, quantity_on_hand)
SELECT p.id, sl.id, 0.000 FROM products p CROSS JOIN stock_locations sl;

-- ---------------------------------------------------------------------
-- 4. SUPPLIERS & CUSTOMERS
-- ---------------------------------------------------------------------
INSERT INTO suppliers (name, phone, email, gstin, address, payment_terms, active)
SELECT 'Ashirvad & Astral Agencies', '9823011223', 'orders@astralagencies.in', '27AABCA9021C1Z8', '18 Industrial Estate, Pimpri, Pune', 'Net 15 Days', TRUE FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM suppliers WHERE name = 'Ashirvad & Astral Agencies');
SET @sup_astral = (SELECT id FROM suppliers WHERE name = 'Ashirvad & Astral Agencies' LIMIT 1);
INSERT INTO suppliers (name, phone, email, gstin, address, payment_terms, active)
SELECT 'Bharat Steel & Fasteners Co.', '9823022334', 'sales@bharatsteelfasteners.in', '27AAACB4412D1Z2', 'Plot 42, Steel Market Yard, Pune', 'Net 30 Days', TRUE FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM suppliers WHERE name = 'Bharat Steel & Fasteners Co.');
SET @sup_steel = (SELECT id FROM suppliers WHERE name = 'Bharat Steel & Fasteners Co.' LIMIT 1);
INSERT INTO suppliers (name, phone, email, gstin, address, payment_terms, active)
SELECT 'Mahalaxmi Electrical & Tools Distributors', '9823033445', 'billing@mahalaxmitools.in', '27AAACM7788E1Z4', 'Shop 9, Budhwar Peth Electrical Market, Pune', 'Net 15 Days', TRUE FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM suppliers WHERE name = 'Mahalaxmi Electrical & Tools Distributors');
SET @sup_elec = (SELECT id FROM suppliers WHERE name = 'Mahalaxmi Electrical & Tools Distributors' LIMIT 1);
INSERT INTO suppliers (name, phone, email, gstin, address, payment_terms, active)
SELECT 'Deccan Paints & Adhesives Depot', '9823044556', 'dispatch@deccanpaints.in', '27AAACD6109F1Z1', '105 Timber & Paint Market, Pune', 'Immediate / 7 Days', TRUE FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM suppliers WHERE name = 'Deccan Paints & Adhesives Depot');
SET @sup_paint = (SELECT id FROM suppliers WHERE name = 'Deccan Paints & Adhesives Depot' LIMIT 1);
INSERT INTO customers (name, phone, gstin, address, credit_limit, active)
SELECT 'Patil Builders & Contractors', '9850112201', '27AABCP3311K1Z9', 'Site 4, Wakad Highway, Pune', 75000.00, TRUE FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM customers WHERE name = 'Patil Builders & Contractors');
SET @cust_patil = (SELECT id FROM customers WHERE name = 'Patil Builders & Contractors' LIMIT 1);
INSERT INTO customers (name, phone, gstin, address, credit_limit, active)
SELECT 'Sai Plumbing Works', '9850112202', NULL, 'Shop 3, Katraj Chowk, Pune', 25000.00, TRUE FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM customers WHERE name = 'Sai Plumbing Works');
SET @cust_sai = (SELECT id FROM customers WHERE name = 'Sai Plumbing Works' LIMIT 1);
INSERT INTO customers (name, phone, gstin, address, credit_limit, active)
SELECT 'Rathod Electricals & Interiors', '9850112203', '27AAECR8822L1Z3', '22 MG Road, Camp, Pune', 40000.00, TRUE FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM customers WHERE name = 'Rathod Electricals & Interiors');
SET @cust_rathod = (SELECT id FROM customers WHERE name = 'Rathod Electricals & Interiors' LIMIT 1);
INSERT INTO customers (name, phone, gstin, address, credit_limit, active)
SELECT 'Deshmukh Construction Pvt Ltd', '9850112204', '27AABCD1920M1Z7', 'Baner Balewadi High Street, Pune', 150000.00, TRUE FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM customers WHERE name = 'Deshmukh Construction Pvt Ltd');
SET @cust_deshmukh = (SELECT id FROM customers WHERE name = 'Deshmukh Construction Pvt Ltd' LIMIT 1);
INSERT INTO customers (name, phone, gstin, address, credit_limit, active)
SELECT 'Kulkarni Metal Fabrication', '9850112205', NULL, 'Shed 7, Bhosari MIDC, Pune', 30000.00, TRUE FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM customers WHERE name = 'Kulkarni Metal Fabrication');
SET @cust_kulkarni = (SELECT id FROM customers WHERE name = 'Kulkarni Metal Fabrication' LIMIT 1);
INSERT INTO customers (name, phone, gstin, address, credit_limit, active)
SELECT 'Suresh Jadhav (Mason & Contractor)', '9850112206', NULL, 'Narhe Gaon, Pune', 15000.00, TRUE FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM customers WHERE name = 'Suresh Jadhav (Mason & Contractor)');
SET @cust_jadhav = (SELECT id FROM customers WHERE name = 'Suresh Jadhav (Mason & Contractor)' LIMIT 1);

-- ---------------------------------------------------------------------
-- 5. OPENING STOCK MOVEMENTS
-- ---------------------------------------------------------------------
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_cpvc_1, @loc_MAIN, 'OPENING', 40.000, 'PRODUCT', @p_cpvc_1, 'Opening hardware stock at setup', @admin_id, DATE_SUB(NOW(), INTERVAL 20 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PRODUCT' AND reference_id = @p_cpvc_1 AND location_id = @loc_MAIN AND movement_type = 'OPENING');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_cpvc_1, @loc_GODOWN, 'OPENING', 120.000, 'PRODUCT', @p_cpvc_1, 'Opening hardware stock at setup', @admin_id, DATE_SUB(NOW(), INTERVAL 20 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PRODUCT' AND reference_id = @p_cpvc_1 AND location_id = @loc_GODOWN AND movement_type = 'OPENING');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_upvc_2, @loc_MAIN, 'OPENING', 20.000, 'PRODUCT', @p_upvc_2, 'Opening hardware stock at setup', @admin_id, DATE_SUB(NOW(), INTERVAL 20 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PRODUCT' AND reference_id = @p_upvc_2 AND location_id = @loc_MAIN AND movement_type = 'OPENING');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_upvc_2, @loc_GODOWN, 'OPENING', 75.000, 'PRODUCT', @p_upvc_2, 'Opening hardware stock at setup', @admin_id, DATE_SUB(NOW(), INTERVAL 20 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PRODUCT' AND reference_id = @p_upvc_2 AND location_id = @loc_GODOWN AND movement_type = 'OPENING');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_elbow, @loc_MAIN, 'OPENING', 240.000, 'PRODUCT', @p_elbow, 'Opening hardware stock at setup', @admin_id, DATE_SUB(NOW(), INTERVAL 20 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PRODUCT' AND reference_id = @p_elbow AND location_id = @loc_MAIN AND movement_type = 'OPENING');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_elbow, @loc_COUNTER, 'OPENING', 100.000, 'PRODUCT', @p_elbow, 'Opening hardware stock at setup', @admin_id, DATE_SUB(NOW(), INTERVAL 20 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PRODUCT' AND reference_id = @p_elbow AND location_id = @loc_COUNTER AND movement_type = 'OPENING');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_valve, @loc_MAIN, 'OPENING', 35.000, 'PRODUCT', @p_valve, 'Opening hardware stock at setup', @admin_id, DATE_SUB(NOW(), INTERVAL 20 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PRODUCT' AND reference_id = @p_valve AND location_id = @loc_MAIN AND movement_type = 'OPENING');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_teflon, @loc_MAIN, 'OPENING', 160.000, 'PRODUCT', @p_teflon, 'Opening hardware stock at setup', @admin_id, DATE_SUB(NOW(), INTERVAL 20 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PRODUCT' AND reference_id = @p_teflon AND location_id = @loc_MAIN AND movement_type = 'OPENING');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_teflon, @loc_COUNTER, 'OPENING', 60.000, 'PRODUCT', @p_teflon, 'Opening hardware stock at setup', @admin_id, DATE_SUB(NOW(), INTERVAL 20 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PRODUCT' AND reference_id = @p_teflon AND location_id = @loc_COUNTER AND movement_type = 'OPENING');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_ms_tube, @loc_MAIN, 'OPENING', 80.000, 'PRODUCT', @p_ms_tube, 'Opening hardware stock at setup', @admin_id, DATE_SUB(NOW(), INTERVAL 20 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PRODUCT' AND reference_id = @p_ms_tube AND location_id = @loc_MAIN AND movement_type = 'OPENING');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_ms_tube, @loc_GODOWN, 'OPENING', 450.000, 'PRODUCT', @p_ms_tube, 'Opening hardware stock at setup', @admin_id, DATE_SUB(NOW(), INTERVAL 20 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PRODUCT' AND reference_id = @p_ms_tube AND location_id = @loc_GODOWN AND movement_type = 'OPENING');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_tmt_12, @loc_GODOWN, 'OPENING', 950.000, 'PRODUCT', @p_tmt_12, 'Opening hardware stock at setup', @admin_id, DATE_SUB(NOW(), INTERVAL 20 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PRODUCT' AND reference_id = @p_tmt_12 AND location_id = @loc_GODOWN AND movement_type = 'OPENING');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_cement, @loc_GODOWN, 'OPENING', 18.000, 'PRODUCT', @p_cement, 'Opening hardware stock at setup', @admin_id, DATE_SUB(NOW(), INTERVAL 20 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PRODUCT' AND reference_id = @p_cement AND location_id = @loc_GODOWN AND movement_type = 'OPENING');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_fixit, @loc_MAIN, 'OPENING', 36.000, 'PRODUCT', @p_fixit, 'Opening hardware stock at setup', @admin_id, DATE_SUB(NOW(), INTERVAL 20 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PRODUCT' AND reference_id = @p_fixit AND location_id = @loc_MAIN AND movement_type = 'OPENING');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_bolt_m10, @loc_MAIN, 'OPENING', 600.000, 'PRODUCT', @p_bolt_m10, 'Opening hardware stock at setup', @admin_id, DATE_SUB(NOW(), INTERVAL 20 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PRODUCT' AND reference_id = @p_bolt_m10 AND location_id = @loc_MAIN AND movement_type = 'OPENING');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_bolt_m10, @loc_COUNTER, 'OPENING', 400.000, 'PRODUCT', @p_bolt_m10, 'Opening hardware stock at setup', @admin_id, DATE_SUB(NOW(), INTERVAL 20 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PRODUCT' AND reference_id = @p_bolt_m10 AND location_id = @loc_COUNTER AND movement_type = 'OPENING');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_washer, @loc_MAIN, 'OPENING', 50.000, 'PRODUCT', @p_washer, 'Opening hardware stock at setup', @admin_id, DATE_SUB(NOW(), INTERVAL 20 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PRODUCT' AND reference_id = @p_washer AND location_id = @loc_MAIN AND movement_type = 'OPENING');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_gypsum, @loc_MAIN, 'OPENING', 70.000, 'PRODUCT', @p_gypsum, 'Opening hardware stock at setup', @admin_id, DATE_SUB(NOW(), INTERVAL 20 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PRODUCT' AND reference_id = @p_gypsum AND location_id = @loc_MAIN AND movement_type = 'OPENING');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_roofnail, @loc_MAIN, 'OPENING', 45.000, 'PRODUCT', @p_roofnail, 'Opening hardware stock at setup', @admin_id, DATE_SUB(NOW(), INTERVAL 20 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PRODUCT' AND reference_id = @p_roofnail AND location_id = @loc_MAIN AND movement_type = 'OPENING');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_roofnail, @loc_GODOWN, 'OPENING', 50.000, 'PRODUCT', @p_roofnail, 'Opening hardware stock at setup', @admin_id, DATE_SUB(NOW(), INTERVAL 20 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PRODUCT' AND reference_id = @p_roofnail AND location_id = @loc_GODOWN AND movement_type = 'OPENING');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_hammer, @loc_MAIN, 'OPENING', 18.000, 'PRODUCT', @p_hammer, 'Opening hardware stock at setup', @admin_id, DATE_SUB(NOW(), INTERVAL 20 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PRODUCT' AND reference_id = @p_hammer AND location_id = @loc_MAIN AND movement_type = 'OPENING');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_hammer, @loc_COUNTER, 'OPENING', 12.000, 'PRODUCT', @p_hammer, 'Opening hardware stock at setup', @admin_id, DATE_SUB(NOW(), INTERVAL 20 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PRODUCT' AND reference_id = @p_hammer AND location_id = @loc_COUNTER AND movement_type = 'OPENING');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_screwdrv, @loc_MAIN, 'OPENING', 24.000, 'PRODUCT', @p_screwdrv, 'Opening hardware stock at setup', @admin_id, DATE_SUB(NOW(), INTERVAL 20 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PRODUCT' AND reference_id = @p_screwdrv AND location_id = @loc_MAIN AND movement_type = 'OPENING');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_screwdrv, @loc_COUNTER, 'OPENING', 16.000, 'PRODUCT', @p_screwdrv, 'Opening hardware stock at setup', @admin_id, DATE_SUB(NOW(), INTERVAL 20 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PRODUCT' AND reference_id = @p_screwdrv AND location_id = @loc_COUNTER AND movement_type = 'OPENING');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_spanner, @loc_MAIN, 'OPENING', 10.000, 'PRODUCT', @p_spanner, 'Opening hardware stock at setup', @admin_id, DATE_SUB(NOW(), INTERVAL 20 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PRODUCT' AND reference_id = @p_spanner AND location_id = @loc_MAIN AND movement_type = 'OPENING');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_spanner, @loc_COUNTER, 'OPENING', 6.000, 'PRODUCT', @p_spanner, 'Opening hardware stock at setup', @admin_id, DATE_SUB(NOW(), INTERVAL 20 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PRODUCT' AND reference_id = @p_spanner AND location_id = @loc_COUNTER AND movement_type = 'OPENING');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_drill, @loc_MAIN, 'OPENING', 4.000, 'PRODUCT', @p_drill, 'Opening hardware stock at setup', @admin_id, DATE_SUB(NOW(), INTERVAL 20 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PRODUCT' AND reference_id = @p_drill AND location_id = @loc_MAIN AND movement_type = 'OPENING');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_disc, @loc_MAIN, 'OPENING', 150.000, 'PRODUCT', @p_disc, 'Opening hardware stock at setup', @admin_id, DATE_SUB(NOW(), INTERVAL 20 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PRODUCT' AND reference_id = @p_disc AND location_id = @loc_MAIN AND movement_type = 'OPENING');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_disc, @loc_COUNTER, 'OPENING', 75.000, 'PRODUCT', @p_disc, 'Opening hardware stock at setup', @admin_id, DATE_SUB(NOW(), INTERVAL 20 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PRODUCT' AND reference_id = @p_disc AND location_id = @loc_COUNTER AND movement_type = 'OPENING');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_wire15, @loc_MAIN, 'OPENING', 360.000, 'PRODUCT', @p_wire15, 'Opening hardware stock at setup', @admin_id, DATE_SUB(NOW(), INTERVAL 20 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PRODUCT' AND reference_id = @p_wire15 AND location_id = @loc_MAIN AND movement_type = 'OPENING');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_wire15, @loc_COUNTER, 'OPENING', 270.000, 'PRODUCT', @p_wire15, 'Opening hardware stock at setup', @admin_id, DATE_SUB(NOW(), INTERVAL 20 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PRODUCT' AND reference_id = @p_wire15 AND location_id = @loc_COUNTER AND movement_type = 'OPENING');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_cable25, @loc_MAIN, 'OPENING', 60.000, 'PRODUCT', @p_cable25, 'Opening hardware stock at setup', @admin_id, DATE_SUB(NOW(), INTERVAL 20 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PRODUCT' AND reference_id = @p_cable25 AND location_id = @loc_MAIN AND movement_type = 'OPENING');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_socket, @loc_MAIN, 'OPENING', 45.000, 'PRODUCT', @p_socket, 'Opening hardware stock at setup', @admin_id, DATE_SUB(NOW(), INTERVAL 20 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PRODUCT' AND reference_id = @p_socket AND location_id = @loc_MAIN AND movement_type = 'OPENING');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_socket, @loc_COUNTER, 'OPENING', 35.000, 'PRODUCT', @p_socket, 'Opening hardware stock at setup', @admin_id, DATE_SUB(NOW(), INTERVAL 20 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PRODUCT' AND reference_id = @p_socket AND location_id = @loc_COUNTER AND movement_type = 'OPENING');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_paint4l, @loc_MAIN, 'OPENING', 18.000, 'PRODUCT', @p_paint4l, 'Opening hardware stock at setup', @admin_id, DATE_SUB(NOW(), INTERVAL 20 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PRODUCT' AND reference_id = @p_paint4l AND location_id = @loc_MAIN AND movement_type = 'OPENING');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_fevicol, @loc_MAIN, 'OPENING', 32.000, 'PRODUCT', @p_fevicol, 'Opening hardware stock at setup', @admin_id, DATE_SUB(NOW(), INTERVAL 20 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PRODUCT' AND reference_id = @p_fevicol AND location_id = @loc_MAIN AND movement_type = 'OPENING');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_padlock, @loc_MAIN, 'OPENING', 5.000, 'PRODUCT', @p_padlock, 'Opening hardware stock at setup', @admin_id, DATE_SUB(NOW(), INTERVAL 20 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PRODUCT' AND reference_id = @p_padlock AND location_id = @loc_MAIN AND movement_type = 'OPENING');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_helmet, @loc_MAIN, 'OPENING', 40.000, 'PRODUCT', @p_helmet, 'Opening hardware stock at setup', @admin_id, DATE_SUB(NOW(), INTERVAL 20 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PRODUCT' AND reference_id = @p_helmet AND location_id = @loc_MAIN AND movement_type = 'OPENING');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_bindwire, @loc_MAIN, 'OPENING', 40.000, 'PRODUCT', @p_bindwire, 'Opening hardware stock at setup', @admin_id, DATE_SUB(NOW(), INTERVAL 20 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PRODUCT' AND reference_id = @p_bindwire AND location_id = @loc_MAIN AND movement_type = 'OPENING');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_bindwire, @loc_GODOWN, 'OPENING', 60.000, 'PRODUCT', @p_bindwire, 'Opening hardware stock at setup', @admin_id, DATE_SUB(NOW(), INTERVAL 20 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PRODUCT' AND reference_id = @p_bindwire AND location_id = @loc_GODOWN AND movement_type = 'OPENING');

-- ---------------------------------------------------------------------
-- 6. PROCUREMENT (Purchase Invoices, Payments & Purchase Returns)
-- ---------------------------------------------------------------------
INSERT IGNORE INTO purchase_invoices (purchase_no, supplier_id, supplier_invoice_no, invoice_date, location_id, total_amount, status, created_by, created_at)
VALUES ('PUR-0001', @sup_astral, 'AST-26-881', DATE_SUB(CURDATE(), INTERVAL 11 DAY), @loc_MAIN, 27258.00, 'POSTED', @admin_id, DATE_SUB(NOW(), INTERVAL 11 DAY));
SET @pur_1 = (SELECT id FROM purchase_invoices WHERE purchase_no = 'PUR-0001' LIMIT 1);
INSERT INTO purchase_invoice_items (purchase_id, product_id, quantity, unit_cost, discount_amount, tax_amount, line_total)
SELECT @pur_1, @p_cpvc_1, 60.000, 215.00, 0.00, 2322.00, 15222.00 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM purchase_invoice_items WHERE purchase_id = @pur_1 AND product_id = @p_cpvc_1);
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_cpvc_1, @loc_MAIN, 'PURCHASE', 60.000, 'PURCHASE_INVOICE', @pur_1, 'Purchase PUR-0001', @admin_id, DATE_SUB(NOW(), INTERVAL 11 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PURCHASE_INVOICE' AND reference_id = @pur_1 AND product_id = @p_cpvc_1 AND movement_type = 'PURCHASE');
INSERT INTO purchase_invoice_items (purchase_id, product_id, quantity, unit_cost, discount_amount, tax_amount, line_total)
SELECT @pur_1, @p_elbow, 200.000, 22.00, 0.00, 792.00, 5192.00 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM purchase_invoice_items WHERE purchase_id = @pur_1 AND product_id = @p_elbow);
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_elbow, @loc_MAIN, 'PURCHASE', 200.000, 'PURCHASE_INVOICE', @pur_1, 'Purchase PUR-0001', @admin_id, DATE_SUB(NOW(), INTERVAL 11 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PURCHASE_INVOICE' AND reference_id = @pur_1 AND product_id = @p_elbow AND movement_type = 'PURCHASE');
INSERT INTO purchase_invoice_items (purchase_id, product_id, quantity, unit_cost, discount_amount, tax_amount, line_total)
SELECT @pur_1, @p_valve, 20.000, 290.00, 0.00, 1044.00, 6844.00 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM purchase_invoice_items WHERE purchase_id = @pur_1 AND product_id = @p_valve);
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_valve, @loc_MAIN, 'PURCHASE', 20.000, 'PURCHASE_INVOICE', @pur_1, 'Purchase PUR-0001', @admin_id, DATE_SUB(NOW(), INTERVAL 11 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PURCHASE_INVOICE' AND reference_id = @pur_1 AND product_id = @p_valve AND movement_type = 'PURCHASE');
INSERT IGNORE INTO purchase_invoices (purchase_no, supplier_id, supplier_invoice_no, invoice_date, location_id, total_amount, status, created_by, created_at)
VALUES ('PUR-0002', @sup_steel, 'BSF-26-412', DATE_SUB(CURDATE(), INTERVAL 8 DAY), @loc_GODOWN, 47200.00, 'POSTED', @admin_id, DATE_SUB(NOW(), INTERVAL 8 DAY));
SET @pur_2 = (SELECT id FROM purchase_invoices WHERE purchase_no = 'PUR-0002' LIMIT 1);
INSERT INTO purchase_invoice_items (purchase_id, product_id, quantity, unit_cost, discount_amount, tax_amount, line_total)
SELECT @pur_2, @p_ms_tube, 250.000, 42.00, 0.00, 1890.00, 12390.00 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM purchase_invoice_items WHERE purchase_id = @pur_2 AND product_id = @p_ms_tube);
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_ms_tube, @loc_GODOWN, 'PURCHASE', 250.000, 'PURCHASE_INVOICE', @pur_2, 'Purchase PUR-0002', @admin_id, DATE_SUB(NOW(), INTERVAL 8 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PURCHASE_INVOICE' AND reference_id = @pur_2 AND product_id = @p_ms_tube AND movement_type = 'PURCHASE');
INSERT INTO purchase_invoice_items (purchase_id, product_id, quantity, unit_cost, discount_amount, tax_amount, line_total)
SELECT @pur_2, @p_tmt_12, 400.000, 61.00, 400.00, 4320.00, 28320.00 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM purchase_invoice_items WHERE purchase_id = @pur_2 AND product_id = @p_tmt_12);
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_tmt_12, @loc_GODOWN, 'PURCHASE', 400.000, 'PURCHASE_INVOICE', @pur_2, 'Purchase PUR-0002', @admin_id, DATE_SUB(NOW(), INTERVAL 8 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PURCHASE_INVOICE' AND reference_id = @pur_2 AND product_id = @p_tmt_12 AND movement_type = 'PURCHASE');
INSERT INTO purchase_invoice_items (purchase_id, product_id, quantity, unit_cost, discount_amount, tax_amount, line_total)
SELECT @pur_2, @p_bolt_m10, 500.000, 11.00, 0.00, 990.00, 6490.00 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM purchase_invoice_items WHERE purchase_id = @pur_2 AND product_id = @p_bolt_m10);
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_bolt_m10, @loc_GODOWN, 'PURCHASE', 500.000, 'PURCHASE_INVOICE', @pur_2, 'Purchase PUR-0002', @admin_id, DATE_SUB(NOW(), INTERVAL 8 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PURCHASE_INVOICE' AND reference_id = @pur_2 AND product_id = @p_bolt_m10 AND movement_type = 'PURCHASE');
INSERT IGNORE INTO purchase_invoices (purchase_no, supplier_id, supplier_invoice_no, invoice_date, location_id, total_amount, status, created_by, created_at)
VALUES ('PUR-0003', @sup_elec, 'MET-26-195', DATE_SUB(CURDATE(), INTERVAL 5 DAY), @loc_MAIN, 15369.50, 'POSTED', @admin_id, DATE_SUB(NOW(), INTERVAL 5 DAY));
SET @pur_3 = (SELECT id FROM purchase_invoices WHERE purchase_no = 'PUR-0003' LIMIT 1);
INSERT INTO purchase_invoice_items (purchase_id, product_id, quantity, unit_cost, discount_amount, tax_amount, line_total)
SELECT @pur_3, @p_wire15, 450.000, 16.50, 0.00, 1336.50, 8761.50 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM purchase_invoice_items WHERE purchase_id = @pur_3 AND product_id = @p_wire15);
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_wire15, @loc_MAIN, 'PURCHASE', 450.000, 'PURCHASE_INVOICE', @pur_3, 'Purchase PUR-0003', @admin_id, DATE_SUB(NOW(), INTERVAL 5 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PURCHASE_INVOICE' AND reference_id = @pur_3 AND product_id = @p_wire15 AND movement_type = 'PURCHASE');
INSERT INTO purchase_invoice_items (purchase_id, product_id, quantity, unit_cost, discount_amount, tax_amount, line_total)
SELECT @pur_3, @p_disc, 100.000, 24.00, 0.00, 432.00, 2832.00 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM purchase_invoice_items WHERE purchase_id = @pur_3 AND product_id = @p_disc);
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_disc, @loc_MAIN, 'PURCHASE', 100.000, 'PURCHASE_INVOICE', @pur_3, 'Purchase PUR-0003', @admin_id, DATE_SUB(NOW(), INTERVAL 5 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PURCHASE_INVOICE' AND reference_id = @pur_3 AND product_id = @p_disc AND movement_type = 'PURCHASE');
INSERT INTO purchase_invoice_items (purchase_id, product_id, quantity, unit_cost, discount_amount, tax_amount, line_total)
SELECT @pur_3, @p_hammer, 10.000, 320.00, 0.00, 576.00, 3776.00 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM purchase_invoice_items WHERE purchase_id = @pur_3 AND product_id = @p_hammer);
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_hammer, @loc_MAIN, 'PURCHASE', 10.000, 'PURCHASE_INVOICE', @pur_3, 'Purchase PUR-0003', @admin_id, DATE_SUB(NOW(), INTERVAL 5 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PURCHASE_INVOICE' AND reference_id = @pur_3 AND product_id = @p_hammer AND movement_type = 'PURCHASE');
INSERT IGNORE INTO purchase_invoices (purchase_no, supplier_id, supplier_invoice_no, invoice_date, location_id, total_amount, status, created_by, created_at)
VALUES ('PUR-0004', @sup_paint, 'DPD-26-731', DATE_SUB(CURDATE(), INTERVAL 2 DAY), @loc_MAIN, 27655.00, 'POSTED', @admin_id, DATE_SUB(NOW(), INTERVAL 2 DAY));
SET @pur_4 = (SELECT id FROM purchase_invoices WHERE purchase_no = 'PUR-0004' LIMIT 1);
INSERT INTO purchase_invoice_items (purchase_id, product_id, quantity, unit_cost, discount_amount, tax_amount, line_total)
SELECT @pur_4, @p_paint4l, 12.000, 1180.00, 160.00, 3920.00, 17920.00 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM purchase_invoice_items WHERE purchase_id = @pur_4 AND product_id = @p_paint4l);
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_paint4l, @loc_MAIN, 'PURCHASE', 12.000, 'PURCHASE_INVOICE', @pur_4, 'Purchase PUR-0004', @admin_id, DATE_SUB(NOW(), INTERVAL 2 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PURCHASE_INVOICE' AND reference_id = @pur_4 AND product_id = @p_paint4l AND movement_type = 'PURCHASE');
INSERT INTO purchase_invoice_items (purchase_id, product_id, quantity, unit_cost, discount_amount, tax_amount, line_total)
SELECT @pur_4, @p_fevicol, 25.000, 210.00, 0.00, 945.00, 6195.00 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM purchase_invoice_items WHERE purchase_id = @pur_4 AND product_id = @p_fevicol);
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_fevicol, @loc_MAIN, 'PURCHASE', 25.000, 'PURCHASE_INVOICE', @pur_4, 'Purchase PUR-0004', @admin_id, DATE_SUB(NOW(), INTERVAL 2 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PURCHASE_INVOICE' AND reference_id = @pur_4 AND product_id = @p_fevicol AND movement_type = 'PURCHASE');
INSERT INTO purchase_invoice_items (purchase_id, product_id, quantity, unit_cost, discount_amount, tax_amount, line_total)
SELECT @pur_4, @p_fixit, 24.000, 125.00, 0.00, 540.00, 3540.00 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM purchase_invoice_items WHERE purchase_id = @pur_4 AND product_id = @p_fixit);
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_fixit, @loc_MAIN, 'PURCHASE', 24.000, 'PURCHASE_INVOICE', @pur_4, 'Purchase PUR-0004', @admin_id, DATE_SUB(NOW(), INTERVAL 2 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PURCHASE_INVOICE' AND reference_id = @pur_4 AND product_id = @p_fixit AND movement_type = 'PURCHASE');
INSERT IGNORE INTO purchase_invoices (purchase_no, supplier_id, supplier_invoice_no, invoice_date, location_id, total_amount, status, created_by, created_at)
VALUES ('PUR-0005', @sup_elec, 'MET-26-221', DATE_SUB(CURDATE(), INTERVAL 1 DAY), @loc_COUNTER, 24190.00, 'DRAFT', @admin_id, DATE_SUB(NOW(), INTERVAL 1 DAY));
SET @pur_5 = (SELECT id FROM purchase_invoices WHERE purchase_no = 'PUR-0005' LIMIT 1);
INSERT INTO purchase_invoice_items (purchase_id, product_id, quantity, unit_cost, discount_amount, tax_amount, line_total)
SELECT @pur_5, @p_drill, 6.000, 2450.00, 0.00, 2646.00, 17346.00 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM purchase_invoice_items WHERE purchase_id = @pur_5 AND product_id = @p_drill);
INSERT INTO purchase_invoice_items (purchase_id, product_id, quantity, unit_cost, discount_amount, tax_amount, line_total)
SELECT @pur_5, @p_socket, 40.000, 145.00, 0.00, 1044.00, 6844.00 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM purchase_invoice_items WHERE purchase_id = @pur_5 AND product_id = @p_socket);
INSERT IGNORE INTO purchase_invoices (purchase_no, supplier_id, supplier_invoice_no, invoice_date, location_id, total_amount, status, created_by, created_at)
VALUES ('PUR-0006', @sup_steel, 'BSF-26-440', DATE_SUB(CURDATE(), INTERVAL 9 DAY), @loc_MAIN, 4484.00, 'CANCELLED', @admin_id, DATE_SUB(NOW(), INTERVAL 9 DAY));
SET @pur_6 = (SELECT id FROM purchase_invoices WHERE purchase_no = 'PUR-0006' LIMIT 1);
INSERT INTO purchase_invoice_items (purchase_id, product_id, quantity, unit_cost, discount_amount, tax_amount, line_total)
SELECT @pur_6, @p_roofnail, 40.000, 95.00, 0.00, 684.00, 4484.00 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM purchase_invoice_items WHERE purchase_id = @pur_6 AND product_id = @p_roofnail);
INSERT INTO supplier_payments (supplier_id, purchase_id, amount, payment_mode, paid_at, created_by)
SELECT @sup_astral, @pur_1, 25000.00, 'BANK_TRANSFER', DATE_SUB(NOW(), INTERVAL 9 DAY), @admin_id FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM supplier_payments WHERE supplier_id = @sup_astral AND purchase_id = @pur_1 AND amount = 25000.00);
INSERT INTO supplier_payments (supplier_id, purchase_id, amount, payment_mode, paid_at, created_by)
SELECT @sup_steel, @pur_2, 30000.00, 'CHEQUE', DATE_SUB(NOW(), INTERVAL 6 DAY), @admin_id FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM supplier_payments WHERE supplier_id = @sup_steel AND purchase_id = @pur_2 AND amount = 30000.00);
INSERT INTO supplier_payments (supplier_id, purchase_id, amount, payment_mode, paid_at, created_by)
SELECT @sup_elec, @pur_3, 15364.50, 'UPI', DATE_SUB(NOW(), INTERVAL 4 DAY), @admin_id FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM supplier_payments WHERE supplier_id = @sup_elec AND purchase_id = @pur_3 AND amount = 15364.50);
INSERT INTO supplier_payments (supplier_id, purchase_id, amount, payment_mode, paid_at, created_by)
SELECT @sup_paint, @pur_4, 12000.00, 'BANK_TRANSFER', DATE_SUB(NOW(), INTERVAL 1 DAY), @admin_id FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM supplier_payments WHERE supplier_id = @sup_paint AND purchase_id = @pur_4 AND amount = 12000.00);
INSERT IGNORE INTO purchase_returns (return_no, supplier_id, purchase_id, total_amount, status, created_by, created_at)
VALUES ('PRT-0001', @sup_astral, @pur_1, 440.00, 'POSTED', @admin_id, DATE_SUB(NOW(), INTERVAL 10 DAY));
SET @prt_1 = (SELECT id FROM purchase_returns WHERE return_no = 'PRT-0001' LIMIT 1);
INSERT INTO purchase_return_items (return_id, product_id, quantity, unit_cost)
SELECT @prt_1, @p_elbow, 20.000, 22.00 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM purchase_return_items WHERE return_id = @prt_1 AND product_id = @p_elbow);
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_elbow, @loc_MAIN, 'PURCHASE_RETURN', -20.000, 'PURCHASE_RETURN', @prt_1, 'Purchase return PRT-0001', @admin_id, DATE_SUB(NOW(), INTERVAL 10 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PURCHASE_RETURN' AND reference_id = @prt_1 AND product_id = @p_elbow AND movement_type = 'PURCHASE_RETURN');
INSERT IGNORE INTO purchase_returns (return_no, supplier_id, purchase_id, total_amount, status, created_by, created_at)
VALUES ('PRT-0002', @sup_paint, @pur_4, 2360.00, 'POSTED', @admin_id, DATE_SUB(NOW(), INTERVAL 1 DAY));
SET @prt_2 = (SELECT id FROM purchase_returns WHERE return_no = 'PRT-0002' LIMIT 1);
INSERT INTO purchase_return_items (return_id, product_id, quantity, unit_cost)
SELECT @prt_2, @p_paint4l, 2.000, 1180.00 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM purchase_return_items WHERE return_id = @prt_2 AND product_id = @p_paint4l);
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_paint4l, @loc_MAIN, 'PURCHASE_RETURN', -2.000, 'PURCHASE_RETURN', @prt_2, 'Purchase return PRT-0002', @admin_id, DATE_SUB(NOW(), INTERVAL 1 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'PURCHASE_RETURN' AND reference_id = @prt_2 AND product_id = @p_paint4l AND movement_type = 'PURCHASE_RETURN');

-- ---------------------------------------------------------------------
-- 7. STOCK ADJUSTMENTS
-- ---------------------------------------------------------------------
INSERT IGNORE INTO stock_adjustments (adjustment_no, reason, status, created_by, approved_by, created_at)
VALUES ('ADJ-0001', 'Physical stock verification surplus', 'POSTED', @admin_id, @admin_id, DATE_SUB(NOW(), INTERVAL 6 DAY));
SET @adj_1 = (SELECT id FROM stock_adjustments WHERE adjustment_no = 'ADJ-0001' LIMIT 1);
INSERT INTO stock_adjustment_items (adjustment_id, product_id, quantity_delta)
SELECT @adj_1, @p_teflon, 10.000 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_adjustment_items WHERE adjustment_id = @adj_1 AND product_id = @p_teflon);
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_teflon, @loc_MAIN, 'ADJUSTMENT', 10.000, 'STOCK_ADJUSTMENT', @adj_1, 'ADJ-0001: Physical stock verification surplus', @admin_id, DATE_SUB(NOW(), INTERVAL 6 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'STOCK_ADJUSTMENT' AND reference_id = @adj_1 AND product_id = @p_teflon);
INSERT INTO stock_adjustment_items (adjustment_id, product_id, quantity_delta)
SELECT @adj_1, @p_washer, 4.000 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_adjustment_items WHERE adjustment_id = @adj_1 AND product_id = @p_washer);
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_washer, @loc_MAIN, 'ADJUSTMENT', 4.000, 'STOCK_ADJUSTMENT', @adj_1, 'ADJ-0001: Physical stock verification surplus', @admin_id, DATE_SUB(NOW(), INTERVAL 6 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'STOCK_ADJUSTMENT' AND reference_id = @adj_1 AND product_id = @p_washer);
INSERT IGNORE INTO stock_adjustments (adjustment_no, reason, status, created_by, approved_by, created_at)
VALUES ('ADJ-0002', 'Damaged cement bag moisture spoilage', 'POSTED', @admin_id, @admin_id, DATE_SUB(NOW(), INTERVAL 3 DAY));
SET @adj_2 = (SELECT id FROM stock_adjustments WHERE adjustment_no = 'ADJ-0002' LIMIT 1);
INSERT INTO stock_adjustment_items (adjustment_id, product_id, quantity_delta)
SELECT @adj_2, @p_cement, -2.000 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_adjustment_items WHERE adjustment_id = @adj_2 AND product_id = @p_cement);
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_cement, @loc_GODOWN, 'DAMAGE', -2.000, 'STOCK_ADJUSTMENT', @adj_2, 'ADJ-0002: Damaged cement bag moisture spoilage', @admin_id, DATE_SUB(NOW(), INTERVAL 3 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'STOCK_ADJUSTMENT' AND reference_id = @adj_2 AND product_id = @p_cement);
INSERT IGNORE INTO stock_adjustments (adjustment_no, reason, status, created_by, approved_by, created_at)
VALUES ('ADJ-0003', 'Showroom counter audit count ready to post', 'APPROVED', @admin_id, @admin_id, DATE_SUB(NOW(), INTERVAL 1 DAY));
SET @adj_3 = (SELECT id FROM stock_adjustments WHERE adjustment_no = 'ADJ-0003' LIMIT 1);
INSERT INTO stock_adjustment_items (adjustment_id, product_id, quantity_delta)
SELECT @adj_3, @p_disc, 5.000 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_adjustment_items WHERE adjustment_id = @adj_3 AND product_id = @p_disc);
INSERT IGNORE INTO stock_adjustments (adjustment_no, reason, status, created_by, approved_by, created_at)
VALUES ('ADJ-0004', 'Broken pipe fitting shelf count correction', 'PENDING', @admin_id, NULL, DATE_SUB(NOW(), INTERVAL 0 DAY));
SET @adj_4 = (SELECT id FROM stock_adjustments WHERE adjustment_no = 'ADJ-0004' LIMIT 1);
INSERT INTO stock_adjustment_items (adjustment_id, product_id, quantity_delta)
SELECT @adj_4, @p_elbow, -5.000 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_adjustment_items WHERE adjustment_id = @adj_4 AND product_id = @p_elbow);

-- ---------------------------------------------------------------------
-- 8. SALES INVOICES, PAYMENTS & RETURNS
-- ---------------------------------------------------------------------
INSERT IGNORE INTO sales_invoices (invoice_no, customer_id, invoice_date, subtotal, discount_amount, tax_amount, grand_total, paid_amount, balance_due, status, idempotency_key, created_by, created_at)
VALUES ('INV-0001', @cust_patil, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 12 DAY), INTERVAL 10 HOUR), 6030.00, 0.00, 1085.40, 7115.40, 7115.40, 0.00, 'COMPLETED', 'seed-inv-0001', @seller_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 12 DAY), INTERVAL 10 HOUR));
SET @inv_01 = (SELECT id FROM sales_invoices WHERE invoice_no = 'INV-0001' LIMIT 1);
INSERT INTO sales_invoice_items (invoice_id, product_id, product_name_snapshot, sku_snapshot, unit_snapshot, quantity, unit_price, discount_amount, tax_rate_snapshot, line_total)
SELECT @inv_01, @p_cpvc_1, 'Astral CPVC Pipe 1 Inch (3m Length)', 'SH-PLB-001', 'pcs', 10.000, 295.00, 0.00, 18.0000, 3481.00 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_invoice_items WHERE invoice_id = @inv_01 AND product_id = @p_cpvc_1 AND unit_snapshot = 'pcs');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_cpvc_1, @loc_MAIN, 'SALE', -10.000, 'SALES_INVOICE', @inv_01, 'Sale INV-0001', @seller_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 12 DAY), INTERVAL 10 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'SALES_INVOICE' AND reference_id = @inv_01 AND product_id = @p_cpvc_1 AND movement_type = 'SALE');
INSERT INTO sales_invoice_items (invoice_id, product_id, product_name_snapshot, sku_snapshot, unit_snapshot, quantity, unit_price, discount_amount, tax_rate_snapshot, line_total)
SELECT @inv_01, @p_elbow, 'Astral CPVC Elbow 90 Deg 1 Inch', 'SH-PLB-003', 'pcs', 40.000, 35.00, 0.00, 18.0000, 1652.00 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_invoice_items WHERE invoice_id = @inv_01 AND product_id = @p_elbow AND unit_snapshot = 'pcs');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_elbow, @loc_MAIN, 'SALE', -40.000, 'SALES_INVOICE', @inv_01, 'Sale INV-0001', @seller_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 12 DAY), INTERVAL 10 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'SALES_INVOICE' AND reference_id = @inv_01 AND product_id = @p_elbow AND movement_type = 'SALE');
INSERT INTO sales_invoice_items (invoice_id, product_id, product_name_snapshot, sku_snapshot, unit_snapshot, quantity, unit_price, discount_amount, tax_rate_snapshot, line_total)
SELECT @inv_01, @p_valve, 'Heavy Brass Ball Valve 1 Inch', 'SH-PLB-004', 'pcs', 4.000, 420.00, 0.00, 18.0000, 1982.40 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_invoice_items WHERE invoice_id = @inv_01 AND product_id = @p_valve AND unit_snapshot = 'pcs');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_valve, @loc_MAIN, 'SALE', -4.000, 'SALES_INVOICE', @inv_01, 'Sale INV-0001', @seller_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 12 DAY), INTERVAL 10 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'SALES_INVOICE' AND reference_id = @inv_01 AND product_id = @p_valve AND movement_type = 'SALE');
INSERT INTO sales_payments (invoice_id, payment_mode, amount, reference_no, paid_at)
SELECT @inv_01, 'CASH', 7115.40, NULL, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 12 DAY), INTERVAL 10 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_payments WHERE invoice_id = @inv_01 AND payment_mode = 'CASH' AND amount = 7115.40);
INSERT IGNORE INTO sales_invoices (invoice_no, customer_id, invoice_date, subtotal, discount_amount, tax_amount, grand_total, paid_amount, balance_due, status, idempotency_key, created_by, created_at)
VALUES ('INV-0002', @cust_sai, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 10 DAY), INTERVAL 14 HOUR), 3450.00, 0.00, 591.00, 4041.00, 4041.00, 0.00, 'COMPLETED', 'seed-inv-0002', @seller_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 10 DAY), INTERVAL 14 HOUR));
SET @inv_02 = (SELECT id FROM sales_invoices WHERE invoice_no = 'INV-0002' LIMIT 1);
INSERT INTO sales_invoice_items (invoice_id, product_id, product_name_snapshot, sku_snapshot, unit_snapshot, quantity, unit_price, discount_amount, tax_rate_snapshot, line_total)
SELECT @inv_02, @p_cpvc_1, 'Astral CPVC Pipe 1 Inch (3m Length)', 'SH-PLB-001', 'box', 1.000, 2950.00, 0.00, 18.0000, 3481.00 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_invoice_items WHERE invoice_id = @inv_02 AND product_id = @p_cpvc_1 AND unit_snapshot = 'box');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_cpvc_1, @loc_MAIN, 'SALE', -10.000, 'SALES_INVOICE', @inv_02, 'Sale INV-0002', @seller_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 10 DAY), INTERVAL 14 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'SALES_INVOICE' AND reference_id = @inv_02 AND product_id = @p_cpvc_1 AND movement_type = 'SALE');
INSERT INTO sales_invoice_items (invoice_id, product_id, product_name_snapshot, sku_snapshot, unit_snapshot, quantity, unit_price, discount_amount, tax_rate_snapshot, line_total)
SELECT @inv_02, @p_teflon, 'PTFE Thread Seal Teflon Tape 12mm', 'SH-PLB-005', 'pcs', 20.000, 25.00, 0.00, 12.0000, 560.00 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_invoice_items WHERE invoice_id = @inv_02 AND product_id = @p_teflon AND unit_snapshot = 'pcs');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_teflon, @loc_MAIN, 'SALE', -20.000, 'SALES_INVOICE', @inv_02, 'Sale INV-0002', @seller_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 10 DAY), INTERVAL 14 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'SALES_INVOICE' AND reference_id = @inv_02 AND product_id = @p_teflon AND movement_type = 'SALE');
INSERT INTO sales_payments (invoice_id, payment_mode, amount, reference_no, paid_at)
SELECT @inv_02, 'UPI', 4041.00, 'UPI-441201', DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 10 DAY), INTERVAL 14 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_payments WHERE invoice_id = @inv_02 AND payment_mode = 'UPI' AND amount = 4041.00);
INSERT IGNORE INTO sales_invoices (invoice_no, customer_id, invoice_date, subtotal, discount_amount, tax_amount, grand_total, paid_amount, balance_due, status, idempotency_key, created_by, created_at)
VALUES ('INV-0003', @cust_deshmukh, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 9 DAY), INTERVAL 11 HOUR), 20590.00, 120.00, 3889.60, 24359.60, 15000.00, 9359.60, 'COMPLETED', 'seed-inv-0003', @admin_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 9 DAY), INTERVAL 11 HOUR));
SET @inv_03 = (SELECT id FROM sales_invoices WHERE invoice_no = 'INV-0003' LIMIT 1);
INSERT INTO sales_invoice_items (invoice_id, product_id, product_name_snapshot, sku_snapshot, unit_snapshot, quantity, unit_price, discount_amount, tax_rate_snapshot, line_total)
SELECT @inv_03, @p_tmt_12, 'TMT Steel Bar Fe550D 12mm', 'SH-STL-002', 'kg', 180.000, 74.00, 120.00, 18.0000, 15576.00 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_invoice_items WHERE invoice_id = @inv_03 AND product_id = @p_tmt_12 AND unit_snapshot = 'kg');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_tmt_12, @loc_GODOWN, 'SALE', -180.000, 'SALES_INVOICE', @inv_03, 'Sale INV-0003', @admin_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 9 DAY), INTERVAL 11 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'SALES_INVOICE' AND reference_id = @inv_03 AND product_id = @p_tmt_12 AND movement_type = 'SALE');
INSERT INTO sales_invoice_items (invoice_id, product_id, product_name_snapshot, sku_snapshot, unit_snapshot, quantity, unit_price, discount_amount, tax_rate_snapshot, line_total)
SELECT @inv_03, @p_ms_tube, 'MS Square Tube 25x25mm 16G', 'SH-STL-001', 'ft', 90.000, 58.00, 0.00, 18.0000, 6159.60 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_invoice_items WHERE invoice_id = @inv_03 AND product_id = @p_ms_tube AND unit_snapshot = 'ft');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_ms_tube, @loc_GODOWN, 'SALE', -90.000, 'SALES_INVOICE', @inv_03, 'Sale INV-0003', @admin_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 9 DAY), INTERVAL 11 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'SALES_INVOICE' AND reference_id = @inv_03 AND product_id = @p_ms_tube AND movement_type = 'SALE');
INSERT INTO sales_invoice_items (invoice_id, product_id, product_name_snapshot, sku_snapshot, unit_snapshot, quantity, unit_price, discount_amount, tax_rate_snapshot, line_total)
SELECT @inv_03, @p_cement, 'OPC 53 Grade Grey Cement 50kg Bag', 'SH-CBM-001', 'bag', 5.000, 410.00, 0.00, 28.0000, 2624.00 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_invoice_items WHERE invoice_id = @inv_03 AND product_id = @p_cement AND unit_snapshot = 'bag');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_cement, @loc_GODOWN, 'SALE', -5.000, 'SALES_INVOICE', @inv_03, 'Sale INV-0003', @admin_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 9 DAY), INTERVAL 11 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'SALES_INVOICE' AND reference_id = @inv_03 AND product_id = @p_cement AND movement_type = 'SALE');
INSERT INTO sales_payments (invoice_id, payment_mode, amount, reference_no, paid_at)
SELECT @inv_03, 'BANK_TRANSFER', 15000.00, 'NEFT-9012', DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 9 DAY), INTERVAL 11 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_payments WHERE invoice_id = @inv_03 AND payment_mode = 'BANK_TRANSFER' AND amount = 15000.00);
INSERT INTO sales_payments (invoice_id, payment_mode, amount, reference_no, paid_at)
SELECT @inv_03, 'CREDIT', 9359.60, NULL, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 9 DAY), INTERVAL 11 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_payments WHERE invoice_id = @inv_03 AND payment_mode = 'CREDIT' AND amount = 9359.60);
INSERT IGNORE INTO sales_invoices (invoice_no, customer_id, invoice_date, subtotal, discount_amount, tax_amount, grand_total, paid_amount, balance_due, status, idempotency_key, created_by, created_at)
VALUES ('INV-0004', @cust_rathod, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 7 DAY), INTERVAL 16 HOUR), 7620.00, 0.00, 1371.60, 8991.60, 8991.60, 0.00, 'PARTIALLY_RETURNED', 'seed-inv-0004', @seller_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 7 DAY), INTERVAL 16 HOUR));
SET @inv_04 = (SELECT id FROM sales_invoices WHERE invoice_no = 'INV-0004' LIMIT 1);
INSERT INTO sales_invoice_items (invoice_id, product_id, product_name_snapshot, sku_snapshot, unit_snapshot, quantity, unit_price, discount_amount, tax_rate_snapshot, line_total)
SELECT @inv_04, @p_wire15, 'Finolex FR PVC House Wire 1.5 sq.mm', 'SH-ELC-001', 'roll', 2.000, 2160.00, 0.00, 18.0000, 5097.60 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_invoice_items WHERE invoice_id = @inv_04 AND product_id = @p_wire15 AND unit_snapshot = 'roll');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_wire15, @loc_MAIN, 'SALE', -180.000, 'SALES_INVOICE', @inv_04, 'Sale INV-0004', @seller_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 7 DAY), INTERVAL 16 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'SALES_INVOICE' AND reference_id = @inv_04 AND product_id = @p_wire15 AND movement_type = 'SALE');
INSERT INTO sales_invoice_items (invoice_id, product_id, product_name_snapshot, sku_snapshot, unit_snapshot, quantity, unit_price, discount_amount, tax_rate_snapshot, line_total)
SELECT @inv_04, @p_socket, '20A Modular Power Switch & Socket Box', 'SH-ELC-003', 'pcs', 15.000, 220.00, 0.00, 18.0000, 3894.00 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_invoice_items WHERE invoice_id = @inv_04 AND product_id = @p_socket AND unit_snapshot = 'pcs');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_socket, @loc_MAIN, 'SALE', -15.000, 'SALES_INVOICE', @inv_04, 'Sale INV-0004', @seller_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 7 DAY), INTERVAL 16 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'SALES_INVOICE' AND reference_id = @inv_04 AND product_id = @p_socket AND movement_type = 'SALE');
INSERT INTO sales_payments (invoice_id, payment_mode, amount, reference_no, paid_at)
SELECT @inv_04, 'UPI', 8991.60, 'UPI-778911', DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 7 DAY), INTERVAL 16 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_payments WHERE invoice_id = @inv_04 AND payment_mode = 'UPI' AND amount = 8991.60);
INSERT IGNORE INTO sales_invoices (invoice_no, customer_id, invoice_date, subtotal, discount_amount, tax_amount, grand_total, paid_amount, balance_due, status, idempotency_key, created_by, created_at)
VALUES ('INV-0005', @cust_kulkarni, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 6 DAY), INTERVAL 12 HOUR), 3750.00, 0.00, 675.00, 4425.00, 4425.00, 0.00, 'COMPLETED', 'seed-inv-0005', @admin_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 6 DAY), INTERVAL 12 HOUR));
SET @inv_05 = (SELECT id FROM sales_invoices WHERE invoice_no = 'INV-0005' LIMIT 1);
INSERT INTO sales_invoice_items (invoice_id, product_id, product_name_snapshot, sku_snapshot, unit_snapshot, quantity, unit_price, discount_amount, tax_rate_snapshot, line_total)
SELECT @inv_05, @p_bolt_m10, 'GI Hex Bolt & Nut M10x50mm', 'SH-FST-001', 'pkt', 2.000, 900.00, 0.00, 18.0000, 2124.00 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_invoice_items WHERE invoice_id = @inv_05 AND product_id = @p_bolt_m10 AND unit_snapshot = 'pkt');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_bolt_m10, @loc_MAIN, 'SALE', -100.000, 'SALES_INVOICE', @inv_05, 'Sale INV-0005', @admin_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 6 DAY), INTERVAL 12 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'SALES_INVOICE' AND reference_id = @inv_05 AND product_id = @p_bolt_m10 AND movement_type = 'SALE');
INSERT INTO sales_invoice_items (invoice_id, product_id, product_name_snapshot, sku_snapshot, unit_snapshot, quantity, unit_price, discount_amount, tax_rate_snapshot, line_total)
SELECT @inv_05, @p_disc, 'Bosch Abrasive Cutting Disc 4 Inch', 'SH-PTL-002', 'box', 1.000, 1000.00, 0.00, 18.0000, 1180.00 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_invoice_items WHERE invoice_id = @inv_05 AND product_id = @p_disc AND unit_snapshot = 'box');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_disc, @loc_MAIN, 'SALE', -25.000, 'SALES_INVOICE', @inv_05, 'Sale INV-0005', @admin_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 6 DAY), INTERVAL 12 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'SALES_INVOICE' AND reference_id = @inv_05 AND product_id = @p_disc AND movement_type = 'SALE');
INSERT INTO sales_invoice_items (invoice_id, product_id, product_name_snapshot, sku_snapshot, unit_snapshot, quantity, unit_price, discount_amount, tax_rate_snapshot, line_total)
SELECT @inv_05, @p_hammer, 'Stanley Claw Hammer 16oz Fiberglass', 'SH-HTL-001', 'pcs', 2.000, 475.00, 0.00, 18.0000, 1121.00 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_invoice_items WHERE invoice_id = @inv_05 AND product_id = @p_hammer AND unit_snapshot = 'pcs');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_hammer, @loc_MAIN, 'SALE', -2.000, 'SALES_INVOICE', @inv_05, 'Sale INV-0005', @admin_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 6 DAY), INTERVAL 12 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'SALES_INVOICE' AND reference_id = @inv_05 AND product_id = @p_hammer AND movement_type = 'SALE');
INSERT INTO sales_payments (invoice_id, payment_mode, amount, reference_no, paid_at)
SELECT @inv_05, 'CASH', 4425.00, NULL, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 6 DAY), INTERVAL 12 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_payments WHERE invoice_id = @inv_05 AND payment_mode = 'CASH' AND amount = 4425.00);
INSERT IGNORE INTO sales_invoices (invoice_no, customer_id, invoice_date, subtotal, discount_amount, tax_amount, grand_total, paid_amount, balance_due, status, idempotency_key, created_by, created_at)
VALUES ('INV-0006', NULL, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 5 DAY), INTERVAL 15 HOUR), 1160.00, 0.00, 208.80, 1368.80, 1368.80, 0.00, 'COMPLETED', 'seed-inv-0006', @seller_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 5 DAY), INTERVAL 15 HOUR));
SET @inv_06 = (SELECT id FROM sales_invoices WHERE invoice_no = 'INV-0006' LIMIT 1);
INSERT INTO sales_invoice_items (invoice_id, product_id, product_name_snapshot, sku_snapshot, unit_snapshot, quantity, unit_price, discount_amount, tax_rate_snapshot, line_total)
SELECT @inv_06, @p_screwdrv, 'Taparia 8-in-1 Insulated Screwdriver Set', 'SH-HTL-002', 'set', 2.000, 310.00, 0.00, 18.0000, 731.60 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_invoice_items WHERE invoice_id = @inv_06 AND product_id = @p_screwdrv AND unit_snapshot = 'set');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_screwdrv, @loc_MAIN, 'SALE', -2.000, 'SALES_INVOICE', @inv_06, 'Sale INV-0006', @seller_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 5 DAY), INTERVAL 15 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'SALES_INVOICE' AND reference_id = @inv_06 AND product_id = @p_screwdrv AND movement_type = 'SALE');
INSERT INTO sales_invoice_items (invoice_id, product_id, product_name_snapshot, sku_snapshot, unit_snapshot, quantity, unit_price, discount_amount, tax_rate_snapshot, line_total)
SELECT @inv_06, @p_padlock, 'Godrej Nav-Tal 7-Lever Padlock 65mm', 'SH-LCK-001', 'pcs', 1.000, 540.00, 0.00, 18.0000, 637.20 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_invoice_items WHERE invoice_id = @inv_06 AND product_id = @p_padlock AND unit_snapshot = 'pcs');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_padlock, @loc_MAIN, 'SALE', -1.000, 'SALES_INVOICE', @inv_06, 'Sale INV-0006', @seller_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 5 DAY), INTERVAL 15 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'SALES_INVOICE' AND reference_id = @inv_06 AND product_id = @p_padlock AND movement_type = 'SALE');
INSERT INTO sales_payments (invoice_id, payment_mode, amount, reference_no, paid_at)
SELECT @inv_06, 'CARD', 1368.80, 'CARD-2231', DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 5 DAY), INTERVAL 15 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_payments WHERE invoice_id = @inv_06 AND payment_mode = 'CARD' AND amount = 1368.80);
INSERT IGNORE INTO sales_invoices (invoice_no, customer_id, invoice_date, subtotal, discount_amount, tax_amount, grand_total, paid_amount, balance_due, status, idempotency_key, created_by, created_at)
VALUES ('INV-0007', @cust_jadhav, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 4 DAY), INTERVAL 11 HOUR), 3820.00, 0.00, 662.40, 4482.40, 2000.00, 2482.40, 'COMPLETED', 'seed-inv-0007', @admin_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 4 DAY), INTERVAL 11 HOUR));
SET @inv_07 = (SELECT id FROM sales_invoices WHERE invoice_no = 'INV-0007' LIMIT 1);
INSERT INTO sales_invoice_items (invoice_id, product_id, product_name_snapshot, sku_snapshot, unit_snapshot, quantity, unit_price, discount_amount, tax_rate_snapshot, line_total)
SELECT @inv_07, @p_cement, 'OPC 53 Grade Grey Cement 50kg Bag', 'SH-CBM-001', 'bag', 3.000, 410.00, 0.00, 28.0000, 1574.40 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_invoice_items WHERE invoice_id = @inv_07 AND product_id = @p_cement AND unit_snapshot = 'bag');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_cement, @loc_GODOWN, 'SALE', -3.000, 'SALES_INVOICE', @inv_07, 'Sale INV-0007', @admin_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 4 DAY), INTERVAL 11 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'SALES_INVOICE' AND reference_id = @inv_07 AND product_id = @p_cement AND movement_type = 'SALE');
INSERT INTO sales_invoice_items (invoice_id, product_id, product_name_snapshot, sku_snapshot, unit_snapshot, quantity, unit_price, discount_amount, tax_rate_snapshot, line_total)
SELECT @inv_07, @p_roofnail, 'Galvanized Roofing Nail 2 Inch', 'SH-FST-004', 'kg', 10.000, 145.00, 0.00, 18.0000, 1711.00 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_invoice_items WHERE invoice_id = @inv_07 AND product_id = @p_roofnail AND unit_snapshot = 'kg');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_roofnail, @loc_GODOWN, 'SALE', -10.000, 'SALES_INVOICE', @inv_07, 'Sale INV-0007', @admin_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 4 DAY), INTERVAL 11 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'SALES_INVOICE' AND reference_id = @inv_07 AND product_id = @p_roofnail AND movement_type = 'SALE');
INSERT INTO sales_invoice_items (invoice_id, product_id, product_name_snapshot, sku_snapshot, unit_snapshot, quantity, unit_price, discount_amount, tax_rate_snapshot, line_total)
SELECT @inv_07, @p_bindwire, 'GI Binding Wire 20 Gauge Coil', 'SH-GEN-001', 'kg', 12.000, 95.00, 0.00, 5.0000, 1197.00 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_invoice_items WHERE invoice_id = @inv_07 AND product_id = @p_bindwire AND unit_snapshot = 'kg');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_bindwire, @loc_GODOWN, 'SALE', -12.000, 'SALES_INVOICE', @inv_07, 'Sale INV-0007', @admin_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 4 DAY), INTERVAL 11 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'SALES_INVOICE' AND reference_id = @inv_07 AND product_id = @p_bindwire AND movement_type = 'SALE');
INSERT INTO sales_payments (invoice_id, payment_mode, amount, reference_no, paid_at)
SELECT @inv_07, 'CASH', 2000.00, NULL, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 4 DAY), INTERVAL 11 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_payments WHERE invoice_id = @inv_07 AND payment_mode = 'CASH' AND amount = 2000.00);
INSERT INTO sales_payments (invoice_id, payment_mode, amount, reference_no, paid_at)
SELECT @inv_07, 'CREDIT', 2482.40, NULL, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 4 DAY), INTERVAL 11 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_payments WHERE invoice_id = @inv_07 AND payment_mode = 'CREDIT' AND amount = 2482.40);
INSERT IGNORE INTO sales_invoices (invoice_no, customer_id, invoice_date, subtotal, discount_amount, tax_amount, grand_total, paid_amount, balance_due, status, idempotency_key, created_by, created_at)
VALUES ('INV-0008', @cust_patil, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 3 DAY), INTERVAL 17 HOUR), 890.00, 0.00, 160.20, 1050.20, 1050.20, 0.00, 'CANCELLED', 'seed-inv-0008', @seller_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 3 DAY), INTERVAL 17 HOUR));
SET @inv_08 = (SELECT id FROM sales_invoices WHERE invoice_no = 'INV-0008' LIMIT 1);
INSERT INTO sales_invoice_items (invoice_id, product_id, product_name_snapshot, sku_snapshot, unit_snapshot, quantity, unit_price, discount_amount, tax_rate_snapshot, line_total)
SELECT @inv_08, @p_spanner, 'Taparia Combination Spanner Set 12 Pcs', 'SH-HTL-003', 'set', 1.000, 890.00, 0.00, 18.0000, 1050.20 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_invoice_items WHERE invoice_id = @inv_08 AND product_id = @p_spanner AND unit_snapshot = 'set');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_spanner, @loc_MAIN, 'SALE', -1.000, 'SALES_INVOICE', @inv_08, 'Sale INV-0008', @seller_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 3 DAY), INTERVAL 17 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'SALES_INVOICE' AND reference_id = @inv_08 AND product_id = @p_spanner AND movement_type = 'SALE');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_spanner, @loc_MAIN, 'SALES_RETURN', 1.000, 'SALES_INVOICE_VOID', @inv_08, 'Voided INV-0008', @admin_id, DATE_ADD(DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 3 DAY), INTERVAL 17 HOUR), INTERVAL 20 MINUTE) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'SALES_INVOICE_VOID' AND reference_id = @inv_08 AND product_id = @p_spanner);
INSERT INTO sales_payments (invoice_id, payment_mode, amount, reference_no, paid_at)
SELECT @inv_08, 'CASH', 1050.20, NULL, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 3 DAY), INTERVAL 17 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_payments WHERE invoice_id = @inv_08 AND payment_mode = 'CASH' AND amount = 1050.20);
INSERT IGNORE INTO sales_invoices (invoice_no, customer_id, invoice_date, subtotal, discount_amount, tax_amount, grand_total, paid_amount, balance_due, status, idempotency_key, created_by, created_at)
VALUES ('INV-0009', @cust_deshmukh, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 2 DAY), INTERVAL 13 HOUR), 10970.00, 100.00, 2726.60, 13596.60, 13596.60, 0.00, 'COMPLETED', 'seed-inv-0009', @admin_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 2 DAY), INTERVAL 13 HOUR));
SET @inv_09 = (SELECT id FROM sales_invoices WHERE invoice_no = 'INV-0009' LIMIT 1);
INSERT INTO sales_invoice_items (invoice_id, product_id, product_name_snapshot, sku_snapshot, unit_snapshot, quantity, unit_price, discount_amount, tax_rate_snapshot, line_total)
SELECT @inv_09, @p_paint4l, 'Asian Paints Apex Exterior Emulsion 4L', 'SH-PNT-001', 'pcs', 5.000, 1560.00, 100.00, 28.0000, 9856.00 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_invoice_items WHERE invoice_id = @inv_09 AND product_id = @p_paint4l AND unit_snapshot = 'pcs');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_paint4l, @loc_MAIN, 'SALE', -5.000, 'SALES_INVOICE', @inv_09, 'Sale INV-0009', @admin_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 2 DAY), INTERVAL 13 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'SALES_INVOICE' AND reference_id = @inv_09 AND product_id = @p_paint4l AND movement_type = 'SALE');
INSERT INTO sales_invoice_items (invoice_id, product_id, product_name_snapshot, sku_snapshot, unit_snapshot, quantity, unit_price, discount_amount, tax_rate_snapshot, line_total)
SELECT @inv_09, @p_fixit, 'Dr. Fixit LW+ Waterproofing Liquid', 'SH-CBM-002', 'L', 8.000, 175.00, 0.00, 18.0000, 1652.00 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_invoice_items WHERE invoice_id = @inv_09 AND product_id = @p_fixit AND unit_snapshot = 'L');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_fixit, @loc_MAIN, 'SALE', -8.000, 'SALES_INVOICE', @inv_09, 'Sale INV-0009', @admin_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 2 DAY), INTERVAL 13 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'SALES_INVOICE' AND reference_id = @inv_09 AND product_id = @p_fixit AND movement_type = 'SALE');
INSERT INTO sales_invoice_items (invoice_id, product_id, product_name_snapshot, sku_snapshot, unit_snapshot, quantity, unit_price, discount_amount, tax_rate_snapshot, line_total)
SELECT @inv_09, @p_fevicol, 'Pidilite Fevicol SH Wood Adhesive', 'SH-PNT-002', 'kg', 6.000, 295.00, 0.00, 18.0000, 2088.60 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_invoice_items WHERE invoice_id = @inv_09 AND product_id = @p_fevicol AND unit_snapshot = 'kg');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_fevicol, @loc_MAIN, 'SALE', -6.000, 'SALES_INVOICE', @inv_09, 'Sale INV-0009', @admin_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 2 DAY), INTERVAL 13 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'SALES_INVOICE' AND reference_id = @inv_09 AND product_id = @p_fevicol AND movement_type = 'SALE');
INSERT INTO sales_payments (invoice_id, payment_mode, amount, reference_no, paid_at)
SELECT @inv_09, 'BANK_TRANSFER', 13596.60, 'RTGS-8834', DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 2 DAY), INTERVAL 13 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_payments WHERE invoice_id = @inv_09 AND payment_mode = 'BANK_TRANSFER' AND amount = 13596.60);
INSERT IGNORE INTO sales_invoices (invoice_no, customer_id, invoice_date, subtotal, discount_amount, tax_amount, grand_total, paid_amount, balance_due, status, idempotency_key, created_by, created_at)
VALUES ('INV-0010', @cust_rathod, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 1 DAY), INTERVAL 16 HOUR), 6000.00, 0.00, 1017.00, 7017.00, 7017.00, 0.00, 'COMPLETED', 'seed-inv-0010', @seller_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 1 DAY), INTERVAL 16 HOUR));
SET @inv_10 = (SELECT id FROM sales_invoices WHERE invoice_no = 'INV-0010' LIMIT 1);
INSERT INTO sales_invoice_items (invoice_id, product_id, product_name_snapshot, sku_snapshot, unit_snapshot, quantity, unit_price, discount_amount, tax_rate_snapshot, line_total)
SELECT @inv_10, @p_cable25, 'Polycab 3-Core Flat Cable 2.5 sq.mm', 'SH-ELC-002', 'm', 25.000, 68.00, 0.00, 18.0000, 2006.00 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_invoice_items WHERE invoice_id = @inv_10 AND product_id = @p_cable25 AND unit_snapshot = 'm');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_cable25, @loc_MAIN, 'SALE', -25.000, 'SALES_INVOICE', @inv_10, 'Sale INV-0010', @seller_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 1 DAY), INTERVAL 16 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'SALES_INVOICE' AND reference_id = @inv_10 AND product_id = @p_cable25 AND movement_type = 'SALE');
INSERT INTO sales_invoice_items (invoice_id, product_id, product_name_snapshot, sku_snapshot, unit_snapshot, quantity, unit_price, discount_amount, tax_rate_snapshot, line_total)
SELECT @inv_10, @p_helmet, 'Industrial HDPE Safety Helmet Yellow', 'SH-SAF-001', 'pcs', 6.000, 175.00, 0.00, 12.0000, 1176.00 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_invoice_items WHERE invoice_id = @inv_10 AND product_id = @p_helmet AND unit_snapshot = 'pcs');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_helmet, @loc_MAIN, 'SALE', -6.000, 'SALES_INVOICE', @inv_10, 'Sale INV-0010', @seller_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 1 DAY), INTERVAL 16 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'SALES_INVOICE' AND reference_id = @inv_10 AND product_id = @p_helmet AND movement_type = 'SALE');
INSERT INTO sales_invoice_items (invoice_id, product_id, product_name_snapshot, sku_snapshot, unit_snapshot, quantity, unit_price, discount_amount, tax_rate_snapshot, line_total)
SELECT @inv_10, @p_drill, 'Bosch GSB 500W Impact Drill Kit', 'SH-PTL-001', 'pcs', 1.000, 3250.00, 0.00, 18.0000, 3835.00 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_invoice_items WHERE invoice_id = @inv_10 AND product_id = @p_drill AND unit_snapshot = 'pcs');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_drill, @loc_MAIN, 'SALE', -1.000, 'SALES_INVOICE', @inv_10, 'Sale INV-0010', @seller_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 1 DAY), INTERVAL 16 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'SALES_INVOICE' AND reference_id = @inv_10 AND product_id = @p_drill AND movement_type = 'SALE');
INSERT INTO sales_payments (invoice_id, payment_mode, amount, reference_no, paid_at)
SELECT @inv_10, 'UPI', 7017.00, 'UPI-889122', DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 1 DAY), INTERVAL 16 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_payments WHERE invoice_id = @inv_10 AND payment_mode = 'UPI' AND amount = 7017.00);
INSERT IGNORE INTO sales_invoices (invoice_no, customer_id, invoice_date, subtotal, discount_amount, tax_amount, grand_total, paid_amount, balance_due, status, idempotency_key, created_by, created_at)
VALUES ('INV-0011', @cust_sai, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 0 DAY), INTERVAL 9 HOUR), 3485.00, 0.00, 612.30, 4097.30, 4097.30, 0.00, 'COMPLETED', 'seed-inv-0011', @seller_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 0 DAY), INTERVAL 9 HOUR));
SET @inv_11 = (SELECT id FROM sales_invoices WHERE invoice_no = 'INV-0011' LIMIT 1);
INSERT INTO sales_invoice_items (invoice_id, product_id, product_name_snapshot, sku_snapshot, unit_snapshot, quantity, unit_price, discount_amount, tax_rate_snapshot, line_total)
SELECT @inv_11, @p_cpvc_1, 'Astral CPVC Pipe 1 Inch (3m Length)', 'SH-PLB-001', 'pcs', 8.000, 295.00, 0.00, 18.0000, 2784.80 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_invoice_items WHERE invoice_id = @inv_11 AND product_id = @p_cpvc_1 AND unit_snapshot = 'pcs');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_cpvc_1, @loc_MAIN, 'SALE', -8.000, 'SALES_INVOICE', @inv_11, 'Sale INV-0011', @seller_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 0 DAY), INTERVAL 9 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'SALES_INVOICE' AND reference_id = @inv_11 AND product_id = @p_cpvc_1 AND movement_type = 'SALE');
INSERT INTO sales_invoice_items (invoice_id, product_id, product_name_snapshot, sku_snapshot, unit_snapshot, quantity, unit_price, discount_amount, tax_rate_snapshot, line_total)
SELECT @inv_11, @p_elbow, 'Astral CPVC Elbow 90 Deg 1 Inch', 'SH-PLB-003', 'pcs', 25.000, 35.00, 0.00, 18.0000, 1032.50 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_invoice_items WHERE invoice_id = @inv_11 AND product_id = @p_elbow AND unit_snapshot = 'pcs');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_elbow, @loc_MAIN, 'SALE', -25.000, 'SALES_INVOICE', @inv_11, 'Sale INV-0011', @seller_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 0 DAY), INTERVAL 9 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'SALES_INVOICE' AND reference_id = @inv_11 AND product_id = @p_elbow AND movement_type = 'SALE');
INSERT INTO sales_invoice_items (invoice_id, product_id, product_name_snapshot, sku_snapshot, unit_snapshot, quantity, unit_price, discount_amount, tax_rate_snapshot, line_total)
SELECT @inv_11, @p_teflon, 'PTFE Thread Seal Teflon Tape 12mm', 'SH-PLB-005', 'pcs', 10.000, 25.00, 0.00, 12.0000, 280.00 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_invoice_items WHERE invoice_id = @inv_11 AND product_id = @p_teflon AND unit_snapshot = 'pcs');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_teflon, @loc_MAIN, 'SALE', -10.000, 'SALES_INVOICE', @inv_11, 'Sale INV-0011', @seller_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 0 DAY), INTERVAL 9 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'SALES_INVOICE' AND reference_id = @inv_11 AND product_id = @p_teflon AND movement_type = 'SALE');
INSERT INTO sales_payments (invoice_id, payment_mode, amount, reference_no, paid_at)
SELECT @inv_11, 'UPI', 4097.30, 'UPI-990101', DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 0 DAY), INTERVAL 9 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_payments WHERE invoice_id = @inv_11 AND payment_mode = 'UPI' AND amount = 4097.30);
INSERT IGNORE INTO sales_invoices (invoice_no, customer_id, invoice_date, subtotal, discount_amount, tax_amount, grand_total, paid_amount, balance_due, status, idempotency_key, created_by, created_at)
VALUES ('INV-0012', NULL, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 0 DAY), INTERVAL 10 HOUR), 1345.00, 0.00, 242.10, 1587.10, 1587.10, 0.00, 'COMPLETED', 'seed-inv-0012', @seller_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 0 DAY), INTERVAL 10 HOUR));
SET @inv_12 = (SELECT id FROM sales_invoices WHERE invoice_no = 'INV-0012' LIMIT 1);
INSERT INTO sales_invoice_items (invoice_id, product_id, product_name_snapshot, sku_snapshot, unit_snapshot, quantity, unit_price, discount_amount, tax_rate_snapshot, line_total)
SELECT @inv_12, @p_hammer, 'Stanley Claw Hammer 16oz Fiberglass', 'SH-HTL-001', 'pcs', 1.000, 475.00, 0.00, 18.0000, 560.50 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_invoice_items WHERE invoice_id = @inv_12 AND product_id = @p_hammer AND unit_snapshot = 'pcs');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_hammer, @loc_MAIN, 'SALE', -1.000, 'SALES_INVOICE', @inv_12, 'Sale INV-0012', @seller_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 0 DAY), INTERVAL 10 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'SALES_INVOICE' AND reference_id = @inv_12 AND product_id = @p_hammer AND movement_type = 'SALE');
INSERT INTO sales_invoice_items (invoice_id, product_id, product_name_snapshot, sku_snapshot, unit_snapshot, quantity, unit_price, discount_amount, tax_rate_snapshot, line_total)
SELECT @inv_12, @p_padlock, 'Godrej Nav-Tal 7-Lever Padlock 65mm', 'SH-LCK-001', 'pcs', 1.000, 540.00, 0.00, 18.0000, 637.20 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_invoice_items WHERE invoice_id = @inv_12 AND product_id = @p_padlock AND unit_snapshot = 'pcs');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_padlock, @loc_MAIN, 'SALE', -1.000, 'SALES_INVOICE', @inv_12, 'Sale INV-0012', @seller_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 0 DAY), INTERVAL 10 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'SALES_INVOICE' AND reference_id = @inv_12 AND product_id = @p_padlock AND movement_type = 'SALE');
INSERT INTO sales_invoice_items (invoice_id, product_id, product_name_snapshot, sku_snapshot, unit_snapshot, quantity, unit_price, discount_amount, tax_rate_snapshot, line_total)
SELECT @inv_12, @p_gypsum, 'Drywall Black Gypsum Screw 25mm', 'SH-FST-003', 'pkt', 3.000, 110.00, 0.00, 18.0000, 389.40 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_invoice_items WHERE invoice_id = @inv_12 AND product_id = @p_gypsum AND unit_snapshot = 'pkt');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_gypsum, @loc_MAIN, 'SALE', -3.000, 'SALES_INVOICE', @inv_12, 'Sale INV-0012', @seller_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 0 DAY), INTERVAL 10 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'SALES_INVOICE' AND reference_id = @inv_12 AND product_id = @p_gypsum AND movement_type = 'SALE');
INSERT INTO sales_payments (invoice_id, payment_mode, amount, reference_no, paid_at)
SELECT @inv_12, 'CASH', 1587.10, NULL, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 0 DAY), INTERVAL 10 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_payments WHERE invoice_id = @inv_12 AND payment_mode = 'CASH' AND amount = 1587.10);
INSERT IGNORE INTO sales_invoices (invoice_no, customer_id, invoice_date, subtotal, discount_amount, tax_amount, grand_total, paid_amount, balance_due, status, idempotency_key, created_by, created_at)
VALUES ('INV-0013', @cust_patil, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 0 DAY), INTERVAL 11 HOUR), 8630.00, 0.00, 1553.40, 10183.40, 5000.00, 5183.40, 'COMPLETED', 'seed-inv-0013', @seller_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 0 DAY), INTERVAL 11 HOUR));
SET @inv_13 = (SELECT id FROM sales_invoices WHERE invoice_no = 'INV-0013' LIMIT 1);
INSERT INTO sales_invoice_items (invoice_id, product_id, product_name_snapshot, sku_snapshot, unit_snapshot, quantity, unit_price, discount_amount, tax_rate_snapshot, line_total)
SELECT @inv_13, @p_drill, 'Bosch GSB 500W Impact Drill Kit', 'SH-PTL-001', 'pcs', 1.000, 3250.00, 0.00, 18.0000, 3835.00 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_invoice_items WHERE invoice_id = @inv_13 AND product_id = @p_drill AND unit_snapshot = 'pcs');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_drill, @loc_MAIN, 'SALE', -1.000, 'SALES_INVOICE', @inv_13, 'Sale INV-0013', @seller_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 0 DAY), INTERVAL 11 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'SALES_INVOICE' AND reference_id = @inv_13 AND product_id = @p_drill AND movement_type = 'SALE');
INSERT INTO sales_invoice_items (invoice_id, product_id, product_name_snapshot, sku_snapshot, unit_snapshot, quantity, unit_price, discount_amount, tax_rate_snapshot, line_total)
SELECT @inv_13, @p_bolt_m10, 'GI Hex Bolt & Nut M10x50mm', 'SH-FST-001', 'box', 1.000, 3600.00, 0.00, 18.0000, 4248.00 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_invoice_items WHERE invoice_id = @inv_13 AND product_id = @p_bolt_m10 AND unit_snapshot = 'box');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_bolt_m10, @loc_MAIN, 'SALE', -200.000, 'SALES_INVOICE', @inv_13, 'Sale INV-0013', @seller_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 0 DAY), INTERVAL 11 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'SALES_INVOICE' AND reference_id = @inv_13 AND product_id = @p_bolt_m10 AND movement_type = 'SALE');
INSERT INTO sales_invoice_items (invoice_id, product_id, product_name_snapshot, sku_snapshot, unit_snapshot, quantity, unit_price, discount_amount, tax_rate_snapshot, line_total)
SELECT @inv_13, @p_spanner, 'Taparia Combination Spanner Set 12 Pcs', 'SH-HTL-003', 'set', 2.000, 890.00, 0.00, 18.0000, 2100.40 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_invoice_items WHERE invoice_id = @inv_13 AND product_id = @p_spanner AND unit_snapshot = 'set');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_spanner, @loc_MAIN, 'SALE', -2.000, 'SALES_INVOICE', @inv_13, 'Sale INV-0013', @seller_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 0 DAY), INTERVAL 11 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'SALES_INVOICE' AND reference_id = @inv_13 AND product_id = @p_spanner AND movement_type = 'SALE');
INSERT INTO sales_payments (invoice_id, payment_mode, amount, reference_no, paid_at)
SELECT @inv_13, 'CASH', 5000.00, NULL, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 0 DAY), INTERVAL 11 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_payments WHERE invoice_id = @inv_13 AND payment_mode = 'CASH' AND amount = 5000.00);
INSERT INTO sales_payments (invoice_id, payment_mode, amount, reference_no, paid_at)
SELECT @inv_13, 'CREDIT', 5183.40, NULL, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 0 DAY), INTERVAL 11 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_payments WHERE invoice_id = @inv_13 AND payment_mode = 'CREDIT' AND amount = 5183.40);
INSERT IGNORE INTO sales_invoices (invoice_no, customer_id, invoice_date, subtotal, discount_amount, tax_amount, grand_total, paid_amount, balance_due, status, idempotency_key, created_by, created_at)
VALUES ('INV-0014', @cust_kulkarni, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 0 DAY), INTERVAL 12 HOUR), 5805.00, 0.00, 1044.90, 6849.90, 6849.90, 0.00, 'COMPLETED', 'seed-inv-0014', @admin_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 0 DAY), INTERVAL 12 HOUR));
SET @inv_14 = (SELECT id FROM sales_invoices WHERE invoice_no = 'INV-0014' LIMIT 1);
INSERT INTO sales_invoice_items (invoice_id, product_id, product_name_snapshot, sku_snapshot, unit_snapshot, quantity, unit_price, discount_amount, tax_rate_snapshot, line_total)
SELECT @inv_14, @p_upvc_2, 'Supreme UPVC Pipe 2 Inch (10 ft)', 'SH-PLB-002', 'pcs', 6.000, 460.00, 0.00, 18.0000, 3256.80 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_invoice_items WHERE invoice_id = @inv_14 AND product_id = @p_upvc_2 AND unit_snapshot = 'pcs');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_upvc_2, @loc_GODOWN, 'SALE', -6.000, 'SALES_INVOICE', @inv_14, 'Sale INV-0014', @admin_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 0 DAY), INTERVAL 12 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'SALES_INVOICE' AND reference_id = @inv_14 AND product_id = @p_upvc_2 AND movement_type = 'SALE');
INSERT INTO sales_invoice_items (invoice_id, product_id, product_name_snapshot, sku_snapshot, unit_snapshot, quantity, unit_price, discount_amount, tax_rate_snapshot, line_total)
SELECT @inv_14, @p_ms_tube, 'MS Square Tube 25x25mm 16G', 'SH-STL-001', 'ft', 40.000, 58.00, 0.00, 18.0000, 2737.60 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_invoice_items WHERE invoice_id = @inv_14 AND product_id = @p_ms_tube AND unit_snapshot = 'ft');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_ms_tube, @loc_GODOWN, 'SALE', -40.000, 'SALES_INVOICE', @inv_14, 'Sale INV-0014', @admin_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 0 DAY), INTERVAL 12 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'SALES_INVOICE' AND reference_id = @inv_14 AND product_id = @p_ms_tube AND movement_type = 'SALE');
INSERT INTO sales_invoice_items (invoice_id, product_id, product_name_snapshot, sku_snapshot, unit_snapshot, quantity, unit_price, discount_amount, tax_rate_snapshot, line_total)
SELECT @inv_14, @p_roofnail, 'Galvanized Roofing Nail 2 Inch', 'SH-FST-004', 'kg', 5.000, 145.00, 0.00, 18.0000, 855.50 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_invoice_items WHERE invoice_id = @inv_14 AND product_id = @p_roofnail AND unit_snapshot = 'kg');
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_roofnail, @loc_GODOWN, 'SALE', -5.000, 'SALES_INVOICE', @inv_14, 'Sale INV-0014', @admin_id, DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 0 DAY), INTERVAL 12 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'SALES_INVOICE' AND reference_id = @inv_14 AND product_id = @p_roofnail AND movement_type = 'SALE');
INSERT INTO sales_payments (invoice_id, payment_mode, amount, reference_no, paid_at)
SELECT @inv_14, 'CARD', 6849.90, 'CARD-9918', DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 0 DAY), INTERVAL 12 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sales_payments WHERE invoice_id = @inv_14 AND payment_mode = 'CARD' AND amount = 6849.90);

-- Sales Returns (Pending / Approved / Rejected)
INSERT IGNORE INTO sales_returns (return_no, original_invoice_id, reason, total_amount, status, created_by, created_at)
VALUES ('SRT-0001', @inv_04, 'Extra unused 5 modular sockets returned', 1298.00, 'APPROVED', @seller_id, DATE_SUB(NOW(), INTERVAL 5 DAY));
SET @srt_1 = (SELECT id FROM sales_returns WHERE return_no = 'SRT-0001' LIMIT 1);
SET @sii_tmp = (SELECT id FROM sales_invoice_items WHERE invoice_id = @inv_04 AND product_id = @p_socket LIMIT 1);
INSERT INTO sales_return_items (return_id, invoice_item_id, quantity, refund_amount, resalable)
SELECT @srt_1, @sii_tmp, 5.000, 1298.00, 1 FROM DUAL
WHERE @sii_tmp IS NOT NULL AND NOT EXISTS (SELECT 1 FROM sales_return_items WHERE return_id = @srt_1 AND invoice_item_id = @sii_tmp);
INSERT INTO stock_movements (product_id, location_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_by, created_at)
SELECT @p_socket, @loc_MAIN, 'SALES_RETURN', 5.000, 'SALES_RETURN', @srt_1, 'Sales return SRT-0001', @admin_id, DATE_SUB(NOW(), INTERVAL 5 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM stock_movements WHERE reference_type = 'SALES_RETURN' AND reference_id = @srt_1 AND product_id = @p_socket);
INSERT IGNORE INTO sales_returns (return_no, original_invoice_id, reason, total_amount, status, created_by, created_at)
VALUES ('SRT-0002', @inv_10, 'Safety helmet wrong size exchange requested', 392.00, 'PENDING', @seller_id, DATE_SUB(NOW(), INTERVAL 0 DAY));
SET @srt_2 = (SELECT id FROM sales_returns WHERE return_no = 'SRT-0002' LIMIT 1);
SET @sii_tmp = (SELECT id FROM sales_invoice_items WHERE invoice_id = @inv_10 AND product_id = @p_helmet LIMIT 1);
INSERT INTO sales_return_items (return_id, invoice_item_id, quantity, refund_amount, resalable)
SELECT @srt_2, @sii_tmp, 2.000, 392.00, 1 FROM DUAL
WHERE @sii_tmp IS NOT NULL AND NOT EXISTS (SELECT 1 FROM sales_return_items WHERE return_id = @srt_2 AND invoice_item_id = @sii_tmp);
INSERT IGNORE INTO sales_returns (return_no, original_invoice_id, reason, total_amount, status, created_by, created_at)
VALUES ('SRT-0003', @inv_06, 'Opened package screwdriver rejected return', 365.80, 'REJECTED', @seller_id, DATE_SUB(NOW(), INTERVAL 3 DAY));
SET @srt_3 = (SELECT id FROM sales_returns WHERE return_no = 'SRT-0003' LIMIT 1);
SET @sii_tmp = (SELECT id FROM sales_invoice_items WHERE invoice_id = @inv_06 AND product_id = @p_screwdrv LIMIT 1);
INSERT INTO sales_return_items (return_id, invoice_item_id, quantity, refund_amount, resalable)
SELECT @srt_3, @sii_tmp, 1.000, 365.80, 0 FROM DUAL
WHERE @sii_tmp IS NOT NULL AND NOT EXISTS (SELECT 1 FROM sales_return_items WHERE return_id = @srt_3 AND invoice_item_id = @sii_tmp);

-- ---------------------------------------------------------------------
-- 9. RECONCILE STOCK BALANCES FROM STOCK MOVEMENTS LEDGER
-- ---------------------------------------------------------------------
INSERT INTO stock_balances (product_id, location_id, quantity_on_hand)
SELECT sm.product_id, sm.location_id, GREATEST(0.000, ROUND(SUM(sm.quantity_delta), 3))
FROM stock_movements sm
GROUP BY sm.product_id, sm.location_id
ON DUPLICATE KEY UPDATE quantity_on_hand = VALUES(quantity_on_hand);

-- Update invoice_sequences above seeded document numbers so next bills never collide
UPDATE invoice_sequences SET last_number = GREATEST(last_number, 14) WHERE document_type = 'SALES_INVOICE';
UPDATE invoice_sequences SET last_number = GREATEST(last_number, 6) WHERE document_type = 'PURCHASE';
UPDATE invoice_sequences SET last_number = GREATEST(last_number, 3) WHERE document_type = 'SALES_RETURN';
UPDATE invoice_sequences SET last_number = GREATEST(last_number, 2) WHERE document_type = 'PURCHASE_RETURN';
UPDATE invoice_sequences SET last_number = GREATEST(last_number, 4) WHERE document_type = 'STOCK_ADJUSTMENT';

-- ---------------------------------------------------------------------
-- 10. GOVERNANCE (Import Jobs & Audit Logs)
-- ---------------------------------------------------------------------
INSERT INTO import_jobs (file_name, status, total_rows, success_rows, error_rows, created_by, created_at)
SELECT 'sohan_initial_pipes_tools_batch.csv', 'COMPLETED', 15, 15, 0, @admin_id, DATE_SUB(NOW(), INTERVAL 15 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM import_jobs WHERE file_name = 'sohan_initial_pipes_tools_batch.csv');
INSERT INTO import_jobs (file_name, status, total_rows, success_rows, error_rows, created_by, created_at)
SELECT 'sohan_electrical_batch_apr.csv', 'COMPLETED_WITH_ERRORS', 12, 11, 1, @seller_id, DATE_SUB(NOW(), INTERVAL 7 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM import_jobs WHERE file_name = 'sohan_electrical_batch_apr.csv');

INSERT INTO audit_logs (user_id, action, entity_type, entity_id, details, created_at)
SELECT @admin_id, 'UPDATE_SHOP_SETTINGS', 'SHOP_SETTINGS', 1, JSON_OBJECT('shopName', 'Sohan Hardware', 'dataset', 'complete_project_seed'), DATE_SUB(NOW(), INTERVAL 15 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM audit_logs WHERE action = 'UPDATE_SHOP_SETTINGS' AND JSON_EXTRACT(details, '$.dataset') = 'complete_project_seed');
INSERT INTO audit_logs (user_id, action, entity_type, entity_id, details, created_at)
SELECT @admin_id, 'POST_PURCHASE', 'PURCHASE_INVOICE', @pur_1, JSON_OBJECT('purchaseNo', 'PUR-0001'), DATE_SUB(NOW(), INTERVAL 11 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM audit_logs WHERE action = 'POST_PURCHASE' AND entity_id = @pur_1);
INSERT INTO audit_logs (user_id, action, entity_type, entity_id, details, created_at)
SELECT @seller_id, 'CREATE_SALE_INVOICE', 'SALES_INVOICE', @inv_11, JSON_OBJECT('invoiceNo', 'INV-0011', 'counter', 'Seller Counter'), DATE_SUB(NOW(), INTERVAL 2 HOUR) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM audit_logs WHERE action = 'CREATE_SALE_INVOICE' AND entity_id = @inv_11);
INSERT INTO audit_logs (user_id, action, entity_type, entity_id, details, created_at)
SELECT @admin_id, 'POST_STOCK_ADJUSTMENT', 'STOCK_ADJUSTMENT', @adj_1, JSON_OBJECT('adjustmentNo', 'ADJ-0001'), DATE_SUB(NOW(), INTERVAL 6 DAY) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM audit_logs WHERE action = 'POST_STOCK_ADJUSTMENT' AND entity_id = @adj_1);

-- Final verification counts
SELECT
  (SELECT COUNT(*) FROM categories) AS categories,
  (SELECT COUNT(*) FROM brands) AS brands,
  (SELECT COUNT(*) FROM units) AS units,
  (SELECT COUNT(*) FROM tax_rates) AS tax_rates,
  (SELECT COUNT(*) FROM products) AS products,
  (SELECT COUNT(*) FROM stock_locations) AS locations,
  (SELECT COUNT(*) FROM suppliers) AS suppliers,
  (SELECT COUNT(*) FROM customers) AS customers,
  (SELECT COUNT(*) FROM purchase_invoices) AS purchases,
  (SELECT COUNT(*) FROM sales_invoices) AS sales,
  (SELECT COUNT(*) FROM sales_returns) AS sales_returns,
  (SELECT COUNT(*) FROM purchase_returns) AS purchase_returns,
  (SELECT COUNT(*) FROM stock_adjustments) AS adjustments,
  (SELECT COUNT(*) FROM stock_movements) AS movements;
