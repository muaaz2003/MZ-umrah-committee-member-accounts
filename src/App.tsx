import React, { useState, useEffect } from 'react';
import {
  Member,
  Payment,
  Receipt,
  Installment,
  Refund,
  CancellationNotice,
  QarzaHasanaAgreement,
  AuditLog,
  CommitteeSettings,
  AuthUser,
} from './types';
import {
  getAllMembers,
  getAllPayments,
  getAllReceipts,
  getAllInstallments,
  getAllRefunds,
  getAllCancellations,
  getAllQarzaAgreements,
  getAllAuditLogs,
  getSettings,
  saveSettings,
  getMemberById,
  getMemberInstallments,
  updateMemberRegistrationFeeStatus,
  deleteMemberCompletely,
  restoreMemberToActive,
  deleteReceiptAndRevertPayment,
  updateReceiptDetails,
  stripPhotosForCache,
  DEFAULT_SETTINGS,
} from './services/firebaseService';
import {
  calculateFinancialSummary,
  computeInstallmentStatus,
  isInstallmentOverdue,
  getTodayKarachiDate,
} from './utils/calculations';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { auth } from './firebase/config';
import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { QistWasoolModal } from './components/QistWasoolModal';
import { ReceiptModal } from './components/ReceiptModal';
import { AddMemberModal } from './components/AddMemberModal';
import { DeleteMemberModal } from './components/DeleteMemberModal';
import { ReceiptVerificationView } from './components/ReceiptVerificationView';

// Pages
import { DashboardPage } from './pages/DashboardPage';
import { MembersListPage } from './pages/MembersListPage';
import { MemberProfilePage } from './pages/MemberProfilePage';
import { QistWasooliPage } from './pages/QistWasooliPage';
import { DueInstallmentsPage } from './pages/DueInstallmentsPage';
import { ReceiptsListPage } from './pages/ReceiptsListPage';
import { RefundsPage } from './pages/RefundsPage';
import { CancellationsPage } from './pages/CancellationsPage';
import { QarzaHasanaPage } from './pages/QarzaHasanaPage';
import { RegistrationFeesPage } from './pages/RegistrationFeesPage';
import { ReportsPage } from './pages/ReportsPage';
import { AuditLogsPage } from './pages/AuditLogsPage';
import { SettingsPage } from './pages/SettingsPage';
import { MemberPortalPage } from './pages/MemberPortalPage';
import { ZatiRecordPage } from './pages/ZatiRecordPage';
import { AdminLoginModal } from './components/AdminLoginModal';
import { InstallAppBanner } from './components/InstallAppBanner';

