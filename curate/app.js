'use strict';
const REPO = 'koheioue/koheioue.github.io', BRANCH = 'main', KEY = 'curate.githubKey.sealed';
const $ = id => document.getElementById(id);
let MODE = 'mac';
let photos = [], i = 0, sel = {}, cover = null, EDIT = null, edits = {};
const MAX = 15;
const keptIds = () => photos.map(p => p.id).filter(id => sel[id] === 'keep');
$('keyArea').addEventListener('submit', e => e.preventDefault());
const show = n => { ['s1', 's2', 's3'].forEach((s, k) => $(s).classList.toggle('hidden', k !== n - 1)); $('step').textContent = `${n} / 3`; scrollTo(0, 0); };
const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json());
const SITE = location.port === '8770' ? '/site/' : '/';
const thumb = id => { const p = photos.find(q => q.id === id); return p.url || (p.src ? SITE + p.src : `/thumb/${encodeURIComponent(id)}.jpg`); };
const oneLine = s => s.replace(/\s*\n\s*/g, ' ').trim();

(async () => {
  const forced = new URLSearchParams(location.search).get('mode');
  if (forced) MODE = forced;
  else {
    try { MODE = (await fetch('/api/status', { cache: 'no-store' })).ok ? 'mac' : 'phone'; } catch { MODE = 'phone'; }
  }
  document.body.classList.toggle('phone', MODE === 'phone');
  document.body.classList.remove('loading');
  keyUI();
  listTrips();
  if (MODE === 'mac') resume();
})();

const MEMO = 'curate.mac';
const sig = () => photos.length + ':' + (photos[0] && photos[0].pid);
setInterval(() => {
  if (MODE !== 'mac' || !photos.length || EDIT) return;
  localStorage.setItem(MEMO, JSON.stringify({ sig: sig(), sel, cover, i, edits,
    f: Object.fromEntries(['start', 'end', 'title', 'text', 'd1', 'd2', 'slug'].map(k => [k, $(k).value])) }));
}, 1000);
async function resume() {
  const s = await fetch('/api/status').then(r => r.json());
  if (s.busy) { show(1); const t = await follow($('log1'), $('prog1')); photos = t.photos; if (photos.length) begin($('start').value || photos[0].taken.slice(0, 10), photos.at(-1).taken.slice(0, 10)); return; }
  if (!s.photos.length) return;
  photos = s.photos;
  const m = JSON.parse(localStorage.getItem(MEMO) || 'null');
  if (m && m.sig === sig()) {
    sel = m.sel || {}; cover = m.cover; edits = m.edits || {}; i = Math.min(m.i || 0, photos.length - 1);
    Object.entries(m.f).forEach(([k, v]) => { $(k).value = v; });
  } else {
    $('d1').value = photos[0].taken.slice(0, 10); $('d2').value = photos.at(-1).taken.slice(0, 10);
    $('slug').value = $('d1').value.slice(0, 4) + $('d1').value.slice(5, 7) + '_';
  }
  show(2); renderDeck();
}

function prog(el, label, done, total) {
  if (!label) return el.classList.add('hidden');
  const pc = total ? Math.floor(done / total * 100) : 0;
  el.classList.remove('hidden');
  el.innerHTML = `<div class="label"><span>${label}</span><b>${total > 1 ? `${done} / ${total}　` : ''}${pc}%</b></div><div class="track"><div class="bar" style="width:${pc}%"></div></div>`;
}

async function follow(logEl, progEl) {
  for (;;) {
    const s = await fetch('/api/status').then(r => r.json());
    logEl.textContent = s.log.join('\n');
    const p = s.progress;
    prog(progEl, p && p.label, p && p.done, p && p.total);
    if (!s.busy) return s;
    await new Promise(r => setTimeout(r, 500));
  }
}
$('start').onchange = () => { if (!$('end').value || $('end').value < $('start').value) $('end').value = $('start').value; };
$('gather').onclick = async () => {
  const start = $('start').value, end = $('end').value || start;
  if (!start) return;
  $('gather').disabled = true;
  await post('/api/gather', { start, end });
  const s = await follow($('log1'), $('prog1'));
  $('gather').disabled = false;
  photos = s.photos; i = 0; sel = {}; EDIT = null; edits = {};
  if (!photos.length) return;
  begin(start, end);
};

$('pick').onchange = async e => {
  const files = [...e.target.files]; e.target.value = '';
  if (!files.length) return;
  $('pickBtn').classList.add('disabled');
  photos.forEach(p => URL.revokeObjectURL(p.url));
  photos = []; i = 0; sel = {}; EDIT = null; edits = {};
  for (const [k, f] of files.entries()) {
    prog($('prog1p'), '写真を読んでいます', k, files.length);
    try {
      const taken = (await exifDate(f)) || localISO(new Date(f.lastModified));
      const blob = await render(f, 1000, .8);
      photos.push({ id: 'p' + k, file: f, taken, url: URL.createObjectURL(blob.blob) });
    } catch (err) { console.warn(f.name, err); }
  }
  $('pickBtn').classList.remove('disabled'); prog($('prog1p'));
  if (!photos.length) return ($('log1p').textContent = '写真を読み込めませんでした');
  $('log1p').textContent = '';
  photos.sort((a, b) => (a.taken < b.taken ? -1 : a.taken > b.taken ? 1 : 0));
  begin(photos[0].taken.slice(0, 10), photos[photos.length - 1].taken.slice(0, 10));
};

