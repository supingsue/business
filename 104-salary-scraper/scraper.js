'use strict';

const SEARCH_ENDPOINT = 'https://www.104.com.tw/jobs/search/list';

const DEFAULT_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
  Referer: 'https://www.104.com.tw/jobs/search/',
  Accept: 'application/json, text/plain, */*',
};

const SALARY_BUCKETS = [
  { label: '未滿 3 萬', max: 30000 },
  { label: '3–4 萬', max: 40000 },
  { label: '4–5 萬', max: 50000 },
  { label: '5–6 萬', max: 60000 },
  { label: '6–8 萬', max: 80000 },
  { label: '8 萬以上', max: Infinity },
];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildSearchUrl(keyword, page) {
  const params = new URLSearchParams({
    ro: '0',
    kwop: '7',
    keyword,
    order: '15',
    asc: '0',
    page: String(page),
    mode: 's',
    jobsource: '2018indexpoc',
  });
  return `${SEARCH_ENDPOINT}?${params.toString()}`;
}

async function fetchJobPage(keyword, page) {
  const res = await fetch(buildSearchUrl(keyword, page), { headers: DEFAULT_HEADERS });
  if (!res.ok) {
    throw new Error(`104 回應狀態碼 ${res.status},可能被防爬機制擋下或網址格式已變更`);
  }
  let payload;
  try {
    payload = await res.json();
  } catch {
    throw new Error('無法解析 104 回傳內容,網站的 API 格式可能已變更');
  }
  return payload;
}

// 104 的搜尋 API 回應格式為 { data: { list: [...] } },保留陣列型態的後備解析以防格式調整
function extractJobList(payload) {
  const rawList = payload?.data?.list ?? (Array.isArray(payload?.data) ? payload.data : []);
  return rawList.map((job) => ({
    jobNo: job.jobNo ?? '',
    jobName: job.jobName ?? '',
    custName: job.custName ?? '',
    salaryDesc: job.salaryDesc ?? '',
    salaryLow: Number(job.salaryLow) || 0,
    salaryHigh: Number(job.salaryHigh) || 0,
    area: job.jobAddrNoDesc ?? '',
    edu: job.optionEdu ?? '',
    appearDate: job.appearDate ?? '',
    link: job.link?.job ? normalizeLink(job.link.job) : '',
  }));
}

function normalizeLink(link) {
  if (link.startsWith('http')) return link;
  if (link.startsWith('//')) return `https:${link}`;
  return `https://www.104.com.tw${link}`;
}

function isMonthlySalary(job) {
  return job.salaryDesc.includes('月薪') && job.salaryLow > 0;
}

async function scrapeKeyword(keyword, { pages = 5, delayMs = 800 } = {}) {
  const jobs = [];
  for (let page = 1; page <= pages; page += 1) {
    const payload = await fetchJobPage(keyword, page);
    const pageJobs = extractJobList(payload);
    if (pageJobs.length === 0) break;
    jobs.push(...pageJobs);
    if (page < pages) await sleep(delayMs);
  }
  return jobs;
}

function computeSalaryStats(jobs) {
  const monthly = jobs.filter(isMonthlySalary);
  const mids = monthly.map((job) => (job.salaryLow + (job.salaryHigh || job.salaryLow)) / 2);

  const buckets = SALARY_BUCKETS.map((b) => ({ label: b.label, count: 0 }));
  mids.forEach((mid) => {
    const idx = SALARY_BUCKETS.findIndex((b) => mid < b.max);
    buckets[idx === -1 ? buckets.length - 1 : idx].count += 1;
  });

  if (mids.length === 0) {
    return { sampleCount: 0, monthlyCount: 0, min: 0, max: 0, avg: 0, median: 0, buckets };
  }

  const sorted = [...mids].sort((a, b) => a - b);
  const avg = mids.reduce((sum, v) => sum + v, 0) / mids.length;
  const mid = sorted.length % 2 === 0
    ? (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2
    : sorted[(sorted.length - 1) / 2];

  return {
    sampleCount: jobs.length,
    monthlyCount: mids.length,
    min: Math.round(Math.min(...mids)),
    max: Math.round(Math.max(...mids)),
    avg: Math.round(avg),
    median: Math.round(mid),
    buckets,
  };
}

module.exports = { scrapeKeyword, computeSalaryStats, isMonthlySalary };
