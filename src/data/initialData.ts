import { Member, CollectionRecord, LoanRecord, NoticeConfig } from '../types';

// Clean start: no hardcoded demo members or collections.
// Users upload their 2026 Google Sheet / add members directly, and start 2027 completely fresh.
export const INITIAL_MEMBERS: Member[] = [];

export const generateInitialCollections = (): CollectionRecord[] => [];

export const INITIAL_LOANS: LoanRecord[] = [];

export const INITIAL_NOTICES: NoticeConfig = {
  urgentNoticeBn: "জরুরী ঘোষণা: সকল সম্মানিত সদস্যের অবগতির জন্য জানানো যাচ্ছে যে, দৈনিক কিস্তি নিয়মিত পরিশোধ করুন।",
  urgentNoticeActive: false,
  showDuesNotice: true,
  lastUpdatedDate: new Date().toISOString().split('T')[0],
  scrollSpeed: 'slow'
};