let TRIPS = [];
async function listTrips() {
  try {
    const src = await fetch(SITE + 'data.js', { cache: 'no-store' }).then(r => r.text());
    TRIPS = JSON.parse(src.replace(/^window\.TRIPS=/, '').replace(/;\s*$/, ''));
  } catch { return; }
  $('tripList').innerHTML = TRIPS.map((t, k) => `<button type="button" data-k="${k}" class="${t.photos.length > MAX ? 'over' : ''}">
    <span>${t.start.slice(0, 7).replace('-', '.')}　${t.title.replace(/[<&>]/g, '')}</span><span>${t.photos.length} 枚</span></button>`).join('');
}
$('tripList').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  const t = TRIPS[+b.dataset.k];
  EDIT = t.slug;
  photos = t.photos.map(p => ({ id: p.src.split('/').pop().replace('.jpg', ''), src: p.src, w: p.w, h: p.h }));
  i = 0; sel = {};
  if (photos.length <= MAX) photos.forEach(p => { sel[p.id] = 'keep'; });
  begin(t.start, t.end);
  $('title').value = t.title; $('text').value = t.text; $('slug').value = t.slug;
  cover = t.cover.split('/').pop().replace('.jpg', '');
};

function begin(start, end) {
  $('d1').value = start; $('d2').value = end;
  if (!$('slug').value || /^\d{6}_$/.test($('slug').value)) $('slug').value = start.slice(0, 4) + start.slice(5, 7) + '_';
  cover = null;
  $('slug').readOnly = !!EDIT;
  $('save').textContent = EDIT ? 'Mac に保存' : 'Mac に保存（公開しない）';
  $('publish').classList.toggle('hidden', MODE === 'mac' && !!EDIT);
  if (!$('all').classList.contains('hidden')) $('toggleView').click();
  show(2); renderDeck();
}

function renderDeck() {
  $('kept').textContent = keptIds().length;
  $('pos').textContent = photos.length ? `${i + 1} / ${photos.length}` : '';
  if (!$('all').classList.contains('hidden')) return renderGrid();
  const p = photos[i];
  const st = p && sel[p.id];
  $('deck').innerHTML = p ? `<div class="card" id="card"><img src="${thumb(p.id)}" alt="">
    ${st ? `<span class="badge ${st}">${st === 'keep' ? '使う' : '使わない'}</span>` : ''}
    ${isEdited(edits[p.id]) ? '<span class="edited">✎</span>' : ''}
    <span class="stamp keep" id="sk">使う</span><span class="stamp skip" id="ss">使わない</span></div>` : '';
  $('editBtn').classList.toggle('hidden', !p || !!EDIT);
  [photos[i + 1], photos[i - 1]].forEach(q => { if (q) new Image().src = thumb(q.id); });
  $('prev').disabled = i <= 0; $('next').disabled = i >= photos.length - 1;
  if (p) drag($('card'));
}
function go(k) { i = Math.max(0, Math.min(photos.length - 1, k)); renderDeck(); }
function decide(keep) {
  const p = photos[i]; if (!p) return;
  sel[p.id] = keep ? 'keep' : 'skip';
  const c = $('card');
  if (c) { c.style.transform = `translateX(${keep ? 120 : -120}%) rotate(${keep ? 8 : -8}deg)`; c.style.opacity = 0; }
  setTimeout(() => (i < photos.length - 1 ? go(i + 1) : (renderDeck(), $('toggleView').click())), 180);
}
$('keep').onclick = () => decide(true);
$('skip').onclick = () => decide(false);
$('prev').onclick = () => go(i - 1);
$('next').onclick = () => go(i + 1);
$('toggleView').onclick = () => {
  const toGrid = $('all').classList.contains('hidden');
  $('all').classList.toggle('hidden', !toGrid); $('one').classList.toggle('hidden', toGrid);
  $('toggleView').textContent = toGrid ? '1枚ずつ' : '一覧';
  renderDeck();
};
function renderGrid() {
  $('pickgrid').innerHTML = photos.map((p, k) => `<figure data-k="${k}" class="${sel[p.id] || ''}">
    <img src="${thumb(p.id)}" loading="lazy" alt=""><span class="n">${k + 1}</span>${isEdited(edits[p.id]) ? '<span class="edited">✎</span>' : ''}<span class="open" data-open="${k}">⤢</span></figure>`).join('');
}

