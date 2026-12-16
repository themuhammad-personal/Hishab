import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { Shell } from "@/components/Shell";
import { AppProvider } from "@/lib/store";
import HomePage from "@/pages/home";
import TransactionsPage from "@/pages/transactions";
import DuesPage from "@/pages/dues";
import WalletsPage from "@/pages/wallets";
import ShoppingPage from "@/pages/shopping";
import BudgetPage from "@/pages/budget";
import ReportsPage from "@/pages/reports";
import CategoriesPage from "@/pages/categories";
import SettingsPage from "@/pages/settings";

/**
 * হিসাব is one static bundle: no server, no account, no network calls. Hash routes work on any
 * static host and straight from the offline cache; every page is in the main bundle so the
 * app is complete the moment it is installed.
 */
export default function App() {
  return (
    <HashRouter>
      <AppProvider>
        <Shell>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/transactions" element={<TransactionsPage />} />
            <Route path="/dues" element={<DuesPage />} />
            <Route path="/wallets" element={<WalletsPage />} />
            <Route path="/shopping" element={<ShoppingPage />} />
            <Route path="/budget" element={<BudgetPage />} />
            <Route path="/reports" element={<ReportsPage />} />
            <Route path="/categories" element={<CategoriesPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Shell>
      </AppProvider>
    </HashRouter>
  );
}
