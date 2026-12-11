import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useSomiti } from '../../context/SomitiContext';
import { formatBanglaDateWithDay, formatLocalDateISO, toBanglaDigits, addDaysISO } from '../../utils/dateUtils';
import { ManualCollectionPrintSheet } from '../common/ManualCollectionPrintSheet';
import { WhatsAppDuesModal } from '../common/WhatsAppDuesModal';
import { isLastDayOfMonth } from '../../utils/whatsappUtils';
import {
  Send,
  Calendar,
  Search,
  CheckCircle2,
  Lock,
  Check,
  AlertCircle,
  CalendarOff,
  Sparkles,
  XCircle,
  PlayCircle,
  WifiOff,
  RefreshCw,
  CloudUpload,
  Camera,
  ImagePlus,
  Printer,
  Loader2,
  AlertTriangle,
  Trash2,
  X,
  MessageCircle,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';

interface CollectorPanelProps {
  onGoToSheets?: () => void;
  onGoToPassbook?: (memberId: string) => void;
}

interface AiScanSummary {
  matchedIds: string[];
  lowConfidenceIds: string[];
  skippedAlreadySubmitted: number;
  sheetTotalWritten: number | null;
  notes: string;
}

async function compressImageForScan(file: File): Promise<{ base64: string; mimeType: string; previewUrl: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('ছবি ফাইল পড়া যায়নি।'));
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const img = new Image();
      img.onerror = () => reject(new Error('ছবি ডিকোড করা যায়নি।'));
      img.onload = () => {
        const maxDim = 1800;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({ base64: dataUrl, mimeType: file.type || 'image/jpeg', previewUrl: dataUrl });
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.86);
        resolve({
          base64: compressedDataUrl,
          mimeType: 'image/jpeg',
          previewUrl: compressedDataUrl,
        });
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export const CollectorPanel: React.FC<CollectorPanelProps> = () => {
  const {
    members,
    collections,
    recordSingleCollection,
    recordBatchCollection,
    selectedDate,
    setSelectedDate,
    userSession,
    offDays,
    finalSubmission,
    toggleOffDay,
    markFinalSubmission,
    getTodayUnpaidMembers,
    isViewingArchive,
    runningYear,
    isOnline,
    pendingOfflineCount,
    isSyncingOffline,
    offlineSyncNotice,
    clearOfflineSyncNotice,
    syncOfflineQueueNow
  } = useSomiti();

  const isCollectorRole = userSession.role === 'collector';
  const todayISO = formatLocalDateISO(new Date());
  const defaultActiveDate = todayISO.startsWith(`${runningYear}-`) ? todayISO : `${runningYear}-01-01`;

  // Allowed Dec 1–9, 2026 catch-up window + today for Collection Man.
  // Any other forgotten past date must be entered by Admin.
  const collectorCatchupDates = useMemo(() => {
    if (runningYear !== '2026') return [];
    const list: string[] = [];
    for (let d = 1; d <= 9; d++) {
      const iso = `2026-12-${String(d).padStart(2, '0')}`;
      if (iso <= todayISO) {
        list.push(iso);
      }
    }
    if (todayISO.startsWith('2026-') && todayISO > '2026-12-09' && !list.includes(todayISO)) {
      list.push(todayISO);
    }
    return list;
  }, [runningYear, todayISO]);

  const isDateAllowedForCollector = (dateStr: string): boolean => {
    if (!dateStr || !dateStr.startsWith(`${runningYear}-`)) return false;
    if (dateStr === defaultActiveDate) return true;
    if (
      runningYear === '2026' &&
      dateStr >= '2026-12-01' &&
      dateStr <= '2026-12-09' &&
      dateStr <= todayISO
    ) {
      return true;
    }
    return false;
  };

  // Ensure selectedDate stays within allowed dates for Collection Man (without overriding Dec 1-9 catch-up selections)
  useEffect(() => {
    if (isCollectorRole && !isViewingArchive && !isDateAllowedForCollector(selectedDate)) {
      setSelectedDate(defaultActiveDate);
    }
  }, [isCollectorRole, isViewingArchive, selectedDate, todayISO, runningYear, defaultActiveDate, setSelectedDate]);

  const workingDate =
    isCollectorRole && !isViewingArchive
      ? isDateAllowedForCollector(selectedDate)
        ? selectedDate
        : defaultActiveDate
      : selectedDate;

  const [searchTerm, setSearchTerm] = useState('');
  const [inputMap, setInputMap] = useState<Record<string, string>>({});

  // Inline feedback states (no window.alert)
  const [lastSubmittedMemberName, setLastSubmittedMemberName] = useState<string | null>(null);
  const [batchSuccessMessage, setBatchSuccessMessage] = useState<string | null>(null);
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [finalSubFeedback, setFinalSubFeedback] = useState<string | null>(null);

  // Off-day modal state (Admin portal view only)
  const [showOffDayModal, setShowOffDayModal] = useState(false);
  const [offDayReason, setOffDayReason] = useState('কালেকশন ম্যান ছুটিতে / আজ কালেকশন বন্ধ');

  // Final submit confirmation modal state (Admin portal view only)
  const [showFinalSubmitModal, setShowFinalSubmitModal] = useState(false);

  // Manual 3-day A4 landscape print sheet view state
  const [showPrintSheet, setShowPrintSheet] = useState(false);

  // AI Photo Scan modal & draft verification states (never auto-submits!)
  const [showAiScanModal, setShowAiScanModal] = useState(false);
  const [aiDayColumn, setAiDayColumn] = useState<'auto' | '1' | '2' | '3'>('auto');
  const [isAiScanning, setIsAiScanning] = useState(false);
  const [aiPreviewUrl, setAiPreviewUrl] = useState<string | null>(null);
  const [aiScanError, setAiScanError] = useState<string | null>(null);
  const [aiScanSummary, setAiScanSummary] = useState<AiScanSummary | null>(null);
  const [aiFilledMap, setAiFilledMap] = useState<Record<string, boolean>>({});
  const [aiLowConfMap, setAiLowConfMap] = useState<Record<string, boolean>>({});

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  const currentOffDay = offDays[workingDate];
  const isOffDay = Boolean(currentOffDay);
  const isFinalSubmittedForDate = finalSubmission?.submittedDate === workingDate;
  const isMonthEndDate = isLastDayOfMonth(workingDate);

  // WhatsApp due SMS modal state
  const [showWhatsAppModal, setShowWhatsAppModal] = useState(false);
  const [whatsAppInitialMode, setWhatsAppInitialMode] = useState<'daily' | 'monthEnd'>('daily');

  // Clear unsubmitted draft amounts whenever switching workingDate so entries never leak across dates
  useEffect(() => {
    setInputMap({});
    setAiScanSummary(null);
    setAiFilledMap({});
    setAiLowConfMap({});
    setBatchSuccessMessage(null);
    setLastSubmittedMemberName(null);
  }, [workingDate]);

  // Quick collection count map across Dec 1-9 for Collector progress indicators
  const submittedCountByDate = useMemo(() => {
    const map: Record<string, number> = {};
    collections.forEach((c) => {
      if (c.collectedAmount > 0) {
        map[c.date] = (map[c.date] || 0) + 1;
      }
    });
    return map;
  }, [collections]);

  // Map of existing collections for workingDate: memberId -> CollectionRecord
  const submittedRecordsMap = useMemo(() => {
    const map: Record<string, (typeof collections)[0]> = {};
    collections.forEach((c) => {
      if (c.date === workingDate && c.collectedAmount > 0) {
        map[c.memberId] = c;
      }
    });
    return map;
  }, [collections, workingDate]);

  const unpaidTodayList = useMemo(() => {
    return getTodayUnpaidMembers(workingDate);
  }, [getTodayUnpaidMembers, workingDate, collections, offDays, members]);

  const showError = (msg: string) => {
    setInlineError(msg);
    setTimeout(() => setInlineError(null), 4000);
  };

  const handleAmountChange = (memberId: string, val: string) => {
    if (isOffDay || isViewingArchive) return;
    // Allow digits only for smooth Android & desktop typing
    const cleaned = val.replace(/[^0-9]/g, '');
    setInputMap((prev) => ({
      ...prev,
      [memberId]: cleaned
    }));
  };

  const handleQuickFillTarget = (memberId: string, target: number) => {
    if (isOffDay || isViewingArchive) return;
    setInputMap((prev) => ({
      ...prev,
      [memberId]: String(target)
    }));
  };

  // 1. SINGLE SUBMISSION
  const handleSingleSubmit = (memberId: string) => {
    if (isViewingArchive) {
      showError('আর্কাইভ (পূর্ববর্তী বছর) মোডে নতুন এন্ট্রি করা যাবে না।');
      return;
    }
    if (isOffDay) {
      showError('আজ কালেকশন বন্ধ (ছুটি) ঘোষণা করা আছে! কোনো টাকা এন্ট্রি করা যাবে না।');
      return;
    }

    const member = members.find((m) => m.id === memberId);
    if (!member) return;
    if (submittedRecordsMap[memberId]) return;

    const rawVal = inputMap[memberId];
    const amount = parseInt(rawVal || '0', 10);

    if (isNaN(amount) || amount <= 0) {
      showError(`অনুগ্রহ করে "${member.nameBn}" এর জমার পরিমাণ সঠিক সংখ্যায় লিখুন।`);
      return;
    }

    const collectorName = userSession.userName || 'Milton Barua Olempic';
    recordSingleCollection(memberId, amount, workingDate, collectorName);

    setInputMap((prev) => {
      const next = { ...prev };
      delete next[memberId];
      return next;
    });

    setLastSubmittedMemberName(`${member.nameBn} (৳${amount.toLocaleString('bn-BD')})`);
    setTimeout(() => {
      setLastSubmittedMemberName(null);
    }, 3000);
  };

  // 2. BATCH SUBMISSION
  const handleBatchSubmit = () => {
    if (isViewingArchive) {
      showError('আর্কাইভ (পূর্ববর্তী বছর) মোডে নতুন এন্ট্রি করা যাবে না।');
      return;
    }
    if (isOffDay) {
      showError('আজ কালেকশন বন্ধ (ছুটি) ঘোষণা করা আছে! কোনো টাকা এন্ট্রি করা যাবে না।');
      return;
    }

    const itemsToSubmit: Array<{ memberId: string; amount: number }> = [];

    members.forEach((member) => {
      if (submittedRecordsMap[member.id]) return;
      const rawVal = inputMap[member.id];
      const amount = parseInt(rawVal || '0', 10);
      if (!isNaN(amount) && amount > 0) {
        itemsToSubmit.push({ memberId: member.id, amount });
      }
    });

    if (itemsToSubmit.length === 0) {
      showError('একসাথে সাবমিট করার জন্য অন্তত একজন সদস্যের টাকার পরিমাণ ঘরে লিখুন।');
      return;
    }

    const collectorName = userSession.userName || 'Milton Barua Olempic';
    recordBatchCollection(itemsToSubmit, workingDate, collectorName);

    const totalBatchSum = itemsToSubmit.reduce((sum, item) => sum + item.amount, 0);

    setInputMap((prev) => {
      const next = { ...prev };
      itemsToSubmit.forEach((item) => {
        delete next[item.memberId];
      });
      return next;
    });

    setBatchSuccessMessage(
      `${toBanglaDigits(itemsToSubmit.length)} জন সদস্যের মোট ৳${totalBatchSum.toLocaleString('bn-BD')} সফলভাবে সাবমিট ও লক করা হয়েছে!`
    );
    setAiScanSummary(null);
    setAiFilledMap({});
    setAiLowConfMap({});
    setTimeout(() => {
      setBatchSuccessMessage(null);
    }, 4500);
  };

  // AI Photo Scan Upload -> Auto-fills draft inputMap ONLY (does NOT submit!)
  const handleAiPhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!isOnline) {
      setAiScanError('AI দিয়ে ছবি পড়তে ইন্টারনেট সংযোগ প্রয়োজন। অনলাইনে এসে আবার চেষ্টা করুন।');
      return;
    }

    setAiScanError(null);
    setIsAiScanning(true);

    try {
      const { base64, mimeType, previewUrl } = await compressImageForScan(file);
      setAiPreviewUrl(previewUrl);

      const response = await fetch('/api/scan-collection-sheet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: base64,
          mimeType,
          dayColumn: aiDayColumn,
          members: members.map((m) => ({
            id: m.id,
            sl: m.sl,
            nameBn: m.nameBn,
            nameEn: m.nameEn,
            dailyTarget: m.dailyTarget,
          })),
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || 'AI সার্ভার থেকে সঠিক উত্তর পাওয়া যায়নি।');
      }

      const entries: Array<{
        memberId: string;
        sl: number;
        nameBn: string;
        amount: number;
        confidence: 'high' | 'medium' | 'low';
      }> = Array.isArray(data?.entries) ? data.entries : [];

      if (entries.length === 0) {
        setAiScanError('ছবিতে কোনো স্পষ্ট টাকার অঙ্ক পাওয়া যায়নি। আলো ভালো রেখে কাছ থেকে পরিষ্কার ছবি তুলে আবার চেষ্টা করুন।');
        setIsAiScanning(false);
        return;
      }

      const newDraftAdditions: Record<string, string> = {};
      const newFilledFlags: Record<string, boolean> = {};
      const newLowConfFlags: Record<string, boolean> = {};
      const matchedIds: string[] = [];
      const lowConfidenceIds: string[] = [];
      let skippedAlreadySubmitted = 0;

      entries.forEach((entry) => {
        if (submittedRecordsMap[entry.memberId]) {
          skippedAlreadySubmitted += 1;
          return;
        }
        newDraftAdditions[entry.memberId] = String(entry.amount);
        newFilledFlags[entry.memberId] = true;
        matchedIds.push(entry.memberId);
        if (entry.confidence === 'low') {
          newLowConfFlags[entry.memberId] = true;
          lowConfidenceIds.push(entry.memberId);
        }
      });

      // Merge into existing unsubmitted draft so multi-page sheets (Page 1 + Page 2) combine smoothly
      setInputMap((prev) => ({ ...prev, ...newDraftAdditions }));
      setAiFilledMap((prev) => ({ ...prev, ...newFilledFlags }));
      setAiLowConfMap((prev) => ({ ...prev, ...newLowConfFlags }));

      setAiScanSummary((prev) => ({
        matchedIds: Array.from(new Set([...(prev?.matchedIds || []), ...matchedIds])),
        lowConfidenceIds: Array.from(new Set([...(prev?.lowConfidenceIds || []), ...lowConfidenceIds])),
        skippedAlreadySubmitted: (prev?.skippedAlreadySubmitted || 0) + skippedAlreadySubmitted,
        sheetTotalWritten:
          typeof data?.sheetTotalWritten === 'number'
            ? data.sheetTotalWritten
            : prev?.sheetTotalWritten ?? null,
        notes: data?.notes || prev?.notes || '',
      }));

      setShowAiScanModal(false);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'অজানা ত্রুটি';
      setAiScanError(msg);
    } finally {
      setIsAiScanning(false);
    }
  };

  const handleClearAiDrafts = () => {
    setInputMap((prev) => {
      const next = { ...prev };
      Object.keys(aiFilledMap).forEach((memberId) => {
        delete next[memberId];
      });
      return next;
    });
    setAiFilledMap({});
    setAiLowConfMap({});
    setAiScanSummary(null);
  };

  // 3. EVENING FINAL SUBMIT (Admin only view)
  const handleConfirmFinalSubmit = () => {
    const collectorName = userSession.userName || 'Milton Barua Olempic';
    const res = markFinalSubmission(workingDate, collectorName);
    setShowFinalSubmitModal(false);
    if (res.success) {
      setFinalSubFeedback(res.message);
      setTimeout(() => setFinalSubFeedback(null), 6000);
    } else {
      showError(res.message);
    }
  };

  // 4. OFF-DAY TOGGLE (Admin only view)
  const handleConfirmOffDay = () => {
    toggleOffDay(workingDate, true, offDayReason);
    setShowOffDayModal(false);
    setInputMap({});
  };

  const submittedCount = useMemo(() => Object.keys(submittedRecordsMap).length, [submittedRecordsMap]);

  const todayCollectedTotal = useMemo(() => {
    return Object.values(submittedRecordsMap).reduce((sum, r) => sum + r.collectedAmount, 0);
  }, [submittedRecordsMap]);

  const draftSum = useMemo(() => {
    return Object.entries(inputMap).reduce((sum, [memberId, val]) => {
      if (submittedRecordsMap[memberId]) return sum;
      const num = parseInt(val || '0', 10);
      return sum + (isNaN(num) || num < 0 ? 0 : num);
    }, 0);
  }, [inputMap, submittedRecordsMap]);

  const draftCount = useMemo(() => {
    return Object.entries(inputMap).filter(([memberId, val]) => {
      if (submittedRecordsMap[memberId]) return false;
      const num = parseInt(val || '0', 10);
      return !isNaN(num) && num > 0;
    }).length;
  }, [inputMap, submittedRecordsMap]);

  const filteredMembers = useMemo(() => {
    if (!searchTerm.trim()) return members;
    const term = searchTerm.toLowerCase();
    return members.filter(
      (m) =>
        m.nameBn.toLowerCase().includes(term) ||
        String(m.sl).includes(term) ||
        m.id.toLowerCase().includes(term)
    );
  }, [members, searchTerm]);

  const nextDayStr = addDaysISO(workingDate, 1);

  if (showPrintSheet) {
    return (
      <ManualCollectionPrintSheet
        onClose={() => setShowPrintSheet(false)}
        initialStartDate={workingDate}
      />
    );
  }

  return (
    <div className="space-y-4 max-w-4xl mx-auto">
      {/* OFFLINE / AUTO-SYNC STATUS BANNERS */}
      {(!isOnline || pendingOfflineCount > 0) && (
        <div
          className={`px-4 py-3 rounded-2xl shadow-md border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs sm:text-sm ${
            !isOnline
              ? 'bg-amber-950 text-amber-100 border-amber-500/60'
              : 'bg-sky-950 text-sky-100 border-sky-400/60'
          }`}
        >
          <div className="flex items-start sm:items-center gap-2.5">
            {!isOnline ? (
              <WifiOff className="w-5 h-5 text-amber-300 shrink-0 mt-0.5 sm:mt-0" />
            ) : (
              <RefreshCw
                className={`w-5 h-5 text-sky-300 shrink-0 ${isSyncingOffline ? 'animate-spin' : ''}`}
              />
            )}
            <div>
              {!isOnline ? (
                <p className="font-bold leading-snug">
                  অফলাইন মোড চালু — এন্ট্রিগুলো ফোনে সুরক্ষিতভাবে সংরক্ষিত হচ্ছে।{' '}
                  <span className="text-amber-300">
                    অনলাইনে আসলেই স্বয়ংক্রিয়ভাবে সিস্টেমে আপডেট হয়ে যাবে।
                  </span>
                  {pendingOfflineCount > 0 && (
                    <span className="ml-1.5 font-black text-white">
                      (অপেক্ষমাণ: {toBanglaDigits(pendingOfflineCount)} টি এন্ট্রি)
                    </span>
                  )}
                </p>
              ) : (
                <p className="font-bold leading-snug">
                  {isSyncingOffline
                    ? `অফলাইনের ${toBanglaDigits(pendingOfflineCount)} টি এন্ট্রি অনলাইন সিস্টেমে আপডেট হচ্ছে...`
                    : `${toBanglaDigits(pendingOfflineCount)} টি অফলাইন এন্ট্রি অনলাইনে সিঙ্ক হওয়ার অপেক্ষায় আছে।`}
                </p>
              )}
            </div>
          </div>

          {isOnline && pendingOfflineCount > 0 && !isSyncingOffline && (
            <button
              type="button"
              onClick={syncOfflineQueueNow}
              className="px-3 py-1.5 bg-sky-600 hover:bg-sky-500 text-white font-black text-xs rounded-xl flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
            >
              <CloudUpload className="w-3.5 h-3.5" />
              <span>এখনই আপডেট করুন</span>
            </button>
          )}
        </div>
      )}

      {offlineSyncNotice && (
        <div className="bg-emerald-900 text-white px-4 py-3 rounded-2xl shadow-lg border border-emerald-400 flex items-center justify-between gap-2 text-xs sm:text-sm font-bold">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-amber-300 shrink-0" />
            <span>{offlineSyncNotice}</span>
          </div>
          <button
            type="button"
            onClick={clearOfflineSyncNotice}
            className="px-2.5 py-1 bg-emerald-800 hover:bg-emerald-700 rounded-lg text-xs shrink-0"
          >
            ঠিক আছে
          </button>
        </div>
      )}

      {/* INLINE ERROR BANNER */}
      {inlineError && (
        <div className="bg-rose-900 text-white px-4 py-3 rounded-xl shadow-lg border border-rose-400 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs sm:text-sm font-bold">
            <XCircle className="w-5 h-5 text-amber-300 shrink-0" />
            <span>{inlineError}</span>
          </div>
          <button
            onClick={() => setInlineError(null)}
            className="text-xs font-bold px-2.5 py-1 bg-rose-800 hover:bg-rose-700 rounded-lg"
          >
            বন্ধ
          </button>
        </div>
      )}

      {/* SINGLE SUBMISSION FEEDBACK BANNER */}
      {lastSubmittedMemberName && (
        <div className="bg-emerald-900 text-white px-4 py-2.5 rounded-xl shadow-lg border border-emerald-400 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-amber-300 shrink-0" />
            <span className="text-xs sm:text-sm font-bold">
              <strong>{lastSubmittedMemberName}</strong> এর কিস্তি সফলভাবে এন্ট্রি ও লক করা হয়েছে।
            </span>
          </div>
          {!isOffDay && unpaidTodayList.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setWhatsAppInitialMode(isMonthEndDate ? 'monthEnd' : 'daily');
                setShowWhatsAppModal(true);
              }}
              className="px-2.5 py-1 bg-emerald-700 hover:bg-emerald-600 text-amber-200 rounded-lg text-[11px] font-black flex items-center gap-1 cursor-pointer"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>বকেয়া WhatsApp ({toBanglaDigits(unpaidTodayList.length)} জন)</span>
            </button>
          )}
        </div>
      )}

      {/* BATCH SUBMISSION SUCCESS BANNER */}
      {batchSuccessMessage && (
        <div className="bg-emerald-950 text-white p-4 rounded-2xl shadow-xl border-2 border-emerald-400 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-emerald-800 rounded-xl text-amber-300 shrink-0">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <h4 className="font-extrabold text-sm sm:text-base text-amber-300">
                একসাথে সাবমিট সম্পন্ন হয়েছে!
              </h4>
              <p className="text-xs text-emerald-100">{batchSuccessMessage}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 self-end sm:self-center">
            {!isOffDay && unpaidTodayList.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setWhatsAppInitialMode(isMonthEndDate ? 'monthEnd' : 'daily');
                  setShowWhatsAppModal(true);
                }}
                className="px-3.5 py-1.5 bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black rounded-lg flex items-center gap-1.5 transition cursor-pointer"
              >
                <MessageCircle className="w-4 h-4" />
                <span>
                  {isMonthEndDate ? 'মাসিক বকেয়া WhatsApp SMS' : `বকেয়া WhatsApp SMS (${toBanglaDigits(unpaidTodayList.length)})`}
                </span>
              </button>
            )}
            <button
              onClick={() => setBatchSuccessMessage(null)}
              className="px-3 py-1.5 bg-emerald-800 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg transition"
            >
              ঠিক আছে
            </button>
          </div>
        </div>
      )}

      {/* FINAL SUBMIT FEEDBACK BANNER */}
      {finalSubFeedback && (
        <div className="bg-teal-950 text-white p-4 rounded-2xl shadow-xl border-2 border-amber-400 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-teal-800 rounded-xl text-amber-300 shrink-0">
              <Sparkles className="w-6 h-6" />
            </div>
            <div>
              <h4 className="font-extrabold text-sm sm:text-base text-amber-300">
                ফাইনাল সাবমিট ও বকেয়া তালিকা প্রকাশিত!
              </h4>
              <p className="text-xs text-teal-100">{finalSubFeedback}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 self-end sm:self-center">
            {!isOffDay && (
              <button
                type="button"
                onClick={() => {
                  setWhatsAppInitialMode(isMonthEndDate ? 'monthEnd' : 'daily');
                  setShowWhatsAppModal(true);
                }}
                className="px-3.5 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black rounded-lg flex items-center gap-1.5 transition cursor-pointer"
              >
                <MessageCircle className="w-4 h-4" />
                <span>{isMonthEndDate ? 'মাসিক তারিখসহ WhatsApp পাঠান' : 'বকেয়া WhatsApp পাঠান'}</span>
              </button>
            )}
            <button
              onClick={() => setFinalSubFeedback(null)}
              className="px-3 py-1.5 bg-teal-800 hover:bg-teal-700 text-white text-xs font-bold rounded-lg transition shrink-0"
            >
              ঠিক আছে
            </button>
          </div>
        </div>
      )}

      {/* STICKY TOP ACTION & STATS HEADER */}
      <div className="sticky top-14 sm:top-[72px] z-30 bg-slate-900/95 backdrop-blur-md text-white p-3 sm:p-4 rounded-2xl shadow-xl border border-slate-700 space-y-2.5 sm:space-y-3">
        <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 sm:gap-3">
          {/* Date Display (Dec 1-9 + Today selectable for Collector; Any Date + Prev/Next for Admin) */}
          <div className="flex flex-wrap items-center gap-2 justify-start min-w-0">
            {isCollectorRole ? (
              <>
                <div className="flex items-center gap-1.5 bg-slate-800 px-2.5 py-1.5 rounded-xl border border-emerald-500/40">
                  <Calendar className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="text-[11px] sm:text-xs text-slate-300 font-bold">তারিখ:</span>
                  <input
                    type="date"
                    value={workingDate}
                    min={collectorCatchupDates.length > 0 ? collectorCatchupDates[0] : defaultActiveDate}
                    max={defaultActiveDate}
                    disabled={isViewingArchive}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (!val) return;
                      if (isDateAllowedForCollector(val)) {
                        setSelectedDate(val);
                      } else {
                        showError('কালেকশন ম্যান শুধুমাত্র ০১–০৯ ডিসেম্বর ২০২৬ ও আজকের তারিখ এন্ট্রি করতে পারবেন। পরবর্তী ভুলে যাওয়া দিনের হিসাব এডমিন প্যানেল থেকে এন্ট্রি করতে হবে।');
                      }
                    }}
                    className="bg-transparent text-emerald-300 text-xs sm:text-sm font-black focus:outline-none cursor-pointer"
                  />
                </div>
                <div className="text-xs sm:text-sm font-black text-emerald-300 bg-slate-800/80 px-2.5 py-1.5 rounded-xl border border-slate-700 whitespace-nowrap">
                  {formatBanglaDateWithDay(workingDate)}
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center gap-1 bg-slate-800 px-1.5 py-1 rounded-xl border border-slate-700">
                  <button
                    type="button"
                    disabled={isViewingArchive}
                    onClick={() => setSelectedDate(addDaysISO(workingDate, -1))}
                    title="আগের দিন (ভুলে যাওয়া দিনের হিসাব)"
                    className="p-1.5 hover:bg-slate-700 text-slate-200 rounded-lg transition cursor-pointer disabled:opacity-40"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <div className="flex items-center gap-1.5 px-1.5">
                    <Calendar className="w-4 h-4 text-emerald-400 shrink-0" />
                    <input
                      type="date"
                      value={workingDate}
                      disabled={isViewingArchive}
                      onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
                      className="bg-transparent text-white text-xs sm:text-sm font-bold focus:outline-none cursor-pointer"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={isViewingArchive}
                    onClick={() => setSelectedDate(addDaysISO(workingDate, 1))}
                    title="পরের দিন"
                    className="p-1.5 hover:bg-slate-700 text-slate-200 rounded-lg transition cursor-pointer disabled:opacity-40"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                {workingDate !== defaultActiveDate && !isViewingArchive && (
                  <button
                    type="button"
                    onClick={() => setSelectedDate(defaultActiveDate)}
                    className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black rounded-xl transition cursor-pointer"
                  >
                    আজ ({toBanglaDigits(defaultActiveDate.slice(8, 10))})
                  </button>
                )}

                <div className="text-xs text-emerald-300 font-bold bg-slate-800/80 px-2.5 py-1.5 rounded-xl border border-slate-700">
                  {formatBanglaDateWithDay(workingDate)}
                </div>
              </>
            )}
          </div>

          {/* Today's Total Summary */}
          <div className="flex items-center gap-2 shrink-0 ml-auto">
            <div className="bg-slate-950 px-3 sm:px-3.5 py-1.5 rounded-xl border border-emerald-500/30 text-right">
              <span className="text-[10px] text-slate-400 uppercase tracking-wider block font-bold">
                {workingDate === todayISO ? 'আজকের মোট আদায়' : 'নির্বাচিত দিনের আদায়'}
              </span>
              <span className="text-base sm:text-xl font-black text-emerald-400 tabular-nums">
                ৳{todayCollectedTotal.toLocaleString('bn-BD')}
              </span>
            </div>

            <div className="bg-slate-950 px-2.5 sm:px-3 py-1.5 rounded-xl border border-slate-800 text-center">
              <span className="text-[10px] text-slate-400 uppercase tracking-wider block font-bold">
                আদায় স্ট্যাটাস
              </span>
              <span className="text-xs sm:text-sm font-extrabold text-amber-300 tabular-nums">
                {toBanglaDigits(submittedCount)} / {toBanglaDigits(members.length)} জন
              </span>
            </div>
          </div>
        </div>

        {/* DEC 01–09 QUICK-SELECT DATE STRIP FOR COLLECTION MAN */}
        {isCollectorRole && !isViewingArchive && collectorCatchupDates.length > 0 && (
          <div className="pt-2 border-t border-slate-800 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-300">
              <span className="font-bold text-amber-300">
                ডিসেম্বর ২০২৬ (০১–০৯ তারিখ পর্যন্ত বকেয়া ও আজকের এন্ট্রি):
              </span>
              <span className="text-slate-400 hidden sm:inline">
                পরবর্তীতে আগের কোনো দিনের হিসাব ভুলে বাদ পড়লে এডমিন প্যানেল থেকে এন্ট্রি করা যাবে
              </span>
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {collectorCatchupDates.map((d) => {
                const isSelected = d === workingDate;
                const isToday = d === todayISO;
                const dayNum = parseInt(d.slice(8, 10), 10);
                const count = submittedCountByDate[d] || 0;
                const dayOff = Boolean(offDays[d]);
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setSelectedDate(d)}
                    className={`min-h-[38px] px-2.5 py-1 rounded-xl border text-left transition shrink-0 cursor-pointer flex items-center gap-1.5 ${
                      isSelected
                        ? 'bg-emerald-600 border-emerald-400 text-white shadow-sm'
                        : dayOff
                        ? 'bg-rose-950/70 border-rose-700/60 text-rose-200 hover:bg-rose-900/80'
                        : count >= members.length && members.length > 0
                        ? 'bg-slate-800/90 border-emerald-600/40 text-emerald-200 hover:bg-slate-800'
                        : 'bg-slate-800/70 border-slate-700 text-slate-200 hover:bg-slate-700'
                    }`}
                  >
                    <span className="text-xs font-black whitespace-nowrap">
                      {toBanglaDigits(dayNum)} ডিসে{isToday ? ' (আজ)' : ''}
                    </span>
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md tabular-nums ${
                        isSelected
                          ? 'bg-slate-950/40 text-amber-200'
                          : dayOff
                          ? 'bg-rose-900 text-rose-100'
                          : 'bg-slate-950/70 text-slate-300'
                      }`}
                    >
                      {dayOff ? 'ছুটি' : `${toBanglaDigits(count)}/${toBanglaDigits(members.length)}`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* ADMIN BACKDATED ENTRY HELPER NOTE */}
        {!isCollectorRole && !isViewingArchive && workingDate < defaultActiveDate && (
          <div className="pt-2 border-t border-slate-800 flex items-center justify-between gap-2 text-xs text-amber-200 bg-amber-950/40 px-3 py-1.5 rounded-xl border border-amber-500/30">
            <span className="font-bold">
              পূর্ববর্তী তারিখ ({formatBanglaDateWithDay(workingDate)}) নির্বাচিত — ভুলে বাদ পড়া দিনের হিসাব এখান থেকে সরাসরি এন্ট্রি বা সাবমিট করা যাবে।
            </span>
          </div>
        )}

        {/* OFF-DAY & EVENING FINAL SUBMIT CONTROL ROW (ADMIN PORTAL VIEW ONLY — HIDDEN FOR COLLECTION MAN) */}
        {!isCollectorRole && !isViewingArchive && (
          <div className="pt-2.5 border-t border-slate-800 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
            {isOffDay ? (
              <div className="flex items-center justify-between gap-2 bg-rose-950/80 border border-rose-500/60 px-3 py-2 rounded-xl flex-1">
                <div className="flex items-center gap-2 text-xs text-rose-200 font-bold">
                  <CalendarOff className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>আজ কালেকশন বন্ধ (ছুটি): {currentOffDay.reason}</span>
                </div>
                <button
                  type="button"
                  onClick={() => toggleOffDay(workingDate, false)}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold rounded-lg flex items-center gap-1 shrink-0 transition"
                >
                  <PlayCircle className="w-3.5 h-3.5" />
                  <span>ছুটি বাতিল করে চালু করুন</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setShowOffDayModal(true)}
                className="px-3.5 py-2 bg-rose-950/70 hover:bg-rose-900 border border-rose-500/50 text-rose-200 text-xs font-extrabold rounded-xl flex items-center justify-center gap-1.5 transition"
              >
                <CalendarOff className="w-4 h-4 text-rose-400" />
                <span>আজ কালেকশন বন্ধ / ছুটি ঘোষণা করুন</span>
              </button>
            )}

            {!isOffDay && (
              <div className="flex items-center gap-2">
                {isFinalSubmittedForDate && (
                  <span className="text-[11px] bg-emerald-950 text-emerald-300 border border-emerald-500/40 px-2.5 py-1.5 rounded-xl font-bold">
                    ✅ ফাইনাল সাবমিট সম্পন্ন ({toBanglaDigits(unpaidTodayList.length)} জন বকেয়া প্রকাশিত)
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setShowFinalSubmitModal(true)}
                  className="px-4 py-2 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 text-xs sm:text-sm font-black rounded-xl shadow-md flex items-center justify-center gap-1.5 transition active:scale-95 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>
                    {isFinalSubmittedForDate
                      ? 'বকেয়া তালিকা পুনরায় আপডেট (ফাইনাল সাবমিট)'
                      : 'সন্ধ্যার ফাইনাল সাবমিট (বকেয়া তালিকা প্রকাশ)'}
                  </span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Batch Submission Bar (Visible when there are draft amounts entered and not Off-Day) */}
        {!isOffDay && !isViewingArchive && draftCount > 0 && (
          <div className="pt-2 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-2 bg-emerald-950/60 p-2.5 rounded-xl border border-emerald-500/40">
            <div className="text-xs text-emerald-200">
              ⚡ আপনি নতুন <strong>{toBanglaDigits(draftCount)}</strong> জন সদস্যের টাকা লিখেছেন (মোট:{' '}
              <strong>৳{draftSum.toLocaleString('bn-BD')}</strong>)।
            </div>
            <button
              onClick={handleBatchSubmit}
              className="w-full sm:w-auto px-5 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs sm:text-sm font-black rounded-xl shadow-md transition active:scale-95 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>একসাথে সকল এন্ট্রি সাবমিট করুন (৳{draftSum.toLocaleString('bn-BD')})</span>
            </button>
          </div>
        )}
      </div>

      {/* PROMINENT OFF-DAY NOTICE BLOCK WHEN CLOSED */}
      {isOffDay && (
        <div className="bg-rose-50 border-2 border-rose-300 rounded-2xl p-6 text-center space-y-2 shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-rose-100 text-rose-700 flex items-center justify-center mx-auto border border-rose-200">
            <CalendarOff className="w-6 h-6" />
          </div>
          <h3 className="text-lg font-black text-rose-950">
            আজ ({formatBanglaDateWithDay(workingDate)}) কালেকশন বন্ধ (ছুটি)
          </h3>
          <p className="text-xs sm:text-sm font-bold text-rose-800">
            কারণ: {currentOffDay.reason}
          </p>
          <p className="text-xs text-slate-600 max-w-lg mx-auto">
            ছুটির দিনে কোনো সদস্যের টাকা এন্ট্রি করা যাবে না এবং আজকের দিনটি কোনো সদস্যের বকেয়া হিসেবেও গণ্য হবে না।
          </p>
        </div>
      )}

      {/* QUICK SEARCH, 3-DAY PRINT SHEET & AI PHOTO SCAN ACTIONS */}
      <div className="flex flex-col gap-2.5">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="ক্রমিক নং বা নাম দিয়ে খুঁজুন..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full min-h-[44px] pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-base sm:text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500 shadow-2xs"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isOffDay && (
              <button
                type="button"
                onClick={() => {
                  setWhatsAppInitialMode(isMonthEndDate ? 'monthEnd' : 'daily');
                  setShowWhatsAppModal(true);
                }}
                className="flex-1 sm:flex-initial min-h-[42px] px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-black flex items-center justify-center gap-1.5 shadow-sm cursor-pointer touch-manipulation transition active:scale-95"
              >
                <MessageCircle className="w-4 h-4 text-amber-300 shrink-0" />
                <span>
                  {isMonthEndDate
                    ? 'মাসিক বকেয়া WhatsApp SMS'
                    : `WhatsApp বকেয়া SMS (${toBanglaDigits(unpaidTodayList.length)})`}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowPrintSheet(true)}
              className="flex-1 sm:flex-initial min-h-[42px] px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-2xs cursor-pointer touch-manipulation transition"
            >
              <Printer className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>৩ দিনের শিট প্রিন্ট (A4)</span>
            </button>

            {!isOffDay && !isViewingArchive && (
              <button
                type="button"
                onClick={() => {
                  setAiScanError(null);
                  setShowAiScanModal(true);
                }}
                className="flex-1 sm:flex-initial min-h-[42px] px-3.5 py-2 bg-gradient-to-r from-indigo-700 to-violet-700 hover:from-indigo-800 hover:to-violet-800 text-white rounded-xl text-xs font-black flex items-center justify-center gap-1.5 shadow-sm cursor-pointer touch-manipulation transition active:scale-95"
              >
                <Camera className="w-4 h-4 text-amber-300 shrink-0" />
                <span>ছবি তুলে এন্ট্রি (AI)</span>
              </button>
            )}
          </div>
        </div>

        <div className="text-[11px] text-slate-500">
          টার্গেট টাকার (যেমন ৳৩০০) উপর ট্যাপ করলেই ঘরে টাকা স্বয়ংক্রিয়ভাবে বসে যাবে, অথবা কাগজের শিটের ছবি তুলে AI দিয়ে বসাতে পারবেন।
        </div>
      </div>

      {/* AI SCAN REVIEW & TOTAL AMOUNT VERIFICATION BANNER (NEVER AUTO-SUBMITS) */}
      {aiScanSummary && !isOffDay && !isViewingArchive && (
        <div className="bg-gradient-to-br from-indigo-950 via-slate-900 to-violet-950 text-white p-4 rounded-2xl border-2 border-indigo-400 shadow-lg space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-indigo-800/80 pb-2.5">
            <div className="flex items-center gap-2">
              <div className="p-2 bg-indigo-800 rounded-xl text-amber-300 shrink-0">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-black text-sm sm:text-base text-amber-300">
                  AI ছবি স্ক্যান সম্পন্ন — সাবমিট করার আগে মোট হিসাব যাচাই করুন
                </h4>
                <p className="text-[11px] text-indigo-200">
                  নিরাপত্তার জন্য অটো-সাবমিট করা হয়নি। নিচে যেকোনো সদস্যের টাকা প্রয়োজনে পরিবর্তন করে মোট টাকা মিললে তারপর সাবমিট করুন।
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleClearAiDrafts}
              className="self-start sm:self-center px-3 py-1.5 bg-rose-950/90 hover:bg-rose-900 border border-rose-500/60 text-rose-200 text-xs font-bold rounded-xl flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>AI এন্ট্রি মুছুন</span>
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="bg-slate-950/70 border border-indigo-700/60 p-2.5 rounded-xl">
              <span className="text-[10px] text-indigo-300 block font-bold">বসানো হয়েছে</span>
              <span className="text-base font-black text-white tabular-nums">
                {toBanglaDigits(draftCount)} জন সদস্য
              </span>
              {aiScanSummary.skippedAlreadySubmitted > 0 && (
                <span className="text-[10px] text-slate-400 block">
                  (পূর্বে জমা থাকায় {toBanglaDigits(aiScanSummary.skippedAlreadySubmitted)} জন বাদ)
                </span>
              )}
            </div>

            <div className="bg-slate-950/70 border border-emerald-500/50 p-2.5 rounded-xl">
              <span className="text-[10px] text-emerald-300 block font-bold">সিস্টেমে বর্তমান মোট</span>
              <span className="text-lg font-black text-emerald-400 tabular-nums">
                ৳{draftSum.toLocaleString('bn-BD')}
              </span>
            </div>

            {aiScanSummary.sheetTotalWritten !== null && (
              <div
                className={`col-span-2 sm:col-span-1 p-2.5 rounded-xl border ${
                  draftSum === aiScanSummary.sheetTotalWritten
                    ? 'bg-emerald-950/70 border-emerald-400'
                    : 'bg-amber-950/80 border-amber-400'
                }`}
              >
                <span className="text-[10px] text-slate-300 block font-bold">শিটে লেখা মোট</span>
                <span className="text-base font-black text-amber-300 tabular-nums">
                  ৳{aiScanSummary.sheetTotalWritten.toLocaleString('bn-BD')}
                </span>
                <span className="text-[10px] font-extrabold block mt-0.5">
                  {draftSum === aiScanSummary.sheetTotalWritten
                    ? '✅ মোট টাকা হুবহু মিলেছে'
                    : `⚠️ পার্থক্য: ৳${Math.abs(draftSum - aiScanSummary.sheetTotalWritten).toLocaleString('bn-BD')}`}
                </span>
              </div>
            )}
          </div>

          {aiScanSummary.lowConfidenceIds.length > 0 && (
            <div className="p-2.5 bg-amber-950/80 border border-amber-400/70 rounded-xl flex items-start gap-2 text-xs text-amber-100">
              <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
              <div>
                <span className="font-black text-amber-300">অস্পষ্ট লেখা — এই ক্রমিকগুলো একটু দেখে নিন: </span>
                <span className="font-bold">
                  {aiScanSummary.lowConfidenceIds
                    .map((id) => {
                      const m = members.find((mem) => mem.id === id);
                      return m ? `#${m.sl} (${m.nameBn})` : null;
                    })
                    .filter(Boolean)
                    .join(', ')}
                </span>
              </div>
            </div>
          )}

          {aiScanSummary.notes && (
            <p className="text-[11px] text-indigo-200 italic">নোট: {aiScanSummary.notes}</p>
          )}

          {draftCount > 0 && (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={handleBatchSubmit}
                className="px-5 py-2.5 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-black text-xs sm:text-sm rounded-xl shadow-md flex items-center justify-center gap-1.5 cursor-pointer transition active:scale-95"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>সব ঠিক আছে — এখনই সাবমিট করুন (৳{draftSum.toLocaleString('bn-BD')})</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* STRICT 3-COLUMN TABLE: 1. ক্রঃ | 2. সদস্যের নাম | 3. জমার টাকা (দোকানের তথ্য ছাড়া) */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="bg-emerald-900 text-white px-2.5 sm:px-4 py-3 flex items-center justify-between text-xs sm:text-sm font-black uppercase tracking-wider">
          <div className="w-8 sm:w-14 text-center shrink-0">ক্রঃ</div>
          <div className="flex-1 px-1.5 sm:px-4">সদস্যের নাম</div>
          <div className="w-auto sm:w-72 text-right pr-1 shrink-0">জমার টাকা ও সাবমিট</div>
        </div>

        <div className="divide-y divide-slate-100 font-sans">
          {filteredMembers.map((member) => {
            const existingRecord = submittedRecordsMap[member.id];
            const isSubmitted = Boolean(existingRecord);
            const draftAmount = inputMap[member.id] || '';
            const canEditRow = !isOffDay && !isSubmitted && !isViewingArchive;

            return (
              <div
                key={member.id}
                className={`flex items-center justify-between px-2 sm:px-4 py-2.5 sm:py-3 gap-1.5 transition ${
                  isOffDay
                    ? 'bg-slate-50/70 opacity-75'
                    : isSubmitted
                    ? 'bg-emerald-50/50'
                    : draftAmount
                    ? 'bg-amber-50/40'
                    : 'hover:bg-slate-50'
                }`}
              >
                {/* COLUMN 1: ক্রঃ */}
                <div className="w-8 sm:w-14 text-center shrink-0">
                  <span
                    className={`inline-flex items-center justify-center w-7 h-7 sm:w-8 sm:h-8 rounded-lg font-mono font-extrabold text-xs sm:text-sm tabular-nums ${
                      isSubmitted
                        ? 'bg-emerald-200 text-emerald-950 border border-emerald-300'
                        : 'bg-slate-100 text-slate-700 border border-slate-200'
                    }`}
                  >
                    {member.sl}
                  </span>
                </div>

                {/* COLUMN 2: সদস্যের নাম (NO SHOP DETAILS) + Tappable Target for Mobile/Android */}
                <div className="flex-1 px-1 sm:px-4 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-extrabold text-[13px] sm:text-base text-slate-900 truncate leading-tight">
                      {member.nameBn}
                    </span>
                    {!isSubmitted && aiLowConfMap[member.id] && (
                      <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 text-[9px] font-black shrink-0">
                        যাচাই করুন
                      </span>
                    )}
                    {!isSubmitted && aiFilledMap[member.id] && !aiLowConfMap[member.id] && (
                      <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 border border-indigo-200 text-[9px] font-black shrink-0">
                        AI
                      </span>
                    )}
                    {isSubmitted && (
                      <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-bold text-emerald-800 bg-emerald-100 px-1.5 py-0.5 rounded shrink-0">
                        <Check className="w-3 h-3 text-emerald-700" />
                        আদায়কৃত
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex items-center gap-1">
                    {canEditRow ? (
                      <button
                        type="button"
                        onClick={() => handleQuickFillTarget(member.id, member.dailyTarget)}
                        className="inline-flex items-center gap-1 text-[11px] text-emerald-800 bg-emerald-50 hover:bg-emerald-100 active:bg-emerald-200 border border-emerald-200 px-2 py-0.5 rounded-md font-bold cursor-pointer touch-manipulation transition"
                        title="ক্লিক করলে টার্গেট টাকা বসে যাবে"
                      >
                        <span className="text-slate-500 font-medium">টার্গেট:</span>
                        <span className="font-black tabular-nums">৳{member.dailyTarget}</span>
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-400">
                        টার্গেট: <strong className="text-slate-600 tabular-nums">৳{member.dailyTarget}</strong>
                      </span>
                    )}
                  </div>
                </div>

                {/* COLUMN 3: জমার টাকা ও সাবমিট */}
                <div className="w-auto sm:w-72 shrink-0 flex items-center justify-end">
                  {isOffDay ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-rose-100 text-rose-800 border border-rose-200 text-xs font-extrabold">
                      <CalendarOff className="w-3.5 h-3.5" />
                      <span>ছুটি / বন্ধ</span>
                    </span>
                  ) : isSubmitted ? (
                    <div className="flex items-center justify-end gap-1.5">
                      <div className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-xl bg-emerald-100 border border-emerald-300 text-emerald-950 font-black text-xs sm:text-base shadow-2xs tabular-nums">
                        <Lock className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                        <span>৳{existingRecord.collectedAmount.toLocaleString('bn-BD')}</span>
                        <span className="hidden sm:inline text-[10px] font-bold text-emerald-800 bg-emerald-200/80 px-1.5 py-0.5 rounded">
                          ফিক্সড
                        </span>
                      </div>
                    </div>
                  ) : isViewingArchive ? (
                    <span className="text-xs font-bold text-slate-400">এন্ট্রি নেই</span>
                  ) : (
                    <div className="flex items-center gap-1 sm:gap-1.5 justify-end">
                      {/* Quick-fill Target Chip: Always visible on Android/Mobile & Desktop */}
                      <button
                        type="button"
                        onClick={() => handleQuickFillTarget(member.id, member.dailyTarget)}
                        className="inline-flex items-center justify-center px-2 sm:px-2.5 min-h-[40px] text-xs font-black text-emerald-900 bg-emerald-50 hover:bg-emerald-100 active:bg-emerald-200 border border-emerald-300 rounded-xl transition cursor-pointer touch-manipulation shrink-0 tabular-nums"
                        title="ক্লিক করলে নির্ধারিত টার্গেট টাকা বসে যাবে"
                      >
                        ৳{member.dailyTarget}
                      </button>

                      <div className="relative w-[68px] sm:w-28">
                        <span className="absolute inset-y-0 left-0 pl-1.5 sm:pl-2 flex items-center text-slate-400 font-bold text-xs pointer-events-none">
                          ৳
                        </span>
                        <input
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          value={draftAmount}
                          onChange={(e) => handleAmountChange(member.id, e.target.value)}
                          placeholder={`${member.dailyTarget}`}
                          className={`w-full min-h-[40px] pl-4 sm:pl-5 pr-1.5 py-1.5 border rounded-xl text-base sm:text-base font-black text-right tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500 transition ${
                            draftAmount
                              ? 'border-emerald-500 bg-emerald-50/60 text-emerald-950'
                              : 'border-slate-300 bg-white text-slate-700'
                          }`}
                        />
                      </div>

                      <button
                        type="button"
                        onClick={() => handleSingleSubmit(member.id)}
                        disabled={!draftAmount || Number(draftAmount) <= 0}
                        className={`min-h-[40px] min-w-[40px] px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-black flex items-center justify-center gap-1 transition active:scale-95 cursor-pointer touch-manipulation shrink-0 ${
                          draftAmount && Number(draftAmount) > 0
                            ? 'bg-emerald-700 hover:bg-emerald-800 text-white shadow-xs'
                            : 'bg-slate-100 text-slate-400 cursor-not-allowed border border-slate-200'
                        }`}
                        title="এই সদস্যের টাকা এককভাবে জমা দিন"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">জমা</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {filteredMembers.length === 0 && (
            <div className="p-12 text-center text-slate-500 space-y-2">
              <AlertCircle className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="font-extrabold text-sm text-slate-800">কোনো সদস্য পাওয়া যায়নি</p>
              <p className="text-xs text-slate-500">
                অনুগ্রহ করে নাম বা ক্রমিক নম্বর সঠিক রয়েছে কিনা পরীক্ষা করুন।
              </p>
            </div>
          )}
        </div>

        {/* BOTTOM SUMMARY & BATCH SUBMIT BAR */}
        {filteredMembers.length > 0 && (
          <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="text-xs text-slate-600 font-semibold space-y-0.5">
              <div>
                তারিখ: <strong>{formatBanglaDateWithDay(workingDate)}</strong> | মোট আদায়:{' '}
                <strong className="text-emerald-800 text-sm">
                  ৳{todayCollectedTotal.toLocaleString('bn-BD')}
                </strong>
              </div>
              {!isOffDay && !isViewingArchive && draftCount > 0 && (
                <div className="text-amber-700 font-bold text-[11px]">
                  * বর্তমানে {toBanglaDigits(draftCount)} জনের ঘরে টাকা লেখা আছে (মোট ৳
                  {draftSum.toLocaleString('bn-BD')}) যা এখনও সাবমিট করা হয়নি।
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
              {!isOffDay && !isViewingArchive && draftCount > 0 && (
                <button
                  onClick={handleBatchSubmit}
                  className="w-full sm:w-auto px-5 py-2.5 bg-gradient-to-r from-emerald-700 to-teal-700 hover:from-emerald-800 hover:to-teal-800 text-white font-black text-xs sm:text-sm rounded-xl shadow-md transition active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  <span>
                    বাকি {toBanglaDigits(draftCount)} জনের এন্ট্রি একসাথে সাবমিট (৳
                    {draftSum.toLocaleString('bn-BD')})
                  </span>
                </button>
              )}

              {!isCollectorRole && !isOffDay && !isViewingArchive && (
                <button
                  onClick={() => setShowFinalSubmitModal(true)}
                  className="w-full sm:w-auto px-5 py-2.5 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black text-xs sm:text-sm rounded-xl shadow-md transition active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>ফাইনাল সাবমিট (বকেয়া তালিকা প্রকাশ)</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* MODAL: MARK OFF-DAY / HOLIDAY (Admin view only) */}
      {!isCollectorRole && showOffDayModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-rose-200 space-y-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-rose-100 text-rose-700 rounded-xl">
                <CalendarOff className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-black text-base text-slate-900">আজ কালেকশন বন্ধ (ছুটি) ঘোষণা</h3>
                <p className="text-xs text-slate-500">{formatBanglaDateWithDay(workingDate)}</p>
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <label className="block font-bold text-slate-700">ছুটি / বন্ধ থাকার কারণ লিখুন:</label>
              <input
                type="text"
                value={offDayReason}
                onChange={(e) => setOffDayReason(e.target.value)}
                placeholder="যেমন: কালেকশন ম্যান ছুটিতে / শুক্রবার / ঈদ ছুটি"
                className="w-full p-2.5 border border-slate-300 rounded-xl font-semibold focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
              <div className="flex flex-wrap gap-1.5 pt-1">
                {[
                  'কালেকশন ম্যান ছুটিতে',
                  'সাপ্তাহিক ছুটি (শুক্রবার)',
                  'সরকারি / ধর্মীয় ছুটি',
                  'বাজার বন্ধ থাকায় কালেকশন অফ'
                ].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setOffDayReason(preset)}
                    className="px-2.5 py-1 bg-slate-100 hover:bg-rose-100 text-slate-700 hover:text-rose-900 rounded-lg text-[11px] font-bold border border-slate-200"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-900 font-semibold">
              * ছুটি ঘোষণা করলে এই দিনে কোনো কালেকশন এন্ট্রি হবে না এবং কোনো সদস্যের বকেয়া হিসেবেও দিনটি গণনা হবে না।
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowOffDayModal(false)}
                className="px-4 py-2 border border-slate-300 rounded-xl text-xs font-bold text-slate-600"
              >
                বাতিল
              </button>
              <button
                type="button"
                onClick={handleConfirmOffDay}
                className="px-5 py-2 bg-rose-700 hover:bg-rose-800 text-white rounded-xl text-xs font-black shadow-sm"
              >
                ছুটি / বন্ধ নিশ্চিত করুন
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CONFIRM EVENING FINAL SUBMIT (Admin view only) */}
      {!isCollectorRole && showFinalSubmitModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-amber-300 space-y-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-amber-100 text-amber-700 rounded-xl">
                <Sparkles className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-black text-base text-slate-900">সন্ধ্যার ফাইনাল সাবমিট নিশ্চিতকরণ</h3>
                <p className="text-xs text-slate-500">{formatBanglaDateWithDay(workingDate)}</p>
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500 font-semibold">কালেকশনের তারিখ ও বার:</span>
                <span className="font-black text-slate-900">{formatBanglaDateWithDay(workingDate)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 font-semibold">মোট আদায়কৃত সদস্য:</span>
                <span className="font-black text-emerald-800">
                  {toBanglaDigits(submittedCount)} জন (৳{todayCollectedTotal.toLocaleString('bn-BD')})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 font-semibold">আজকের বকেয়া সদস্য:</span>
                <span className="font-black text-rose-700">
                  {toBanglaDigits(unpaidTodayList.length)} জন
                </span>
              </div>
              <div className="flex justify-between pt-1.5 border-t border-slate-200">
                <span className="text-slate-500 font-semibold">মূল পেজে প্রদর্শিত থাকবে:</span>
                <span className="font-black text-teal-800">
                  {formatBanglaDateWithDay(nextDayStr)} বিকাল ৫:০০ টা পর্যন্ত
                </span>
              </div>
            </div>

            {draftCount > 0 && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-[11px] text-rose-800 font-bold">
                ⚠️ সতর্কতা: এখনও {toBanglaDigits(draftCount)} জন সদস্যের ঘরে টাকা লেখা আছে যা "জমা/সাবমিট" করা হয়নি। ফাইনাল সাবমিটের আগে চাইলে সেগুলো সাবমিট করে নিতে পারেন।
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowFinalSubmitModal(false)}
                className="px-4 py-2 border border-slate-300 rounded-xl text-xs font-bold text-slate-600"
              >
                ফিরে যান
              </button>
              <button
                type="button"
                onClick={handleConfirmFinalSubmit}
                className="px-5 py-2 bg-gradient-to-r from-emerald-700 to-teal-700 hover:from-emerald-800 hover:to-teal-800 text-white rounded-xl text-xs font-black shadow-sm"
              >
                ফাইনাল সাবমিট ও প্রকাশ করুন
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: AI PHOTO SCAN FOR MANUAL COLLECTION SHEET */}
      {showAiScanModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-slate-950/75 backdrop-blur-xs">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl max-w-md w-full p-5 sm:p-6 shadow-2xl border border-indigo-200 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-indigo-100 text-indigo-700 rounded-xl shrink-0">
                  <Camera className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-sm sm:text-base text-slate-900">
                    কাগজের শিটের ছবি তুলে এন্ট্রি (AI)
                  </h3>
                  <p className="text-[11px] text-slate-500 font-semibold">
                    ক্রমিক নং ও নাম অনুযায়ী টাকা ঘরে বসবে — সাবমিট হবে না
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isAiScanning}
                onClick={() => setShowAiScanModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Day Column Selector */}
            <div className="space-y-1.5">
              <label className="block text-xs font-extrabold text-slate-700">
                ছবিতে ৩ দিনের শিটের কোন কলামটি পড়তে চান?
              </label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { key: 'auto' as const, label: 'স্বয়ংক্রিয় / ১ দিনের ছবি' },
                  { key: '1' as const, label: '১ম দিন (বাম পাশ)' },
                  { key: '2' as const, label: '২য় দিন (মাঝখানের)' },
                  { key: '3' as const, label: '৩য় দিন (ডান পাশ)' },
                ].map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    disabled={isAiScanning}
                    onClick={() => setAiDayColumn(opt.key)}
                    className={`min-h-[40px] px-3 py-2 rounded-xl text-xs font-extrabold border text-left transition cursor-pointer ${
                      aiDayColumn === opt.key
                        ? 'bg-indigo-700 text-white border-indigo-700 shadow-xs'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {aiPreviewUrl && (
              <div className="rounded-2xl border border-slate-200 overflow-hidden bg-slate-50 max-h-40 flex items-center justify-center">
                <img
                  src={aiPreviewUrl}
                  alt="আপলোডকৃত শিট"
                  className="max-h-40 w-auto object-contain"
                />
              </div>
            )}

            {aiScanError && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs font-bold text-rose-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{aiScanError}</span>
              </div>
            )}

            {isAiScanning ? (
              <div className="p-5 bg-indigo-50 border border-indigo-200 rounded-2xl text-center space-y-2">
                <Loader2 className="w-8 h-8 text-indigo-700 animate-spin mx-auto" />
                <p className="text-sm font-black text-indigo-950">
                  AI কাগজের শিটের লেখা পড়ছে...
                </p>
                <p className="text-[11px] text-indigo-700 font-semibold">
                  ক্রমিক নম্বর ও নাম মিলিয়ে টাকার ঘরে বসানো হচ্ছে। অনুগ্রহ করে কয়েক সেকেন্ড অপেক্ষা করুন।
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleAiPhotoSelected}
                  className="hidden"
                />
                <input
                  ref={galleryInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleAiPhotoSelected}
                  className="hidden"
                />

                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="min-h-[48px] px-4 py-3 bg-gradient-to-r from-indigo-700 to-violet-700 hover:from-indigo-800 hover:to-violet-800 text-white font-black text-xs sm:text-sm rounded-2xl shadow-md flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition"
                >
                  <Camera className="w-4 h-4 text-amber-300" />
                  <span>ক্যামেরা দিয়ে ছবি তুলুন</span>
                </button>

                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  className="min-h-[48px] px-4 py-3 bg-slate-100 hover:bg-slate-200 text-slate-900 border border-slate-300 font-black text-xs sm:text-sm rounded-2xl flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition"
                >
                  <ImagePlus className="w-4 h-4 text-indigo-700" />
                  <span>গ্যালারি থেকে ছবি দিন</span>
                </button>
              </div>
            )}

            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-950 font-semibold leading-relaxed">
              <strong>বিঃদ্রঃ</strong> ২ পৃষ্ঠার শিট হলে প্রথমে ১ম পৃষ্ঠার ছবি দিন, এরপর আবার ২য় পৃষ্ঠার ছবি আপলোড করলে সব একসাথে যোগ হয়ে যাবে। শেষে মোট টাকা যাচাই করে নিজেই <strong>সাবমিট</strong> বাটনে চাপ দেবেন।
            </div>
          </div>
        </div>
      )}
      {showWhatsAppModal && (
        <WhatsAppDuesModal
          targetDate={workingDate}
          initialMode={whatsAppInitialMode}
          onClose={() => setShowWhatsAppModal(false)}
        />
      )}
    </div>
  );
};