let pressT, px, py;
const cancelPress = () => { if (pressT !== 'long') { clearTimeout(pressT); pressT = null; } };
$('pickgrid').onpointerdown = e => { const f = e.target.closest('figure'); if (!f) return; px = e.clientX; py = e.clientY;
  pressT = setTimeout(() => { pressT = 'long'; openOne(+f.dataset.k); }, 550); };
$('pickgrid').onpointermove = e => { if (pressT && pressT !== 'long' && Math.hypot(e.clientX - px, e.clientY - py) > 8) cancelPress(); };
$('pickgrid').onpointerup = $('pickgrid').onpointercancel = cancelPress;
addEventListener('scroll', cancelPress, { passive: true });
$('pickgrid').oncontextmenu = e => e.preventDefault();
$('pickgrid').onclick = e => {
  if (pressT === 'long') { pressT = null; return; }
  if (e.target.dataset.open) return openOne(+e.target.dataset.open);
  const f = e.target.closest('figure'); if (!f) return;
  const id = photos[+f.dataset.k].id;
  sel[id] = sel[id] === 'keep' ? 'skip' : 'keep';
  f.className = sel[id];
  $('kept').textContent = keptIds().length;
};
function openOne(k) { i = k; if ($('one').classList.contains('hidden')) $('toggleView').click(); else renderDeck(); }
addEventListener('keydown', e => {
  if ($('s2').classList.contains('hidden') || $('one').classList.contains('hidden')) return;
  if (e.key === 'ArrowRight') decide(true);
  if (e.key === 'ArrowLeft') decide(false);
  if (e.key === 'ArrowUp' || e.key === '[') go(i - 1);
  if (e.key === 'ArrowDown' || e.key === ']') go(i + 1);
});
function drag(card) {
  let x0 = null, dx = 0;
  card.onpointerdown = e => { x0 = e.clientX; card.setPointerCapture(e.pointerId); card.style.transition = 'none'; };
  card.onpointermove = e => {
    if (x0 === null) return;
    dx = e.clientX - x0;
    card.style.transform = `translateX(${dx}px) rotate(${dx / 30}deg)`;
    $('sk').style.opacity = Math.max(0, dx / 120); $('ss').style.opacity = Math.max(0, -dx / 120);
  };
  card.onpointerup = card.onpointercancel = () => {
    card.style.transition = '';
    if (Math.abs(dx) > 90) decide(dx > 0);
    else { card.style.transform = ''; $('sk').style.opacity = $('ss').style.opacity = 0; }
    x0 = null; dx = 0;
  };
}

$('toReview').onclick = () => { const k = keptIds(); if (!k.length) return alert('「使う」写真がまだありません'); if (k.length > MAX) return alert(`1つの旅は${MAX}枚までです（今 ${k.length} 枚）`); cover = cover && k.includes(cover) ? cover : k[0]; show(3); grid(); };
$('back').onclick = () => { show(2); renderDeck(); };
function grid() {
  $('grid').innerHTML = keptIds().map(id => `<figure data-id="${id}" class="${id === cover ? 'cover' : ''}">
    <img src="${thumb(id)}" alt=""><span class="x" data-x="${id}">×</span></figure>`).join('');
}
$('grid').onclick = e => {
  const x = e.target.dataset.x;
  if (x) { sel[x] = 'skip'; if (cover === x) cover = keptIds()[0] || null; return grid(); }
  const f = e.target.closest('figure'); if (f) { cover = f.dataset.id; grid(); }
};

async function finish(push) {
  const body = { start: $('d1').value, end: $('d2').value || $('d1').value, title: oneLine($('title').value), text: oneLine($('text').value),
                 slug: $('slug').value.trim(), keep: keptIds(), cover, push,
                 edits: Object.fromEntries(keptIds().filter(id => isEdited(edits[id])).map(id => [id, edits[id]])) };
  if (!body.title) return alert('タイトルを書いてください');
  if (!body.start) return alert('日付を入れてください');
  if (body.end < body.start) return alert('おわりの日が、はじまりの日より前になっています');
  if (!/^\d{6}_[a-z0-9_]+$/.test(body.slug)) return alert('URL 用の名前は 202604_sakura のように「年月6桁_英小文字」にしてください');
  if (!body.keep.length) return alert('写真が選ばれていません');
  if (body.keep.length > MAX) return alert(`1つの旅は${MAX}枚までです`);
  body.edit = EDIT;
  if (MODE === 'phone') {
    if (!localStorage.getItem(KEY)) {
      if (!/^github_pat_[A-Za-z0-9_]{20,}$/.test($('token').value.trim())) return alert('Fine-grained token（github_pat_ で始まる鍵）を貼ってください。権限の広い古い形式の鍵は使えません');
    }
  }
  if (EDIT && !push && !confirm(`「${body.title}」を ${body.keep.length} 枚に選び直します。選ばなかった ${photos.length - body.keep.length} 枚はこのフォルダから消えます（元の写真は写真アプリにあります）。よろしいですか？`)) return;
  if (push && !confirm(EDIT ? `「${body.title}」を ${body.keep.length} 枚に選び直して公開します。よろしいですか？` : `「${body.title}」を ${body.keep.length} 枚で公開します。よろしいですか？`)) return;
  ['save', 'publish', 'back'].forEach(id => $(id).disabled = true);
  try {
    if (MODE === 'phone') await publishFromPhone(body);
    else {
      $('seeIt').classList.add('hidden');
      await post(EDIT ? '/api/retrim' : '/api/publish', body);
      const s = await follow($('log3'), $('prog3'));
      if (!/エラー/.test(s.log.join(''))) { $('seeIt').href = push ? `https://koheioue.github.io/trip.html?t=${body.slug}` : `/site/trip.html?t=${body.slug}`; $('seeIt').classList.remove('hidden'); }
    }
  } finally {
    ['save', 'publish', 'back'].forEach(id => $(id).disabled = false);
  }
}
$('save').onclick = () => finish(false);
$('publish').onclick = () => finish(true);

