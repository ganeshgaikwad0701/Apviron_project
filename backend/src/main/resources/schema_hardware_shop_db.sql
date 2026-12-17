-- =====================================================================
-- HARDWARE SHOP MANAGEMENT SYSTEM - COMPLETE DATABASE SCRIPT
-- Target : MySQL 8.4 LTS (InnoDB), run in MySQL Workbench
-- Order  : 1 Database | 2 Identity | 3 Catalogue | 4 Configuration
--          5 Inventory | 6 Procurement | 7 Sales | 8 Governance
--          9 Indexes | 10 Seed data | 11 Verification
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. DATABASE
-- ---------------------------------------------------------------------
CREATE DATABASE IF NOT EXISTS hardware_shop_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_0900_ai_ci;

USE hardware_shop_db;

SET FOREIGN_KEY_CHECKS = 1;

-- ---------------------------------------------------------------------
-- 2. IDENTITY & SECURITY
-- ---------------------------------------------------------------------
CREATE TABLE users (
  id            BIGINT       NOT NULL AUTO_INCREMENT,
  username      VARCHAR(100) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  full_name     VARCHAR(150) NOT NULL,
  active        BOOLEAN      NOT NULL DEFAULT TRUE,
  last_login_at DATETIME     NULL,
  created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  CONSTRAINT uq_users_username UNIQUE (username)
) ENGINE=InnoDB;

CREATE TABLE roles (
  id          BIGINT       NOT NULL AUTO_INCREMENT,
  role_code   VARCHAR(30)  NOT NULL,
  role_name   VARCHAR(100) NOT NULL,
  description VARCHAR(255) NULL,
  PRIMARY KEY (id),
  CONSTRAINT uq_roles_code UNIQUE (role_code)
) ENGINE=InnoDB;

CREATE TABLE permissions (
  id              BIGINT       NOT NULL AUTO_INCREMENT,
  permission_code VARCHAR(100) NOT NULL,
  description     VARCHAR(255) NULL,
  PRIMARY KEY (id),
  CONSTRAINT uq_permissions_code UNIQUE (permission_code)
) ENGINE=InnoDB;

