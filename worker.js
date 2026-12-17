// RhythmForge Telegram bot — runs free on Cloudflare Workers (no PC needed).
//
// Customers: /start → send the song (MP3 or a video) → send their photos/videos → pick a style → pay in Stars (or free)
//   → they get a place in the queue → the finished video arrives in the chat.
// You (the owner): open the Mini App from the menu button and tap "Auto-render queue": your phone builds and sends
//   every queued video by itself. You can also still edit by hand.
//
// Settings (Worker → Settings → Variables and Secrets):
//   BOT_TOKEN   (secret)  the token @BotFather gave you
//   OWNER_ID              your Telegram user id (ask @userinfobot)
//   APP_URL               where the Mini App page lives, e.g. https://yourname.github.io/rhythmforge/
//   SETUP_KEY   (secret)  any password you make up; used once to connect the bot
//   PRICE_STARS           price in Telegram Stars for every 30 s of video (200 → 30 s = 200⭐, 60 s = 400⭐; 0 = free, no payment step)
//   MAX_CLIPS             most photos/videos a customer can send (default 15)
//   MAX_CLIPS_PC          most photos/videos while you render in PC mode (default 50)
//   MAX_SECONDS           longest video made (default 90; longer songs use the part around the drop)
//   PRESETS               optional: the styles customers can pick, comma separated (default: all)
//   REVIEW_MEDIA          1 (default) = you get every photo/video to approve or decline before it is queued; 0 = skip
//   REVIEW_RESULT         1 (default) = finished videos come to you first with Send / Redo buttons; 0 = straight to the customer
// Binding (Worker → Settings → Bindings): KV namespace bound as ORDERS

const tok = env => String(env.BOT_TOKEN || '').trim().replace(/^bot/i, '');   // copied tokens often carry a space or line break
const TG = (env, method, body) => fetch(`https://api.telegram.org/bot${tok(env)}/${method}`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {})
}).then(r => r.json());

const say = (env, chat, text, extra) => TG(env, 'sendMessage', Object.assign({ chat_id: chat, text, parse_mode: 'HTML', disable_web_page_preview: true }, extra || {}));
const esc = s => String(s || '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const isOwner = (env, id) => String(id) === String(env.OWNER_ID).trim();
const newId = () => Date.now().toString(36).slice(-6) + Math.floor(Math.random() * 36 * 36).toString(36);

const ALL_PRESETS = ['PMV Hype', 'PMV Hypno', 'High Energy Montage', 'Smooth Cinematic', 'Rapid Fire', 'Building Intensity', 'Sync Wall', 'Colour Story', 'Drop Riser', 'Flow', 'Matched Panels', 'Cock Hero', 'Minimal'];
const presets = env => { const L = String(env.PRESETS || '').split(',').map(x => x.trim()).filter(x => ALL_PRESETS.includes(x)); return L.length ? L : ALL_PRESETS; };
const maxClips = env => env._pc ? Math.max(1, Math.min(100, Number(env.MAX_CLIPS_PC) || 50)) : Math.max(1, Math.min(100, Number(env.MAX_CLIPS) || 15));   // PC mode (set from the Station) allows more
const maxSecs = env => Math.max(15, Math.min(300, Number(env.MAX_SECONDS) || 90));
const SHAPES = { v: ['Vertical 9:16', '📱'], h: ['Horizontal 16:9', '🖥'], q: ['Square 1:1', '⬛'] };
const reviewMedia = env => String(env.REVIEW_MEDIA ?? '1') !== '0';
const reviewResult = env => String(env.REVIEW_RESULT ?? '1') !== '0';
const per30 = env => Math.max(0, Math.round(Number(env.PRICE_STARS) || 0));
const priceFor = (env, sec) => per30(env) * Math.ceil((sec || 30) / 30);
const LENGTHS = [15, 30, 45, 60, 90, 120, 180, 240, 300];
const HOW = env => `<b>How it works</b>
1️⃣ Send your song: an MP3 (or a video; I use its sound)
2️⃣ Send up to ${maxClips(env)} photos or videos for the edit (as photos/videos, max 20 MB each), then tap <b>Done</b>
3️⃣ Pick a style, the format (vertical, horizontal or square) and how long it should be (up to ${maxSecs(env)} s)
4️⃣ ${per30(env) > 0 ? `Pay ${per30(env)}⭐ for every 30 s` : 'Confirm'} and you get a place in the queue
5️⃣ Your beat-synced video arrives right here, always with the drop of your song in it`;

let ORIGIN = '';   // this worker's own address, filled in on every request
async function sha(s) { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join(''); }
// Station link: a private key that lets RhythmForge Station run in a normal browser window (no Telegram needed). Only its hash is stored.
async function newStationLink(env) {
  const key = [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, '0')).join('');
  await env.ORDERS.put('station', await sha(key));
  return env.APP_URL + (env.APP_URL.includes('?') ? '&' : '?') + 'station=1&api=' + encodeURIComponent(ORIGIN) + '#k=' + key;
}
// Remove an order. A paid order gets its Stars back and the customer is told; unpaid ones (tests) go quietly unless notify is set.
async function cancelOrder(env, o, notify) {
  let refunded = false;
  if (o.paid && o.charge && o.user && o.user.id) { const r = await TG(env, 'refundStarPayment', { user_id: o.user.id, telegram_payment_charge_id: o.charge }); refunded = !!r.ok; }
  if (refunded) await say(env, o.chat, `Your order #${o.id} was cancelled and your ${o.paid}⭐ were refunded.`);
  else if (notify) await say(env, o.chat, `Your order #${o.id} was cancelled.`);
  await env.ORDERS.delete('order:' + o.id);
  return refunded;
}
async function getJ(env, key) { const v = await env.ORDERS.get(key); return v ? JSON.parse(v) : null; }
async function putJ(env, key, val, ttl) { await env.ORDERS.put(key, JSON.stringify(val), ttl ? { expirationTtl: ttl } : undefined); }