const AUTHOR = 'Kohei Oue', LONG_EDGE = 3840, COVER_EDGE = 720, QUALITY = .92, COVER_QUALITY = .8;
const rights = y => `Copyright ${y} ${AUTHOR}. All rights reserved. Not licensed for AI/ML training or data mining.`;
const xmp = y => `<?xpacket begin="\ufeff" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    xmlns:dc="http://purl.org/dc/elements/1.1/"
    xmlns:xmpRights="http://ns.adobe.com/xap/1.0/rights/"
    xmlns:plus="http://ns.useplus.org/ldf/xmp/1.0/">
   <dc:creator><rdf:Seq><rdf:li>${AUTHOR}</rdf:li></rdf:Seq></dc:creator>
   <dc:rights><rdf:Alt><rdf:li xml:lang="x-default">${rights(y)}</rdf:li></rdf:Alt></dc:rights>
   <xmpRights:Marked>True</xmpRights:Marked>
   <plus:DataMining>http://ns.useplus.org/ldf/vocab/DMI-PROHIBITED</plus:DataMining>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;

const localISO = d => new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 19);

async function exifDate(f) {
  try {
    const b = new DataView(await f.slice(0, 512 * 1024).arrayBuffer());
    if (b.getUint16(0) !== 0xFFD8) return null;
    for (let o = 2; o + 4 < b.byteLength;) {
      const m = b.getUint16(o), len = b.getUint16(o + 2);
      if ((m & 0xFF00) !== 0xFF00 || m === 0xFFDA) break;
      if (m === 0xFFE1 && b.getUint32(o + 4) === 0x45786966) {
        const t = o + 10, le = b.getUint16(t) === 0x4949;
        const u16 = p => b.getUint16(t + p, le), u32 = p => b.getUint32(t + p, le);
        const find = (ifd, tag) => { for (let n = u16(ifd), k = 0; k < n; k++) if (u16(ifd + 2 + k * 12) === tag) return ifd + 2 + k * 12; return -1; };
        const str = e => { let s = ''; for (let k = 0, p = u32(e + 8); k < 19; k++) s += String.fromCharCode(b.getUint8(t + p + k)); return s; };
        let s = null;
        const sub = find(u32(4), 0x8769);
        if (sub >= 0) { const e = find(u32(sub + 8), 0x9003); if (e >= 0) s = str(e); }
        if (!s) { const e = find(u32(4), 0x0132); if (e >= 0) s = str(e); }
        return s && /^\d{4}:\d\d:\d\d \d\d:\d\d:\d\d$/.test(s) ? `${s.slice(0, 4)}-${s.slice(5, 7)}-${s.slice(8, 10)}T${s.slice(11)}` : null;
      }
      o += 2 + len;
    }
  } catch {  }
  return null;
}

async function decode(f) {
  try { return await createImageBitmap(f, { imageOrientation: 'from-image' }); }
  catch { return await createImageBitmap(f); }
}

function scaleTo(src, edge, colorSpace) {
  let sw = src.width, sh = src.height;
  const r = Math.min(1, edge / Math.max(sw, sh)), w = Math.round(sw * r), h = Math.round(sh * r);
  let cur = src;
  const tmp = [];
  while (sw / 2 >= w * 1.5) {
    const c = document.createElement('canvas'); c.width = Math.round(sw / 2); c.height = Math.round(sh / 2);
    const x = c.getContext('2d', { colorSpace }); x.imageSmoothingQuality = 'high'; x.drawImage(cur, 0, 0, c.width, c.height);
    tmp.push(c); cur = c; sw = c.width; sh = c.height;
  }
  const out = document.createElement('canvas'); out.width = w; out.height = h;
  const x = out.getContext('2d', { colorSpace }); x.imageSmoothingQuality = 'high'; x.drawImage(cur, 0, 0, w, h);
  tmp.forEach(c => { c.width = c.height = 0; });
  return out;
}
const toJpeg = (c, q) => new Promise((ok, ng) => c.toBlob(b => (b ? ok(b) : ng(new Error('JPEG にできませんでした'))), 'image/jpeg', q));
const hasICC = u8 => { const s = new TextDecoder('latin1').decode(u8.subarray(0, 65536)); return s.includes('ICC_PROFILE'); };

async function render(f, edge, q, edit) {
  const bmp = await decode(f);
  try {
    const spaces = matchMedia('(color-gamut: p3)').matches ? ['display-p3', 'srgb'] : ['srgb'];
    for (const cs of spaces) {
      let c = scaleTo(bmp, edge, cs);
      if (isEdited(edit)) { const e = applyEdit(bmp, c.width, c.height, edit, cs); c.width = c.height = 0; c = e; }
      const blob = await toJpeg(c, q), w = c.width, h = c.height;
      c.width = c.height = 0;
      if (cs === 'display-p3' && !hasICC(new Uint8Array(await blob.slice(0, 65536).arrayBuffer()))) continue;
      return { blob, w, h };
    }
  } finally { bmp.close?.(); }
}

function exifSegment(year) {
  const a = AUTHOR + '\0', c = rights(year) + '\0';
  const dataAt = 8 + 2 + 2 * 12 + 4;
  const tiff = new Uint8Array(dataAt + a.length + c.length), v = new DataView(tiff.buffer);
  tiff.set([0x49, 0x49, 0x2A, 0x00]); v.setUint32(4, 8, true); v.setUint16(8, 2, true);
  [[0x013B, a, dataAt], [0x8298, c, dataAt + a.length]].forEach(([tag, s, at], k) => {
    const e = 10 + k * 12;
    v.setUint16(e, tag, true); v.setUint16(e + 2, 2, true); v.setUint32(e + 4, s.length, true); v.setUint32(e + 8, at, true);
    for (let n = 0; n < s.length; n++) tiff[at + n] = s.charCodeAt(n);
  });
  return segment(0xE1, [new TextEncoder().encode('Exif\0\0'), tiff]);
}
const xmpSegment = year => segment(0xE1, [new TextEncoder().encode('http://ns.adobe.com/xap/1.0/\0'), new TextEncoder().encode(xmp(year))]);
function segment(marker, parts) {
  const len = parts.reduce((s, p) => s + p.length, 0) + 2;
  const out = new Uint8Array(len + 2);
  out.set([0xFF, marker, len >> 8, len & 255]);
  let o = 4; parts.forEach(p => { out.set(p, o); o += p.length; });
  return out;
}

function sign(u8, year) {
  const keep = [];
  let o = 2;
  while (o + 4 <= u8.length && u8[o] === 0xFF && u8[o + 1] !== 0xDA) {
    const len = (u8[o + 2] << 8) | u8[o + 3], m = u8[o + 1];
    if (m !== 0xE0 && m !== 0xE1) keep.push(u8.subarray(o, o + 2 + len));
    o += 2 + len;
  }
  const parts = [new Uint8Array([0xFF, 0xD8]), exifSegment(year), xmpSegment(year), ...keep, u8.subarray(o)];
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let k = 0; parts.forEach(p => { out.set(p, k); k += p.length; });
  return out;
}
async function signedJpeg(f, edge, year, q = QUALITY, edit) {
  const r = await render(f, edge, q, edit);
  return { bytes: sign(new Uint8Array(await r.blob.arrayBuffer()), year), w: r.w, h: r.h };
}


const AUTHOR_ID = { name: 'koheioue', email: '137737330+koheioue@users.noreply.github.com' };
localStorage.removeItem('curate.githubKey');
let TOKEN = null;
function keyUI() { const has = !!localStorage.getItem(KEY); $('keySetup').classList.toggle('hidden', has); $('keyUnlock').classList.toggle('hidden', !has);
  $('regForm').classList.toggle('hidden', has); $('regDone').classList.toggle('hidden', !has); }
$('regBox').addEventListener('submit', e => e.preventDefault());
$('regBtn').onclick = async () => {
  const tok = $('regToken').value.trim();
  if (!/^github_pat_[A-Za-z0-9_]{20,}$/.test(tok)) return alert('Fine-grained token（github_pat_ で始まる鍵）を貼ってください');
  $('regBtn').disabled = true; $('regLog').textContent = 'GitHub で鍵を確かめています';
  try {
    TOKEN = tok; await checkKey(); await seal(tok);
    $('regToken').value = '';
    $('regLog').textContent = ''; keyUI();
    alert('登録できました。この iPhone で、期限が切れるまでずっと使えます。');
  } catch (err) { $('regLog').textContent = `エラー: ${err.message}`; alert(`登録できませんでした。\n${err.message}`); }
  finally { TOKEN = null; $('regBtn').disabled = false; }
};
$('keyChange').onclick = () => { if (confirm('この端末に保存した GitHub の鍵を消します。GitHub 側の鍵も不要なら、GitHub の設定で削除してください。')) { localStorage.removeItem(KEY); keyUI(); } };

const te = new TextEncoder();
const b64e = u8 => btoa(String.fromCharCode(...u8)), b64d = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
function deviceKey() {
  return new Promise((ok, ng) => {
    const req = indexedDB.open('curate', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('keys');
    req.onerror = () => ng(req.error);
    req.onsuccess = () => {
      const db = req.result, get = db.transaction('keys').objectStore('keys').get('device');
      get.onsuccess = async () => {
        if (get.result) return ok(get.result);
        const k = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
        const put = db.transaction('keys', 'readwrite').objectStore('keys').put(k, 'device');
        put.onsuccess = () => ok(k); put.onerror = () => ng(put.error);
      };
      get.onerror = () => ng(get.error);
    };
  });
}
async function seal(token) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await deviceKey(), te.encode(token)));
  localStorage.setItem(KEY, JSON.stringify({ v: 2, iv: b64e(iv), ct: b64e(ct) }));
}
async function unseal() {
  const s = JSON.parse(localStorage.getItem(KEY));
  try {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(s.iv) }, await deviceKey(), b64d(s.ct));
    return new TextDecoder().decode(pt);
  } catch { localStorage.removeItem(KEY); keyUI(); throw new Error('保存した鍵を読めませんでした。もう一度登録してください'); }
}

async function checkKey() {
  const r = await gh('');
  if (r.full_name !== REPO || !r.permissions || !r.permissions.push) throw new Error('この鍵では koheioue.github.io に書き込めません');
}

async function gh(path, opt = {}) {
  const r = await fetch(`https://api.github.com/repos/${REPO}${path}`, {
    method: opt.method || 'GET', cache: 'no-store',
    headers: { Authorization: `Bearer ${TOKEN}`, 'X-GitHub-Api-Version': '2022-11-28',
               Accept: opt.raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
               ...(opt.body ? { 'Content-Type': 'application/json' } : {}) },
    body: opt.body ? JSON.stringify(opt.body) : undefined });
  if (r.status === 404 && opt.ok404) return null;
  if (r.status === 401) throw new Error('GitHub の鍵が使えません（期限切れか、貼り間違い）。「鍵を消す」から入れ直してください');
  if (r.status === 403) throw new Error('GitHub の鍵に書き込みの権限がありません（Contents: Read and write にしてください）');
  if (!r.ok) throw new Error(`GitHub ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return opt.raw ? r.text() : r.json();
}
const b64 = u8 => new Promise(ok => { const fr = new FileReader(); fr.onload = () => ok(fr.result.split(',')[1]); fr.readAsDataURL(new Blob([u8])); });
const blobOf = async u8 => (await gh('/git/blobs', { method: 'POST', body: { content: await b64(u8), encoding: 'base64' } })).sha;
const textBlob = async s => (await gh('/git/blobs', { method: 'POST', body: { content: s, encoding: 'utf-8' } })).sha;

async function commitTree(files, message, edit) {
  for (let attempt = 1; ; attempt++) {
    const head = (await gh(`/git/ref/heads/${BRANCH}`)).object.sha;
    const base = (await gh(`/git/commits/${head}`)).tree.sha;
    const src = await gh(`/contents/data.js?ref=${head}`, { raw: true });
    const trips = JSON.parse(src.replace(/^window\.TRIPS=/, '').replace(/;\s*$/, ''));
    edit(trips);
    trips.sort((x, y) => (x.start + x.slug < y.start + y.slug ? 1 : -1));
    const data = `window.TRIPS=${JSON.stringify(trips, null, 1)};\n`;
    const t = await gh('/git/trees', { method: 'POST', body: { base_tree: base,
      tree: [...files, { path: 'data.js', mode: '100644', type: 'blob', sha: await textBlob(data) }] } });
    const c = await gh('/git/commits', { method: 'POST', body: { message, tree: t.sha, parents: [head], author: AUTHOR_ID, committer: AUTHOR_ID } });
    try { await gh(`/git/refs/heads/${BRANCH}`, { method: 'PATCH', body: { sha: c.sha } }); return; }
    catch (err) { if (attempt >= 2) throw err; }
  }
}

async function repickFromPhone(b, log) {
  const old = TRIPS.find(t => t.slug === b.slug);
  const kept = b.keep.map(id => photos.find(p => p.id === id));
  const files = [];
  const date = b.start === b.end ? b.start : `${b.start} ~ ${b.end}`;
  files.push({ path: `content/${b.slug}.txt`, mode: '100644', type: 'blob',
               sha: await textBlob(`title: ${b.title}\ndate: ${date}\ncover: ${b.cover}\ntext: ${b.text}\nkeep: ${b.keep.join(' ')}\n`) });
  const coverSrc = `photos/${b.slug}/${b.cover}.jpg`;
  if (coverSrc !== old.cover) {
    prog($('prog3'), '目次用の表紙を作っています', 0, 1);
    const blob = await fetch(SITE + coverSrc).then(r => r.blob());
    const sm = await signedJpeg(new File([blob], 'cover.jpg', { type: 'image/jpeg' }), COVER_EDGE, +b.start.slice(0, 4), COVER_QUALITY);
    files.push({ path: `covers/${b.slug}.jpg`, mode: '100644', type: 'blob', sha: await blobOf(sm.bytes) });
  }
  prog($('prog3'), '目次を作り直して公開しています', 1, 1);
  await commitTree(files, `Re-pick journey: ${b.title} (${b.slug})`, trips => {
    const t = trips.find(x => x.slug === b.slug);
    Object.assign(t, { title: b.title, text: b.text, start: b.start, end: b.end, cover: coverSrc,
                       photos: kept.map(p => ({ src: p.src, w: p.w, h: p.h })) });
  });
  log(`${kept.length} 枚に選び直しました。1〜2分でサイトに出ます`);
  $('seeIt').href = `https://koheioue.github.io/trip.html?t=${b.slug}`; $('seeIt').classList.remove('hidden');
  listTrips();
}

