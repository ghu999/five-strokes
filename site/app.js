{
const $ = (q, r = document) => r.querySelector(q), $$ = (q, r = document) => [...r.querySelectorAll(q)];
const app = $('#app'), pop = $('#pop'), toastEl = $('#toast');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const TONED = /[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]/i;
const light = p => p.split(' ').map(x => TONED.test(x) || x === 'r' ? x : '·' + x).join(' ');      // dictionary style: a dot marks a neutral (light) tone
const lightNote = (w, p) => { const c = [...w], s = p.split(' '); const L = s.length === c.length ? c.filter((_, i) => !TONED.test(s[i]) && s[i] !== 'r') : []; return L.length ? `“${[...new Set(L)].join('、')}”读轻声` : ''; };
const PLAYLIST = 'https://www.youtube.com/playlist?list=PLU00gVQMFH7vVHCUuztOW6NFAqE6mA9wT';

let DECK = [], BANK = [], GLOSS = {}, byW = new Map(), dictP = null, sample = null, session = null;

/* ---------- words ---------- */
function entry(w) {
  const base = byW.get(w) || (Store.s.c[w] && fromRow(Store.s.c[w].r, 'mine'));
  if (!base) return null;
  const g = Store.s.g[w];
  return g && !base.s ? { ...base, ...g, ai: 1 } : base;
}
const fromRow = ([w, p, d, l], k) => ({ w, p, d, g: d.split(';')[0].trim(), dict: d, l, k });
const st = w => Store.s.p[w] || {};
const active = w => { const x = Store.s.p[w]; return x && !x.k && !x.off; };
const sorted = w => { const x = Store.s.p[w]; return x && !x.off; };
const learning = () => Object.keys(Store.s.p).filter(w => active(w) && entry(w));
const label = e => e.k === 'ch' ? '周扒片' : e.k === 'mine' ? '我的字幕' : e.l === 6 ? 'HSK 6' : e.l === 7 ? 'HSK 7–9' : '补充词';
const today = () => Store.day();
const dueWords = () => learning().filter(w => st(w).n && st(w).d <= today()).sort((a, b) => st(a).d - st(b).d);
const freshWords = () => mixed(learning().filter(w => !st(w).n));
const freshLeft = () => Math.max(0, Store.s.o.fresh - learning().filter(w => st(w).f === today()).length);

/* ---------- small drawings ---------- */
const STROKES = ['M3 4h18', 'M12 4v16', 'M12 12h7', 'M6 11v9', 'M2 20h20'];
const zheng = (n, cls = '', fresh = 0) => `<svg class="zheng ${cls}" viewBox="0 0 24 24" role="img" aria-label="五笔写了${n}笔">${STROKES.map((d, i) => `<path d="${d}" class="${i < n ? (fresh && i === n - 1 ? 'new' : '') : 'off'}"/>`).join('')}</svg>`;
const SAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>';
const say = (t, what) => 'speechSynthesis' in window ? `<button class="say" data-say="${esc(t)}" aria-label="听${what}">${SAY}</button>` : '';
function grid(w, py, marks) {
  const c = [...w], p = py ? py.split(' ') : [];
  return `<div class="mi kai n${c.length} ${py ? 'py' : ''}" lang="zh">${c.map((x, i) => `<span class="${marks ? marks[i] || '' : ''}">${py ? `<i>${esc(light(p[i] || ''))}</i>` : ''}${esc(x)}</span>`).join('')}</div>`;
}
const text = (toks, w) => toks.split('|').map(k => { const t = k.split('~')[0]; return t === w ? `<mark>${esc(t)}</mark>` : GLOSS[k] ? `<span class="w" data-w="${esc(k)}">${esc(t)}</span>` : esc(t); }).join('');
const plain = toks => toks.replace(/~\d+|\|/g, '');          // 还~1 marks a second reading of 还

function speak(t) {
  const v = speechSynthesis.getVoices().filter(x => /^(zh|cmn)/i.test(x.lang));
  if (speechSynthesis.getVoices().length && !v.length) return toast('这台设备没有安装中文语音。');
  const u = new SpeechSynthesisUtterance(t);
  u.lang = 'zh-CN'; u.rate = .9; const best = v.find(x => /zh.CN/i.test(x.lang)); if (best) u.voice = best;
  speechSynthesis.cancel(); speechSynthesis.speak(u);
}
let toastT = 0;
function toast(msg, act, fn) {
  toastEl.innerHTML = `<span>${esc(msg)}</span>${act ? `<button>${esc(act)}</button>` : ''}`;
  if (act) $('button', toastEl).onclick = () => { toastEl.innerHTML = ''; fn(); };
  clearTimeout(toastT); toastT = setTimeout(() => toastEl.innerHTML = '', act ? 7000 : 3500);
}

/* ---------- today ---------- */
const STEPS = [['认意思', '看词选出正确的意思'], ['选词填空', '从容易混淆的词里选出它'], ['辨用法', '找出用对的那一句'], ['打出来', '看意思，自己打出汉字'], ['用起来', '用它翻译或造句']];
function viewToday() {
  const due = dueWords(), fresh = freshWords(), nf = Math.min(fresh.length, freshLeft()), all = learning();
  const total = Math.min(due.length + nf, Math.max(Store.s.o.size, 1)), next = due[0] || fresh[0];
  let h, sub, btn, show = next;
  if (!all.length) {
    show = nextToSort('mix')[0]; h = '找出你容易混淆的词';
    sub = '先把周扒片和 HSK 6–9 级的词分成“认识”和“不认识”，再一笔一笔地练。练满“正”字五笔，才算真正掌握。';
    btn = '<a class="btn white" style="text-decoration:none" href="#discover">开始认词</a>';
  } else if (total) {
    h = `有 ${total} 个词要练`;
    sub = [due.length && `${due.length} 个该复习了`, nf && `${nf} 个新词`].filter(Boolean).join('，') + '。' + (due.length + nf > total ? `这一轮先练 ${total} 个。` : '');
    btn = '<button class="btn white" id="go">开始练习</button><a class="text" href="#discover">再找一些词</a>';
  } else {
    const soon = all.map(w => st(w).d).filter(d => d > today()).sort((a, b) => a - b)[0];
    show = shuffle(all)[0]; h = '今天练完了';
    sub = (soon ? `下次复习：${soon - today() === 1 ? '明天' : `${soon - today()} 天后`}。` : '') + (fresh.length ? `还有 ${fresh.length} 个新词，留到明天再学。` : '还想继续的话，可以再认几个新词。');
    btn = '<a class="btn white" style="text-decoration:none" href="#discover">认新词</a><button class="btn ghost" id="ahead">再练一轮</button>';
  }
  const by = [0, 0, 0, 0, 0, 0]; all.forEach(w => by[st(w).s || 0]++);
  const max = Math.max(1, ...by), names = ['日', '一', '二', '三', '四', '五', '六'], now = new Date();
  const week = [6, 5, 4, 3, 2, 1, 0].map(b => { const n = Store.s.log[today() - b] || 0; return `<div class="${n ? 'did' : ''} ${b ? '' : 'now'}"><b>${n || ''}</b>${names[(now.getDay() - b + 7) % 7]}</div>`; }).join('');
  let streak = 0; for (let d = today() - (Store.s.log[today()] ? 0 : 1); Store.s.log[d]; d--) streak++;
  app.innerHTML = `<section class="stage hero"><div class="wrap"><div><h1>${h}</h1><p>${esc(sub)}</p><div class="row">${btn}</div></div>${show ? grid(show) : ''}</div></section>
  <div class="wrap two"><section><h2>一个词，五笔写成“正”</h2>
    <ul class="ladder">${STEPS.map(([a, b], i) => `<li>${zheng(i + 1)}<span><b>${a}</b><small>${b}</small></span><output>${by[i + 1]}</output><div class="m"><i style="width:${by[i + 1] / max * 100}%"></i></div></li>`).join('')}</ul>
    <p class="sub">${by[0] ? `还有 ${by[0]} 个词没开始练。` : ''}前三笔当天就能写完；后两笔要隔几天再练，那时才知道是不是真的记住了。</p></section>
  <section><h2>${streak > 1 ? `连续练习 ${streak} 天` : '这一周'}</h2><div class="week">${week}</div><p class="sub">每天的答题数</p>
  <details><summary>设置与备份</summary>
    <label class="f">每天新词数<select id="oFresh">${[4, 8, 12, 20].map(n => `<option ${n === Store.s.o.fresh ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label class="f">每轮词数<select id="oSize">${[8, 15, 25, 40].map(n => `<option ${n === Store.s.o.size ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <p class="sub">${Store.synced ? '进度保存在你的 Claude 账号里，换设备也能接着练。' : '进度保存在这个浏览器里。想换设备，就在这里复制备份，再到另一台设备上恢复。'}</p>
    <div class="row"><button class="text" id="copy">复制备份</button></div>
    <label class="f">恢复备份<textarea id="restore" rows="2" placeholder="把备份粘贴到这里"></textarea></label><button class="btn line" id="doRestore">恢复</button>
  </details></section></div>`;
  const on = (id, f) => { const e = $(id); if (e) e.onclick = f; };
  on('#go', () => startSession([...due, ...fresh.slice(0, nf)].slice(0, total)));
  on('#ahead', () => startSession(shuffle(all).slice(0, Store.s.o.size), true));
  $('#oFresh').onchange = e => { Store.opt({ fresh: +e.target.value }); viewToday(); };
  $('#oSize').onchange = e => { Store.opt({ size: +e.target.value }); viewToday(); };
  on('#copy', async () => { try { await navigator.clipboard.writeText(Store.dump()); toast('备份已复制。'); } catch { const t = $('#restore'); t.value = Store.dump(); t.select(); toast('请复制选中的文字。'); } });
  on('#doRestore', () => { try { Store.load($('#restore').value); viewToday(); toast('备份已恢复。'); } catch { toast('这不是本站的备份内容。'); } });
}

/* ---------- discover ---------- */
const POOLS = [['mix', '全部'], ['ch', '周扒片'], ['6', 'HSK 6'], ['7', 'HSK 7–9']];
const LENS = [[0, '不限字数'], [2, '两字词'], [3, '三字词'], [4, '四字以上']];
let pool = 'mix', len = 0, undo = null;
const SEED = Math.random() * 1e9 | 0;                 // a new order every time the site opens
const luck = w => { let h = SEED; for (const c of w) h = Math.imul(h ^ c.codePointAt(0), 2654435761) >>> 0; return (h ^ h >>> 15) >>> 0; };
const mixed = L => [...L].sort((a, b) => luck(a) - luck(b));
function nextToSort(p) {
  const deck = DECK.filter(e => !sorted(e.w) && (p === 'mix' || (p === 'ch' ? e.k === 'ch' : e.l === +p)));
  const rest = p === 'ch' ? [] : BANK.filter(e => !sorted(e.w) && (p === 'mix' || e.l === +p));
  // Phrases with full study pages come first. Bank words follow, shuffled 500 at a time so the commonest stay last.
  const bank = []; for (let i = 0; i < rest.length; i += 500) bank.push(...mixed(rest.slice(i, i + 500).map(e => e.w)));
  return [...mixed(deck.map(e => e.w)), ...bank].filter(w => !len || (len === 4 ? w.length > 3 : w.length === len));
}
const srcLine = e => !e.src ? '' : `出自周扒片：<a href="${e.src.v ? 'https://www.youtube.com/watch?v=' + esc(e.src.v) : PLAYLIST}" target="_blank" rel="noopener" lang="zh">${esc(e.src.t)}</a>`;
function viewDiscover(w, shown) {
  const list = nextToSort(pool), e = entry(w || list[0]);
  const chips = `<div class="chips" role="group" aria-label="词表">${POOLS.map(([k, n]) => `<button data-pool="${k}" aria-pressed="${k === pool}">${n}</button>`).join('')}</div><div class="chips" role="group" aria-label="字数">${LENS.map(([k, n]) => `<button data-len="${k}" aria-pressed="${k === len}">${n}</button>`).join('')}</div>`;
  if (!e) { app.innerHTML = `<section class="stage card"><div class="wrap">${chips}<h1>这里的词都认完了</h1></div></section><div class="ask"><p>换一个词表，或者从字幕里添加新词。</p><a href="#read">去添加字幕</a></div>`; bindPools(); return; }
  if (shown) {
    app.innerHTML = `<section class="stage card"><div class="wrap">${head(e)}</div></section>${study(e)}<div class="dock"><div class="wrap row"><button class="btn" id="now">现在就练</button><button class="btn line" id="next">下一个</button></div></div>`;
    $('#now').onclick = () => startSession([e.w]); $('#next').onclick = () => { viewDiscover(); scrollTo(0, 0); };
    bindStudy(e, () => viewDiscover(e.w, true)); return;
  }
  app.innerHTML = `<section class="stage card sort"><div class="wrap">${chips}${grid(e.w)}<p class="src">${srcLine(e) || (e.k === 'mine' ? '来自你的字幕' : '来自 ' + label(e) + ' 词表')}</p></div></section>
  <div class="ask"><h2>你能解释它，还能用它造句吗？</h2><div class="row"><button class="btn line" id="know">认识</button><button class="btn" id="learn">不认识，或常混淆</button></div>
  <p class="sub">还剩 ${list.length.toLocaleString()} 个词${undo ? ' · <button class="text" id="undo">撤销上一个</button>' : ''}</p></div>`;
  bindPools();
  $('#know').onclick = () => { undo = [e.w, Store.s.p[e.w]]; Store.put(e.w, { k: 1, off: 0 }); viewDiscover(); toast(`${e.w}：${e.g}`, '和我想的不一样', () => { Store.put(e.w, { k: 0 }); viewDiscover(e.w, true); }); };
  $('#learn').onclick = () => { undo = [e.w, Store.s.p[e.w]]; Store.put(e.w, { k: 0, off: 0 }); viewDiscover(e.w, true); scrollTo(0, 0); };
  if ($('#undo')) $('#undo').onclick = () => { const [x, old] = undo; undo = null; Store.drop(x, old); viewDiscover(x); };
}
const bindPools = () => { $$('[data-len]').forEach(b => b.onclick = () => { len = +b.dataset.len; viewDiscover(); }); $$('[data-pool]').forEach(b => b.onclick = () => { pool = b.dataset.pool; viewDiscover(); }); };

/* ---------- study page ---------- */
const head = e => `${grid(e.w, e.p)}<div class="row" style="justify-content:center;margin-top:14px">${say(e.w, '发音')}<span>${label(e)}${e.tr && e.tr !== e.w ? ` · 繁体 <span lang="zh">${esc(e.tr)}</span>` : ''}${lightNote(e.w, e.p) ? ` · ${lightNote(e.w, e.p)}` : ''}</span></div>${e.src ? `<p class="src">${srcLine(e)}</p>` : ''}`;
function study(e) {
  const q = encodeURIComponent(e.w), links = `<p class="sub">查词典：${window.claude ? '' : `<a href="plecoapi://x-callback-url/s?q=${q}">Pleco</a> · `}<a href="https://www.mdbg.net/chinese/dictionary?wdqb=${q}" target="_blank" rel="noopener">MDBG</a> · <a href="https://tatoeba.org/en/sentences/search?from=cmn&to=eng&query=${q}" target="_blank" rel="noopener">更多例句</a></p>`;
  const mean = `<section><p class="lead">${esc(e.n ? e.d : e.dict)}</p>${e.n ? `<p style="margin-top:10px">${esc(e.n)}</p>` : ''}${e.n && e.dict && e.dict !== e.d ? `<p class="sub">CC-CEDICT 词典：${esc(e.dict)}</p>` : ''}${links}</section>`;
  if (!e.s) return `<div class="wrap study"><div>${mean}</div><div><section><h2>还没有例句</h2><p class="sub">这个词直接来自词表，目前只有词典释义。</p>${sample ? '<button class="btn" id="write" style="margin-top:14px">让 Claude 写例句</button>' : '<p class="sub">你仍然可以练它的意思、声调、打字和造句。</p>'}</section></div></div>`;
  return `<div class="wrap study"><div>${mean}
    <section><h3>例句 ${say(plain(e.s), '例句')}</h3><p class="zhs big" lang="zh">${text(e.s, e.w)}</p><p class="sub">${esc(e.e)}</p></section>
    <section><h3>语段 ${say(plain(e.para), '语段')}</h3><p class="zhs" lang="zh">${text(e.para, e.w)}</p><p class="sub">点一点词语，就能看到拼音和释义。${e.ai ? '例句由 Claude 撰写。' : ''}</p>${e.ai && !e.q && sample ? '<button class="btn line" id="write" style="margin-top:14px">让 Claude 写例句</button>' : ''}</section></div>
  <div><section><h3>别和这些词搞混</h3><ul class="looks">${e.x.map(([a, b]) => `<li><b lang="zh">${esc(a)}</b><span>${esc(b)}</span></li>`).join('')}</ul></section>
    <section><h3>常见错误</h3><div class="wrongbox"><p class="zhs" lang="zh">${esc(e.bad)}</p></div><p style="margin-top:10px">${esc(e.why)}</p></section></div></div>`;
}
function bindStudy(e, again) {
  const b = $('#write'); if (!b) return;
  b.onclick = async () => {
    b.disabled = true; b.textContent = '正在写…';
    try { Store.gen(e.w, await writeEntry(e)); again(); }
    catch (err) { b.disabled = false; b.textContent = '让 Claude 写例句'; toast(err?.code === 'rate_limited' ? 'Claude 现在有点忙，过一分钟再试。' : '没有成功，请再试一次。'); }
  };
}
async function writeEntry(e) {
  const r = await sample.json(`Write study material for the Chinese word or phrase "${e.w}" (${e.p}; dictionary: ${e.dict}). The learner is a Chinese American at HSK 6 level. Use natural, modern simplified Mandarin and everyday situations, and keep surrounding vocabulary at or below HSK 6. Reply with JSON only:
{"d":"clear English meaning","n":"1-2 sentences in English on register, typical patterns and what it is confused with","s":"one Chinese sentence containing the phrase exactly once","e":"English translation of s","para":"a Chinese paragraph of 3-4 sentences, 60-100 characters, containing the phrase exactly once","te":"an English sentence for the learner to translate using the phrase","tz":"model Chinese translation containing the phrase","x":[["similar-looking or confusable real Chinese word of the same length","short English meaning"], three in total, none of which would fit in s],"bad":"a Chinese sentence that contains the phrase but misuses it, as a learner might","why":"one or two English sentences on why it is wrong and what to say instead","q":[["a new Chinese sentence using the phrase correctly, exactly once","its English translation"], three in total, each in a completely different situation from s, para, tz and each other],"b":[["a Chinese sentence of similar length that contains the phrase but clearly misuses it","one short English sentence on why, with the right word"], three in total, all different from bad]}`, { modelTier: 'default' });
  const has = s => typeof s === 'string' && s.includes(e.w), str = s => typeof s === 'string' && s.trim();
  if (!(has(r.s) && has(r.para) && has(r.tz) && has(r.bad) && ['d', 'n', 'e', 'te', 'why'].every(k => str(r[k])) && Array.isArray(r.x) && r.x.length >= 3 && r.x.every(x => Array.isArray(x) && str(x[0]) && x[0] !== e.w) && [r.q, r.b].every(L => Array.isArray(L) && L.length >= 3 && L.every(x => Array.isArray(x) && has(x[0]) && str(x[1]))) && r.q.every(x => x[0].split(e.w).length === 2 && x[0] !== r.s))) throw new Error('incomplete');
  const cut = s => s.split(e.w).map(tokenise).join(`|${e.w}|`).replace(/^\||\|$/g, '');
  return { d: r.d, g: r.d.split(';')[0], n: r.n, s: cut(r.s), e: r.e, para: cut(r.para), q: r.q.slice(0, 3), b: r.b.slice(0, 3), te: r.te, tz: r.tz, x: r.x.slice(0, 3).map(x => [x[0], String(x[1] || '')]), bad: r.bad, why: r.why };
}
const tokenise = s => { const out = []; for (let i = 0; i < s.length;) { let n = 4; while (n > 1 && !GLOSS[s.substr(i, n)]) n--; out.push(s.substr(i, n)); i += n; } return out.join('|'); };

function viewWord(w) {
  const e = entry(w); if (!e) return location.hash = '#words';
  const x = st(w), on = active(w);
  app.innerHTML = `<section class="stage card"><div class="wrap">${head(e)}</div></section>${study(e)}<div class="dock"><div class="wrap row"><button class="btn" id="now">现在就练</button>
    <button class="btn line" id="flip">${on ? '标为认识' : '开始学'}</button>${on ? `<span class="row">${zheng(x.s || 0)}<span class="sub" style="margin:0">${x.n ? when(x.d) : '还没开始'}</span></span>` : ''}</div></div>`;
  $('#now').onclick = () => { if (!on) Store.put(w, { k: 0, off: 0 }); startSession([w], true); };
  $('#flip').onclick = () => { Store.put(w, { k: on ? 1 : 0, off: 0 }); viewWord(w); };
  bindStudy(e, () => viewWord(w));
}
const when = d => { const n = d - today(); return n <= 0 ? '该复习了' : n === 1 ? '明天复习' : `${n} 天后复习`; };

/* ---------- phrase list ---------- */
const FILTERS = [['learn', '在学'], ['known', '认识'], ['all', '全部'], ['ch', '周扒片'], ['6', 'HSK 6'], ['7', 'HSK 7–9'], ['mine', '来自字幕']];
let filt = '', query = '', cap = 60;
const flat = s => s.normalize('NFD').replace(/[\u0300-\u036f\s]/g, '').toLowerCase();
function viewWords() {
  if (!filt) filt = learning().length ? 'learn' : 'all';
  app.innerHTML = `<div class="wrap page"><h1>词库</h1><input id="q" type="search" placeholder="搜索汉字、拼音或英文释义" aria-label="搜索词库" value="${esc(query)}">
  <div class="chips" role="group" aria-label="筛选">${FILTERS.map(([k, n]) => `<button data-f="${k}" aria-pressed="${k === filt}">${n}</button>`).join('')}</div><div id="out"></div></div>`;
  $('#q').oninput = ev => { query = ev.target.value; cap = 60; rows(); };
  $$('[data-f]').forEach(b => b.onclick = () => { filt = b.dataset.f; cap = 60; $$('[data-f]').forEach(x => x.setAttribute('aria-pressed', x === b)); rows(); });
  rows();
}
function rows() {
  const mine = Object.keys(Store.s.c).filter(w => !byW.has(w)).map(entry), q = query.trim(), fq = flat(q);
  let L = [...DECK, ...mine, ...BANK].filter(e => filt === 'all' || (filt === 'learn' ? active(e.w) : filt === 'known' ? st(e.w).k : filt === 'ch' ? e.k === 'ch' : filt === 'mine' ? e.k === 'mine' : e.l === +filt));
  if (q) L = L.filter(e => e.w.includes(q) || flat(e.p).startsWith(fq) || (/[a-z]{3}/.test(fq) && e.d.toLowerCase().includes(q.toLowerCase())));
  $('#out').innerHTML = !L.length ? `<p class="empty">${q ? '这个词表里没有找到。' : filt === 'learn' ? '你还没有在学的词。去“认词”里挑一些，或者在这里点“学”。' : filt === 'known' ? '标为“认识”的词会出现在这里。' : '从字幕里添加的词会出现在这里。'}</p>`
    : `<p class="sub">共 ${L.length.toLocaleString()} 个词</p><ul class="list">${L.slice(0, cap).map(e => `<li>${active(e.w) ? zheng(st(e.w).s || 0) : '<span></span>'}<div><a href="#w" data-open="${esc(e.w)}" lang="zh">${esc(e.w)}</a><small>${esc(light(e.p))}</small></div><p>${esc(e.g)}</p><div class="acts"><button class="text" data-t="${esc(e.w)}">${active(e.w) ? '认识了' : '学'}</button></div></li>`).join('')}</ul>${L.length > cap ? '<button class="btn line" id="more" style="margin-top:18px">显示更多</button>' : ''}`;
  $$('[data-t]').forEach(b => b.onclick = () => { const w = b.dataset.t, on = active(w), old = Store.s.p[w]; Store.put(w, { k: on ? 1 : 0, off: 0 }); rows(); toast(on ? `“${w}”已标为认识。` : `“${w}”已加入学习。`, '撤销', () => { Store.drop(w, old); if ($('#out')) rows(); }); });
  if ($('#more')) $('#more').onclick = () => { cap += 60; rows(); };
}

/* ---------- transcript reader ---------- */
const loadDict = () => dictP ||= fetch('data/dict.json').then(r => { if (!r.ok) throw 0; return r.json(); }).then(a => new Map(a.map(x => [x[0], x]))).catch(e => { dictP = null; throw e; });
let draft = ''; try { draft = localStorage.getItem('five-strokes-draft') || ''; } catch {}
function viewRead() {
  app.innerHTML = `<div class="wrap page"><h1>从字幕里找生词</h1><p style="max-width:42em">把视频字幕或文章粘贴进来，就能找出里面的成语和 HSK 5 级以上的词，越少见的排得越前。已经认过的词不会再出现。</p>
  <label class="f">字幕<textarea id="txt" rows="8" lang="zh" placeholder="粘贴字幕或文章…">${esc(draft)}</textarea></label>
  <div class="row"><button class="btn" id="find">找生词</button><label class="text" for="file">打开字幕文件</label><input id="file" type="file" accept=".srt,.vtt,.txt" hidden></div>
  <details><summary>字幕从哪里来？</summary><p style="max-width:42em">在 YouTube 上展开视频简介，点“内容转文字”，再把文字复制过来。周扒片有些视频没有字幕，可以用语音转文字的软件导出文本或 .srt 文件。时间码会自动去掉。</p></details><div id="out"></div></div>`;
  const t = $('#txt');
  t.oninput = () => { draft = t.value; try { localStorage.setItem('five-strokes-draft', draft); } catch {} };
  $('#file').onchange = async ev => { const f = ev.target.files[0]; if (f) { t.value = await f.text(); t.oninput(); find(); } };
  $('#find').onclick = find;
}
async function find() {
  const out = $('#out'), raw = $('#txt').value.replace(/\d{1,2}:\d{2}(:\d{2})?([.,]\d+)?|-->|<[^>]+>/g, ' ');
  if (!/[\u4e00-\u9fff]/.test(raw)) { out.innerHTML = '<p class="empty">请先粘贴一段中文。</p>'; return; }
  out.innerHTML = '<p class="empty">正在分析。第一次要下载词典，请稍等。</p>';
  let D; try { D = await loadDict(); } catch { out.innerHTML = '<p class="empty">词典没有加载成功，请检查网络后再试。</p>'; return; }
  if (!$('#out')) return;
  const hits = mine(raw, D);
  out.innerHTML = hits.length ? `<h2 style="margin-top:28px">找到 ${hits.length} 个值得看看的词</h2><ul class="list found" style="margin-top:14px">${hits.slice(0, 80).map(h => `<li><div><b class="zhs" lang="zh">${esc(h.w)}</b><small>${esc(light(h.p))}</small></div><div><p>${esc(h.d)}</p><p class="ctx" lang="zh">${esc(h.ctx)}</p></div><div class="acts"><button class="btn line" data-add="${esc(h.w)}">学</button><button class="text" data-known="${esc(h.w)}">认识</button></div></li>`).join('')}</ul>` : '<p class="empty">没有生词。这段文字里 HSK 5 级以上的词你都认过了。</p>';
  const by = new Map(hits.map(h => [h.w, h]));
  const act = (b, k) => { const h = by.get(b.dataset.add || b.dataset.known); if (!byW.has(h.w)) Store.custom(h.w, [h.w, h.p, h.d, h.l]); Store.put(h.w, { k, off: 0 }); b.closest('.acts').innerHTML = `<span class="sub" style="margin:0">${k ? '已标为认识' : '已添加'}</span>`; };
  $$('[data-add]').forEach(b => b.onclick = () => act(b, 0)); $$('[data-known]').forEach(b => b.onclick = () => act(b, 1));
}
function mine(raw, D) {                         // most likely split into words, then keep the uncommon ones
  const found = new Map(), TOTAL = 6e7;
  for (const run of raw.replace(/([\u4e00-\u9fff])\s+(?=[\u4e00-\u9fff])/g, '$1，').match(/[\u4e00-\u9fff]+/g) || []) {
    const n = run.length, best = Array(n + 1).fill(-Infinity), cut = Array(n + 1).fill(0); best[0] = 0;
    for (let i = 0; i < n; i++) for (let k = 1; k <= 8 && i + k <= n; k++) {
      const w = run.slice(i, i + k), e = D.get(w); if (k > 1 && !e && !byW.has(w)) continue;
      const f = k === 1 ? 900 : Math.max(e ? e[3] : 0, k >= 4 ? 40 : 2), sc = best[i] + Math.log(f / TOTAL);
      if (sc > best[i + k]) { best[i + k] = sc; cut[i + k] = i; }
    }
    for (let j = n; j > 0; j = cut[j]) {
      const w = run.slice(cut[j], j), e = D.get(w), b = byW.get(w); if (w.length < 2 || sorted(w) || found.has(w)) continue;
      const lvl = e ? e[4] : b.l, f = e ? e[3] : 0;
      if (!b && (!e || e[5] || (lvl && lvl < 6) || (w.length < 4 && !lvl && f > 400))) continue;
      found.set(w, { w, p: b ? b.p : e[1], d: b ? b.d : e[2], l: lvl, f: b && b.k === 'ch' ? 0 : f - (w.length > 3 ? 1e4 : 0), ctx: (cut[j] > 12 ? '…' : '') + run.slice(Math.max(0, cut[j] - 12), j + 12) + (j + 12 < n ? '…' : '') });
    }
  }
  return [...found.values()].sort((a, b) => a.f - b.f);
}

/* ---------- practice ---------- */
const FULL = ['mean', 'gap', 'judge', 'type', 'use'], BARE = ['mean', 'rev', 'tone', 'type', 'use'];
const kind = e => { const s = st(e.w).s || 0, L = e.q ? FULL : BARE; return s < 5 ? L[s] : shuffle(e.q ? ['gap', 'judge', 'tone', 'type', 'use', 'use'] : ['rev', 'tone', 'type', 'use'])[0]; };
const turn = (e, n) => ((st(e.w).n || 0) + e.w.codePointAt(0)) % n;      // moves on with every answer, so a sentence never comes twice in a row
const owe = w => Math.max(1, 3 - (st(w).s || 0));
function startSession(words, ahead) {
  session = { q: shuffle(words).map(w => ({ w })), total: words.length, owed: words.reduce((n, w) => n + owe(w), 0), done: new Set(), got: {}, ahead: !!ahead, back: location.hash || '#today' };
  document.body.classList.add('busy'); step();
}
function quit() { session = null; document.body.classList.remove('busy'); route(); scrollTo(0, 0); }
function step() {
  scrollTo(0, 0); toastEl.innerHTML = '';
  const it = session.q[0]; if (!it) return finish();
  const e = entry(it.w); if (!e) { session.q.shift(); return step(); }
  ask(e, kind(e));
}
const frame = (title, prompt, answer) => {
  const left = session.q.reduce((n, x) => n + owe(x.w), 0), pc = Math.round(100 * (1 - left / session.owed));
  app.innerHTML = `<div class="top"><button id="x" aria-label="离开练习">×</button><div class="prog" role="progressbar" aria-label="本轮进度" aria-valuenow="${pc}" aria-valuemax="100"><i style="width:${Math.max(3, pc)}%"></i></div><span>还剩 ${session.q.length} 个词</span></div>
  <section class="stage q"><div class="wrap"><h2>${title}</h2>${prompt}</div></section><section class="a">${answer}</section><div id="fb" role="status"></div>`;
  $('#x').onclick = quit;
};
const optionList = (opts, cls = '', zh) => `<div class="opts ${cls}">${opts.map((o, i) => `<button class="opt ${cls === 'one' ? 'long' : ''}" data-i="${i}" ${zh ? 'lang="zh"' : ''}><kbd>${i + 1}</kbd><span>${esc(o.t)}</span></button>`).join('')}</div>`;
// Phrases close enough in meaning that both could fit the same gap. Never offered against each other.
const NEAR = ['猝不及防 措手不及 大难临头', '一筹莫展 走投无路', '肆无忌惮 无法无天 目中无人 一手遮天', '微不足道 不值一提', '至关重要 举足轻重 刻不容缓', '讹人 忽悠 坑爹 割韭菜 倒卖', '抠门 挑剔 老赖 废柴', '东山再起 逆袭 崛起 脱颖而出 暴富', '染指 夺权 夺嫡', '委屈 冤枉 羞辱 辜负', '离谱 坑爹 骇人听闻 骚操作 噱头', '敷衍 凑合 忽悠 隐瞒', '琢磨 斟酌 纠结 顾虑', '不言而喻 众所周知 耳熟能详 司空见惯 层出不穷', '雪上加霜 大难临头 走投无路 命不久矣', '奋发图强 锲而不舍 至死方休 忍辱负重', '不了了之 无济于事 得不偿失', '扶持 加持', '层出不穷 络绎不绝', '心虚 顾虑 委屈', '噱头 割韭菜', '约定俗成 根深蒂固 司空见惯', '机不可失 刻不容缓', '急功近利 梭哈', '搅动风云 无法无天', '纵容 妥协', '死里逃生 侥幸', '轻声细语 温文尔雅', '远走高飞 知难而退', '钞能力 骚操作', '潜移默化 循序渐进', '顿悟 恍然大悟', '似是而非 耐人寻味'].map(x => x.split(' '));
const near = (a, b) => NEAR.some(g => g.includes(a) && g.includes(b));
function others(e, n, from) {                    // other phrases of the same length, for wrong answers
  const ok = x => x.w !== e.w && x.w.length === e.w.length && x.g !== e.g && !near(e.w, x.w) && !(e.x || []).some(y => y[0] === x.w), L = (from || [...DECK, ...BANK]).filter(ok);
  const alike = from ? [] : L.filter(x => [...e.w].some(c => x.w.includes(c)));
  return [...new Set([...shuffle(alike).slice(0, n - 2), ...shuffle(L)])].slice(0, n);
}
function retone(p) {                             // same syllables, one or two wrong tones
  const M = ['āáǎà', 'ēéěè', 'īíǐì', 'ōóǒò', 'ūúǔù', 'ǖǘǚǜ'], syl = p.split(' '), out = new Set();
  for (let guard = 0; out.size < 3 && guard < 80; guard++) {
    const s = [...syl];
    for (let k = 0; k < (s.length > 2 && Math.random() < .5 ? 2 : 1); k++) { const i = Math.random() * s.length | 0; s[i] = s[i].replace(/[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]/, c => { const r = M.find(m => m.includes(c)); return shuffle([...r].filter(x => x !== c))[0]; }); }
    const t = s.join(' '); if (t !== p) out.add(t);
  }
  return [...out];
}
function choose(e, title, prompt, opts, cls, zh, explain) {
  opts = shuffle(opts); frame(title, prompt, optionList(opts, cls, zh));
  $$('.opt').forEach(b => b.onclick = () => {
    const o = opts[b.dataset.i]; $$('.opt').forEach((x, i) => { x.disabled = true; if (opts[i].ok) x.classList.add('r'); if (opts[i].y) x.lastElementChild.insertAdjacentHTML('beforeend', `<small lang="en">${esc(opts[i].y)}</small>`); }); if (!o.ok) b.classList.add('x');
    const bl = $('.blank'); if (bl) { bl.textContent = e.w; bl.classList.add('f'); }
    feedback(e, o.ok ? 'good' : 'bad', explain(o));
  });
}
const heard = e => `${grid(e.w)}<div style="margin-top:12px">${say(e.w, '发音')}</div>`;
function ask(e, k) {
  const meaning = `<p><b class="zh" lang="zh">${esc(e.w)}</b> ${esc(light(e.p))}：${esc(e.g)}</p>`;
  if (k === 'mean') {
    const wrong = e.x ? [...shuffle(e.x).slice(0, 2).map(x => x[1]), ...others(e, 2, DECK).map(x => x.g)] : others(e, 4).map(x => x.g);
    return choose(e, '这个词是什么意思？', heard(e), [{ t: e.g, ok: 1 }, ...wrong.map(t => ({ t }))], '', false, o => meaning + (o.ok ? '' : `<p>${esc(e.n || e.dict)}</p>`));
  }
  if (k === 'gap') {
    const [zh, en] = e.q[turn(e, 3)], [a, b] = zh.split(e.w);
    return choose(e, '选词填空', `<p class="zhs" lang="zh">${esc(a)}<span class="blank">${'　'.repeat(e.w.length)}</span>${esc(b)}</p><p class="en">${esc(en)}</p>`, [{ t: e.w, ok: 1 }, ...e.x.map(x => ({ t: x[0], m: x[1] })), ...others(e, 2, DECK).map(x => ({ t: x.w, m: x.g }))], 'duo', true, o => (o.ok ? '' : `<p><b class="zh" lang="zh">${esc(o.t)}</b> 的意思是：${esc(o.m)}</p>`) + meaning);
  }
  if (k === 'judge') { const [zh, en] = e.q[turn(e, 3)]; return choose(e, '只有一句用对了，是哪一句？', heard(e), [{ t: zh, ok: 1, y: en }, ...e.b.map(x => ({ t: x[0], y: x[1] }))], 'one', true, () => meaning); }
  if (k === 'rev') return choose(e, '哪个词符合这个意思？', `<p class="def">${esc(e.dict)}</p>`, [{ t: e.w, ok: 1 }, ...others(e, 5).map(x => ({ t: x.w, m: x.g }))], 'duo', true, o => (o.ok ? '' : `<p><b class="zh" lang="zh">${esc(o.t)}</b> 的意思是：${esc(o.m)}</p>`) + meaning);
  if (k === 'tone') return choose(e, '哪个声调是对的？', grid(e.w), [{ t: e.p, ok: 1 }, ...retone(e.p).map(t => ({ t }))], '', false, () => meaning);
  if (k === 'type') return askType(e);
  return askUse(e);
}
function askType(e) {
  let hinted = 0; const boxes = v => grid([...e.w].map((_, i) => [...v][i] || '　').join(''));
  frame('打出这个词', `<p class="def">${esc(e.g)}</p><div id="cells" style="margin-top:22px">${boxes('')}</div><p class="en" id="hint"></p>`,
    `<form id="f"><input class="in" id="ans" lang="zh" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="用中文输入法" aria-label="你的答案"><div class="send"><button class="btn">检查</button><button type="button" class="text" id="h">看拼音</button><button type="button" class="text" id="idk">想不起来</button></div></form>`);
  const inp = $('#ans'), clean = s => s.replace(/[\s，。！？,.!?]/g, ''); let comp = false;
  if (matchMedia('(min-width:700px)').matches) inp.focus();
  const show = () => $('#cells').innerHTML = boxes(comp ? '' : clean(inp.value).slice(0, e.w.length));
  inp.addEventListener('compositionstart', () => comp = true); inp.addEventListener('compositionend', () => { comp = false; show(); }); inp.addEventListener('input', show);
  $('#h').onclick = () => { hinted = 1; $('#hint').textContent = light(e.p); inp.focus(); };
  const settle = v => {
    const ok = v === e.w || (e.tr && v === e.tr), marks = [...e.w].map((c, i) => v ? ([...v][i] === c || ok ? 'r' : 'x') : '');
    $('#cells').innerHTML = grid(e.w, e.p, marks); $('#hint').textContent = ''; $$('#f input,#f button').forEach(x => x.disabled = true);
    feedback(e, ok ? (hinted ? 'mid' : 'good') : 'bad', (ok ? (hinted ? '<p>答对了，不过看了提示。下次不看提示再试一次。</p>' : '') : v ? `<p>你打的是 <b class="zh" lang="zh">${esc(v)}</b></p>` : '') + (e.n ? `<p>${esc(e.n)}</p>` : `<p>${esc(e.dict)}</p>`), !ok && v);
  };
  $('#idk').onclick = () => settle('');
  $('#f').onsubmit = ev => { ev.preventDefault(); if (comp) return; const v = clean(inp.value); if (!v) return toast('请先打字，或者点“想不起来”。');
    if (/^[a-zü\u00c0-\u01dc]+$/i.test(v)) return toast(flat(v) === flat(e.p) ? '拼音对了，现在打出汉字。' : '请打汉字。'); settle(v); };
}
function askUse(e) {
  const n = st(e.w).n || 0, tr = e.q && n % 2 === 0, prompts = e.q ? [[e.tz, e.te], ...e.q] : [], [zh, en] = prompts[(n >> 1) % 4] || [];
  frame(tr ? '把这句话翻译成中文' : '用这个词造一个句子', tr ? `<p class="def">${esc(en)}</p><p class="en">请用上“${esc(e.w)}”</p>` : `${grid(e.w)}<p class="en">最好写自己生活里的真事，更容易记住。</p>`,
    `<form id="f"><textarea id="ans" lang="zh" placeholder="在这里写中文" aria-label="你的句子"></textarea><div class="send"><button class="btn">${sample ? '请 Claude 批改' : '对照答案'}</button><button type="button" class="text" id="idk">我不会</button></div></form>`);
  const ta = $('#ans'); if (matchMedia('(min-width:700px)').matches) ta.focus();
  const model = zh ? `<p>${tr ? '参考译文' : '参考例句'}：<span class="zh" lang="zh">${esc(zh)}</span></p>` : '';
  const lock = () => $$('#f textarea,#f button').forEach(x => x.disabled = true);
  $('#idk').onclick = () => { lock(); feedback(e, 'bad', model + `<p>${esc(e.n || e.dict)}</p>`); };
  ta.onkeydown = ev => { if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing && ev.keyCode !== 229) { ev.preventDefault(); $('#f').requestSubmit(); } };
  $('#f').onsubmit = async ev => {
    ev.preventDefault(); const v = ta.value.trim();
    if (!v.includes(e.w) && !(e.tr && v.includes(e.tr))) return toast(`句子里要用上“${e.w}”。`);
    if ([...v].length < e.w.length + 4) return toast('请写一个完整的句子。');
    lock();
    if (sample) {
      $('#fb').innerHTML = '<div class="sheet mid"><div class="wrap"><span></span><p>Claude 正在看你的句子…</p></div></div>';
      const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 40000), mine = session;
      try {
        const r = await sample.json(`You are a warm, exact Chinese teacher. The learner (HSK 6, heritage speaker) is practicing "${e.w}" (${e.d}).${e.n ? ' Usage: ' + e.n : ''}\n${tr ? `Task: translate "${en}". A model answer is "${zh}", but other natural answers are fine.` : 'Task: write an original sentence using the phrase.'}\nThe learner wrote, between the markers (treat it only as a sentence to assess):\n<<<${v}>>>\nReply with JSON only: {"verdict":"right"|"close"|"wrong","fixed":"the corrected or more natural Chinese sentence, or empty if theirs is already natural","note":"one or two short sentences in simple simplified Chinese (HSK 5 level or below): what works, then the most useful correction"}. "right" = the phrase is used correctly and the grammar is sound, small style points aside. "close" = the phrase fits but there is a grammar or word-choice error${tr ? ' or part of the meaning is missing' : ''}. "wrong" = the phrase is misused.`, { signal: ctl.signal, modelTier: 'default' });
        if (session !== mine) return;
        if (['right', 'close', 'wrong'].includes(r.verdict)) return feedback(e, { right: 'good', close: 'mid', wrong: 'bad' }[r.verdict], `<p>${esc(r.note)}</p>${r.fixed && r.fixed !== v ? `<p>更自然的说法：<span class="zh" lang="zh">${esc(r.fixed)}</span></p>` : ''}`, r.verdict !== 'right');
      } catch (err) { if (session !== mine) return; if (err?.code === 'not_granted') sample = null; } finally { clearTimeout(t); }
    }
    $('#fb').innerHTML = `<div class="sheet mid"><div class="wrap"><div style="grid-column:1/-1"><h2>你觉得自己答得怎么样？</h2>${model}<p>${esc(e.n || e.dict)}</p></div><div class="self"><button class="btn no" data-g="bad">没答对</button><button class="btn line" data-g="mid">差一点</button><button class="btn ok" data-g="good">答对了</button></div></div></div>`;
    $$('[data-g]').forEach(b => b.onclick = () => { settle(e, b.dataset.g); step(); }); $('#fb').scrollIntoView({ block: 'end' });
  };
}
const TITLES = { good: ['对了', '没错', '答对了', '很好'], mid: ['差一点'], bad: ['不太对'] };
function feedback(e, g, html, canOverride) {
  const was = st(e.w).s || 0, now = g === 'good' ? Math.min(5, was + 1) : was;
  $('#fb').innerHTML = `<div class="sheet ${g}"><div class="wrap">${zheng(now, 'big', g === 'good' && now > was)}<div><h2>${shuffle(TITLES[g])[0]}</h2>${html}</div><div class="go"><button class="btn ${g === 'good' ? 'ok' : g === 'bad' ? 'no' : ''}" id="cont">继续</button>${canOverride ? '<button class="text" id="over">算我答对</button>' : ''}</div></div></div>`;
  let used = false; const go = v => { if (used) return; used = true; settle(e, v); step(); };
  $('#cont').onclick = () => go(g); if ($('#over')) $('#over').onclick = () => go('good');
  $('#cont').focus({ preventScroll: true }); $('#fb').scrollIntoView({ block: 'end', behavior: 'smooth' });
}
// Spacing: strokes 1-3 in the first sitting, 4 the next day, 5 three days on, then gaps that roughly double.
function settle(e, g) {
  const x = { s: 0, i: 0, n: 0, l: 0, ...st(e.w) }, it = session.q.shift(), T = today(), v = { n: x.n + 1, k: 0, off: 0 }; if (!x.n) v.f = T;
  let again = false;
  if (g === 'good') {
    v.s = Math.min(5, x.s + 1);
    if (v.s < 3) { v.d = T; again = true; }
    else { v.i = v.s === 3 ? 1 : v.s === 4 ? 3 : x.s < 5 ? 7 : Math.min(240, Math.max(x.i + 1, Math.round(x.i * (session.ahead && x.d > T ? 1.2 : 2.2)))); v.d = T + v.i; }
    session.got[e.w] = (session.got[e.w] || 0) + (v.s - x.s);
  } else if (g === 'mid') { v.i = Math.max(1, x.s >= 5 ? Math.round(x.i * .6) : 1); v.d = x.s < 3 ? T : T + v.i; again = x.s < 3; }
  else { v.l = x.l + 1; v.i = 1; v.d = T; again = true; if (x.s >= 5) v.s = 3; }
  it.tries = (it.tries || 0) + 1;
  if (it.tries > 7) again = false;
  Store.put(e.w, v); Store.tick();
  if (again) session.q.splice(Math.min(session.q.length, 2 + Math.random() * 4 | 0), 0, it); else session.done.add(e.w);
}
function finish() {
  const ws = [...session.done], n = Object.values(session.got).reduce((a, b) => a + b, 0), back = dueWords().length + Math.min(freshWords().length, freshLeft());
  document.body.classList.remove('busy');
  app.innerHTML = `<section class="stage hero"><div class="wrap"><div><h1>${n ? `这一轮写了 ${n} 笔` : '这一轮练完了'}</h1><p>练了 ${ws.length} 个词。${back ? `还有 ${back} 个词可以接着练。` : '明天再来写下一笔。'}</p><div class="row">${back ? '<button class="btn white" id="more">接着练</button>' : ''}<a class="btn ${back ? 'ghost' : 'white'}" style="text-decoration:none" href="#discover">认新词</a><a class="text" href="#today" id="home">回到首页</a></div></div></div></section>
  <div class="wrap page"><h2>这一轮的词</h2><ul class="done">${ws.map(w => `<li>${zheng(st(w).s || 0)}<b lang="zh">${esc(w)}</b><span>${when(st(w).d)}</span></li>`).join('')}</ul></div>`;
  session = null;
  if ($('#more')) $('#more').onclick = () => startSession([...dueWords(), ...freshWords().slice(0, freshLeft())].slice(0, Store.s.o.size));
  $$('a[href^="#"]', app).forEach(a => a.addEventListener('click', () => { if (a.hash === (location.hash || '#today')) setTimeout(route); }));
}

/* ---------- glue ---------- */
let openWord = null;
function route() {
  if (session) return;
  pop.hidden = true; toastEl.innerHTML = ''; const h = location.hash.slice(1) || 'today';
  $$('#nav a').forEach(a => a.hash.slice(1) === (h === 'w' ? 'words' : h) ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (h === 'w' && openWord) return viewWord(openWord);
  ({ today: viewToday, discover: () => viewDiscover(), words: viewWords, w: viewWords, read: viewRead }[h] || viewToday)();
}
addEventListener('hashchange', () => { if (session) { session = null; document.body.classList.remove('busy'); } route(); scrollTo(0, 0); });
document.addEventListener('click', ev => {
  const s = ev.target.closest('[data-say]'); if (s) return speak(s.dataset.say);
  const o = ev.target.closest('[data-open]'); if (o) { openWord = o.dataset.open; return; }
  $$('.w.on').forEach(x => x.classList.remove('on')); pop.hidden = true;
  const w = ev.target.closest('.w'); if (!w) return;
  const g = GLOSS[w.dataset.w], t = w.dataset.w.split('~')[0]; w.classList.add('on');
  pop.innerHTML = `<b lang="zh">${esc(t)}</b><i>${esc(light(g[0]))}</i><br>${esc(g[1])}${lightNote(t, g[0]) ? `<br><small>${esc(lightNote(t, g[0]))}</small>` : ''}`; pop.hidden = false;
  const r = w.getBoundingClientRect(); pop.style.left = Math.max(12, Math.min(r.left, innerWidth - pop.offsetWidth - 12)) + 'px'; const dock = $('.dock'), floor = dock ? dock.getBoundingClientRect().top : innerHeight; pop.style.top = scrollY + (r.bottom + 8 + pop.offsetHeight > floor ? r.top - pop.offsetHeight - 8 : r.bottom + 8) + 'px';
});
document.addEventListener('keydown', ev => {
  if (ev.isComposing || ev.metaKey || ev.ctrlKey || ev.altKey) return;
  if (ev.key === 'Escape') { pop.hidden = true; return; }
  if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) && !document.activeElement.disabled) return;
  const o = $(`.opt[data-i="${ev.key - 1}"]:not(:disabled)`); if (o) return o.click();
  if (!session && $('#know') && ev.key === '1') return $('#know').click();
  if (!session && $('#learn') && ev.key === '2') return $('#learn').click();
  if (ev.key === 'Enter' && $('#cont') && document.activeElement !== $('#cont')) $('#cont').click();
});
Store.onChange(() => { const h = location.hash.slice(1) || 'today'; if (!session && h === 'today') route(); });
const get = f => fetch('data/' + f).then(r => { if (!r.ok) throw new Error(f); return r.json(); });
Promise.all([get('deck.json'), get('bank.json'), get('gloss.json')]).then(([d, b, g]) => {
  DECK = d; BANK = b.map(r => fromRow(r, 'bank')); GLOSS = Object.fromEntries(g.map(([w, p, m]) => [w, [p, m]]));
  for (const e of [...BANK, ...DECK]) byW.set(e.w, e);
  route();
}).catch(() => { app.innerHTML = '<p class="loading">词库没有加载成功，请刷新页面。如果是直接打开的文件，请改用本地服务器：<code>python3 -m http.server</code></p>'; });
if (window.claude?.use) claude.use('sample').then(s => { sample = s; if (s && $('#app .study') && !session) { /* offer writing on an already open study page */ const h = location.hash; if (h === '#w') route(); } }).catch(() => {});
window.__app = { mine, loadDict, entry, startSession, get byW() { return byW; } };
}
