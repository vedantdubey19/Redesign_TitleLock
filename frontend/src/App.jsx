import { MotionConfig } from "framer-motion";
import React from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { ProtectedRoute } from "./routes/ProtectedRoute.jsx";
import { ErrorBoundary } from "./components/ErrorBoundary.jsx";

// Layout Shells
import { CitizenShell } from "./components/layout/CitizenShell.jsx";
import { RegistrarShell } from "./components/layout/RegistrarShell.jsx";
import { AuditorShell } from "./components/layout/AuditorShell.jsx";
import { BankShell } from "./components/layout/BankShell.jsx";

// Public Pages
import { ExplorerPage } from "./views/public/Explorer.jsx";
import { HowItWorks } from "./views/public/HowItWorks.jsx";
import { NotFound } from "./views/public/NotFound.jsx";
import { AccessDenied } from "./views/auth/AccessDenied.jsx";
import { WorkflowPage } from "./views/Workflow.jsx";

// Auth Pages
import { CitizenAuth } from "./views/auth/citizen-login/CitizenAuth.jsx";
import { CitizenSignup } from "./views/auth/citizen-login/CitizenSignup.jsx";
import { RegistrarAuth } from "./views/auth/registrar-login/RegistrarAuth.jsx";
import { AuditorAuth } from "./views/auth/AuditorAuth.jsx";
import { BankAuth } from "./views/auth/BankAuth.jsx";
// Citizen Portal Pages
import { CitizenDashboard } from "./views/citizen/Dashboard.jsx";
import { MyProperty } from "./views/citizen/MyProperty.jsx";
import { PropertyDetail } from "./views/citizen/PropertyDetail.jsx";
import { AssociatedProperties } from "./views/citizen/AssociatedProperties.jsx";
import { Purchases } from "./views/citizen/Purchases.jsx";
import { Transfers } from "./views/citizen/Transfers.jsx";
import { TransferDetail } from "./views/citizen/TransferDetail.jsx";
import { SellKeys } from "./views/citizen/SellKeys.jsx";
import { Succession } from "./views/citizen/Succession.jsx";
import { KeyRecovery } from "./views/citizen/KeyRecovery.jsx";
import { Notifications } from "./views/citizen/Notifications.jsx";
import { Account } from "./views/citizen/Account.jsx";

// Registrar Portal Pages
import { RegistrarDashboard } from "./views/registrar/Dashboard.jsx";
import { Queue } from "./views/registrar/Queue.jsx";
import { TransferDesk } from "./views/registrar/TransferDesk.jsx";
import { TransferVerify } from "./views/registrar/TransferVerify.jsx";
import { ParcelRegister } from "./views/registrar/ParcelRegister.jsx";
import { SuccessionDesk } from "./views/registrar/SuccessionDesk.jsx";
import { RiskReview } from "./views/registrar/RiskReview.jsx";
import { Overrides } from "./views/registrar/Overrides.jsx";
import { FrozenParcels } from "./views/registrar/FrozenParcels.jsx";
import { AuditLog } from "./views/registrar/AuditLog.jsx";
import { RegistrarAccount } from "./views/registrar/RegistrarAccount.jsx";

// Auditor Portal Pages
import { AuditorDashboard } from "./views/auditor/AuditorDashboard.jsx";
import { AuditorEvents } from "./views/auditor/AuditorEvents.jsx";
import { AuditorTransfers } from "./views/auditor/AuditorTransfers.jsx";
import { AuditorParcels } from "./views/auditor/AuditorParcels.jsx";
import { AuditorOverrides } from "./views/auditor/AuditorOverrides.jsx";
import { AuditorFrozen } from "./views/auditor/AuditorFrozen.jsx";
import { AuditorBlockchain } from "./views/auditor/AuditorBlockchain.jsx";
import { AuditorReports } from "./views/auditor/AuditorReports.jsx";
import { AuditorAccount } from "./views/auditor/AuditorAccount.jsx";