async function publishFromPhone(b) {
  const lines = [];
  const log = s => { lines.push(`${new Date().toTimeString().slice(0, 8)}  ${s}`); $('log3').textContent = lines.join('\n'); };
  let lock = null;
  const stay = e => { e.preventDefault(); e.returnValue = ''; };
  addEventListener('beforeunload', stay);
  try {
    lock = await navigator.wakeLock?.request('screen').catch(() => null);
    log('GitHub につないでいます');
    if (!localStorage.getItem(KEY)) {
      TOKEN = $('token').value.trim();
      await checkKey();
      await seal(TOKEN);
      $('token').value = '';
    } else {
      TOKEN = await unseal();
      await checkKey();
    }
    if (b.edit) return await repickFromPhone(b, log);
    if (await gh(`/contents/content/${b.slug}.txt?ref=${BRANCH}`, { ok404: true }))
      throw new Error(`「${b.slug}」はもうあります。URL 用の名前を変えてください`);

    const kept = b.keep.map(id => photos.find(p => p.id === id));
    const tree = [], list = [];
    for (const [k, p] of kept.entries()) {
      prog($('prog3'), '縮小・メタデータ削除・署名をして送っています', k, kept.length);
      const nn = String(k + 1).padStart(2, '0');
      const out = await signedJpeg(p.file, LONG_EDGE, +p.taken.slice(0, 4), QUALITY, edits[p.id]);
      tree.push({ path: `photos/${b.slug}/${nn}.jpg`, mode: '100644', type: 'blob', sha: await blobOf(out.bytes) });
      list.push({ src: `photos/${b.slug}/${nn}.jpg`, w: out.w, h: out.h });
    }
    const coverNo = b.keep.indexOf(b.cover) + 1 || 1, nn = String(coverNo).padStart(2, '0');
    prog($('prog3'), '目次用の表紙を作っています', kept.length, kept.length);
    const sm = await signedJpeg(kept[coverNo - 1].file, COVER_EDGE, +b.start.slice(0, 4), COVER_QUALITY, edits[kept[coverNo - 1].id]);
    tree.push({ path: `covers/${b.slug}.jpg`, mode: '100644', type: 'blob', sha: await blobOf(sm.bytes) });
    const date = b.start === b.end ? b.start : `${b.start} ~ ${b.end}`;
    tree.push({ path: `content/${b.slug}.txt`, mode: '100644', type: 'blob',
                sha: await textBlob(`title: ${b.title}\ndate: ${date}\ncover: ${nn}\ntext: ${b.text}\n`) });
    const entry = { slug: b.slug, title: b.title, start: b.start, end: b.end, text: b.text,
                    cover: `photos/${b.slug}/${nn}.jpg`, cover_sm: `covers/${b.slug}.jpg`, cover_x: 50, photos: list };

    for (let attempt = 1; ; attempt++) {
      prog($('prog3'), '目次を作り直して公開しています', kept.length, kept.length);
      const head = (await gh(`/git/ref/heads/${BRANCH}`)).object.sha;
      const base = (await gh(`/git/commits/${head}`)).tree.sha;
      const src = await gh(`/contents/data.js?ref=${head}`, { raw: true });
      const trips = JSON.parse(src.replace(/^window\.TRIPS=/, '').replace(/;\s*$/, '')).filter(t => t.slug !== b.slug);
      trips.push(entry);
      trips.sort((x, y) => (x.start + x.slug < y.start + y.slug ? 1 : -1));
      const data = `window.TRIPS=${JSON.stringify(trips, null, 1)};\n`;
      const t = await gh('/git/trees', { method: 'POST', body: { base_tree: base,
        tree: [...tree, { path: 'data.js', mode: '100644', type: 'blob', sha: await textBlob(data) }] } });
      const c = await gh('/git/commits', { method: 'POST', body: { message: `Add journey: ${b.title} (${b.slug})`, tree: t.sha, parents: [head], author: AUTHOR_ID, committer: AUTHOR_ID } });
      try { await gh(`/git/refs/heads/${BRANCH}`, { method: 'PATCH', body: { sha: c.sha } }); break; }
      catch (err) { if (attempt >= 2) throw err; }
    }
    log('公開しました。1〜2分でサイトに出ます');
    $('seeIt').href = `https://koheioue.github.io/trip.html?t=${b.slug}`; $('seeIt').classList.remove('hidden');
  } catch (err) {
    log(`エラー: ${err.message}`);
  } finally {
    TOKEN = null;
    prog($('prog3'));
    removeEventListener('beforeunload', stay);
    lock?.release?.();
    keyUI();
  }
}

