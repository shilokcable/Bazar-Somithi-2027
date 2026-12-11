import { Member, CollectionRecord, LoanRecord } from '../types';
import {
  normalizeNameKey,
  phoneticNameKey,
  areMemberNamesSimilar
} from './memberDedupe';

/**
 * Formats a positive member number/serial into a 2-digit zero-padded ID:
 * 1 -> "01", 2 -> "02", ..., 11 -> "11", 12 -> "12", 100 -> "100".
 */
export function formatMemberId(num: number): string {
  const safeNum = Number.isFinite(num) && num >= 1 ? Math.round(num) : 1;
  return String(safeNum).padStart(2, '0');
}

/**
 * Checks whether an ID already matches the standard 2+ digit numeric member ID format ("01", "02", ..., "11", "12").
 */
export function isStandardMemberId(id: string | undefined | null): boolean {
  return /^\d{2,}$/.test(String(id || '').trim());
}

/**
 * Picks the next available 2-digit zero-padded member ID ("01", "02", ..., "11", "12").
 * Prefers preferredSl if valid and unused; otherwise increments past existing IDs/SLs.
 */
export function getNextAvailableMemberId(
  existingMembers: Member[],
  preferredSl?: number
): string {
  const usedIds = new Set(existingMembers.map((m) => String(m.id || '').trim()));

  if (preferredSl !== undefined && Number.isFinite(preferredSl) && preferredSl >= 1) {
    const preferredCandidate = formatMemberId(preferredSl);
    if (!usedIds.has(preferredCandidate)) {
      return preferredCandidate;
    }
  }

  let maxNum = 0;
  existingMembers.forEach((m) => {
    if (Number.isFinite(m.sl) && m.sl > maxNum) {
      maxNum = m.sl;
    }
    const trimmedId = String(m.id || '').trim();
    if (/^\d+$/.test(trimmedId)) {
      const parsed = parseInt(trimmedId, 10);
      if (parsed > maxNum) maxNum = parsed;
    }
  });

  let nextNum = maxNum + 1;
  while (usedIds.has(formatMemberId(nextNum))) {
    nextNum += 1;
  }
  return formatMemberId(nextNum);
}

function hasLatin(str: string | undefined): boolean {
  return /[a-zA-Z]/.test(String(str || ''));
}

function isGenericShop(shop: string | undefined): boolean {
  const s = String(shop || '').trim();
  return !s || s === 'শিলক বাজার ব্যবসা' || s === 'ব্যবসা' || s === '-';
}

function isHighConfidenceDuplicatePair(a: Member, b: Member): boolean {
  const aEn = normalizeNameKey(a.nameEn || '');
  const aBn = normalizeNameKey(a.nameBn || '');
  const bEn = normalizeNameKey(b.nameEn || '');
  const bBn = normalizeNameKey(b.nameBn || '');

  const isPlaceholderA = /^সদস্য[\s-]?\d+$/.test((a.nameBn || '').trim());
  const isPlaceholderB = /^সদস্য[\s-]?\d+$/.test((b.nameBn || '').trim());

  const exactSameName =
    (!isPlaceholderA && !isPlaceholderB && aBn && bBn && aBn === bBn) ||
    (aEn && bEn && aEn === bEn) ||
    (aEn && bBn && aEn === bBn) ||
    (aBn && bEn && aBn === bEn);

  if (exactSameName) return true;

  const sameSl = Number(a.sl) > 0 && Number(a.sl) === Number(b.sl);
  if (!sameSl) return false;

  const aPh = phoneticNameKey(a.nameEn || a.nameBn || '');
  const bPh = phoneticNameKey(b.nameEn || b.nameBn || '');
  if (aPh && bPh && aPh === bPh) return true;

  return (
    areMemberNamesSimilar(a.nameEn || a.nameBn, b.nameEn || b.nameBn) ||
    areMemberNamesSimilar(a.nameBn || a.nameEn, b.nameBn || b.nameEn)
  );
}

function numericMemberIdScore(m: Member): number {
  const idStr = String(m.id || '').trim();
  const isStd = isStandardMemberId(idStr);
  const numVal = isStd ? parseInt(idStr, 10) : 999999;
  const matchesSl = isStd && Number(m.sl) > 0 && formatMemberId(m.sl) === idStr ? 0 : 10000;
  return (isStd ? 0 : 1000000) + matchesSl + numVal;
}

