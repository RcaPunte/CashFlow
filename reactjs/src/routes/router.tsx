import * as React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { GuestOnlyRoute, ProtectedRoute } from './ProtectedRoute';
import { AppShell } from './AppShell';
import { LoadingState } from '@/components/states';

const LoginPage = React.lazy(() => import('@/features/auth/LoginPage'));
const SignUpPage = React.lazy(() => import('@/features/auth/SignUpPage'));

const DashboardPage = React.lazy(() => import('@/features/cashbook/DashboardPage'));
const EntryListPage = React.lazy(() => import('@/features/cashbook/EntryListPage'));
const AddEditEntryPage = React.lazy(() => import('@/features/cashbook/AddEditEntryPage'));
const MonthlyReportListPage = React.lazy(() => import('@/features/cashbook/monthly/MonthlyReportListPage'));
const MonthlyReportPage = React.lazy(() => import('@/features/cashbook/monthly/MonthlyReportPage'));

const LedgerPage = React.lazy(() => import('@/features/ledger/LedgerPage'));
const LedgerDetailPage = React.lazy(() => import('@/features/ledger/LedgerDetailPage'));

const AccountsPage = React.lazy(() => import('@/features/accounts/AccountsPage'));
const AccountFormPage = React.lazy(() => import('@/features/accounts/AccountFormPage'));

const BudgetListPage = React.lazy(() => import('@/features/budget/BudgetListPage'));
const BudgetFormPage = React.lazy(() => import('@/features/budget/BudgetFormPage'));
const BudgetDetailPage = React.lazy(() => import('@/features/budget/BudgetDetailPage'));

const SpreadsheetImportPage = React.lazy(() => import('@/features/import/SpreadsheetImportPage'));
const ProfilePage = React.lazy(() => import('@/features/profile/ProfilePage'));

/**
 * Flat route table (project_docs.md §2.4 / §2.5.2).
 *
 * The Flutter app navigates imperatively with `Navigator.push` almost everywhere;
 * the port gives every screen a real URL rather than reproducing `go_router`'s
 * nested tree. The only layout routes are `ProtectedRoute` and `AppShell`.
 */
export function AppRoutes() {
  return (
    <React.Suspense fallback={<LoadingState label="Loading…" />}>
      <Routes>
        <Route element={<GuestOnlyRoute />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/signup" element={<SignUpPage />} />
        </Route>

        <Route element={<ProtectedRoute />}>
          <Route element={<AppShell />}>
            <Route index element={<DashboardPage />} />
            <Route path="cashbook" element={<EntryListPage />} />
            <Route path="entries/add" element={<AddEditEntryPage />} />
            <Route path="entries/edit/:id" element={<AddEditEntryPage />} />
            <Route path="accounts" element={<AccountsPage />} />
            <Route path="accounts/add" element={<AccountFormPage />} />
            <Route path="accounts/edit" element={<AccountFormPage />} />
            <Route path="accounts/edit/:id" element={<AccountFormPage />} />
            <Route path="ledger" element={<LedgerPage />} />
            <Route path="ledger/detail/:id" element={<LedgerDetailPage />} />
            <Route path="budget" element={<BudgetListPage />} />
            <Route path="budget/add" element={<BudgetFormPage />} />
            <Route path="budget/edit/:id" element={<BudgetFormPage />} />
            <Route path="budget/detail/:id" element={<BudgetDetailPage />} />
            <Route path="reports" element={<MonthlyReportListPage />} />
            <Route path="reports/:month" element={<MonthlyReportPage />} />
            <Route path="import" element={<SpreadsheetImportPage />} />
            <Route path="profile" element={<ProfilePage />} />
          </Route>
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </React.Suspense>
  );
}
