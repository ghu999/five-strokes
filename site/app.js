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

/* ---------- familiarity ----------
   Four skills, each 0-1, move toward every answer: r recognise, c choose in context, w write from memory, u use in a translation.
   Doing a harder thing well also vouches for the easier ones. Together they give 0-100 and one of five levels. */
const SKILLS = ['r', 'c', 'w', 'u'], WEIGHT = { r: 20, c: 25, w: 25, u: 30 };
const LEVELS = [['生疏', 0], ['眼熟', 20], ['熟悉', 45], ['熟练', 68], ['精通', 88]];
const skillOf = (e, k) => k === 'use' ? 'u' : k === 'type' ? 'w' : k === 'gap' || k === 'judge' || (k === 'rev' && !e.q) ? 'c' : 'r';
function skills(w) {
  const x = st(w); if (x.a) return { r: 0, c: 0, w: 0, u: 0, ...x.a };
  const s = x.s || 0;                            // practiced before levels existed: start from the strokes and the last translation
  return { r: s > 2 ? .84 : s ? .6 : 0, c: s > 2 ? .84 : s > 1 ? .6 : 0, w: s > 3 ? .6 : 0, u: Math.max(s > 4 ? .54 : 0, (x.sc || 0) * .006) };
}
const points = w => { const a = skills(w); return Math.round(SKILLS.reduce((n, k) => n + a[k] * WEIGHT[k], 0)); };
const levelOf = n => LEVELS.reduce((l, [, min], i) => n >= min ? i : l, 0);
const level = w => levelOf(points(w));
function learned(w, k, got) {                    // got: 0 wrong … 1 perfect
  const a = skills(w), i = SKILLS.indexOf(k); a[k] = +(a[k] + (got - a[k]) * .6).toFixed(3);
  if (got >= .8) for (const j of SKILLS.slice(0, i)) a[j] = Math.max(a[j], a[k]);
  return a;
}
const badge = l => `<em class="lv l${l}">${LEVELS[l][0]}</em>`;
const levelPick = w => `<select class="pick" data-lv="${esc(w)}" aria-label="修改“${esc(w)}”的等级">${LEVELS.map(([n], i) => `<option value="${i}" ${i === level(w) ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
const bindPick = done => $$('[data-lv]').forEach(x => x.onchange = () => { const v = [.1, .32, .57, .79, .95][x.value]; Store.put(x.dataset.lv, { a: { r: v, c: v, w: v, u: v } }); toast(`“${x.dataset.lv}”改为${LEVELS[x.value][0]}。`); done && done(); });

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
const STEPS = [['认意思', '看词选出正确的意思'], ['选词填空', '从容易混淆的词里选出它'], ['辨用法', '找出用对的那一句'], ['打出来', '看意思，自己打出汉字'], ['翻译', '把英文句子译成中文']];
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
    <p class="sub">${by[0] ? `还有 ${by[0]} 个词没开始练。` : ''}前三笔当天就能写完；后两笔要隔几天再练，那时才知道是不是真的记住了。每一轮的最后，都要用学过的词翻译句子。</p></section>
  <section><h2>${streak > 1 ? `连续练习 ${streak} 天` : '这一周'}</h2><div class="week">${week}</div><p class="sub">每天的答题数</p>
  <details><summary>设置与备份</summary>
    <label class="f">每天新词数<select id="oFresh">${[4, 8, 12, 20].map(n => `<option ${n === Store.s.o.fresh ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label class="f">每轮词数<select id="oSize">${[8, 15, 25, 40].map(n => `<option ${n === Store.s.o.size ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label class="f">每轮最后的翻译题<select id="oTr">${[[99, '每个词一句'], [5, '最多 5 句'], [0, '只在第五笔时翻译']].map(([v, n]) => `<option value="${v}" ${v === trMax() ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <div id="aiBox"></div>
    <p class="sub">${Store.synced ? '进度保存在你的 Claude 账号里，换设备也能接着练。' : '进度保存在这个浏览器里。想换设备，就在这里复制备份，再到另一台设备上恢复。'}</p>
    <div class="row"><button class="text" id="copy">复制备份</button></div>
    <label class="f">恢复备份<textarea id="restore" rows="2" placeholder="把备份粘贴到这里"></textarea></label><button class="btn line" id="doRestore">恢复</button>
  </details></section></div>`;
  const on = (id, f) => { const e = $(id); if (e) e.onclick = f; };
  on('#go', () => startSession([...due, ...fresh.slice(0, nf)].slice(0, total)));
  on('#ahead', () => startSession(shuffle(all).slice(0, Store.s.o.size), true));
  $('#oFresh').onchange = e => { Store.opt({ fresh: +e.target.value }); viewToday(); };
  $('#oSize').onchange = e => { Store.opt({ size: +e.target.value }); viewToday(); };
  $('#oTr').onchange = e => Store.opt({ tr: +e.target.value });
  aiBox();
  on('#copy', async () => { try { await navigator.clipboard.writeText(Store.dump()); toast('备份已复制。'); } catch { const t = $('#restore'); t.value = Store.dump(); t.select(); toast('请复制选中的文字。'); } });
  on('#doRestore', () => { try { Store.load($('#restore').value); viewToday(); toast('备份已恢复。'); } catch { toast('这不是本站的备份内容。'); } });
}

const trMax = () => Store.s.o.tr ?? 99;
let wantSettings = false;
function aiBox() {                               // how translations get graded, and the key field where one is needed
  const box = $('#aiBox'); if (!box) return;
  if (wantSettings) { box.closest('details').open = true; wantSettings = false; setTimeout(() => box.scrollIntoView({ block: 'center' })); }
  if (AI.host) { box.innerHTML = '<h3>AI 批改</h3><p class="sub">翻译题由 Claude 打分，用的是你的 Claude 账号额度。</p>'; return; }
  if (window.claude?.use) { box.innerHTML = '<h3>AI 批改</h3><p class="sub">现在连不上 Claude。你可以对照参考译文，自己打分。</p>'; return; }
  box.innerHTML = AI.key ? '<h3>AI 批改</h3><p class="sub">已连接。翻译题由 Claude 打分，费用算在你的 API 账户上。</p><button class="btn line" id="keyOff" style="margin-top:10px">删除密钥</button>'
    : `<h3>AI 批改</h3><p class="sub">想让 Claude 给翻译打分，需要一个 <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noopener">Claude API 密钥</a>。密钥只存在这个浏览器里，不会进入备份，也只会发给 Anthropic。请给它设一个消费上限，也别在公用电脑上保存。</p>
    <label class="f">API 密钥<input id="apiKey" type="password" autocomplete="off" spellcheck="false" placeholder="sk-ant-…"></label><button class="btn line" id="keyOn">连接</button>`;
  if ($('#keyOff')) $('#keyOff').onclick = async () => { await AI.setKey(''); aiBox(); toast('密钥已删除。'); };
  if ($('#keyOn')) $('#keyOn').onclick = async ev => {
    const k = $('#apiKey').value.trim(); if (!k) return toast('请先粘贴密钥。');
    ev.target.disabled = true; ev.target.textContent = '正在检查…';
    try { await AI.setKey(k); aiBox(); toast('连接成功，翻译题会自动打分。'); } catch (e) { ev.target.disabled = false; ev.target.textContent = '连接'; toast(AI.why(e)); }
  };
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
    <button class="btn line" id="flip">${on ? '标为认识' : '开始学'}</button>${on ? `<span class="row">${zheng(x.s || 0)}<span class="sub" style="margin:0">${x.n ? when(x.d) : '还没开始'}${x.sc != null ? ` · 上次翻译 ${x.sc} 分` : ''}</span>${levelPick(w)}</span>` : ''}</div></div>`;
  $('#now').onclick = () => { if (!on) Store.put(w, { k: 0, off: 0 }); startSession([w], true); };
  $('#flip').onclick = () => { Store.put(w, { k: on ? 1 : 0, off: 0 }); viewWord(w); };
  bindPick();
  bindStudy(e, () => viewWord(w));
}
const when = d => { const n = d - today(); return n <= 0 ? '该复习了' : n === 1 ? '明天复习' : `${n} 天后复习`; };

/* ---------- phrase list ---------- */
const FILTERS = [['learn', '在学'], ['known', '认识'], ['all', '全部'], ['ch', '周扒片'], ['6', 'HSK 6'], ['7', 'HSK 7–9'], ['mine', '来自字幕']];
let filt = '', query = '', cap = 60, lvl = -1, quizN = 10;
const flat = s => s.normalize('NFD').replace(/[\u0300-\u036f\s]/g, '').toLowerCase();
function viewWords() {
  if (!filt) filt = learning().length ? 'learn' : 'all';
  app.innerHTML = `<div class="wrap page"><h1>词库</h1><section id="quiz"></section><input id="q" type="search" placeholder="搜索汉字、拼音或英文释义" aria-label="搜索词库" value="${esc(query)}">
  <div class="chips" role="group" aria-label="筛选">${FILTERS.map(([k, n]) => `<button data-f="${k}" aria-pressed="${k === filt}">${n}</button>`).join('')}</div><div id="lvls"></div><div id="out"></div></div>`;
  $('#q').oninput = ev => { query = ev.target.value; cap = 60; rows(); };
  $$('[data-f]').forEach(b => b.onclick = () => { filt = b.dataset.f; lvl = -1; cap = 60; $$('[data-f]').forEach(x => x.setAttribute('aria-pressed', x === b)); rows(); });
  rows();
}
function quizPanel() {
  const all = learning(), from = lvl < 0 ? all : all.filter(w => level(w) === lvl), n = Math.min(quizN, from.length);
  $('#quiz').innerHTML = !all.length ? '' : `<div><h2>随机抽查</h2><p>从在学的 ${all.length} 个词里${lvl < 0 ? '' : `挑出“${LEVELS[lvl][0]}”的，`}随机抽 ${n} 个，换着方式考你：答对了下一题变难，答错了变简单。考完给每个词标出熟悉程度。</p></div>
    <div class="row"><label>抽几个<select id="qn">${[5, 10, 20, 50].map(x => `<option ${x === quizN ? 'selected' : ''}>${x}</option>`).join('')}</select></label><button class="btn white" id="quizGo" ${n ? '' : 'disabled'}>开始抽查</button></div>`;
  if (!all.length) return;
  $('#qn').onchange = ev => { quizN = +ev.target.value; quizPanel(); };
  $('#quizGo').onclick = () => startQuiz(shuffle(from).slice(0, quizN));
}
function levelChips() {
  const all = learning();
  $('#lvls').innerHTML = filt !== 'learn' || !all.length ? '' : `<div class="chips small" role="group" aria-label="熟悉程度">${[[-1, '全部等级', all.length], ...LEVELS.map(([n], i) => [i, n, all.filter(w => level(w) === i).length])].map(([i, n, c]) => `<button data-l="${i}" aria-pressed="${i === lvl}">${n} ${c}</button>`).join('')}</div>`;
  $$('[data-l]').forEach(b => b.onclick = () => { lvl = +b.dataset.l; cap = 60; rows(); });
}
function rows() {
  levelChips(); quizPanel();
  const mine = Object.keys(Store.s.c).filter(w => !byW.has(w)).map(entry), q = query.trim(), fq = flat(q);
  let L = [...DECK, ...mine, ...BANK].filter(e => filt === 'all' || (filt === 'learn' ? active(e.w) && (lvl < 0 || level(e.w) === lvl) : filt === 'known' ? st(e.w).k : filt === 'ch' ? e.k === 'ch' : filt === 'mine' ? e.k === 'mine' : e.l === +filt));
  if (filt === 'learn') L.sort((a, b) => points(a.w) - points(b.w));      // weakest first
  if (q) L = L.filter(e => e.w.includes(q) || flat(e.p).startsWith(fq) || (/[a-z]{3}/.test(fq) && e.d.toLowerCase().includes(q.toLowerCase())));
  $('#out').innerHTML = !L.length ? `<p class="empty">${q ? '这个词表里没有找到。' : lvl >= 0 ? '这个等级还没有词。' : filt === 'learn' ? '你还没有在学的词。去“认词”里挑一些，或者在这里点“学”。' : filt === 'known' ? '标为“认识”的词会出现在这里。' : '从字幕里添加的词会出现在这里。'}</p>`
    : `<p class="sub">共 ${L.length.toLocaleString()} 个词</p><ul class="list">${L.slice(0, cap).map(e => `<li>${active(e.w) ? zheng(st(e.w).s || 0) : '<span></span>'}<div><a href="#w" data-open="${esc(e.w)}" lang="zh">${esc(e.w)}</a><small>${esc(light(e.p))}${active(e.w) ? ' ' + badge(level(e.w)) : ''}</small></div><p>${esc(e.g)}</p><div class="acts"><button class="text" data-t="${esc(e.w)}">${active(e.w) ? '认识了' : '学'}</button></div></li>`).join('')}</ul>${L.length > cap ? '<button class="btn line" id="more" style="margin-top:18px">显示更多</button>' : ''}`;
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
const FULL = ['mean', 'gap', 'judge', 'type'], BARE = ['mean', 'rev', 'tone', 'type'];          // the fifth stroke is the closing translation
const kind = e => { const s = st(e.w).s || 0, L = e.q ? FULL : BARE; return L[s] || shuffle(e.q ? ['gap', 'judge', 'tone', 'type'] : ['rev', 'tone', 'type'])[0]; };
const turn = (e, n) => ((st(e.w).n || 0) + e.w.codePointAt(0)) % n;      // moves on with every answer, so a sentence never comes twice in a row
const fresh3 = e => { const i = turn(e, 3); session.q[0].seen.push(e.q[i][1]); return e.q[i]; };
const owe = w => Math.max(1, 3 - (st(w).s || 0));
const canTranslate = w => { const e = entry(w); return !!e && (!!e.q || AI.on); };
const closing = () => {                          // translations still to come this round
  const room = Math.max(0, trMax() - session.trs);
  return session.finals.length + Math.min(room, session.q.filter(x => canTranslate(x.w)).length);
};
const left = () => session.q.reduce((n, x) => n + owe(x.w), 0) + closing();
function startSession(words, ahead) {
  const items = shuffle(words).map(w => ({ w, seen: [] })), fifth = x => (st(x.w).s || 0) === 4;
  items.forEach(x => x.fifth = fifth(x));
  session = { q: items.filter(x => !x.fifth), finals: items.filter(x => x.fifth), trs: 0, total: words.length, done: new Set(), got: {}, score: {}, ahead: !!ahead };
  session.owed = left();
  document.body.classList.add('busy'); step();
}
function quit() { session = null; document.body.classList.remove('busy'); route(); scrollTo(0, 0); }
function step() {
  scrollTo(0, 0); toastEl.innerHTML = '';
  if (session.quiz) return quizStep();
  const it = session.q[0]; if (!it) return session.finals.length ? askFinal() : finish();
  const e = entry(it.w); if (!e) { session.q.shift(); return step(); }
  ask(e, kind(e));
}
const frame = (title, prompt, answer) => {
  const pc = session.quiz ? quizProgress() : Math.max(0, Math.round(100 * (1 - left() / session.owed)));
  app.innerHTML = `<div class="top"><button id="x" aria-label="离开练习">×</button><div class="prog" role="progressbar" aria-label="本轮进度" aria-valuenow="${pc}" aria-valuemax="100"><i style="width:${Math.max(3, pc)}%"></i></div><span>${session.q.length ? `还剩 ${session.q.length} 个词` : `还剩 ${session.finals.length} 句翻译`}</span></div>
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
  session.kind = k;
  const meaning = `<p><b class="zh" lang="zh">${esc(e.w)}</b> ${esc(light(e.p))}：${esc(e.g)}</p>`;
  if (k === 'mean') {
    const wrong = e.x ? [...shuffle(e.x).slice(0, 2).map(x => x[1]), ...others(e, 2, DECK).map(x => x.g)] : others(e, 4).map(x => x.g);
    return choose(e, '这个词是什么意思？', heard(e), [{ t: e.g, ok: 1 }, ...wrong.map(t => ({ t }))], '', false, o => meaning + (o.ok ? '' : `<p>${esc(e.n || e.dict)}</p>`));
  }
  if (k === 'gap') {
    const [zh, en] = fresh3(e), [a, b] = zh.split(e.w);
    return choose(e, '选词填空', `<p class="zhs" lang="zh">${esc(a)}<span class="blank">${'　'.repeat(e.w.length)}</span>${esc(b)}</p><p class="en">${esc(en)}</p>`, [{ t: e.w, ok: 1 }, ...e.x.map(x => ({ t: x[0], m: x[1] })), ...others(e, 2, DECK).map(x => ({ t: x.w, m: x.g }))], 'duo', true, o => (o.ok ? '' : `<p><b class="zh" lang="zh">${esc(o.t)}</b> 的意思是：${esc(o.m)}</p>`) + meaning);
  }
  if (k === 'judge') { const [zh, en] = fresh3(e); return choose(e, '只有一句用对了，是哪一句？', heard(e), [{ t: zh, ok: 1, y: en }, ...e.b.map(x => ({ t: x[0], y: x[1] }))], 'one', true, () => meaning); }
  if (k === 'rev') return choose(e, '哪个词符合这个意思？', `<p class="def">${esc(e.dict)}</p>`, [{ t: e.w, ok: 1 }, ...others(e, 5).map(x => ({ t: x.w, m: x.g }))], 'duo', true, o => (o.ok ? '' : `<p><b class="zh" lang="zh">${esc(o.t)}</b> 的意思是：${esc(o.m)}</p>`) + meaning);
  if (k === 'tone') return choose(e, '哪个声调是对的？', grid(e.w), [{ t: e.p, ok: 1 }, ...retone(e.p).map(t => ({ t }))], '', false, () => meaning);
  return askType(e);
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
/* ---------- the closing translation ---------- */
async function pickSentence(e, it) {             // [Chinese, English], in a situation this round hasn't shown yet
  const n = st(e.w).t || 0, pool = e.q ? [[e.tz, e.te], ...e.q] : [], open = pool.filter(x => !it.seen.includes(x[1]));
  if (AI.on && (!open.length || n >= pool.length || it.swap)) { try { return await AI.sentence(e, [...pool.map(x => x[1]), ...it.seen]); } catch {} }
  return open.length ? open[n % open.length] : pool.length ? pool[n % pool.length] : null;
}
const wait = t => `<div class="sheet mid"><div class="wrap"><span class="spin"></span><p>${t}</p></div></div>`;
async function askFinal() {
  const it = session.quiz ? session.q[0] : session.finals[0], e = entry(it.w), mine = session, stage = session.quiz ? '' : '最后一关：'; if (!e) { session.finals.shift(); return step(); }
  session.kind = 'use';
  if (!it.pair) {
    if (AI.on && (!e.q || it.swap || (st(e.w).t || 0) > 3)) { frame(stage + '翻译', '<p class="def">…</p>', ''); $('#fb').innerHTML = wait('正在想一个新句子…'); }
    it.pair = await pickSentence(e, it) || []; it.swap = 0; if (session !== mine) return;
    if (it.pair[1]) it.seen.push(it.pair[1]);
  }
  const [zh, en] = it.pair, ai = AI.on && en;
  frame(stage + (en ? '翻译' : '造句'), en ? `<p class="def" lang="en">${esc(en)}</p><p class="en">译成中文，并用上 <button class="chip" id="peek" lang="zh">${esc(e.w)}</button></p>` : `${grid(e.w)}<p class="en">用这个词写一个句子。最好写自己生活里的真事，更容易记住。</p>`,
    `<form id="f"><textarea id="ans" lang="zh" placeholder="在这里写中文" aria-label="你的译文">${esc(it.draft || '')}</textarea><div class="send"><button class="btn">${ai ? '请 Claude 打分' : '对照参考译文'}</button>${en && (ai || (e.q && it.seen.length < 4)) ? '<button type="button" class="text" id="swap">换一句</button>' : ''}<button type="button" class="text" id="idk">我不会</button></div></form>
     ${ai || !en || window.claude?.use ? '' : '<p class="sub">想自动打分？<button class="text" id="toKey">在设置里连接 Claude</button></p>'}`);
  const ta = $('#ans'); if (matchMedia('(min-width:700px)').matches) ta.focus();
  const lock = on => $$('#f textarea,#f button').forEach(x => x.disabled = on);
  $('#peek')?.addEventListener('click', () => toast(`${e.w}（${light(e.p)}）：${e.g}`));
  $('#swap')?.addEventListener('click', () => { it.pair = null; it.swap = 1; it.draft = ''; askFinal(); });
  $('#toKey')?.addEventListener('click', () => { wantSettings = true; location.hash === '#today' ? quit() : location.hash = '#today'; });
  $('#idk').onclick = () => { lock(true); it.first ??= 0; result(e, it, null, ''); };
  ta.oninput = () => it.draft = ta.value;
  ta.onkeydown = ev => { if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing && ev.keyCode !== 229) { ev.preventDefault(); $('#f').requestSubmit(); } };
  $('#f').onsubmit = async ev => {
    ev.preventDefault(); const v = ta.value.trim();
    if ((v.match(/[\u4e00-\u9fff]/g) || []).length < 4) return toast('请写一个完整的中文句子。');
    if (!it.warned && !v.includes(e.w) && !(e.tr && v.includes(e.tr))) { it.warned = 1; return toast(`还没有用上“${e.w}”。改一改，或者再点一次直接提交。`); }
    lock(true); toastEl.innerHTML = '';
    if (!ai) return selfGrade(e, it, v);
    $('#fb').innerHTML = wait('Claude 正在批改…'); $('#fb').scrollIntoView({ block: 'end' });
    try { const g = await AI.grade(e, en, zh, v); if (session === mine) { it.first ??= g.score; result(e, it, g, v); } }
    catch (err) {
      if (session !== mine) return; lock(false);
      $('#fb').innerHTML = `<div class="sheet bad"><div class="wrap"><span></span><p>${esc(AI.why(err))}</p><div class="go"><button class="btn line" id="own">自己打分</button></div></div></div>`;
      $('#own').onclick = () => { lock(true); selfGrade(e, it, v); };
    }
  };
}
function marked(v, errors) {                     // the learner's sentence with each mistake underlined
  let out = [[v, 0]];
  errors.forEach(({ wrong }) => { if (!wrong) return; const i = out.findIndex(([t, x]) => !x && t.includes(wrong)); if (i < 0) return; const [t] = out[i], k = t.indexOf(wrong); out.splice(i, 1, [t.slice(0, k), 0], [wrong, 1], [t.slice(k + wrong.length), 0]); });
  return out.map(([t, x]) => x ? `<u>${esc(t)}</u>` : esc(t)).join('');
}
const grading = n => n >= 85 ? 'good' : n >= 60 ? 'mid' : 'bad';
function result(e, it, g, v) {
  const [zh] = it.pair, score = it.first, level = grading(score), again = it.tried ? '' : '<button class="btn line" id="redo">再写一次</button>';
  $('.a').innerHTML = `${g ? `<div class="mark"><div class="num ${grading(g.score)}"><b>${g.score}</b><span>分</span></div><div class="parts">${g.parts.map(p => `<div><span>${p.n}</span><i><em style="width:${p.got / p.max * 100}%"></em></i><span>${p.got}/${p.max}</span></div>`).join('')}</div></div>
    <h3>你的译文</h3><p class="zhs yours" lang="zh">${marked(v, g.errors)}</p>
    ${g.errors.length ? `<ul class="fix">${g.errors.map(x => `<li><p class="zhs" lang="zh">${x.wrong ? `<s>${esc(x.wrong)}</s>` : '<span class="miss">漏了</span>'} → <b>${esc(x.right)}</b></p><p>${esc(x.why)}</p></li>`).join('')}</ul>` : ''}
    ${g.better && g.better !== v ? `<h3>改好以后 ${say(g.better, '改好的句子')}</h3><p class="zhs" lang="zh">${esc(g.better)}</p>` : ''}` : ''}
    ${zh && zh !== g?.better ? `<h3>参考译文 ${say(zh, '参考译文')}</h3><p class="zhs" lang="zh">${esc(zh)}</p>` : ''}
    ${g && g.good ? `<h3>写得好的地方</h3><p>${esc(g.good)}</p>` : ''}${g && g.tip ? `<h3>下次注意</h3><p>${esc(g.tip)}</p>` : ''}${g ? '' : `<p style="margin-top:14px">${esc(e.n || e.dict)}</p>`}`;
  $('#fb').innerHTML = `<div class="sheet ${level} slim"><div class="wrap"><div class="row">${g || it.first === 0 ? again : ''}<button class="btn ${level === 'good' ? 'ok' : ''}" id="cont">继续</button></div></div></div>`;
  let used = false; $('#cont').onclick = () => { if (used) return; used = true; closeFinal(e, level, g || it.tried ? score : 0); step(); };
  if ($('#redo')) $('#redo').onclick = () => { it.tried = 1; it.draft = v; askFinal(); };
  if (it.tried && g) toast(`第一次 ${it.first} 分，这一次 ${g.score} 分。${session.quiz ? '等级' : '复习时间'}按第一次算。`);
  scrollTo(0, 0); $('#cont').focus({ preventScroll: true });
}
function selfGrade(e, it, v) {
  const [zh, en] = it.pair;
  $('#fb').innerHTML = `<div class="sheet mid"><div class="wrap"><div style="grid-column:1/-1"><h2>你觉得自己答得怎么样？</h2>${zh ? `<p>参考译文：<span class="zh" lang="zh">${esc(zh)}</span></p>` : ''}<p>${esc(e.n || e.dict)}</p>${en ? '<button class="text" id="cp">复制批改请求，发给任何 AI 聊天工具</button>' : ''}</div><div class="self"><button class="btn no" data-g="bad">没答对</button><button class="btn line" data-g="mid">差一点</button><button class="btn ok" data-g="good">答对了</button></div></div></div>`;
  if ($('#cp')) $('#cp').onclick = async () => { try { await navigator.clipboard.writeText(AI.task(e, en, zh, v) + '\n\nGive the total out of 100 and the four part scores first, then the rest, as readable text.'); toast('已复制，粘贴到 AI 聊天工具里就能批改。'); } catch { toast('浏览器不允许复制。'); } };
  $$('[data-g]').forEach(b => b.onclick = () => { closeFinal(e, b.dataset.g); step(); }); $('#fb').scrollIntoView({ block: 'end' });
}
function closeFinal(e, g, score) {               // the first attempt decides when the phrase comes back
  if (session.quiz) return quizSettle(e, g, score);
  const it = session.finals.shift(), x = { s: 0, i: 1, n: 0, l: 0, d: 0, ...st(e.w) }, T = today(), v = { n: x.n + 1, t: (x.t || 0) + 1, k: 0, off: 0 };
  if (score != null) { v.sc = score; session.score[e.w] = score; }
  if (it.fifth) {                                // due for its fifth stroke; otherwise the translation is extra practice
    if (g === 'good') { v.s = 5; v.i = 7; session.got[e.w] = (session.got[e.w] || 0) + 1; } else v.i = g === 'mid' ? 2 : 1;
    v.d = T + v.i;
  } else if (g !== 'good') { v.i = Math.max(1, Math.round(x.i * (g === 'mid' ? .7 : .4))); v.d = Math.min(Math.max(x.d, T + 1), T + v.i); }
  if (g === 'bad') v.l = x.l + 1;
  v.a = learned(e.w, 'u', score != null ? score / 100 : worth(g));
  Store.put(e.w, v); Store.tick(); session.done.add(e.w);
}

/* ---------- feedback and spacing ---------- */
const TITLES = { good: ['对了', '没错', '答对了', '很好'], mid: ['差一点'], bad: ['不太对'] };
function feedback(e, g, html, canOverride) {
  const was = st(e.w).s || 0, now = g === 'good' && !session.quiz ? Math.min(5, was + 1) : was;
  $('#fb').innerHTML = `<div class="sheet ${g}"><div class="wrap">${zheng(now, 'big', g === 'good' && now > was)}<div><h2>${shuffle(TITLES[g])[0]}</h2>${html}</div><div class="go"><button class="btn ${g === 'good' ? 'ok' : g === 'bad' ? 'no' : ''}" id="cont">继续</button>${canOverride ? '<button class="text" id="over">算我答对</button>' : ''}</div></div></div>`;
  let used = false; const go = v => { if (used) return; used = true; settle(e, v); step(); };
  $('#cont').onclick = () => go(g); if ($('#over')) $('#over').onclick = () => go('good');
  $('#cont').focus({ preventScroll: true }); $('#fb').scrollIntoView({ block: 'end', behavior: 'smooth' });
}
// Spacing: strokes 1-3 in the first sitting, 4 the next day, 5 three days on, then gaps that roughly double.
const worth = g => ({ good: 1, mid: .5, bad: 0 }[g]);
function settle(e, g) {
  if (session.quiz) return quizSettle(e, g);
  const x = { s: 0, i: 0, n: 0, l: 0, ...st(e.w) }, it = session.q.shift(), T = today(), v = { n: x.n + 1, k: 0, off: 0 }; if (!x.n) v.f = T;
  let again = false;
  if (g === 'good') {
    v.s = Math.min(5, x.s + 1);
    if (v.s < 3) { v.d = T; again = true; }
    else { v.i = v.s === 3 ? 1 : v.s === 4 ? 3 : x.s < 5 ? 7 : Math.min(240, Math.max(x.i + 1, Math.round(x.i * (session.ahead && x.d > T ? 1.2 : 2.2)))); v.d = T + v.i; }
    session.got[e.w] = (session.got[e.w] || 0) + (v.s - x.s);
  } else if (g === 'mid') { v.i = Math.max(1, x.s >= 5 ? Math.round(x.i * .6) : 1); v.d = x.s < 3 ? T : T + v.i; again = x.s < 3; }
  else { v.l = x.l + 1; v.i = 1; v.d = T; again = true; if (x.s >= 5) v.s = 3; }
  v.a = learned(e.w, skillOf(e, session.kind), worth(g));
  it.tries = (it.tries || 0) + 1;
  if (it.tries > 7) again = false;
  Store.put(e.w, v); Store.tick();
  if (again) session.q.splice(Math.min(session.q.length, 2 + Math.random() * 4 | 0), 0, it);
  else { session.done.add(e.w); if (session.trs < trMax() && canTranslate(e.w)) { session.trs++; session.finals.splice(Math.random() * (session.finals.length + 1) | 0, 0, it); } }
}
function finish() {
  const ws = [...session.done], n = Object.values(session.got).reduce((a, b) => a + b, 0), back = dueWords().length + Math.min(freshWords().length, freshLeft());
  document.body.classList.remove('busy');
  app.innerHTML = `<section class="stage hero"><div class="wrap"><div><h1>${n ? `这一轮写了 ${n} 笔` : '这一轮练完了'}</h1><p>练了 ${ws.length} 个词。${back ? `还有 ${back} 个词可以接着练。` : '明天再来写下一笔。'}</p><div class="row">${back ? '<button class="btn white" id="more">接着练</button>' : ''}<a class="btn ${back ? 'ghost' : 'white'}" style="text-decoration:none" href="#discover">认新词</a><a class="text" href="#today" id="home">回到首页</a></div></div></div></section>
  <div class="wrap page"><h2>这一轮的词</h2><ul class="done">${ws.map(w => `<li>${zheng(st(w).s || 0)}<b lang="zh">${esc(w)}</b><span>${session.score[w] != null ? `翻译 ${session.score[w]} 分 · ` : ''}${when(st(w).d)}</span></li>`).join('')}</ul></div>`;
  session = null;
  if ($('#more')) $('#more').onclick = () => startSession([...dueWords(), ...freshWords().slice(0, freshLeft())].slice(0, Store.s.o.size));
  $$('a[href^="#"]', app).forEach(a => a.addEventListener('click', () => { if (a.hash === (location.hash || '#today')) setTimeout(route); }));
}

/* ---------- random check from the phrase list ----------
   Each phrase climbs or drops a four-rung ladder, starting near its current level: two or three questions, never the same kind twice. */
const RUNG = [null, ['mean', 'tone'], ['gap', 'judge'], ['type'], ['use']], RUNG_BARE = [null, ['mean', 'tone'], ['rev'], ['type'], ['use']];
const KIND = { mean: '认意思', tone: '辨声调', gap: '选词填空', judge: '辨用法', rev: '选词', type: '打出来', use: '翻译' };
function startQuiz(words) {
  const q = shuffle(words).map(w => ({ w, seen: [], r: Math.min(3, level(w) + 1), lo: 0, hi: canTranslate(w) ? 5 : 4, log: [], was: level(w) }));
  q.forEach(x => x.r = Math.min(x.r, x.hi - 1));
  session = { quiz: true, q, items: [...q], total: q.length, finals: [], done: new Set(), got: {}, score: {} };
  document.body.classList.add('busy'); step();
}
const quizProgress = () => Math.round(100 * session.items.reduce((n, x) => n + (x.end ? 1 : x.log.length / 3), 0) / session.total);
function quizStep() {
  const it = session.q[0]; if (!it) return quizDone();
  const e = entry(it.w), kinds = (e.q ? RUNG : RUNG_BARE)[it.r], k = shuffle(kinds.filter(x => !it.log.some(l => l[0] === x)))[0] || kinds[0];
  k === 'use' ? askFinal() : ask(e, k);
}
function quizSettle(e, g, score) {
  const it = session.q.shift(), k = session.kind, x = { s: 0, i: 0, n: 0, l: 0, d: 0, ...st(e.w) }, T = today(), pass = g === 'good' || (k === 'use' && g === 'mid');
  const v = { n: x.n + 1, a: learned(e.w, skillOf(e, k), score != null ? score / 100 : worth(g)) };
  if (!x.n) { v.f = T; v.d = T; }
  if (k === 'use') { v.t = (x.t || 0) + 1; if (score != null) v.sc = score; }
  if (!pass) { v.l = x.l + 1; v.d = x.d ? Math.min(x.d, T) : T; }                    // a miss brings the phrase back into today's practice
  Store.put(e.w, v); Store.tick();
  it.log.push([k, pass ? (g === 'good' ? 2 : 1) : 0, score]);
  pass ? it.lo = it.r++ : it.hi = it.r--;
  const settled = it.r <= it.lo || it.r >= it.hi;
  if (settled && it.log.length < 2) it.r = pass ? 2 : 1;                                // one answer is not enough to judge by
  if ((settled && it.log.length > 1) || it.log.length > 2) it.end = 1;
  else session.q.splice(Math.min(session.q.length, 2 + Math.random() * 4 | 0), 0, it);
}
function quizDone() {
  const L = session.items.map(x => ({ ...x, now: level(x.w), e: entry(x.w) })).sort((a, b) => points(a.w) - points(b.w)), count = LEVELS.map((_, i) => L.filter(x => x.now === i).length);
  const weak = L.filter(x => x.now < 2 || x.log.some(l => !l[1])).map(x => x.w), up = L.filter(x => x.now > x.was).length;
  document.body.classList.remove('busy'); session = null; pop.hidden = true; toastEl.innerHTML = '';
  app.innerHTML = `<section class="stage hero"><div class="wrap one"><h1>抽查了 ${L.length} 个词</h1><p>${up ? `${up} 个词升了级。` : ''}${weak.length ? `${weak.length} 个还不稳，答错的已经放回今天的复习里。` : '每一个都答得很稳。'}</p>
    <div class="spread" role="img" aria-label="${LEVELS.map(([n], i) => `${n} ${count[i]} 个`).join('，')}">${LEVELS.map(([n], i) => count[i] ? `<div style="flex:${count[i]}" class="l${i}"><b>${count[i]}</b><span>${n}</span></div>` : '').join('')}</div>
    <div class="row">${weak.length ? '<button class="btn white" id="weak">重点练薄弱的词</button>' : ''}<button class="btn ${weak.length ? 'ghost' : 'white'}" id="again">再抽一次</button><button class="text" id="back">回到词库</button></div></div></section>
  <div class="wrap page"><ul class="list marks">${L.map(({ w, e, was, now, log }) => `<li><div><a href="#w" data-open="${esc(w)}" lang="zh">${esc(w)}</a><small>${esc(light(e.p))}</small></div><div><p>${esc(e.g)}</p><p class="log">${log.map(([k, ok, sc]) => `<span class="${['no', 'half', 'yes'][ok]}">${KIND[k]} ${ok ? '✓' : '✗'}${sc != null ? ` ${sc} 分` : ''}</span>`).join('')}</p></div><div class="lvc">${was !== now ? `<small>${LEVELS[was][0]} →</small>` : ''}${levelPick(w)}</div></li>`).join('')}</ul><p class="sub">觉得等级不准，可以直接改。</p></div>`;
  bindPick(); scrollTo(0, 0);
  if ($('#weak')) $('#weak').onclick = () => startSession(weak, true);
  $('#again').onclick = () => { const all = learning(), from = lvl < 0 ? all : all.filter(w => level(w) === lvl); startQuiz(shuffle(from.length ? from : all).slice(0, quizN)); };
  $('#back').onclick = () => { filt = 'learn'; location.hash === '#words' ? route() : location.hash = '#words'; scrollTo(0, 0); };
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
if (window.claude?.use) claude.use('sample').then(s => { sample = s; AI.setHost(s); if (!session) aiBox(); if (s && $('#app .study') && !session) { /* offer writing on an already open study page */ const h = location.hash; if (h === '#w') route(); } }).catch(() => {});
window.__app = { mine, loadDict, entry, startSession, startQuiz, cur: () => session?.q[0]?.w, get byW() { return byW; } };
}