const isEdited = e => !!e && (Math.abs(e.a || 0) >= 0.05 || (e.z || 1) > 1.001);
const coverScale = (a, w, h) => { const r = Math.abs(a) * Math.PI / 180, c = Math.cos(r), s = Math.sin(r); return Math.max((w * c + h * s) / w, (w * s + h * c) / h); };
function editGeometry(e, w, h) {
  const c = coverScale(e.a || 0, w, h), S = c * (e.z || 1), slack = (S - c) * 0.9;
  return { S, rad: (e.a || 0) * Math.PI / 180, tx: (e.x || 0) * slack * w / 2, ty: (e.y || 0) * slack * h / 2 };
}
function applyEdit(src, w, h, e, cs) {
  const big = Math.max(src.width / w, src.height / h) > 2;
  const base = big ? scaleTo(src, Math.max(w, h) * 2, cs) : src;
  const out = document.createElement('canvas'); out.width = w; out.height = h;
  const x = out.getContext('2d', { colorSpace: cs }); x.imageSmoothingQuality = 'high';
  const g = editGeometry(e, w, h);
  x.translate(w / 2 + g.tx, h / 2 + g.ty); x.rotate(g.rad); x.scale(g.S, g.S);
  x.drawImage(base, -w / 2, -h / 2, w, h);
  if (big) base.width = base.height = 0;
  return out;
}

