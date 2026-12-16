// RhythmForge Telegram bot — runs free on Cloudflare Workers (no PC needed).
//
// Customers: /start → "Order a video" → send the song → add notes → pay in Telegram Stars (or free) → order goes to you.
// You (the owner): the bot's menu button opens the RhythmForge Mini App on your phone. There you see orders, load a song
// straight into the editor, and after the export send the video to the customer (or to yourself) in one tap.
//
// Settings (Worker → Settings → Variables and Secrets):
//   BOT_TOKEN   (secret)  the token @BotFather gave you
//   OWNER_ID              your Telegram user id (ask @userinfobot)
//   APP_URL               where the Mini App page lives, e.g. https://yourname.github.io/rhythmforge/
//   SETUP_KEY   (secret)  any password you make up; used once to connect the bot
//   PRICE_STARS           price per video in Telegram Stars (0 = free orders, no payment step)
// Binding (Worker → Settings → Bindings): KV namespace bound as ORDERS

const TG = (env, method, body) => fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {})
}).then(r => r.json());

const say = (env, chat, text, extra) => TG(env, 'sendMessage', Object.assign({ chat_id: chat, text, parse_mode: 'HTML', disable_web_page_preview: true }, extra || {}));
const esc = s => String(s || '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const isOwner = (env, id) => String(id) === String(env.OWNER_ID).trim();
const newId = () => Date.now().toString(36).slice(-6) + Math.floor(Math.random() * 36 * 36).toString(36);

async function getJ(env, key) { const v = await env.ORDERS.get(key); return v ? JSON.parse(v) : null; }
async function putJ(env, key, val, ttl) { await env.ORDERS.put(key, JSON.stringify(val), ttl ? { expirationTtl: ttl } : undefined); }

function cors(req, extra) {
  const h = new Headers(extra || {});
  h.set('Access-Control-Allow-Origin', req.headers.get('Origin') || '*');
  h.set('Access-Control-Allow-Headers', 'Content-Type, X-Init-Data');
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
  const secret = await crypto.subtle.sign('HMAC', k1, enc.encode(env.BOT_TOKEN));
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
  o.status = 'new'; await putJ(env, 'order:' + o.id, o);
  await say(env, o.chat, `✅ Order <b>#${o.id}</b> received! You'll get your video here when it's ready.`);
  const who = o.user ? `${esc(o.user.first_name || '')}${o.user.username ? ' (@' + esc(o.user.username) + ')' : ''}` : 'someone';
  await say(env, env.OWNER_ID, `🎬 <b>New order #${o.id}</b> from ${who}${o.paid ? ` · paid ${o.paid}⭐` : ''}\nSong: ${esc(o.song.name)}\nNotes: ${esc(o.notes || '—')}\n\nOpen RhythmForge (menu button) → Orders to load the song.`);
  try { await TG(env, 'sendAudio', { chat_id: env.OWNER_ID, audio: o.song.file_id, caption: `#${o.id}` }); } catch (e) {}
}

async function onUpdate(env, u) {
  if (u.pre_checkout_query) { // Stars payment: confirm the order still exists
    const d = await getJ(env, 'draft:' + u.pre_checkout_query.from.id);
    return TG(env, 'answerPreCheckoutQuery', d && d.id === u.pre_checkout_query.invoice_payload ? { pre_checkout_query_id: u.pre_checkout_query.id, ok: true } : { pre_checkout_query_id: u.pre_checkout_query.id, ok: false, error_message: 'This order expired. Send /order to start again.' });
  }
  if (u.callback_query) {
    const q = u.callback_query; await TG(env, 'answerCallbackQuery', { callback_query_id: q.id });
    if (q.data === 'order') return startOrder(env, q.message.chat.id, q.from);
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
    const extra = isOwner(env, from.id) ? '\n\n<b>You are the owner.</b> Tap the menu button (bottom left) to open RhythmForge. /orders lists orders.' : '';
    return say(env, chat, `👋 Hi! I make music videos edited to the beat of your song.${Number(env.PRICE_STARS) > 0 ? ` Price: <b>${Number(env.PRICE_STARS)}⭐</b> per video.` : ''}${extra}`, { reply_markup: { inline_keyboard: [[{ text: '🎬 Order a video', callback_data: 'order' }]] } });
  }
  if (t === '/order') return startOrder(env, chat, from);
  if (t === '/status') {
    const mine = (await listOrders(env)).filter(o => String(o.chat) === String(chat)).slice(0, 5);
    return say(env, chat, mine.length ? mine.map(o => `#${o.id}: ${o.status === 'done' ? '✅ delivered' : '⏳ in progress'} (${esc(o.song.name)})`).join('\n') : 'No orders yet. Send /order.');
  }
  if (t === '/orders' && isOwner(env, from.id)) {
    const L = (await listOrders(env)).filter(o => o.status !== 'done').slice(0, 20);
    return say(env, chat, L.length ? L.map(o => `#${o.id} · ${esc(o.song.name)} · ${esc(o.notes || '')}`).join('\n') : 'No open orders.');
  }
  if (t === '/cancel') { await env.ORDERS.delete('draft:' + chat); return say(env, chat, 'Cancelled.'); }

  const d = await getJ(env, 'draft:' + chat); if (!d) return;
  if (d.step === 'song') {
    const f = m.audio || (m.document && /audio|octet/.test(m.document.mime_type || '') ? m.document : null) || m.voice;
    if (!f) return say(env, chat, 'Please send the song as an audio file (MP3, M4A, WAV…). /cancel to stop.');
    if (f.file_size > 20 * 1024 * 1024) return say(env, chat, 'That file is over 20 MB, which bots cannot download. Please send a smaller MP3.');
    d.song = { file_id: f.file_id, name: f.file_name || f.title || 'song' }; d.step = 'notes'; await putJ(env, 'draft:' + chat, d, 86400);
    return say(env, chat, 'Got it 🎵 Any notes for the edit (style, length, vertical or wide…)? Send them as a message, or /skip.');
  }
  if (d.step === 'notes') {
    d.notes = t === '/skip' ? '' : t.slice(0, 800); d.step = 'pay';
    const price = Number(env.PRICE_STARS) || 0;
    if (price <= 0) { await env.ORDERS.delete('draft:' + chat); return placeOrder(env, d); }
    await putJ(env, 'draft:' + chat, d, 86400);
    return TG(env, 'sendInvoice', { chat_id: chat, title: 'Custom music video', description: `Beat-synced video for "${d.song.name}"`.slice(0, 255), payload: d.id, currency: 'XTR', prices: [{ label: 'Music video', amount: price }] });
  }
}

async function startOrder(env, chat, from) {
  await putJ(env, 'draft:' + chat, { id: newId(), chat, user: { id: from.id, first_name: from.first_name, username: from.username }, step: 'song', created: Date.now() }, 86400);
  return say(env, chat, '🎵 Send me the song as an audio file (MP3 is best, max 20 MB). /cancel to stop.');
}

async function sendFile(env, chat, blob, name, caption) {
  const fd = new FormData(), video = /\.mp4$/i.test(name);
  fd.append('chat_id', String(chat)); if (caption) fd.append('caption', caption);
  if (video) { fd.append('video', blob, name); fd.append('supports_streaming', 'true'); }
  else fd.append('document', blob, name);
  const r = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${video ? 'sendVideo' : 'sendDocument'}`, { method: 'POST', body: fd });
  return r.json();
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url), path = url.pathname;
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });

    if (path === '/setup') { // one-time: connect the webhook and give the owner the menu button
      const want = String(env.SETUP_KEY || '').trim(), got = String(url.searchParams.get('key') || '').trim();
      if (!want) return text(req, 'This worker has no SETUP_KEY yet. Add it under Settings → Variables and Secrets on THIS worker (' + url.host + '), tap Deploy, then try again.', 403);
      if (!got) return text(req, 'The link has no key. Put ?key=YOUR-SETUP_KEY right after /setup.', 403);
      if (got !== want) return text(req, 'The key does not match this worker\'s SETUP_KEY (yours has ' + got.length + ' characters, the saved one has ' + want.length + '). Check capital letters, or set SETUP_KEY again using only letters and numbers, Deploy, and retry.', 403);
      const miss = ['BOT_TOKEN', 'OWNER_ID', 'APP_URL'].filter(k => !env[k]); if (!env.ORDERS) miss.push('ORDERS (KV binding)');
      if (miss.length) return text(req, 'Missing settings: ' + miss.join(', '), 400);
      const secret = (await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(env.BOT_TOKEN).trim() + String(env.SETUP_KEY).trim())));
      const sec = [...new Uint8Array(secret)].slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');
      const app = env.APP_URL + (env.APP_URL.includes('?') ? '&' : '?') + 'api=' + encodeURIComponent(url.origin);
      const a = await TG(env, 'setWebhook', { url: url.origin + '/tg', secret_token: sec, allowed_updates: ['message', 'callback_query', 'pre_checkout_query'] });
      const b = await TG(env, 'setChatMenuButton', { chat_id: Number(env.OWNER_ID), menu_button: { type: 'web_app', text: 'RhythmForge', web_app: { url: app } } });
      const c = await TG(env, 'setMyCommands', { commands: [{ command: 'order', description: 'Order a music video' }, { command: 'status', description: 'My orders' }, { command: 'cancel', description: 'Cancel' }] });
      return text(req, (a.ok && b.ok && c.ok) ? '✅ Done. Open your bot in Telegram: the menu button opens RhythmForge.' : 'Something failed: ' + JSON.stringify({ webhook: a, menu: b, commands: c }));
    }

    if (path === '/tg' && req.method === 'POST') {
      const secret = (await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(env.BOT_TOKEN).trim() + String(env.SETUP_KEY).trim())));
      const sec = [...new Uint8Array(secret)].slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');
      if (req.headers.get('X-Telegram-Bot-Api-Secret-Token') !== sec) return new Response('no', { status: 403 });
      try { await onUpdate(env, await req.json()); } catch (e) { console.log('update error', e && e.stack); }
      return new Response('ok');
    }

    if (path.startsWith('/api/')) {
      const user = await checkInit(env, req.headers.get('X-Init-Data'));
      if (!user) return text(req, 'Open RhythmForge from the bot again (sign-in expired).', 401);
      const owner = isOwner(env, user.id);
      if (path === '/api/me') return json(req, { owner, name: user.first_name });
      if (!owner) return text(req, 'Only the owner can do this.', 403);
      if (path === '/api/orders') return json(req, { orders: (await listOrders(env)).slice(0, 50) });
      if (path === '/api/song') {
        const o = await getJ(env, 'order:' + url.searchParams.get('order')); if (!o) return text(req, 'No such order.', 404);
        const f = await TG(env, 'getFile', { file_id: o.song.file_id }); if (!f.ok) return text(req, 'Telegram could not give the file: ' + (f.description || ''), 502);
        const r = await fetch(`https://api.telegram.org/file/bot${env.BOT_TOKEN}/${f.result.file_path}`);
        return new Response(r.body, { headers: cors(req, { 'Content-Type': r.headers.get('Content-Type') || 'audio/mpeg', 'X-File-Name': encodeURIComponent(o.song.name) }) });
      }
      if (path === '/api/send' && req.method === 'POST') {
        const name = (url.searchParams.get('name') || 'video.mp4').replace(/[^\w.\- ()]/g, '_').slice(0, 120), oid = url.searchParams.get('order');
        const blob = await req.blob();
        if (blob.size > 50 * 1024 * 1024) return text(req, 'Telegram bots can send files up to 50 MB; this one is ' + (blob.size / 1048576).toFixed(1) + ' MB. Export shorter, at 720p, or at a lower quality.', 413);
        let chat = env.OWNER_ID, caption = '', o = null;
        if (oid) { o = await getJ(env, 'order:' + oid); if (!o) return text(req, 'No such order.', 404); chat = o.chat; caption = `🎬 Your video is ready! (order #${o.id})`; }
        const r = await sendFile(env, chat, blob, name, caption);
        if (!r.ok) return text(req, 'Telegram refused it: ' + (r.description || ''), 502);
        if (o) { o.status = 'done'; o.delivered = Date.now(); await putJ(env, 'order:' + o.id, o); await say(env, env.OWNER_ID, `✅ Delivered order #${o.id}.`); }
        return json(req, { ok: true });
      }
      return text(req, 'Unknown request.', 404);
    }
    return text(req, 'RhythmForge bot is running.');
  }
};