function cors(req, extra) {
  const h = new Headers(extra || {});
  h.set('Access-Control-Allow-Origin', req.headers.get('Origin') || '*');
  h.set('Access-Control-Allow-Headers', 'Content-Type, X-Init-Data, X-Station-Key');
  h.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  h.set('Access-Control-Expose-Headers', 'X-File-Name');
  return h;
}
const text = (req, s, status) => new Response(s, { status: status || 200, headers: cors(req, { 'Content-Type': 'text/plain; charset=utf-8' }) });
const json = (req, o, status) => new Response(JSON.stringify(o), { status: status || 200, headers: cors(req, { 'Content-Type': 'application/json' }) });

// Telegram Mini App sign-in check: the page sends Telegram.WebApp.initData; it is signed with the bot token.
async function checkInit(env, initData) {
  if (!initData) return null;
  const p = new URLSearchParams(initData), hash = p.get('hash'); if (!hash) return null;
  p.delete('hash');
  const dcs = [...p.entries()].map(([k, v]) => `${k}=${v}`).sort().join('\n');
  const enc = new TextEncoder();
  const k1 = await crypto.subtle.importKey('raw', enc.encode('WebAppData'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const secret = await crypto.subtle.sign('HMAC', k1, enc.encode(tok(env)));
  const k2 = await crypto.subtle.importKey('raw', secret, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', k2, enc.encode(dcs)));
  const hex = [...sig].map(b => b.toString(16).padStart(2, '0')).join('');
  if (hex !== hash) return null;
  if (Date.now() / 1000 - Number(p.get('auth_date') || 0) > 86400) return null;   // older than a day: open the app again
  try { return JSON.parse(p.get('user') || 'null'); } catch (e) { return null; }
}

async function listOrders(env) {
  const out = [];
  let cursor;
  do {
    const r = await env.ORDERS.list({ prefix: 'order:', cursor });
    for (const k of r.keys) { const o = await getJ(env, k.name); if (o) out.push(o); }
    cursor = r.list_complete ? null : r.cursor;
  } while (cursor && out.length < 200);
  return out.sort((a, b) => b.created - a.created);
}

async function placeOrder(env, o) {
  o.created = Date.now(); delete o.step;
  if (reviewMedia(env)) {
    o.status = 'review'; await putJ(env, 'order:' + o.id, o);
    await say(env, o.chat, `✅ Order <b>#${o.id}</b> received! The creator checks your media first, then it goes into the queue. /status shows where it is.`);
    return sendForReview(env, o, o.clips.map((c, i) => i));
  }
  return queueOrder(env, o);
}

async function queueOrder(env, o) {
  o.clips = o.clips.filter(c => !c.declined); o.status = 'queued'; o.queuedAt = Date.now(); await putJ(env, 'order:' + o.id, o);
  const q = (await listOrders(env)).filter(x => x.status === 'queued' || x.status === 'rendering').length;
  await say(env, o.chat, `✅ Order <b>#${o.id}</b> is in the queue (place ${q}). Style: ${esc(o.preset)}, ${SHAPES[o.shape || 'v'][0]}. Your video will arrive here. /status shows where it is.`);
  const who = o.user ? `${esc(o.user.first_name || '')}${o.user.username ? ' (@' + esc(o.user.username) + ')' : ''}` : 'someone';
  await say(env, env.OWNER_ID, `🎬 Queued #${o.id} from ${who}${o.paid ? ` · paid ${o.paid}⭐` : ''}: ${esc(o.preset)}, ${SHAPES[o.shape || 'v'][0]}, ${o.clips.length} clips. ${q} in the queue.`);
}

// Owner review: the song and each photo/video arrive in your chat, each with a Decline button, then Approve / Ask for replacements.
async function sendForReview(env, o, idx) {
  const who = o.user ? `${esc(o.user.first_name || '')}${o.user.username ? ' (@' + esc(o.user.username) + ')' : ''}` : 'someone';
  await say(env, env.OWNER_ID, `🔎 <b>Review #${o.id}</b> from ${who}: ${esc(o.preset)}, ${SHAPES[o.shape || 'v'][0]}${o.paid ? `, paid ${o.paid}⭐` : ''}. ${idx.length} item${idx.length === 1 ? '' : 's'} to check:`);
  if (idx.length === o.clips.length) { try { await TG(env, o.song.video ? 'sendVideo' : 'sendAudio', { chat_id: env.OWNER_ID, [o.song.video ? 'video' : 'audio']: o.song.file_id, caption: `#${o.id} song` }); } catch (e) {} }
  for (const i of idx) {
    const c = o.clips[i], kb = { inline_keyboard: [[{ text: '❌ Decline', callback_data: `x:${o.id}:${i}` }]] };
    await TG(env, c.kind === 'photo' ? 'sendPhoto' : 'sendVideo', { chat_id: env.OWNER_ID, [c.kind === 'photo' ? 'photo' : 'video']: c.file_id, caption: `#${o.id} · ${i + 1}/${o.clips.length}`, reply_markup: kb });
  }
  return say(env, env.OWNER_ID, `#${o.id}: decline anything you don't want, then:`, { reply_markup: { inline_keyboard: [[{ text: '✅ Approve & queue', callback_data: `a:${o.id}` }], [{ text: '↩️ Ask for replacements', callback_data: `r:${o.id}` }]] } });
}

async function ownerButton(env, q) {
  const [kind, id, n] = q.data.split(':'), o = await getJ(env, 'order:' + id), chat = q.message.chat.id;
  if (!o) return say(env, chat, 'That order no longer exists.');
  if (kind === 'x') { // decline / undo one item
    const c = o.clips[Number(n)]; if (!c) return; c.declined = !c.declined; await putJ(env, 'order:' + o.id, o);
    return TG(env, 'editMessageReplyMarkup', { chat_id: chat, message_id: q.message.message_id, reply_markup: { inline_keyboard: [[{ text: c.declined ? '↩️ Declined: tap to undo' : '❌ Decline', callback_data: `x:${o.id}:${n}` }]] } });
  }
  if (kind === 'a') {
    if (o.status !== 'review') return say(env, chat, `#${o.id} is already ${o.status}.`);
    if (!o.clips.some(c => !c.declined)) return say(env, chat, `#${o.id}: everything is declined. Ask for replacements instead.`);
    return queueOrder(env, o);
  }
  if (kind === 'r') {
    const bad = o.clips.map((c, i) => c.declined ? i : -1).filter(i => i >= 0);
    if (!bad.length) return say(env, chat, `#${o.id}: nothing is declined. Tap ❌ on the items to replace first.`);
    o.status = 'replace'; o.need = bad.length; await putJ(env, 'order:' + o.id, o);
    await putJ(env, 'draft:' + o.chat, { id: o.id, chat: o.chat, step: 'replace', replaceFor: o.id }, 7 * 86400);
    await say(env, o.chat, `🔁 The creator asks you to replace <b>${bad.length}</b> of your photos/videos for order #${o.id} (shown below). Please send ${bad.length} new one${bad.length === 1 ? '' : 's'}.`);
    for (const i of bad) { const c = o.clips[i]; try { await TG(env, c.kind === 'photo' ? 'sendPhoto' : 'sendVideo', { chat_id: o.chat, [c.kind === 'photo' ? 'photo' : 'video']: c.file_id, caption: '❌ please replace this one' }); } catch (e) {} }
    return say(env, chat, `#${o.id}: asked the customer for ${bad.length} replacement${bad.length === 1 ? '' : 's'}.`);
  }
  if (kind === 'd') { // result approved: send it to the customer
    if (!o.result) return say(env, chat, `#${o.id} has no finished video yet.`);
    const r = await TG(env, o.result.kind === 'video' ? 'sendVideo' : 'sendDocument', { chat_id: o.chat, [o.result.kind === 'video' ? 'video' : 'document']: o.result.file_id, caption: `🎬 Your video is ready! (order #${o.id})`, supports_streaming: true });
    if (!r.ok) return say(env, chat, 'Could not send it: ' + esc(r.description));
    o.status = 'done'; o.delivered = Date.now(); await putJ(env, 'order:' + o.id, o);
    return TG(env, 'editMessageReplyMarkup', { chat_id: chat, message_id: q.message.message_id, reply_markup: { inline_keyboard: [[{ text: '✅ Sent to the customer', callback_data: 'noop' }]] } });
  }
  if (kind === 'o') { // redo with a new take
    o.status = 'queued'; o.seed = (o.seed || 1) + 7919; o.result = null; await putJ(env, 'order:' + o.id, o);
    await TG(env, 'editMessageReplyMarkup', { chat_id: chat, message_id: q.message.message_id, reply_markup: { inline_keyboard: [[{ text: '🔁 Back in the queue (new take)', callback_data: 'noop' }]] } });
    return say(env, o.chat, `🎬 Your video (#${o.id}) is getting a final polish, it'll be here soon.`);
  }
}

async function onUpdate(env, u) {
  if (u.pre_checkout_query) { // Stars payment: confirm the order still exists
    const d = await getJ(env, 'draft:' + u.pre_checkout_query.from.id);
    return TG(env, 'answerPreCheckoutQuery', d && d.id === u.pre_checkout_query.invoice_payload && u.pre_checkout_query.total_amount === priceFor(env, d.seconds) ? { pre_checkout_query_id: u.pre_checkout_query.id, ok: true } : { pre_checkout_query_id: u.pre_checkout_query.id, ok: false, error_message: 'This order expired. Send /order to start again.' });
  }
  if (u.callback_query) {
    const q = u.callback_query; await TG(env, 'answerCallbackQuery', { callback_query_id: q.id });
    if (q.data === 'order') return startOrder(env, q.message.chat.id, q.from);
    if (/^[xardo]:/.test(q.data) && isOwner(env, q.from.id)) return ownerButton(env, q);
    const cd = await getJ(env, 'draft:' + q.message.chat.id); if (!cd) return say(env, q.message.chat.id, 'That order expired. Send /order to start again.');
    if (q.data === 'done') return askPreset(env, cd);
    if (q.data.startsWith('p:')) { const L = presets(env), i = Number(q.data.slice(2)); cd.preset = i < 0 ? L[Math.floor(Math.random() * L.length)] : L[i]; if (!cd.preset) return; return askShape(env, cd); }
    if (q.data.startsWith('s:') && SHAPES[q.data.slice(2)]) { cd.shape = q.data.slice(2); return askLength(env, cd); }
    if (q.data.startsWith('l:') && cd.step === 'length') { const sec = Number(q.data.slice(2)); if (!(sec >= 5 && sec <= maxSecs(env))) return; cd.seconds = sec; return checkout(env, cd); }
    return;
  }
  const m = u.message; if (!m || !m.chat) return;
  const chat = m.chat.id, from = m.from || {}, t = (m.text || '').trim();

  if (m.successful_payment) {
    const d = await getJ(env, 'draft:' + chat);
    if (d && d.id === m.successful_payment.invoice_payload) { d.paid = m.successful_payment.total_amount; d.charge = m.successful_payment.telegram_payment_charge_id; await env.ORDERS.delete('draft:' + chat); return placeOrder(env, d); }
    return say(env, chat, 'Payment received, but I could not find the order. Message the creator with this code: ' + esc(m.successful_payment.telegram_payment_charge_id));
  }
  if (t === '/start' || t.startsWith('/start ')) {
    const extra = isOwner(env, from.id) ? '\n\n<b>You are the owner.</b> Menu button → RhythmForge → ✈ Orders → ▶ Auto-render queue. /orders lists the queue, /clearqueue removes unfinished orders, /station gives you a link to render from a computer without Telegram.' : '';
    return say(env, chat, `👋 Hi! I make music videos cut to the beat of your song.\n\n${HOW(env)}${extra}`, { reply_markup: { inline_keyboard: [[{ text: '🎬 Make my video', callback_data: 'order' }]] } });
  }
  if (t === '/order') return startOrder(env, chat, from);
  if (t === '/status') {
    const mine = (await listOrders(env)).filter(o => String(o.chat) === String(chat)).slice(0, 5);
    const all = await listOrders(env), queue = all.filter(o => o.status === 'queued').sort((a, b) => a.created - b.created);
    return say(env, chat, mine.length ? mine.map(o => `#${o.id}: ${o.status === 'done' ? '✅ delivered' : o.status === 'rendering' ? '🎬 rendering now' : o.status === 'failed' ? '⚠️ problem, the creator will check' : o.status === 'review' ? '🔎 the creator is checking your media' : o.status === 'replace' ? `🔁 waiting for ${o.need} replacement${o.need === 1 ? '' : 's'} from you` : o.status === 'check' ? '🎬 finished, final check' : `⏳ #${queue.findIndex(x => x.id === o.id) + 1} in the queue`} (${esc(o.song.name)})`).join('\n') : 'No orders yet. Send /order.');
  }
  if (t === '/station' && isOwner(env, from.id)) {
    const link = await newStationLink(env);
    return say(env, chat, '🖥 <b>Your private Station link</b>\nOpen it in Chrome or Edge on your computer. Telegram can stay closed.\nTip: in Chrome, menu ⋮ → Cast, save and share → <b>Install page as app</b> to give it its own small window.\n\nDon\'t share this link: it can see and render your orders. Send /station again any time to make a new one (the old link stops working), or /station_off to switch it off.', { reply_markup: { inline_keyboard: [[{ text: '🖥 Open Station', url: link }]] } });
  }
  if (t === '/station_off' && isOwner(env, from.id)) { await env.ORDERS.delete('station'); return say(env, chat, 'Station link switched off.'); }
  if (t === '/clearqueue' && isOwner(env, from.id)) {
    const L = (await listOrders(env)).filter(o => o.status !== 'done');
    let ref = 0; for (const o of L) if (await cancelOrder(env, o, false)) ref++;
    return say(env, chat, `🧹 Removed ${L.length} unfinished order${L.length === 1 ? '' : 's'}${ref ? ` (${ref} refunded)` : ''}.`);
  }
  if (t === '/orders' && isOwner(env, from.id)) {
    const L = (await listOrders(env)).filter(o => o.status !== 'done').slice(0, 20);
    return say(env, chat, L.length ? L.map(o => `#${o.id} · ${o.status} · ${esc(o.song.name)} · ${esc(o.preset || '')} · ${o.seconds ? o.seconds + ' s · ' : ''}${(o.clips || []).length} clips`).join('\n') : 'No open orders.');
  }
  if (t === '/cancel') { await env.ORDERS.delete('draft:' + chat); return say(env, chat, 'Cancelled.'); }

  const d = await getJ(env, 'draft:' + chat); if (!d) return;
  if (d.step === 'replace') {
    const o = await getJ(env, 'order:' + d.replaceFor); if (!o || o.status !== 'replace') { await env.ORDERS.delete('draft:' + chat); return; }
    let f = null, kind = '';
    if (m.photo && m.photo.length) { f = m.photo[m.photo.length - 1]; kind = 'photo'; }
    else if (m.video || m.animation) { f = m.video || m.animation; kind = 'video'; }
    else if (m.document && /^(image|video)\//.test(m.document.mime_type || '')) { f = m.document; kind = /^image/.test(m.document.mime_type) ? 'photo' : 'video'; }
    if (!f) return say(env, chat, `Please send ${o.need} photo${o.need === 1 ? '' : 's'}/video${o.need === 1 ? '' : 's'} to replace the declined ones.`);
    if (f.file_size > 20 * 1024 * 1024) return say(env, chat, '⚠️ That file is over 20 MB. Send it as a regular video so Telegram compresses it.');
    const i = o.clips.findIndex(c => c.declined); if (i < 0) return;
    o.clips[i] = { file_id: f.file_id, kind, name: f.file_name || (kind === 'photo' ? 'photo.jpg' : 'clip.mp4'), fresh: true }; o.need--;
    if (o.need > 0) { await putJ(env, 'order:' + o.id, o); if (!m.media_group_id) await say(env, chat, `Got it 👍 ${o.need} more to go.`); return; }
    const fresh = o.clips.map((c, j) => c.fresh ? j : -1).filter(j => j >= 0); o.clips.forEach(c => delete c.fresh);
    o.status = 'review'; await putJ(env, 'order:' + o.id, o); await env.ORDERS.delete('draft:' + chat);
    await say(env, chat, 'Thanks! The creator will check the new ones.');
    return sendForReview(env, o, fresh);
  }
  if (d.step === 'song') {
    const f = m.audio || m.voice || m.video || m.video_note || (m.document && /audio|video|octet/.test(m.document.mime_type || '') ? m.document : null);
    if (!f) return say(env, chat, 'Please send the song as an audio file (MP3, M4A, WAV…) or a video with the sound. /cancel to stop.');
    if (f.file_size > 20 * 1024 * 1024) return say(env, chat, 'That file is over 20 MB, which bots cannot download. Please send a smaller MP3.');
    d.song = { file_id: f.file_id, name: f.file_name || f.title || (m.video ? 'video.mp4' : 'song.mp3'), video: !!(m.video || m.video_note || /video/.test((m.document || {}).mime_type || '')), dur: f.duration || 0 };
    d.step = 'clips'; d.clips = []; await putJ(env, 'draft:' + chat, d, 86400);
    return say(env, chat, `Got the song 🎵\n\nNow send up to <b>${maxClips(env)}</b> photos or videos for the edit (you can select several at once). Tap <b>Done</b> when you've sent them all.`, { reply_markup: { inline_keyboard: [[{ text: '✅ Done', callback_data: 'done' }]] } });
  }
  if (d.step === 'clips') {
    if (t === '/done') return askPreset(env, d);
    let f = null, kind = '';
    if (m.photo && m.photo.length) { f = m.photo[m.photo.length - 1]; kind = 'photo'; }
    else if (m.video) { f = m.video; kind = 'video'; }
    else if (m.animation) { f = m.animation; kind = 'video'; }
    else if (m.document && /^(image|video)\//.test(m.document.mime_type || '')) { f = m.document; kind = /^image/.test(m.document.mime_type) ? 'photo' : 'video'; }
    if (!f) return say(env, chat, 'Send photos or videos, then tap Done (or send /done).', { reply_markup: { inline_keyboard: [[{ text: '✅ Done', callback_data: 'done' }]] } });
    if (f.file_size > 20 * 1024 * 1024) return say(env, chat, '⚠️ One file is over 20 MB and was skipped (bots can only download up to 20 MB). Send it as a regular video so Telegram compresses it.');
    if (d.clips.length >= maxClips(env)) return;
    d.clips.push({ file_id: f.file_id, kind, name: f.file_name || (kind === 'photo' ? 'photo.jpg' : 'clip.mp4') });
    await putJ(env, 'draft:' + chat, d, 86400);
    if (d.clips.length >= maxClips(env)) { await say(env, chat, `That's ${maxClips(env)}, the maximum.`); return askPreset(env, d); }
    const firstOfAlbum = !m.media_group_id || !(await env.ORDERS.get('mg:' + m.media_group_id));
    if (m.media_group_id) await env.ORDERS.put('mg:' + m.media_group_id, '1', { expirationTtl: 120 });
    if (firstOfAlbum) return say(env, chat, `Got ${m.media_group_id ? 'them' : 'it'} 👍 Send more or tap Done.`, { reply_markup: { inline_keyboard: [[{ text: '✅ Done', callback_data: 'done' }]] } });
    return;
  }
}

async function askPreset(env, d) {
  if (!d.clips || !d.clips.length) return say(env, d.chat, 'Send at least one photo or video first.');
  d.step = 'preset'; await putJ(env, 'draft:' + d.chat, d, 86400);
  const L = presets(env), rows = [];
  for (let i = 0; i < L.length; i += 2) rows.push(L.slice(i, i + 2).map((n, j) => ({ text: n, callback_data: 'p:' + (i + j) })));
  rows.push([{ text: '🎲 Surprise me', callback_data: 'p:-1' }]);
  return say(env, d.chat, `${d.clips.length} clip${d.clips.length === 1 ? '' : 's'} ✔️ Now pick a style:`, { reply_markup: { inline_keyboard: rows } });
}

async function askShape(env, d) {
  d.step = 'shape'; await putJ(env, 'draft:' + d.chat, d, 86400);
  return say(env, d.chat, `Style: <b>${esc(d.preset)}</b> ✔️ Which format?`, { reply_markup: { inline_keyboard: [Object.keys(SHAPES).map(k => ({ text: SHAPES[k][1] + ' ' + SHAPES[k][0], callback_data: 's:' + k }))] } });
}

async function askLength(env, d) {
  d.step = 'length'; await putJ(env, 'draft:' + d.chat, d, 86400);
  const max = maxSecs(env), dur = Math.floor(d.song.dur || 0);
  let L = LENGTHS.filter(x => x <= max && (!dur || x < dur - 3));
  const opts = L.map(x => ({ sec: x, label: x < 60 ? x + ' s' : (x % 60 ? (x / 60).toFixed(1) : x / 60) + ' min' }));
  if (dur && dur <= max && !L.includes(dur)) opts.push({ sec: dur, label: 'Whole song (' + (dur < 60 ? dur + ' s' : Math.floor(dur / 60) + ':' + String(dur % 60).padStart(2, '0')) + ')' });
  if (!opts.length) opts.push({ sec: Math.min(max, dur || max), label: (Math.min(max, dur || max)) + ' s' });
  const rows = []; for (let i = 0; i < opts.length; i += 2) rows.push(opts.slice(i, i + 2).map(o => ({ text: o.label + (per30(env) ? ' · ' + priceFor(env, o.sec) + '⭐' : ''), callback_data: 'l:' + o.sec })));
  return say(env, d.chat, `Format: <b>${SHAPES[d.shape][0]}</b> ✔️ How long should the video be?${per30(env) ? `
(${per30(env)}⭐ for every 30 s)` : ''}
The best part of your song, with the drop in the middle, is used.`, { reply_markup: { inline_keyboard: rows } });
}

async function checkout(env, d) {
  d.step = 'pay';
  const price = priceFor(env, d.seconds);
  if (price <= 0) { await env.ORDERS.delete('draft:' + d.chat); return placeOrder(env, d); }
  await putJ(env, 'draft:' + d.chat, d, 86400);
  return TG(env, 'sendInvoice', { chat_id: d.chat, title: 'Music video', description: `${d.seconds || ''} s, ${d.preset}, ${SHAPES[d.shape || 'v'][0]}: "${d.song.name}" with ${d.clips.length} clips`.slice(0, 255), payload: d.id, currency: 'XTR', prices: [{ label: `Music video, ${d.seconds} s`, amount: price }] });
}

async function startOrder(env, chat, from) {
  await putJ(env, 'draft:' + chat, { id: newId(), chat, user: { id: from.id, first_name: from.first_name, username: from.username }, step: 'song', created: Date.now() }, 86400);
  return say(env, chat, '🎵 Send me the song as an audio file (MP3 is best, max 20 MB). /cancel to stop.');
}

async function sendFile(env, chat, blob, name, caption, markup) {
  const send = async asVideo => {
    const fd = new FormData();
    fd.append('chat_id', String(chat)); if (caption) fd.append('caption', caption); if (markup) fd.append('reply_markup', JSON.stringify(markup));
    if (asVideo) { fd.append('video', blob, name); fd.append('supports_streaming', 'true'); } else fd.append('document', blob, name);
    return (await fetch(`https://api.telegram.org/bot${tok(env)}/${asVideo ? 'sendVideo' : 'sendDocument'}`, { method: 'POST', body: fd })).json();
  };
  if (/\.(mp4|mov)$/i.test(name)) { const r = await send(true); if (r.ok) return r; }   // MOV usually works as a video too; if not, it goes as a file
  return send(false);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url), path = url.pathname; ORIGIN = url.origin;
    if (env.ORDERS) { let md = null; try { md = await env.ORDERS.get('mode'); } catch (e) {} env = Object.assign({}, env, { _pc: md === 'pc' }); }
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });

    if (path === '/setup') { // one-time: connect the webhook and give the owner the menu button
      const want = String(env.SETUP_KEY || '').trim(), got = String(url.searchParams.get('key') || '').trim();
      if (!want) return text(req, 'This worker has no SETUP_KEY yet. Add it under Settings → Variables and Secrets on THIS worker (' + url.host + '), tap Deploy, then try again.', 403);
      if (!got) return text(req, 'The link has no key. Put ?key=YOUR-SETUP_KEY right after /setup.', 403);
      if (got !== want) return text(req, 'The key does not match this worker\'s SETUP_KEY (yours has ' + got.length + ' characters, the saved one has ' + want.length + '). Check capital letters, or set SETUP_KEY again using only letters and numbers, Deploy, and retry.', 403);
      const miss = ['BOT_TOKEN', 'OWNER_ID', 'APP_URL'].filter(k => !env[k]); if (!env.ORDERS) miss.push('ORDERS (KV binding)');
      if (miss.length) return text(req, 'Missing settings: ' + miss.join(', '), 400);
      const secret = (await crypto.subtle.digest('SHA-256', new TextEncoder().encode(tok(env) + String(env.SETUP_KEY).trim())));
      const sec = [...new Uint8Array(secret)].slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');
      const app = env.APP_URL + (env.APP_URL.includes('?') ? '&' : '?') + 'api=' + encodeURIComponent(url.origin);
      const a = await TG(env, 'setWebhook', { url: url.origin + '/tg', secret_token: sec, allowed_updates: ['message', 'callback_query', 'pre_checkout_query'], max_connections: 1 });   // one at a time: album photos never overwrite each other
      const b = await TG(env, 'setChatMenuButton', { chat_id: Number(env.OWNER_ID), menu_button: { type: 'web_app', text: 'RhythmForge', web_app: { url: app } } });
      const c = await TG(env, 'setMyCommands', { commands: [{ command: 'order', description: 'Order a music video' }, { command: 'status', description: 'My orders' }, { command: 'cancel', description: 'Cancel' }] });
      try { await TG(env, 'setMyCommands', { scope: { type: 'chat', chat_id: Number(env.OWNER_ID) }, commands: [{ command: 'orders', description: 'Open orders' }, { command: 'station', description: 'Private link to render from a computer' }, { command: 'clearqueue', description: 'Remove all unfinished orders' }, { command: 'order', description: 'Test an order' }, { command: 'status', description: 'Order status' }] }); } catch (e) {}
      if (a.error_code === 401) return text(req, 'Telegram says the BOT_TOKEN is wrong (401 Unauthorized). Get it again: @BotFather → /mybots → your bot → API Token, copy it, set BOT_TOKEN again (Secret, Settings → Variables and Secrets), Deploy, retry. The token looks like 1234567890:AA… (' + tok(env).length + ' characters saved now; a real one is about 46).', 400);
      if (b.error_code === 400 && /chat not found/i.test(b.description || '')) return text(req, 'Webhook is set, but Telegram does not know OWNER_ID ' + env.OWNER_ID + ' yet: open your bot in Telegram, press Start, then open this link again.', 400);
      return text(req, (a.ok && b.ok && c.ok) ? '✅ Done. Open your bot in Telegram: the menu button opens RhythmForge.' : 'Something failed: ' + JSON.stringify({ webhook: a, menu: b, commands: c }));
    }

    if (path === '/tg' && req.method === 'POST') {
      const secret = (await crypto.subtle.digest('SHA-256', new TextEncoder().encode(tok(env) + String(env.SETUP_KEY).trim())));
      const sec = [...new Uint8Array(secret)].slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');
      if (req.headers.get('X-Telegram-Bot-Api-Secret-Token') !== sec) return new Response('no', { status: 403 });
      try { await onUpdate(env, await req.json()); } catch (e) { console.log('update error', e && e.stack); }
      return new Response('ok');
    }

    if (path.startsWith('/api/')) {
      let user = await checkInit(env, req.headers.get('X-Init-Data'));
      const sk = req.headers.get('X-Station-Key');
      if (!user && sk) { const h = await env.ORDERS.get('station'); if (h && h === await sha(sk)) user = { id: Number(env.OWNER_ID), first_name: 'Station' }; else return text(req, 'This Station link is no longer valid. Send /station to the bot for a new one.', 401); }
      if (!user) return text(req, 'Open RhythmForge from the bot again (sign-in expired).', 401);
      const owner = isOwner(env, user.id);
      if (path === '/api/me') return json(req, { owner, name: user.first_name });
      if (!owner) return text(req, 'Only the owner can do this.', 403);
      if (path === '/api/orders') return json(req, { orders: (await listOrders(env)).slice(0, 50), maxSeconds: maxSecs(env) });
      if (path === '/api/queue') return json(req, { orders: (await listOrders(env)).filter(o => o.status === 'queued').sort((a, b) => (a.queuedAt || a.created) - (b.queuedAt || b.created)).map(o => Object.assign({}, o, { clips: o.clips.filter(c => !c.declined) })), maxSeconds: maxSecs(env) });
      if (path === '/api/cancel') {
        const o = await getJ(env, 'order:' + url.searchParams.get('order')); if (!o) return json(req, { ok: true, gone: true });
        const refunded = await cancelOrder(env, o, url.searchParams.get('notify') === '1');
        return json(req, { ok: true, refunded });
      }
      if (path === '/api/clear') {   // everything unfinished, except an order that is rendering right now (skip=id)
        const skip = url.searchParams.get('skip'), L = (await listOrders(env)).filter(o => o.status !== 'done' && o.id !== skip);
        let ref = 0; for (const o of L) if (await cancelOrder(env, o, false)) ref++;
        return json(req, { ok: true, removed: L.length, refunded: ref });
      }
      if (path === '/api/mode') {   // the Station says whether it renders on a computer (more files allowed) or a phone
        const pc = url.searchParams.get('pc'); if (pc === '1') await env.ORDERS.put('mode', 'pc'); else if (pc === '0') await env.ORDERS.delete('mode');
        return json(req, { ok: true, pc: (await env.ORDERS.get('mode')) === 'pc', maxClips: pc === '1' ? Math.max(1, Math.min(100, Number(env.MAX_CLIPS_PC) || 50)) : pc === '0' ? Math.max(1, Math.min(100, Number(env.MAX_CLIPS) || 15)) : maxClips(env) });
      }
      if (path === '/api/note') { await say(env, env.OWNER_ID, esc(url.searchParams.get('msg') || '').slice(0, 900)); return json(req, { ok: true }); }
      if (path === '/api/file') { // any customer file by its Telegram file id (owner only)
        const f = await TG(env, 'getFile', { file_id: url.searchParams.get('id') }); if (!f.ok) return text(req, 'Telegram could not give the file: ' + (f.description || ''), 502);
        const r = await fetch(`https://api.telegram.org/file/bot${tok(env)}/${f.result.file_path}`);
        return new Response(r.body, { headers: cors(req, { 'Content-Type': r.headers.get('Content-Type') || 'application/octet-stream', 'Cache-Control': 'no-store', 'X-File-Name': encodeURIComponent(f.result.file_path.split('/').pop()) }) });
      }
      if (path === '/api/mark') {
        const o = await getJ(env, 'order:' + url.searchParams.get('order')); if (!o) return text(req, 'No such order.', 404);
        const st = url.searchParams.get('status');
        if (!['queued', 'rendering', 'failed'].includes(st)) return text(req, 'Bad status.', 400);
        o.status = st; o.note = (url.searchParams.get('msg') || '').slice(0, 300); if (st === 'rendering') o.renderStart = Date.now(); if (st === 'failed') o.failedAt = Date.now(); await putJ(env, 'order:' + o.id, o);
        if (st === 'rendering') await say(env, o.chat, `🎬 Making your video now (#${o.id})…`);
        if (st === 'failed') { await say(env, o.chat, `⚠️ Something went wrong with #${o.id}. The creator has been told and will sort it out.`); await say(env, env.OWNER_ID, `⚠️ #${o.id} failed: ${esc(o.note)}`); }
        return json(req, { ok: true });
      }
      if (path === '/api/song') {
        const o = await getJ(env, 'order:' + url.searchParams.get('order')); if (!o) return text(req, 'No such order.', 404);
        const f = await TG(env, 'getFile', { file_id: o.song.file_id }); if (!f.ok) return text(req, 'Telegram could not give the file: ' + (f.description || ''), 502);
        const r = await fetch(`https://api.telegram.org/file/bot${tok(env)}/${f.result.file_path}`);
        return new Response(r.body, { headers: cors(req, { 'Content-Type': r.headers.get('Content-Type') || 'audio/mpeg', 'Cache-Control': 'no-store', 'X-File-Name': encodeURIComponent(o.song.name) }) });
      }
      if (path === '/api/send' && req.method === 'POST') {
        const name = (url.searchParams.get('name') || 'video.mp4').replace(/[^\w.\- ()]/g, '_').slice(0, 120), oid = url.searchParams.get('order');
        const blob = await req.blob();
        if (blob.size > 50 * 1024 * 1024) return text(req, 'Telegram bots can send files up to 50 MB; this one is ' + (blob.size / 1048576).toFixed(1) + ' MB. Export shorter, at 720p, or at a lower quality.', 413);
        let o = null;
        if (oid) { o = await getJ(env, 'order:' + oid); if (!o) return text(req, 'No such order.', 404); }
        if (!o) { const r0 = await sendFile(env, env.OWNER_ID, blob, name, ''); if (!r0.ok) return text(req, 'Telegram refused it: ' + (r0.description || ''), 502); return json(req, { ok: true }); }
        if (reviewResult(env)) { // you see it first
          const r1 = await sendFile(env, env.OWNER_ID, blob, name, `#${o.id} finished (${esc(o.preset)}). Send it?`, { inline_keyboard: [[{ text: '✅ Send to customer', callback_data: `d:${o.id}` }, { text: '🔁 Redo (new take)', callback_data: `o:${o.id}` }]] });
          if (!r1.ok) return text(req, 'Telegram refused it: ' + (r1.description || ''), 502);
          const res = r1.result || {}, vid = res.video || res.animation, doc = res.document;
          o.result = { file_id: (vid || doc || {}).file_id, kind: vid ? 'video' : 'document' }; o.status = 'check'; o.renderedAt = Date.now(); await putJ(env, 'order:' + o.id, o);
          return json(req, { ok: true, review: true });
        }
        const r = await sendFile(env, o.chat, blob, name, `🎬 Your video is ready! (order #${o.id})`);
        if (!r.ok) return text(req, 'Telegram refused it: ' + (r.description || ''), 502);
        o.status = 'done'; o.delivered = o.renderedAt = Date.now(); await putJ(env, 'order:' + o.id, o);
        const res2 = r.result || {}, f2 = res2.video || res2.document;
        if (f2) { try { await TG(env, res2.video ? 'sendVideo' : 'sendDocument', { chat_id: env.OWNER_ID, [res2.video ? 'video' : 'document']: f2.file_id, caption: `✅ Delivered #${o.id}` }); } catch (e) {} }
        return json(req, { ok: true });
      }
      return text(req, 'Unknown request.', 404);
    }
    return text(req, 'RhythmForge bot is running.');
  }
};