let ed = null;
function edPaint() {
  const f = $('edFrame'), img = $('edImg'), e = ed.e;
  const g = editGeometry(e, f.clientWidth, f.clientHeight);
  img.style.transform = `translate(${g.tx}px, ${g.ty}px) rotate(${e.a}deg) scale(${g.S})`;
  $('edAVal').textContent = `${e.a > 0 ? '+' : ''}${e.a.toFixed(1)}°`; $('edZVal').textContent = `${Math.round(e.z * 100)}%`;
  $('edA').value = e.a; $('edZ').value = e.z;
}
function edSize() {
  const img = $('edImg'), f = $('edFrame'); if (!img.naturalWidth) return;
  const ar = img.naturalWidth / img.naturalHeight, maxH = innerHeight * 0.58, maxW = Math.min(innerWidth - 32, 900);
  const w = Math.min(maxW, maxH * ar); f.style.width = w + 'px'; f.style.height = w / ar + 'px'; edPaint();
}
$('editBtn').onclick = () => {
  const p = photos[i]; if (!p || EDIT) return;
  ed = { id: p.id, e: Object.assign({ a: 0, z: 1, x: 0, y: 0 }, edits[p.id] || {}) };
  const img = $('edImg'); img.onload = edSize; img.src = thumb(p.id);
  $('editor').classList.remove('hidden'); if (img.complete) edSize();
};
$('edA').oninput = () => { ed.e.a = +$('edA').value; edPaint(); };
$('edZ').oninput = () => { ed.e.z = +$('edZ').value; if (ed.e.z <= 1.001) ed.e.x = ed.e.y = 0; edPaint(); };
$('edReset').onclick = () => { ed.e = { a: 0, z: 1, x: 0, y: 0 }; edPaint(); };
$('edDone').onclick = () => {
  if (isEdited(ed.e)) edits[ed.id] = ed.e; else delete edits[ed.id];
  $('editor').classList.add('hidden'); ed = null; renderDeck();
};
addEventListener('resize', () => { if (ed) edSize(); });
(() => {
  const f = $('edFrame'); let p0 = null;
  f.addEventListener('pointerdown', e => { if (!ed) return; p0 = { x: e.clientX, y: e.clientY, ex: ed.e.x, ey: ed.e.y }; f.setPointerCapture(e.pointerId); });
  f.addEventListener('pointermove', e => {
    if (!p0 || !ed) return;
    const w = f.clientWidth, h = f.clientHeight, c = coverScale(ed.e.a, w, h), slack = (c * ed.e.z - c) * 0.9;
    if (slack <= 0) return;
    ed.e.x = Math.max(-1, Math.min(1, p0.ex + (e.clientX - p0.x) / (slack * w / 2)));
    ed.e.y = Math.max(-1, Math.min(1, p0.ey + (e.clientY - p0.y) / (slack * h / 2)));
    edPaint();
  });
  const end = () => { p0 = null; };
  f.addEventListener('pointerup', end); f.addEventListener('pointercancel', end);
})();