// Bank Portal Pages
import { BankDashboard } from "./views/bank/BankDashboard.jsx";
import { BankTitleChecks } from "./views/bank/BankTitleChecks.jsx";
import { BankMortgages } from "./views/bank/BankMortgages.jsx";
import { BankBlockedCases } from "./views/bank/BankBlockedCases.jsx";
import { BankReports } from "./views/bank/BankReports.jsx";
import { BankAccount } from "./views/bank/BankAccount.jsx";

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
    <ErrorBoundary>
      <Routes>
        {/* ==================================================== */}
        {/* 1. PUBLIC ROUTES (No Login Required)                */}
        {/* ==================================================== */}
        <Route path="/" element={<ExplorerPage />} />
        <Route path="/explore" element={<ExplorerPage />} />
        <Route path="/parcel/:ulpin" element={<ExplorerPage />} />
        <Route path="/how-it-works" element={<HowItWorks />} />
        <Route path="/workflow" element={<WorkflowPage />} />

        {/* Auth Routes */}
        <Route path="/auth/citizen" element={<CitizenAuth />} />
        <Route path="/citizen/login" element={<CitizenAuth />} />
        <Route path="/citizen/signup" element={<CitizenSignup />} />
        <Route path="/verify" element={<ExplorerPage />} />
        <Route path="/citizen/transactions" element={<Navigate to="/citizen/transfers" replace />} />
        <Route path="/auth/registrar" element={<RegistrarAuth />} />
        <Route path="/registrar/login" element={<RegistrarAuth />} />
        <Route path="/auth/auditor" element={<AuditorAuth />} />
        <Route path="/auth/bank" element={<BankAuth />} />

        {/* System Error Pages */}
        <Route path="/403" element={<AccessDenied />} />
        <Route path="/unauthorized" element={<AccessDenied />} />
        <Route path="/404" element={<NotFound />} />

        {/* ==================================================== */}
        {/* 2. PROTECTED CITIZEN ROUTES                          */}
        {/* ==================================================== */}
        <Route
          path="/citizen"
          element={
            <ProtectedRoute portal="citizen">
              <Navigate to="/citizen/dashboard" replace />
            </ProtectedRoute>
          }
        />
        <Route
          path="/citizen/dashboard"
          element={
            <ProtectedRoute portal="citizen">
              <CitizenShell>
                <CitizenDashboard />
              </CitizenShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/citizen/my-properties"
          element={
            <ProtectedRoute portal="citizen">
              <CitizenShell>
                <MyProperty />
              </CitizenShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/citizen/my-property"
          element={<Navigate to="/citizen/my-properties" replace />}
        />
        <Route
          path="/citizen/properties"
          element={<Navigate to="/citizen/my-properties" replace />}
        />
        <Route
          path="/citizen/properties/:ulpin"
          element={
            <ProtectedRoute portal="citizen">
              <CitizenShell>
                <PropertyDetail />
              </CitizenShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/citizen/property/:ulpin"
          element={
            <ProtectedRoute portal="citizen">
              <CitizenShell>
                <PropertyDetail />
              </CitizenShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/citizen/associated-properties"
          element={
            <ProtectedRoute portal="citizen">
              <CitizenShell>
                <AssociatedProperties />
              </CitizenShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/citizen/purchases"
          element={
            <ProtectedRoute portal="citizen">
              <CitizenShell>
                <Purchases />
              </CitizenShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/citizen/transfers"
          element={
            <ProtectedRoute portal="citizen">
              <CitizenShell>
                <Transfers />
              </CitizenShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/citizen/transfers/:requestId"
          element={
            <ProtectedRoute portal="citizen">
              <CitizenShell>
                <TransferDetail />
              </CitizenShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/citizen/sell-keys"
          element={
            <ProtectedRoute portal="citizen">
              <CitizenShell>
                <SellKeys />
              </CitizenShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/citizen/sell-keys/:keyId"
          element={
            <ProtectedRoute portal="citizen">
              <CitizenShell>
                <SellKeys />
              </CitizenShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/citizen/succession"
          element={
            <ProtectedRoute portal="citizen">
              <CitizenShell>
                <Succession />
              </CitizenShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/citizen/key-recovery"
          element={
            <ProtectedRoute portal="citizen">
              <CitizenShell>
                <KeyRecovery />
              </CitizenShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/citizen/notifications"
          element={
            <ProtectedRoute portal="citizen">
              <CitizenShell>
                <Notifications />
              </CitizenShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/citizen/account"
          element={
            <ProtectedRoute portal="citizen">
              <CitizenShell>
                <Account />
              </CitizenShell>
            </ProtectedRoute>
          }
        />

        {/* ==================================================== */}
        {/* 3. PROTECTED REGISTRAR ROUTES                        */}
        {/* ==================================================== */}
        <Route
          path="/registrar"
          element={
            <ProtectedRoute portal="registrar">
              <Navigate to="/registrar/dashboard" replace />
            </ProtectedRoute>
          }
        />
        <Route
          path="/registrar/dashboard"
          element={
            <ProtectedRoute portal="registrar">
              <RegistrarShell>
                <RegistrarDashboard />
              </RegistrarShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/registrar/transfers"
          element={
            <ProtectedRoute portal="registrar">
              <RegistrarShell>
                <Queue />
              </RegistrarShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/registrar/queue"
          element={<Navigate to="/registrar/transfers" replace />}
        />
        <Route
          path="/registrar/transfers/:requestId"
          element={
            <ProtectedRoute portal="registrar">
              <RegistrarShell>
                <TransferDesk />
              </RegistrarShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/registrar/transfer-desk"
          element={
            <ProtectedRoute portal="registrar">
              <RegistrarShell>
                <TransferDesk />
              </RegistrarShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/registrar/transfers/:requestId/verify"
          element={
            <ProtectedRoute portal="registrar">
              <RegistrarShell>
                <TransferVerify />
              </RegistrarShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/registrar/parcels"
          element={
            <ProtectedRoute portal="registrar">
              <RegistrarShell>
                <ParcelRegister />
              </RegistrarShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/registrar/parcels/:ulpin"
          element={
            <ProtectedRoute portal="registrar">
              <RegistrarShell>
                <ParcelRegister />
              </RegistrarShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/registrar/succession"
          element={
            <ProtectedRoute portal="registrar">
              <RegistrarShell>
                <SuccessionDesk />
              </RegistrarShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/registrar/succession/:caseId"
          element={
            <ProtectedRoute portal="registrar">
              <RegistrarShell>
                <SuccessionDesk />
              </RegistrarShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/registrar/risk-review"
          element={
            <ProtectedRoute portal="registrar">
              <RegistrarShell>
                <RiskReview />
              </RegistrarShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/registrar/overrides"
          element={
            <ProtectedRoute portal="registrar">
              <RegistrarShell>
                <Overrides />
              </RegistrarShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/registrar/frozen-parcels"
          element={
            <ProtectedRoute portal="registrar">
              <RegistrarShell>
                <FrozenParcels />
              </RegistrarShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/registrar/audit"
          element={
            <ProtectedRoute portal="registrar">
              <RegistrarShell>
                <AuditLog />
              </RegistrarShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/registrar/account"
          element={
            <ProtectedRoute portal="registrar">
              <RegistrarShell>
                <RegistrarAccount />
              </RegistrarShell>
            </ProtectedRoute>
          }
        />

        {/* ==================================================== */}
        {/* 4. PROTECTED AUDITOR ROUTES                          */}
        {/* ==================================================== */}
        <Route
          path="/auditor"
          element={
            <ProtectedRoute portal="auditor">
              <Navigate to="/auditor/dashboard" replace />
            </ProtectedRoute>
          }
        />
        <Route
          path="/auditor/dashboard"
          element={
            <ProtectedRoute portal="auditor">
              <AuditorShell>
                <AuditorDashboard />
              </AuditorShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/auditor/events"
          element={
            <ProtectedRoute portal="auditor">
              <AuditorShell>
                <AuditorEvents />
              </AuditorShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/auditor/events/:eventId"
          element={
            <ProtectedRoute portal="auditor">
              <AuditorShell>
                <AuditorEvents />
              </AuditorShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/auditor/transfers"
          element={
            <ProtectedRoute portal="auditor">
              <AuditorShell>
                <AuditorTransfers />
              </AuditorShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/auditor/transfers/:requestId"
          element={
            <ProtectedRoute portal="auditor">
              <AuditorShell>
                <AuditorTransfers />
              </AuditorShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/auditor/parcels"
          element={
            <ProtectedRoute portal="auditor">
              <AuditorShell>
                <AuditorParcels />
              </AuditorShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/auditor/parcels/:ulpin"
          element={
            <ProtectedRoute portal="auditor">
              <AuditorShell>
                <AuditorParcels />
              </AuditorShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/auditor/overrides"
          element={
            <ProtectedRoute portal="auditor">
              <AuditorShell>
                <AuditorOverrides />
              </AuditorShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/auditor/frozen-parcels"
          element={
            <ProtectedRoute portal="auditor">
              <AuditorShell>
                <AuditorFrozen />
              </AuditorShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/auditor/blockchain"
          element={
            <ProtectedRoute portal="auditor">
              <AuditorShell>
                <AuditorBlockchain />
              </AuditorShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/auditor/reports"
          element={
            <ProtectedRoute portal="auditor">
              <AuditorShell>
                <AuditorReports />
              </AuditorShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/auditor/account"
          element={
            <ProtectedRoute portal="auditor">
              <AuditorShell>
                <AuditorAccount />
              </AuditorShell>
            </ProtectedRoute>
          }
        />

        {/* ==================================================== */}
        {/* 5. PROTECTED BANK ROUTES                             */}
        {/* ==================================================== */}
        <Route
          path="/bank"
          element={
            <ProtectedRoute portal="bank">
              <Navigate to="/bank/dashboard" replace />
            </ProtectedRoute>
          }
        />
        <Route
          path="/bank/dashboard"
          element={
            <ProtectedRoute portal="bank">
              <BankShell>
                <BankDashboard />
              </BankShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/bank/title-checks"
          element={
            <ProtectedRoute portal="bank">
              <BankShell>
                <BankTitleChecks />
              </BankShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/bank/parcels/:ulpin"
          element={
            <ProtectedRoute portal="bank">
              <BankShell>
                <BankTitleChecks />
              </BankShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/bank/mortgages"
          element={
            <ProtectedRoute portal="bank">
              <BankShell>
                <BankMortgages />
              </BankShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/bank/blocked-cases"
          element={
            <ProtectedRoute portal="bank">
              <BankShell>
                <BankBlockedCases />
              </BankShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/bank/reports"
          element={
            <ProtectedRoute portal="bank">
              <BankShell>
                <BankReports />
              </BankShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/bank/account"
          element={
            <ProtectedRoute portal="bank">
              <BankShell>
                <BankAccount />
              </BankShell>
            </ProtectedRoute>
          }
        />

        {/* ==================================================== */}
        {/* 6. FALLBACK (404 Not Found)                          */}
        {/* ==================================================== */}
        <Route path="*" element={<NotFound />} />
      </Routes>
    </ErrorBoundary>
    </MotionConfig>
  );
}