export interface DedupeExactResult {
  hasChanges: boolean;
  members: Member[];
  collections: CollectionRecord[];
  loans: LoanRecord[];
  idMap: Record<string, string>;
  memberIdsToDelete: string[];
  changedMembers: Member[];
  changedCollections: CollectionRecord[];
  collectionIdsToDelete: string[];
  changedLoans: LoanRecord[];
}

/**
 * Safely merges duplicate member records created during serial/ID migration or sheet imports
 * (e.g. "01" and "109"/"SB-101" referring to the exact same person/SL), while keeping
 * every collection date and loan intact on the canonical low ID ("01", "02", ...).
 */
export function dedupeExactDuplicateMembers(
  members: Member[],
  collections: CollectionRecord[],
  loans: LoanRecord[]
): DedupeExactResult {
  if (members.length < 2) {
    return {
      hasChanges: false,
      members,
      collections,
      loans,
      idMap: {},
      memberIdsToDelete: [],
      changedMembers: [],
      changedCollections: [],
      collectionIdsToDelete: [],
      changedLoans: []
    };
  }

  // Sort canonical standard IDs (01, 02...) first so overflow IDs (109, SB-101...) merge into them
  const sorted = [...members].sort(
    (a, b) =>
      numericMemberIdScore(a) - numericMemberIdScore(b) ||
      (a.sl || 0) - (b.sl || 0) ||
      String(a.id).localeCompare(String(b.id))
  );

  const idMap: Record<string, string> = {};
  const keptMembers: Member[] = [];
  const memberIdsToDelete: string[] = [];
  const changedMembersMap = new Map<string, Member>();

  for (const candidate of sorted) {
    const matchIdx = keptMembers.findIndex((existing) =>
      isHighConfidenceDuplicatePair(existing, candidate)
    );

    if (matchIdx === -1) {
      keptMembers.push(candidate);
      idMap[candidate.id] = candidate.id;
      continue;
    }

    const primary = keptMembers[matchIdx];
    idMap[candidate.id] = primary.id;
    if (candidate.id !== primary.id) {
      memberIdsToDelete.push(candidate.id);
    }

    // Merge richer metadata onto primary without losing Bengali names, phone, PIN, or shop
    const betterNameBn =
      primary.nameBn && !hasLatin(primary.nameBn)
        ? primary.nameBn
        : candidate.nameBn && !hasLatin(candidate.nameBn)
        ? candidate.nameBn
        : primary.nameBn || candidate.nameBn;
    const betterNameEn = primary.nameEn || candidate.nameEn;
    const betterShop = !isGenericShop(primary.shopNameBn)
      ? primary.shopNameBn
      : !isGenericShop(candidate.shopNameBn)
      ? candidate.shopNameBn
      : primary.shopNameBn || candidate.shopNameBn;
    const betterPhone = primary.phone || candidate.phone;
    const betterPin =
      primary.pin && primary.pin !== '1234'
        ? primary.pin
        : candidate.pin || primary.pin || '1234';
    const betterSl =
      Number(primary.sl) > 0 && Number(candidate.sl) > 0
        ? Math.min(Number(primary.sl), Number(candidate.sl))
        : Number(primary.sl) || Number(candidate.sl) || 1;
    const betterTarget = Number(primary.dailyTarget) > 0 ? primary.dailyTarget : candidate.dailyTarget;

    if (
      betterNameBn !== primary.nameBn ||
      betterNameEn !== primary.nameEn ||
      betterShop !== primary.shopNameBn ||
      betterPhone !== primary.phone ||
      betterPin !== primary.pin ||
      betterSl !== primary.sl ||
      betterTarget !== primary.dailyTarget
    ) {
      const mergedPrimary: Member = {
        ...primary,
        sl: betterSl,
        nameBn: betterNameBn,
        nameEn: betterNameEn,
        shopNameBn: betterShop,
        phone: betterPhone,
        pin: betterPin,
        dailyTarget: betterTarget
      };
      keptMembers[matchIdx] = mergedPrimary;
      changedMembersMap.set(mergedPrimary.id, mergedPrimary);
    }
  }

  if (memberIdsToDelete.length === 0) {
    return {
      hasChanges: false,
      members,
      collections,
      loans,
      idMap: {},
      memberIdsToDelete: [],
      changedMembers: [],
      changedCollections: [],
      collectionIdsToDelete: [],
      changedLoans: []
    };
  }

  const finalMembers = [...keptMembers].sort(
    (a, b) => (a.sl || 0) - (b.sl || 0) || numericMemberIdScore(a) - numericMemberIdScore(b)
  );
  const memberLookup = new Map(finalMembers.map((m) => [m.id, m]));

  // Re-map and deduplicate collections by (memberId, date)
  const dedupedColsMap = new Map<string, CollectionRecord>();
  const changedColsMap = new Map<string, CollectionRecord>();
  const collectionIdsToDelete: string[] = [];

  collections.forEach((col) => {
    const resolvedId = idMap[col.memberId] || col.memberId;
    const mem = memberLookup.get(resolvedId);
    const updatedCol: CollectionRecord =
      resolvedId !== col.memberId ||
      (mem && (col.memberNameBn !== mem.nameBn || col.shopNameBn !== mem.shopNameBn))
        ? {
            ...col,
            memberId: resolvedId,
            memberNameBn: mem?.nameBn || col.memberNameBn,
            shopNameBn: mem?.shopNameBn || col.shopNameBn,
            targetAmount: mem?.dailyTarget || col.targetAmount
          }
        : col;

    const pairKey = `${resolvedId}__${updatedCol.date}`;
    const existing = dedupedColsMap.get(pairKey);

    if (!existing) {
      dedupedColsMap.set(pairKey, updatedCol);
      if (updatedCol !== col) {
        changedColsMap.set(updatedCol.id, updatedCol);
      }
    } else if (Number(updatedCol.collectedAmount) > Number(existing.collectedAmount)) {
      if (existing.id !== updatedCol.id) {
        collectionIdsToDelete.push(existing.id);
        changedColsMap.delete(existing.id);
      }
      dedupedColsMap.set(pairKey, updatedCol);
      changedColsMap.set(updatedCol.id, updatedCol);
    } else if (updatedCol.id !== existing.id) {
      collectionIdsToDelete.push(updatedCol.id);
    }
  });

  const changedLoans: LoanRecord[] = [];
  const finalLoans = loans.map((loan) => {
    const resolvedId = idMap[loan.memberId] || loan.memberId;
    const mem = memberLookup.get(resolvedId);
    if (resolvedId !== loan.memberId) {
      const updated: LoanRecord = {
        ...loan,
        memberId: resolvedId,
        memberNameBn: mem?.nameBn || loan.memberNameBn
      };
      changedLoans.push(updated);
      return updated;
    }
    return loan;
  });

  return {
    hasChanges: true,
    members: finalMembers,
    collections: Array.from(dedupedColsMap.values()),
    loans: finalLoans,
    idMap,
    memberIdsToDelete,
    changedMembers: Array.from(changedMembersMap.values()),
    changedCollections: Array.from(changedColsMap.values()),
    collectionIdsToDelete,
    changedLoans
  };
}

