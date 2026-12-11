/**
 * শিলক বাজার ব্যবসায়ী সমিতি-২০২৭
 * Google Apps Script Web App Backend Code (Code.gs)
 * 
 * এই কোডটি গুগল শিটের Extensions > Apps Script এ পেস্ট করে Deploy as Web App করলেই
 * সম্পূর্ণ সমবায় সঞ্চয় ও ঋণ সিস্টেম স্বয়ংক্রিয়ভাবে ক্লাউডে যুক্ত হয়ে যাবে।
 */

export const GOOGLE_APPS_SCRIPT_SOURCE = `/**
 * =========================================================================
 * শিলক বাজার ব্যবসায়ী সমিতি-২০২৭ (SBBS-2027)
 * গুগল শিট ও গুগল অ্যাপস স্ক্রিপ্ট স্বয়ংক্রিয় ব্যাকএন্ড ওয়েবঅ্যাপ (Code.gs)
 * =========================================================================
 * 
 * নিয়ম ও নির্দেশনা:
 * ১. গুগল ড্রাইভে একটি নতুন গুগল শিট তৈরি করুন (নাম: শিলক বাজার ব্যবসায়ী সমিতি-২০২৭)
 * ২. Extensions > Apps Script মেন্যুতে যান
 * ৩. এই কোডটি সম্পূর্ণ কপি করে Code.gs ফাইলে পেস্ট করুন এবং Save করুন
 * ৪. ডানদিকের Deploy > New deployment ক্লিক করুন
 * ৫. Select type (গিয়ার আইকন) থেকে 'Web app' সিলেক্ট করুন
 * ৬. Execute as: 'Me' এবং Who has access: 'Anyone' (যে কেউ) সিলেক্ট করে Deploy করুন
 * ৭. প্রাপ্ত Web app URL টি আপনার সমিতি অ্যাপে পেস্ট করে কানেক্ট করুন!
 */

// শিটগুলোর নাম কনফিগারেশন
var SCRIPT_VERSION = '2027.7';
var SHEETS = {
  MEMBERS: 'সদস্য_তালিকা',
  COLLECTIONS: 'দৈনিক_আদায়',
  DAILY_SHEET: 'দৈনিক_কালেকশন_শিট',
  MONTHLY_DASHBOARD: 'মাসিক_ড্যাশবোর্ড',
  LOANS: 'সুদমুক্ত_ঋণ',
  SETTINGS: 'সেটিংস_ও_নোটিশ'
};

var MONTH_NAMES_EN = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

function formatMemberCode(rawId, fallbackNum) {
  var s = String(rawId || '').trim();
  if (/^\\d+$/.test(s)) {
    var n = parseInt(s, 10);
    return n < 10 ? '0' + n : String(n);
  }
  if (!s && fallbackNum) {
    var fn = parseInt(fallbackNum, 10);
    if (!isNaN(fn) && fn >= 1) return fn < 10 ? '0' + fn : String(fn);
  }
  return s;
}

/**
 * গুগল শিট ওপেন করলে টুলবারে কাস্টম মেন্যু যুক্ত করা
 */
function onOpen() {
  try {
    SpreadsheetApp.getUi()
      .createMenu('📊 শিলক বাজার সমিতি')
      .addItem('🔄 মাসিক ড্যাশবোর্ড রিফ্রেশ করুন', 'refreshDashboardFromMenu')
      .addToUi();
  } catch (e) {}
}

/**
 * গুগল শিটের Month-YYYY (যেমন: January-2027, December-2026) ট্যাবে সরাসরি এডিট করলে
 * স্বয়ংক্রিয়ভাবে 'দৈনিক_আদায়' ট্যাব আপডেট করা
 */
function onEdit(e) {
  try {
    if (!e || !e.range) return;
    var sheet = e.range.getSheet();
    var sheetName = sheet.getName();
    var match = sheetName.match(/^(January|February|March|April|May|June|July|August|September|October|November|December)-(\\d{4})$/i);
    if (!match) return;

    var row = e.range.getRow();
    var col = e.range.getColumn();
    if (row < 4 || col < 4) return;

    // হেডার রো থেকে দিন (1..31) যাচাই
    var dayHeader = sheet.getRange(2, col).getValue();
    var dayNum = parseInt(String(dayHeader || '').trim(), 10);
    if (isNaN(dayNum) || dayNum < 1 || dayNum > 31) return;

    var monthIdx = -1;
    for (var mi = 0; mi < MONTH_NAMES_EN.length; mi++) {
      if (MONTH_NAMES_EN[mi].toLowerCase() === match[1].toLowerCase()) {
        monthIdx = mi;
        break;
      }
    }
    if (monthIdx === -1) return;

    var slVal = sheet.getRange(row, 2).getValue();
    var nameVal = String(sheet.getRange(row, 3).getValue() || '').trim();
    if (!slVal && !nameVal) return;
    if (nameVal.indexOf('মোট') === 0) return;

    var dailyTarget = Number(sheet.getRange(row, 1).getValue()) || 300;
    var memberId = formatMemberCode(slVal, row - 3);
    if (!memberId) return;

    var mmStr = (monthIdx + 1) < 10 ? '0' + (monthIdx + 1) : String(monthIdx + 1);
    var ddStr = dayNum < 10 ? '0' + dayNum : String(dayNum);
    var isoDate = match[2] + '-' + mmStr + '-' + ddStr;

    var cellVal = e.range.getValue();
    var cellStr = String(cellVal || '').trim().toUpperCase();
    var amount = (cellStr === '' || cellStr === 'OFF') ? 0 : (Number(cellVal) || 0);

    initSheetsIfNeeded();
    saveBatchCollection(
      [{ memberId: memberId, amount: amount, memberNameBn: nameVal, dailyTarget: dailyTarget }],
      isoDate,
      'Google Sheet Direct Edit',
      []
    );
  } catch (err) {}
}

/**
 * GET রিকোয়েস্ট হ্যান্ডলার (ডাটা ফেচ ও স্ট্যাটাস চেক)
 */
function doGet(e) {
  var action = (e && e.parameter && e.parameter.action) ? e.parameter.action : '';
  
  // প্রথমবার স্বয়ংক্রিয় শিট তৈরি ও ফরম্যাটিং
  initSheetsIfNeeded();
  
  if (action === 'ping') {
    return jsonResponse({
      status: 'success',
      message: 'গুগল শিট ও অ্যাপস স্ক্রিপ্ট ব্যাকএন্ড সক্রিয় রয়েছে!',
      timestamp: new Date().toISOString(),
      spreadsheetName: SpreadsheetApp.getActiveSpreadsheet().getName(),
      scriptVersion: SCRIPT_VERSION,
      supportsDailySheet: true,
      supportsMonthlyDashboard: true,
      supportsYearMonthSelector: true,
      supportsSafeDashboardV2: true,
      supportsMonthTabRead: true,
      supportsTwoWayAutoSync: true
    });
  }
  
  if (action === 'getAllData') {
    var data = {
      status: 'success',
      members: getMembersData(),
      collections: getCollectionsData(e.parameter.date),
      loans: getLoansData(),
      notices: getSettingsData()
    };
    return jsonResponse(data);
  }
  
  // ব্রাউজারে সরাসরি লিঙ্ক খুললে সুন্দর ইউজার ড্যাশবোর্ড ও পোর্টাল লঞ্চার শো করবে
  var appUrl = 'https://ais-pre-7qptjodpxgltedjvdijxks-230458060017.asia-northeast1.run.app';
  var ssName = SpreadsheetApp.getActiveSpreadsheet().getName();
  var membersCount = getMembersData().length;
  var collectionsCount = getCollectionsData().length;
  
  var html = '<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">' +
    '<title>শিলক বাজার ব্যবসায়ী সমিতি-২০২৭ | ব্যাকএন্ড ওয়েবঅ্যাপ</title>' +
    '<style>' +
    'body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;padding:20px;background:#f1f5f9;color:#0f172a;line-height:1.6;margin:0;}' +
    '.card{max-width:640px;margin:30px auto;background:#ffffff;padding:30px;border-radius:20px;box-shadow:0 10px 30px rgba(0,0,0,0.08);border:1px solid #cbd5e1;}' +
    'h2{color:#065f46;margin:0 0 10px;font-size:24px;}' +
    '.badge{display:inline-flex;align-items:center;gap:6px;padding:6px 14px;background:#d1fae5;color:#047857;border-radius:30px;font-size:13px;font-weight:bold;margin-bottom:15px;border:1px solid #a7f3d0;}' +
    '.badge-dot{width:8px;height:8px;border-radius:50%;background:#10b981;display:inline-block;}' +
    '.stats-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:20px 0;}' +
    '.stat-box{background:#f8fafc;padding:12px;border-radius:12px;border:1px solid #e2e8f0;text-align:center;}' +
    '.stat-val{font-size:18px;font-weight:bold;color:#065f46;display:block;}' +
    '.stat-lbl{font-size:11px;color:#64748b;}' +
    '.btn{display:block;width:100%;box-sizing:border-box;text-align:center;background:#047857;color:#ffffff;text-decoration:none;padding:14px;border-radius:12px;font-weight:bold;font-size:15px;margin:20px 0 10px;transition:0.2s;box-shadow:0 4px 12px rgba(4,120,87,0.3);}' +
    '.btn:hover{background:#065f46;}' +
    '.instruction{background:#f0fdf4;border:1px solid #bbf7d0;padding:15px;border-radius:12px;font-size:13px;color:#166534;margin-top:20px;}' +
    '.code-box{background:#1e293b;color:#f8fafc;padding:10px 14px;border-radius:8px;font-family:monospace;font-size:12px;word-break:break-all;margin:8px 0;}' +
    '</style></head><body>' +
    '<div class="card">' +
    '<h2>শিলক বাজার ব্যবসায়ী সমিতি-২০২৭</h2>' +
    '<div class="badge"><span class="badge-dot"></span> Google Apps Script ব্যাকএন্ড সক্রিয় ও রানিং</div>' +
    '<p style="font-size:14px;color:#334155;margin:0 0 15px;">অভিনন্দন! আপনার গুগল শিট ও ক্লাউড স্ক্রিপ্ট এপিআই সফলভাবে সংযুক্ত হয়েছে। কালেকশন ও সদস্য পোর্টাল ব্যবহার করতে নিচের বাটনে ক্লিক করুন:</p>' +
    
    '<a href="' + appUrl + '" target="_blank" class="btn">🚀 মূল সমিতি সফটওয়্যার পোর্টাল খুলুন</a>' +

    '<div class="stats-grid">' +
    '<div class="stat-box"><span class="stat-val">' + membersCount + ' জন</span><span class="stat-lbl">শিটে নিবন্ধিত সদস্য</span></div>' +
    '<div class="stat-box"><span class="stat-val">' + collectionsCount + ' টি</span><span class="stat-lbl">আদায়কৃত কালেকশন রেকর্ড</span></div>' +
    '</div>' +

    '<div class="instruction">' +
    '<strong>📌 করণীয় নির্দেশনা:</strong><br>' +
    '১. এই পেজের ব্রাউজার অ্যাড্রেস বার থেকে Web App URL টি কপি করুন।<br>' +
    '২. মূল সফটওয়্যারের <strong>"গুগল শিট"</strong> ট্যাবে গিয়ে পেস্ট করে সেভ করুন।<br>' +
    '৩. এখন থেকে কালেকশন ম্যানের মোবাইল এন্ট্রি সরাসরি আপনার গুগল শিটে জমা হবে!' +
    '</div>' +

    '<hr style="border:none;border-top:1px solid #e2e8f0;margin:20px 0;">' +
    '<div style="font-size:12px;color:#64748b;display:flex;justify-content:space-between;flex-wrap:wrap;">' +
    '<span>গুগল শিট: <strong>' + ssName + '</strong></span>' +
    '<span>' + new Date().toLocaleString('bn-BD') + '</span>' +
    '</div>' +
    '</div></body></html>';
    
  return HtmlService.createHtmlOutput(html).setTitle('শিলক বাজার ব্যবসায়ী সমিতি-২০২৭ | ক্লাউড ব্যাকএন্ড');
}

/**
 * POST রিকোয়েস্ট হ্যান্ডলার (কালেকশন, সদস্য, ঋণ ও সেটিংস সেভ)
 */
function doPost(e) {
  try {
    initSheetsIfNeeded();
    
    var requestData = {};
    if (e && e.postData && e.postData.contents) {
      requestData = JSON.parse(e.postData.contents);
    }
    
    var action = requestData.action || '';
    var payload = requestData.payload || {};
    
    var result = { status: 'success', action: action };
    
    if (action === 'batchCollection') {
      result.savedCount = saveBatchCollection(payload.items || [], payload.date, payload.collectorName, payload.members);
      if (payload.dailySheet) {
        result.dailySheetSynced = syncDailySheet(payload.dailySheet);
      }
    } else if (action === 'addMember') {
      result.member = saveNewMember(payload.member);
    } else if (action === 'updateMemberTarget') {
      result.updated = updateMemberDailyTarget(payload.memberId, payload.newTarget);
    } else if (action === 'approveLoan') {
      result.loan = saveNewLoan(payload.loan);
    } else if (action === 'repayLoan') {
      result.repaid = saveLoanRepayment(payload.loanId, payload.amount, payload.receiptNo, payload.date);
    } else if (action === 'updateNotices') {
      result.notices = saveNotices(payload.notices);
    } else if (action === 'syncDailySheet') {
      result.dailySheetSynced = syncDailySheet(payload.dailySheet || payload);
    } else if (action === 'syncMonthlyMatrices') {
      result.syncedSheets = syncMonthlyMatrices(payload.matrices || []);
    } else if (action === 'syncAll') {
      // ক্লায়েন্ট থেকে সম্পূর্ণ ডাটা ও মাসিক ১-৩১ শিট এক ক্লিকে শিটে আপলোড
      result.summary = syncAllDataFromApp(payload);
    } else {
      result.status = 'error';
      result.message = 'অজানা অ্যাকশন: ' + action;
    }
    
    return jsonResponse(result);
  } catch (error) {
    return jsonResponse({
      status: 'error',
      message: error.toString()
    });
  }
}

/**
 * CORS সহ JSON রেসপন্স তৈরি
 */
function jsonResponse(data) {
  return ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * প্রয়োজনীয় শিটগুলো স্বয়ংক্রিয়ভাবে তৈরি ও স্টাইল করা
 */
function initSheetsIfNeeded() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  
  // ১. সদস্য তালিকা শিট
  var memberSheet = ss.getSheetByName(SHEETS.MEMBERS);
  if (!memberSheet) {
    memberSheet = ss.insertSheet(SHEETS.MEMBERS);
    var headers = ['ক্রমিক', 'সদস্য কোড', 'নাম (বাংলা)', 'ইংরেজি নাম', 'প্রতিষ্ঠানের নাম', 'দোকান নং', 'মোবাইল নম্বর', 'দৈনিক টার্গেট', 'লগইন পিন', 'যোগদানের তারিখ', 'স্ট্যাটাস'];
    memberSheet.appendRow(headers);
    styleHeader(memberSheet, '#047857');
  }
  
  // ২. দৈনিক কালেকশন লগ শিট (সব তারিখের স্থায়ী রেকর্ড)
  var colSheet = ss.getSheetByName(SHEETS.COLLECTIONS);
  if (!colSheet) {
    colSheet = ss.insertSheet(SHEETS.COLLECTIONS);
    var colHeaders = ['ভাউচার আইডি', 'তারিখ', 'সদস্য কোড', 'সদস্যের নাম', 'দোকানের নাম', 'টার্গেট (৳)', 'আদায়কৃত টাকা (৳)', 'কালেকশন ম্যান', 'টাইমস্ট্যাম্প', 'মন্তব্য'];
    colSheet.appendRow(colHeaders);
    styleHeader(colSheet, '#0f766e');
  }

  // ২.১. দৈনিক কালেকশন শিট (প্রতিদিনের পরিপাটি পূর্ণাঙ্গ শিট)
  var dailySheet = ss.getSheetByName(SHEETS.DAILY_SHEET);
  if (!dailySheet) {
    dailySheet = ss.insertSheet(SHEETS.DAILY_SHEET);
    dailySheet.appendRow(['শিলক বাজার ব্যবসায়ী সমিতি — দৈনিক কালেকশন শিট']);
    dailySheet.appendRow(['ক্রমিক (#)', 'সদস্য কোড', 'সদস্যের নাম', 'প্রতিষ্ঠানের নাম', 'দৈনিক টার্গেট (৳)', 'আদায়কৃত টাকা (৳)', 'বকেয়া (৳)', 'স্ট্যাটাস', 'কালেকশন ম্যান', 'এন্ট্রি টাইমস্ট্যাম্প']);
    styleHeader(dailySheet, '#065f46');
  }
  
  // ৩. ০% সুদমুক্ত ঋণ শিট
  var loanSheet = ss.getSheetByName(SHEETS.LOANS);
  if (!loanSheet) {
    loanSheet = ss.insertSheet(SHEETS.LOANS);
    var loanHeaders = ['ঋণ আইডি', 'সদস্য কোড', 'সদস্যের নাম', 'অনুমোদনের তারিখ', 'ঋণের পরিমাণ (৳)', 'পরিশোধিত (৳)', 'অবশিষ্ট ঋণ (৳)', 'সুদের হার', 'অনুমোদনকারী', 'স্ট্যাটাস', 'মন্তব্য'];
    loanSheet.appendRow(loanHeaders);
    styleHeader(loanSheet, '#be123c');
  }
  
  // ৪. সেটিংস শিট
  var setSheet = ss.getSheetByName(SHEETS.SETTINGS);
  if (!setSheet) {
    setSheet = ss.insertSheet(SHEETS.SETTINGS);
    setSheet.appendRow(['সেটিংস নাম', 'মান / কনফিগারেশন', 'সর্বশেষ আপডেট']);
    setSheet.appendRow(['urgentNoticeBn', 'শিলক বাজার ব্যবসায়ী সমিতি-২০২৭ এর ডিজিটাল সঞ্চয় কার্যক্রমে সবাইকে স্বাগতম!', new Date().toISOString()]);
    setSheet.appendRow(['urgentNoticeActive', 'true', new Date().toISOString()]);
    setSheet.appendRow(['showDuesNotice', 'true', new Date().toISOString()]);
    styleHeader(setSheet, '#6b21a8');
  }
}

function styleHeader(sheet, bgColor) {
  var range = sheet.getRange(1, 1, 1, sheet.getLastColumn() || 10);
  range.setBackground(bgColor);
  range.setFontColor('#ffffff');
  range.setFontWeight('bold');
  range.setFontSize(10);
  sheet.setFrozenRows(1);
}

/**
 * Month-YYYY ট্যাব (যেমন: January-2027, December-2026) থেকে সদস্য ও দৈনিক জমা পড়া
 */
function extractDataFromMonthTabs(ss) {
  var membersById = {};
  var collections = [];
  var monthTabRegex = /^(January|February|March|April|May|June|July|August|September|October|November|December)-(\\d{4})$/i;

  ss.getSheets().forEach(function(sh) {
    var m = sh.getName().match(monthTabRegex);
    if (!m) return;

    var monthIdx = -1;
    for (var mi = 0; mi < MONTH_NAMES_EN.length; mi++) {
      if (MONTH_NAMES_EN[mi].toLowerCase() === m[1].toLowerCase()) {
        monthIdx = mi;
        break;
      }
    }
    if (monthIdx === -1) return;

    var yearStr = m[2];
    var mmStr = (monthIdx + 1) < 10 ? '0' + (monthIdx + 1) : String(monthIdx + 1);
    var values = sh.getDataRange().getValues();
    if (values.length < 4) return;

    // রো 1-3 থেকে হেডার রো শনাক্ত করা (Sl, Name এবং 1..31 দিন)
    var headerRowIdx = -1;
    var slCol = 1;
    var nameCol = 2;
    var targetCol = 0;
    var dayCols = [];

    for (var rIdx = 0; rIdx < Math.min(4, values.length); rIdx++) {
      var row = values[rIdx];
      var foundDays = [];
      var foundSl = -1;
      var foundName = -1;
      for (var cIdx = 0; cIdx < row.length; cIdx++) {
        var cellTxt = String(row[cIdx] || '').trim();
        var low = cellTxt.toLowerCase();
        if (low === 'sl' || low === 'ক্রমিক') foundSl = cIdx;
        if (low === 'name' || low === 'সদস্যের নাম') foundName = cIdx;
        if (/^\\d{1,2}$/.test(cellTxt)) {
          var dNum = parseInt(cellTxt, 10);
          if (dNum >= 1 && dNum <= 31) {
            foundDays.push({ col: cIdx, day: dNum });
          }
        }
      }
      if (foundDays.length >= 10) {
        headerRowIdx = rIdx;
        if (foundSl !== -1) slCol = foundSl;
        if (foundName !== -1) nameCol = foundName;
        dayCols = foundDays;
        break;
      }
    }
    if (headerRowIdx === -1 || dayCols.length === 0) return;

    var startDataRow = headerRowIdx + 1;
    // যদি পরের রো-তে মাস/বাংলা সাবটাইটেল থাকে (Row 3) তবে সেটি বাদ দেওয়া
    if (startDataRow < values.length) {
      var maybeSub = String(values[startDataRow][nameCol] || '').trim();
      var maybeSl = values[startDataRow][slCol];
      if (!maybeSl && (!maybeSub || maybeSub.indexOf(yearStr) !== -1)) {
        startDataRow++;
      }
    }

    for (var i = startDataRow; i < values.length; i++) {
      var r = values[i];
      var rawName = String(r[nameCol] || '').trim();
      if (rawName.indexOf('মোট') === 0) break;
      var rawSl = r[slCol];
      var slNum = parseInt(String(rawSl || '').trim(), 10);
      if (isNaN(slNum) && !rawName) continue;
      if (isNaN(slNum)) continue;

      var memberId = formatMemberCode(slNum, slNum);
      var dailyTarget = Number(r[targetCol]) || 300;
      if (!membersById[memberId]) {
        membersById[memberId] = {
          sl: slNum,
          id: memberId,
          nameBn: rawName || ('সদস্য-' + memberId),
          nameEn: rawName,
          shopNameBn: 'শিলক বাজার ব্যবসা',
          shopNumber: '',
          phone: '',
          dailyTarget: dailyTarget,
          pin: '1234',
          joinedDate: yearStr + '-01-01',
          status: 'active'
        };
      }

      for (var dIdx = 0; dIdx < dayCols.length; dIdx++) {
        var dc = dayCols[dIdx];
        var rawAmt = r[dc.col];
        if (rawAmt === '' || rawAmt === null || rawAmt === undefined) continue;
        if (typeof rawAmt === 'string' && rawAmt.trim().toUpperCase() === 'OFF') continue;
        var amtNum = Number(rawAmt);
        if (!isNaN(amtNum) && amtNum > 0) {
          var ddStr = dc.day < 10 ? '0' + dc.day : String(dc.day);
          var isoDate = yearStr + '-' + mmStr + '-' + ddStr;
          collections.push({
            id: 'COL-' + isoDate + '-' + memberId,
            date: isoDate,
            memberId: memberId,
            memberNameBn: rawName || membersById[memberId].nameBn,
            shopNameBn: 'শিলক বাজার ব্যবসা',
            targetAmount: dailyTarget,
            collectedAmount: amtNum,
            collectorName: 'Google Sheet Sync',
            timestamp: isoDate + ' 12:00:00',
            editNote: sh.getName() + ' শিট হতে প্রাপ্ত'
          });
        }
      }
    }
  });

  var extraMembers = Object.keys(membersById).map(function(k) { return membersById[k]; });
  return { members: extraMembers, collections: collections };
}

/**
 * সদস্য ডাটা ফেচ (সদস্য_তালিকা + Month-YYYY ট্যাব হতে সমন্বিত)
 */
function getMembersData() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEETS.MEMBERS);
  var list = [];
  var seenIds = {};

  if (sheet) {
    var rows = sheet.getDataRange().getValues();
    for (var i = 1; i < rows.length; i++) {
      var r = rows[i];
      if (!r[1] && !r[2]) continue;
      var slNum = Number(r[0]) || i;
      var mId = formatMemberCode(r[1], slNum);
      if (!mId || seenIds[mId]) continue;
      seenIds[mId] = true;
      list.push({
        sl: slNum,
        id: mId,
        nameBn: String(r[2] || ''),
        nameEn: String(r[3] || ''),
        shopNameBn: String(r[4] || ''),
        shopNumber: String(r[5] || ''),
        phone: String(r[6] || ''),
        dailyTarget: Number(r[7]) || 300,
        pin: String(r[8] || '1234'),
        joinedDate: r[9] instanceof Date ? Utilities.formatDate(r[9], Session.getScriptTimeZone(), 'yyyy-MM-dd') : String(r[9] || '2027-01-01'),
        status: String(r[10] || 'active')
      });
    }
  }

  // Month-YYYY ট্যাবে অতিরিক্ত সদস্য থাকলে যুক্ত করা
  var fromTabs = extractDataFromMonthTabs(ss);
  fromTabs.members.forEach(function(tm) {
    if (!seenIds[tm.id]) {
      seenIds[tm.id] = true;
      list.push(tm);
    }
  });

  list.sort(function(a, b) { return (a.sl || 0) - (b.sl || 0); });
  return list;
}

/**
 * কালেকশন ডাটা ফেচ (দৈনিক_আদায় + Month-YYYY ট্যাব সমন্বিত)
 */
function getCollectionsData(dateFilter) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEETS.COLLECTIONS);
  var byKey = {};

  if (sheet) {
    var rows = sheet.getDataRange().getValues();
    for (var i = 1; i < rows.length; i++) {
      var r = rows[i];
      if (!r[1] || (!r[2] && !r[3])) continue;
      var recDate = r[1] instanceof Date ? Utilities.formatDate(r[1], Session.getScriptTimeZone(), 'yyyy-MM-dd') : String(r[1]).trim();
      if (!recDate) continue;
      if (dateFilter && recDate !== dateFilter) continue;

      var mId = formatMemberCode(r[2]);
      if (!mId) continue;
      var key = recDate + '__' + mId;
      byKey[key] = {
        id: String(r[0] || ('COL-' + recDate + '-' + mId)),
        date: recDate,
        memberId: mId,
        memberNameBn: String(r[3] || ''),
        shopNameBn: String(r[4] || ''),
        targetAmount: Number(r[5]) || 300,
        collectedAmount: Number(r[6]) || 0,
        collectorName: String(r[7] || 'Google Sheet'),
        timestamp: r[8] instanceof Date ? Utilities.formatDate(r[8], Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss') : String(r[8] || ''),
        editNote: String(r[9] || '')
      };
    }
  }

  // Month-YYYY ট্যাবের এন্ট্রি সমন্বয় (দৈনিক_আদায়ে না থাকলে বা শিটে পরিবর্তন হলে যোগ/আপডেট করা)
  var fromTabs = extractDataFromMonthTabs(ss);
  fromTabs.collections.forEach(function(tc) {
    if (dateFilter && tc.date !== dateFilter) return;
    var key = tc.date + '__' + tc.memberId;
    var existing = byKey[key];
    if (!existing) {
      byKey[key] = tc;
    } else if (Number(existing.collectedAmount) !== Number(tc.collectedAmount)) {
      byKey[key] = {
        id: existing.id || tc.id,
        date: tc.date,
        memberId: tc.memberId,
        memberNameBn: existing.memberNameBn || tc.memberNameBn,
        shopNameBn: existing.shopNameBn || tc.shopNameBn,
        targetAmount: tc.targetAmount || existing.targetAmount,
        collectedAmount: tc.collectedAmount,
        collectorName: existing.collectorName || tc.collectorName,
        timestamp: existing.timestamp || tc.timestamp,
        editNote: tc.editNote || existing.editNote
      };
    }
  });

  return Object.keys(byKey).map(function(k) { return byKey[k]; });
}

/**
 * ঋণ ডাটা ফেচ
 */
function getLoansData() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEETS.LOANS);
  if (!sheet) return [];
  
  var rows = sheet.getDataRange().getValues();
  if (rows.length <= 1) return [];
  
  var list = [];
  for (var i = 1; i < rows.length; i++) {
    var r = rows[i];
    if (!r[0]) continue;
    list.push({
      id: String(r[0]),
      memberId: String(r[1]),
      memberNameBn: String(r[2]),
      disbursedDate: r[3] instanceof Date ? Utilities.formatDate(r[3], Session.getScriptTimeZone(), 'yyyy-MM-dd') : String(r[3]),
      loanAmount: Number(r[4]),
      repaidAmount: Number(r[5]),
      approvedBy: String(r[8]),
      status: String(r[9]),
      notes: String(r[10] || ''),
      repayments: []
    });
  }
  return list;
}

/**
 * সেটিংস ও নোটিশ ডাটা ফেচ
 */
function getSettingsData() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEETS.SETTINGS);
  var config = {
    urgentNoticeBn: 'শিলক বাজার ব্যবসায়ী সমিতি-২০২৭ এর ডিজিটাল সঞ্চয় কার্যক্রমে সবাইকে স্বাগতম!',
    urgentNoticeActive: true,
    showDuesNotice: true,
    lastUpdatedDate: new Date().toISOString().split('T')[0]
  };
  
  if (!sheet) return config;
  var rows = sheet.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    var key = String(rows[i][0]).trim();
    var val = rows[i][1];
    if (key === 'urgentNoticeBn') config.urgentNoticeBn = String(val);
    if (key === 'urgentNoticeActive') config.urgentNoticeActive = (String(val) === 'true');
    if (key === 'showDuesNotice') config.showDuesNotice = (String(val) === 'true');
  }
  return config;
}

/**
 * ব্যাচ কালেকশন সেভ (আজকের তারিখের পূর্ববর্তী রেকর্ড রিপ্লেস করে নতুন ডাটা যুক্ত করা)
 */
function saveBatchCollection(items, date, collectorName, memberSnapshots) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEETS.COLLECTIONS);
  if (!sheet) return 0;
  
  var memberMap = {};
  var members = getMembersData();
  members.forEach(function(m) { memberMap[m.id] = m; });
  if (memberSnapshots && memberSnapshots.length > 0) {
    memberSnapshots.forEach(function(ms) {
      if (ms && ms.id && !memberMap[ms.id]) {
        memberMap[ms.id] = ms;
      }
    });
  }
  
  var rows = sheet.getDataRange().getValues();
  // ডুপ্লিকেট এড়াতে আজকের তারিখের সদস্য আইডি মুছে ফেলা
  var memberIdsSet = {};
  (items || []).forEach(function(item) { memberIdsSet[item.memberId] = true; });
  
  for (var i = rows.length - 1; i >= 1; i--) {
    var rDate = rows[i][1] instanceof Date ? Utilities.formatDate(rows[i][1], Session.getScriptTimeZone(), 'yyyy-MM-dd') : String(rows[i][1]);
    var mId = String(rows[i][2]);
    if (rDate === date && memberIdsSet[mId]) {
      sheet.deleteRow(i + 1);
    }
  }
  
  var timeStr = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss');
  var newRows = [];
  (items || []).forEach(function(item) {
    if (item.amount > 0) {
      var m = memberMap[item.memberId] || {};
      newRows.push([
        'COL-' + date + '-' + item.memberId,
        date,
        item.memberId,
        m.nameBn || item.memberNameBn || '',
        m.shopNameBn || item.shopNameBn || '',
        m.dailyTarget || item.dailyTarget || 300,
        item.amount,
        collectorName || 'Milton Barua Olempic',
        timeStr,
        'Web App হতে সিঙ্ককৃত'
      ]);
    }
  });
  
  if (newRows.length > 0) {
    sheet.getRange(sheet.getLastRow() + 1, 1, newRows.length, newRows[0].length).setValues(newRows);
  }
  return newRows.length;
}

/**
 * নতুন সদস্য সেভ
 */
function saveNewMember(member) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEETS.MEMBERS);
  if (!sheet) return null;
  
  var nextSl = sheet.getLastRow();
  var newId = member.id || (nextSl < 10 ? '0' + nextSl : String(nextSl));
  var row = [
    nextSl,
    newId,
    member.nameBn,
    member.nameEn || '',
    member.shopNameBn,
    member.shopNumber || '',
    member.phone,
    member.dailyTarget || 300,
    member.pin || '1234',
    member.joinedDate || Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd'),
    member.status || 'active'
  ];
  sheet.appendRow(row);
  member.id = newId;
  member.sl = nextSl;
  return member;
}

/**
 * সদস্যের দৈনিক টার্গেট আপডেট
 */
function updateMemberDailyTarget(memberId, newTarget) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEETS.MEMBERS);
  if (!sheet) return false;
  
  var rows = sheet.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][1]) === String(memberId)) {
      sheet.getRange(i + 1, 8).setValue(newTarget);
      return true;
    }
  }
  return false;
}

/**
 * নতুন ০% সুদমুক্ত ঋণ অনুমোদন রেকর্ড
 */
function saveNewLoan(loan) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEETS.LOANS);
  if (!sheet) return null;
  
  var row = [
    loan.id,
    loan.memberId,
    loan.memberNameBn,
    loan.disbursedDate,
    loan.loanAmount,
    loan.repaidAmount || 0,
    loan.loanAmount - (loan.repaidAmount || 0),
    '০% (সুদমুক্ত)',
    loan.approvedBy || 'এডমিন',
    loan.status || 'active',
    loan.notes || ''
  ];
  sheet.appendRow(row);
  return loan;
}

/**
 * ঋণ কিস্তি আদায়
 */
function saveLoanRepayment(loanId, amount, receiptNo, date) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEETS.LOANS);
  if (!sheet) return false;
  
  var rows = sheet.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === String(loanId)) {
      var currentRepaid = Number(rows[i][5]) || 0;
      var totalLoan = Number(rows[i][4]) || 0;
      var newRepaid = currentRepaid + Number(amount);
      var newDue = Math.max(0, totalLoan - newRepaid);
      var newStatus = newDue <= 0 ? 'repaid' : 'active';
      
      sheet.getRange(i + 1, 6).setValue(newRepaid);
      sheet.getRange(i + 1, 7).setValue(newDue);
      sheet.getRange(i + 1, 10).setValue(newStatus);
      return true;
    }
  }
  return false;
}

/**
 * সেটিংস আপডেট
 */
function saveNotices(notices) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEETS.SETTINGS);
  if (!sheet) return notices;
  
  sheet.clearContents();
  sheet.appendRow(['সেটিংস নাম', 'মান / কনফিগারেশন', 'সর্বশেষ আপডেট']);
  var timeStr = new Date().toISOString();
  sheet.appendRow(['urgentNoticeBn', notices.urgentNoticeBn || '', timeStr]);
  sheet.appendRow(['urgentNoticeActive', notices.urgentNoticeActive ? 'true' : 'false', timeStr]);
  sheet.appendRow(['showDuesNotice', notices.showDuesNotice ? 'true' : 'false', timeStr]);
  styleHeader(sheet, '#6b21a8');
  return notices;
}

/**
 * এক ক্লিকে সম্পূর্ণ অ্যাপ ডাটা গুগল শিটে পুশ / সিঙ্ক করা
 */
function syncAllDataFromApp(data) {
  initSheetsIfNeeded();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  
  // ১. সদস্য
  var mSheet = ss.getSheetByName(SHEETS.MEMBERS);
  mSheet.clearContents();
  mSheet.appendRow(['ক্রমিক', 'সদস্য কোড', 'নাম (বাংলা)', 'ইংরেজি নাম', 'প্রতিষ্ঠানের নাম', 'দোকান নং', 'মোবাইল নম্বর', 'দৈনিক টার্গেট', 'লগইন পিন', 'যোগদানের তারিখ', 'স্ট্যাটাস']);
  styleHeader(mSheet, '#047857');
  if (data.members && data.members.length > 0) {
    var mRows = data.members.map(function(m) {
      return [m.sl, m.id, m.nameBn, m.nameEn || '', m.shopNameBn, m.shopNumber || '', m.phone, m.dailyTarget, m.pin || '1234', m.joinedDate, m.status || 'active'];
    });
    mSheet.getRange(2, 1, mRows.length, mRows[0].length).setValues(mRows);
  }
  
  // ২. দৈনিক আদায় লগ (সকল তারিখ)
  var cSheet = ss.getSheetByName(SHEETS.COLLECTIONS);
  cSheet.clearContents();
  cSheet.appendRow(['ভাউচার আইডি', 'তারিখ', 'সদস্য কোড', 'সদস্যের নাম', 'দোকানের নাম', 'টার্গেট (৳)', 'আদায়কৃত টাকা (৳)', 'কালেকশন ম্যান', 'টাইমস্ট্যাম্প', 'মন্তব্য']);
  styleHeader(cSheet, '#0f766e');
  if (data.collections && data.collections.length > 0) {
    var sortedCols = data.collections.slice().sort(function(a, b) {
      return String(b.date || '').localeCompare(String(a.date || ''));
    });
    var cRows = sortedCols.map(function(c) {
      return [c.id, c.date, c.memberId, c.memberNameBn, c.shopNameBn, c.targetAmount, c.collectedAmount, c.collectorName, c.timestamp, c.editNote || ''];
    });
    cSheet.getRange(2, 1, cRows.length, cRows[0].length).setValues(cRows);
  }
  
  // ৩. ঋণ
  var lSheet = ss.getSheetByName(SHEETS.LOANS);
  lSheet.clearContents();
  lSheet.appendRow(['ঋণ আইডি', 'সদস্য কোড', 'সদস্যের নাম', 'অনুমোদনের তারিখ', 'ঋণের পরিমাণ (৳)', 'পরিশোধিত (৳)', 'অবশিষ্ট ঋণ (৳)', 'সুদের হার', 'অনুমোদনকারী', 'স্ট্যাটাস', 'মন্তব্য']);
  styleHeader(lSheet, '#be123c');
  if (data.loans && data.loans.length > 0) {
    var lRows = data.loans.map(function(l) {
      return [l.id, l.memberId, l.memberNameBn, l.disbursedDate, l.loanAmount, l.repaidAmount, l.loanAmount - l.repaidAmount, '০% (সুদমুক্ত)', l.approvedBy, l.status, l.notes || ''];
    });
    lSheet.getRange(2, 1, lRows.length, lRows[0].length).setValues(lRows);
  }
  
  // ৪. সেটিংস
  if (data.notices) {
    saveNotices(data.notices);
  }

  // ৫. পরিপাটি দৈনিক কালেকশন শিট (দৈনিক_কালেকশন_শিট)
  var dailySheetUpdated = false;
  if (data.dailySheet) {
    dailySheetUpdated = syncDailySheet(data.dailySheet);
  }
  
  // ৬. মাসিক ১–৩১ শিট ব্যাকআপ (যদি পাঠানো হয়)
  var monthlySheetsCount = 0;
  if (data.monthlyMatrices && data.monthlyMatrices.length > 0) {
    monthlySheetsCount = syncMonthlyMatrices(data.monthlyMatrices);
  }
  
  return {
    membersCount: data.members ? data.members.length : 0,
    collectionsCount: data.collections ? data.collections.length : 0,
    loansCount: data.loans ? data.loans.length : 0,
    dailySheetUpdated: dailySheetUpdated,
    monthlySheetsCount: monthlySheetsCount
  };
}

/**
 * আজকের বা নির্বাচিত তারিখের পরিপাটি দৈনিক কালেকশন শিট (দৈনিক_কালেকশন_শিট) আপডেট করা
 */
function syncDailySheet(daily) {
  if (!daily) return false;
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEETS.DAILY_SHEET);
  if (!sheet) {
    sheet = ss.insertSheet(SHEETS.DAILY_SHEET);
  } else {
    sheet.clear();
  }

  var rows = daily.rows || [];
  var totalCols = 10;
  var dateStr = daily.date || Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');

  // Row 1: Title Banner
  var titleRow = new Array(totalCols).fill('');
  titleRow[0] = 'শিলক বাজার ব্যবসায়ী সমিতি — দৈনিক কালেকশন শিট (' + dateStr + ')';
  sheet.appendRow(titleRow);
  sheet.getRange(1, 1, 1, totalCols).merge();
  var r1 = sheet.getRange(1, 1, 1, totalCols);
  r1.setBackground('#065f46');
  r1.setFontColor('#ffffff');
  r1.setFontWeight('bold');
  r1.setFontSize(13);
  r1.setHorizontalAlignment('center');

  // Row 2: Daily Summary Strip
  var totalTarget = Number(daily.totalTarget) || 0;
  var totalCollected = Number(daily.totalCollected) || 0;
  var totalDue = Number(daily.totalDue) || Math.max(0, totalTarget - totalCollected);
  var summaryRow = [
    'তারিখ: ' + dateStr,
    '',
    'মোট সদস্য: ' + rows.length + ' জন',
    '',
    'মোট টার্গেট: ৳' + totalTarget,
    'মোট আদায়: ৳' + totalCollected,
    'মোট বকেয়া: ৳' + totalDue,
    '',
    'আপডেট: ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'HH:mm:ss'),
    ''
  ];
  sheet.appendRow(summaryRow);
  var r2 = sheet.getRange(2, 1, 1, totalCols);
  r2.setBackground('#fef3c7');
  r2.setFontColor('#0f172a');
  r2.setFontWeight('bold');
  r2.setFontSize(10);

  // Row 3: Column Headers
  var headers = ['ক্রমিক (#)', 'সদস্য কোড', 'সদস্যের নাম', 'প্রতিষ্ঠানের নাম', 'দৈনিক টার্গেট (৳)', 'আদায়কৃত টাকা (৳)', 'বকেয়া (৳)', 'স্ট্যাটাস', 'কালেকশন ম্যান', 'এন্ট্রি টাইমস্ট্যাম্প'];
  sheet.appendRow(headers);
  var r3 = sheet.getRange(3, 1, 1, totalCols);
  r3.setBackground('#0f766e');
  r3.setFontColor('#ffffff');
  r3.setFontWeight('bold');
  r3.setFontSize(10);
  r3.setHorizontalAlignment('center');

  if (rows.length > 0) {
    var grid = [];
    var statusBgs = [];
    rows.forEach(function(row) {
      grid.push([
        row.sl || '',
        row.id || '',
        row.name || '',
        row.shop || '',
        Number(row.target) || 0,
        Number(row.collected) || 0,
        Number(row.due) || 0,
        row.status || 'বকেয়া',
        row.collector || '-',
        row.timestamp || '-'
      ]);
      if (row.status === 'পরিশোধিত') {
        statusBgs.push(['#d1fae5']);
      } else if (row.status === 'আংশিক') {
        statusBgs.push(['#fef3c7']);
      } else {
        statusBgs.push(['#fee2e2']);
      }
    });

    sheet.getRange(4, 1, grid.length, totalCols).setValues(grid);
    sheet.getRange(4, 8, grid.length, 1).setBackgrounds(statusBgs).setHorizontalAlignment('center').setFontWeight('bold');

    // Footer Total Row
    var footerRowIdx = 4 + grid.length;
    var footerRow = ['', '', '', 'মোট হিসাব (TOTAL):', totalTarget, totalCollected, totalDue, '', '', 'স্বয়ংক্রিয় ডেইলি শিট'];
    sheet.getRange(footerRowIdx, 1, 1, totalCols).setValues([footerRow]);
    var fRange = sheet.getRange(footerRowIdx, 1, 1, totalCols);
    fRange.setBackground('#0f172a');
    fRange.setFontColor('#ffffff');
    fRange.setFontWeight('bold');
  }

  sheet.setFrozenRows(3);
  return true;
}

/**
 * মাসিক ১-৩১ শিট (Month-YYYY: January..December) হুবহু অ্যাপের ফরম্যাটে তৈরি ও আপডেট করা
 */
function syncMonthlyMatrices(matrices) {
  if (!matrices || matrices.length === 0) return 0;
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var count = 0;
  var maxMemberRows = 0;

  matrices.forEach(function(m) {
    var tabName = m.sheetTabName || m.monthTitle || ('Month-' + m.year);
    var sheet = ss.getSheetByName(tabName);
    if (!sheet) {
      sheet = ss.insertSheet(tabName);
    } else {
      sheet.clear();
    }

    var daysInMonth = Number(m.daysInMonth) || 31;
    var activeCutoff = Number(m.activeDayCutoff) || 0;
    var offSet = {};
    (m.offDayNumbers || []).forEach(function(dNum) {
      offSet[Number(dNum)] = true;
    });
    // Daily Target, Sl, Name, 1..daysInMonth, Monthly Total, Monthly Due, Unpaid Days, Unpaid Dates
    var totalCols = 3 + daysInMonth + 4;

    // Row 1: Daily Target (merged A1:A2) + Bazar Samithi-YYYY Banner
    var titleRow = new Array(totalCols).fill('');
    titleRow[0] = 'Daily\\nTarget';
    titleRow[3] = 'Bazar Samithi-' + m.year;

    // Row 2: Column Headers
    var headerRow = ['', 'Sl', 'Name'];
    for (var d = 1; d <= daysInMonth; d++) {
      headerRow.push(d);
    }
    headerRow.push('Monthly Total', 'Monthly Due', 'Unpaid Days', 'Unpaid Dates');

    // Row 3: Peach Month Header
    var monthRow = new Array(totalCols).fill('');
    monthRow[0] = m.banglaSubtitle || (m.monthTitle || tabName);
    monthRow[3] = m.monthTitle || tabName;

    sheet.getRange(1, 1, 3, totalCols).setValues([titleRow, headerRow, monthRow]);

    // Merge & Style Rows 1-3 cleanly
    sheet.getRange(1, 1, 2, 1).merge()
      .setBackground('#f1f5f9')
      .setFontWeight('bold')
      .setFontSize(10)
      .setHorizontalAlignment('center')
      .setVerticalAlignment('middle');

    sheet.getRange(1, 2, 1, 2).merge().setBackground('#ffff00');
    sheet.getRange(1, 4, 1, totalCols - 3).merge()
      .setBackground('#ffff00')
      .setFontWeight('bold')
      .setFontSize(13)
      .setHorizontalAlignment('center')
      .setVerticalAlignment('middle');

    sheet.getRange(2, 2, 1, totalCols - 1)
      .setBackground('#ffff00')
      .setFontWeight('bold')
      .setFontSize(10)
      .setHorizontalAlignment('center');
    sheet.getRange(2, 3).setHorizontalAlignment('left');

    sheet.getRange(3, 1, 1, 3).merge()
      .setBackground('#f9cb9c')
      .setFontWeight('bold')
      .setFontSize(10)
      .setHorizontalAlignment('center');
    sheet.getRange(3, 4, 1, totalCols - 3).merge()
      .setBackground('#f9cb9c')
      .setFontWeight('bold')
      .setFontSize(11)
      .setHorizontalAlignment('center');

    var dataRows = m.rows || [];
    if (dataRows.length > maxMemberRows) {
      maxMemberRows = dataRows.length;
    }

    if (dataRows.length > 0) {
      var gridValues = [];
      var bgGrid = [];
      var dayFooterTotals = new Array(daysInMonth).fill(0);
      var grandTotal = 0;
      var grandDue = 0;

      dataRows.forEach(function(row) {
        var vals = [row.dailyTarget || 0, row.sl || 0, row.name || ''];
        var rowBgs = ['#ffffff', '#ffffff', '#cfe2f3'];

        for (var i = 0; i < daysInMonth; i++) {
          var dayNum = i + 1;
          var amt = (row.days && row.days[i]) ? Number(row.days[i]) : 0;
          dayFooterTotals[i] += amt;
          if (offSet[dayNum]) {
            vals.push('OFF');
            rowBgs.push('#e2e8f0');
          } else if (amt > 0) {
            vals.push(amt);
            rowBgs.push('#ffffff');
          } else if (activeCutoff > 0 && dayNum <= activeCutoff) {
            vals.push('');
            rowBgs.push('#ffff00');
          } else {
            vals.push('');
            rowBgs.push('#f8fafc');
          }
        }

        var mTot = Number(row.monthlyTotal) || 0;
        var mDue = Number(row.monthlyDue) || 0;
        var unpaidCnt = Number(row.unpaidDaysCount) || 0;
        var unpaidTxt = row.unpaidDatesText || '-';
        grandTotal += mTot;
        grandDue += mDue;
        vals.push(mTot, mDue, unpaidCnt, unpaidTxt);
        rowBgs.push(
          '#f8fafc',
          mDue < 0 ? '#fef2f2' : mDue > 0 ? '#ecfdf5' : '#ffffff',
          unpaidCnt > 0 ? '#fef2f2' : '#ecfdf5',
          unpaidCnt > 0 ? '#fffbeb' : '#ecfdf5'
        );

        gridValues.push(vals);
        bgGrid.push(rowBgs);
      });

      var bodyRange = sheet.getRange(4, 1, gridValues.length, totalCols);
      bodyRange.setValues(gridValues);
      bodyRange.setBackgrounds(bgGrid);
      sheet.getRange(4, 2, gridValues.length, 1).setHorizontalAlignment('center').setFontWeight('bold');
      sheet.getRange(4, 3, gridValues.length, 1).setHorizontalAlignment('left').setFontWeight('bold');
      sheet.getRange(4, totalCols - 3, gridValues.length, 3).setFontWeight('bold').setHorizontalAlignment('right');
      sheet.getRange(4, totalCols - 1, gridValues.length, 1).setHorizontalAlignment('center');
      sheet.getRange(4, totalCols, gridValues.length, 1).setHorizontalAlignment('left').setFontSize(9);

      // Footer Total Row
      var footerRow = ['', '', 'মোট (' + dataRows.length + ' জন)'];
      for (var j = 0; j < daysInMonth; j++) {
        footerRow.push(dayFooterTotals[j] > 0 ? dayFooterTotals[j] : '-');
      }
      footerRow.push(grandTotal, grandDue, '', 'বকেয়া তারিখসমূহ');
      var footerRowIdx = 4 + gridValues.length;
      var fRange = sheet.getRange(footerRowIdx, 1, 1, totalCols);
      fRange.setValues([footerRow]);
      fRange.setBackground('#0f172a');
      fRange.setFontColor('#ffffff');
      fRange.setFontWeight('bold');

      // Clean spreadsheet grid borders
      sheet.getRange(1, 1, footerRowIdx, totalCols).setBorder(true, true, true, true, true, true, '#94a3b8', SpreadsheetApp.BorderStyle.SOLID);
    }

    sheet.setColumnWidth(1, 65);
    sheet.setColumnWidth(2, 42);
    sheet.setColumnWidth(3, 165);
    if (typeof sheet.setColumnWidths === 'function') {
      sheet.setColumnWidths(4, daysInMonth, 46);
    } else {
      for (var colIdx = 4; colIdx <= 3 + daysInMonth; colIdx++) {
        sheet.setColumnWidth(colIdx, 46);
      }
    }
    sheet.setColumnWidth(totalCols - 3, 95);
    sheet.setColumnWidth(totalCols - 2, 90);
    sheet.setColumnWidth(totalCols - 1, 82);
    sheet.setColumnWidth(totalCols, 175);

    sheet.setFrozenRows(3);
    sheet.setFrozenColumns(3);
    count++;
  });

  syncMonthlyDashboardTab(ss, matrices, maxMemberRows);
  return count;
}

/**
 * কলাম সংখ্যা (1-indexed) থেকে কলাম অক্ষর (A, B..AL) রূপান্তর
 */
function colToLetter(colIdx) {
  var letter = '';
  var temp = colIdx;
  while (temp > 0) {
    var rem = (temp - 1) % 26;
    letter = String.fromCharCode(65 + rem) + letter;
    temp = Math.floor((temp - 1) / 26);
  }
  return letter;
}

/**
 * গুগল শিটের মেন্যু থেকে সরাসরি মাসিক_ড্যাশবোর্ড রিফ্রেশ করার ফাংশন
 */
function refreshDashboardFromMenu() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var monthTabRegex = /^(January|February|March|April|May|June|July|August|September|October|November|December)-(\\d{4})$/;
  var syntheticMatrices = [];
  var maxRows = 0;

  ss.getSheets().forEach(function(sh) {
    var m = sh.getName().match(monthTabRegex);
    if (m) {
      var lastRow = Math.max(0, sh.getLastRow() - 4);
      if (lastRow > maxRows) maxRows = lastRow;
      syntheticMatrices.push({
        sheetTabName: sh.getName(),
        year: m[2],
        monthIndex: [
          'January', 'February', 'March', 'April', 'May', 'June',
          'July', 'August', 'September', 'October', 'November', 'December'
        ].indexOf(m[1]),
        rows: []
      });
    }
  });

  if (syntheticMatrices.length === 0) {
    syntheticMatrices.push({
      sheetTabName: 'January-' + new Date().getFullYear(),
      year: String(new Date().getFullYear()),
      monthIndex: new Date().getMonth(),
      rows: []
    });
  }

  syncMonthlyDashboardTab(ss, syntheticMatrices, maxRows, true);
}

/**
 * ইন্টারেক্টিভ মাসিক ড্যাশবোর্ড (মাসিক_ড্যাশবোর্ড) —
 * প্রথমে সাল (Year) এবং পরে মাস (Month) সিলেক্ট করলেই ওই মাসের সম্পূর্ণ ১–৩১ শিট,
 * প্রতিদিনের মোট আদায় ও কার কত বকেয়া/কোন কোন তারিখে বাকি সব সাথে সাথে সামনে চলে আসবে।
 */
function syncMonthlyDashboardTab(ss, matrices, maxMemberRows, forceFullRebuild) {
  if (!matrices || matrices.length === 0) return;

  var dashName = SHEETS.MONTHLY_DASHBOARD || 'মাসিক_ড্যাশবোর্ড';
  var dashSheet = ss.getSheetByName(dashName);
  var DASH_MARKER = 'DASH_V2027_6';

  var existingYear = '';
  var existingMonth = '';
  var existingMarker = '';
  var existingD2 = '';
  if (dashSheet) {
    try {
      existingYear = String(dashSheet.getRange('C2').getValue() || '').trim();
      existingMonth = String(dashSheet.getRange('G2').getValue() || '').trim();
      existingD2 = String(dashSheet.getRange('D2').getValue() || '').trim();
      existingMarker = String(dashSheet.getRange('AR13').getValue() || '').trim();
    } catch (e) {
      existingYear = '';
      existingMonth = '';
      existingD2 = '';
      existingMarker = '';
    }
  }

  var EN_MONTHS = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  // Collect all available years from existing Month-YYYY tabs + current matrices + 2026/2027
  var targetYear = String(matrices[0].year || new Date().getFullYear());
  var yearSet = {};
  yearSet['2026'] = true;
  yearSet['2027'] = true;
  yearSet[targetYear] = true;
  var gidLookupRows = [];
  var allSheets = ss.getSheets();
  var monthTabRegex = /^(January|February|March|April|May|June|July|August|September|October|November|December)-(\\d{4})$/;
  allSheets.forEach(function(sh) {
    var sName = sh.getName();
    var m = sName.match(monthTabRegex);
    if (m) {
      yearSet[m[2]] = true;
      gidLookupRows.push([sName, '#gid=' + sh.getSheetId()]);
    }
  });
  var availableYearsList = Object.keys(yearSet).sort();

  var needRebuild =
    Boolean(forceFullRebuild) ||
    !dashSheet ||
    matrices.length > 1 ||
    existingMarker !== DASH_MARKER ||
    !existingYear ||
    !existingMonth ||
    !existingD2;

  if (!needRebuild && dashSheet) {
    var currentLastRow = dashSheet.getLastRow();
    if (currentLastRow < 9 + maxMemberRows) {
      needRebuild = true;
    }
  }

  // Fast incremental refresh (daily collection auto-sync): preserve selection & update hidden gid map
  if (!needRebuild && dashSheet) {
    try {
      if (dashSheet.getMaxColumns() < 44) {
        dashSheet.insertColumnsAfter(dashSheet.getMaxColumns(), 44 - dashSheet.getMaxColumns());
      }
      if (gidLookupRows.length > 0) {
        dashSheet.getRange(1, 42, 1, 2).setValues([['TabName', 'GidUrl']]);
        dashSheet.getRange(2, 42, gidLookupRows.length, 2).setValues(gidLookupRows);
      }
      dashSheet.getRange('C2').setDataValidation(
        SpreadsheetApp.newDataValidation()
          .requireValueInList(availableYearsList, true)
          .setAllowInvalid(true)
          .build()
      );
    } catch (fastErr) {}
    return;
  }

  // Smart defaults: preserve valid selections, or select latest active month of targetYear
  var defaultYear = (existingYear && yearSet[existingYear]) ? existingYear : targetYear;
  var defaultMonth = '';
  if (existingMonth && EN_MONTHS.indexOf(existingMonth) !== -1) {
    defaultMonth = existingMonth;
  }
  if (!defaultMonth) {
    for (var i = matrices.length - 1; i >= 0; i--) {
      var mat = matrices[i];
      var hasDeposits = (mat.rows || []).some(function(r) { return Number(r.monthlyTotal) > 0; });
      if (hasDeposits) {
        defaultMonth = EN_MONTHS[mat.monthIndex] || '';
        break;
      }
    }
  }
  if (!defaultMonth) {
    var curMonthIdx = new Date().getMonth();
    defaultMonth = EN_MONTHS[curMonthIdx] || 'January';
  }

  if (!dashSheet) {
    dashSheet = ss.insertSheet(dashName, 0);
  } else {
    // CRITICAL: Clear DataValidations, Frozen Panes, and Conditional Formatting BEFORE clearing & writing new values
    dashSheet.setFrozenRows(0);
    dashSheet.setFrozenColumns(0);
    dashSheet.getRange(1, 1, dashSheet.getMaxRows(), dashSheet.getMaxColumns()).clearDataValidations();
    dashSheet.clearConditionalFormatRules();
    dashSheet.clear();
    SpreadsheetApp.flush();
  }

  var totalCols = 38; // A..AL (Daily Target, Sl, Name, 1..31, Monthly Total, Monthly Due, Unpaid Days, Unpaid Dates)
  if (dashSheet.getMaxColumns() < 44) {
    dashSheet.insertColumnsAfter(dashSheet.getMaxColumns(), 44 - dashSheet.getMaxColumns());
  }

  // Write hidden Sheet Tab -> #gid lookup in AP:AQ (cols 42-43) and EN_MONTHS + marker in AR (col 44)
  dashSheet.getRange(1, 42, 1, 2).setValues([['TabName', 'GidUrl']]);
  if (gidLookupRows.length > 0) {
    dashSheet.getRange(2, 42, gidLookupRows.length, 2).setValues(gidLookupRows);
  }
  var arColValues = EN_MONTHS.map(function(mName) { return [mName]; });
  arColValues.push([DASH_MARKER]);
  dashSheet.getRange(1, 44, arColValues.length, 1).setValues(arColValues);
  try {
    dashSheet.hideColumns(42, 3);
  } catch (e) {}

  // Row 1: Title Banner
  var r1Arr = new Array(totalCols).fill('');
  r1Arr[0] = 'শিলক বাজার ব্যবসায়ী সমিতি — সাল ও মাস অনুযায়ী সম্পূর্ণ শিট ড্যাশবোর্ড';
  dashSheet.getRange(1, 1, 1, totalCols).setValues([r1Arr]);
  dashSheet.getRange(1, 1, 1, 17).merge()
    .setBackground('#065f46')
    .setFontColor('#ffffff')
    .setFontWeight('bold')
    .setFontSize(13)
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle');
  dashSheet.getRange(1, 18, 1, totalCols - 17).setBackground('#065f46');
  dashSheet.setRowHeight(1, 34);

  // Row 2: 1. Year Dropdown (C2) -> 2. Month Dropdown (G2) -> Selected Tab (J2) -> Direct Jump Hyperlink (M2:Q2)
  var r2Arr = new Array(totalCols).fill('');
  r2Arr[0] = '১. সাল (Year) ▶';
  r2Arr[2] = defaultYear;
  r2Arr[3] = '২. মাস (Month) ▶';
  r2Arr[6] = defaultMonth;
  r2Arr[9] = '=G2&"-"&C2';
  r2Arr[12] = '=IFERROR(HYPERLINK(VLOOKUP($J$2,$AP$2:$AQ$300,2,FALSE),"📄 "&$J$2&" মূল শিটে যান ▶"),"⚠️ "&$J$2&" এখনো সিঙ্ক হয়নি")';
  r2Arr[17] = '👆 প্রথমে সাল (C2) ও পরে মাস (G2) সিলেক্ট করলেই নিচে ওই মাসের সম্পূর্ণ ১–৩১ শিট দেখাবে।';
  dashSheet.getRange(2, 1, 1, totalCols).setValues([r2Arr]);

  dashSheet.getRange(2, 1, 1, 2).merge()
    .setBackground('#fef3c7')
    .setFontColor('#92400e')
    .setFontWeight('bold')
    .setHorizontalAlignment('right')
    .setVerticalAlignment('middle');

  var yearCell = dashSheet.getRange('C2');
  yearCell
    .setBackground('#ffff00')
    .setFontColor('#0f172a')
    .setFontWeight('bold')
    .setFontSize(12)
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle')
    .setBorder(true, true, true, true, false, false, '#047857', SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
  yearCell.setDataValidation(
    SpreadsheetApp.newDataValidation()
      .requireValueInList(availableYearsList, true)
      .setAllowInvalid(true)
      .build()
  );

  dashSheet.getRange(2, 4, 1, 3).merge()
    .setBackground('#fef3c7')
    .setFontColor('#92400e')
    .setFontWeight('bold')
    .setHorizontalAlignment('right')
    .setVerticalAlignment('middle');

  dashSheet.getRange(2, 7, 1, 3).merge();
  var monthCell = dashSheet.getRange('G2');
  monthCell
    .setBackground('#ffff00')
    .setFontColor('#0f172a')
    .setFontWeight('bold')
    .setFontSize(12)
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle')
    .setBorder(true, true, true, true, false, false, '#047857', SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
  monthCell.setDataValidation(
    SpreadsheetApp.newDataValidation()
      .requireValueInList(EN_MONTHS, true)
      .setAllowInvalid(true)
      .build()
  );

  dashSheet.getRange(2, 10, 1, 3).merge()
    .setBackground('#ecfdf5')
    .setFontColor('#065f46')
    .setFontWeight('bold')
    .setFontSize(11)
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle');

  dashSheet.getRange(2, 13, 1, 5).merge()
    .setBackground('#e0f2fe')
    .setFontColor('#0369a1')
    .setFontWeight('bold')
    .setFontSize(10)
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle');

  dashSheet.getRange(2, 18, 1, totalCols - 17).merge()
    .setBackground('#f0fdf4')
    .setFontColor('#166534')
    .setFontSize(9)
    .setFontWeight('bold')
    .setHorizontalAlignment('left')
    .setVerticalAlignment('middle');
  dashSheet.setRowHeight(2, 34);

  // Row 4-5: Dynamic Selected Month Summary KPI Cards (referencing $J$2 = Month-Year)
  var kpiHdrRow = new Array(totalCols).fill('');
  kpiHdrRow[0] = 'নির্বাচিত শিট';
  kpiHdrRow[3] = 'মোট সদস্য (জন)';
  kpiHdrRow[6] = 'মাসে মোট জমা (৳)';
  kpiHdrRow[10] = 'মাসের বকেয়া/ব্যালেন্স (৳)';
  kpiHdrRow[14] = 'বকেয়া সদস্য (জন)';
  kpiHdrRow[17] = 'হলুদ ঘর = টাকা বাকি (খালি) | সাদা ঘর = জমা হয়েছে | OFF = ছুটি';

  var kpiValRow = new Array(totalCols).fill('');
  kpiValRow[0] = '=$J$2';
  kpiValRow[3] = '=IFERROR(COUNT(INDIRECT("\\'"&$J$2&"\\'!B4:B500")),0)';
  kpiValRow[6] = '=IFERROR(INDEX(INDIRECT("\\'"&$J$2&"\\'!A1:AN500"),4+COUNT(INDIRECT("\\'"&$J$2&"\\'!B4:B500")),MATCH("Monthly Total",INDIRECT("\\'"&$J$2&"\\'!2:2"),0)),0)';
  kpiValRow[10] = '=IFERROR(INDEX(INDIRECT("\\'"&$J$2&"\\'!A1:AN500"),4+COUNT(INDIRECT("\\'"&$J$2&"\\'!B4:B500")),MATCH("Monthly Due",INDIRECT("\\'"&$J$2&"\\'!2:2"),0)),0)';
  kpiValRow[14] = '=IFERROR(COUNTIF(INDIRECT("\\'"&$J$2&"\\'!"&SUBSTITUTE(ADDRESS(1,MATCH("Unpaid Days",INDIRECT("\\'"&$J$2&"\\'!2:2"),0),4),"1","")&"4:"&SUBSTITUTE(ADDRESS(1,MATCH("Unpaid Days",INDIRECT("\\'"&$J$2&"\\'!2:2"),0),4),"1","")&(3+MAX(1,COUNT(INDIRECT("\\'"&$J$2&"\\'!B4:B500"))))),">0"),0)';
  kpiValRow[17] = 'নিচে নির্বাচিত মাসের সম্পূর্ণ ১–৩১ শিট প্রদর্শিত হচ্ছে';

  dashSheet.getRange(4, 1, 2, totalCols).setValues([kpiHdrRow, kpiValRow]);
  dashSheet.getRange(4, 1, 1, 3).merge().setBackground('#1e293b').setFontColor('#ffffff').setFontWeight('bold').setHorizontalAlignment('center');
  dashSheet.getRange(4, 4, 1, 3).merge().setBackground('#0f766e').setFontColor('#ffffff').setFontWeight('bold').setHorizontalAlignment('center');
  dashSheet.getRange(4, 7, 1, 4).merge().setBackground('#047857').setFontColor('#ffffff').setFontWeight('bold').setHorizontalAlignment('center');
  dashSheet.getRange(4, 11, 1, 4).merge().setBackground('#be123c').setFontColor('#ffffff').setFontWeight('bold').setHorizontalAlignment('center');
  dashSheet.getRange(4, 15, 1, 3).merge().setBackground('#b45309').setFontColor('#ffffff').setFontWeight('bold').setHorizontalAlignment('center');
  dashSheet.getRange(4, 18, 1, totalCols - 17).merge().setBackground('#f8fafc').setFontColor('#475569').setFontWeight('bold').setFontSize(9).setHorizontalAlignment('left');

  dashSheet.getRange(5, 1, 1, 3).merge().setBackground('#f8fafc').setFontSize(11).setFontWeight('bold').setHorizontalAlignment('center');
  dashSheet.getRange(5, 4, 1, 3).merge().setBackground('#f0fdfa').setFontSize(12).setFontWeight('bold').setHorizontalAlignment('center');
  dashSheet.getRange(5, 7, 1, 4).merge().setBackground('#ecfdf5').setFontColor('#065f46').setFontSize(13).setFontWeight('bold').setHorizontalAlignment('center');
  dashSheet.getRange(5, 11, 1, 4).merge().setBackground('#fef2f2').setFontColor('#9f1239').setFontSize(13).setFontWeight('bold').setHorizontalAlignment('center');
  dashSheet.getRange(5, 15, 1, 3).merge().setBackground('#fffbeb').setFontColor('#92400e').setFontSize(12).setFontWeight('bold').setHorizontalAlignment('center');
  dashSheet.getRange(5, 18, 1, totalCols - 17).merge().setBackground('#f8fafc').setFontColor('#0f172a').setFontWeight('bold').setFontSize(9).setHorizontalAlignment('left');
  dashSheet.getRange(4, 1, 2, 17).setBorder(true, true, true, true, true, true, '#cbd5e1', SpreadsheetApp.BorderStyle.SOLID);
  dashSheet.setRowHeight(5, 28);

  // Row 7-9: Full Monthly Sheet Headers + Daily Totals Strip (Exact Selected Month Sheet!)
  var r7Arr = new Array(totalCols).fill('');
  r7Arr[0] = 'Daily\\nTarget';
  r7Arr[1] = '=$J$2';
  r7Arr[3] = '="Bazar Samithi-"&$C$2&"   |   "&$J$2&" (সম্পূর্ণ মাসিক শিট)"';

  var r8Arr = ['', 'Sl', 'Name'];
  for (var d = 1; d <= 31; d++) {
    r8Arr.push('=IF(' + d + '<=DAY(EOMONTH(DATE(VALUE($C$2),MATCH($G$2,$AR$1:$AR$12,0),1),0)),' + d + ',"")');
  }
  r8Arr.push('Monthly Total', 'Monthly Due', 'Unpaid Days', 'Unpaid Dates');

  // Row 9: Daily Totals & Monthly Summary row (pinned right above members!)
  var r9Arr = ['প্রতিদিনের মোট আদায় ➔', '', ''];
  for (var d2 = 1; d2 <= 31; d2++) {
    var colLet = colToLetter(3 + d2);
    r9Arr.push(
      '=IF(' + colLet + '8="","",IFERROR(INDEX(INDIRECT("\\'"&$J$2&"\\'!A1:AN500"),4+COUNT(INDIRECT("\\'"&$J$2&"\\'!B4:B500")),MATCH(' + colLet + '8,INDIRECT("\\'"&$J$2&"\\'!2:2"),0)),"-"))'
    );
  }
  r9Arr.push('=G5', '=K5', '=O5', 'বকেয়া তারিখসমূহ');

  dashSheet.getRange(7, 1, 3, totalCols).setValues([r7Arr, r8Arr, r9Arr]);

  dashSheet.getRange(7, 1, 2, 1).merge()
    .setBackground('#f1f5f9')
    .setFontWeight('bold')
    .setFontSize(10)
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle');
  dashSheet.getRange(7, 2, 1, 2).merge()
    .setBackground('#ffff00')
    .setFontWeight('bold')
    .setFontSize(10)
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle');
  dashSheet.getRange(7, 4, 1, totalCols - 3).merge()
    .setBackground('#ffff00')
    .setFontWeight('bold')
    .setFontSize(12)
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle');

  dashSheet.getRange(8, 2, 1, totalCols - 1)
    .setBackground('#ffff00')
    .setFontWeight('bold')
    .setFontSize(10)
    .setHorizontalAlignment('center');
  dashSheet.getRange(8, 3).setHorizontalAlignment('left');

  dashSheet.getRange(9, 1, 1, 3).merge()
    .setBackground('#0f172a')
    .setFontColor('#fde68a')
    .setFontWeight('bold')
    .setFontSize(10)
    .setHorizontalAlignment('right');
  dashSheet.getRange(9, 4, 1, 31)
    .setBackground('#0f172a')
    .setFontColor('#ffffff')
    .setFontWeight('bold')
    .setFontSize(9)
    .setHorizontalAlignment('right');
  dashSheet.getRange(9, 35, 1, 4)
    .setBackground('#0f172a')
    .setFontColor('#6ee7b7')
    .setFontWeight('bold')
    .setFontSize(10)
    .setHorizontalAlignment('right');
  dashSheet.getRange(9, 38).setHorizontalAlignment('left').setFontColor('#fde68a');

  // Row 10+: Dynamic Full Member 1-31 Rows from $J$2
  var slotCount = Math.max(maxMemberRows + 6, 40);
  var refExpr = 'INDIRECT("\\'"&$J$2&"\\'!A1:AN500")';
  var hdrExpr = 'INDIRECT("\\'"&$J$2&"\\'!2:2")';
  var activeLimitExpr = '3+COUNT(INDIRECT("\\'"&$J$2&"\\'!B4:B500"))';

  var memberGrid = [];
  for (var idx = 0; idx < slotCount; idx++) {
    var sheetRowExpr = 'ROW()-6'; // Row 10 maps to Row 4 in Month-YYYY
    var rowFormulas = [
      '=IFERROR(IF(' + sheetRowExpr + '<=' + activeLimitExpr + ',INDEX(' + refExpr + ',' + sheetRowExpr + ',1),""),"")',
      '=IFERROR(IF(' + sheetRowExpr + '<=' + activeLimitExpr + ',INDEX(' + refExpr + ',' + sheetRowExpr + ',2),""),"")',
      '=IFERROR(IF(' + sheetRowExpr + '<=' + activeLimitExpr + ',INDEX(' + refExpr + ',' + sheetRowExpr + ',3),""),"")'
    ];
    for (var dayCol = 1; dayCol <= 31; dayCol++) {
      var dColLet = colToLetter(3 + dayCol);
      var cellIdxExpr = 'INDEX(' + refExpr + ',' + sheetRowExpr + ',' + (3 + dayCol) + ')';
      rowFormulas.push(
        '=IFERROR(IF(AND(' + dColLet + '$8<>"",' + sheetRowExpr + '<=' + activeLimitExpr + '),IF(' + cellIdxExpr + '="","", ' + cellIdxExpr + '),""),"")'
      );
    }
    rowFormulas.push(
      '=IFERROR(IF(' + sheetRowExpr + '<=' + activeLimitExpr + ',INDEX(' + refExpr + ',' + sheetRowExpr + ',MATCH("Monthly Total",' + hdrExpr + ',0)),""),"")',
      '=IFERROR(IF(' + sheetRowExpr + '<=' + activeLimitExpr + ',INDEX(' + refExpr + ',' + sheetRowExpr + ',MATCH("Monthly Due",' + hdrExpr + ',0)),""),"")',
      '=IFERROR(IF(' + sheetRowExpr + '<=' + activeLimitExpr + ',INDEX(' + refExpr + ',' + sheetRowExpr + ',MATCH("Unpaid Days",' + hdrExpr + ',0)),""),"")',
      '=IFERROR(IF(' + sheetRowExpr + '<=' + activeLimitExpr + ',INDEX(' + refExpr + ',' + sheetRowExpr + ',MATCH("Unpaid Dates",' + hdrExpr + ',0)),""),"")'
    );
    memberGrid.push(rowFormulas);
  }

  dashSheet.getRange(10, 1, slotCount, totalCols).setValues(memberGrid);
  dashSheet.getRange(10, 1, slotCount, 1).setHorizontalAlignment('right').setFontWeight('bold');
  dashSheet.getRange(10, 2, slotCount, 1).setHorizontalAlignment('center').setFontWeight('bold');
  dashSheet.getRange(10, 3, slotCount, 1).setHorizontalAlignment('left').setFontWeight('bold');
  dashSheet.getRange(10, 4, slotCount, 31).setHorizontalAlignment('right').setFontSize(10);
  dashSheet.getRange(10, 35, slotCount, 3).setHorizontalAlignment('right').setFontWeight('bold');
  dashSheet.getRange(10, 37, slotCount, 1).setHorizontalAlignment('center');
  dashSheet.getRange(10, 38, slotCount, 1).setHorizontalAlignment('left').setFontSize(9);

  dashSheet.getRange(7, 1, 3 + slotCount, totalCols)
    .setBorder(true, true, true, true, true, true, '#94a3b8', SpreadsheetApp.BorderStyle.SOLID);

  // Conditional formatting: Highlight unpaid empty day cells in #ffff00, OFF in gray, Name blue, Due red/green
  try {
    var nameRange = dashSheet.getRange(10, 3, slotCount, 1);
    var daysMatrixRange = dashSheet.getRange(10, 4, slotCount, 31);
    var totalRange = dashSheet.getRange(10, 35, slotCount, 1);
    var dueRange = dashSheet.getRange(10, 36, slotCount, 1);
    var unpaidRange = dashSheet.getRange(10, 37, slotCount, 1);

    var cfRules = [
      SpreadsheetApp.newConditionalFormatRule()
        .whenCellNotEmpty()
        .setBackground('#cfe2f3')
        .setRanges([nameRange])
        .build(),
      SpreadsheetApp.newConditionalFormatRule()
        .whenCellNotEmpty()
        .setBackground('#f8fafc')
        .setRanges([totalRange])
        .build(),
      SpreadsheetApp.newConditionalFormatRule()
        .whenTextEqualTo('OFF')
        .setBackground('#e2e8f0')
        .setFontColor('#64748b')
        .setBold(true)
        .setRanges([daysMatrixRange])
        .build(),
      SpreadsheetApp.newConditionalFormatRule()
        .whenFormulaSatisfied(
          '=AND($B10<>"",D10="",D$8<>"",OR(ISNUMBER(D$9),IF(D$8="",FALSE,DATE(VALUE($C$2),MATCH($G$2,$AR$1:$AR$12,0),D$8)<=TODAY())))'
        )
        .setBackground('#ffff00')
        .setRanges([daysMatrixRange])
        .build(),
      SpreadsheetApp.newConditionalFormatRule()
        .whenNumberLessThan(0)
        .setBackground('#fef2f2')
        .setFontColor('#b91c1c')
        .setRanges([dueRange])
        .build(),
      SpreadsheetApp.newConditionalFormatRule()
        .whenNumberGreaterThan(0)
        .setBackground('#ecfdf5')
        .setFontColor('#047857')
        .setRanges([dueRange])
        .build(),
      SpreadsheetApp.newConditionalFormatRule()
        .whenNumberGreaterThan(0)
        .setBackground('#ffff00')
        .setFontColor('#9a3412')
        .setRanges([unpaidRange])
        .build()
    ];
    dashSheet.setConditionalFormatRules(cfRules);
  } catch (cfErr) {}

  // Clean Column Widths & Freeze Top 9 Rows + Left 3 Columns
  dashSheet.setColumnWidth(1, 65);
  dashSheet.setColumnWidth(2, 42);
  dashSheet.setColumnWidth(3, 165);
  if (typeof dashSheet.setColumnWidths === 'function') {
    dashSheet.setColumnWidths(4, 31, 46);
  } else {
    for (var colIdx = 4; colIdx <= 34; colIdx++) {
      dashSheet.setColumnWidth(colIdx, 46);
    }
  }
  dashSheet.setColumnWidth(35, 95);
  dashSheet.setColumnWidth(36, 90);
  dashSheet.setColumnWidth(37, 82);
  dashSheet.setColumnWidth(38, 175);

  dashSheet.setFrozenRows(9);
  dashSheet.setFrozenColumns(3);
  SpreadsheetApp.flush();
}
`;
