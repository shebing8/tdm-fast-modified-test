'use strict';
function fmtSize(b) {
  if (b == null) return '未知大小';
  const u = ['B', 'KB', 'MB', 'GB']; let i = 0, n = b;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return n.toFixed(i ? 1 : 0) + ' ' + u[i];
}
function tagColor(kind) {
  return { hls: '#e91e63', dash: '#9c27b0', 'video-platform': '#d32f2f', http: '#2f7be0' }[kind] || '#2f7be0';
}

const RES_GROUPS = [
  { key: 'video', label: '视频' },
  { key: 'audio', label: '音频' },
  { key: 'document', label: '文档' },
  { key: 'archive', label: '压缩包' },
  { key: 'program', label: '程序' },
  { key: 'other', label: '其他' },
];
const KIND_RANK = { 'video-platform': 0, hls: 1, dash: 2, http: 3 };

function inferCategory(r) {
  if (r.category) return r.category;
  if (r.kind === 'video-platform' || r.kind === 'hls' || r.kind === 'dash') return 'video';
  if (r.tag === '视频' || r.tag === '在线视频') return 'video';
  if (r.tag === '音频') return 'audio';
  if (r.tag === '文档') return 'document';
  if (r.tag === '压缩包') return 'archive';
  if (r.tag === '程序') return 'program';
  return 'other';
}

function sortResources(list) {
  return [...list].sort((a, b) => {
    const ka = KIND_RANK[a.kind] ?? 9;
    const kb = KIND_RANK[b.kind] ?? 9;
    if (ka !== kb) return ka - kb;
    return (b.size || 0) - (a.size || 0);
  });
}

let resources = [];
let activeCategory = 'all';
let tabId = null;
// selection is keyed by resource URL so it survives re-renders/refreshes
const selection = new Map(); // url -> boolean
const listEl = document.getElementById('list');
const tabsEl = document.getElementById('tabs');

function sig(list) { return list.map((r) => `${r.url}|${r.size || ''}|${r.filename || ''}|${r.category || ''}`).join('\n'); }

function visibleResources() {
  if (activeCategory === 'all') return resources;
  return resources.filter((r) => inferCategory(r) === activeCategory);
}

function updateActionButtons() {
  const selBtn = document.getElementById('selAll');
  const sendBtn = document.getElementById('send');
  const visible = visibleResources();
  if (selBtn) {
    const allSel = visible.length > 0 && visible.every((r) => selection.get(r.url));
    selBtn.textContent = allSel ? '取消全选' : '全选';
  }
  if (sendBtn) {
    const count = selectedItems().length;
    sendBtn.textContent = count > 0 ? `下载所选 (${count})` : '下载所选';
  }
}

function renderTabs() {
  if (!tabsEl) return;
  tabsEl.textContent = '';
  if (!resources.length) {
    tabsEl.style.display = 'none';
    activeCategory = 'all';
    return;
  }
  const counts = {};
  for (const r of resources) {
    const c = inferCategory(r);
    counts[c] = (counts[c] || 0) + 1;
  }
  if (activeCategory !== 'all' && !counts[activeCategory]) activeCategory = 'all';

  tabsEl.style.display = 'flex';
  const makeTab = (key, label, count) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tab' + (activeCategory === key ? ' active' : '');
    btn.textContent = `${label} (${count})`;
    btn.onclick = () => {
      activeCategory = key;
      draw();
    };
    tabsEl.appendChild(btn);
  };
  makeTab('all', '全部', resources.length);
  for (const g of RES_GROUPS) {
    if (counts[g.key]) makeTab(g.key, g.label, counts[g.key]);
  }
}

function renderItem(r) {
  const div = document.createElement('div');
  div.className = 'item';

  const cb = document.createElement('input');
  cb.type = 'checkbox';
  cb.checked = !!selection.get(r.url);
  cb.onchange = () => {
    selection.set(r.url, cb.checked);
    updateActionButtons();
  };
  div.appendChild(cb);

  const meta = document.createElement('div');
  meta.className = 'meta';

  const fn = document.createElement('div');
  fn.className = 'fn';
  fn.title = r.filename || '';
  fn.textContent = r.filename || 'download';
  meta.appendChild(fn);

  const sub = document.createElement('div');
  sub.className = 'sub';
  sub.title = r.url || '';
  sub.textContent = `${fmtSize(r.size)} · ${r.url || ''}`;
  meta.appendChild(sub);

  if (r.kind === 'video-platform') {
    const hint = document.createElement('div');
    hint.className = 'hintline';
    hint.textContent = '整页视频：将通过 yt-dlp 解析并选择清晰度';
    meta.appendChild(hint);
  }
  div.appendChild(meta);

  const tag = document.createElement('span');
  tag.className = 'tag';
  const color = tagColor(r.kind);
  tag.style.background = `${color}22`;
  tag.style.color = color;
  tag.textContent = r.tag || '其他';
  div.appendChild(tag);

  return div;
}

function draw() {
  renderTabs();
  listEl.textContent = '';
  if (!resources.length) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.appendChild(document.createTextNode('当前页面暂未嗅探到资源。'));
    empty.appendChild(document.createElement('br'));
    empty.appendChild(document.createTextNode('播放视频、点击下载链接，或等待播放器加载后再看。'));
    listEl.appendChild(empty);
    updateActionButtons();
    return;
  }

  if (activeCategory === 'all') {
    const buckets = new Map();
    for (const g of RES_GROUPS) buckets.set(g.key, []);
    for (const r of resources) {
      const c = inferCategory(r);
      if (!buckets.has(c)) buckets.set('other', []);
      (buckets.get(c) || buckets.get('other')).push(r);
    }
    const nonEmptyGroups = RES_GROUPS.filter((g) => (buckets.get(g.key) || []).length > 0);
    for (const g of nonEmptyGroups) {
      const items = sortResources(buckets.get(g.key));
      if (nonEmptyGroups.length > 1) {
        const gh = document.createElement('div');
        gh.className = 'group-head';
        gh.textContent = `${g.label} · ${items.length}`;
        listEl.appendChild(gh);
      }
      for (const r of items) listEl.appendChild(renderItem(r));
    }
  } else {
    const items = sortResources(visibleResources());
    for (const r of items) listEl.appendChild(renderItem(r));
  }
  updateActionButtons();
}