export interface NormalizedMemberIdResult {
  hasChanges: boolean;
  members: Member[];
  collections: CollectionRecord[];
  loans: LoanRecord[];
  idMap: Record<string, string>;
  oldMemberIdsToDelete: string[];
  collectionIdsToDelete: string[];
  changedMembers: Member[];
  changedCollections: CollectionRecord[];
  changedLoans: LoanRecord[];
}

/**
 * Migrates legacy member IDs (e.g. "SB-101", "SB-2026-101", "1") into clean
 * zero-padded 2-digit IDs ("01", "02", "03", ..., "11", "12") while keeping all
 * collection and loan references synchronized and deduplicating exact duplicates first.
 */
export function normalizeDatasetMemberIds(
  members: Member[],
  collections: CollectionRecord[],
  loans: LoanRecord[]
): NormalizedMemberIdResult {
  if (members.length === 0) {
    return {
      hasChanges: false,
      members,
      collections,
      loans,
      idMap: {},
      oldMemberIdsToDelete: [],
      collectionIdsToDelete: [],
      changedMembers: [],
      changedCollections: [],
      changedLoans: []
    };
  }

  // First merge exact/SL-matching duplicates so they don't get renumbered to 109..216
  const deduped = dedupeExactDuplicateMembers(members, collections, loans);
  const workingMembers = deduped.members;
  const workingCollections = deduped.collections;
  const workingLoans = deduped.loans;

  const seenIds = new Set<string>();
  let needsNormalization = false;
  for (const m of workingMembers) {
    const id = String(m.id || '').trim();
    if (!isStandardMemberId(id) || seenIds.has(id)) {
      needsNormalization = true;
      break;
    }
    seenIds.add(id);
  }

  if (!needsNormalization) {
    return {
      hasChanges: deduped.hasChanges,
      members: workingMembers,
      collections: workingCollections,
      loans: workingLoans,
      idMap: deduped.idMap,
      oldMemberIdsToDelete: deduped.memberIdsToDelete,
      collectionIdsToDelete: deduped.collectionIdsToDelete,
      changedMembers: deduped.changedMembers,
      changedCollections: deduped.changedCollections,
      changedLoans: deduped.changedLoans
    };
  }

  const sorted = [...workingMembers].sort(
    (a, b) => (a.sl || 0) - (b.sl || 0) || String(a.id).localeCompare(String(b.id))
  );

  const usedNewIds = new Set<string>();
  const idMap: Record<string, string> = { ...deduped.idMap };
  const changedMembersMap = new Map<string, Member>(deduped.changedMembers.map((m) => [m.id, m]));

  // First pass: preserve valid standard IDs that match unique numbers
  const assignedByIndex = new Map<number, string>();
  sorted.forEach((m, idx) => {
    const curId = String(m.id || '').trim();
    if (isStandardMemberId(curId) && !usedNewIds.has(curId)) {
      usedNewIds.add(curId);
      assignedByIndex.set(idx, curId);
    }
  });

  // Second pass: assign 01, 02, 03... based on SL (or next available positive int)
  let seqCursor = 1;
  const nextMembers = sorted.map((m, idx) => {
    const existingAssigned = assignedByIndex.get(idx);
    let newId = existingAssigned;

    if (!newId) {
      if (Number.isFinite(m.sl) && m.sl >= 1) {
        const slCandidate = formatMemberId(m.sl);
        if (!usedNewIds.has(slCandidate)) {
          newId = slCandidate;
        }
      }
      if (!newId) {
        while (usedNewIds.has(formatMemberId(seqCursor))) {
          seqCursor += 1;
        }
        newId = formatMemberId(seqCursor);
        seqCursor += 1;
      }
      usedNewIds.add(newId);
    }

    const oldId = String(m.id || '').trim();
    if (oldId) {
      idMap[oldId] = newId;
    }

    if (oldId !== newId) {
      const updated: Member = { ...m, id: newId };
      changedMembersMap.delete(oldId);
      changedMembersMap.set(updated.id, updated);
      return updated;
    }
    return m;
  });

  const deleteSet = new Set<string>(deduped.memberIdsToDelete);
  Object.keys(idMap).forEach((oldId) => {
    if (idMap[oldId] !== oldId && !usedNewIds.has(oldId)) {
      deleteSet.add(oldId);
    }
  });
  const oldMemberIdsToDelete = Array.from(deleteSet);

  const changedColsMap = new Map<string, CollectionRecord>(
    deduped.changedCollections.map((c) => [c.id, c])
  );
  const nextCollections = workingCollections.map((c) => {
    const mappedId = idMap[c.memberId];
    if (mappedId && mappedId !== c.memberId) {
      const updated = { ...c, memberId: mappedId };
      changedColsMap.set(updated.id, updated);
      return updated;
    }
    return c;
  });

  const changedLoansMap = new Map<string, LoanRecord>(deduped.changedLoans.map((l) => [l.id, l]));
  const nextLoans = workingLoans.map((l) => {
    const mappedId = idMap[l.memberId];
    if (mappedId && mappedId !== l.memberId) {
      const updated = { ...l, memberId: mappedId };
      changedLoansMap.set(updated.id, updated);
      return updated;
    }
    return l;
  });

  return {
    hasChanges:
      deduped.hasChanges ||
      changedMembersMap.size > 0 ||
      changedColsMap.size > 0 ||
      changedLoansMap.size > 0,
    members: nextMembers,
    collections: nextCollections,
    loans: nextLoans,
    idMap,
    oldMemberIdsToDelete,
    collectionIdsToDelete: deduped.collectionIdsToDelete,
    changedMembers: Array.from(changedMembersMap.values()),
    changedCollections: Array.from(changedColsMap.values()),
    changedLoans: Array.from(changedLoansMap.values())
  };
}
