import 'dotenv/config';
import express from 'express';
import path from 'path';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '18mb' }));

interface MemberRef {
  id: string;
  sl: number;
  nameBn: string;
  nameEn?: string;
  dailyTarget: number;
}

interface ScanSheetRequestBody {
  imageBase64?: string;
  mimeType?: string;
  dayColumn?: 'auto' | '1' | '2' | '3';
  members?: MemberRef[];
}

function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function normalizeBanglaDigits(str: string): string {
  const map: Record<string, string> = {
    '০': '0',
    '১': '1',
    '২': '2',
    '৩': '3',
    '৪': '4',
    '৫': '5',
    '৬': '6',
    '৭': '7',
    '৮': '8',
    '৯': '9',
  };
  return str.replace(/[০-৯]/g, (d) => map[d] ?? d);
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.post('/api/scan-collection-sheet', async (req, res) => {
  try {
    const body = req.body as ScanSheetRequestBody;
    const { imageBase64, mimeType = 'image/jpeg', dayColumn = 'auto', members = [] } = body;

    if (!imageBase64 || typeof imageBase64 !== 'string') {
      res.status(400).json({ error: 'ছবির ডেটা পাওয়া যায়নি। অনুগ্রহ করে আবার ছবি আপলোড করুন।' });
      return;
    }

    if (!Array.isArray(members) || members.length === 0) {
      res.status(400).json({ error: 'সদস্য তালিকা পাওয়া যায়নি।' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'সার্ভারে GEMINI_API_KEY সেট করা নেই। AI Studio Settings > Secrets প্যানেলে API Key পরীক্ষা করুন।',
      });
      return;
    }

    const cleanBase64 = imageBase64.includes(',')
      ? imageBase64.split(',')[1]
      : imageBase64;

    const memberCatalogText = members
      .slice()
      .sort((a, b) => a.sl - b.sl)
      .map((m) => `SL ${m.sl}: ${m.nameBn} (Target: ${m.dailyTarget})`)
      .join('\n');

    const dayInstruction =
      dayColumn === '1'
        ? 'The photo may contain 3 side-by-side day blocks (Day 1 on the left, Day 2 in the middle, Day 3 on the right). ONLY extract handwritten amounts from DAY 1 (the 1st / left-most day block).'
        : dayColumn === '2'
        ? 'The photo may contain 3 side-by-side day blocks (Day 1 on the left, Day 2 in the middle, Day 3 on the right). ONLY extract handwritten amounts from DAY 2 (the 2nd / middle day block).'
        : dayColumn === '3'
        ? 'The photo may contain 3 side-by-side day blocks (Day 1 on the left, Day 2 in the middle, Day 3 on the right). ONLY extract handwritten amounts from DAY 3 (the 3rd / right-most day block).'
        : 'Read the main/single visible collection list column in the image (or if multiple days are shown without selection, pick the primary filled-in day column).';

    const prompt = `You are reading a Bangladeshi cooperative society ("শিলক বাজার ব্যবসায়ী সমিতি-২০২৭") manual daily collection sheet photo.
Each block has 3 columns:
1. ক্রঃ / SL (serial number)
2. সদস্যের নাম (Member Name in Bengali)
3. টাকা / Amount (handwritten cash collected in Taka, either in Bengali digits ০-৯ or English digits 0-9).

${dayInstruction}

Reference Member Directory (use SL and Name to align accurately):
${memberCatalogText}

Strict Rules:
- Convert all Bengali numerals (০=0, ১=1, ২=2, ৩=3, ৪=4, ৫=5, ৬=6, ৭=7, ৮=8, ৯=9) to standard integers.
- If a member's amount box is blank, crossed out, has '-', '—', 'x', or '0', omit that row or set amount to 0. Do NOT guess an amount for blank cells.
- Only extract amounts actually written in the amount column. Watch out for common Bengali/English handwriting nuances (e.g. ৩০০ = 300, ৫০০ = 500, ২০০ = 200, ১০০ = 100, ৬০০ = 600).
- Set confidence to "low" if a digit is smudged, overwritten, or hard to read; otherwise "high" or "medium".
- If there is a handwritten or printed total ("মোট" / "Total") at the bottom of that day column, return it in sheetTotalWritten (integer), otherwise null.`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType,
              data: cleanBase64,
            },
          },
          { text: prompt },
        ],
      },
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            entries: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  sl: {
                    type: Type.INTEGER,
                    description: 'Serial number (ক্রঃ) of the member from the sheet',
                  },
                  name: {
                    type: Type.STRING,
                    description: 'Member name read from the row',
                  },
                  amount: {
                    type: Type.INTEGER,
                    description: 'Collected amount in Taka as an integer (0 if blank)',
                  },
                  confidence: {
                    type: Type.STRING,
                    description: 'high, medium, or low',
                  },
                },
                required: ['sl', 'amount'],
              },
            },
            sheetTotalWritten: {
              type: Type.INTEGER,
              description: 'Total written at bottom of the scanned day block if present, else null',
              nullable: true,
            },
            notes: {
              type: Type.STRING,
              description: 'Short Bengali note if any rows were blurry or ambiguous',
            },
          },
          required: ['entries'],
        },
      },
    });

    const rawText = (response.text ?? '{}').trim();
    const parsed = JSON.parse(rawText) as {
      entries?: Array<{
        sl?: number | string;
        name?: string;
        amount?: number | string;
        confidence?: string;
      }>;
      sheetTotalWritten?: number | null;
      notes?: string;
    };

    const bySl = new Map<number, MemberRef>();
    members.forEach((m) => bySl.set(m.sl, m));

    const findMemberByName = (rawName?: string): MemberRef | undefined => {
      if (!rawName) return undefined;
      const clean = rawName.trim().toLowerCase();
      if (!clean) return undefined;
      return (
        members.find((m) => m.nameBn.trim().toLowerCase() === clean) ||
        members.find(
          (m) =>
            clean.length >= 4 &&
            (m.nameBn.toLowerCase().includes(clean) || clean.includes(m.nameBn.toLowerCase()))
        )
      );
    };

    const matchedMap = new Map<
      string,
      {
        memberId: string;
        sl: number;
        nameBn: string;
        amount: number;
        confidence: 'high' | 'medium' | 'low';
      }
    >();

    for (const item of parsed.entries || []) {
      const parsedSl =
        typeof item.sl === 'number'
          ? item.sl
          : parseInt(normalizeBanglaDigits(String(item.sl || '')).replace(/[^0-9]/g, ''), 10);

      const parsedAmt =
        typeof item.amount === 'number'
          ? Math.round(item.amount)
          : parseInt(normalizeBanglaDigits(String(item.amount || '0')).replace(/[^0-9]/g, ''), 10);

      if (!parsedAmt || isNaN(parsedAmt) || parsedAmt <= 0) continue;

      let member = !isNaN(parsedSl) ? bySl.get(parsedSl) : undefined;
      if (!member) {
        member = findMemberByName(item.name);
      }
      if (!member) continue;

      const confRaw = String(item.confidence || 'medium').toLowerCase();
      const confidence: 'high' | 'medium' | 'low' =
        confRaw === 'low' ? 'low' : confRaw === 'high' ? 'high' : 'medium';

      matchedMap.set(member.id, {
        memberId: member.id,
        sl: member.sl,
        nameBn: member.nameBn,
        amount: parsedAmt,
        confidence,
      });
    }

    const matchedEntries = Array.from(matchedMap.values()).sort((a, b) => a.sl - b.sl);

    res.json({
      entries: matchedEntries,
      sheetTotalWritten:
        typeof parsed.sheetTotalWritten === 'number' && parsed.sheetTotalWritten > 0
          ? Math.round(parsed.sheetTotalWritten)
          : null,
      notes: parsed.notes || '',
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown server error';
    console.error('Scan sheet error:', err);
    res.status(500).json({
      error: `ছবি বিশ্লেষণ করতে সমস্যা হয়েছে: ${message}`,
    });
  }
});

