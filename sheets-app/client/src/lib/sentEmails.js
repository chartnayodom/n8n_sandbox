// Pure classification & filtering for outbound ("Sent") rows from Email_Logs (no React, testable in Node)

export const SENT_CATEGORIES = {
  REMINDER: 'REMINDER',
  BROADCAST: 'BROADCAST',
  FORWARD: 'FORWARD',
  OTHER: 'OTHER'
};

export const SENT_CATEGORY_LABELS = {
  REMINDER: 'แจ้งเตือน R1/R2',
  BROADCAST: 'Broadcast',
  FORWARD: 'ส่งต่อบริษัทประกัน',
  OTHER: 'อื่นๆ'
};

export const sentCategoryLabel = cat => SENT_CATEGORY_LABELS[cat] || SENT_CATEGORY_LABELS.OTHER;

export const classifySentEmail = (item) => {
  const round = String(item?.mailRound || '').trim();
  const status = String(item?.status || '').trim();
  if (round.includes('ขาเข้า')) return null;
  if (/ครั้งที่\s*[12]|^R[12]\b/i.test(round)) return SENT_CATEGORIES.REMINDER;
  if (round.toUpperCase() === 'BROADCAST') return SENT_CATEGORIES.BROADCAST;
  if (round.includes('ส่งต่อบริษัทประกัน')) return SENT_CATEGORIES.FORWARD;
  if (['Sent', 'Forwarded'].includes(status)) return SENT_CATEGORIES.OTHER;
  return null;
};

export const isSentFailed = item => String(item?.status || '').trim() === 'Failed';

export const getSentEmails = (emails) => {
  if (!Array.isArray(emails)) return [];
  const out = [];
  for (let i = emails.length - 1; i >= 0; i -= 1) {
    const item = emails[i];
    const cat = classifySentEmail(item);
    if (cat !== null) out.push({ ...item, _sentCategory: cat });
  }
  return out;
};

export const countSentEmails = (sentList) => {
  const counts = { ALL: 0, REMINDER: 0, BROADCAST: 0, FORWARD: 0, FAILED: 0 };
  if (!Array.isArray(sentList)) return counts;
  counts.ALL = sentList.length;
  for (const item of sentList) {
    const cat = item?._sentCategory ?? classifySentEmail(item);
    if (cat === SENT_CATEGORIES.REMINDER) counts.REMINDER += 1;
    else if (cat === SENT_CATEGORIES.BROADCAST) counts.BROADCAST += 1;
    else if (cat === SENT_CATEGORIES.FORWARD) counts.FORWARD += 1;
    if (isSentFailed(item)) counts.FAILED += 1;
  }
  return counts;
};