function selectedItems() {
  return visibleResources().filter((r) => selection.get(r.url));
}

async function init() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || tab.id == null) return;
  tabId = tab.id;
  let lastSig = null;
  const load = () => chrome.runtime.sendMessage({ type: 'getResources', tabId }, (resp) => {
    if (chrome.runtime.lastError) return;
    const next = (resp && resp.resources) || [];
    const nextSig = sig(next);
    if (nextSig === lastSig) return; // nothing changed -> don't re-render (preserves UI)
    lastSig = nextSig;
    // default new resources to selected; keep existing choices
    for (const r of next) if (!selection.has(r.url)) selection.set(r.url, true);
    // drop selections for resources no longer present
    const present = new Set(next.map((r) => r.url));
    for (const k of [...selection.keys()]) if (!present.has(k)) selection.delete(k);
    resources = next;
    draw();
  });
  load();
  setInterval(load, 1500); // live-refresh, but only re-renders when list changes

  document.getElementById('send').onclick = () => {
    const items = selectedItems();
    if (!items.length) return;
    chrome.runtime.sendMessage({ type: 'send', items }, () => window.close());
  };
  document.getElementById('selAll').onclick = () => {
    // toggle current visible category: if all selected -> deselect; else select all
    const visible = visibleResources();
    const allSel = visible.length > 0 && visible.every((r) => selection.get(r.url));
    for (const r of visible) selection.set(r.url, !allSel);
    draw();
  };
  document.getElementById('clear').onclick = () => {
    chrome.runtime.sendMessage({ type: 'clear', tabId }, () => { resources = []; selection.clear(); lastSig = null; draw(); });
  };

  // ---- takeover settings panel ----
  const CATEGORY_LABELS = {
    video: '视频', audio: '音频', archive: '压缩包', program: '程序/安装包',
    document: '文档', model: '大模型', other: '种子/磁力',
  };
  const CATEGORY_ORDER = ['video','audio','archive','program','document','model','other'];
  const DEFAULTS = {
    takeover: true,
    categories: { video:true, audio:true, archive:true, program:true, document:true, model:true, other:true },
    customExt: [], minSize: 0, blacklist: [],
  };
  const tk = document.getElementById('takeover');
  const gear = document.getElementById('gear');
  const panel = document.getElementById('settings');
  const catsEl = document.getElementById('cats');
  const customEl = document.getElementById('customExt');
  const minSizeEl = document.getElementById('minSize');
  const blacklistEl = document.getElementById('blacklist');
  const savedEl = document.getElementById('saved');

  // build category checkboxes
  for (const cat of CATEGORY_ORDER) {
    const lab = document.createElement('label');
    const cb = document.createElement('input');
    cb.type = 'checkbox'; cb.dataset.cat = cat;
    lab.appendChild(cb);
    lab.appendChild(document.createTextNode(CATEGORY_LABELS[cat]));
    catsEl.appendChild(lab);
  }

  let saveTimer = null;
  function flashSaved() {
    savedEl.textContent = '✓ 已保存';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { savedEl.textContent = ''; }, 1200);
  }
  function collectAndSave() {
    const categories = {};
    catsEl.querySelectorAll('input[data-cat]').forEach((cb) => { categories[cb.dataset.cat] = cb.checked; });
    const customExt = customEl.value.split(/[,，\s]+/).map((s) => s.trim().replace(/^\./, '').toLowerCase()).filter(Boolean);
    const minSize = Math.max(0, parseInt(minSizeEl.value, 10) || 0);
    const blacklist = (blacklistEl ? blacklistEl.value : '').split(/[,，\s\n]+/)
      .map((s) => s.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, ''))
      .filter(Boolean);
    chrome.storage.local.set({ takeover: tk.checked, categories, customExt, minSize, blacklist }, flashSaved);
  }
  function loadSettings() {
    chrome.storage.local.get(['takeover','categories','customExt','minSize','blacklist'], (r) => {
      tk.checked = (typeof r.takeover === 'boolean') ? r.takeover : DEFAULTS.takeover;
      const cats = Object.assign({}, DEFAULTS.categories, r.categories || {});
      catsEl.querySelectorAll('input[data-cat]').forEach((cb) => { cb.checked = !!cats[cb.dataset.cat]; });
      customEl.value = Array.isArray(r.customExt) ? r.customExt.join(', ') : '';
      minSizeEl.value = (typeof r.minSize === 'number') ? r.minSize : 0;
      if (blacklistEl) blacklistEl.value = Array.isArray(r.blacklist) ? r.blacklist.join(', ') : '';
    });
  }
  loadSettings();

  gear.onclick = () => panel.classList.toggle('open');
  tk.onchange = collectAndSave;
  catsEl.addEventListener('change', collectAndSave);
  customEl.addEventListener('change', collectAndSave);
  minSizeEl.addEventListener('change', collectAndSave);
  if (blacklistEl) blacklistEl.addEventListener('change', collectAndSave);
}
init();