interface TransliterateMemberInput {
  id: string;
  rawName: string;
  shopName?: string;
}

app.post('/api/transliterate-members-bn', async (req, res) => {
  try {
    const rawItems = (req.body as { items?: unknown })?.items;
    if (!Array.isArray(rawItems) || rawItems.length === 0) {
      res.status(400).json({ error: 'বাংলায় রূপান্তরের জন্য কোনো সদস্যের নাম পাওয়া যায়নি।' });
      return;
    }

    if (rawItems.length > 150) {
      res.status(400).json({ error: 'একসাথে সর্বোচ্চ ১৫০ জনের নাম প্রসেস করা যাবে।' });
      return;
    }

    const sanitizedItems: TransliterateMemberInput[] = [];
    for (const entry of rawItems) {
      if (!entry || typeof entry !== 'object') continue;
      const obj = entry as Record<string, unknown>;
      const id = typeof obj.id === 'string' ? obj.id.trim().slice(0, 80) : '';
      const rawName = typeof obj.rawName === 'string' ? obj.rawName.trim().slice(0, 120) : '';
      const shopName = typeof obj.shopName === 'string' ? obj.shopName.trim().slice(0, 120) : '';
      if (id && rawName) {
        sanitizedItems.push({ id, rawName, shopName });
      }
    }

    if (sanitizedItems.length === 0) {
      res.status(400).json({ error: 'বৈধ সদস্য তালিকা পাওয়া যায়নি।' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'সার্ভারে GEMINI_API_KEY সেট করা নেই। AI Studio Settings > Secrets প্যানেলে API Key পরীক্ষা করুন।',
      });
      return;
    }

    const inputPayload = sanitizedItems.map((item) => ({
      id: item.id,
      name: item.rawName,
      shop: item.shopName || item.rawName,
    }));

    const systemInstruction =
      'You are an expert Bangladeshi Bengali (বাংলা) naming specialist for a local traders cooperative society ("শিলক বাজার ব্যবসায়ী সমিতি", Chittagong/Rangunia, Bangladesh). ' +
      'For each input object {id, name, shop}: ' +
      '1) Transliterate English or Banglish Bangladeshi names accurately into standard natural Bengali spelling (examples: "Amir Khan" -> "আমির খান", "Iqbal Master" -> "ইকবাল মাস্টার", "Hannan" -> "হান্নান", "Wahidul Alam" -> "ওয়াহিদুল আলম", "Gupon Turi" -> "গুপন তুরি", "Nejam Uddin" -> "নেজাম উদ্দিন", "Nayom Uddin" -> "নয়ম উদ্দিন", "Osman" -> "ওসমান", "Lokman" -> "লোকমান", "Molla Nasir" -> "মোল্লা নাসির", "Jamal" -> "জামাল", "Sufon Barua" -> "সুফন বড়ুয়া", "Elias" -> "ইলিয়াস", "Rased" -> "রাশেদ", "Md." -> "মোঃ", "Haji" -> "হাজী", "Store" -> "স্টোর", "Traders" -> "ট্রেডার্স", "Enterprise" -> "এন্টারপ্রাইজ"). ' +
      '2) Preserve any text that is already in clean Bengali script without altering its meaning. ' +
      '3) Return the exact matching "id" for every item in the array.';

    const responseSchema = {
      type: Type.OBJECT,
      properties: {
        results: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.STRING, description: 'Exact matching member id from input' },
              nameBn: { type: Type.STRING, description: 'Natural standard Bengali spelling of the member name' },
              shopNameBn: { type: Type.STRING, description: 'Natural standard Bengali spelling of the shop/business name' },
            },
            required: ['id', 'nameBn', 'shopNameBn'],
          },
        },
      },
      required: ['results'],
    };

    const contentsPrompt = `Convert/transliterate the following Bangladeshi cooperative society member names and shop names into clean, natural standard Bengali (বাংলা).\n\nInput JSON:\n${JSON.stringify(inputPayload)}`;

    const attemptConfigs: Array<{ model: string; useThinking: boolean }> = [
      { model: 'gemini-4-hydrogen', useThinking: true },
      { model: 'gemini-4-hydrogen', useThinking: true },
      { model: 'gemini-3.1-flash-lite', useThinking: false },
    ];

    let response: Awaited<ReturnType<typeof ai.models.generateContent>> | null = null;
    let lastError: unknown = null;

    for (let idx = 0; idx < attemptConfigs.length; idx++) {
      const attempt = attemptConfigs[idx];
      try {
        response = await ai.models.generateContent({
          model: attempt.model,
          contents: contentsPrompt,
          config: {
            ...(attempt.useThinking
              ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
              : {}),
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema,
          },
        });
        break;
      } catch (err: unknown) {
        lastError = err;
        const msg = err instanceof Error ? err.message : String(err);
        const isTransient = msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('429');
        if (!isTransient || idx === attemptConfigs.length - 1) {
          throw err;
        }
        await new Promise((resolve) => setTimeout(resolve, 600 * (idx + 1)));
      }
    }

    if (!response) {
      throw lastError instanceof Error ? lastError : new Error('AI response empty');
    }

    const rawText = (response.text ?? '{}').trim();
    const parsed = JSON.parse(rawText) as {
      results?: Array<{ id?: string; nameBn?: string; shopNameBn?: string }>;
    };

    const resultMap = new Map<string, { nameBn: string; shopNameBn: string }>();
    for (const row of parsed.results || []) {
      const id = typeof row.id === 'string' ? row.id.trim() : '';
      const nameBn = typeof row.nameBn === 'string' ? row.nameBn.trim() : '';
      const shopNameBn = typeof row.shopNameBn === 'string' ? row.shopNameBn.trim() : '';
      if (id && nameBn) {
        resultMap.set(id, {
          nameBn,
          shopNameBn: shopNameBn || nameBn,
        });
      }
    }

    const finalResults = sanitizedItems.map((item) => {
      const converted = resultMap.get(item.id);
      return {
        id: item.id,
        nameBn: converted?.nameBn || item.rawName,
        shopNameBn: converted?.shopNameBn || item.shopName || converted?.nameBn || item.rawName,
      };
    });

    res.json({ results: finalResults });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown server error';
    console.error('Transliterate members error:', err);
    const isBusy =
      message.includes('503') ||
      message.includes('UNAVAILABLE') ||
      message.includes('429') ||
      message.includes('RESOURCE_EXHAUSTED');
    if (isBusy) {
      res.status(503).json({
        error: 'AI সার্ভারে এই মুহূর্তে অতিরিক্ত চাপ রয়েছে। কয়েক সেকেন্ড পর আবার চেষ্টা করুন।',
      });
      return;
    }
    res.status(500).json({
      error: 'AI দিয়ে নাম বাংলায় রূপান্তর করতে সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।',
    });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(import.meta.dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
