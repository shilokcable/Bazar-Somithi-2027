export interface TransliterateMemberRequest {
  id: string;
  rawName: string;
  shopName?: string;
}

export interface TransliteratedMemberResult {
  id: string;
  nameBn: string;
  shopNameBn: string;
}

export function hasLatinLetters(text?: string | null): boolean {
  return /[A-Za-z]/.test(text || '');
}

export function needsBengaliConversion(member: {
  nameBn?: string | null;
  shopNameBn?: string | null;
}): boolean {
  const bn = (member.nameBn || '').trim();
  const shop = (member.shopNameBn || '').trim();
  return !bn || hasLatinLetters(bn) || hasLatinLetters(shop);
}

export async function transliterateMembersToBengaliAI(
  items: TransliterateMemberRequest[]
): Promise<TransliteratedMemberResult[]> {
  const cleaned = items
    .map((item) => ({
      id: item.id.trim(),
      rawName: item.rawName.trim(),
      shopName: (item.shopName || item.rawName).trim(),
    }))
    .filter((item) => item.id && item.rawName);

  if (cleaned.length === 0) {
    return [];
  }

  const CHUNK_SIZE = 60;
  const allResults: TransliteratedMemberResult[] = [];

  for (let i = 0; i < cleaned.length; i += CHUNK_SIZE) {
    const batch = cleaned.slice(i, i + CHUNK_SIZE);
    const response = await fetch('/api/transliterate-members-bn', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ items: batch }),
    });

    const data = (await response.json().catch(() => ({}))) as {
      results?: TransliteratedMemberResult[];
      error?: string;
    };

    if (!response.ok) {
      throw new Error(
        data?.error || 'AI দিয়ে নাম বাংলায় রূপান্তর করা যায়নি। কিছুক্ষণ পর আবার চেষ্টা করুন।'
      );
    }

    if (Array.isArray(data?.results)) {
      allResults.push(...data.results);
    }
  }

  return allResults;
}
