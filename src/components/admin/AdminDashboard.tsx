import React, { useState, useMemo } from 'react';
import { useSomiti } from '../../context/SomitiContext';
import { Member, CollectionRecord } from '../../types';
import { PrintableStatement } from '../common/PrintableStatement';
import { GoogleSheetView } from '../common/GoogleSheetView';
import { GoogleDriveView } from '../common/GoogleDriveView';
import { ManualCollectionPrintSheet } from '../common/ManualCollectionPrintSheet';
import { YearEndDistributionView } from './YearEndDistributionView';
import { WhatsAppDuesModal } from '../common/WhatsAppDuesModal';
import { formatBanglaDateWithDay, toBanglaDigits, addDaysISO } from '../../utils/dateUtils';
import { isLastDayOfMonth } from '../../utils/whatsappUtils';
import { detectDuplicateMemberPairs } from '../../utils/memberDedupe';
import {
  needsBengaliConversion,
  transliterateMembersToBengaliAI,
  hasLatinLetters
} from '../../services/memberAiService';
import { 
  Users, 
  Wallet, 
  CreditCard, 
  Coins, 
  AlertCircle, 
  Plus, 
  Search, 
  Edit3, 
  Trash2, 
  FileText, 
  Printer, 
  CheckCircle, 
  AlertTriangle, 
  Bell, 
  FileSpreadsheet, 
  Percent, 
  Save, 
  Cloud,
  X,
  ArrowUpDown,
  History,
  TrendingUp,
  ShieldCheck,
  Download,
  Upload,
  HardDrive,
  FileDown,
  CalendarOff,
  CalendarCheck,
  PlusCircle,
  MessageCircle,
  Sparkles,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';

interface AdminDashboardProps {
  onOpenCollectorForDate?: (dateStr?: string) => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ onOpenCollectorForDate }) => {
  const { 
    members, 
    collections, 
    loans, 
    notices, 
    updateNotices, 
    addMember, 
    updateMember, 
    deleteMember, 
    clearAllDemoMembers,
    mergeMultipleDuplicatePairs,
    translateMemberNamesWithAI,
    selectedYear,
    updateMemberDailyTarget,
    editCollectionRecord,
    deleteCollectionRecord,
    addOrEditCollectionByAdmin,
    offDays,
    finalSubmission,
    toggleOffDay,
    markFinalSubmission,
    isViewingArchive,
    approveLoan,
    repayLoan,
    getMemberFinancials,
    getTodayUnpaidMembers,
    selectedDate,
    setSelectedDate,
    totalMembersCount,
    totalSavingsInSomiti,
    totalActiveLoansInSomiti,
    netLiquidCashInHand,
    todayTotalCollection,
    exportBackupFile,
    exportCollectionsCsv,
    restoreBackupFromFile
  } = useSomiti();

  // Active Admin Tab
  const [activeTab, setActiveTab] = useState<'members' | 'loans' | 'collections' | 'yearend' | 'notices' | 'sheets' | 'drive' | 'backup'>('members');

  // Search & Filter for members
  const [memberSearch, setMemberSearch] = useState('');
  
  // Member statement print modal & confirm/feedback states
  const [statementMemberId, setStatementMemberId] = useState<string | null>(null);
  const [showManualPrintSheet, setShowManualPrintSheet] = useState(false);
  const [showWhatsAppModal, setShowWhatsAppModal] = useState(false);
  const [whatsAppInitialMode, setWhatsAppInitialMode] = useState<'daily' | 'monthEnd'>('daily');
  const [confirmClearMembers, setConfirmClearMembers] = useState(false);
  const [confirmDeleteMemberId, setConfirmDeleteMemberId] = useState<string | null>(null);
  const [isMergingAdminDups, setIsMergingAdminDups] = useState(false);
  const [isTranslatingNames, setIsTranslatingNames] = useState(false);
  const [isConvertingSingleName, setIsConvertingSingleName] = useState(false);
  const [aiTranslateBanner, setAiTranslateBanner] = useState<{ success: boolean; message: string } | null>(null);

  // Add Member Modal State
  const [showAddModal, setShowAddModal] = useState(false);
  const [addMemberError, setAddMemberError] = useState<string | null>(null);
  const [newMemberForm, setNewMemberForm] = useState({
    nameBn: '',
    nameEn: '',
    shopNameBn: '',
    shopNumber: '',
    phone: '',
    dailyTarget: 300,
    pin: '1234',
    joinedDate: new Date().toISOString().split('T')[0],
    status: 'active' as 'active' | 'paused'
  });

  // Edit Member Modal State (Name, Target, Phone)
  const [editingMember, setEditingMember] = useState<Member | null>(null);
  const [editMemberError, setEditMemberError] = useState<string | null>(null);
  const [editMemberForm, setEditMemberForm] = useState({
    nameBn: '',
    dailyTarget: 300,
    phone: '',
    shopNameBn: ''
  });

  // Edit Daily Target Modal
  const [targetEditMember, setTargetEditMember] = useState<Member | null>(null);
  const [newTargetVal, setNewTargetVal] = useState<number>(300);

  // Loan Approval Modal State (Flexible any-amount + explicit loan date)
  const [showLoanModal, setShowLoanModal] = useState(false);
  const [selectedLoanMemberId, setSelectedLoanMemberId] = useState<string>(members[0]?.id || '');
  const [loanAmountStr, setLoanAmountStr] = useState<string>('5000');
  const [loanDateInput, setLoanDateInput] = useState<string>(selectedDate);
  const [allowOverLimitLoan, setAllowOverLimitLoan] = useState<boolean>(false);
  const [loanNotesInput, setLoanNotesInput] = useState<string>('ব্যবসায়িক প্রয়োজনে ০% সুদমুক্ত অভ্যন্তরীণ ঋণ');
  const [loanFeedback, setLoanFeedback] = useState<{ success: boolean; message: string } | null>(null);

  // Loan Repayment Modal State
  const [showRepayModal, setShowRepayModal] = useState(false);
  const [selectedRepayLoanId, setSelectedRepayLoanId] = useState<string>('');
  const [repayAmountStr, setRepayAmountStr] = useState<string>('1000');
  const [repayDateInput, setRepayDateInput] = useState<string>(selectedDate);
  const [repayReceiptInput, setRepayReceiptInput] = useState<string>('');
  const [repayFeedback, setRepayFeedback] = useState<{ success: boolean; message: string } | null>(null);

  // Collection Correction / Add / Delete Modal State
  const [editColRecord, setEditColRecord] = useState<CollectionRecord | null>(null);
  const [correctedAmountStr, setCorrectedAmountStr] = useState<string>('');
  const [correctionNote, setCorrectionNote] = useState<string>('এডমিন কর্তৃক কালেকশন সংশোধন');
  const [collectionSearch, setCollectionSearch] = useState<string>('');
  const [collectionViewFilter, setCollectionViewFilter] = useState<'paid' | 'unpaid'>('paid');
  const [showAdminAddColModal, setShowAdminAddColModal] = useState<boolean>(false);
  const [adminAddMemberId, setAdminAddMemberId] = useState<string>(members[0]?.id || '');
  const [adminAddAmountStr, setAdminAddAmountStr] = useState<string>('200');
  const [adminAddNote, setAdminAddNote] = useState<string>('এডমিন কর্তৃক এন্ট্রি সংযোজন/সংশোধন');
  const [adminOffReason, setAdminOffReason] = useState<string>('সমিতির ছুটি / কালেকশন বন্ধ');
  const [confirmDeleteColId, setConfirmDeleteColId] = useState<string | null>(null);
  const [adminColFeedback, setAdminColFeedback] = useState<string | null>(null);

  // Notice form state
  const [urgentNoticeText, setUrgentNoticeText] = useState(notices.urgentNoticeBn);
  const [urgentNoticeActive, setUrgentNoticeActive] = useState(notices.urgentNoticeActive);
  const [duesNoticeActive, setDuesNoticeActive] = useState(notices.showDuesNotice);
  const [noticeScrollSpeed, setNoticeScrollSpeed] = useState<'slow' | 'medium' | 'normal'>(notices.scrollSpeed || 'slow');
  const [noticeSavedAlert, setNoticeSavedAlert] = useState(false);

  // Backup restore feedback state & inline confirm
  const [pendingRestoreContent, setPendingRestoreContent] = useState<string | null>(null);
  const [restoreFeedback, setRestoreFeedback] = useState<{ success: boolean; message: string } | null>(null);

  const handleRestoreFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (content) {
        setPendingRestoreContent(content);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleConfirmRestoreNow = () => {
    if (!pendingRestoreContent) return;
    const res = restoreBackupFromFile(pendingRestoreContent);
    setRestoreFeedback(res);
    setPendingRestoreContent(null);
  };

  // Filter members
  const filteredMembers = useMemo(() => {
    if (!memberSearch) return members;
    const term = memberSearch.toLowerCase();
    return members.filter(m => 
      m.nameBn.toLowerCase().includes(term) ||
      m.shopNameBn.toLowerCase().includes(term) ||
      m.id.toLowerCase().includes(term) ||
      m.phone.includes(term) ||
      String(m.sl).includes(term)
    );
  }, [members, memberSearch]);

  const adminDuplicatePairs = useMemo(() => {
    return detectDuplicateMemberPairs(members, collections);
  }, [members, collections]);

  const englishNamedCount = useMemo(() => {
    return members.filter((m) => needsBengaliConversion(m)).length;
  }, [members]);

  const handleConvertAllNamesWithAI = async () => {
    if (isViewingArchive || isTranslatingNames) return;
    setIsTranslatingNames(true);
    setAiTranslateBanner(null);
    try {
      const res = await translateMemberNamesWithAI({
        year: selectedYear,
        onlyNonBengali: true
      });
      setAiTranslateBanner({ success: res.success, message: res.message });
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : 'AI দিয়ে নাম বাংলায় রূপান্তর করতে সমস্যা হয়েছে।';
      setAiTranslateBanner({ success: false, message });
    } finally {
      setIsTranslatingNames(false);
    }
  };

  const handleAiFillAddMemberForm = async () => {
    const rawName = (newMemberForm.nameEn || newMemberForm.nameBn).trim();
    if (!rawName || isConvertingSingleName) {
      setAddMemberError('AI দিয়ে রূপান্তরের জন্য প্রথমে সদস্যের নাম লিখুন।');
      return;
    }
    setIsConvertingSingleName(true);
    setAddMemberError(null);
    try {
      const results = await transliterateMembersToBengaliAI([
        {
          id: 'new-member-preview',
          rawName,
          shopName: (newMemberForm.shopNameBn || rawName).trim()
        }
      ]);
      const converted = results[0];
      if (converted) {
        setNewMemberForm((prev) => ({
          ...prev,
          nameBn: converted.nameBn,
          nameEn:
            prev.nameEn.trim() || (hasLatinLetters(prev.nameBn) ? prev.nameBn.trim() : ''),
          shopNameBn:
            prev.shopNameBn.trim() && !hasLatinLetters(prev.shopNameBn)
              ? prev.shopNameBn
              : converted.shopNameBn
        }));
      }
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'AI দিয়ে বাংলা নাম তৈরি করা যায়নি।';
      setAddMemberError(message);
    } finally {
      setIsConvertingSingleName(false);
    }
  };

  const handleAiFillEditMemberForm = async () => {
    if (!editingMember || isConvertingSingleName) return;
    const rawName = (editMemberForm.nameBn || editingMember.nameEn || '').trim();
    if (!rawName) {
      setEditMemberError('AI দিয়ে রূপান্তরের জন্য প্রথমে সদস্যের নাম লিখুন।');
      return;
    }
    setIsConvertingSingleName(true);
    setEditMemberError(null);
    try {
      const results = await transliterateMembersToBengaliAI([
        {
          id: editingMember.id,
          rawName,
          shopName: (editMemberForm.shopNameBn || rawName).trim()
        }
      ]);
      const converted = results[0];
      if (converted) {
        setEditMemberForm((prev) => ({
          ...prev,
          nameBn: converted.nameBn,
          shopNameBn:
            prev.shopNameBn.trim() && !hasLatinLetters(prev.shopNameBn)
              ? prev.shopNameBn
              : converted.shopNameBn
        }));
      }
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'AI দিয়ে বাংলা নাম তৈরি করা যায়নি।';
      setEditMemberError(message);
    } finally {
      setIsConvertingSingleName(false);
    }
  };

  // Selected Member Financials for Loan Modal
  const loanMemberFin = useMemo(() => {
    if (!selectedLoanMemberId) return null;
    return getMemberFinancials(selectedLoanMemberId);
  }, [selectedLoanMemberId, getMemberFinancials]);

  // Is loan amount exceeding member's deposit?
  const loanAmountInput = parseInt(loanAmountStr.replace(/[^0-9]/g, ''), 10) || 0;
  const maxAllowedLoan = loanMemberFin ? loanMemberFin.netSavingsBalance : 0;
  const isLoanOverLimit = loanAmountInput > maxAllowedLoan;

  // Handle Create Member
  const handleCreateMember = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMemberForm.nameBn.trim() || !newMemberForm.shopNameBn.trim() || !newMemberForm.phone.trim()) {
      setAddMemberError('সদস্যের নাম, দোকান ও মোবাইল নম্বর আবশ্যক!');
      return;
    }
    setAddMemberError(null);
    addMember(newMemberForm);
    setShowAddModal(false);
    setNewMemberForm({
      nameBn: '',
      nameEn: '',
      shopNameBn: '',
      shopNumber: '',
      phone: '',
      dailyTarget: 300,
      pin: '1234',
      joinedDate: new Date().toISOString().split('T')[0],
      status: 'active'
    });
  };

  // Handle Save New Daily Target
  const handleSaveTarget = () => {
    if (targetEditMember) {
      updateMemberDailyTarget(targetEditMember.id, newTargetVal);
      setTargetEditMember(null);
    }
  };

  // Handle Save Full Member Edit (Name, Target, Phone)
  const handleSaveMemberEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMember) return;
    if (!editMemberForm.nameBn.trim()) {
      setEditMemberError('সদস্যের নাম আবশ্যক!');
      return;
    }
    setEditMemberError(null);
    updateMember({
      ...editingMember,
      nameBn: editMemberForm.nameBn.trim(),
      dailyTarget: Math.max(50, Number(editMemberForm.dailyTarget) || 100),
      phone: editMemberForm.phone.trim(),
      shopNameBn: editMemberForm.shopNameBn.trim()
    });
    setEditingMember(null);
  };

  // Handle Loan Approval
  const handleApproveLoanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (loanAmountInput <= 0) {
      setLoanFeedback({ success: false, message: 'ঋণের পরিমাণ ০ টাকার বেশি হতে হবে!' });
      return;
    }
    if (isLoanOverLimit && !allowOverLimitLoan) {
      setLoanFeedback({
        success: false,
        message: 'সদস্যের নীট সঞ্চয়ের চেয়ে বেশি ঋণ দিতে নিচের "সঞ্চয়ের অতিরিক্ত বিশেষ অনুমোদন" টিক দিন।'
      });
      return;
    }
    const res = approveLoan(
      selectedLoanMemberId,
      loanAmountInput,
      loanNotesInput,
      loanDateInput || selectedDate,
      allowOverLimitLoan
    );
    setLoanFeedback(res);
    if (res.success) {
      setTimeout(() => {
        setShowLoanModal(false);
        setLoanFeedback(null);
        setAllowOverLimitLoan(false);
      }, 1400);
    }
  };

  // Handle Loan Repayment Submit
  const handleRepayLoanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRepayLoanId) {
      setRepayFeedback({ success: false, message: 'অনুগ্রহ করে একটি চলমান ঋণ নির্বাচন করুন।' });
      return;
    }
    const cleanRepayAmt = parseInt(repayAmountStr.replace(/[^0-9]/g, ''), 10) || 0;
    const res = repayLoan(
      selectedRepayLoanId,
      cleanRepayAmt,
      repayReceiptInput,
      repayDateInput || selectedDate
    );
    setRepayFeedback(res);
    if (res.success) {
      setTimeout(() => {
        setShowRepayModal(false);
        setRepayFeedback(null);
      }, 1200);
    }
  };

  // Handle Save Collection Correction (Blank or <= 0 resets mistaken entry as unpaid/due)
  const handleSaveCorrection = () => {
    if (!editColRecord) return;
    const trimmed = correctedAmountStr.trim();
    const parsed = trimmed === '' ? 0 : parseInt(trimmed, 10);
    const finalAmt = isNaN(parsed) || parsed <= 0 ? 0 : parsed;
    editCollectionRecord(
      editColRecord.id,
      finalAmt,
      finalAmt <= 0 ? (correctionNote || 'টাকা দেয়নি — বকেয়া হিসেবে রিসেট') : correctionNote
    );
    setAdminColFeedback(
      finalAmt <= 0
        ? `"${editColRecord.memberNameBn}" এর ভুল এন্ট্রি মুছে বকেয়া (৳০ / টাকা দেয়নি) হিসেবে রিসেট করা হয়েছে।`
        : `"${editColRecord.memberNameBn}" এর জমা সংশোধন করে ৳${finalAmt.toLocaleString('bn-BD')} সংরক্ষণ করা হয়েছে।`
    );
    setTimeout(() => setAdminColFeedback(null), 5000);
    setEditColRecord(null);
  };

  const handleResetMistakenEntryToDue = () => {
    if (!editColRecord) return;
    editCollectionRecord(
      editColRecord.id,
      0,
      correctionNote || 'টাকা দেয়নি — এডমিন কর্তৃক বকেয়া রিসেট'
    );
    setAdminColFeedback(
      `"${editColRecord.memberNameBn}" এর ভুল এন্ট্রি রিসেট করে বকেয়া তালিকায় পাঠানো হয়েছে।`
    );
    setTimeout(() => setAdminColFeedback(null), 5000);
    setEditColRecord(null);
  };

  // Handle Save Notices
  const handleSaveNotices = () => {
    updateNotices(urgentNoticeText, urgentNoticeActive, duesNoticeActive, noticeScrollSpeed);
    setNoticeSavedAlert(true);
    setTimeout(() => setNoticeSavedAlert(false), 2500);
  };

  if (statementMemberId) {
    return (
      <PrintableStatement
        memberId={statementMemberId}
        onBack={() => setStatementMemberId(null)}
        isAdminView={true}
      />
    );
  }

  if (showManualPrintSheet) {
    return (
      <ManualCollectionPrintSheet
        onClose={() => setShowManualPrintSheet(false)}
        initialStartDate={selectedDate}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* 6 TOP FINANCIAL STATS CARDS */}
      <div className="no-print grid grid-cols-2 lg:grid-cols-6 gap-3">
        {/* Total Members */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[11px] font-bold">মোট সদস্য</span>
            <Users className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-slate-900">
            {totalMembersCount} জন
          </div>
          <span className="text-[10px] text-emerald-700 font-bold block mt-0.5">সবাই সক্রিয়</span>
        </div>

        {/* Total Somiti Deposit Fund */}
        <div className="bg-white p-4 rounded-2xl border border-emerald-200 shadow-2xs">
          <div className="flex items-center justify-between text-emerald-700 mb-1">
            <span className="text-[11px] font-bold">মোট সঞ্চয় তহবিল</span>
            <Wallet className="w-4 h-4 text-emerald-700" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-emerald-950">
            ৳{totalSavingsInSomiti.toLocaleString('bn-BD')}
          </div>
          <span className="text-[10px] text-slate-500 font-medium block mt-0.5">সদস্যদের মোট জমা</span>
        </div>

        {/* Active 0% Loans */}
        <div className="bg-white p-4 rounded-2xl border border-rose-200 shadow-2xs">
          <div className="flex items-center justify-between text-rose-700 mb-1">
            <span className="text-[11px] font-bold">বর্তমান ঋণ (০%)</span>
            <CreditCard className="w-4 h-4 text-rose-600" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-rose-950">
            ৳{totalActiveLoansInSomiti.toLocaleString('bn-BD')}
          </div>
          <span className="text-[10px] text-rose-600 font-medium block mt-0.5">সুদমুক্ত ঋণ স্থিতি</span>
        </div>

        {/* Net Liquid Cash In Hand */}
        <div className="bg-white p-4 rounded-2xl border border-teal-200 shadow-2xs">
          <div className="flex items-center justify-between text-teal-700 mb-1">
            <span className="text-[11px] font-bold">তহবিলে নীট ক্যাশ</span>
            <Coins className="w-4 h-4 text-teal-600" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-teal-950">
            ৳{netLiquidCashInHand.toLocaleString('bn-BD')}
          </div>
          <span className="text-[10px] text-teal-700 font-medium block mt-0.5">জমা - ঋণ সমন্বয়</span>
        </div>

        {/* Today's Collection */}
        <div className="bg-white p-4 rounded-2xl border border-amber-200 shadow-2xs">
          <div className="flex items-center justify-between text-amber-800 mb-1">
            <span className="text-[11px] font-bold">আজকের আদায়</span>
            <TrendingUp className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-amber-950">
            ৳{todayTotalCollection.toLocaleString('bn-BD')}
          </div>
          <span className="text-[10px] text-amber-700 font-bold block mt-0.5">তারিখ: {selectedDate}</span>
        </div>

        {/* Total Today's Due Members */}
        <div className="bg-white p-4 rounded-2xl border border-purple-200 shadow-2xs">
          <div className="flex items-center justify-between text-purple-700 mb-1">
            <span className="text-[11px] font-bold">আজকের বকেয়া</span>
            <AlertCircle className="w-4 h-4 text-purple-600" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-purple-950">
            {getTodayUnpaidMembers(selectedDate).length} জন
          </div>
          <span className="text-[10px] text-purple-700 font-medium block mt-0.5">নোটিশে চলমান</span>
        </div>
      </div>

      {/* ADMIN NAVIGATION TABS (Horizontally scrollable on Android mobile) */}
      <div className="no-print bg-white p-1.5 rounded-2xl border border-slate-200 shadow-2xs flex overflow-x-auto no-scrollbar sm:flex-wrap gap-1.5">
        <button
          onClick={() => setActiveTab('members')}
          className={`px-3.5 sm:px-4 py-2.5 min-h-[42px] rounded-xl text-xs sm:text-sm font-extrabold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 touch-manipulation ${
            activeTab === 'members'
              ? 'bg-emerald-800 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <Users className="w-4 h-4 shrink-0" />
          <span>সদস্য তালিকা ও টার্গেট</span>
        </button>

        <button
          onClick={() => setActiveTab('loans')}
          className={`px-3.5 sm:px-4 py-2.5 min-h-[42px] rounded-xl text-xs sm:text-sm font-extrabold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 touch-manipulation ${
            activeTab === 'loans'
              ? 'bg-rose-800 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <Percent className="w-4 h-4 shrink-0" />
          <span>০% সুদমুক্ত ঋণ</span>
        </button>

        <button
          onClick={() => setActiveTab('collections')}
          className={`px-3.5 sm:px-4 py-2.5 min-h-[42px] rounded-xl text-xs sm:text-sm font-extrabold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 touch-manipulation ${
            activeTab === 'collections'
              ? 'bg-amber-700 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <History className="w-4 h-4 shrink-0" />
          <span>কালেকশন ও ভুল সংশোধন</span>
        </button>

        <button
          onClick={() => setActiveTab('yearend')}
          className={`px-3.5 sm:px-4 py-2.5 min-h-[42px] rounded-xl text-xs sm:text-sm font-extrabold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 touch-manipulation ${
            activeTab === 'yearend'
              ? 'bg-indigo-800 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <CalendarCheck className="w-4 h-4 shrink-0" />
          <span>৩১ ডিসেঃ বণ্টন ও নতুন বছর</span>
        </button>

        <button
          onClick={() => setActiveTab('notices')}
          className={`px-3.5 sm:px-4 py-2.5 min-h-[42px] rounded-xl text-xs sm:text-sm font-extrabold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 touch-manipulation ${
            activeTab === 'notices'
              ? 'bg-purple-800 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <Bell className="w-4 h-4 shrink-0" />
          <span>নোটিশ বোর্ড</span>
        </button>

        <button
          onClick={() => setActiveTab('sheets')}
          className={`px-3.5 sm:px-4 py-2.5 min-h-[42px] rounded-xl text-xs sm:text-sm font-extrabold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 touch-manipulation ${
            activeTab === 'sheets'
              ? 'bg-teal-800 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <FileSpreadsheet className="w-4 h-4 shrink-0" />
          <span>গুগল শিট</span>
        </button>

        <button
          onClick={() => setActiveTab('drive')}
          className={`px-3.5 sm:px-4 py-2.5 min-h-[42px] rounded-xl text-xs sm:text-sm font-extrabold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 touch-manipulation ${
            activeTab === 'drive'
              ? 'bg-blue-800 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <Cloud className="w-4 h-4 shrink-0" />
          <span>গুগল ড্রাইভ</span>
        </button>

        <button
          onClick={() => setActiveTab('backup')}
          className={`px-3.5 sm:px-4 py-2.5 min-h-[42px] rounded-xl text-xs sm:text-sm font-extrabold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 touch-manipulation ${
            activeTab === 'backup'
              ? 'bg-emerald-900 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <HardDrive className="w-4 h-4 text-emerald-300 shrink-0" />
          <span>অফলাইন ব্যাকআপ</span>
        </button>
      </div>

      {/* TAB 1: MEMBERS MANAGEMENT */}
      {activeTab === 'members' && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="সদস্যের নাম, দোকান বা আইডি দিয়ে খুঁজুন..."
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
              {!isViewingArchive && members.length > 0 && (
                <button
                  type="button"
                  disabled={isTranslatingNames}
                  onClick={handleConvertAllNamesWithAI}
                  className="px-3.5 py-2 bg-indigo-700 hover:bg-indigo-800 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 shadow-sm transition active:scale-95 disabled:opacity-60"
                  title="ইনপুট করা সদস্যদের ইংরেজি নাম AI দিয়ে স্বয়ংক্রিয়ভাবে বাংলায় রূপান্তর করুন"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  <span>
                    {isTranslatingNames
                      ? 'AI বাংলা করছে...'
                      : englishNamedCount > 0
                      ? `AI দিয়ে নাম বাংলা করুন (${toBanglaDigits(englishNamedCount)})`
                      : 'AI দিয়ে নাম বাংলা করুন'}
                  </span>
                </button>
              )}

              <button
                onClick={() => setShowAddModal(true)}
                className="flex-1 sm:flex-initial px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 shadow-sm transition active:scale-95"
              >
                <Plus className="w-4 h-4" />
                <span>নতুন সদস্য যুক্ত করুন</span>
              </button>

              {members.length > 0 && !confirmClearMembers && (
                <button
                  type="button"
                  onClick={() => setConfirmClearMembers(true)}
                  className="px-3.5 py-2 bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 transition active:scale-95"
                  title="সকল সদস্য ও রেকর্ড মুছে সম্পূর্ণ নতুন করুন"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>সকল সদস্য ও ডাটা মুছুন</span>
                </button>
              )}

              {members.length > 0 && confirmClearMembers && (
                <div className="flex items-center gap-1.5 bg-rose-50 border border-rose-300 px-2.5 py-1.5 rounded-xl text-xs">
                  <span className="font-bold text-rose-900">সব মুছবেন?</span>
                  <button
                    type="button"
                    onClick={() => {
                      clearAllDemoMembers();
                      setConfirmClearMembers(false);
                    }}
                    className="px-2.5 py-1 bg-rose-700 text-white font-black rounded-lg"
                  >
                    হ্যাঁ
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearMembers(false)}
                    className="px-2 py-1 bg-white border border-slate-300 text-slate-700 font-bold rounded-lg"
                  >
                    না
                  </button>
                </div>
              )}
            </div>
          </div>

          {aiTranslateBanner && (
            <div
              className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 text-xs font-bold ${
                aiTranslateBanner.success
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                  : 'bg-rose-50 border-rose-300 text-rose-900'
              }`}
            >
              <div className="flex items-center gap-2">
                {aiTranslateBanner.success ? (
                  <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                )}
                <span>{aiTranslateBanner.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setAiTranslateBanner(null)}
                className="p-1 rounded-lg hover:bg-black/5"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {englishNamedCount > 0 && !isViewingArchive && (
            <div className="bg-indigo-50 border border-indigo-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="flex items-start gap-2.5 text-indigo-950">
                <Sparkles className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-black text-sm">
                    {toBanglaDigits(englishNamedCount)} জন সদস্যের নাম এখনো ইংরেজিতে আছে!
                  </p>
                  <p className="text-[11px] text-indigo-900 mt-0.5">
                    সদস্যের মূল ইংরেজি নাম ঠিক রেখে AI দিয়ে এক ক্লিকেই সব নাম সুন্দর বাংলায় রূপান্তর করতে পারবেন।
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isTranslatingNames}
                onClick={handleConvertAllNamesWithAI}
                className="px-4 py-2 bg-indigo-700 hover:bg-indigo-800 text-white font-black rounded-xl shadow-xs shrink-0 disabled:opacity-50 flex items-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                <span>{isTranslatingNames ? 'রূপান্তর হচ্ছে...' : 'এখনই AI দিয়ে বাংলা করুন'}</span>
              </button>
            </div>
          )}

          {adminDuplicatePairs.length > 0 && !isViewingArchive && (
            <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="flex items-start gap-2.5 text-amber-950">
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-black text-sm">
                    সতর্কতা: {toBanglaDigits(adminDuplicatePairs.length)} জন সদস্য তালিকায় ২ বার দেখাচ্ছে!
                  </p>
                  <p className="text-[11px] text-amber-900 mt-0.5">
                    {adminDuplicatePairs
                      .slice(0, 4)
                      .map((p) => `#${p.primary.sl} ${p.primary.nameBn} ⟷ ${p.duplicate.nameBn}`)
                      .join(' | ')}
                    {adminDuplicatePairs.length > 4 ? ` ...এবং আরও ${toBanglaDigits(adminDuplicatePairs.length - 4)} টি` : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isMergingAdminDups}
                onClick={async () => {
                  setIsMergingAdminDups(true);
                  try {
                    await mergeMultipleDuplicatePairs(
                      adminDuplicatePairs.map((p) => ({
                        primaryId: p.primary.id,
                        duplicateId: p.duplicate.id
                      })),
                      selectedYear
                    );
                  } finally {
                    setIsMergingAdminDups(false);
                  }
                }}
                className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-black rounded-xl shadow-xs shrink-0 disabled:opacity-50"
              >
                {isMergingAdminDups ? 'মার্জ হচ্ছে...' : 'এক ক্লিকে ডুপ্লিকেট মার্জ করুন'}
              </button>
            </div>
          )}

          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
                  <tr>
                    <th className="p-3 text-center">ক্রঃ</th>
                    <th className="p-3">আইডি</th>
                    <th className="p-3">সদস্যের নাম (বাংলা)</th>
                    <th className="p-3">প্রতিষ্ঠানের নাম ও ঠিকানা</th>
                    <th className="p-3">মোবাইল নম্বর</th>
                    <th className="p-3 text-right">দৈনিক টার্গেট</th>
                    <th className="p-3 text-right">মোট জমা</th>
                    <th className="p-3 text-right">সক্রিয় ঋণ</th>
                    <th className="p-3 text-right">নীট সঞ্চয়</th>
                    <th className="p-3 text-center">কার্যক্রম (অ্যাকশন)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {filteredMembers.map((m) => {
                    const fin = getMemberFinancials(m.id);
                    return (
                      <tr key={m.id} className="hover:bg-slate-50/80">
                        <td className="p-3 text-center font-bold text-slate-400 font-mono">{m.sl}</td>
                        <td className="p-3 font-mono font-bold text-slate-700">{m.id}</td>
                        <td className="p-3 font-extrabold text-slate-900">
                          <span>{m.nameBn}</span>
                          {m.nameEn && m.nameEn.trim() !== m.nameBn.trim() && (
                            <span className="block text-[10px] text-slate-400 font-normal">
                              {m.nameEn}
                            </span>
                          )}
                        </td>
                        <td className="p-3">
                          <span className="font-semibold text-slate-800 block">{m.shopNameBn}</span>
                          <span className="text-[10px] text-slate-500">{m.shopNumber}</span>
                        </td>
                        <td className="p-3 font-mono text-slate-600">{m.phone}</td>
                        <td className="p-3 text-right">
                          <button
                            onClick={() => {
                              setTargetEditMember(m);
                              setNewTargetVal(m.dailyTarget);
                            }}
                            className="inline-flex items-center gap-1 font-black text-emerald-800 bg-emerald-50 hover:bg-emerald-100 px-2 py-0.5 rounded-lg border border-emerald-200 text-xs transition"
                            title="টার্গেট পরিবর্তন করুন"
                          >
                            <span>৳{m.dailyTarget}</span>
                            <Edit3 className="w-3 h-3 text-emerald-600" />
                          </button>
                        </td>
                        <td className="p-3 text-right font-black text-emerald-800">
                          ৳{(fin?.totalDeposited || 0).toLocaleString('bn-BD')}
                        </td>
                        <td className="p-3 text-right">
                          {(fin?.activeLoanBalance || 0) > 0 ? (
                            <span className="font-bold text-rose-700">
                              ৳{(fin?.activeLoanBalance || 0).toLocaleString('bn-BD')}
                            </span>
                          ) : (
                            <span className="text-slate-400 font-medium text-[11px]">নেই</span>
                          )}
                        </td>
                        <td className="p-3 text-right font-black text-teal-900">
                          ৳{(fin?.netSavingsBalance || 0).toLocaleString('bn-BD')}
                        </td>
                        <td className="p-3 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              onClick={() => setStatementMemberId(m.id)}
                              className="px-2.5 py-1 bg-emerald-100 hover:bg-emerald-200 text-emerald-950 font-bold text-[11px] rounded-lg transition"
                              title="পূর্ণ স্টেটমেন্ট দেখুন ও প্রিন্ট করুন"
                            >
                              স্টেটমেন্ট
                            </button>
                            <button
                              onClick={() => {
                                setSelectedLoanMemberId(m.id);
                                setLoanDateInput(selectedDate);
                                setLoanFeedback(null);
                                setAllowOverLimitLoan(false);
                                setShowLoanModal(true);
                              }}
                              className="px-2 py-1 bg-rose-50 hover:bg-rose-100 text-rose-800 font-bold text-[11px] rounded-lg border border-rose-200 transition"
                              title="০% সুদে ঋণ দিন"
                            >
                              ঋণ
                            </button>
                            <button
                              onClick={() => {
                                setEditingMember(m);
                                setEditMemberError(null);
                                setEditMemberForm({
                                  nameBn: m.nameBn,
                                  dailyTarget: m.dailyTarget,
                                  phone: m.phone || '',
                                  shopNameBn: m.shopNameBn || ''
                                });
                              }}
                              className="p-1.5 text-slate-600 hover:text-emerald-700 hover:bg-slate-100 rounded-lg transition"
                              title="সদস্যের নাম ও জমার টাকা এডিট করুন"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            {confirmDeleteMemberId === m.id ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    deleteMember(m.id);
                                    setConfirmDeleteMemberId(null);
                                  }}
                                  className="px-2 py-1 bg-rose-700 text-white font-bold text-[10px] rounded-lg"
                                >
                                  নিশ্চিত
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteMemberId(null)}
                                  className="px-2 py-1 bg-slate-200 text-slate-700 font-bold text-[10px] rounded-lg"
                                >
                                  না
                                </button>
                              </div>
                            ) : (
                              <button
                                onClick={() => setConfirmDeleteMemberId(m.id)}
                                className="p-1.5 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition"
                                title="সদস্য মুছে ফেলুন"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {filteredMembers.length === 0 && (
                <div className="p-10 text-center text-slate-500 space-y-2">
                  <p className="font-extrabold text-sm text-slate-800">কোনো সদস্যের তথ্য নেই</p>
                  <p className="text-xs text-slate-500 max-w-sm mx-auto">
                    আপনি ডেমো নামগুলো মুছে দিয়েছেন। এখন আপনার বাজারের সম্মানিত ব্যবসায়ীদের নাম ও দোকান যুক্ত করতে নিচের বাটনে ক্লিক করুন:
                  </p>
                  <button
                    onClick={() => setShowAddModal(true)}
                    className="px-5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs rounded-xl shadow-sm transition active:scale-95 inline-flex items-center gap-1.5 mt-2"
                  >
                    <Plus className="w-4 h-4" />
                    <span>নতুন সদস্য যুক্ত করুন</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: 0% LOAN MANAGEMENT */}
      {activeTab === 'loans' && (
        <div className="space-y-4">
          <div className="bg-white p-5 rounded-2xl border border-rose-200 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-4">
            <div>
              <h3 className="font-black text-base text-rose-950 flex items-center gap-2">
                <Percent className="w-5 h-5 text-rose-600" />
                ০% সুদমুক্ত অভ্যন্তরীণ সদস্য ঋণ ব্যবস্থাপনা
              </h3>
              <p className="text-xs text-slate-600 mt-1">
                যেকোনো নির্দিষ্ট টাকার অঙ্ক (যেমন: ১০১৭০, ১৮৬৬০) এবং ঋণ প্রদানের সঠিক তারিখ উল্লেখ করে ০% সুদমুক্ত ঋণ এন্ট্রি করা যাবে।
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => {
                  setLoanDateInput(selectedDate);
                  setLoanFeedback(null);
                  setAllowOverLimitLoan(false);
                  setShowLoanModal(true);
                }}
                className="px-4 py-2 bg-rose-700 hover:bg-rose-800 text-white font-bold text-xs rounded-xl shadow-sm transition active:scale-95 flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>নতুন ০% ঋণ অনুমোদন করুন</span>
              </button>

              <button
                onClick={() => {
                  setRepayDateInput(selectedDate);
                  setRepayFeedback(null);
                  setShowRepayModal(true);
                }}
                className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs rounded-xl shadow-sm transition active:scale-95 flex items-center gap-1.5"
              >
                <CheckCircle className="w-4 h-4" />
                <span>ঋণ কিস্তি আদায় / জমা নিন</span>
              </button>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <span className="font-extrabold text-xs uppercase tracking-wider text-slate-700">
                চলমান ও অতীত ঋণের খতিয়ান ({loans.length} টি)
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-rose-50/50 text-rose-950 font-bold border-b border-rose-100">
                  <tr>
                    <th className="p-3">ঋণ আইডি</th>
                    <th className="p-3">সদস্য কোড ও নাম</th>
                    <th className="p-3">ঋণের তারিখ</th>
                    <th className="p-3 text-right">ঋণের পরিমাণ</th>
                    <th className="p-3 text-right">পরিশোধিত টাকা</th>
                    <th className="p-3 text-right">অবশিষ্ট বকেয়া</th>
                    <th className="p-3 text-center">সুদের হার</th>
                    <th className="p-3 text-center">স্ট্যাটাস</th>
                    <th className="p-3 text-center">অ্যাকশন</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {loans.map((l) => {
                    const remaining = l.loanAmount - l.repaidAmount;
                    return (
                      <tr key={l.id} className="hover:bg-slate-50">
                        <td className="p-3 font-mono font-bold text-rose-900">{l.id}</td>
                        <td className="p-3">
                          <span className="font-bold text-slate-900 block">{l.memberNameBn}</span>
                          <span className="font-mono text-[11px] text-slate-500">{l.memberId}</span>
                        </td>
                        <td className="p-3 text-slate-700">
                          <span className="font-bold block">{formatBanglaDateWithDay(l.disbursedDate)}</span>
                          <span className="font-mono text-[10px] text-slate-400">{l.disbursedDate}</span>
                        </td>
                        <td className="p-3 text-right font-bold text-slate-900 tabular-nums">৳{l.loanAmount.toLocaleString('bn-BD')}</td>
                        <td className="p-3 text-right font-bold text-emerald-700 tabular-nums">৳{l.repaidAmount.toLocaleString('bn-BD')}</td>
                        <td className="p-3 text-right font-black text-rose-700 tabular-nums">৳{remaining.toLocaleString('bn-BD')}</td>
                        <td className="p-3 text-center">
                          <span className="bg-emerald-100 text-emerald-800 font-extrabold text-[10px] px-2 py-0.5 rounded">
                            ০% (সুদমুক্ত)
                          </span>
                        </td>
                        <td className="p-3 text-center">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            l.status === 'active' ? 'bg-amber-100 text-amber-900' : 'bg-emerald-100 text-emerald-900'
                          }`}>
                            {l.status === 'active' ? 'চলমান' : 'পরিশোধিত'}
                          </span>
                        </td>
                        <td className="p-3 text-center">
                          {l.status === 'active' && (
                            <button
                              onClick={() => {
                                setSelectedRepayLoanId(l.id);
                                setRepayAmountStr(String(remaining));
                                setRepayDateInput(selectedDate);
                                setRepayFeedback(null);
                                setShowRepayModal(true);
                              }}
                              className="px-2 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[10px] rounded-lg transition"
                            >
                              কিস্তি আদায়
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: COLLECTION AUDIT, OFF-DAY MANAGEMENT & ERROR CORRECTION */}
      {activeTab === 'collections' && (
        <div className="space-y-4">
          {adminColFeedback && (
            <div className="bg-emerald-900 text-white px-4 py-3 rounded-2xl border border-emerald-400 shadow-md flex items-center justify-between gap-2 text-xs font-bold">
              <span>✅ {adminColFeedback}</span>
              <button
                type="button"
                onClick={() => setAdminColFeedback(null)}
                className="px-2.5 py-1 bg-emerald-800 hover:bg-emerald-700 rounded-lg"
              >
                বন্ধ
              </button>
            </div>
          )}

          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-extrabold text-sm sm:text-base text-slate-900">
                  দৈনিক কালেকশন রেজিস্টার, ছুটি ও ভুল সংশোধন পোর্টাল
                </h3>
                <p className="text-xs text-slate-500">
                  কালেকশন ম্যান ভুল টাকা সাবমিট করলে বা টাকা না দিয়ে থাকলে এডমিন এখান থেকে ফাঁকা / ৳০ করে বকেয়া হিসেবে রিসেট বা সংশোধন করতে পারবেন।
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 bg-slate-50 border border-slate-300 rounded-xl px-1.5 py-1">
                  <button
                    type="button"
                    onClick={() => setSelectedDate(addDaysISO(selectedDate, -1))}
                    title="আগের দিন (ভুলে যাওয়া দিনের হিসাব)"
                    className="p-1 hover:bg-slate-200 text-slate-700 rounded-lg transition cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
                    className="bg-transparent px-1.5 py-0.5 text-xs font-bold focus:outline-none cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() => setSelectedDate(addDaysISO(selectedDate, 1))}
                    title="পরের দিন"
                    className="p-1 hover:bg-slate-200 text-slate-700 rounded-lg transition cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
                <span className="text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 rounded-xl">
                  {formatBanglaDateWithDay(selectedDate)}
                </span>
              </div>
            </div>

            {/* Search + Admin Add Entry + Paid/Unpaid Filter + Off-day / Final Submit Control */}
            <div className="pt-3 border-t border-slate-100 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-wrap">
                <div className="relative w-full sm:w-60">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    placeholder="সদস্যের নাম বা আইডি খুঁজুন..."
                    value={collectionSearch}
                    onChange={(e) => setCollectionSearch(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold"
                  />
                </div>

                {!isViewingArchive && (
                  <>
                    {onOpenCollectorForDate && (
                      <button
                        type="button"
                        onClick={() => onOpenCollectorForDate(selectedDate)}
                        className="px-4 py-2 bg-indigo-700 hover:bg-indigo-800 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 shadow-xs transition cursor-pointer"
                      >
                        <Coins className="w-4 h-4" />
                        <span>এই দিনের পূর্ণ কালেকশন এন্ট্রি প্যানেল</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        const targetMember = members.find((m) => m.id === adminAddMemberId) || members[0];
                        if (targetMember) {
                          setAdminAddMemberId(targetMember.id);
                          setAdminAddAmountStr(String(targetMember.dailyTarget));
                        }
                        setShowAdminAddColModal(true);
                      }}
                      className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 shadow-xs transition"
                    >
                      <PlusCircle className="w-4 h-4" />
                      <span>একক কালেকশন এন্ট্রি / সংশোধন</span>
                    </button>
                  </>
                )}

                <div className="inline-flex bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => setCollectionViewFilter('paid')}
                    className={`px-3 py-1 rounded-lg transition ${
                      collectionViewFilter === 'paid'
                        ? 'bg-emerald-700 text-white shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    আদায়কৃত ({collections.filter((c) => c.date === selectedDate && c.collectedAmount > 0).length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setCollectionViewFilter('unpaid')}
                    className={`px-3 py-1 rounded-lg transition ${
                      collectionViewFilter === 'unpaid'
                        ? 'bg-rose-700 text-white shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    বকেয়া / টাকা দেয়নি ({getTodayUnpaidMembers(selectedDate).length})
                  </button>
                </div>
              </div>

              {/* Off-Day & Final Submit Control Widget (Admin) */}
              {!isViewingArchive && (
                <div className="flex flex-wrap items-center gap-2">
                  {offDays[selectedDate] ? (
                    <div className="flex items-center justify-between gap-2 bg-rose-50 border border-rose-300 px-3 py-2 rounded-xl text-xs">
                      <span className="font-bold text-rose-900 flex items-center gap-1.5">
                        <CalendarOff className="w-4 h-4 text-rose-600" />
                        ছুটি: {offDays[selectedDate].reason}
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleOffDay(selectedDate, false)}
                        className="px-2.5 py-1 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded-lg text-[11px]"
                      >
                        ছুটি বাতিল
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={adminOffReason}
                          onChange={(e) => setAdminOffReason(e.target.value)}
                          placeholder="ছুটির কারণ..."
                          className="px-2.5 py-1.5 border border-slate-300 rounded-xl text-xs font-semibold w-40"
                        />
                        <button
                          type="button"
                          onClick={() => toggleOffDay(selectedDate, true, adminOffReason)}
                          className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-300 font-bold text-xs rounded-xl flex items-center gap-1 transition"
                        >
                          <CalendarOff className="w-3.5 h-3.5" />
                          <span>ছুটি রাখুন</span>
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          const res = markFinalSubmission(selectedDate, 'প্রধান এডমিন');
                          setAdminColFeedback(res.message);
                          setTimeout(() => setAdminColFeedback(null), 5000);
                        }}
                        className={`px-3.5 py-1.5 text-xs font-black rounded-xl border shadow-2xs transition ${
                          finalSubmission?.submittedDate === selectedDate
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                            : 'bg-amber-500 hover:bg-amber-400 text-slate-950 border-amber-600'
                        }`}
                      >
                        {finalSubmission?.submittedDate === selectedDate
                          ? '✅ ফাইনাল সাবমিট আপডেট করুন'
                          : 'ফাইনাল সাবমিট (বকেয়া প্রকাশ)'}
                      </button>
                    </>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setWhatsAppInitialMode(isLastDayOfMonth(selectedDate) ? 'monthEnd' : 'daily');
                    setShowWhatsAppModal(true);
                  }}
                  className="px-3.5 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white font-black text-xs rounded-xl flex items-center gap-1.5 transition cursor-pointer shadow-2xs"
                >
                  <MessageCircle className="w-3.5 h-3.5 text-amber-300" />
                  <span>
                    {isLastDayOfMonth(selectedDate)
                      ? 'মাসিক বকেয়া WhatsApp SMS'
                      : 'WhatsApp বকেয়া SMS'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowManualPrintSheet(true)}
                  className="px-3.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border border-indigo-300 font-extrabold text-xs rounded-xl flex items-center gap-1.5 transition cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5 text-indigo-700" />
                  <span>৩ দিনের ম্যানুয়াল শিট প্রিন্ট (A4 Landscape)</span>
                </button>
              </div>
            </div>
          </div>

          {collectionViewFilter === 'paid' ? (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
                    <tr>
                      <th className="p-3">তারিখ</th>
                      <th className="p-3">রসিদ কোড</th>
                      <th className="p-3">সদস্যের নাম</th>
                      <th className="p-3">প্রতিষ্ঠান</th>
                      <th className="p-3 text-right">টার্গেট</th>
                      <th className="p-3 text-right">আদায়কৃত টাকা</th>
                      <th className="p-3">কালেকশন ম্যান</th>
                      <th className="p-3">টাইমস্ট্যাম্প ও নোট</th>
                      <th className="p-3 text-center">ভুল সংশোধন / বকেয়া রিসেট</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium">
                    {collections
                      .filter((c) => c.date === selectedDate && c.collectedAmount > 0)
                      .filter((c) => {
                        if (!collectionSearch.trim()) return true;
                        const term = collectionSearch.toLowerCase();
                        return (
                          c.memberNameBn.toLowerCase().includes(term) ||
                          c.memberId.toLowerCase().includes(term) ||
                          c.shopNameBn.toLowerCase().includes(term)
                        );
                      })
                      .map((rec) => (
                        <tr key={rec.id} className="hover:bg-slate-50">
                          <td className="p-3 font-semibold">{rec.date}</td>
                          <td className="p-3 font-mono text-slate-500">{rec.id}</td>
                          <td className="p-3 font-bold text-slate-900">{rec.memberNameBn}</td>
                          <td className="p-3 text-slate-600">{rec.shopNameBn}</td>
                          <td className="p-3 text-right font-mono text-slate-500">৳{rec.targetAmount}</td>
                          <td className="p-3 text-right font-black text-emerald-800 text-sm">
                            ৳{rec.collectedAmount.toLocaleString('bn-BD')}
                          </td>
                          <td className="p-3 text-slate-600">{rec.collectorName}</td>
                          <td className="p-3 text-slate-500 text-[11px]">
                            {rec.isEdited ? (
                              <span className="text-amber-700 font-bold bg-amber-100 px-1.5 py-0.5 rounded">
                                সংশোধিত: {rec.editNote}
                              </span>
                            ) : (
                              rec.timestamp
                            )}
                          </td>
                          <td className="p-3 text-center">
                            {isViewingArchive ? (
                              <span className="text-[11px] text-slate-400 font-bold">আর্কাইভ (পঠনযোগ্য)</span>
                            ) : (
                              <div className="flex items-center justify-center gap-1.5">
                                <button
                                  onClick={() => {
                                    setEditColRecord(rec);
                                    setCorrectedAmountStr(String(rec.collectedAmount));
                                    setCorrectionNote(rec.editNote || '');
                                  }}
                                  className="px-2.5 py-1 bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold text-xs rounded-lg transition"
                                >
                                  সংশোধন / ৳০
                                </button>

                                {confirmDeleteColId === rec.id ? (
                                  <div className="flex items-center gap-1">
                                    <button
                                      onClick={() => {
                                        deleteCollectionRecord(rec.id);
                                        setConfirmDeleteColId(null);
                                        setAdminColFeedback(`"${rec.memberNameBn}" এর এন্ট্রিটি মুছে বকেয়া হিসেবে রিসেট করা হয়েছে।`);
                                        setTimeout(() => setAdminColFeedback(null), 4000);
                                      }}
                                      className="px-2 py-1 bg-rose-700 text-white font-bold text-[10px] rounded-lg"
                                    >
                                      নিশ্চিত
                                    </button>
                                    <button
                                      onClick={() => setConfirmDeleteColId(null)}
                                      className="px-2 py-1 bg-slate-200 text-slate-700 font-bold text-[10px] rounded-lg"
                                    >
                                      না
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    onClick={() => setConfirmDeleteColId(rec.id)}
                                    className="p-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-lg border border-rose-200 transition"
                                    title="ভুল এন্ট্রি মুছে বকেয়া হিসেবে রিসেট করুন"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
                {collections.filter((c) => c.date === selectedDate && c.collectedAmount > 0).length === 0 && (
                  <div className="p-10 text-center text-xs text-slate-500 font-bold">
                    {formatBanglaDateWithDay(selectedDate)} তারিখে কোনো কালেকশন এন্ট্রি পাওয়া যায়নি।
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* UNPAID / RESET MEMBERS LIST FOR SELECTED DATE */
            <div className="bg-white rounded-2xl border border-rose-200 shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-rose-50 text-rose-950 font-bold border-b border-rose-200">
                    <tr>
                      <th className="p-3 text-center">ক্রঃ</th>
                      <th className="p-3">আইডি</th>
                      <th className="p-3">সদস্যের নাম</th>
                      <th className="p-3">প্রতিষ্ঠান</th>
                      <th className="p-3 text-right">দৈনিক টার্গেট</th>
                      <th className="p-3 text-right">জমা</th>
                      <th className="p-3 text-right">বকেয়া (৳)</th>
                      <th className="p-3 text-center">অ্যাকশন</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium">
                    {getTodayUnpaidMembers(selectedDate)
                      .filter((u) => {
                        if (!collectionSearch.trim()) return true;
                        const term = collectionSearch.toLowerCase();
                        return (
                          u.member.nameBn.toLowerCase().includes(term) ||
                          u.member.id.toLowerCase().includes(term) ||
                          u.member.shopNameBn.toLowerCase().includes(term)
                        );
                      })
                      .map((u) => (
                        <tr key={u.member.id} className="hover:bg-rose-50/40">
                          <td className="p-3 text-center font-mono font-bold text-slate-500">{u.member.sl}</td>
                          <td className="p-3 font-mono font-bold text-slate-700">{u.member.id}</td>
                          <td className="p-3 font-bold text-slate-900">{u.member.nameBn}</td>
                          <td className="p-3 text-slate-600">{u.member.shopNameBn}</td>
                          <td className="p-3 text-right font-mono">৳{u.expected.toLocaleString('bn-BD')}</td>
                          <td className="p-3 text-right font-bold text-emerald-700">
                            {u.paid > 0 ? `৳${u.paid.toLocaleString('bn-BD')}` : '৳০ (ফাঁকা)'}
                          </td>
                          <td className="p-3 text-right">
                            <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 font-black">
                              ৳{u.due.toLocaleString('bn-BD')} বকেয়া
                            </span>
                          </td>
                          <td className="p-3 text-center">
                            {!isViewingArchive && (
                              <button
                                type="button"
                                onClick={() => {
                                  setAdminAddMemberId(u.member.id);
                                  setAdminAddAmountStr(String(u.member.dailyTarget));
                                  setShowAdminAddColModal(true);
                                }}
                                className="px-2.5 py-1 bg-emerald-100 hover:bg-emerald-200 text-emerald-900 font-bold text-xs rounded-lg transition"
                              >
                                জমা যোগ করুন
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
                {getTodayUnpaidMembers(selectedDate).length === 0 && (
                  <div className="p-10 text-center text-xs text-emerald-800 font-bold">
                    {offDays[selectedDate]
                      ? 'এই দিনটি ছুটি (কালেকশন বন্ধ) ঘোষণা করা আছে, তাই কোনো বকেয়া নেই।'
                      : 'এই তারিখে কোনো সদস্যের কিস্তি বকেয়া নেই।'}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3B: YEAR-END 31 DEC DISTRIBUTION & NEW YEAR RESET */}
      {activeTab === 'yearend' && <YearEndDistributionView />}

      {/* TAB 4: NOTICE BOARD MANAGER */}
      {activeTab === 'notices' && (
        <div className="space-y-6">
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-100 pb-3 gap-2">
              <div>
                <h3 className="font-black text-base text-slate-900 flex items-center gap-2">
                  <Bell className="w-5 h-5 text-purple-700" />
                  <span>চলমান নোটিশ ও বকেয়া বার্তা নিয়ন্ত্রণ</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  এখানে নোটিশ লিখলে তাৎক্ষণিক হোমপেজের শীর্ষে লাল চলমান ব্যানার হিসেবে প্রদর্শিত হবে।
                </p>
              </div>

              {noticeSavedAlert && (
                <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-800 bg-emerald-100 px-3.5 py-1.5 rounded-full shadow-xs animate-bounce">
                  <CheckCircle className="w-4 h-4 text-emerald-600" />
                  সফলভাবে নোটিশ সংরক্ষণ ও গতি আপডেট হয়েছে!
                </span>
              )}
            </div>

            {/* Quick Templates / Presets */}
            <div className="space-y-2 bg-purple-50/60 p-3.5 rounded-xl border border-purple-100">
              <span className="text-xs font-bold text-purple-950 block">
                ⚡ দ্রুত নোটিশ টেমপ্লেট (ক্লিক করলে স্বয়ংক্রিয়ভাবে নোটিশ বক্সে যুক্ত হবে):
              </span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setUrgentNoticeText("জরুরী ঘোষণা: আগামী মাসের ১৫ তারিখ সমিতির বার্ষিক সাধারণ সভা ও সদস্য লভ্যাংশ হিসাব অনুমোদন অনুষ্ঠিত হবে। সকল সদস্যকে উপস্থিত থাকার অনুরোধ করা হলো।")}
                  className="px-2.5 py-1 bg-white hover:bg-purple-100 text-purple-900 border border-purple-200 rounded-lg text-xs font-semibold shadow-2xs transition"
                >
                  📅 সাধারণ সভার নোটিশ
                </button>
                <button
                  type="button"
                  onClick={() => setUrgentNoticeText("বিশেষ নোটিশ: সকল সম্মানিত ব্যবসায়ী সদস্যের অবগতির জন্য জানানো যাচ্ছে যে, প্রতিদিনের সঞ্চয় কিস্তি সন্ধ্যা ৬টার মধ্যে কালেকশন ম্যানের নিকট পরিশোধ করুন।")}
                  className="px-2.5 py-1 bg-white hover:bg-purple-100 text-purple-900 border border-purple-200 rounded-lg text-xs font-semibold shadow-2xs transition"
                >
                  ⏰ কিস্তি পরিশোধের সময় নোটিশ
                </button>
                <button
                  type="button"
                  onClick={() => setUrgentNoticeText("পবিত্র মাহে রমজান ও ঈদ-উল-ফিতর উপলক্ষে সমিতির সকল সদস্য ও শুভানুধ্যায়ীদের আন্তরিক শুভেচ্ছা ও মোবারকবাদ।")}
                  className="px-2.5 py-1 bg-white hover:bg-purple-100 text-purple-900 border border-purple-200 rounded-lg text-xs font-semibold shadow-2xs transition"
                >
                  🌙 ঈদ ও উৎসব শুভেচ্ছা
                </button>
                <button
                  type="button"
                  onClick={() => setUrgentNoticeText("জরুরী তথ্য: সিলভার জুবিলী উপলক্ষে নতুন সদস্যদের জন্য ০% সুদে অভ্যন্তরীণ ঋণ আবেদন উন্মুক্ত করা হয়েছে। বিস্তারিত জানতে অফিসে যোগাযোগ করুন।")}
                  className="px-2.5 py-1 bg-white hover:bg-purple-100 text-purple-900 border border-purple-200 rounded-lg text-xs font-semibold shadow-2xs transition"
                >
                  💰 ০% ঋণ সুযোগ নোটিশ
                </button>
              </div>
            </div>

            {/* Urgent Notice Input */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-bold text-slate-800">
                  📢 আপনার নোটিশ বার্তা লিখুন (বোল্ড আকারে হেডার ব্যানারে ভাসবে):
                </label>
                <span className="text-[11px] text-slate-400 font-mono">
                  {urgentNoticeText.length} অক্ষর
                </span>
              </div>
              <textarea
                rows={3}
                value={urgentNoticeText}
                onChange={(e) => setUrgentNoticeText(e.target.value)}
                placeholder="এখানে আপনার মনের মতো যেকোনো নোটিশ, নির্দেশনা বা ঘোষণা লিখুন..."
                className="w-full p-3 bg-slate-50/50 border border-slate-300 rounded-xl text-sm font-semibold focus:ring-2 focus:ring-emerald-500 focus:outline-none"
              ></textarea>
            </div>

            {/* Speed Control & Toggles */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 bg-slate-50 rounded-xl border border-slate-200">
              {/* Marquee Speed Selector */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-800">
                  🐢 নোটিশ চলার গতি নির্ধারণ (স্ক্রোল স্পিড):
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setNoticeScrollSpeed('slow')}
                    className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-bold border transition ${
                      noticeScrollSpeed === 'slow'
                        ? 'bg-purple-700 text-white border-purple-700 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    ধীরগতি (খুব আরামদায়ক)
                  </button>
                  <button
                    type="button"
                    onClick={() => setNoticeScrollSpeed('medium')}
                    className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-bold border transition ${
                      noticeScrollSpeed === 'medium'
                        ? 'bg-purple-700 text-white border-purple-700 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    মাঝারি গতি
                  </button>
                  <button
                    type="button"
                    onClick={() => setNoticeScrollSpeed('normal')}
                    className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-bold border transition ${
                      noticeScrollSpeed === 'normal'
                        ? 'bg-purple-700 text-white border-purple-700 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    দ্রুত
                  </button>
                </div>
                <p className="text-[11px] text-slate-500">
                  * মাউস বা আঙুল নোটিশের উপর রাখলে এটি নিজে থেকেই থেমে যাবে।
                </p>
              </div>

              {/* Toggles */}
              <div className="space-y-2 flex flex-col justify-center">
                <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-800">
                  <input
                    type="checkbox"
                    checked={urgentNoticeActive}
                    onChange={(e) => setUrgentNoticeActive(e.target.checked)}
                    className="w-4 h-4 text-emerald-600 rounded focus:ring-emerald-500"
                  />
                  <span>জরুরী লাল নোটিশটি পেজে চালু রাখুন</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-800">
                  <input
                    type="checkbox"
                    checked={duesNoticeActive}
                    onChange={(e) => setDuesNoticeActive(e.target.checked)}
                    className="w-4 h-4 text-emerald-600 rounded focus:ring-emerald-500"
                  />
                  <span>দৈনিক বকেয়া সদস্যদের নামের স্বয়ংক্রিয় নোটিশ চালু রাখুন</span>
                </label>
              </div>
            </div>

            {/* Live Preview Box */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                লাইভ প্রিভিউ (হোমপেজে যেভাবে দেখাবে):
              </span>
              <div className="rounded-xl overflow-hidden shadow-xs border border-red-800 bg-gradient-to-r from-red-600 via-rose-600 to-red-700 text-white flex items-center p-2">
                <span className="bg-red-900/90 text-amber-200 px-2 py-0.5 rounded text-[11px] font-black mr-3 flex-shrink-0">
                  জরুরী ঘোষণা
                </span>
                <div className="flex-1 overflow-hidden whitespace-nowrap">
                  <span className={`${noticeScrollSpeed === 'slow' ? 'animate-marquee-slow' : noticeScrollSpeed === 'normal' ? 'animate-marquee-normal' : 'animate-marquee-medium'} text-xs font-bold inline-block`}>
                    📢 {urgentNoticeText || 'কোনো নোটিশ বার্তা লেখা হয়নি'}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end pt-2 border-t border-slate-100">
              <button
                onClick={handleSaveNotices}
                className="px-6 py-2.5 bg-gradient-to-r from-emerald-700 to-teal-800 hover:from-emerald-800 hover:to-teal-900 text-white font-extrabold text-xs sm:text-sm rounded-xl shadow-md transition active:scale-95 flex items-center gap-2"
              >
                <Save className="w-4 h-4" />
                <span>নোটিশ ও গতি সংরক্ষণ করুন</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: GOOGLE SHEETS */}
      {activeTab === 'sheets' && (
        <GoogleSheetView />
      )}

      {/* TAB 6: GOOGLE DRIVE */}
      {activeTab === 'drive' && (
        <GoogleDriveView />
      )}

      {/* TAB 7: OFFLINE DATA BACKUP & RESTORE (100% GMAIL-INDEPENDENT) */}
      {activeTab === 'backup' && (
        <div className="space-y-6">
          {/* Top Security Guarantee Banner */}
          <div className="bg-gradient-to-r from-emerald-950 via-teal-900 to-slate-900 text-white p-6 sm:p-8 rounded-3xl shadow-xl border border-emerald-500/30 space-y-4">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-emerald-600/30 rounded-2xl border border-emerald-400 text-emerald-300">
                <ShieldCheck className="w-8 h-8" />
              </div>
              <div>
                <h3 className="font-black text-lg sm:text-xl text-white">
                  জিমেইল ছাড়া ১০০% নিরাপদ অফলাইন ডাটা ব্যাকআপ
                </h3>
                <p className="text-xs sm:text-sm text-emerald-200 mt-0.5">
                  আপনার সমিতির সমস্ত ডাটা প্রথমে এই ডিভাইসের মেমরিতে সুরক্ষিত থাকে — জিমেইল নষ্ট বা বন্ধ হলেও তথ্য হারানোর কোনো সুযোগ নেই!
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 text-xs">
              <div className="p-3 bg-white/10 rounded-xl backdrop-blur-xs border border-white/10">
                <strong className="text-amber-300 block mb-1">১. লোকাল স্টোরেজ প্রটেকশন</strong>
                আপনার ফোন বা কম্পিউটারের ব্রাউজারে অফলাইনে সমস্ত তথ্য প্রতি মুহূর্তে অটো-সেভ হয়।
              </div>
              <div className="p-3 bg-white/10 rounded-xl backdrop-blur-xs border border-white/10">
                <strong className="text-amber-300 block mb-1">২. ১-ক্লিক ব্যাকআপ ডাউনলোড</strong>
                একটি ফাইলে পুরো সমিতির সমস্ত হিসাব ডাউনলোড করে মেমোরি কার্ড বা পেনড্রাইভে রেখে দিতে পারেন।
              </div>
              <div className="p-3 bg-white/10 rounded-xl backdrop-blur-xs border border-white/10">
                <strong className="text-amber-300 block mb-1">৩. নতুন জিমেইলে সুইচ</strong>
                আগের জিমেইল নষ্ট হলে যেকোনো নতুন জিমেইলে শিট খুলে লিঙ্ক বসালেই সব ডাটা নতুন জিমেইলে চলে যাবে।
              </div>
            </div>
          </div>

          {/* Feedback banner upon restore */}
          {restoreFeedback && (
            <div className={`p-4 rounded-2xl border ${
              restoreFeedback.success 
                ? 'bg-emerald-50 border-emerald-400 text-emerald-900' 
                : 'bg-rose-50 border-rose-400 text-rose-900'
            } flex items-center justify-between animate-in fade-in`}>
              <div className="flex items-center gap-2">
                <CheckCircle className="w-5 h-5 text-emerald-600" />
                <span className="text-xs sm:text-sm font-bold">{restoreFeedback.message}</span>
              </div>
              <button
                onClick={() => setRestoreFeedback(null)}
                className="px-3 py-1 bg-white border border-slate-300 rounded-lg text-xs font-bold shadow-2xs"
              >
                ঠিক আছে
              </button>
            </div>
          )}

          {/* Backup & Restore Action Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* CARD 1: EXPORT JSON BACKUP */}
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4 flex flex-col justify-between">
              <div className="space-y-2">
                <div className="inline-flex p-3 bg-emerald-100 text-emerald-800 rounded-xl">
                  <HardDrive className="w-6 h-6" />
                </div>
                <h4 className="font-black text-base text-slate-900">
                  সম্পূর্ণ ডাটা ব্যাকআপ ডাউনলোড (.JSON)
                </h4>
                <p className="text-xs text-slate-500 leading-relaxed">
                  বর্তমান ৫২ জন সদস্য, প্রতিদিনের আদায়কৃত কিস্তি, জমার ইতিহাস ও নোটিশসহ সমস্ত ডাটা একটি ফাইলে আপনার ফোনে বা কম্পিউটারে ডাউনলোড করে রাখুন।
                </p>
                <div className="text-[11px] text-emerald-800 font-bold bg-emerald-50 p-2.5 rounded-xl border border-emerald-200">
                  বর্তমান সদস্য: {members.length} জন | মোট কালেকশন রেকর্ড: {collections.length} টি
                </div>
              </div>

              <div className="pt-2">
                <button
                  onClick={exportBackupFile}
                  className="w-full py-3 bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold text-xs sm:text-sm rounded-xl shadow-md transition active:scale-95 flex items-center justify-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  <span>ব্যাকআপ ফাইল ডাউনলোড করুন (.json)</span>
                </button>
              </div>
            </div>

            {/* CARD 2: EXCEL / CSV EXPORT */}
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4 flex flex-col justify-between">
              <div className="space-y-2">
                <div className="inline-flex p-3 bg-teal-100 text-teal-800 rounded-xl">
                  <FileSpreadsheet className="w-6 h-6" />
                </div>
                <h4 className="font-black text-base text-slate-900">
                  এক্সেলে দেখার কালেকশন রেজিস্টার (.CSV)
                </h4>
                <p className="text-xs text-slate-500 leading-relaxed">
                  সকল সদস্যের তারিখভিত্তিক আদায়কৃত টাকার পূর্ণাঙ্গ তালিকা সরাসরি Microsoft Excel বা যেকোনো স্প্রেডশীটে অফলাইনে দেখার ও প্রিন্ট করার জন্য ডাউনলোড করুন।
                </p>
                <div className="text-[11px] text-teal-800 font-bold bg-teal-50 p-2.5 rounded-xl border border-teal-200">
                  ফরম্যাট: বাংলা ইউনিকোড Excel CSV (সরাসরি এক্সেলে ওপেন হবে)
                </div>
              </div>

              <div className="pt-2">
                <button
                  onClick={exportCollectionsCsv}
                  className="w-full py-3 bg-teal-700 hover:bg-teal-800 text-white font-extrabold text-xs sm:text-sm rounded-xl shadow-md transition active:scale-95 flex items-center justify-center gap-2"
                >
                  <FileDown className="w-4 h-4" />
                  <span>এক্সেল CSV ফাইল ডাউনলোড করুন (.csv)</span>
                </button>
              </div>
            </div>

            {/* CARD 3: RESTORE BACKUP FILE */}
            <div className="bg-white p-6 rounded-2xl border border-amber-200 shadow-sm space-y-4 md:col-span-2">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <div className="p-2 bg-amber-100 text-amber-800 rounded-lg">
                      <Upload className="w-5 h-5" />
                    </div>
                    <h4 className="font-black text-base text-slate-900">
                      ব্যাকআপ ফাইল হতে ডাটা রিস্টোর (Data Restore)
                    </h4>
                  </div>
                  <p className="text-xs text-slate-500 max-w-2xl">
                    নতুন ফোন কিনলে, ফোন হারিয়ে গেলে বা ব্রাউজার পরিষ্কার হয়ে গেলে পূর্বে ডাউনলোড করা <code className="font-mono bg-slate-100 px-1 py-0.5 rounded text-amber-900">.json</code> ব্যাকআপ ফাইলটি এখানে সিলেক্ট করলেই সব সদস্য ও হিসাব তাৎক্ষণিক ফিরে আসবে।
                  </p>
                </div>

                <div className="shrink-0">
                  <label className="cursor-pointer inline-flex items-center gap-2 px-6 py-3 bg-amber-600 hover:bg-amber-700 text-white font-extrabold text-xs sm:text-sm rounded-xl shadow-md transition active:scale-95">
                    <Upload className="w-4 h-4" />
                    <span>ব্যাকআপ ফাইল সিলেক্ট করুন (.json)</span>
                    <input
                      type="file"
                      accept=".json"
                      onChange={handleRestoreFileSelect}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {pendingRestoreContent && (
                <div className="p-4 bg-amber-50 border border-amber-300 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                  <div className="font-bold text-amber-950">
                    ব্যাকআপ ফাইল লোড হয়েছে। রিস্টোর করলে বর্তমান সদস্য তালিকা ও কালেকশন হিস্ট্রি ফাইলের ডাটা দিয়ে প্রতিস্থাপিত হবে। নিশ্চিত করতে চান?
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setPendingRestoreContent(null)}
                      className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg font-bold text-slate-700"
                    >
                      বাতিল
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmRestoreNow}
                      className="px-4 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-black"
                    >
                      হ্যাঁ, রিস্টোর করুন
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Step-by-Step Instructions */}
          <div className="bg-slate-50 p-6 rounded-2xl border border-slate-200 text-xs text-slate-700 space-y-3">
            <h5 className="font-black text-sm text-slate-900 flex items-center gap-1.5">
              <span>💡 জিমেইল নষ্ট বা বন্ধ হয়ে গেলে করণীয় নির্দেশিকা:</span>
            </h5>
            <ol className="list-decimal list-inside space-y-1.5 leading-relaxed pl-1">
              <li>
                <strong>ডাটা কখনোই নষ্ট হয় না:</strong> আপনার সকল ডাটা ডিভাইসের লোকাল স্টোরেজে সার্বক্ষণিক জমা থাকে। জিমেইল নষ্ট হলেও আপনার অ্যাপ চালু থাকবে এবং কালেকশন এন্ট্রি করা যাবে।
              </li>
              <li>
                <strong>নিয়মিত ব্যাকআপ রাখুন:</strong> প্রতি সপ্তাহ বা মাসে একবার উপরের <strong>"ব্যাকআপ ফাইল ডাউনলোড করুন (.json)"</strong> বাটনে চাপ দিয়ে ফাইলটি আপনার হোয়াটসঅ্যাপ, মেমোরি কার্ড বা কম্পিউটারে রেখে দিন।
              </li>
              <li>
                <strong>নতুন জিমেইলে এক ক্লিকে ট্রান্সফার:</strong> যদি আপনার মূল জিমেইল কোনো কারণে আর ব্যবহার করা না যায়, তবে আপনার অন্য যেকোনো নতুন জিমেইলে গিয়ে একটি গুগল শিট খুলবেন এবং স্ক্রিপ্ট কোডটি পেস্ট করে নতুন Web App লিঙ্ক তৈরি করবেন। এরপর এই অ্যাপের <strong>"গুগল শিট"</strong> ট্যাবে গিয়ে শুধু নতুন লিঙ্কটি বসিয়ে "সিঙ্ক করুন" চাপলেই সমস্ত ডাটা আপনার নতুন জিমেইলে ট্রান্সফার হয়ে যাবে!
              </li>
            </ol>
          </div>
        </div>
      )}

      {/* MODAL: ADD NEW MEMBER */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
              <h3 className="font-extrabold text-base text-slate-900">নতুন সদস্য ফরম</h3>
              <button onClick={() => setShowAddModal(false)} className="p-1 text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            {addMemberError && (
              <div className="mb-3 p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-xs font-bold text-rose-800">
                {addMemberError}
              </div>
            )}

            <form onSubmit={handleCreateMember} className="space-y-3 text-xs">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block font-bold text-slate-700">সদস্যের নাম (বাংলায়): *</label>
                  <button
                    type="button"
                    disabled={isConvertingSingleName}
                    onClick={handleAiFillAddMemberForm}
                    className="px-2 py-0.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 rounded-md font-bold text-[10px] inline-flex items-center gap-1 disabled:opacity-50"
                  >
                    <Sparkles className="w-3 h-3 text-indigo-600" />
                    <span>{isConvertingSingleName ? 'হচ্ছে...' : 'AI বাংলা'}</span>
                  </button>
                </div>
                <input
                  type="text"
                  required
                  placeholder="যেমন: হাজী মোঃ দেলোয়ার হোসেন"
                  value={newMemberForm.nameBn}
                  onChange={(e) => setNewMemberForm({ ...newMemberForm, nameBn: e.target.value })}
                  className="w-full p-2 border border-slate-300 rounded-lg text-xs font-semibold focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">ইংরেজি নাম:</label>
                  <input
                    type="text"
                    placeholder="Delwar Hossain"
                    value={newMemberForm.nameEn}
                    onChange={(e) => setNewMemberForm({ ...newMemberForm, nameEn: e.target.value })}
                    className="w-full p-2 border border-slate-300 rounded-lg text-xs font-semibold focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">মোবাইল নম্বর: *</label>
                  <input
                    type="text"
                    required
                    placeholder="01819-XXXXXX"
                    value={newMemberForm.phone}
                    onChange={(e) => setNewMemberForm({ ...newMemberForm, phone: e.target.value })}
                    className="w-full p-2 border border-slate-300 rounded-lg text-xs font-semibold focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">প্রতিষ্ঠানের নাম: *</label>
                  <input
                    type="text"
                    required
                    placeholder="যেমন: মা ফার্মেসী"
                    value={newMemberForm.shopNameBn}
                    onChange={(e) => setNewMemberForm({ ...newMemberForm, shopNameBn: e.target.value })}
                    className="w-full p-2 border border-slate-300 rounded-lg text-xs font-semibold focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">দোকান নং ও ঠিকানা:</label>
                  <input
                    type="text"
                    placeholder="দোকান নং-০৪, মধ্য বাজার"
                    value={newMemberForm.shopNumber}
                    onChange={(e) => setNewMemberForm({ ...newMemberForm, shopNumber: e.target.value })}
                    className="w-full p-2 border border-slate-300 rounded-lg text-xs font-semibold focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">নির্ধারিত দৈনিক টার্গেট (৳):</label>
                  <input
                    type="number"
                    min="100"
                    step="50"
                    required
                    value={newMemberForm.dailyTarget}
                    onChange={(e) => setNewMemberForm({ ...newMemberForm, dailyTarget: parseInt(e.target.value, 10) || 100 })}
                    className="w-full p-2 border border-slate-300 rounded-lg text-xs font-bold text-emerald-800 focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">লগইন পিন (ডিফল্ট: 1234):</label>
                  <input
                    type="text"
                    value={newMemberForm.pin}
                    onChange={(e) => setNewMemberForm({ ...newMemberForm, pin: e.target.value })}
                    className="w-full p-2 border border-slate-300 rounded-lg text-xs font-mono font-bold focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg font-bold text-slate-600 hover:bg-slate-100"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded-lg shadow-sm"
                >
                  সদস্য যুক্ত করুন
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: FULL MEMBER EDIT (NAME, DAILY TARGET, PHONE, SHOP) */}
      {editingMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <div>
                <h3 className="font-black text-base text-slate-900">
                  সদস্য তথ্য ও দৈনিক টার্গেট সংশোধন
                </h3>
                <p className="text-xs text-slate-500">
                  আইডি: <strong className="font-mono text-emerald-800">{editingMember.id}</strong> (ক্রমিক নং: #{editingMember.sl})
                </p>
              </div>
              <button
                onClick={() => setEditingMember(null)}
                className="p-1 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveMemberEdit} className="space-y-4">
              {editMemberError && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-xs font-bold text-rose-800">
                  {editMemberError}
                </div>
              )}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-slate-700">
                    সদস্যের নাম (বাংলায়) *
                  </label>
                  <button
                    type="button"
                    disabled={isConvertingSingleName}
                    onClick={handleAiFillEditMemberForm}
                    className="px-2 py-0.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 rounded-md font-bold text-[10px] inline-flex items-center gap-1 disabled:opacity-50"
                  >
                    <Sparkles className="w-3 h-3 text-indigo-600" />
                    <span>{isConvertingSingleName ? 'হচ্ছে...' : 'AI বাংলা'}</span>
                  </button>
                </div>
                <input
                  type="text"
                  required
                  value={editMemberForm.nameBn}
                  onChange={(e) => setEditMemberForm(prev => ({ ...prev, nameBn: e.target.value }))}
                  placeholder="যেমন: আমির খান"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-bold text-slate-900 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  দৈনিক জমার পরিমাণ / টার্গেট (টাকা ৳) *
                </label>
                <input
                  type="number"
                  min="50"
                  step="50"
                  required
                  value={editMemberForm.dailyTarget}
                  onChange={(e) => setEditMemberForm(prev => ({ ...prev, dailyTarget: parseInt(e.target.value, 10) || 50 }))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-base font-black text-emerald-950 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                />
                <div className="flex items-center gap-1.5 flex-wrap mt-2">
                  {[100, 200, 300, 400, 500, 600, 700, 1000, 1100].map(amt => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setEditMemberForm(prev => ({ ...prev, dailyTarget: amt }))}
                      className="px-2 py-0.5 bg-slate-100 hover:bg-emerald-100 hover:text-emerald-900 text-slate-700 text-xs font-bold rounded-lg border border-slate-200"
                    >
                      ৳{amt}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  মোবাইল নম্বর
                </label>
                <input
                  type="text"
                  value={editMemberForm.phone}
                  onChange={(e) => setEditMemberForm(prev => ({ ...prev, phone: e.target.value }))}
                  placeholder="01819-000000"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono text-slate-800 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  দোকান / প্রতিষ্ঠান বা পদবী (ঐচ্ছিক)
                </label>
                <input
                  type="text"
                  value={editMemberForm.shopNameBn}
                  onChange={(e) => setEditMemberForm(prev => ({ ...prev, shopNameBn: e.target.value }))}
                  placeholder="যেমন: রফিক মেকানিক / মিজান সিএনজি"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-semibold text-slate-800 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingMember(null)}
                  className="px-4 py-2 border border-slate-300 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 transition"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold shadow-md transition active:scale-95 flex items-center gap-1.5"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>পরিবর্তন সংরক্ষণ করুন</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: EDIT DAILY TARGET */}
      {targetEditMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-slate-200">
            <h3 className="font-black text-base text-slate-900 mb-1">
              দৈনিক টার্গেট নির্ধারণ করুন
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              সদস্য: {targetEditMember.nameBn} ({targetEditMember.shopNameBn})
            </p>

            <div className="space-y-3">
              <label className="block text-xs font-bold text-slate-700">
                নতুন দৈনিক টার্গেট টাকা (৳):
              </label>
              <input
                type="number"
                min="100"
                step="50"
                value={newTargetVal}
                onChange={(e) => setNewTargetVal(parseInt(e.target.value, 10) || 100)}
                className="w-full p-2.5 border border-slate-300 rounded-xl text-lg font-black text-emerald-900 focus:ring-2 focus:ring-emerald-500"
              />

              <div className="flex items-center gap-1.5 flex-wrap">
                {[100, 200, 300, 400, 500, 600, 800, 1000].map(amt => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setNewTargetVal(amt)}
                    className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-lg"
                  >
                    ৳{amt}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setTargetEditMember(null)}
                className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-bold text-slate-600"
              >
                বাতিল
              </button>
              <button
                type="button"
                onClick={handleSaveTarget}
                className="px-4 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-bold"
              >
                সংরক্ষণ করুন
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: 0% LOAN APPROVAL WITH FLEXIBLE AMOUNT & EXPLICIT DATE */}
      {showLoanModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-rose-200 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
              <h3 className="font-black text-base text-rose-900 flex items-center gap-2">
                <Percent className="w-5 h-5 text-rose-600" />
                ০% সুদমুক্ত ঋণ অনুমোদন
              </h3>
              <button onClick={() => setShowLoanModal(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            {loanFeedback && (
              <div className={`p-3 rounded-xl mb-4 text-xs font-bold ${loanFeedback.success ? 'bg-emerald-100 text-emerald-900' : 'bg-rose-100 text-rose-900'}`}>
                {loanFeedback.message}
              </div>
            )}

            <form onSubmit={handleApproveLoanSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">ঋণগ্রহীতা সদস্য নির্বাচন করুন:</label>
                <select
                  value={selectedLoanMemberId}
                  onChange={(e) => setSelectedLoanMemberId(e.target.value)}
                  className="w-full p-2 border border-slate-300 rounded-xl font-bold text-slate-800"
                >
                  {members.map(m => (
                    <option key={m.id} value={m.id}>
                      {m.sl}. {m.nameBn} - {m.shopNameBn}
                    </option>
                  ))}
                </select>
              </div>

              {/* SAVINGS VS LOAN BALANCE VALIDATION CARD */}
              {loanMemberFin && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1 tabular-nums">
                  <div className="flex justify-between">
                    <span className="text-slate-500">মোট সঞ্চিত জমা:</span>
                    <span className="font-extrabold text-emerald-900">৳{loanMemberFin.totalDeposited.toLocaleString('bn-BD')}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">পূর্বের সক্রিয় ঋণ:</span>
                    <span className="font-bold text-rose-700">৳{loanMemberFin.activeLoanBalance.toLocaleString('bn-BD')}</span>
                  </div>
                  <div className="flex justify-between pt-1 border-t border-slate-200">
                    <span className="font-bold text-slate-800">নীট সঞ্চয় সীমা:</span>
                    <span className="font-black text-teal-800">৳{maxAllowedLoan.toLocaleString('bn-BD')}</span>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    ঋণের পরিমাণ (৳ যেকোনো অঙ্ক):
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    placeholder="যেমন: 10170 বা 18660"
                    value={loanAmountStr}
                    onChange={(e) => setLoanAmountStr(e.target.value.replace(/[^0-9]/g, ''))}
                    className={`w-full p-2.5 border rounded-xl text-base font-black tabular-nums focus:outline-none ${
                      isLoanOverLimit && !allowOverLimitLoan
                        ? 'border-amber-500 text-amber-900 bg-amber-50'
                        : 'border-slate-300 text-slate-900 focus:ring-2 focus:ring-emerald-500'
                    }`}
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    ঋণ প্রদানের তারিখ:
                  </label>
                  <input
                    type="date"
                    required
                    value={loanDateInput}
                    onChange={(e) => setLoanDateInput(e.target.value)}
                    className="w-full p-2.5 border border-slate-300 rounded-xl text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              {/* WARNING & OPTIONAL ADMIN OVERRIDE IF EXCEEDS DEPOSIT */}
              {isLoanOverLimit && (
                <div className="p-3 bg-amber-50 border border-amber-300 text-amber-950 rounded-xl font-bold space-y-2">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 flex-shrink-0" />
                    <span>
                      লক্ষ্য করুন: আবেদনকৃত টাকা সদস্যের নীট সঞ্চয়ের (৳{maxAllowedLoan.toLocaleString('bn-BD')}) চেয়ে বেশি।
                    </span>
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer text-[11px] bg-white px-2.5 py-2 rounded-lg border border-amber-200 text-slate-900">
                    <input
                      type="checkbox"
                      checked={allowOverLimitLoan}
                      onChange={(e) => setAllowOverLimitLoan(e.target.checked)}
                      className="w-4 h-4 accent-rose-700"
                    />
                    <span>এডমিনের বিশেষ অনুমতিতে এই পরিমাণ ঋণ অনুমোদন করুন</span>
                  </label>
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">ঋণের বিবরণ / মন্তব্য:</label>
                <input
                  type="text"
                  value={loanNotesInput}
                  onChange={(e) => setLoanNotesInput(e.target.value)}
                  className="w-full p-2 border border-slate-300 rounded-xl"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowLoanModal(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-600 font-bold"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={loanAmountInput <= 0 || (isLoanOverLimit && !allowOverLimitLoan)}
                  className={`px-5 py-2 rounded-lg font-bold text-white shadow-sm transition ${
                    loanAmountInput <= 0 || (isLoanOverLimit && !allowOverLimitLoan)
                      ? 'bg-slate-300 cursor-not-allowed text-slate-500'
                      : 'bg-rose-700 hover:bg-rose-800 cursor-pointer'
                  }`}
                >
                  ঋণ অনুমোদন করুন
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: LOAN REPAYMENT */}
      {showRepayModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-emerald-200">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
              <h3 className="font-black text-base text-emerald-950">ঋণ কিস্তি আদায় / জমা</h3>
              <button onClick={() => setShowRepayModal(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            {repayFeedback && (
              <div className={`p-3 rounded-xl mb-4 text-xs font-bold ${repayFeedback.success ? 'bg-emerald-100 text-emerald-900' : 'bg-rose-100 text-rose-900'}`}>
                {repayFeedback.message}
              </div>
            )}

            <form onSubmit={handleRepayLoanSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">ঋণ গ্রহণকারী সদস্য নির্বাচন:</label>
                <select
                  value={selectedRepayLoanId}
                  onChange={(e) => setSelectedRepayLoanId(e.target.value)}
                  className="w-full p-2 border border-slate-300 rounded-xl font-bold"
                >
                  <option value="">-- ঋণ নির্বাচন করুন --</option>
                  {loans.filter(l => l.status === 'active').map(l => (
                    <option key={l.id} value={l.id}>
                      {l.memberNameBn} - অবশিষ্ট ঋণ: ৳{(l.loanAmount - l.repaidAmount).toLocaleString('bn-BD')} ({l.disbursedDate})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">পরিশোধের পরিমাণ (৳):</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    value={repayAmountStr}
                    onChange={(e) => setRepayAmountStr(e.target.value.replace(/[^0-9]/g, ''))}
                    className="w-full p-2.5 border border-slate-300 rounded-xl font-black text-emerald-800 text-base tabular-nums"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">পরিশোধের তারিখ:</label>
                  <input
                    type="date"
                    required
                    value={repayDateInput}
                    onChange={(e) => setRepayDateInput(e.target.value)}
                    className="w-full p-2.5 border border-slate-300 rounded-xl font-bold text-slate-900 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">মানি রসিদ নম্বর:</label>
                <input
                  type="text"
                  placeholder="যেমন: REC-4501"
                  value={repayReceiptInput}
                  onChange={(e) => setRepayReceiptInput(e.target.value)}
                  className="w-full p-2 border border-slate-300 rounded-xl font-mono"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowRepayModal(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-600 font-bold"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded-lg shadow-sm"
                >
                  কিস্তি জমা নিশ্চিত করুন
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: COLLECTION AUDIT / EDIT (Supports Blank / 0 Reset to Unpaid/Due) */}
      {editColRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-amber-200 space-y-4">
            <div>
              <h3 className="font-black text-base text-amber-950 mb-1">
                কালেকশন এন্ট্রি সংশোধন / বকেয়া রিসেট
              </h3>
              <p className="text-xs text-slate-500">
                সদস্য: <strong>{editColRecord.memberNameBn}</strong> ({editColRecord.shopNameBn}) | তারিখ: {editColRecord.date}
              </p>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-bold text-slate-700">সংশোধিত জমার পরিমাণ (৳):</label>
                  <button
                    type="button"
                    onClick={() => setCorrectedAmountStr('')}
                    className="px-2 py-0.5 bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 rounded font-bold text-[11px] transition"
                  >
                    ফাঁকা / ৳০ করুন
                  </button>
                </div>
                <input
                  type="text"
                  inputMode="numeric"
                  value={correctedAmountStr}
                  onChange={(e) => setCorrectedAmountStr(e.target.value.replace(/[^0-9]/g, ''))}
                  placeholder="ফাঁকা বা ০ লিখলে বকেয়া হবে"
                  className="w-full p-2.5 border border-slate-300 rounded-xl text-lg font-black text-emerald-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              {(correctedAmountStr.trim() === '' || Number(correctedAmountStr) <= 0) && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-[11px] text-rose-800 font-bold">
                  ⚠️ পরিমাণ ফাঁকা বা ৳০ রাখলে এই ভুল এন্ট্রিটি মুছে যাবে এবং সদস্যকে সাথে সাথে <strong>বকেয়া (টাকা দেয়নি)</strong> তালিকায় দেখাবে।
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">সংশোধনের কারণ / অডিট নোট:</label>
                <input
                  type="text"
                  value={correctionNote}
                  onChange={(e) => setCorrectionNote(e.target.value)}
                  placeholder="যেমন: টাকা দেয়নি, কালেকশন ম্যান ভুল এন্ট্রি করেছেন"
                  className="w-full p-2 border border-slate-300 rounded-xl"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 space-y-2">
              <button
                type="button"
                onClick={handleResetMistakenEntryToDue}
                className="w-full py-2 bg-rose-50 hover:bg-rose-100 border border-rose-300 text-rose-800 rounded-xl text-xs font-black transition"
              >
                টাকা দেয়নি — বকেয়া হিসেবে রিসেট করুন (এন্ট্রি মুছুন)
              </button>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setEditColRecord(null)}
                  className="px-3.5 py-2 border border-slate-300 rounded-xl text-xs font-bold text-slate-600"
                >
                  বাতিল
                </button>
                <button
                  type="button"
                  onClick={handleSaveCorrection}
                  className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-black"
                >
                  সংশোধন সংরক্ষণ করুন
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: ADMIN ADD / CORRECT MEMBER COLLECTION */}
      {showAdminAddColModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-emerald-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-black text-base text-emerald-950">এডমিন কালেকশন সংযোজন / সংশোধন</h3>
                <p className="text-xs text-slate-500">তারিখ: {formatBanglaDateWithDay(selectedDate)}</p>
              </div>
              <button onClick={() => setShowAdminAddColModal(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">সদস্য নির্বাচন করুন:</label>
                <select
                  value={adminAddMemberId}
                  onChange={(e) => {
                    const mId = e.target.value;
                    setAdminAddMemberId(mId);
                    const found = members.find((m) => m.id === mId);
                    if (found) setAdminAddAmountStr(String(found.dailyTarget));
                  }}
                  className="w-full p-2.5 border border-slate-300 rounded-xl font-bold text-slate-800"
                >
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      #{m.sl}. {m.nameBn} (টার্গেট: ৳{m.dailyTarget})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-bold text-slate-700">সঠিক জমার পরিমাণ (৳):</label>
                  <button
                    type="button"
                    onClick={() => setAdminAddAmountStr('')}
                    className="px-2 py-0.5 bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 rounded font-bold text-[11px]"
                  >
                    ফাঁকা / ৳০ করুন
                  </button>
                </div>
                <input
                  type="text"
                  inputMode="numeric"
                  value={adminAddAmountStr}
                  onChange={(e) => setAdminAddAmountStr(e.target.value.replace(/[^0-9]/g, ''))}
                  placeholder="ফাঁকা বা ০ লিখলে বকেয়া হবে"
                  className="w-full p-2.5 border border-slate-300 rounded-xl text-lg font-black text-emerald-900"
                />
              </div>

              {(adminAddAmountStr.trim() === '' || Number(adminAddAmountStr) <= 0) && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-[11px] text-rose-800 font-bold">
                  ⚠️ পরিমাণ ফাঁকা বা ৳০ রাখলে এই তারিখের এন্ট্রিটি মুছে যাবে এবং সদস্যকে বকেয়া হিসেবে দেখাবে।
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">কারণ / নোট:</label>
                <input
                  type="text"
                  value={adminAddNote}
                  onChange={(e) => setAdminAddNote(e.target.value)}
                  className="w-full p-2 border border-slate-300 rounded-xl font-semibold"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowAdminAddColModal(false)}
                className="px-4 py-2 border border-slate-300 rounded-xl text-xs font-bold text-slate-600"
              >
                বাতিল
              </button>
              <button
                type="button"
                onClick={() => {
                  const trimmed = adminAddAmountStr.trim();
                  const parsed = trimmed === '' ? 0 : parseInt(trimmed, 10);
                  const finalAmt = isNaN(parsed) || parsed <= 0 ? 0 : parsed;
                  addOrEditCollectionByAdmin(adminAddMemberId, selectedDate, finalAmt, adminAddNote);
                  setAdminColFeedback(
                    finalAmt <= 0
                      ? 'উক্ত তারিখের এন্ট্রি রিসেট করে বকেয়া হিসেবে সংরক্ষণ করা হয়েছে।'
                      : `৳${finalAmt.toLocaleString('bn-BD')} সফলভাবে সংরক্ষণ করা হয়েছে।`
                  );
                  setTimeout(() => setAdminColFeedback(null), 4000);
                  setShowAdminAddColModal(false);
                }}
                className="px-5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-black"
              >
                সংরক্ষণ করুন
              </button>
            </div>
          </div>
        </div>
      )}
      {showWhatsAppModal && (
        <WhatsAppDuesModal
          targetDate={selectedDate}
          initialMode={whatsAppInitialMode}
          onClose={() => setShowWhatsAppModal(false)}
        />
      )}
    </div>
  );
};
