'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');
const { scrapeKeyword, computeSalaryStats } = require('./scraper');

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const MAX_PAGES = 5;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

function sendJson(res, statusCode, body) {
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

function serveStatic(req, res, pathname) {
  const relativePath = pathname === '/' ? 'index.html' : pathname;
  const filePath = path.normalize(path.join(PUBLIC_DIR, relativePath));

  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('找不到頁面');
      return;
    }
    const ext = path.extname(filePath);
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    res.end(data);
  });
}

async function handleScrapeRequest(req, res, query) {
  const keyword = (query.get('keyword') || '').trim();
  if (!keyword) {
    sendJson(res, 400, { error: '請提供職缺關鍵字(keyword)' });
    return;
  }

  const requestedPages = parseInt(query.get('pages'), 10);
  const pages = Number.isFinite(requestedPages)
    ? Math.min(Math.max(requestedPages, 1), MAX_PAGES)
    : MAX_PAGES;

  try {
    const jobs = await scrapeKeyword(keyword, { pages });
    const stats = computeSalaryStats(jobs);
    sendJson(res, 200, { keyword, pages, jobs, stats });
  } catch (err) {
    sendJson(res, 502, { error: err.message || '擷取失敗,請稍後再試' });
  }
}

const server = http.createServer((req, res) => {
  const requestUrl = new URL(req.url, `http://${req.headers.host}`);

  if (requestUrl.pathname === '/api/scrape') {
    handleScrapeRequest(req, res, requestUrl.searchParams);
    return;
  }

  serveStatic(req, res, requestUrl.pathname);
});

server.listen(PORT, () => {
  console.log(`104 薪資擷取工具已啟動: http://localhost:${PORT}`);
});