CREATE TABLE user_roles (
  user_id BIGINT NOT NULL,
  role_id BIGINT NOT NULL,
  PRIMARY KEY (user_id, role_id),
  CONSTRAINT fk_user_roles_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_user_roles_role FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE role_permissions (
  role_id       BIGINT NOT NULL,
  permission_id BIGINT NOT NULL,
  PRIMARY KEY (role_id, permission_id),
  CONSTRAINT fk_role_perm_role FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
  CONSTRAINT fk_role_perm_perm FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 3. PRODUCT CATALOGUE
-- ---------------------------------------------------------------------
CREATE TABLE categories (
  id         BIGINT       NOT NULL AUTO_INCREMENT,
  name       VARCHAR(100) NOT NULL,
  parent_id  BIGINT       NULL,
  active     BOOLEAN      NOT NULL DEFAULT TRUE,
  created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  CONSTRAINT fk_categories_parent FOREIGN KEY (parent_id) REFERENCES categories(id),
  CONSTRAINT uq_categories_name_parent UNIQUE (name, parent_id)
) ENGINE=InnoDB;

CREATE TABLE brands (
  id     BIGINT       NOT NULL AUTO_INCREMENT,
  name   VARCHAR(100) NOT NULL,
  active BOOLEAN      NOT NULL DEFAULT TRUE,
  PRIMARY KEY (id),
  CONSTRAINT uq_brands_name UNIQUE (name)
) ENGINE=InnoDB;

CREATE TABLE units (
  id              BIGINT      NOT NULL AUTO_INCREMENT,
  name            VARCHAR(50) NOT NULL,
  symbol          VARCHAR(20) NOT NULL,
  decimal_allowed BOOLEAN     NOT NULL DEFAULT FALSE,
  PRIMARY KEY (id),
  CONSTRAINT uq_units_name UNIQUE (name)
) ENGINE=InnoDB;

CREATE TABLE tax_rates (
  id     BIGINT        NOT NULL AUTO_INCREMENT,
  name   VARCHAR(100)  NOT NULL,
  rate   DECIMAL(7,4)  NOT NULL,
  active BOOLEAN       NOT NULL DEFAULT TRUE,
  PRIMARY KEY (id),
  CONSTRAINT chk_tax_rate_range CHECK (rate >= 0 AND rate <= 100)
) ENGINE=InnoDB;

CREATE TABLE products (
  id            BIGINT         NOT NULL AUTO_INCREMENT,
  sku           VARCHAR(80)    NOT NULL,
  barcode       VARCHAR(100)   NULL,
  name          VARCHAR(200)   NOT NULL,
  category_id   BIGINT         NOT NULL,
  brand_id      BIGINT         NULL,
  base_unit_id  BIGINT         NOT NULL,
  tax_rate_id   BIGINT         NULL,
  purchase_cost DECIMAL(15,2)  NOT NULL DEFAULT 0,
  sale_price    DECIMAL(15,2)  NOT NULL DEFAULT 0,
  reorder_level DECIMAL(15,3)  NOT NULL DEFAULT 0,
  active        BOOLEAN        NOT NULL DEFAULT TRUE,
  created_at    DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  CONSTRAINT uq_products_sku     UNIQUE (sku),
  CONSTRAINT uq_products_barcode UNIQUE (barcode),
  CONSTRAINT fk_products_category FOREIGN KEY (category_id)  REFERENCES categories(id),
  CONSTRAINT fk_products_brand    FOREIGN KEY (brand_id)     REFERENCES brands(id),
  CONSTRAINT fk_products_unit     FOREIGN KEY (base_unit_id) REFERENCES units(id),
  CONSTRAINT fk_products_tax      FOREIGN KEY (tax_rate_id)  REFERENCES tax_rates(id),
  CONSTRAINT chk_products_amounts CHECK (purchase_cost >= 0 AND sale_price >= 0 AND reorder_level >= 0),
  INDEX idx_products_name (name),
  INDEX idx_products_category (category_id)
) ENGINE=InnoDB;

CREATE TABLE product_unit_conversions (
  id                BIGINT        NOT NULL AUTO_INCREMENT,
  product_id        BIGINT        NOT NULL,
  unit_id           BIGINT        NOT NULL,
  conversion_factor DECIMAL(15,3) NOT NULL,
  PRIMARY KEY (id),
  CONSTRAINT fk_conversion_product FOREIGN KEY (product_id) REFERENCES products(id),
  CONSTRAINT fk_conversion_unit    FOREIGN KEY (unit_id)    REFERENCES units(id),
  CONSTRAINT uq_product_unit UNIQUE (product_id, unit_id),
  CONSTRAINT chk_conversion_positive CHECK (conversion_factor > 0)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 4. CONFIGURATION
-- ---------------------------------------------------------------------
CREATE TABLE shop_settings (
  id             BIGINT       NOT NULL AUTO_INCREMENT,
  shop_name      VARCHAR(150) NOT NULL,
  address        TEXT         NULL,
  phone          VARCHAR(20)  NULL,
  gstin          VARCHAR(15)  NULL,
  invoice_prefix VARCHAR(20)  NULL,
  print_format   VARCHAR(20)  NOT NULL DEFAULT 'THERMAL_80',
  logo_path      VARCHAR(255) NULL,
  bill_footer    VARCHAR(500) NULL,
  created_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
) ENGINE=InnoDB;

CREATE TABLE invoice_sequences (
  id             BIGINT      NOT NULL AUTO_INCREMENT,
  document_type  VARCHAR(30) NOT NULL,
  financial_year VARCHAR(20) NOT NULL,
  last_number    BIGINT      NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  CONSTRAINT uq_sequence UNIQUE (document_type, financial_year)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 5. INVENTORY
-- ---------------------------------------------------------------------
CREATE TABLE stock_locations (
  id     BIGINT       NOT NULL AUTO_INCREMENT,
  code   VARCHAR(50)  NOT NULL,
  name   VARCHAR(100) NOT NULL,
  active BOOLEAN      NOT NULL DEFAULT TRUE,
  PRIMARY KEY (id),
  CONSTRAINT uq_locations_code UNIQUE (code)
) ENGINE=InnoDB;

CREATE TABLE stock_balances (
  product_id       BIGINT        NOT NULL,
  location_id      BIGINT        NOT NULL,
  quantity_on_hand DECIMAL(15,3) NOT NULL DEFAULT 0,
  updated_at       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (product_id, location_id),
  CONSTRAINT fk_balance_product  FOREIGN KEY (product_id)  REFERENCES products(id),
  CONSTRAINT fk_balance_location FOREIGN KEY (location_id) REFERENCES stock_locations(id),
  CONSTRAINT chk_balance_nonnegative CHECK (quantity_on_hand >= 0)
) ENGINE=InnoDB;

CREATE TABLE stock_movements (
  id             BIGINT        NOT NULL AUTO_INCREMENT,
  product_id     BIGINT        NOT NULL,
  location_id    BIGINT        NOT NULL,
  movement_type  VARCHAR(40)   NOT NULL,
  quantity_delta DECIMAL(15,3) NOT NULL,
  reference_type VARCHAR(40)   NOT NULL,
  reference_id   BIGINT        NULL,
  reason         VARCHAR(255)  NULL,
  created_by     BIGINT        NULL,
  created_at     DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  CONSTRAINT fk_movement_product  FOREIGN KEY (product_id)  REFERENCES products(id),
  CONSTRAINT fk_movement_location FOREIGN KEY (location_id) REFERENCES stock_locations(id),
  CONSTRAINT fk_movement_user     FOREIGN KEY (created_by)  REFERENCES users(id),
  INDEX idx_movement_product_date (product_id, created_at),
  INDEX idx_movement_reference (reference_type, reference_id)
) ENGINE=InnoDB;

CREATE TABLE stock_adjustments (
  id            BIGINT       NOT NULL AUTO_INCREMENT,
  adjustment_no VARCHAR(50)  NOT NULL,
  reason        VARCHAR(255) NOT NULL,
  status        VARCHAR(30)  NOT NULL DEFAULT 'PENDING',
  created_by    BIGINT       NOT NULL,
  approved_by   BIGINT       NULL,
  created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  CONSTRAINT uq_adjustment_no UNIQUE (adjustment_no),
  CONSTRAINT fk_adjust_created  FOREIGN KEY (created_by)  REFERENCES users(id),
  CONSTRAINT fk_adjust_approved FOREIGN KEY (approved_by) REFERENCES users(id),
  CONSTRAINT chk_adjust_status CHECK (status IN ('DRAFT','PENDING','APPROVED','REJECTED','POSTED'))
) ENGINE=InnoDB;

CREATE TABLE stock_adjustment_items (
  id             BIGINT        NOT NULL AUTO_INCREMENT,
  adjustment_id  BIGINT        NOT NULL,
  product_id     BIGINT        NOT NULL,
  quantity_delta DECIMAL(15,3) NOT NULL,
  PRIMARY KEY (id),
  CONSTRAINT fk_adjitem_adjustment FOREIGN KEY (adjustment_id) REFERENCES stock_adjustments(id),
  CONSTRAINT fk_adjitem_product    FOREIGN KEY (product_id)    REFERENCES products(id),
  INDEX idx_adjitem_adjustment (adjustment_id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 6. PROCUREMENT
-- ---------------------------------------------------------------------
CREATE TABLE suppliers (
  id            BIGINT       NOT NULL AUTO_INCREMENT,
  name          VARCHAR(150) NOT NULL,
  phone         VARCHAR(20)  NULL,
  email         VARCHAR(150) NULL,
  gstin         VARCHAR(15)  NULL,
  address       TEXT         NULL,
  payment_terms VARCHAR(100) NULL,
  active        BOOLEAN      NOT NULL DEFAULT TRUE,
  created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  INDEX idx_suppliers_name (name)
) ENGINE=InnoDB;

CREATE TABLE purchase_invoices (
  id                  BIGINT        NOT NULL AUTO_INCREMENT,
  purchase_no         VARCHAR(50)   NOT NULL,
  supplier_id         BIGINT        NOT NULL,
  supplier_invoice_no VARCHAR(100)  NULL,
  invoice_date        DATE          NOT NULL,
  location_id         BIGINT        NULL,
  total_amount        DECIMAL(15,2) NOT NULL DEFAULT 0,
  status              VARCHAR(30)   NOT NULL DEFAULT 'DRAFT',
  created_by          BIGINT        NOT NULL,
  created_at          DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at          DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  CONSTRAINT uq_purchase_no UNIQUE (purchase_no),
  CONSTRAINT fk_purchase_supplier FOREIGN KEY (supplier_id) REFERENCES suppliers(id),
  CONSTRAINT fk_purchase_location FOREIGN KEY (location_id) REFERENCES stock_locations(id),
  CONSTRAINT fk_purchase_user     FOREIGN KEY (created_by)  REFERENCES users(id),
  CONSTRAINT chk_purchase_status CHECK (status IN ('DRAFT','POSTED','CANCELLED'))
) ENGINE=InnoDB;

CREATE TABLE purchase_invoice_items (
  id              BIGINT        NOT NULL AUTO_INCREMENT,
  purchase_id     BIGINT        NOT NULL,
  product_id      BIGINT        NOT NULL,
  quantity        DECIMAL(15,3) NOT NULL,
  unit_cost       DECIMAL(15,2) NOT NULL,
  discount_amount DECIMAL(15,2) NOT NULL DEFAULT 0,
  tax_amount      DECIMAL(15,2) NOT NULL DEFAULT 0,
  line_total      DECIMAL(15,2) NOT NULL,
  PRIMARY KEY (id),
  CONSTRAINT fk_pitem_purchase FOREIGN KEY (purchase_id) REFERENCES purchase_invoices(id),
  CONSTRAINT fk_pitem_product  FOREIGN KEY (product_id)  REFERENCES products(id),
  CONSTRAINT chk_pitem_qty CHECK (quantity > 0),
  INDEX idx_pitem_purchase (purchase_id),
  INDEX idx_pitem_product (product_id)
) ENGINE=InnoDB;

CREATE TABLE supplier_payments (
  id           BIGINT        NOT NULL AUTO_INCREMENT,
  supplier_id  BIGINT        NOT NULL,
  purchase_id  BIGINT        NULL,
  amount       DECIMAL(15,2) NOT NULL,
  payment_mode VARCHAR(30)   NOT NULL,
  paid_at      DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by   BIGINT        NULL,
  PRIMARY KEY (id),
  CONSTRAINT fk_spay_supplier FOREIGN KEY (supplier_id) REFERENCES suppliers(id),
  CONSTRAINT fk_spay_purchase FOREIGN KEY (purchase_id) REFERENCES purchase_invoices(id),
  CONSTRAINT fk_spay_user     FOREIGN KEY (created_by)  REFERENCES users(id),
  CONSTRAINT chk_spay_amount CHECK (amount > 0),
  INDEX idx_spay_supplier (supplier_id, paid_at)
) ENGINE=InnoDB;

CREATE TABLE purchase_returns (
  id           BIGINT        NOT NULL AUTO_INCREMENT,
  return_no    VARCHAR(50)   NOT NULL,
  supplier_id  BIGINT        NOT NULL,
  purchase_id  BIGINT        NOT NULL,
  total_amount DECIMAL(15,2) NOT NULL DEFAULT 0,
  status       VARCHAR(30)   NOT NULL DEFAULT 'DRAFT',
  created_by   BIGINT        NULL,
  created_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  CONSTRAINT uq_purchase_return_no UNIQUE (return_no),
  CONSTRAINT fk_pret_supplier FOREIGN KEY (supplier_id) REFERENCES suppliers(id),
  CONSTRAINT fk_pret_purchase FOREIGN KEY (purchase_id) REFERENCES purchase_invoices(id),
  CONSTRAINT fk_pret_user     FOREIGN KEY (created_by)  REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE purchase_return_items (
  id         BIGINT        NOT NULL AUTO_INCREMENT,
  return_id  BIGINT        NOT NULL,
  product_id BIGINT        NOT NULL,
  quantity   DECIMAL(15,3) NOT NULL,
  unit_cost  DECIMAL(15,2) NOT NULL,
  PRIMARY KEY (id),
  CONSTRAINT fk_pretitem_return  FOREIGN KEY (return_id)  REFERENCES purchase_returns(id),
  CONSTRAINT fk_pretitem_product FOREIGN KEY (product_id) REFERENCES products(id),
  CONSTRAINT chk_pretitem_qty CHECK (quantity > 0)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 7. SALES, PAYMENTS & RETURNS
-- ---------------------------------------------------------------------
CREATE TABLE customers (
  id           BIGINT        NOT NULL AUTO_INCREMENT,
  name         VARCHAR(150)  NOT NULL,
  phone        VARCHAR(20)   NULL,
  gstin        VARCHAR(15)   NULL,
  address      TEXT          NULL,
  credit_limit DECIMAL(15,2) NOT NULL DEFAULT 0,
  active       BOOLEAN       NOT NULL DEFAULT TRUE,
  created_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  INDEX idx_customers_name (name),
  INDEX idx_customers_phone (phone)
) ENGINE=InnoDB;

CREATE TABLE sales_invoices (
  id              BIGINT        NOT NULL AUTO_INCREMENT,
  invoice_no      VARCHAR(50)   NOT NULL,
  customer_id     BIGINT        NULL,
  invoice_date    DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  subtotal        DECIMAL(15,2) NOT NULL DEFAULT 0,
  discount_amount DECIMAL(15,2) NOT NULL DEFAULT 0,
  tax_amount      DECIMAL(15,2) NOT NULL DEFAULT 0,
  grand_total     DECIMAL(15,2) NOT NULL DEFAULT 0,
  paid_amount     DECIMAL(15,2) NOT NULL DEFAULT 0,
  balance_due     DECIMAL(15,2) NOT NULL DEFAULT 0,
  status          VARCHAR(30)   NOT NULL DEFAULT 'COMPLETED',
  idempotency_key VARCHAR(100)  NULL,
  created_by      BIGINT        NOT NULL,
  created_at      DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  CONSTRAINT uq_sales_invoice_no UNIQUE (invoice_no),
  CONSTRAINT uq_sales_idempotency UNIQUE (idempotency_key),
  CONSTRAINT fk_sales_customer FOREIGN KEY (customer_id) REFERENCES customers(id),
  CONSTRAINT fk_sales_user     FOREIGN KEY (created_by)  REFERENCES users(id),
  CONSTRAINT chk_sales_status CHECK (status IN ('COMPLETED','CANCELLED','PARTIALLY_RETURNED','RETURNED')),
  INDEX idx_sales_invoice_date (invoice_date),
  INDEX idx_sales_customer (customer_id)
) ENGINE=InnoDB;

CREATE TABLE sales_invoice_items (
  id                    BIGINT        NOT NULL AUTO_INCREMENT,
  invoice_id            BIGINT        NOT NULL,
  product_id            BIGINT        NOT NULL,
  product_name_snapshot VARCHAR(200)  NOT NULL,
  sku_snapshot          VARCHAR(80)   NOT NULL,
  unit_snapshot         VARCHAR(50)   NOT NULL,
  quantity              DECIMAL(15,3) NOT NULL,
  unit_price            DECIMAL(15,2) NOT NULL,
  discount_amount       DECIMAL(15,2) NOT NULL DEFAULT 0,
  tax_rate_snapshot     DECIMAL(7,4)  NOT NULL DEFAULT 0,
  line_total            DECIMAL(15,2) NOT NULL,
  PRIMARY KEY (id),
  CONSTRAINT fk_sitem_invoice FOREIGN KEY (invoice_id) REFERENCES sales_invoices(id),
  CONSTRAINT fk_sitem_product FOREIGN KEY (product_id) REFERENCES products(id),
  CONSTRAINT chk_sitem_qty CHECK (quantity > 0),
  INDEX idx_sitem_invoice (invoice_id),
  INDEX idx_sitem_product (product_id)
) ENGINE=InnoDB;

CREATE TABLE sales_payments (
  id           BIGINT        NOT NULL AUTO_INCREMENT,
  invoice_id   BIGINT        NOT NULL,
  payment_mode VARCHAR(30)   NOT NULL,
  amount       DECIMAL(15,2) NOT NULL,
  reference_no VARCHAR(100)  NULL,
  paid_at      DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  CONSTRAINT fk_spayment_invoice FOREIGN KEY (invoice_id) REFERENCES sales_invoices(id),
  CONSTRAINT chk_spayment_amount CHECK (amount > 0),
  INDEX idx_spayment_invoice (invoice_id),
  INDEX idx_spayment_paid_at (paid_at)
) ENGINE=InnoDB;

CREATE TABLE sales_returns (
  id                  BIGINT        NOT NULL AUTO_INCREMENT,
  return_no           VARCHAR(50)   NOT NULL,
  original_invoice_id BIGINT        NOT NULL,
  reason              VARCHAR(255)  NULL,
  total_amount        DECIMAL(15,2) NOT NULL DEFAULT 0,
  status              VARCHAR(30)   NOT NULL DEFAULT 'PENDING',
  created_by          BIGINT        NOT NULL,
  created_at          DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at          DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  CONSTRAINT uq_sales_return_no UNIQUE (return_no),
  CONSTRAINT fk_sret_invoice FOREIGN KEY (original_invoice_id) REFERENCES sales_invoices(id),
  CONSTRAINT fk_sret_user    FOREIGN KEY (created_by)          REFERENCES users(id),
  INDEX idx_sret_invoice (original_invoice_id)
) ENGINE=InnoDB;

CREATE TABLE sales_return_items (
  id              BIGINT        NOT NULL AUTO_INCREMENT,
  return_id       BIGINT        NOT NULL,
  invoice_item_id BIGINT        NOT NULL,
  quantity        DECIMAL(15,3) NOT NULL,
  refund_amount   DECIMAL(15,2) NOT NULL DEFAULT 0,
  resalable       BOOLEAN       NOT NULL DEFAULT FALSE,
  PRIMARY KEY (id),
  CONSTRAINT fk_sretitem_return FOREIGN KEY (return_id)       REFERENCES sales_returns(id),
  CONSTRAINT fk_sretitem_item   FOREIGN KEY (invoice_item_id) REFERENCES sales_invoice_items(id),
  CONSTRAINT chk_sretitem_qty CHECK (quantity > 0),
  INDEX idx_sretitem_return (return_id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 8. GOVERNANCE & IMPORTS
-- ---------------------------------------------------------------------
CREATE TABLE audit_logs (
  id          BIGINT       NOT NULL AUTO_INCREMENT,
  user_id     BIGINT       NULL,
  action      VARCHAR(100) NOT NULL,
  entity_type VARCHAR(100) NOT NULL,
  entity_id   BIGINT       NULL,
  details     JSON         NULL,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  CONSTRAINT fk_audit_user FOREIGN KEY (user_id) REFERENCES users(id),
  INDEX idx_audit_user_date (user_id, created_at),
  INDEX idx_audit_entity (entity_type, entity_id)
) ENGINE=InnoDB;

CREATE TABLE import_jobs (
  id           BIGINT       NOT NULL AUTO_INCREMENT,
  file_name    VARCHAR(255) NOT NULL,
  status       VARCHAR(30)  NOT NULL DEFAULT 'PENDING',
  total_rows   INT          NOT NULL DEFAULT 0,
  success_rows INT          NOT NULL DEFAULT 0,
  error_rows   INT          NOT NULL DEFAULT 0,
  created_by   BIGINT       NOT NULL,
  created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  CONSTRAINT fk_import_user FOREIGN KEY (created_by) REFERENCES users(id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 9. ADDITIONAL INDEXES
-- ---------------------------------------------------------------------
CREATE INDEX idx_purchase_supplier_date ON purchase_invoices (supplier_id, invoice_date);
CREATE INDEX idx_stock_balance_location ON stock_balances (location_id);

-- ---------------------------------------------------------------------
-- 10. SEED / REFERENCE DATA (ADMIN + SELLER ONLY)
-- ---------------------------------------------------------------------
INSERT INTO roles (role_code, role_name, description) VALUES
 ('ADMIN',  'Administrator',   'Users, settings, approvals, masters and reports'),
 ('SELLER', 'Seller / Sales',  'POS, customers, sales and permitted returns');

INSERT INTO permissions (permission_code, description) VALUES
 ('USER_MANAGE',          'Create, update and deactivate users and roles'),
 ('SETTINGS_MANAGE',      'Shop profile, tax, invoice sequence settings'),
 ('PRODUCT_VIEW',         'View and search products'),
 ('PRODUCT_MANAGE',       'Create, edit, deactivate and import products'),
 ('CUSTOMER_MANAGE',      'Create and edit customers'),
 ('SUPPLIER_MANAGE',      'Create and edit suppliers'),
 ('STOCK_VIEW',           'View stock balances and ledger'),
 ('STOCK_ADJUST',         'Create stock adjustments and opening stock'),
 ('STOCK_ADJUST_APPROVE', 'Approve stock adjustments'),
 ('PURCHASE_MANAGE',      'Create and post purchases, supplier payments and returns'),
 ('SALE_CREATE',          'Create sales and accept payments'),
 ('SALE_VIEW',            'View and reprint invoices'),
 ('SALE_DISCOUNT_APPROVE','Approve discounts above seller limit'),
 ('SALE_VOID',            'Cancel or void invoices'),
 ('RETURN_CREATE',        'Create sales returns'),
 ('RETURN_APPROVE',       'Approve sales returns'),
 ('REPORT_VIEW',          'View reports and dashboards'),
 ('REPORT_EXPORT',        'Export reports'),
 ('AUDIT_VIEW',           'View audit logs');

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p WHERE r.role_code = 'ADMIN';

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p
  ON p.permission_code IN ('PRODUCT_VIEW','PRODUCT_MANAGE','CUSTOMER_MANAGE','SALE_CREATE','SALE_VIEW','RETURN_CREATE')
WHERE r.role_code = 'SELLER';

INSERT INTO categories (name, parent_id, active) VALUES
 ('Hand Tools',                 NULL, TRUE),
 ('Power Tools',                NULL, TRUE),
 ('Fasteners & Screws',         NULL, TRUE),
 ('Plumbing & Pipes',           NULL, TRUE),
 ('Electrical & Wiring',        NULL, TRUE),
 ('Paints & Adhesives',         NULL, TRUE),
 ('Locks & Door Hardware',      NULL, TRUE),
 ('Safety & PPE',               NULL, TRUE),
 ('Cement & Building Materials',NULL, TRUE),
 ('General Hardware',           NULL, TRUE);

INSERT INTO units (name, symbol, decimal_allowed) VALUES
 ('Piece',    'pcs',  FALSE),
 ('Box',      'box',  FALSE),
 ('Packet',   'pkt',  FALSE),
 ('Roll',     'roll', FALSE),
 ('Set',      'set',  FALSE),
 ('Metre',    'm',    TRUE),
 ('Kilogram', 'kg',   TRUE),
 ('Litre',    'L',    TRUE);

INSERT INTO stock_locations (code, name) VALUES ('MAIN', 'Main Shop');

INSERT INTO shop_settings (shop_name, invoice_prefix, print_format)
VALUES ('My Hardware Shop', 'INV', 'THERMAL_80');

INSERT INTO invoice_sequences (document_type, financial_year, last_number) VALUES
 ('SALES_INVOICE',    '2026-27', 0),
 ('PURCHASE',         '2026-27', 0),
 ('SALES_RETURN',     '2026-27', 0),
 ('PURCHASE_RETURN',  '2026-27', 0),
 ('STOCK_ADJUSTMENT', '2026-27', 0);
