import { AuthProvider, useAuth } from './context/AuthContext';
import { AppProvider, useApp } from './context/AppContext';
import { AppShell } from './components/Layout/AppShell';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { SellerDashboardPage } from './pages/SellerDashboardPage';
import { POSPage } from './pages/POSPage';
import { SalesManagementPage } from './pages/SalesManagementPage';
import { SalesHistoryPage } from './pages/SalesHistoryPage';
import { ProductsPage } from './pages/ProductsPage';
import { CatalogMastersPage } from './pages/CatalogMastersPage';
import { InventoryPage } from './pages/InventoryPage';
import { PurchasesPage } from './pages/PurchasesPage';
import { SuppliersPage } from './pages/SuppliersPage';
import { CustomersPage } from './pages/CustomersPage';
import { CustomerLedgerPage } from './pages/CustomerLedgerPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';
import { canAccessPage } from './utils/permissions';

function MainRouter() {
  const { user, loading } = useAuth();
  const { activePage } = useApp();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] text-sm text-[#64748B]">
        Loading HSM — Hardware Shop Management...
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  const page = canAccessPage(user, activePage) ? activePage : 'dashboard';

  return (
    <AppShell>
      {page === 'dashboard' && (user.role === 'SELLER' ? <SellerDashboardPage /> : <DashboardPage />)}
      {page === 'pos' && <POSPage />}
      {page === 'sales_management' && <SalesManagementPage />}
      {page === 'sales' && <SalesHistoryPage />}
      {page === 'products' && <ProductsPage />}
      {page === 'masters' && <CatalogMastersPage />}
      {page === 'inventory' && <InventoryPage />}
      {page === 'purchases' && <PurchasesPage />}
      {page === 'suppliers' && <SuppliersPage />}
      {page === 'customers' && <CustomersPage />}
      {page === 'customer_ledger' && <CustomerLedgerPage />}
      {page === 'reports' && <ReportsPage />}
      {page === 'settings' && <SettingsPage />}
    </AppShell>
  );
}

export function App() {
  return (
    <AuthProvider>
      <AppProvider>
        <MainRouter />
      </AppProvider>
    </AuthProvider>
  );
}

export default App;
