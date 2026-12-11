import { CollectionRecord, Member } from '../types';

const BN_TO_EN_DIGITS: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9'
};

export function toEnglishDigitsStr(input: string): string {
  return String(input || '').replace(/[০-৯]/g, (ch) => BN_TO_EN_DIGITS[ch] ?? ch);
}

const HONORIFIC_PREFIXES = new Set([
  'md',
  'mohammad',
  'mohammed',
  'muhammad',
  'muhammed',
  'haji',
  'alhaj',
  'alhaz',
  'sk',
  'sheikh',
  'mr',
  'mrs',
  'ms',
  'মোঃ',
  'মোহাম্মদ',
  'মুহাম্মদ',
  'হাজী',
  'আলহাজ্ব',
  'শেখ',
  'জনাব'
]);

export function normalizeNameKey(raw: string): string {
  const base = toEnglishDigitsStr(raw)
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ')
    .replace(/[^a-z0-9\u0980-\u09ff]+/g, ' ')
    .trim();

  if (!base) return '';
  const parts = base.split(/\s+/).filter(Boolean);
  while (parts.length > 1 && HONORIFIC_PREFIXES.has(parts[0])) {
    parts.shift();
  }
  return parts.join(' ').trim();
}

export function phoneticNameKey(raw: string): string {
  const norm = normalizeNameKey(raw);
  if (!norm) return '';

  return norm
    .replace(/ph/g, 'f')
    .replace(/sh/g, 's')
    .replace(/zh/g, 'j')
    .replace(/z/g, 'j')
    .replace(/kh/g, 'k')
    .replace(/gh/g, 'g')
    .replace(/bh/g, 'b')
    .replace(/dh/g, 'd')
    .replace(/th/g, 't')
    .replace(/ch/g, 'c')
    .replace(/ee/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/ou/g, 'o')
    .replace(/aa/g, 'a')
    .replace(/w/g, 'o')
    .replace(/([a-z])\1+/g, '$1')
    .replace(/h\b/g, '')
    .replace(/[শষ]/g, 'স')
    .replace(/য/g, 'জ')
    .replace(/ণ/g, 'ন')
    .replace(/ী/g, 'ি')
    .replace(/ূ/g, 'ু')
    .replace(/[ঃং]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const BIDIRECTIONAL_ALIAS_GROUPS: string[][] = [
  ['amir khan', 'আমির খান'],
  ['iqbal master', 'ইকবাল মাস্টার'],
  ['hannan', 'abdul hannan', 'হান্নান', 'আবদুল হান্নান'],
  ['wahidul alam', 'ohidul alam', 'ওহিদুল আলম'],
  ['gupon turi', 'gupon', 'swapan turi', 'স্বপন তুরী', 'গুপন তুরী'],
  ['nejam uddin', 'nezam', 'নেজাম', 'নেজাম উদ্দীন'],
  ['nayom uddin', 'nayom', 'nazim uddin', 'নাজিম উদ্দীন', 'নয়ম উদ্দীন'],
  ['osman', 'ওসমান'],
  ['lokman', 'লোকমান'],
  ['molla nasir', 'মোল্লা নাছির', 'মোল্লা নাসির'],
  ['jamal', 'জামাল'],
  ['sufon barua', 'supon barua', 'সুপন বড়ুয়া'],
  ['elias', 'kazi elias', 'কাজী ইলিয়াছ'],
  ['rased', 'rashed', 'রাশেদ'],
  ['mukarom', 'mokaram', 'mokaram baltu', 'মোকারম', 'মোকারম (বাল্টু)'],
  ['ramjan saw', 'ramzan sawdagar', 'রমজান সওঃ'],
  ['jahangir riks', 'jahangir alam', 'জাহাঙ্গীর আলম'],
  ['jishan', 'zisan', 'জিসান'],
  ['mujib', 'মুজিব'],
  ['kamal', 'কামাল'],
  ['solaiman taluk', 'solaiman tang', 'সোলায়মান তাং'],
  ['musa', 'musha', 'musa contractor', 'মুছা কন্ট্রাক্টার'],
  ['enam saw', 'enam sawdagar', 'এনাম সওঃ'],
  ['rupon sen', 'rupan sen', 'রূপন সেন'],
  ['sekandar', 'iskandar', 'সেকান্দর'],
  ['rafiq', 'rafiq mechanic', 'রফিক মেকানিক']
];

const ALIAS_KEY_TO_GROUP_IDX = new Map<string, number>();
BIDIRECTIONAL_ALIAS_GROUPS.forEach((group, idx) => {
  group.forEach((alias) => {
    const k1 = normalizeNameKey(alias);
    const k2 = phoneticNameKey(alias);
    if (k1) ALIAS_KEY_TO_GROUP_IDX.set(k1, idx);
    if (k2) ALIAS_KEY_TO_GROUP_IDX.set(k2, idx);
  });
});

function getAliasGroupIndex(raw: string): number {
  const k1 = normalizeNameKey(raw);
  if (k1 && ALIAS_KEY_TO_GROUP_IDX.has(k1)) return ALIAS_KEY_TO_GROUP_IDX.get(k1)!;
  const k2 = phoneticNameKey(raw);
  if (k2 && ALIAS_KEY_TO_GROUP_IDX.has(k2)) return ALIAS_KEY_TO_GROUP_IDX.get(k2)!;
  return -1;
}

export function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

function getMemberNameKeys(m: Member) {
  return {
    enNorm: normalizeNameKey(m.nameEn || ''),
    bnNorm: normalizeNameKey(m.nameBn || ''),
    enPhonetic: phoneticNameKey(m.nameEn || ''),
    bnPhonetic: phoneticNameKey(m.nameBn || ''),
    enGroup: getAliasGroupIndex(m.nameEn || ''),
    bnGroup: getAliasGroupIndex(m.nameBn || '')
  };
}

export function areMemberNamesSimilar(nameA: string, nameB: string): boolean {
  const nA = normalizeNameKey(nameA);
  const nB = normalizeNameKey(nameB);
  if (!nA || !nB) return false;
  if (nA === nB) return true;

  const pA = phoneticNameKey(nameA);
  const pB = phoneticNameKey(nameB);
  if (pA && pB && pA === pB) return true;

  const gA = getAliasGroupIndex(nameA);
  const gB = getAliasGroupIndex(nameB);
  if (gA !== -1 && gA === gB) return true;

  const compactA = pA.replace(/\s+/g, '');
  const compactB = pB.replace(/\s+/g, '');
  if (compactA && compactB && compactA === compactB) return true;

  if (Math.min(compactA.length, compactB.length) >= 4) {
    if (compactA.startsWith(compactB) || compactB.startsWith(compactA)) return true;
    if (levenshteinDistance(compactA, compactB) <= 2) return true;
  }

  return false;
}

export function findBestMemberMatch(
  sheetName: string,
  members: Member[],
  sheetSl?: number,
  excludeMemberIds?: Set<string>
): { member: Member | null; confidence: 'exact' | 'alias' | 'none' } {
  const norm = normalizeNameKey(sheetName);
  if (!norm) return { member: null, confidence: 'none' };

  const candidates = excludeMemberIds
    ? members.filter((m) => !excludeMemberIds.has(m.id))
    : members;
  if (candidates.length === 0) return { member: null, confidence: 'none' };

  const pickWithSlPreference = (list: Member[]): Member => {
    if (sheetSl && sheetSl > 0) {
      const slMatch = list.find((m) => m.sl === sheetSl);
      if (slMatch) return slMatch;
    }
    return list[0];
  };

  // 1. Exact normalized match
  const exactMatches = candidates.filter((m) => {
    const enNorm = normalizeNameKey(m.nameEn || '');
    const bnNorm = normalizeNameKey(m.nameBn || '');
    return norm === enNorm || norm === bnNorm;
  });
  if (exactMatches.length > 0) {
    return { member: pickWithSlPreference(exactMatches), confidence: 'exact' };
  }

  // 2. Exact phonetic key match (e.g., Rased <-> Rashed, Jishan <-> Zisan)
  const sheetPhonetic = phoneticNameKey(sheetName);
  if (sheetPhonetic) {
    const phoneticMatches = candidates.filter((m) => {
      const k = getMemberNameKeys(m);
      return (
        sheetPhonetic === k.enPhonetic ||
        sheetPhonetic === k.bnPhonetic ||
        sheetPhonetic.replace(/\s+/g, '') === k.enPhonetic.replace(/\s+/g, '') ||
        sheetPhonetic.replace(/\s+/g, '') === k.bnPhonetic.replace(/\s+/g, '')
      );
    });
    if (phoneticMatches.length > 0) {
      return { member: pickWithSlPreference(phoneticMatches), confidence: 'alias' };
    }
  }

  // 3. Bidirectional alias group match (including English <-> Bangla pairs)
  const sheetGroup = getAliasGroupIndex(sheetName);
  if (sheetGroup !== -1) {
    const aliasMatches = candidates.filter((m) => {
      const k = getMemberNameKeys(m);
      return k.enGroup === sheetGroup || k.bnGroup === sheetGroup;
    });
    if (aliasMatches.length > 0) {
      return { member: pickWithSlPreference(aliasMatches), confidence: 'alias' };
    }
  }

  // 4. Same SL + fuzzy / edit-distance / shared-token match (handles typos across months)
  if (sheetSl && sheetSl > 0) {
    const slMember = candidates.find((m) => m.sl === sheetSl);
    if (slMember) {
      if (
        areMemberNamesSimilar(sheetName, slMember.nameEn || '') ||
        areMemberNamesSimilar(sheetName, slMember.nameBn || '')
      ) {
        return { member: slMember, confidence: 'alias' };
      }
      const normTokens = norm.split(' ').filter((t) => t.length >= 3);
      const targetNorm = `${normalizeNameKey(slMember.nameEn || '')} ${normalizeNameKey(slMember.nameBn || '')}`;
      const targetTokens = targetNorm.split(' ').filter((t) => t.length >= 3);
      const anyShared = normTokens.some((nt) =>
        targetTokens.some((tt) => tt === nt || tt.startsWith(nt) || nt.startsWith(tt))
      );
      if (anyShared) {
        return { member: slMember, confidence: 'alias' };
      }
    }
  }

  // 5. General multi-token overlap match
  const normTokens = norm.split(' ').filter((t) => t.length >= 3);
  if (normTokens.length > 0) {
    const scored: Array<{ member: Member; score: number }> = [];
    for (const m of candidates) {
      const targetNorm = `${normalizeNameKey(m.nameEn || '')} ${normalizeNameKey(m.nameBn || '')}`;
      const targetTokens = targetNorm.split(' ').filter((t) => t.length >= 3);
      let hits = 0;
      normTokens.forEach((nt) => {
        if (targetTokens.some((tt) => tt === nt || (nt.length >= 4 && tt.includes(nt)))) {
          hits++;
        }
      });
      const ratio = hits / Math.max(normTokens.length, 1);
      if (hits > 0 && ratio >= 0.6) {
        const slBonus = sheetSl && m.sl === sheetSl ? 0.25 : 0;
        scored.push({ member: m, score: ratio + slBonus });
      }
    }
    if (scored.length > 0) {
      scored.sort((a, b) => b.score - a.score);
      return { member: scored[0].member, confidence: 'alias' };
    }
  }

  return { member: null, confidence: 'none' };
}

export interface DuplicateMemberPair {
  primary: Member;
  duplicate: Member;
  reason: string;
  primaryCollectionCount: number;
  duplicateCollectionCount: number;
  primaryTotalAmount: number;
  duplicateTotalAmount: number;
}

export function detectDuplicateMemberPairs(
  members: Member[],
  collections: CollectionRecord[]
): DuplicateMemberPair[] {
  if (!members || members.length < 2) return [];

  const statsMap = new Map<string, { count: number; total: number }>();
  collections.forEach((c) => {
    if (c.collectedAmount <= 0) return;
    const prev = statsMap.get(c.memberId) || { count: 0, total: 0 };
    statsMap.set(c.memberId, {
      count: prev.count + 1,
      total: prev.total + c.collectedAmount
    });
  });

  const sorted = [...members].sort((a, b) => a.sl - b.sl || a.id.localeCompare(b.id));
  const claimedDuplicateIds = new Set<string>();
  const pairs: DuplicateMemberPair[] = [];

  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i];
    if (claimedDuplicateIds.has(a.id)) continue;

    for (let j = i + 1; j < sorted.length; j++) {
      const b = sorted[j];
      if (claimedDuplicateIds.has(b.id)) continue;

      const aEn = normalizeNameKey(a.nameEn || '');
      const aBn = normalizeNameKey(a.nameBn || '');
      const bEn = normalizeNameKey(b.nameEn || '');
      const bBn = normalizeNameKey(b.nameBn || '');

      const aPh = phoneticNameKey(a.nameEn || a.nameBn || '');
      const bPh = phoneticNameKey(b.nameEn || b.nameBn || '');

      const exactSameName =
        (aEn && bEn && aEn === bEn) ||
        (aBn && bBn && aBn === bBn) ||
        (aEn && bBn && aEn === bBn) ||
        (aBn && bEn && aBn === bEn);

      const sameAliasGroup =
        (getAliasGroupIndex(a.nameEn || '') !== -1 &&
          getAliasGroupIndex(a.nameEn || '') === getAliasGroupIndex(b.nameEn || '')) ||
        (getAliasGroupIndex(a.nameBn || '') !== -1 &&
          getAliasGroupIndex(a.nameBn || '') === getAliasGroupIndex(b.nameBn || '')) ||
        (getAliasGroupIndex(a.nameEn || '') !== -1 &&
          getAliasGroupIndex(a.nameEn || '') === getAliasGroupIndex(b.nameBn || '')) ||
        (getAliasGroupIndex(a.nameBn || '') !== -1 &&
          getAliasGroupIndex(a.nameBn || '') === getAliasGroupIndex(b.nameEn || ''));

      const samePhonetic = Boolean(aPh && bPh && aPh === bPh);

      const sameSl = a.sl > 0 && a.sl === b.sl;
      const sameSlSimilarName =
        sameSl &&
        (areMemberNamesSimilar(a.nameEn || a.nameBn, b.nameEn || b.nameBn) ||
          areMemberNamesSimilar(a.nameBn || a.nameEn, b.nameBn || b.nameEn));

      let reason = '';
      if (exactSameName) {
        reason = sameSl ? 'একই ক্রমিক ও একই নাম ২ বার আছে' : 'একই নাম ২ বার আছে';
      } else if (sameAliasGroup || samePhonetic) {
        reason = 'বানানের সামান্য পার্থক্যে একই সদস্য ২ বার';
      } else if (sameSlSimilarName) {
        reason = `একই ক্রমিক (#${a.sl}) ও অনুরূপ নাম`;
      }

      if (!reason) continue;

      const statA = statsMap.get(a.id) || { count: 0, total: 0 };
      const statB = statsMap.get(b.id) || { count: 0, total: 0 };

      // Keep whichever has more collections (tie-breaker: lower sl / earlier id)
      const keepA =
        statA.count > statB.count ||
        (statA.count === statB.count && (statA.total >= statB.total || a.sl <= b.sl));

      const primary = keepA ? a : b;
      const duplicate = keepA ? b : a;
      const pStat = keepA ? statA : statB;
      const dStat = keepA ? statB : statA;

      claimedDuplicateIds.add(duplicate.id);
      pairs.push({
        primary,
        duplicate,
        reason,
        primaryCollectionCount: pStat.count,
        duplicateCollectionCount: dStat.count,
        primaryTotalAmount: pStat.total,
        duplicateTotalAmount: dStat.total
      });
    }
  }

  return pairs;
}