export function App() {
  // Admin authentication state managed strictly by Firebase Authentication
  const [isAdminLoggedIn, setIsAdminLoggedIn] = useState<boolean>(() => {
    return auth.currentUser != null;
  });
  const [isAdminLoginModalOpen, setIsAdminLoginModalOpen] = useState(false);
  // Page the admin asked for before being sent to the login modal
  const [pendingPage, setPendingPage] = useState<string | null>(null);

  // Navigation & Page State - Default to 'zati-record' as requested by user
  const [currentPage, setCurrentPage] = useState<string>('zati-record');
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  // QR Receipt Verification Mode
  const [verifyReceiptId, setVerifyReceiptId] = useState<string | null>(null);

  // Authentication State
  const [currentUser, setCurrentUser] = useState<AuthUser>(() => {
    if (auth.currentUser) {
      return {
        uid: auth.currentUser.uid,
        email: auth.currentUser.email || 'admin@mzumrah.com',
        name: auth.currentUser.displayName || 'Abdul Shakoor Madni (Admin)',
        role: 'SUPER ADMIN',
      };
    }
    return {
      uid: 'public-visitor',
      email: 'visitor@mzumrah.com',
      name: 'عوامی ممبر (Visitor)',
      role: 'MEMBER',
    };
  });

  // Database Data States - Zero unauthenticated pre-fill to prevent memory data leaks
  const [members, setMembers] = useState<Member[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [installments, setInstallments] = useState<Installment[]>([]);
  const [refunds, setRefunds] = useState<Refund[]>([]);
  const [cancellations, setCancellations] = useState<CancellationNotice[]>([]);
  const [qarzaAgreements, setQarzaAgreements] = useState<QarzaHasanaAgreement[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [settings, setSettingsState] = useState<CommitteeSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);

  // Modals
  const [isQistModalOpen, setIsQistModalOpen] = useState(false);
  const [qistTargetMember, setQistTargetMember] = useState<Member | null>(null);
  const [qistTargetInstallments, setQistTargetInstallments] = useState<Installment[]>([]);
  const [qistEditingReceipt, setQistEditingReceipt] = useState<Receipt | null>(null);
  const [isAddMemberModalOpen, setIsAddMemberModalOpen] = useState(false);
  const [memberToEdit, setMemberToEdit] = useState<Member | null>(null);
  const [memberToDelete, setMemberToDelete] = useState<Member | null>(null);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isDeletingMember, setIsDeletingMember] = useState(false);
  const [deleteMemberError, setDeleteMemberError] = useState<string | null>(null);
  const [activeReceipt, setActiveReceipt] = useState<Receipt | null>(null);
  const [isReceiptModalOpen, setIsReceiptModalOpen] = useState(false);
  const [isReceiptDuplicate, setIsReceiptDuplicate] = useState(false);

  // URL routing:
  //   ?verify=<receiptId>  -> public receipt verification (QR codes)
  //   ?page=<pageId>       -> home screen shortcuts
  //   #/<pageId>           -> normal in-app navigation, so reload / back / forward keep the page
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const verifyId = urlParams.get('verify');
    if (verifyId) {
      setVerifyReceiptId(verifyId);
    }

    const applyLocation = () => {
      const hashPage = window.location.hash.replace(/^#\/?/, '').trim();
      if (hashPage) {
        setSelectedMemberId(null);
        setCurrentPage(hashPage);
      }
    };

    const pageParam = urlParams.get('page');
    if (pageParam) {
      setCurrentPage(pageParam);
      window.history.replaceState(null, '', `#/${pageParam}`);
    } else {
      applyLocation();
    }

    window.addEventListener('hashchange', applyLocation);
    return () => window.removeEventListener('hashchange', applyLocation);
  }, []);

  // Fetch data from Firestore.
  // CRITICAL SECURITY: Only loads administrative collections if user is verified and authenticated via Firebase Auth
  const loadAllData = async (showSpinner: boolean = false) => {
    // If not authenticated, do NOT fetch sensitive collections into browser memory
    if (!auth.currentUser) {
      setLoading(false);
      return;
    }

    let safetyTimer: any;
    if (showSpinner) {
      setLoading(true);
      safetyTimer = setTimeout(() => {
        setLoading(false);
      }, 1500);
    }

    try {
      const [
        membersResult,
        paymentsResult,
        receiptsResult,
        installmentsResult,
        refundsResult,
        cancellationsResult,
        qarzaResult,
        auditLogsResult,
        settingsResult,
      ] = await Promise.allSettled([
        getAllMembers(),
        getAllPayments(),
        getAllReceipts(),
        getAllInstallments(),
        getAllRefunds(),
        getAllCancellations(),
        getAllQarzaAgreements(),
        getAllAuditLogs(),
        getSettings(),
      ]);

      const membersData = membersResult.status === 'fulfilled' && membersResult.value ? membersResult.value : [];
      const paymentsData = paymentsResult.status === 'fulfilled' && paymentsResult.value ? paymentsResult.value : [];
      const receiptsData = receiptsResult.status === 'fulfilled' && receiptsResult.value ? receiptsResult.value : [];
      const installmentsData = installmentsResult.status === 'fulfilled' && installmentsResult.value ? installmentsResult.value : [];
      const refundsData = refundsResult.status === 'fulfilled' && refundsResult.value ? refundsResult.value : [];
      const cancellationsData = cancellationsResult.status === 'fulfilled' && cancellationsResult.value ? cancellationsResult.value : [];
      const qarzaData = qarzaResult.status === 'fulfilled' && qarzaResult.value ? qarzaResult.value : [];
      const auditLogsData = auditLogsResult.status === 'fulfilled' && auditLogsResult.value ? auditLogsResult.value : [];
      const settingsData = settingsResult.status === 'fulfilled' && settingsResult.value ? settingsResult.value : null;

      if (membersResult.status === 'fulfilled') {
        setMembers(membersData || []);
      }

      setPayments(paymentsData);
      setReceipts(receiptsData);
      setInstallments(installmentsData);
      setRefunds(refundsData);
      setCancellations(cancellationsData);
      setQarzaAgreements(qarzaData);
      setAuditLogs(auditLogsData);
      if (settingsData) {
        setSettingsState(settingsData);
      }
    } catch (err) {
      console.error('Error loading Firestore data:', err);
    } finally {
      if (safetyTimer) clearTimeout(safetyTimer);
      setLoading(false);
    }
  };

  // Standard Firebase Auth Session Tracking
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      if (firebaseUser) {
        setIsAdminLoggedIn(true);
        setCurrentUser({
          uid: firebaseUser.uid,
          email: firebaseUser.email || 'hafizmadni2003@gmail.com',
          name: firebaseUser.displayName || 'Abdul Shakoor Madni (Super Admin)',
          role: 'SUPER ADMIN',
        });
        loadAllData(false);
      } else {
        setIsAdminLoggedIn(false);
        setCurrentUser({
          uid: 'public-visitor',
          email: 'visitor@mzumrah.com',
          name: 'عوامی ممبر (Visitor)',
          role: 'MEMBER',
        });
        // DATA LEAK FIX: Wipe all in-memory arrays when unauthenticated
        setMembers([]);
        setPayments([]);
        setReceipts([]);
        setInstallments([]);
        setRefunds([]);
        setCancellations([]);
        setQarzaAgreements([]);
        setAuditLogs([]);
        setLoading(false);

        // Clean any legacy stored sensitive data
        try {
          localStorage.removeItem('mz_admin_session');
          localStorage.removeItem('mz_cached_members');
          localStorage.removeItem('mz_admin_custom_password');
        } catch {}
      }
    });

    return () => unsubscribe();
  }, []);

  // Instant optimistic toggle for Registration Fee (Unpaid <-> Paid)
  const handleToggleMemberRegistrationFee = async (memberId: string, nextStatus: 'Paid' | 'Unpaid') => {
    // 1. Instant optimistic state update: 0ms UI delay, no spinner, no full-screen reload!
    setMembers((prev) =>
      prev.map((m) => (m.id === memberId ? { ...m, registrationFeeStatus: nextStatus } : m))
    );

    // 2. Persist to Firestore in background
    try {
      await updateMemberRegistrationFeeStatus(memberId, nextStatus, currentUser.email);
      // Silent refresh without spinner
      loadAllData(false);
    } catch (err) {
      console.error('Failed to update registration fee in Firestore:', err);
      loadAllData(false);
    }
  };

  // Calculated Financial Summary
  const summary = calculateFinancialSummary(
    members,
    payments,
    refunds,
    cancellations,
    qarzaAgreements
  );

  // Overdue count and today due count (Active members only)
  const activeMemberIds = new Set(
    members.filter((m) => m.status === 'Active').map((m) => m.id)
  );
  const overdueCount = installments.filter(
    (i) => activeMemberIds.has(i.memberId) && isInstallmentOverdue(i)
  ).length;
  const todayStr = getTodayKarachiDate();
  const todayDueCount = installments.filter(
    (i) =>
      activeMemberIds.has(i.memberId) &&
      i.dueDate === todayStr &&
      computeInstallmentStatus(i, todayStr) !== 'Paid'
  ).length;

  // Open Qist Wasool Modal - Instant response without blocking network requests
  const handleOpenQistWasool = (member?: Member, targetInstallment?: Installment) => {
    setQistEditingReceipt(null);
    const target = member || null;
    setQistTargetMember(target);
    if (target) {
      // Instantly populate from in-memory state
      const insts = installments.filter((i) => i.memberId === target.id);
      setQistTargetInstallments(insts);
    } else {
      setQistTargetInstallments([]);
    }
    setIsQistModalOpen(true);
  };

  // Open Qist Wasool Modal directly in Edit Mode for an existing receipt
  const handleOpenEditReceiptInQistModal = (receipt: Receipt) => {
    const target = members.find((m) => m.id === receipt.memberId) || null;
    setQistEditingReceipt(receipt);
    setQistTargetMember(target);
    if (target) {
      const insts = installments.filter((i) => i.memberId === target.id);
      setQistTargetInstallments(insts);
    } else {
      setQistTargetInstallments([]);
    }
    setIsQistModalOpen(true);
  };

  // On payment recorded successfully - Instant UI response
  const handlePaymentSuccess = (receipt: Receipt) => {
    setIsQistModalOpen(false);
    setQistEditingReceipt(null);
    setActiveReceipt(receipt);
    setIsReceiptDuplicate(false);
    setIsReceiptModalOpen(true);
    // Refresh Firestore data silently in background WITHOUT full-page spinner
    loadAllData(false);
  };

  // On member created successfully - Instant UI response
  const handleMemberCreated = (newMember: Member) => {
    setIsAddMemberModalOpen(false);
    setMemberToEdit(null);
    setMembers((prev) => [newMember, ...prev]);
    setSelectedMemberId(newMember.id);
    setCurrentPage('profile');
    // Refresh Firestore data silently in background
    loadAllData(false);
  };

  // Open Add Member Form Modal
  const handleOpenAddMember = () => {
    setMemberToEdit(null);
    setIsAddMemberModalOpen(true);
  };

  // Open Edit Member Form Modal
  const handleOpenEditMember = (member: Member) => {
    setMemberToEdit(member);
    setIsAddMemberModalOpen(true);
  };

  // Open Delete Member Confirmation (Surety) Modal
  const handleOpenDeleteMember = (member: Member) => {
    setDeleteMemberError(null);
    setMemberToDelete(member);
    setIsDeleteModalOpen(true);
  };

  // On member updated successfully - Instant UI response
  const handleMemberUpdated = (updatedMember: Member) => {
    setIsAddMemberModalOpen(false);
    setMemberToEdit(null);
    // Instant optimistic update
    setMembers((prev) => prev.map((m) => (m.id === updatedMember.id ? updatedMember : m)));
    // Refresh Firestore data silently in background
    loadAllData(false);
  };

  // Confirm complete deletion of member and all associated records
  const handleConfirmDeleteMember = async (memberId: string) => {
    try {
      setIsDeletingMember(true);
      setDeleteMemberError(null);

      // 1. Perform Firestore complete batch delete first (respects Active/Defaulted loan block)
      await deleteMemberCompletely(memberId, currentUser.email);

      // 2. Update local UI state after Firestore succeeds
      setMembers((prev) => {
        const next = prev.filter((m) => m.id !== memberId);
        try {
          localStorage.setItem('mz_cached_members', JSON.stringify(stripPhotosForCache(next)));
        } catch {}
        return next;
      });
      setInstallments((prev) => prev.filter((i) => i.memberId !== memberId));
      setPayments((prev) => prev.filter((p) => p.memberId !== memberId));
      setReceipts((prev) => prev.filter((r) => r.memberId !== memberId));
      setRefunds((prev) => prev.filter((rf) => rf.memberId !== memberId));
      setCancellations((prev) =>
        prev.filter((c) => !(c.memberId === memberId && c.status === 'Settled'))
      );

      if (selectedMemberId === memberId) {
        setSelectedMemberId(null);
        setCurrentPage('members');
      }

      setIsDeletingMember(false);
      setIsDeleteModalOpen(false);
      setMemberToDelete(null);

      // 3. Silent background refresh
      loadAllData(false);
    } catch (err: any) {
      console.error('Failed to delete member:', err);
      setIsDeletingMember(false);
      setDeleteMemberError(err?.message || 'ممبر کو حذف کرنے میں خرابی پیش آئی۔');
    }
  };

  // Restore cancelled or archived member to Active status
  const handleRestoreMemberToActive = async (memberId: string): Promise<boolean> => {
    try {
      // 1. Optimistic update
      setMembers((prev) => {
        const next = prev.map((m) => (m.id === memberId ? { ...m, status: 'Active' as const } : m));
        try {
          localStorage.setItem('mz_cached_members', JSON.stringify(stripPhotosForCache(next)));
        } catch {}
        return next;
      });

      // 2. Perform Firestore update
      await restoreMemberToActive(memberId, currentUser.email);

      // 3. Background reload
      loadAllData(false);
      return true;
    } catch (err) {
      console.error('Error restoring member:', err);
      loadAllData(false);
      return false;
    }
  };

  // Admin Login and Logout Handlers
  const handleAdminLoginSuccess = () => {
    setIsAdminLoggedIn(true);
    const destination = pendingPage && pendingPage !== 'zati-record' ? pendingPage : 'dashboard';
    setPendingPage(null);
    setCurrentPage(destination);
    if (window.location.hash !== `#/${destination}`) {
      window.location.hash = `#/${destination}`;
    }
    setIsAdminLoginModalOpen(false);
  };

  const handleAdminLogout = async () => {
    try {
      await signOut(auth);
    } catch (err) {
      console.error('Logout error:', err);
    }
    setIsAdminLoggedIn(false);
    setCurrentUser({
      uid: 'public-visitor',
      email: 'visitor@mzumrah.com',
      name: 'عوامی ممبر (Visitor)',
      role: 'MEMBER',
    });
    // Ensure all memory state is wiped immediately
    setMembers([]);
    setPayments([]);
    setReceipts([]);
    setInstallments([]);
    setRefunds([]);
    setCancellations([]);
    setQarzaAgreements([]);
    setAuditLogs([]);
    setCurrentPage('zati-record');
    setSelectedMemberId(null);
    if (window.location.hash !== '#/zati-record') {
      window.location.hash = '#/zati-record';
    }
  };

  // Single navigation entry point: applies the admin-only gate and keeps the URL in sync,
  // so a link always either navigates or asks for login - never silently does nothing.
  const navigate = (page: string) => {
    setSelectedMemberId(null);

    if (page !== 'zati-record' && !isAdminLoggedIn) {
      setPendingPage(page);
      setIsAdminLoginModalOpen(true);
      return;
    }

    setCurrentPage(page);
    if (window.location.hash !== `#/${page}`) {
      window.location.hash = `#/${page}`;
    }
  };

  // If viewing a verification QR link
  if (verifyReceiptId) {
    return (
      <ReceiptVerificationView
        receiptId={verifyReceiptId}
        onBackToApp={() => {
          setVerifyReceiptId(null);
          // Remove query param from browser URL cleanly
          window.history.pushState({}, document.title, window.location.pathname);
        }}
      />
    );
  }

  const selectedMember = members.find((m) => m.id === selectedMemberId);

  return (
    <div className="min-h-screen bg-[#F9FAF8] text-[#1F2937] flex flex-col font-sans selection:bg-emerald-200">
      {/* Sidebar Navigation */}
      <Sidebar
        currentPage={currentPage}
        onNavigate={navigate}
        userRole={currentUser.role}
        onOpenQistWasool={() => handleOpenQistWasool()}
        onOpenAddMember={handleOpenAddMember}
        isMobileOpen={isMobileMenuOpen}
        setIsMobileOpen={setIsMobileMenuOpen}
        overdueCount={overdueCount}
        isAdminLoggedIn={isAdminLoggedIn}
        onOpenAdminLogin={() => setIsAdminLoginModalOpen(true)}
        onAdminLogout={handleAdminLogout}
      />

      {/* Main Content Area: lg:pl-64 ensures desktop layout is never hidden behind sidebar */}
      <div className="lg:pl-64 flex-1 flex flex-col min-w-0">
        {/* Top Header */}
        <Header
          members={members}
          onSelectMember={(memberId) => {
            setSelectedMemberId(memberId);
            setCurrentPage('profile');
          }}
          overdueCount={overdueCount}
          todayDueCount={todayDueCount}
          onNavigate={navigate}
          currentPage={currentPage}
          selectedMember={selectedMember}
          onToggleMobileMenu={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
          isAdminLoggedIn={isAdminLoggedIn}
          onOpenAdminLogin={() => setIsAdminLoginModalOpen(true)}
          onAdminLogout={handleAdminLogout}
        />

        {/* Page Content Container */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {loading && members.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 space-y-4">
              <div className="w-12 h-12 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin" />
              <p className="text-sm font-semibold text-emerald-900">
                Synchronizing MZA Umrah Committee Ledger...
              </p>
              <button
                type="button"
                onClick={() => setLoading(false)}
                className="text-xs text-emerald-700 underline hover:text-emerald-900 cursor-pointer pt-2"
              >
                براہ راست صفحہ کھولیں (Open Page Now)
              </button>
            </div>
          ) : !isAdminLoggedIn || currentPage === 'zati-record' ? (
            /* Public Member Record Search Page ("Apna Zati Record Talash Karein") */
            <ZatiRecordPage
              members={members}
              installments={installments}
              receipts={receipts}
              onOpenReceipt={(rec) => {
                setActiveReceipt(rec);
                setIsReceiptDuplicate(true);
                setIsReceiptModalOpen(true);
              }}
              onOpenAdminLogin={() => setIsAdminLoginModalOpen(true)}
              isAdminLoggedIn={isAdminLoggedIn}
            />
          ) : selectedMemberId && selectedMember ? (
            /* Member Profile / Full Ledger View */
            <MemberProfilePage
              member={selectedMember}
              onBack={() => {
                setSelectedMemberId(null);
                setCurrentPage('members');
              }}
              onOpenQistWasool={(m, inst) => handleOpenQistWasool(m, inst)}
              onOpenReceipt={(rec) => {
                setActiveReceipt(rec);
                setIsReceiptDuplicate(true);
                setIsReceiptModalOpen(true);
              }}
              userRole={currentUser.role}
              currentUserEmail={currentUser.email}
              onRefreshMember={() => loadAllData(false)}
            />
          ) : currentPage === 'dashboard' ? (
            /* Dashboard View */
            <DashboardPage
              members={members}
              payments={payments}
              receipts={receipts}
              refunds={refunds}
              summary={summary}
              installments={installments}
              settings={settings}
              onOpenQistWasool={handleOpenQistWasool}
              onOpenAddMember={handleOpenAddMember}
              onOpenEditMember={handleOpenEditMember}
              onOpenDeleteMember={handleOpenDeleteMember}
              onSelectMember={(id) => {
                setSelectedMemberId(id);
                setCurrentPage('profile');
              }}
              onOpenReceipt={(rec) => {
                setActiveReceipt(rec);
                setIsReceiptDuplicate(true);
                setIsReceiptModalOpen(true);
              }}
              onNavigate={navigate}
            />
          ) : currentPage === 'members' ? (
            /* All Members View */
            <MembersListPage
              key="members"
              members={members}
              onOpenAddMember={handleOpenAddMember}
              onOpenEditMember={handleOpenEditMember}
              onOpenDeleteMember={handleOpenDeleteMember}
              onOpenQistWasool={handleOpenQistWasool}
              onSelectMember={(id) => {
                setSelectedMemberId(id);
                setCurrentPage('profile');
              }}
              userRole={currentUser.role}
            />
          ) : currentPage === 'plan-24' ? (
            /* 24 Month Committee Members (Rs. 120,000) */
            <MembersListPage
              key="plan-24"
              members={members}
              onOpenAddMember={handleOpenAddMember}
              onOpenEditMember={handleOpenEditMember}
              onOpenDeleteMember={handleOpenDeleteMember}
              onOpenQistWasool={handleOpenQistWasool}
              onSelectMember={(id) => {
                setSelectedMemberId(id);
                setCurrentPage('profile');
              }}
              userRole={currentUser.role}
              initialPlanFilter={24}
            />
          ) : currentPage === 'plan-36' ? (
            /* 36 Month Committee Members (Rs. 180,000) */
            <MembersListPage
              key="plan-36"
              members={members}
              onOpenAddMember={handleOpenAddMember}
              onOpenEditMember={handleOpenEditMember}
              onOpenDeleteMember={handleOpenDeleteMember}
              onOpenQistWasool={handleOpenQistWasool}
              onSelectMember={(id) => {
                setSelectedMemberId(id);
                setCurrentPage('profile');
              }}
              userRole={currentUser.role}
              initialPlanFilter={36}
            />
          ) : currentPage === 'collection' ? (
            /* Qist Wasooli / Collection Dashboard */
            <QistWasooliPage
              payments={payments}
              receipts={receipts}
              onOpenQistWasool={() => handleOpenQistWasool()}
              onOpenReceipt={(rec) => {
                setActiveReceipt(rec);
                setIsReceiptDuplicate(true);
                setIsReceiptModalOpen(true);
              }}
            />
          ) : currentPage === 'due' ? (
            /* Due Installments (Fixed 15th monthly system) */
            <DueInstallmentsPage
              key="due"
              installments={installments}
              members={members}
              onOpenQistWasool={handleOpenQistWasool}
              onSelectMember={(id) => {
                setSelectedMemberId(id);
                setCurrentPage('profile');
              }}
            />
          ) : currentPage === 'overdue' ? (
            /* Overdue Installments */
            <DueInstallmentsPage
              key="overdue"
              installments={installments}
              members={members}
              onOpenQistWasool={handleOpenQistWasool}
              onSelectMember={(id) => {
                setSelectedMemberId(id);
                setCurrentPage('profile');
              }}
              onlyOverdue={true}
            />
          ) : currentPage === 'receipts' ? (
            /* All Issued Receipts */
            <ReceiptsListPage
              receipts={receipts}
              onOpenReceipt={(rec, isDup) => {
                setActiveReceipt(rec);
                setIsReceiptDuplicate(isDup ?? true);
                setIsReceiptModalOpen(true);
              }}
              onDeleteReceipt={async (rec) => {
                setReceipts((prev) => prev.filter((r) => r.id !== rec.id));
                setPayments((prev) => prev.filter((p) => p.receiptId !== rec.id && p.receiptNumber !== rec.receiptNumber));
                await deleteReceiptAndRevertPayment(rec.id, currentUser.email);
                await loadAllData(false);
              }}
              onEditReceipt={handleOpenEditReceiptInQistModal}
            />
          ) : currentPage === 'refunds' ? (
            /* Refund Vouchers */
            <RefundsPage
              refunds={refunds}
              members={members}
              currentUserEmail={currentUser.email}
              onRefresh={() => loadAllData(false)}
            />
          ) : currentPage === 'cancellations' ? (
            /* Cancellation Notices & Record */
            <CancellationsPage
              cancellations={cancellations}
              members={members}
              currentUserEmail={currentUser.email}
              onRestoreMember={handleRestoreMemberToActive}
              onRefresh={() => loadAllData(false)}
            />
          ) : currentPage === 'qarza-hasana' ? (
            /* Qarza-e-Hasana Loan Agreement & Ledger */
            <QarzaHasanaPage
              agreements={qarzaAgreements}
              members={members}
              currentUserEmail={currentUser.email}
              onRefresh={() => loadAllData(false)}
            />
          ) : currentPage === 'registration-fees' ? (
            /* Registration Fees Ledger */
            <RegistrationFeesPage
              members={members}
              settings={settings}
              currentUserEmail={currentUser.email}
              onRefresh={() => loadAllData(false)}
              onToggleFeeStatus={handleToggleMemberRegistrationFee}
            />
          ) : currentPage === 'reports' ? (
            /* Reports & Export */
            <ReportsPage
              members={members}
              payments={payments}
              summary={summary}
              installments={installments}
              currentUserEmail={currentUser.email}
              onBackupCompleted={() => loadAllData(false)}
            />
          ) : currentPage === 'audit-logs' ? (
            /* Audit Logs */
            <AuditLogsPage auditLogs={auditLogs} />
          ) : currentPage === 'settings' ? (
            /* System Settings */
            <SettingsPage
              settings={settings}
              onSaveSettings={async (newSettings) => {
                await saveSettings(newSettings, currentUser.email);
                setSettingsState(newSettings);
                await loadAllData(false);
              }}
              userRole={currentUser.role}
              currentUserEmail={currentUser.email}
              onBackupCompleted={() => loadAllData(false)}
              members={members}
              installments={installments}
              onRescheduleCompleted={() => loadAllData(false)}
            />
          ) : (
            <div className="p-8 text-center text-slate-500">Page not found</div>
          )}
        </main>
      </div>

      {/* Primary Payment Recording Modal ("QIST WASOOL KAREIN") */}
      <QistWasoolModal
        isOpen={isQistModalOpen}
        onClose={() => {
          setIsQistModalOpen(false);
          setQistEditingReceipt(null);
        }}
        member={qistTargetMember}
        installments={qistTargetInstallments}
        allMembers={members}
        allInstallments={installments}
        onPaymentSuccess={handlePaymentSuccess}
        staffName={currentUser.name}
        editingReceipt={qistEditingReceipt}
      />

      {/* Add / Edit Member Modal */}
      <AddMemberModal
        isOpen={isAddMemberModalOpen}
        onClose={() => {
          setIsAddMemberModalOpen(false);
          setMemberToEdit(null);
        }}
        onMemberCreated={handleMemberCreated}
        onMemberUpdated={handleMemberUpdated}
        memberToEdit={memberToEdit}
        currentUserEmail={currentUser.email}
        existingMembers={members}
        settings={settings}
      />

      {/* Delete Member Confirmation (Surety) Modal */}
      <DeleteMemberModal
        isOpen={isDeleteModalOpen}
        member={memberToDelete}
        onClose={() => {
          if (!isDeletingMember) {
            setIsDeleteModalOpen(false);
            setMemberToDelete(null);
            setDeleteMemberError(null);
          }
        }}
        onConfirmDelete={handleConfirmDeleteMember}
        isDeleting={isDeletingMember}
        errorMessage={deleteMemberError}
      />

      {/* Official Umrah Committee Printable Receipt Modal */}
      <ReceiptModal
        isOpen={isReceiptModalOpen}
        onClose={() => setIsReceiptModalOpen(false)}
        receipt={activeReceipt}
        isDuplicate={isReceiptDuplicate}
      />

      {/* Admin Login Modal (Firebase Auth) */}
      <AdminLoginModal
        isOpen={isAdminLoginModalOpen}
        onClose={() => {
          setIsAdminLoginModalOpen(false);
          setPendingPage(null);
        }}
        onSuccess={handleAdminLoginSuccess}
      />

      {/* Home screen install prompt (PWA) */}
      <InstallAppBanner />
    </div>
  );
}

export default App;
