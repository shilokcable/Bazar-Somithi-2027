export type UserRole = 'public' | 'admin' | 'collector' | 'member';

export interface Member {
  id: string; // e.g. "01", "02", "11", "12"
  sl: number; // 1 to 50+
  nameBn: string; // e.g. "হাজী মোঃ রফিকুল ইসলাম"
  nameEn: string;
  shopNameBn: string; // e.g. "রফিক ব্রাদার্স বস্ত্রালয়"
  shopNumber: string; // e.g. "দোকান নং-১২, মধ্য বাজার"
  phone: string; // e.g. "০১৭১১-XXXXXX"
  dailyTarget: number; // e.g. 100, 200, 300, 500, 1000
  pin: string; // 4-digit PIN for member login
  joinedDate: string; // e.g. "2027-01-01"
  status: 'active' | 'paused';
  photoUrl?: string;
  notes?: string;
}

export interface CollectionRecord {
  id: string;
  date: string; // YYYY-MM-DD
  memberId: string;
  memberNameBn: string;
  shopNameBn: string;
  targetAmount: number;
  collectedAmount: number; // minimum 100+ or target, 0 if unpaid
  collectorId: string;
  collectorName: string;
  timestamp: string;
  isEdited?: boolean;
  editNote?: string;
}

export interface LoanRecord {
  id: string;
  memberId: string;
  memberNameBn: string;
  loanAmount: number; // 0% interest
  disbursedDate: string; // YYYY-MM-DD
  status: 'active' | 'repaid';
  repaidAmount: number;
  approvedBy: string; // Admin
  notes?: string;
  repayments: {
    id: string;
    date: string;
    amount: number;
    receiptNo: string;
  }[];
}

export interface NoticeConfig {
  urgentNoticeBn: string; // Red bold scrolling marquee
  urgentNoticeActive: boolean;
  showDuesNotice: boolean; // Show unpaid members today
  lastUpdatedDate: string;
  scrollSpeed?: 'slow' | 'medium' | 'normal'; // Marquee speed control
}

export interface UserSession {
  role: UserRole;
  userId?: string;
  userName?: string;
  memberData?: Member;
}

export interface OffDayRecord {
  date: string; // YYYY-MM-DD
  reason: string;
  markedBy: string;
  timestamp: string;
}

export interface FinalSubmissionState {
  submittedDate: string; // YYYY-MM-DD
  submittedAt: string; // ISO string
  collectorName: string;
  unpaidCount?: number;
  totalCollected?: number;
}

export interface MonthlyDueDateItem {
  date: string;
  target: number;
  paid: number;
  due: number;
}

export interface MonthlyExtraDateItem {
  date: string;
  target: number;
  paid: number;
  extra: number;
}

export interface DueAdjustmentItem {
  dueDate: string; // যে দিনের বকেয়া সমন্বয় করা হয়েছে (YYYY-MM-DD)
  adjustedAmount: number;
  originalDue: number;
  isPartial: boolean;
  sourceExtraDates: Array<{
    date: string; // কোন বাড়তি জমার তারিখ থেকে সমন্বয় হয়েছে (YYYY-MM-DD)
    amount: number;
  }>;
}

export interface MonthlySummary {
  monthKey: string; // YYYY-MM
  nameBn: string; // e.g. "নভেম্বর ২০২৬"
  isCurrent: boolean;
  totalCalendarDays: number;
  activeDaysCount: number; // Excluding off-days
  offDaysCount: number;
  offDates: OffDayRecord[];
  paidDaysCount: number;
  targetAmount: number;
  depositedAmount: number;
  dueAmount: number;
  surplusAmount: number;
  dueDates: MonthlyDueDateItem[];
  extraDepositDates: MonthlyExtraDateItem[];
  adjustedDueDates: DueAdjustmentItem[];
}

export interface YearArchiveData {
  year: string;
  archivedAt: string;
  archivedBy: string;
  membersSnapshot: Member[];
  collections: CollectionRecord[];
  loans: LoanRecord[];
  offDays: Record<string, OffDayRecord>;
  finalSubmission: FinalSubmissionState | null;
  totalDeposited: number;
  totalLoans: number;
  chunkCount?: number;
}

