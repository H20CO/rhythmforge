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
//   PRIORITY_STARS        extra Stars to skip the line (0 = no such option)
//   FREE_TRIAL            1 (default) = once you charge (PRICE_STARS > 0), each new customer's first video is free; 0 = off
//   TRIAL_SECONDS         length of the free trial video (default 30)
//   PROMO_IMAGE           optional: link to the "first video is free" picture (default: free.jpg next to the Mini App)
//   TRIAL_CLIPS           most photos/videos in the free trial (default 10)
//   LOOKS                 1 (default) = customers can pick a colour look (LUT); 0 = off
//   ADVANCED              1 (default) = customers can open ⚙️ Advanced (effects / cutting pace / speed ramps); 0 = off
//   SHOWCASE_SFW          your public (suggestive) showcase channel: @channelname or its -100… ID (the bot must be an admin that can post)
//   SHOWCASE_SFW_LINK     link shown to customers (default: t.me/channelname)
//   SHOWCASE_NSFW         your 18+ showcase channel's -100… ID (post /id in the channel and the bot tells you the ID)
//   SHOWCASE_NSFW_LINK    its invite link, shown to customers
//   SHOWCASE_REWARD       credits a customer gets when their edit is featured (default 5; 0 = none)
//   CREDITS               1 (default) = free credits: 1 credit = 1 second of video, taken off the price at checkout; 0 = off
//   CREDIT_DAILY          credits a customer can claim once a day with /daily (default 1)
//   CREDIT_INVITE         credits for every new user who starts the bot with someone's invite link (default 2)
//   CUSTOM                1 (default) = customers can ask for a custom edit you make by hand and price yourself; 0 = off
// Orders group (optional): make a group, turn on Topics, add the bot as admin with "Manage topics", send /here in it.
//   Every order then gets its own topic; text you write in a topic goes to that customer and their replies come back.
//   MAX_CLIPS_PC          most photos/videos while you render in PC mode (default 50)
//   MAX_SECONDS           longest video made (default 90; longer songs use the part around the drop)
//   PRESETS               optional: the styles customers can pick, comma separated (default: all)
//   REVIEW_MEDIA          1 (default) = you get every photo/video to approve or decline before it is queued; 0 = skip
//   REVIEW_RESULT         1 (default) = finished videos come to you first with Send / Redo buttons; 0 = straight to the customer
// Binding (Worker → Settings → Bindings): KV namespace bound as ORDERS

const tok = env => String(env.BOT_TOKEN || '').trim().replace(/^bot/i, '');   // copied tokens often carry a space or line break
const NO_WAIT = new Set(['setMessageReaction', 'deleteMessage', 'editForumTopic', 'closeForumTopic', 'reopenForumTopic', 'answerCallbackQuery', 'editMessageReplyMarkup']);
let REACT_PAUSE = 0;   // Telegram limits reactions: when it says "slow down", skip them for a minute
async function react(env, chat, mid) {
  if (Date.now() < REACT_PAUSE) return false;
  try { const r = await TG(env, 'setMessageReaction', { chat_id: chat, message_id: mid, reaction: [{ type: 'emoji', emoji: '👍' }] }); if (r.error_code === 429) { REACT_PAUSE = Date.now() + Math.max(30, (r.parameters && r.parameters.retry_after) || 60) * 1000; return false; } return !!r.ok; } catch (e) { return false; }
}
const TG = async (env, method, body) => {
  for (let k = 0; ; k++) {
    const r = await (await fetch(`https://api.telegram.org/bot${tok(env)}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) })).json();
    const wait = r.error_code === 429 ? ((r.parameters && r.parameters.retry_after) || 1) : 0;   // Telegram's rate limit: wait and try once more
    if (!wait || k > 0 || wait > 15 || NO_WAIT.has(method)) return r;   // never hold up the queue for cosmetic calls
    await new Promise(res => setTimeout(res, wait * 1000));
  }
};

const say = (env, chat, text, extra) => TG(env, 'sendMessage', Object.assign({ chat_id: chat, text, parse_mode: 'HTML', disable_web_page_preview: true }, extra || {}));
const esc = s => String(s || '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const isOwner = (env, id) => String(id) === String(env.OWNER_ID).trim();
const newId = () => Date.now().toString(36).slice(-6) + Math.floor(Math.random() * 36 * 36).toString(36);

const ALL_PRESETS = ['PMV Hype', 'PMV Hypno', 'High Energy Montage', 'Smooth Cinematic', 'Rapid Fire', 'Building Intensity', 'Sync Wall', 'Colour Story', 'Drop Riser', 'Flow', 'Matched Panels', 'Cock Hero', 'Minimal'];
const DESC = {
  'PMV Hype': 'cuts on every hit, mirrored side panels, neon glow and glitch, building up through the song',
  'PMV Hypno': 'PMV Hype plus a pulsing spiral, pink flashes and strobe on drops (⚠️ flashing light)',
  'High Energy Montage': 'fast cuts in the loud parts, split screens and punchy hits',
  'Smooth Cinematic': 'long shots, slow push-ins and soft dissolves, calm and movie-like',
  'Rapid Fire': 'a cut on every beat, grids and speed ramps everywhere, the fastest style',
  'Building Intensity': 'starts calm and full screen, then panels, pace and effects grow with the music',
  'Sync Wall': 'grids where every clip moves on the same beats, colour-matched, with a riser into each drop',
  'Colour Story': 'calm and colour-led: clips with similar colours grouped together, dreamy glow, long shots',
  'Drop Riser': 'a big build into every drop: sliding strips, a grid that fills panel by panel, then a slam',
  'Flow': 'smooth transitions on every cut: whips, light leaks, flashes on drops, reveals in calm parts',
  'Matched Panels': 'split screens where the side panels match the main one in colours and setting',
  'Cock Hero': 'a beat meter with stroke rounds (slow, normal, fast), rest rounds and an edge before each drop',
  'Minimal': 'clean cuts on the beat, no effects, full screen'
};
// colour looks (built-in LUTs, made in the app); key → [name, description]
const LOOKS = {
  neon: ['🌃 Neon Night', 'teal shadows and hot pink highlights, rich and punchy: club and night vibes'],
  golden: ['🌅 Golden Hour', 'warm sunset glow, soft contrast, skin looks great'],
  steel: ['🧊 Cold Steel', 'cool blue and crisp, a little desaturated: moody and clean'],
  dream: ['🌸 Pink Dream', 'soft pastel pinks and lilacs with faded blacks: dreamy and light'],
  film: ['🎞 Vintage Film', 'faded old-film colours with a gentle green-gold tint']
};
const looksOn = env => String(env.LOOKS ?? '1') !== '0';
const advOn = env => String(env.ADVANCED ?? '1') !== '0';
const ADV = {   // ⚙️ Advanced: three simple choices
  fx: ['✨ Effects', [['subtle', 'Subtle'], ['normal', 'Normal'], ['extreme', 'Extreme']]],
  pace: ['✂️ Cutting pace', [['calm', 'Calmer'], ['normal', 'Normal'], ['fast', 'Faster']]],
  ramps: ['🏎 Speed ramps', [['off', 'Off'], ['some', 'Some'], ['lots', 'Lots']]]
};
async function askLook(env, d) {
  if (!looksOn(env)) return askAdv(env, d);
  d.step = 'look'; await putJ(env, 'draft:' + d.chat, d, 86400);
  const rows = []; const ks = Object.keys(LOOKS); for (let i = 0; i < ks.length; i += 2) rows.push(ks.slice(i, i + 2).map(k => ({ text: LOOKS[k][0], callback_data: 'lk:' + k })));
  rows.push([{ text: '🙂 Natural (no look)', callback_data: 'lk:none' }]);
  return say(env, d.chat, `Format: <b>${SHAPES[d.shape][0]}</b> ✔️ Want a colour look? (optional)\n\n${ks.map(k => `<b>${LOOKS[k][0]}</b>: ${LOOKS[k][1]}`).join('\n')}`, { reply_markup: { inline_keyboard: rows } });
}
async function askAdv(env, d) {
  if (!advOn(env)) return askLength(env, d);
  d.step = 'adv'; d.adv = d.adv || {}; await putJ(env, 'draft:' + d.chat, d, 86400);
  const lk = d.look && LOOKS[d.look] ? `Look: <b>${LOOKS[d.look][0]}</b> ✔️ ` : '';
  return say(env, d.chat, `${lk}All set! Continue, or fine-tune the edit?`, { reply_markup: { inline_keyboard: [[{ text: '▶ Continue', callback_data: 'av:go' }], [{ text: '⚙️ Advanced options', callback_data: 'av:open' }]] } });
}
function advKb(d) {
  const a = d.adv || {}, rows = [];
  for (const k of Object.keys(ADV)) { rows.push([{ text: ADV[k][0], callback_data: 'noop' }]); rows.push(ADV[k][1].map(([v, t]) => ({ text: ((a[k] || 'normal') === v || (!a[k] && v === 'some' && k === 'ramps') ? '● ' : '') + t, callback_data: `av:${k}:${v}` }))); }
  rows.push([{ text: '✅ Done', callback_data: 'av:go' }]);
  return { inline_keyboard: rows };
}
async function myStyles(env) { return (await getJ(env, 'styles')) || {}; }
async function allPresets(env) { const mine = Object.keys(await myStyles(env)); return presets(env).concat(mine.filter(n => !presets(env).includes(n))); }
async function descOf(env, n) { if (DESC[n]) return DESC[n]; const m = (await myStyles(env))[n]; return m ? (m.d || 'a custom style') : ''; }
const presets = env => { const L = String(env.PRESETS || '').split(',').map(x => x.trim()).filter(x => ALL_PRESETS.includes(x)); return L.length ? L : ALL_PRESETS; };
const trialOn = env => per30(env) > 0 && String(env.FREE_TRIAL ?? '1') !== '0';
const trialSecs = env => Math.max(5, Math.min(maxSecs(env), Number(env.TRIAL_SECONDS) || 30));
const trialClips = env => Math.max(1, Math.min(100, Number(env.TRIAL_CLIPS) || 10));
const limitFor = (env, d) => d && d.custom ? customMax(env) : d && d.trial ? Math.min(trialClips(env), maxClips(env)) : maxClips(env);
const maxClips = env => env._pc ? Math.max(1, Math.min(100, Number(env.MAX_CLIPS_PC) || 50)) : Math.max(1, Math.min(100, Number(env.MAX_CLIPS) || 15));   // PC mode (set from the Station) allows more
const maxSecs = env => Math.max(15, Math.min(300, Number(env.MAX_SECONDS) || 90));
const SHAPES = { v: ['Vertical 9:16', '📱'], h: ['Horizontal 16:9', '🖥'], q: ['Square 1:1', '⬛'] };
const reviewMedia = env => String(env.REVIEW_MEDIA ?? '1') !== '0';
const reviewResult = env => String(env.REVIEW_RESULT ?? '1') !== '0';
const per30 = env => Math.max(0, Math.round(Number(env.PRICE_STARS) || 0));
const priceFor = (env, sec) => Math.ceil(per30(env) * Math.max(30, sec || 30) / 30);   // paid videos are at least 30 s; 200 per 30 s → 45 s = 300, 60 s = 400
const FREE_SECS = 10;   // 1 credit = 1 second of a free video; the shortest free video is 10 s
const freeLens = env => [FREE_SECS, 30, 45, 60, 90, 120, 180, 240, 300].filter(x => x <= maxSecs(env));
const prio = env => Math.max(0, Math.round(Number(env.PRIORITY_STARS) || 0));
const customOn = env => String(env.CUSTOM ?? '1') !== '0';
const customMax = env => Math.max(1, Math.min(100, Number(env.MAX_CLIPS_PC) || 50));
const totalFor = (env, d) => d.custom ? (d.quote || 0) : d.free ? 0 : priceFor(env, d.seconds) + (d.priority ? prio(env) : 0);
const creditsOn = env => String(env.CREDITS ?? '1') !== '0';
const crDaily = env => Math.max(0, Math.round(Number(env.CREDIT_DAILY ?? 1)));
const crInvite = env => Math.max(0, Math.round(Number(env.CREDIT_INVITE ?? 2)));
const DAY = 24 * 3600 * 1000;
// free videos for anyone but you carry a "made with @bot" tag: free trial, price 0, or a custom edit priced 0 get the corner tag + end card; videos paid with earned credits get only the end card
const needsMark = (env, o) => !!o && !(o.user && isOwner(env, o.user.id)) && !!(o.trialUse || o.free || (o.custom ? !(o.quote > 0) : !(o.paid > 0)));
const withMark = (env, o) => Object.assign({}, o, { watermark: !needsMark(env, o) ? false : (o.free && !o.trialUse) ? 'end' : 'full' });   // credits: end card only
const queueSort = (a, b) => (b.priority ? 1 : 0) - (a.priority ? 1 : 0) || (a.queuedAt || a.created) - (b.queuedAt || b.created);
const LENGTHS = [30, 45, 60, 90, 120, 180, 240, 300];
const HOW = env => `<b>How it works</b>
1️⃣ Send your song: an MP3 (or a video; I use its sound)
2️⃣ Send up to ${maxClips(env)} photos or videos for the edit (as photos/videos, max 20 MB each), then tap <b>Done</b>
3️⃣ Pick a style, the format (vertical, horizontal or square) and how long it should be (up to ${maxSecs(env)} s)
4️⃣ ${per30(env) > 0 ? `Pay ${per30(env)}⭐ for every 30 s` : 'Confirm'} and you get a place in the queue
5️⃣ Your beat-synced video arrives right here, always with the drop of your song in it${creditsOn(env) ? `\n\n🎁 <b>Free videos:</b> 1 credit = 1 second of a free video. From ${FREE_SECS} credits you can get a free ${FREE_SECS} s video, or keep saving for a longer one. Claim ${crDaily(env)} every day with /daily and get ${crInvite(env)} for every friend who joins with your link and buys a video (/invite).` : ''}${customOn(env) ? `\n\n✨ <b>Want something special?</b> Choose Custom edit: send your song, media and notes, RhythmGen makes it by hand and tells you the price.` : ''}`;

let ORIGIN = '', CFG = { at: 0, pc: false, hub: '' };   // this worker's own address, filled in on every request
async function sha(s) { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join(''); }
// Station link: a private key that lets RhythmForge Station run in a normal browser window (no Telegram needed). Only its hash is stored.
async function newStationLink(env) {
  const key = [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, '0')).join('');
  await env.ORDERS.put('station', await sha(key));
  return env.APP_URL + (env.APP_URL.includes('?') ? '&' : '?') + 'station=1&api=' + encodeURIComponent(ORIGIN) + '#k=' + key;
}
// Remove an order. A paid order gets its Stars back and the customer is told; unpaid ones (tests) go quietly unless notify is set.
async function cancelOrder(env, o, notify, quiet) {
  let refunded = false;
  if (o.trialUse && o.user) { const u = await getJ(env, 'user:' + o.user.id); if (u) { delete u.trialUsed; await putJ(env, 'user:' + u.id, u); } o.trialUse = false; }
  if (o.creditsUsed && o.user) { const u = await getJ(env, 'user:' + o.user.id); if (u) { u.credits = (u.credits || 0) + o.creditsUsed; await putJ(env, 'user:' + u.id, u); } o.creditsUsed = 0; }
  if (o.paid && o.charge && o.user && o.user.id) { const r = await TG(env, 'refundStarPayment', { user_id: o.user.id, telegram_payment_charge_id: o.charge }); refunded = !!r.ok; }
  if (quiet) {} else if (refunded) await say(env, o.chat, `Your order #${o.id} was cancelled and your ${o.paid}⭐ were refunded.`);
  else if (notify) await say(env, o.chat, `Your order #${o.id} was cancelled.`);
  if (o.topic && env._hub) { o.status = 'cancelled'; await saveOrder(env, o); try { await TG(env, 'sendMessage', { chat_id: env._hub, message_thread_id: o.topic, text: `✖️ Cancelled${refunded ? ', ' + o.paid + '⭐ refunded' : ''}.` }); } catch (e) {} }
  await env.ORDERS.delete('order:' + o.id); await idxDel(env, o.id);
  return refunded;
}
// ---- Orders group: one forum topic per order (send /here in a group with Topics turned on) ----
const STAGE = { quote: '💬', custom: '🛠', review: '🔎', replace: '🔁', queued: '⏳', rendering: '🎬', check: '👀', done: '✅', failed: '⚠️', cancelled: '✖️' };
function whoTxt(o) { return o.user ? `${o.user.first_name || 'Customer'}${o.user.username ? ' @' + o.user.username : ''}` : 'Customer'; }
function topicName(o) { return `${STAGE[o.status] || '•'} ${o.priority ? '⚡' : ''}${o.custom ? '✨' : ''}${whoTxt(o)} · #${o.id}${o.seconds ? ' · ' + o.seconds + 's' : ''}`.slice(0, 128); }
// where messages about this order go: its topic in the group, or your private chat when there is no group
async function dest(env, o) {
  if (!env._hub || !o) return { chat_id: env.OWNER_ID };
  if (!o.topic || o.topicHub !== env._hub) {
    const r = await TG(env, 'createForumTopic', { chat_id: env._hub, name: topicName(o) });
    if (!r.ok) { console.log('topic failed', r.description); return { chat_id: env.OWNER_ID }; }
    o.topic = r.result.message_thread_id; o.topicHub = env._hub; o.topicTitle = topicName(o);
    await putJ(env, 'order:' + o.id, o); await env.ORDERS.put(`topic:${env._hub}:${o.topic}`, o.id);
  }
  return { chat_id: env._hub, message_thread_id: o.topic };
}
async function saveOrder(env, o) {   // one write per change; the topic title follows the status
  const isNew = !o.inIdx; o.inIdx = true;
  const retitle = !!(env._hub && o.topic && o.topicHub === env._hub && o.topicTitle !== topicName(o));
  if (retitle) o.topicTitle = topicName(o);
  await putJ(env, 'order:' + o.id, o, o.status === 'done' ? 30 * 86400 : 0);
  if (isNew) await idxAdd(env, o.id);
  if (retitle) {
    try {
      await TG(env, 'editForumTopic', { chat_id: env._hub, message_thread_id: o.topic, name: o.topicTitle });
      if (o.status === 'done' || o.status === 'cancelled') await TG(env, 'closeForumTopic', { chat_id: env._hub, message_thread_id: o.topic });
      else await TG(env, 'reopenForumTopic', { chat_id: env._hub, message_thread_id: o.topic });
    } catch (e) {}
  }
}
const sayO = async (env, o, text, extra) => TG(env, 'sendMessage', Object.assign({ text, parse_mode: 'HTML', disable_web_page_preview: true }, await dest(env, o), extra || {}));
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

// Orders are found through one index key ('idx': the list of order ids), so checking the queue costs a single
// read instead of a KV "list" (the free plan allows only 1,000 lists a day). Finished orders drop out after 7 days.
async function listOrders(env) {
  let ids = await getJ(env, 'idx');
  if (!Array.isArray(ids)) {   // first run after the update: build the index once from the old way
    ids = []; let cursor;
    do { const r = await env.ORDERS.list({ prefix: 'order:', cursor }); r.keys.forEach(k => ids.push(k.name.slice(6))); cursor = r.list_complete ? null : r.cursor; } while (cursor);
    await putJ(env, 'idx', ids);
  }
  const out = [], keep = [], old = Date.now() - 7 * 86400 * 1000;
  const got = await env.ORDERS.getMany(ids.map(id => 'order:' + id));
  for (const id of ids) { const raw = got.get('order:' + id), o = raw ? JSON.parse(raw) : null; if (!o) continue; if ((o.status === 'done' || o.status === 'cancelled') && (o.delivered || o.created || 0) < old) continue; out.push(o); keep.push(id); }
  if (keep.length !== ids.length) await putJ(env, 'idx', keep);
  return out.sort((a, b) => b.created - a.created);
}
async function idxAdd(env, id) { const ids = (await getJ(env, 'idx')) || []; if (!ids.includes(id)) { ids.push(id); await putJ(env, 'idx', ids); } }
async function idxDel(env, id) { const ids = (await getJ(env, 'idx')) || []; if (ids.includes(id)) await putJ(env, 'idx', ids.filter(x => x !== id)); }

async function placeOrder(env, o) {
  o.created = Date.now(); delete o.step;
  if (o.trialUse) { const u = (await getJ(env, 'user:' + o.user.id)) || { id: o.user.id, credits: 0, joined: Date.now(), invites: 0 }; if (u.trialUsed) return say(env, o.chat, 'Your free trial was already used. Send /order to start a new video.'); u.trialUsed = Date.now(); await putJ(env, 'user:' + u.id, u); }
  if (o.creditsUsed) { const u = await getJ(env, 'user:' + o.user.id); if (!u || (u.credits || 0) < o.creditsUsed) return say(env, o.chat, `You don't have ${o.creditsUsed} credits anymore. Send /order to start again.`); u.credits -= o.creditsUsed; await putJ(env, 'user:' + u.id, u); }
  if (reviewMedia(env)) {
    o.status = 'review'; await saveOrder(env, o);
    await say(env, o.chat, `✅ Order <b>#${o.id}</b> received! RhythmGen is reviewing your media; then it goes into the queue. /status shows where it is.`);
    return sendForReview(env, o, o.clips.map((c, i) => i));
  }
  return queueOrder(env, o);
}

// ---- Is your Station rendering right now? It checks in every minute while auto-render runs.
async function stationOn(env) { const s = await getJ(env, 'station:seen'); return !!(s && !s.off && Date.now() - s.at < 3 * 60000); }
const AWAY = '🌙 <b>The bot is away right now.</b> Your order is saved and keeps its place in the queue; your video will be made as soon as it is back.';
async function awayNote(env) { return (await stationOn(env)) ? '' : '\n\n' + AWAY; }
async function queueOrder(env, o) {
  o.clips = o.clips.filter(c => !c.declined); o.status = 'queued'; o.queuedAt = Date.now(); await saveOrder(env, o);
  const L = (await listOrders(env)).filter(x => x.status === 'queued' || x.status === 'rendering'), q = L.filter(x => x.status === 'rendering').length + L.filter(x => x.status === 'queued').sort(queueSort).findIndex(x => x.id === o.id) + 1;
  await say(env, o.chat, `✅ Order <b>#${o.id}</b> is in the queue (place ${q}${o.priority ? ', ⚡ skipping the line' : ''}). Style: ${esc(o.preset)}, ${SHAPES[o.shape || 'v'][0]}. Your video will arrive here. /status shows where it is.${await awayNote(env)}`);
  const who = o.user ? `${esc(o.user.first_name || '')}${o.user.username ? ' (@' + esc(o.user.username) + ')' : ''}` : 'someone';
  await sayO(env, o, `⏳ Queued #${o.id} from ${who}${o.paid ? ` · paid ${o.paid}⭐` : ''}: ${esc(o.preset)}, ${SHAPES[o.shape || 'v'][0]}, ${o.clips.length} clips. ${q} in the queue.`);
}

// Owner review: the song, then the photos/videos as numbered albums, then one message with a button per item
// (tap a number to decline it), Approve / Ask for replacements (or Set price for custom edits), Deny and Block.
function reviewKb(o, armed) {
  const idx = o.reviewIdx || o.clips.map((c, i) => i), rows = [];
  for (let k = 0; k < idx.length; k += 5) rows.push(idx.slice(k, k + 5).map(i => ({ text: (o.clips[i] && o.clips[i].declined ? '❌' : '') + (i + 1), callback_data: `x:${o.id}:${i}:k` })));
  rows.push(o.custom ? [{ text: '💰 Set price', callback_data: `m:${o.id}` }] : [{ text: '✅ Approve & queue', callback_data: `a:${o.id}` }]);
  rows.push([{ text: '↩️ Ask for replacements', callback_data: `r:${o.id}` }]);
  rows.push([armed === 'deny' ? { text: '⛔ Tap again to deny', callback_data: `N:${o.id}` } : { text: '⛔ Deny order', callback_data: `n:${o.id}` },
             armed === 'block' ? { text: '🚫 Tap again to block', callback_data: `B:${o.id}` } : { text: '🚫 Block customer', callback_data: `b:${o.id}` }]);
  return { inline_keyboard: rows };
}
async function sendForReview(env, o, idx) {
  const who = o.user ? `${esc(o.user.first_name || '')}${o.user.username ? ' (@' + esc(o.user.username) + ')' : ''}` : 'someone';
  const D = await dest(env, o), full = idx.length === o.clips.length;
  const what = o.custom ? `✨ <b>Custom edit</b>` : `${esc(o.preset)}, ${SHAPES[o.shape || 'v'][0]}${o.seconds ? ', ' + o.seconds + ' s' : ''}${o.look && LOOKS[o.look] ? ', ' + LOOKS[o.look][0] : ''}${o.adv && Object.keys(o.adv).length ? ', ⚙️ ' + Object.entries(o.adv).map(([k, v]) => k + ' ' + v).join(' ') : ''}${o.priority ? ', ⚡ skip the line' : ''}`;
  await TG(env, 'sendMessage', Object.assign({ parse_mode: 'HTML', text: `🔎 <b>Review #${o.id}</b> from ${who}: ${what}${o.paid ? `, paid ${o.paid}⭐` : ''}${o.trialUse ? ', 🎁 free trial' : o.free ? `, 🎁 free with ${o.creditsUsed} credits` : ''}. ${idx.length} item${idx.length === 1 ? '' : 's'} to check.${o.custom && o.notes && full ? `\n\n📝 <b>Notes:</b>\n${esc(o.notes).slice(0, 3000)}` : ''}` }, D));
  if (full) { try { await TG(env, o.song.video ? 'sendVideo' : 'sendAudio', Object.assign({ [o.song.video ? 'video' : 'audio']: o.song.file_id, caption: `#${o.id} song` }, D)); } catch (e) {} }
  for (let k = 0; k < idx.length; k += 10) {
    const part = idx.slice(k, k + 10);
    if (part.length === 1) { const c = o.clips[part[0]]; await TG(env, c.kind === 'photo' ? 'sendPhoto' : 'sendVideo', Object.assign({ [c.kind === 'photo' ? 'photo' : 'video']: c.file_id, caption: String(part[0] + 1) }, D)); continue; }
    const r = await TG(env, 'sendMediaGroup', Object.assign({ media: part.map(i => ({ type: o.clips[i].kind === 'photo' ? 'photo' : 'video', media: o.clips[i].file_id, caption: String(i + 1) })) }, D));
    if (!r.ok) for (const i of part) { const c = o.clips[i]; try { await TG(env, c.kind === 'photo' ? 'sendPhoto' : 'sendVideo', Object.assign({ [c.kind === 'photo' ? 'photo' : 'video']: c.file_id, caption: String(i + 1) }, D)); } catch (e) {} }
  }
  o.reviewIdx = idx; await saveOrder(env, o);
  return TG(env, 'sendMessage', Object.assign({ text: `#${o.id}: tap a number to decline that item (❌), then:`, reply_markup: reviewKb(o) }, D));
}
async function denyOrder(env, o, block) {
  const refunded = await cancelOrder(env, o, false, true);
  await say(env, o.chat, `❌ Sorry, RhythmGen can't take order #${o.id}.${refunded ? ` Your ${o.paid}⭐ were refunded.` : ''}`);
  if (block && o.user && o.user.id) await env.ORDERS.put('block:' + o.user.id, JSON.stringify({ name: whoTxt(o), at: Date.now() }));
  return refunded;
}
async function ownerCmd(env, cmd, args, o, where) {
  const back = t => TG(env, 'sendMessage', Object.assign({ text: t, parse_mode: 'HTML' }, where));
  if (cmd === '/unblock') { const id = (args[0] || '').replace(/\D/g, ''); if (!id) return back('Use /unblock ID (see /blocked).'); await env.ORDERS.delete('block:' + id); return back(`✅ ${id} can use the bot again.`); }
  if (!o) return back('That order no longer exists.');
  if (cmd === '/price') { const n = Number(args[0]); if (args[0] === undefined || !(n >= 0)) return askPrice(env, o, where); return sendQuote(env, o, Math.round(n)); }
  if (cmd === '/deny' || cmd === '/block') { const r = await denyOrder(env, o, cmd === '/block'); return back(`#${o.id} denied${cmd === '/block' ? ' and the customer is blocked' : ''}${r ? `, ${o.paid}⭐ refunded` : ''}.`); }
  if (cmd === '/done') { o.status = 'done'; o.delivered = Date.now(); await saveOrder(env, o); await onDelivered(env, o); return back(`✅ #${o.id} marked as delivered.`); }
}
// ---- credits: daily claim, invites, balance ----
async function userRec(env, from) {
  let u = await getJ(env, 'user:' + from.id);
  if (!u) u = { id: from.id, credits: 0, joined: Date.now(), invites: 0, isNew: true };
  u.name = from.first_name || u.name || ''; u.username = from.username || u.username || '';
  return u;
}
const saveUser = (env, u) => { const c = Object.assign({}, u); delete c.isNew; return putJ(env, 'user:' + u.id, c); };
async function botName(env) {
  let n = await env.ORDERS.get('botname'); if (n) return n;
  const r = await TG(env, 'getMe', {}); n = r.ok ? r.result.username : ''; if (n) await env.ORDERS.put('botname', n); return n;
}
// when a customer's video is delivered: pay their inviter (once), then offer the showcase
async function onDelivered(env, o) {
  if (o.user && o.user.id) {
    const u = await getJ(env, 'user:' + o.user.id);
    if (u && u.refPending && u.invitedBy && creditsOn(env) && crInvite(env) && earnsFeature(env, o)) {
      delete u.refPending; await putJ(env, 'user:' + u.id, u);
      const r = await getJ(env, 'user:' + u.invitedBy);
      if (r && !(await env.ORDERS.get('block:' + r.id))) { const b0 = r.credits || 0; r.credits = b0 + crInvite(env); r.invites = (r.invites || 0) + 1; await putJ(env, 'user:' + r.id, r);
        await say(env, r.id, `🎉 ${esc(u.name || 'Your friend')} bought their first video: +${crInvite(env)} credits for inviting them! You have <b>${r.credits}</b> now (/credits).${milestone(env, b0, r.credits)}`); }
    }
  }
  return askShare(env, o);
}
async function onStart(env, from, payload) {   // registers the user; a first start through someone's link gives them credits
  const u = await userRec(env, from);
  if (u.isNew) {
    const ref = /^r\d+$/.test(payload || '') ? payload.slice(1) : '';
    if (ref && ref !== String(from.id) && creditsOn(env) && crInvite(env) && !(await env.ORDERS.get('block:' + ref))) {
      const r = await getJ(env, 'user:' + ref);
      if (r) { u.invitedBy = Number(ref); u.refPending = true;
        await say(env, ref, `👋 ${esc(from.first_name || 'Someone')} joined with your link! You get <b>${crInvite(env)} credits</b> as soon as they buy their first video.`); }
    }
  }
  await saveUser(env, u); return u;
}
// when a balance reaches a new free length: "use them now or keep saving"
function milestone(env, before, after) {
  const L = freeLens(env), hit = L.filter(x => x > before && x <= after).pop();
  if (!hit) return '';
  const next = L.find(x => x > after), f = x => x < 60 ? x + ' s' : (x % 60 ? (x / 60).toFixed(1) : x / 60) + ' min';
  return `\n\n🎉 You can now use your credits for a free <b>${f(hit)}</b> video (/order)${next ? `, or keep saving for a longer one: ${next} credits = ${f(next)}` : ''}.`;
}
function creditsKb(env) { return { inline_keyboard: [[{ text: `🎁 Claim daily credit`, callback_data: 'daily' }, { text: '👥 Invite friends', callback_data: 'invite' }]] }; }
async function showCredits(env, chat, from) {
  const u = await userRec(env, from); if (u.isNew) await saveUser(env, u);
  return say(env, chat, `🎁 You have <b>${u.credits || 0}</b> credit${u.credits === 1 ? '' : 's'} (1 credit = 1 second of a free video, from ${FREE_SECS} s up: pick it when you choose the length).\n👥 Friends invited: ${u.invites || 0}`, { reply_markup: creditsKb(env) });
}
async function claimDaily(env, chat, from) {
  const u = await userRec(env, from), left = (u.lastDaily || 0) + DAY - Date.now();
  if (left > 0) return say(env, chat, `⏳ You already claimed today's credit. Next one in ${Math.floor(Math.ceil(left / 60000) / 60)} h ${Math.ceil(left / 60000) % 60} min. You have <b>${u.credits || 0}</b>.`);
  const b0 = u.credits || 0; u.credits = b0 + crDaily(env); u.lastDaily = Date.now(); await saveUser(env, u);
  return say(env, chat, `🎁 +${crDaily(env)} credit! You have <b>${u.credits}</b> now${u.credits < FREE_SECS ? ` (${FREE_SECS} = a free ${FREE_SECS} s video)` : ''}. Come back tomorrow for another.${milestone(env, b0, u.credits)}`, { reply_markup: { inline_keyboard: [[{ text: '👥 Invite friends for more', callback_data: 'invite' }]] } });
}
async function showInvite(env, chat, from) {
  const u = await userRec(env, from); if (u.isNew) await saveUser(env, u);
  const bn = await botName(env); if (!bn) return say(env, chat, 'Invite links are not ready yet, try again in a minute.');
  const link = `https://t.me/${bn}?start=r${from.id}`;
  return say(env, chat, `👥 Share your link. For every new person who starts the bot with it and buys their first video, you get <b>${crInvite(env)} credits</b>.\n\n${link}\n\nInvited so far: ${u.invites || 0} · your credits: ${u.credits || 0}`, { reply_markup: { inline_keyboard: [[{ text: '📤 Share', url: `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent('Get a music video cut to the beat of your song 🎬')}` }]] } });
}
// ---- /help (everyone) and /admin (you) ----
function helpText(env) {
  const L = ['<b>Commands</b>', '/order: make a music video (song → photos/videos → style → format → length)'];
  if (customOn(env)) L.push('/custom: ask for a custom edit made by hand; you send notes and get a price');
  L.push('/status: where your orders are', '/cancel: stop the order you are making right now');
  if (creditsOn(env)) L.push(`/daily: claim your free credit (once a day)`, `/invite: your invite link; +${crInvite(env)} credits for every new friend who buys a video`, `/credits: how many credits you have (1 credit = 1 s of a free video, from ${FREE_SECS} s)`);
  L.push('/rules: what you can and can\'t send', '/help: this list'); if (env._hub) L.push('', 'Anything else you write here goes to RhythmGen support.');
  return L.join('\n');
}
const ADMIN = `<b>Your commands</b> (only you can use these)

<b>Orders</b>
/orders: list unfinished orders
/clearqueue: remove every unfinished order (paid ones are refunded)
/price ID N: send a custom edit a price of N⭐ (or tap 💰 Set price)
/deny ID: turn an order down (refunds Stars and credits)
/block ID: turn it down and block that customer
/done ID: mark an order delivered (e.g. you sent the video yourself)

<b>Customers</b>
/blocked: list blocked customers
/unblock USER_ID: let them use the bot again
/give USER_ID N: give credits (a negative N takes them away)

<b>Rendering</b>
/station: private link to run RhythmForge Station in a browser (Telegram can stay closed)
/station_off: switch that link off
/storage: which storage the bot uses (D1 or KV)
/styles: your own styles (made with ⭐ Save as bot style in the app), with delete buttons
Station buttons: ▶ Start / ■ Stop, 🖥 PC 1080p (50 files) / 📱 Phone 720p (15 files), ✕ remove an order, 🧹 Clear all

<b>Your own edits</b>
Send a song + photos/videos to me here (or in the 🎬 My edits topic: /myedits in your group makes it). Then RhythmForge → ✈ Orders → 🎬 My edit → Open in editor; the finished edit comes back to the same place.
/mine: what's in your edit · /newedit: start over · /redo: bring back your last edit (7 days) to make it again
A video with the caption "song" is used as the song.

<b>Showcase channels</b>
Set SHOWCASE_SFW / SHOWCASE_NSFW (+ _LINK) in Cloudflare. Customers are offered sharing after delivery; you get 🟢 public / 🔞 18+ / ❌ buttons. Your My edits come back with the same buttons. Post /id in a channel (bot as admin) to get its ID.
/pinlink: post + pin the 18+ link in your public channel (again = replace). /pinlink your text: use your own words.
Post a video you already have: send it to me with the caption "post" (anything after it becomes the caption), or reply /post to a video. In an order topic, /post only works if that customer agreed to sharing.

<b>Orders group</b>
/here: (send it in a group with Topics on, bot as admin) one topic per order from now on
/here_off: back to your private chat
Inside an order's topic: /price N, /deny, /block, /done work without the ID, and anything else you write or send goes to that customer.

<b>Review buttons</b>
Numbers: decline that photo/video ❌ · ✅ Approve & queue · ↩️ Ask for replacements · ⛔ Deny · 🚫 Block · 💰 Set price (custom)
Finished videos: ✅ Send to customer · 🔁 Redo (new take)

/help: what customers see, plus this · /admin: this list`;
// ---- 🎬 My edits: you send your own song + photos/videos (in the "My edits" topic or your private chat with the bot);
// only their Telegram file IDs are noted (one entry, 'mine'), the app loads them, and the finished edit comes back to the
// same place. The IDs are deleted once the edit is sent back.
function mediaOf(m) {
  const doc = m.document, mt = (doc && doc.mime_type) || '';
  if (m.audio || m.voice || (doc && /^audio\//.test(mt))) return { f: m.audio || m.voice || doc, role: 'song', video: false };
  const isSongCap = /^\s*#?song\b/i.test(m.caption || '');
  if (m.photo && m.photo.length) return { f: m.photo[m.photo.length - 1], role: 'clip', kind: 'photo' };
  if (m.video || m.animation || m.video_note) return { f: m.video || m.animation || m.video_note, role: isSongCap ? 'song' : 'clip', kind: 'video', video: true };
  if (doc && /^(image|video)\//.test(mt)) return { f: doc, role: isSongCap && /^video/.test(mt) ? 'song' : 'clip', kind: /^image/.test(mt) ? 'photo' : 'video', video: /^video/.test(mt) };
  return null;
}
async function takeMine(env, m, where) {
  const x = mediaOf(m); if (!x) return false;
  if (x.f.file_size > 20 * 1024 * 1024) { await TG(env, 'sendMessage', Object.assign({ text: `⚠️ ${esc(x.f.file_name || 'That file')} is over 20 MB, and bots can only download up to 20 MB. Send it as a normal video (Telegram compresses it) or a smaller version.`, reply_to_message_id: m.message_id }, where)); return true; }
  let b = await getJ(env, 'mine'), fresh = false;
  if (!b) { b = { clips: [], created: Date.now() }; fresh = true; }
  b.where = where;
  const name = x.f.file_name || x.f.title || (x.role === 'song' ? (x.video ? 'song.mp4' : 'song.mp3') : (x.kind === 'photo' ? 'photo.jpg' : 'clip.mp4'));
  let said = '';
  if (x.role === 'song') { const had = !!b.song; b.song = { file_id: x.f.file_id, name, video: !!x.video, dur: x.f.duration || 0 }; said = `🎵 ${had ? 'Song replaced' : 'Song set'}: ${esc(name)}`; }
  else {
    const uid = x.f.file_unique_id;
    if (b.clips.some(c => (uid && c.uid === uid) || c.file_id === x.f.file_id)) { b.dupes = (b.dupes || 0) + 1; await putJ(env, 'mine', b, 7 * 86400); await react(env, m.chat.id, m.message_id); return true; }   // already have it
    if (b.clips.length >= 100) { await TG(env, 'sendMessage', Object.assign({ text: '100 files is the most for one edit.' }, where)); return true; }
    b.clips.push({ file_id: x.f.file_id, uid, kind: x.kind, name });
  }
  await putJ(env, 'mine', b, 7 * 86400);
  const liked = await react(env, m.chat.id, m.message_id);
  if (!liked && x.role !== 'song' && b.clips.length % 10 === 0) said = (said ? said + '\n' : '') + `✅ ${b.clips.length} files saved so far (Telegram limits 👍 reactions, so I'm counting instead).`;
  if (x.role === 'song') said += b.clips.length ? '' : `\n\n<b>Step 2:</b> send your photos and videos (up to 20 MB each). Each one gets a 👍 when it's saved. When <b>all</b> of them have a 👍, send /done.`;
  else if (fresh) said = `🎬 <b>New edit started.</b> Don't forget the song 🎵: send it too. Each file gets a 👍 when it's saved; when all have one, send /done.`;
  if (said) await TG(env, 'sendMessage', Object.assign({ text: said, parse_mode: 'HTML' }, where));
  return true;
}
async function mineDone(env, where) {   // /done: check it's complete and say what's next
  const b = await getJ(env, 'mine');
  if (!b || (!b.song && !b.clips.length)) return TG(env, 'sendMessage', Object.assign({ parse_mode: 'HTML', text: '🎬 Nothing here yet. <b>Step 1:</b> send the song 🎵' }, where));
  if (!b.song) return TG(env, 'sendMessage', Object.assign({ parse_mode: 'HTML', text: `🎵 Almost: you sent ${b.clips.length} file${b.clips.length === 1 ? '' : 's'}, but no song yet. Send the song, then /done again.` }, where));
  if (!b.clips.length) return TG(env, 'sendMessage', Object.assign({ parse_mode: 'HTML', text: '📸 Got the song, now send your photos/videos, then /done again.' }, where));
  const ph = b.clips.filter(c => c.kind === 'photo').length;
  return TG(env, 'sendMessage', Object.assign({ parse_mode: 'HTML', text: `✅ <b>Ready!</b> 🎵 ${esc(b.song.name)} · 🖼 ${ph} · 🎞 ${b.clips.length - ph}${b.dupes ? `\n(${b.dupes} file${b.dupes === 1 ? ' was' : 's were'} sent twice and kept once)` : ''}\n\n<b>Step 3:</b> open RhythmForge → ✈ Orders (or the Station) → <b>🎬 My edit</b> → ✨ Open in editor, or ⚡ Auto-generate. The finished edit comes back here.`, reply_markup: { inline_keyboard: [[{ text: '🗑 Start over', callback_data: 'mine:clear' }]] } }, where));
}
async function mineStatus(env, where) {
  const b = await getJ(env, 'mine');
  if (!b) return TG(env, 'sendMessage', Object.assign({ text: '🎬 No edit in progress. Step 1: send the song 🎵 here to start one.' }, where));
  const ph = b.clips.filter(c => c.kind === 'photo').length, vd = b.clips.length - ph;
  return TG(env, 'sendMessage', Object.assign({ parse_mode: 'HTML', text: `🎬 <b>My edit</b>\n🎵 ${b.song ? esc(b.song.name) : '<i>no song yet</i>'}\n🖼 ${ph} photo${ph === 1 ? '' : 's'} · 🎞 ${vd} video${vd === 1 ? '' : 's'}\n\nOpen RhythmForge → ✈ Orders → 🎬 My edit.`, reply_markup: { inline_keyboard: [[{ text: '🗑 Start over', callback_data: 'mine:clear' }]] } }, where));
}
// ---- Showcase channels: customers can offer their edit (with their @name or anonymously); you post it to the public or 18+ channel
const earnsFeature = (env, o) => !!o && o.paid > 0 && !o.free && !o.trialUse && !(o.user && isOwner(env, o.user.id));   // only real Stars purchases earn the featured reward
const scOn = env => !!(env.SHOWCASE_SFW || env.SHOWCASE_NSFW);
const scLink = (env, k) => k === 'sfw' ? (env.SHOWCASE_SFW_LINK || (/^@\w+/.test(env.SHOWCASE_SFW || '') ? 'https://t.me/' + env.SHOWCASE_SFW.slice(1) : '')) : (env.SHOWCASE_NSFW_LINK || '');
function scButtons(env) {
  const row = [];
  if (scLink(env, 'sfw')) row.push({ text: '📺 Showcase', url: scLink(env, 'sfw') });
  if (scLink(env, 'nsfw')) row.push({ text: '🔞 18+ showcase', url: scLink(env, 'nsfw') });
  return row.length ? [row] : [];
}
function postKb(env, id) {
  const row = [];
  if (env.SHOWCASE_SFW) row.push({ text: '🟢 Post to public', callback_data: `sc:s:${id}` });
  if (env.SHOWCASE_NSFW) row.push({ text: '🔞 Post to 18+', callback_data: `sc:x:${id}` });
  return { inline_keyboard: [row, [{ text: '❌ Skip', callback_data: `sc:n:${id}` }]] };
}
async function askShare(env, o) {   // after delivery
  if (!scOn(env) || !o.result || isOwner(env, o.user && o.user.id)) return;
  const nm = o.user && o.user.username ? '@' + o.user.username : (o.user && o.user.first_name) || 'my name';
  return say(env, o.chat, '🎉 Like it? Want it featured in our showcase channel?' + (Number(env.SHOWCASE_REWARD ?? 5) > 0 && earnsFeature(env, o) ? ` Featured edits get <b>${Number(env.SHOWCASE_REWARD ?? 5)} free credits</b>.` : ''), { reply_markup: { inline_keyboard: [[{ text: `✅ Yes, show ${nm}`, callback_data: `sh:name:${o.id}` }], [{ text: '🕶 Yes, anonymously', callback_data: `sh:anon:${o.id}` }], [{ text: 'No thanks', callback_data: `sh:no:${o.id}` }]] } });
}
async function shareAnswer(env, q, mode, id) {   // the customer's answer
  const o = await getJ(env, 'order:' + id); if (!o || String(o.chat) !== String(q.message.chat.id) || !o.result || o.share) return;
  try { await TG(env, 'editMessageReplyMarkup', { chat_id: q.message.chat.id, message_id: q.message.message_id, reply_markup: { inline_keyboard: [[{ text: mode === 'no' ? 'No thanks ✔️' : mode === 'anon' ? '🕶 Shared anonymously ✔️' : '✅ Shared with your name ✔️', callback_data: 'noop' }]] } }); } catch (e) {}
  o.share = mode; await saveOrder(env, o);
  if (mode === 'no') return;
  await say(env, o.chat, "Thanks! If it gets picked you'll get a message here.");
  const D = await dest(env, o), cap = `📤 #${o.id}: ${esc(whoTxt(o))} wants this in the showcase (${mode === 'anon' ? 'anonymously' : 'with their name'}). Where should it go?`;
  return TG(env, o.result.kind === 'video' ? 'sendVideo' : 'sendDocument', Object.assign({ [o.result.kind === 'video' ? 'video' : 'document']: o.result.file_id, caption: cap, reply_markup: postKb(env, o.id) }, D));
}
async function showcasePost(env, q, where, id) {   // your choice: public, 18+ or skip
  const chat = q.message.chat.id, mid = q.message.message_id, done = t => TG(env, 'editMessageReplyMarkup', { chat_id: chat, message_id: mid, reply_markup: { inline_keyboard: [[{ text: t, callback_data: 'noop' }]] } });
  if (where === 'n') return done('❌ Not posted');
  const target = where === 's' ? env.SHOWCASE_SFW : env.SHOWCASE_NSFW; if (!target) return;
  const pc = /^p[a-z0-9]+$/.test(id) ? await getJ(env, 'post:' + id) : null;
  const o = id === 'mine' || pc ? null : await getJ(env, 'order:' + id), bn = await botName(env);
  const by = !o ? '' : o.share === 'name' ? (o.user && o.user.username ? '@' + o.user.username : esc((o.user && o.user.first_name) || 'a fan')) : 'an anonymous fan';
  const caption = `🎬 ${pc && pc.caption ? esc(pc.caption) : by ? 'Edit by ' + by : 'New edit'}${o && o.preset ? ' · ' + esc(o.preset) : ''}\n\nMake yours with @${bn}`;
  const r = await TG(env, 'copyMessage', { chat_id: target, from_chat_id: chat, message_id: mid, caption, parse_mode: 'HTML', reply_markup: { inline_keyboard: [[{ text: '🎬 Make yours', url: `https://t.me/${bn}?start=sc` }]] } });
  if (!r.ok) return TG(env, 'sendMessage', { chat_id: chat, message_thread_id: q.message.message_thread_id, text: 'Could not post it: ' + (r.description || '') + ' (is the bot an admin of that channel, allowed to post?)' });
  await done(where === 's' ? '✅ Posted to public' : '✅ Posted to 18+');
  if (o && o.chat) {
    const rw = Math.max(0, Math.round(Number(env.SHOWCASE_REWARD ?? 5)));
    if (rw && o.user && !o.featured && earnsFeature(env, o)) { const u = (await getJ(env, 'user:' + o.user.id)) || { id: o.user.id, credits: 0, joined: Date.now(), invites: 0 }; const b0 = u.credits || 0; u.credits = b0 + rw; await putJ(env, 'user:' + u.id, u); o.featured = Date.now(); await saveOrder(env, o);
      await say(env, o.chat, `🌟 Your edit was featured in our showcase! +${rw} credits (you have <b>${u.credits}</b>).${milestone(env, b0, u.credits)}`, { reply_markup: { inline_keyboard: scButtons(env) } }); }
    else if (!o.featured) { o.featured = Date.now(); await saveOrder(env, o); await say(env, o.chat, '🌟 Your edit was featured in our showcase!', { reply_markup: { inline_keyboard: scButtons(env) } }); }
  }
}
// ---- /pinlink: a pinned post in the public channel pointing to the 18+ one (sending it again replaces the old one)
async function pinLink(env, chat, extra) {
  if (!env.SHOWCASE_SFW || !env.SHOWCASE_NSFW_LINK) return say(env, chat, 'Set SHOWCASE_SFW (your public channel) and SHOWCASE_NSFW_LINK (the 18+ invite link) in Cloudflare first.');
  const bn = await botName(env), old = await getJ(env, 'pinlink');
  const text = extra || '🔞 <b>Want the uncensored edits?</b>\nThe full versions live in our 18+ showcase. Tap below to join.\n\n🎬 Want your own? Make one with @' + bn;
  const r = await TG(env, 'sendMessage', { chat_id: env.SHOWCASE_SFW, text, parse_mode: 'HTML', disable_notification: true, reply_markup: { inline_keyboard: [[{ text: '🔞 Join the 18+ showcase', url: env.SHOWCASE_NSFW_LINK }], [{ text: '🎬 Make yours', url: `https://t.me/${bn}?start=sc` }]] } });
  if (!r.ok) return say(env, chat, 'Could not post: ' + esc(r.description || '') + ' (is the bot an admin of the public channel, allowed to post?)');
  const pin = await TG(env, 'pinChatMessage', { chat_id: env.SHOWCASE_SFW, message_id: r.result.message_id, disable_notification: true });
  if (old && old.id && old.chat === String(env.SHOWCASE_SFW)) { try { await TG(env, 'unpinChatMessage', { chat_id: env.SHOWCASE_SFW, message_id: old.id }); await TG(env, 'deleteMessage', { chat_id: env.SHOWCASE_SFW, message_id: old.id }); } catch (e) {} }
  await putJ(env, 'pinlink', { id: r.result.message_id, chat: String(env.SHOWCASE_SFW) });
  return say(env, chat, pin.ok ? '📌 Posted and pinned in your public channel (silently).' + (old ? ' The old one was removed.' : '') : '📌 Posted, but I could not pin it: ' + esc(pin.description || '') + ' (give the bot the "Edit messages of others"/pin right in the channel).');
}
// ---- post an already-made video: you send it with the caption "post …", or reply /post to it
async function offerPost(env, m, where, caption) {
  if (!scOn(env)) { await TG(env, 'sendMessage', Object.assign({ text: 'Set SHOWCASE_SFW and/or SHOWCASE_NSFW in Cloudflare first.' }, where)); return true; }
  const v = m.video || m.animation || (m.document && /^video\//.test(m.document.mime_type || '') ? m.document : null); if (!v) return false;
  const key = 'p' + Math.random().toString(36).slice(2, 9);
  await putJ(env, 'post:' + key, { caption: caption || '' }, 7 * 86400);
  await TG(env, m.document && !m.video ? 'sendDocument' : 'sendVideo', Object.assign({ [m.document && !m.video ? 'document' : 'video']: v.file_id, caption: (caption ? caption + '\n\n' : '') + 'Post this to a showcase?', reply_markup: postKb(env, key) }, where));
  return true;
}
async function askPrice(env, o, where) {
  await env.ORDERS.put('ask:price', JSON.stringify({ id: o.id, where }), { expirationTtl: 1800 });
  return TG(env, 'sendMessage', Object.assign({ text: `💰 Send the price for #${o.id} in Stars (just the number, e.g. 800), or 0 to make it free.` }, where));
}
async function sendQuote(env, o, stars) {
  if (!stars) {   // 0 = on the house: no payment, straight to making it
    o.quote = 0; o.status = 'custom'; o.paid = 0; o.paidAt = Date.now(); await saveOrder(env, o);
    await say(env, o.chat, `🎁 Good news: your custom edit #${o.id} is on the house! It's being made now and will arrive here.`);
    return sayO(env, o, `🎁 #${o.id} is free for the customer. Make it in RhythmForge (✈ Orders → Open in editor), then Deliver. Or send the video in this topic and write /done.`);
  }
  o.quote = stars; o.status = 'quote'; await saveOrder(env, o);
  await say(env, o.chat, `💰 The price for your custom edit #${o.id}: <b>${stars}⭐</b>. Pay below and they start working on it.`);
  const r = await TG(env, 'sendInvoice', { chat_id: o.chat, title: 'Custom music video', description: (o.notes ? 'Custom edit: ' + o.notes : 'Custom edit #' + o.id).slice(0, 255), payload: 'c:' + o.id, currency: 'XTR', prices: [{ label: 'Custom edit #' + o.id, amount: stars }] });
  return sayO(env, o, r.ok ? `💰 Sent the customer a price of ${stars}⭐ for #${o.id}. You'll see it here when they pay.` : 'Could not send the invoice: ' + esc(r.description || ''));
}

async function ownerButton(env, q) {
  const [kind, id, n] = q.data.split(':'), o = await getJ(env, 'order:' + id), chat = q.message.chat.id;
  const reply = (t, x) => say(env, chat, t, Object.assign(q.message.message_thread_id ? { message_thread_id: q.message.message_thread_id } : {}, x || {}));
  if (!o) return reply('That order no longer exists.');
  if (kind === 'x') { // decline / undo one item
    const c = o.clips[Number(n)]; if (!c) return; c.declined = !c.declined; await saveOrder(env, o);
    if (q.data.endsWith(':k')) return TG(env, 'editMessageReplyMarkup', { chat_id: chat, message_id: q.message.message_id, reply_markup: reviewKb(o) });
    return TG(env, 'editMessageReplyMarkup', { chat_id: chat, message_id: q.message.message_id, reply_markup: { inline_keyboard: [[{ text: c.declined ? '↩️ Declined: tap to undo' : '❌ Decline', callback_data: `x:${o.id}:${n}` }]] } });
  }
  if (kind === 'n' || kind === 'b') return TG(env, 'editMessageReplyMarkup', { chat_id: chat, message_id: q.message.message_id, reply_markup: reviewKb(o, kind === 'n' ? 'deny' : 'block') });
  if (kind === 'N' || kind === 'B') {
    const refunded = await denyOrder(env, o, kind === 'B');
    await TG(env, 'editMessageReplyMarkup', { chat_id: chat, message_id: q.message.message_id, reply_markup: { inline_keyboard: [[{ text: kind === 'B' ? '🚫 Denied and blocked' : '⛔ Denied', callback_data: 'noop' }]] } });
    return reply(`#${o.id} ${kind === 'B' ? 'denied and the customer is blocked (/unblock ' + o.user.id + ' to undo)' : 'denied'}${refunded ? `, ${o.paid}⭐ refunded` : ''}.`);
  }
  if (kind === 'm') return askPrice(env, o, Object.assign({ chat_id: chat }, q.message.message_thread_id ? { message_thread_id: q.message.message_thread_id } : {}));
  if (kind === 'a') {
    if (o.status !== 'review') return reply(`#${o.id} is already ${o.status}.`);
    if (!o.clips.some(c => !c.declined)) return reply(`#${o.id}: everything is declined. Ask for replacements instead.`);
    return queueOrder(env, o);
  }
  if (kind === 'r') {
    const bad = o.clips.map((c, i) => c.declined ? i : -1).filter(i => i >= 0);
    if (!bad.length) return reply(`#${o.id}: nothing is declined. Tap ❌ on the items to replace first.`);
    o.status = 'replace'; o.need = bad.length; await saveOrder(env, o);
    await putJ(env, 'draft:' + o.chat, { id: o.id, chat: o.chat, step: 'replace', replaceFor: o.id }, 7 * 86400);
    await say(env, o.chat, `🔁 <b>${bad.length}</b> of your photos/videos for order #${o.id} need replacing (shown below). Please send ${bad.length} new one${bad.length === 1 ? '' : 's'}.`);
    for (const i of bad) { const c = o.clips[i]; try { await TG(env, c.kind === 'photo' ? 'sendPhoto' : 'sendVideo', { chat_id: o.chat, [c.kind === 'photo' ? 'photo' : 'video']: c.file_id, caption: '❌ please replace this one' }); } catch (e) {} }
    return reply(`#${o.id}: asked the customer for ${bad.length} replacement${bad.length === 1 ? '' : 's'}.`);
  }
  if (kind === 'd') { // result approved: send it to the customer
    if (!o.result) return reply(`#${o.id} has no finished video yet.`);
    const r = await TG(env, o.result.kind === 'video' ? 'sendVideo' : 'sendDocument', { chat_id: o.chat, [o.result.kind === 'video' ? 'video' : 'document']: o.result.file_id, caption: `🎬 Your video is ready! (order #${o.id})`, supports_streaming: true });
    if (!r.ok) return reply('Could not send it: ' + esc(r.description));
    o.status = 'done'; o.delivered = Date.now(); await saveOrder(env, o);
    await TG(env, 'editMessageReplyMarkup', { chat_id: chat, message_id: q.message.message_id, reply_markup: { inline_keyboard: [[{ text: '✅ Sent to the customer', callback_data: 'noop' }]] } });
    return onDelivered(env, o);
  }
  if (kind === 'o') { // redo with a new take
    o.status = 'queued'; o.seed = (o.seed || 1) + 7919; o.result = null; await saveOrder(env, o);
    await TG(env, 'editMessageReplyMarkup', { chat_id: chat, message_id: q.message.message_id, reply_markup: { inline_keyboard: [[{ text: '🔁 Back in the queue (new take)', callback_data: 'noop' }]] } });
    return say(env, o.chat, `🎬 Your video (#${o.id}) is getting a final polish, it'll be here soon.`);
  }
}

async function onUpdate(env, u) {
  if (u.channel_post) {   // post /id in a channel where the bot is admin: it tells you the channel's ID (for SHOWCASE_NSFW) and removes the post
    const cp = u.channel_post;
    if ((cp.text || '').trim().split('@')[0] === '/id') { await say(env, env.OWNER_ID, `🆔 <b>${esc(cp.chat.title || 'Channel')}</b>: <code>${cp.chat.id}</code>\nPaste it into SHOWCASE_SFW or SHOWCASE_NSFW in Cloudflare.`); try { await TG(env, 'deleteMessage', { chat_id: cp.chat.id, message_id: cp.message_id }); } catch (e) {} }
    return;
  }
  if (u.pre_checkout_query) { // Stars payment: confirm the order still exists and the amount is right
    const pq = u.pre_checkout_query, blocked = await env.ORDERS.get('block:' + pq.from.id);
    if (pq.invoice_payload.startsWith('c:')) {
      const o = await getJ(env, 'order:' + pq.invoice_payload.slice(2));
      const ok = !blocked && o && o.status === 'quote' && o.quote === pq.total_amount && String(o.user && o.user.id) === String(pq.from.id);
      return TG(env, 'answerPreCheckoutQuery', ok ? { pre_checkout_query_id: pq.id, ok: true } : { pre_checkout_query_id: pq.id, ok: false, error_message: 'This price is no longer valid. Ask for a new one by writing in this chat.' });
    }
    const d = await getJ(env, 'draft:' + pq.from.id);
    return TG(env, 'answerPreCheckoutQuery', !blocked && d && d.id === pq.invoice_payload && pq.total_amount === totalFor(env, d) ? { pre_checkout_query_id: u.pre_checkout_query.id, ok: true } : { pre_checkout_query_id: u.pre_checkout_query.id, ok: false, error_message: 'This order expired. Send /order to start again.' });
  }
  if (u.callback_query) {
    const q = u.callback_query; await TG(env, 'answerCallbackQuery', { callback_query_id: q.id });
    if (q.data === 'order') return startOrder(env, q.message.chat.id, q.from);
    if (/^[xardonNbBm]:/.test(q.data) && isOwner(env, q.from.id)) return ownerButton(env, q);
    if (q.data.startsWith('sc:') && isOwner(env, q.from.id)) { const [, w, id] = q.data.split(':'); return showcasePost(env, q, w, id); }
    if (q.data.startsWith('sh:')) { const [, mode, id] = q.data.split(':'); if (['name', 'anon', 'no'].includes(mode)) return shareAnswer(env, q, mode, id); return; }
    if (q.data.startsWith('stdel:') && isOwner(env, q.from.id)) {
      const st = await myStyles(env), n = Object.keys(st)[Number(q.data.slice(6))]; if (!n) return;
      delete st[n]; await putJ(env, 'styles', st);
      return TG(env, 'sendMessage', { chat_id: q.message.chat.id, text: `🗑 Deleted the style "${n}".` });
    }
    if (q.data === 'mine:redo' && isOwner(env, q.from.id)) {
      const last = await getJ(env, 'mine:last'), wh = Object.assign({ chat_id: q.message.chat.id }, q.message.message_thread_id ? { message_thread_id: q.message.message_thread_id } : {});
      if (!last) return TG(env, 'sendMessage', Object.assign({ text: 'Nothing to redo: the last edit is kept for 7 days.' }, wh));
      const cur = await getJ(env, 'mine'); if (cur && (cur.song || (cur.clips || []).length)) return TG(env, 'sendMessage', Object.assign({ text: 'You have another edit in progress. Send /newedit first, then tap Redo again.' }, wh));
      const back = Object.assign({}, last, { redoJob: last.job || null, where: wh }); delete back.job; delete back.sentAt;
      await putJ(env, 'mine', back, 7 * 86400);
      return TG(env, 'sendMessage', Object.assign({ parse_mode: 'HTML', text: back.redoJob ? `🔁 Ready to redo: ${esc(back.redoJob.preset || '')}${back.redoJob.look ? ' · look ' + esc(back.redoJob.look) : ''}. Open the Station → 🎬 My edit → <b>🔁 Redo (same settings)</b>.` : '🔁 The files are back. Open RhythmForge → 🎬 My edit → ✨ Open in editor or ⚡ Auto-generate.' }, wh));
    }
    if (q.data === 'mine:clear' && isOwner(env, q.from.id)) { await env.ORDERS.delete('mine'); return TG(env, 'editMessageText', { chat_id: q.message.chat.id, message_id: q.message.message_id, text: '🗑 Cleared. Step 1: send the song 🎵 to start another edit.' }); }
    if (await env.ORDERS.get('block:' + q.from.id)) return;
    if (q.data === 'custom') return startOrder(env, q.message.chat.id, q.from, true);
    if (q.data === 'agree:o' || q.data === 'agree:c') {
      const u = await userRec(env, q.from); u.agreed = Date.now(); await saveUser(env, u);
      try { await TG(env, 'editMessageReplyMarkup', { chat_id: q.message.chat.id, message_id: q.message.message_id, reply_markup: { inline_keyboard: [[{ text: '✅ Agreed', callback_data: 'noop' }]] } }); } catch (e) {}
      return startOrder(env, q.message.chat.id, q.from, q.data === 'agree:c');
    }
    if (q.data === 'daily' && creditsOn(env)) return claimDaily(env, q.message.chat.id, q.from);
    if (q.data === 'invite' && creditsOn(env)) return showInvite(env, q.message.chat.id, q.from);
    const cd = await getJ(env, 'draft:' + q.message.chat.id); if (!cd) return say(env, q.message.chat.id, 'That order expired. Send /order to start again.');
    if (q.data === 'done') return askPreset(env, cd);
    if (q.data.startsWith('p:')) { const L = await allPresets(env), i = Number(q.data.slice(2)); cd.preset = i < 0 ? L[Math.floor(Math.random() * L.length)] : L[i]; if (!cd.preset) return; return askShape(env, cd); }
    if (q.data.startsWith('s:') && SHAPES[q.data.slice(2)]) { cd.shape = q.data.slice(2); return askLook(env, cd); }
    if (q.data.startsWith('lk:') && cd.step === 'look') { const k = q.data.slice(3); cd.look = LOOKS[k] ? k : ''; return askAdv(env, cd); }
    if (q.data.startsWith('av:') && cd.step === 'adv') {
      const [, k, v] = q.data.split(':');
      if (k === 'go') return askLength(env, cd);
      if (k === 'open') return TG(env, 'sendMessage', { chat_id: cd.chat, text: '⚙️ Pick what you like, then tap Done. (● = selected)', reply_markup: advKb(cd) });
      if (ADV[k] && ADV[k][1].some(x => x[0] === v)) { cd.adv = cd.adv || {}; cd.adv[k] = v; await putJ(env, 'draft:' + cd.chat, cd, 86400); return TG(env, 'editMessageReplyMarkup', { chat_id: q.message.chat.id, message_id: q.message.message_id, reply_markup: advKb(cd) }); }
      return;
    }
    if (q.data === 'l:trial' && cd.step === 'length') {
      const u = await getJ(env, 'user:' + q.from.id); if (!cd.trial || (u && u.trialUsed)) return say(env, cd.chat, 'Your free trial was already used. Pick a length below.');
      const dur = Math.floor(cd.song.dur || 0); cd.seconds = dur ? Math.min(trialSecs(env), dur) : trialSecs(env); cd.free = true; cd.trialUse = true; return checkout(env, cd);
    }
    if (q.data.startsWith('l:f') && cd.step === 'length') { const n = Number(q.data.slice(3)), u = await getJ(env, 'user:' + q.from.id); if (!freeLens(env).includes(n)) return; if (!u || (u.credits || 0) < n) return say(env, cd.chat, `You need ${n} credits for a free ${n} s video.`); cd.seconds = n; cd.free = true; cd.creditsUsed = n; return checkout(env, cd); }
    if (q.data.startsWith('l:') && cd.step === 'length') { const sec = Number(q.data.slice(2)); if (!(sec >= 5 && sec <= maxSecs(env))) return; cd.seconds = sec; return prio(env) ? askSpeed(env, cd) : checkout(env, cd); }
    if (q.data.startsWith('k:') && cd.step === 'speed') { cd.priority = q.data === 'k:1'; return checkout(env, cd); }
    return;
  }
  const m = u.message; if (!m || !m.chat) return;
  const chat = m.chat.id, from = m.from || {}, t = (m.text || '').trim();
  if (!isOwner(env, from.id) && await env.ORDERS.get('block:' + from.id)) { if (t === '/start' || t === '/order') return say(env, chat, 'Sorry, you can\'t place orders here.'); return; }
  // waiting for a price you are typing (after 💰 Set price)
  if (isOwner(env, from.id) && t && !t.startsWith('/')) {
    const ask = JSON.parse(await env.ORDERS.get('ask:price') || 'null');
    let po = null, n = NaN, where = { chat_id: chat };
    if (m.message_thread_id) where.message_thread_id = m.message_thread_id;
    if (ask && String(ask.where.chat_id) === String(chat) && (!ask.where.message_thread_id || ask.where.message_thread_id === m.message_thread_id)) po = await getJ(env, 'order:' + ask.id);
    else if (m.message_thread_id && /^\s*\d[\d\s.,]*\s*(⭐|stars?)?\s*$/i.test(t)) {   // a bare number in the topic of a custom order still waiting for its price
      const oid = await env.ORDERS.get(`topic:${chat}:${m.message_thread_id}`), o = oid && await getJ(env, 'order:' + oid);
      if (o && o.custom && o.status === 'quote' && !o.quote) po = o;
    }
    if (po) {
      n = /^\s*\d[\d\s.,]*\s*(⭐|stars?)?\s*$/i.test(t) ? Number(t.replace(/[^\d]/g, '')) : NaN;
      if (!(n >= 0 && n <= 100000)) po = null;   // not a number: it's a normal message to the customer; the price question stays open
    }
    if (po) {
      await env.ORDERS.delete('ask:price');
      return sendQuote(env, po, n);
    }
  }
  if (m.chat.type !== 'private') {   // the orders group: only you, only /here and replies inside order topics
    // tidy up: remove the "changed the topic name / closed / reopened the topic" notices the bot causes (needs the admin right "Delete messages")
    if (m.forum_topic_edited || m.forum_topic_closed || m.forum_topic_reopened) { try { await TG(env, 'deleteMessage', { chat_id: chat, message_id: m.message_id }); } catch (e) {} return; }
    if (!isOwner(env, from.id)) return;
    const cmd = t.split(/[\s@]/)[0];
    if (cmd === '/here') {
      if (!m.chat.is_forum) return say(env, chat, 'Turn on <b>Topics</b> for this group first (group settings → Topics), then send /here again.');
      const me = await TG(env, 'getMe', {}), mem = await TG(env, 'getChatMember', { chat_id: chat, user_id: me.result && me.result.id });
      if (!mem.ok || mem.result.status !== 'administrator' || !mem.result.can_manage_topics) return say(env, chat, 'Make me an <b>admin</b> of this group with <b>Manage topics</b> allowed, then send /here again.');
      await env.ORDERS.put('hub', String(chat)); CFG.at = 0;
      return say(env, chat, '✅ Orders will open here from now on: one topic per order, named with its status (🔎 review, 🔁 replacements, ⏳ queued, 🎬 rendering, 👀 your OK, ✅ sent). Finished topics close by themselves.\n\nWrite in an order\'s topic and I pass it to that customer; their replies come back to the topic. /here_off goes back to your private chat.');
    }
    const tid = m.message_thread_id, toid = tid ? await env.ORDERS.get(`topic:${chat}:${tid}`) : null;
    if (toid && /^\/(price|deny|block|done)\b/.test(cmd)) return ownerCmd(env, cmd, t.split(/\s+/).slice(1), await getJ(env, 'order:' + toid), { chat_id: chat, message_thread_id: tid });
    if (cmd === '/unblock') return ownerCmd(env, cmd, t.split(/\s+/).slice(1), null, { chat_id: chat, message_thread_id: tid });
    if (cmd === '/help' || cmd === '/admin') return say(env, chat, ADMIN, m.message_thread_id ? { message_thread_id: m.message_thread_id } : {});
    if (cmd === '/pinlink') return pinLink(env, chat, t.slice(8).trim());
    if (cmd === '/post' && m.reply_to_message) {
      const wh = m.message_thread_id ? { chat_id: chat, message_thread_id: m.message_thread_id } : { chat_id: chat };
      const oid2 = m.message_thread_id ? await env.ORDERS.get(`topic:${chat}:${m.message_thread_id}`) : null, oo = oid2 && await getJ(env, 'order:' + oid2);
      if (oo) {
        if (!(oo.share === 'name' || oo.share === 'anon')) return TG(env, 'sendMessage', Object.assign({ text: `🙅 #${oo.id}: this customer hasn't agreed to sharing, so it can't be posted.` }, wh));
        const v = m.reply_to_message.video || m.reply_to_message.document; if (!v) return TG(env, 'sendMessage', Object.assign({ text: 'Reply /post to the video.' }, wh));
        return TG(env, m.reply_to_message.video ? 'sendVideo' : 'sendDocument', Object.assign({ [m.reply_to_message.video ? 'video' : 'document']: v.file_id, caption: `#${oo.id} (${oo.share === 'anon' ? 'anonymous' : 'with their name'}). Post it?`, reply_markup: postKb(env, oo.id) }, wh));
      }
      if (!(await offerPost(env, m.reply_to_message, wh, t.replace(/^\/post\S*\s*/, '')))) return TG(env, 'sendMessage', Object.assign({ text: 'Reply /post to a video.' }, wh));
      return;
    }
    const myT = await env.ORDERS.get('myedits:' + chat), here = m.message_thread_id ? { chat_id: chat, message_thread_id: m.message_thread_id } : { chat_id: chat };
    if (cmd === '/myedits') {
      if (!m.chat.is_forum) return say(env, chat, 'Turn on Topics for this group first.');
      let tid = Number(myT) || 0;
      if (!tid) { const r = await TG(env, 'createForumTopic', { chat_id: chat, name: '🎬 My edits' }); if (!r.ok) return say(env, chat, 'Could not make the topic: ' + esc(r.description || '') + ' (I need to be an admin with Manage topics).'); tid = r.result.message_thread_id; await env.ORDERS.put('myedits:' + chat, String(tid)); }
      return say(env, chat, '🎬 <b>My edits</b>\n<b>Step 1:</b> send the song 🎵\n<b>Step 2:</b> send your photos/videos; each gets a 👍 when saved\n<b>Step 3:</b> when all have a 👍, send /done\nThe finished edit comes back to this topic. /mine shows what\'s in it, /newedit starts over.', { message_thread_id: tid });
    }
    if (myT && String(m.message_thread_id) === myT) {
      if (cmd === '/mine') return mineStatus(env, here);
      if (cmd === '/done') return mineDone(env, here);
      if (cmd === '/redo') return onUpdate(env, { callback_query: { id: '0', data: 'mine:redo', from, message: { chat: m.chat, message_id: m.message_id, message_thread_id: m.message_thread_id } } });
      if (cmd === '/newedit') { await env.ORDERS.delete('mine'); return say(env, chat, '🗑 Cleared. Send a new song and files to start another edit.', { message_thread_id: m.message_thread_id }); }
      if (!t.startsWith('/')) await takeMine(env, m, here);
      return;
    }
    if (cmd === '/here_off') { await env.ORDERS.delete('hub'); CFG.at = 0; return say(env, chat, 'Orders go to your private chat again.'); }
    if (m.message_thread_id && !t.startsWith('/') && !m.forum_topic_created && !m.forum_topic_edited && !m.forum_topic_closed && !m.forum_topic_reopened) {
      const oid = await env.ORDERS.get(`topic:${chat}:${m.message_thread_id}`), o = oid && await getJ(env, 'order:' + oid);
      if (!o) return;
      const r = await TG(env, 'copyMessage', { chat_id: o.chat, from_chat_id: chat, message_id: m.message_id });
      if (!r.ok) return say(env, chat, 'Could not pass that on: ' + esc(r.description || ''), { message_thread_id: m.message_thread_id });
      try { await TG(env, 'setMessageReaction', { chat_id: chat, message_id: m.message_id, reaction: [{ type: 'emoji', emoji: '👍' }] }); } catch (e) {}
    }
    return;
  }

  if (m.successful_payment && m.successful_payment.invoice_payload.startsWith('c:')) {
    const o = await getJ(env, 'order:' + m.successful_payment.invoice_payload.slice(2));
    if (o) { o.paid = m.successful_payment.total_amount; o.charge = m.successful_payment.telegram_payment_charge_id; o.status = 'custom'; o.paidAt = Date.now(); await saveOrder(env, o);
      await say(env, chat, `✅ Paid, thank you! Your custom edit #${o.id} is being made by hand. It will arrive here.`);
      return sayO(env, o, `✅ #${o.id} paid ${o.paid}⭐. Make it in RhythmForge (✈ Orders → Open in editor), then Deliver. Or send the video in this topic and write /done.`); }
  }
  if (m.successful_payment) {
    const d = await getJ(env, 'draft:' + chat);
    if (d && d.id === m.successful_payment.invoice_payload) { d.paid = m.successful_payment.total_amount; d.charge = m.successful_payment.telegram_payment_charge_id; await env.ORDERS.delete('draft:' + chat); return placeOrder(env, d); }
    return say(env, chat, 'Payment received, but I could not find the order. Write in this chat with this code: ' + esc(m.successful_payment.telegram_payment_charge_id));
  }
  if (t === '/start' || t.startsWith('/start ')) {
    const su = await onStart(env, from, t.split(' ')[1] || '');
    const extra = isOwner(env, from.id) ? '\n\n<b>You are the owner.</b> Menu button → RhythmForge → ✈ Orders → ▶ Auto-render queue. /orders lists the queue, /clearqueue removes unfinished orders, /station gives you a link to render from a computer without Telegram.' : '';
    const onl = await stationOn(env);
    const freeNow = trialOn(env) && !su.trialUsed && !isOwner(env, from.id);
    await syncDesc(env);
    if (freeNow) {
      const cap = `🎁 <b>NEW HERE? YOUR FIRST VIDEO IS FREE!</b>\n\n${trialSecs(env)} seconds, up to ${trialClips(env)} photos or videos, no payment.\n\n👇 Tap the button to start`;
      const kb = { reply_markup: { inline_keyboard: [[{ text: '🎁 Make my FREE video', callback_data: 'order' }]] } };
      const r = await TG(env, 'sendPhoto', Object.assign({ chat_id: chat, photo: promoImg(env), caption: cap, parse_mode: 'HTML' }, kb));
      if (!r || !r.ok) await say(env, chat, cap, kb);
    }
    return say(env, chat, `👋 Hi! I make music videos cut to the beat of your song.\n${onl ? '🟢 <b>Online</b>: new videos usually arrive within minutes.' : '🌙 <b>The bot is away right now.</b> You can still order: your video is made as soon as it is back.'}\n\n${HOW(env)}${freeNow ? `\n\n🎁 <b>Remember: your first video is free.</b>` : ''}${creditsOn(env) ? `\n\n🎁 Your credits: <b>${su.credits || 0}</b> · /daily to claim today's · /invite to earn more · /credits to check` : ''}${su.isNew ? `\n\nType /help any time to see all commands.` : ''}${extra}`, { reply_markup: { inline_keyboard: [[{ text: freeNow ? '🎁 Make my FREE video' : '🎬 Make my video', callback_data: 'order' }]].concat(customOn(env) ? [[{ text: '✨ Custom edit (made by hand)', callback_data: 'custom' }]] : []).concat(creditsOn(env) ? creditsKb(env).inline_keyboard : []).concat(scButtons(env)) } });
  }
  if (t === '/rules') return say(env, chat, TERMS.replace('By continuing you confirm that:', 'When you order you confirm that:'));
  if (t === '/help') { await say(env, chat, helpText(env)); if (isOwner(env, from.id)) await say(env, chat, ADMIN); return; }
  if (t === '/admin' && isOwner(env, from.id)) return say(env, chat, ADMIN);
  if (t === '/order') return startOrder(env, chat, from);
  if (creditsOn(env) && (t === '/daily' || t === '/credits' || t === '/invite')) return t === '/daily' ? claimDaily(env, chat, from) : t === '/invite' ? showInvite(env, chat, from) : showCredits(env, chat, from);
  if (t.startsWith('/give ') && isOwner(env, from.id)) {
    const [, id, n] = t.split(/\s+/), uid = (id || '').replace(/\D/g, ''), u = uid && ((await getJ(env, 'user:' + uid)) || { id: Number(uid), credits: 0, joined: Date.now(), invites: 0 });
    if (!u || !Number(n)) return say(env, chat, 'Use /give USER_ID NUMBER (the id is in the order topic name or /blocked). Negative numbers take credits away.');
    const b0 = u.credits || 0; u.credits = Math.max(0, b0 + Math.round(Number(n))); await putJ(env, 'user:' + u.id, u);
    if (Number(n) > 0) await say(env, u.id, `🎁 RhythmGen gave you ${Math.round(Number(n))} credit${Number(n) === 1 ? '' : 's'}! You have <b>${u.credits}</b> now.${milestone(env, b0, u.credits)}`);
    return say(env, chat, `${esc(u.name || u.id)} has ${u.credits} credits now.`);
  }
  if (t === '/custom' && customOn(env)) return startOrder(env, chat, from, true);
  if (t === '/status') {
    const mine = (await listOrders(env)).filter(o => String(o.chat) === String(chat)).slice(0, 5);
    const all = await listOrders(env), queue = all.filter(o => o.status === 'queued').sort(queueSort), waiting = mine.some(o => o.status === 'queued'), away = waiting && !(await stationOn(env));
    return say(env, chat, mine.length ? mine.map(o => `#${o.id}: ${o.status === 'done' ? '✅ delivered' : o.status === 'rendering' ? '🎬 rendering now' : o.status === 'failed' ? '⚠️ problem, it is being checked' : o.status === 'review' ? '🔎 RhythmGen is reviewing your media' : o.status === 'replace' ? `🔁 waiting for ${o.need} replacement${o.need === 1 ? '' : 's'} from you` : o.status === 'check' ? '🎬 finished, final check' : o.status === 'quote' ? (o.quote ? `💰 price ${o.quote}⭐, pay with the button I sent` : '💬 RhythmGen is looking at it and will send you a price') : o.status === 'custom' ? '🛠 being made by hand' : `⏳ #${queue.findIndex(x => x.id === o.id) + 1} in the queue`} (${esc(o.song.name)})`).join('\n') + (away ? '\n\n' + AWAY : '') : 'No orders yet. Send /order.');
  }
  if (isOwner(env, from.id) && /^\/(price|deny|block|unblock|done|blocked)\b/.test(t) && t !== '/done') {   // bare /done = your own edit is ready
    const a = t.split(/\s+/), cmd = a[0];
    if (cmd === '/blocked') { const r = await env.ORDERS.list({ prefix: 'block:' }), L = []; for (const k of r.keys) { const v = JSON.parse(await env.ORDERS.get(k.name) || '{}'); L.push(`${k.name.slice(6)} · ${esc(v.name || '')}`); } return say(env, chat, L.length ? '🚫 Blocked:\n' + L.join('\n') + '\n\n/unblock ID to undo.' : 'Nobody is blocked.'); }
    if (cmd === '/unblock') return ownerCmd(env, cmd, a.slice(1), null, { chat_id: chat });
    const o = a[1] ? await getJ(env, 'order:' + a[1].replace('#', '')) : null;
    if (!o) return say(env, chat, `Use it with an order number, e.g. ${cmd} abc123${cmd === '/price' ? ' 800' : ''} (or write it inside the order's topic in your orders group).`);
    return ownerCmd(env, cmd, a.slice(2), o, { chat_id: chat });
  }
  if (t === '/storage' && isOwner(env, from.id)) {
    const mg = env._store === 'D1' ? JSON.parse((await env.ORDERS.get('meta:migrated')) || 'null') : null;
    return say(env, chat, env._store === 'D1' ? `💾 Storage: <b>D1</b> ✅ (100,000 saves and 5 million reads a day on the free plan).${mg ? `\nMoved from KV on ${new Date(mg.at).toISOString().slice(0, 10)}: ${mg.items} items.` : ''}` : `💾 Storage: <b>KV</b> (1,000 saves a day on the free plan). Connect a D1 database for 100× more room: in wrangler.jsonc add a d1_databases entry with binding "DB".`);
  }
  if (t === '/styles' && isOwner(env, from.id)) {
    const st = await myStyles(env), ks = Object.keys(st);
    if (!ks.length) return say(env, chat, '⭐ No styles of your own yet. In RhythmForge, set things up how you like, then ✈ Orders → ⭐ Save as bot style.');
    return say(env, chat, '⭐ <b>Your styles</b> (customers see them in the style list):\n\n' + ks.map(n => `<b>${esc(n)}</b>: ${esc(st[n].d || '')}`).join('\n'), { reply_markup: { inline_keyboard: ks.map((n, i) => [{ text: '🗑 Delete ' + n, callback_data: 'stdel:' + i }]) } });
  }
  if (t === '/station' && isOwner(env, from.id)) {
    const link = await newStationLink(env);
    return say(env, chat, '🖥 <b>Your private Station link</b>\nOpen it in Chrome or Edge on your computer. Telegram can stay closed.\n\nTo open it in a different browser, copy this whole link (tap it to copy) and paste it there. Don\'t copy it from the address bar: the key is hidden there once the page opens.\n<code>' + esc(link) + '</code>\nTip: in Chrome, menu ⋮ → Cast, save and share → <b>Install page as app</b> to give it its own small window.\n\nDon\'t share this link: it can see and render your orders. Send /station again any time to make a new one (the old link stops working), or /station_off to switch it off.', { reply_markup: { inline_keyboard: [[{ text: '🖥 Open Station', url: link }]] } });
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

  const d = await getJ(env, 'draft:' + chat);
  if (!d) {   // not in the middle of an order: pass it to you, in the topic of their latest order
    if (isOwner(env, from.id)) {
      if (t === '/pinlink' || t.startsWith('/pinlink ')) return pinLink(env, chat, t.slice(8).trim());
      const capP = (m.caption || '').trim(); if (/^\/?post\b/i.test(capP) && await offerPost(env, m, { chat_id: chat }, capP.replace(/^\/?post\b\s*/i, ''))) return;
      if (/^\/post\b/.test(t) && m.reply_to_message) { if (!(await offerPost(env, m.reply_to_message, { chat_id: chat }, t.replace(/^\/post\b\s*/, '')))) await say(env, chat, 'Reply /post to a video.'); return; }
      if (t === '/mine') return mineStatus(env, { chat_id: chat });
      if (t === '/done') return mineDone(env, { chat_id: chat });
      if (t === '/redo') return onUpdate(env, { callback_query: { id: '0', data: 'mine:redo', from, message: { chat: m.chat, message_id: m.message_id } } }); if (t === '/newedit') { await env.ORDERS.delete('mine'); return say(env, chat, '🗑 Cleared. Send a new song and files to start another edit.'); } if (!t.startsWith('/')) await takeMine(env, m, { chat_id: chat }); return; }
    if (!env._hub || t.startsWith('/')) return;
    const o = (await listOrders(env)).filter(x => String(x.chat) === String(chat))[0];
    if (!o) return say(env, chat, 'Send /order to make a video, or /help for everything I can do.');
    const D = await dest(env, o);
    await TG(env, 'sendMessage', Object.assign({ text: `💬 ${esc(whoTxt(o))} wrote:`, parse_mode: 'HTML' }, D));
    const r = await TG(env, 'copyMessage', Object.assign({ from_chat_id: chat, message_id: m.message_id }, D));
    if (r.ok) try { await TG(env, 'setMessageReaction', { chat_id: chat, message_id: m.message_id, reaction: [{ type: 'emoji', emoji: '👍' }] }); } catch (e) {}
    return;
  }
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
    if (o.need > 0) { await saveOrder(env, o); if (!m.media_group_id) await say(env, chat, `Got it 👍 ${o.need} more to go.`); return; }
    const fresh = o.clips.map((c, j) => c.fresh ? j : -1).filter(j => j >= 0); o.clips.forEach(c => delete c.fresh);
    o.status = 'review'; await saveOrder(env, o); await env.ORDERS.delete('draft:' + chat);
    await say(env, chat, 'Thanks! RhythmGen will review the new ones.');
    await sayO(env, o, `🔁 #${o.id}: the replacement${fresh.length === 1 ? '' : 's'} arrived.`);
    return sendForReview(env, o, fresh);
  }
  if (d.step === 'notes') {
    const notes = (m.text || m.caption || '').trim();
    if (!notes) return say(env, chat, 'Please write what you want as a text message.');
    d.notes = notes.slice(0, 3500); d.status = 'quote'; d.created = Date.now(); delete d.step;
    await env.ORDERS.delete('draft:' + chat); await saveOrder(env, d);
    await say(env, chat, `✅ Custom edit request <b>#${d.id}</b> sent! RhythmGen will look at it and send you a price here. /status shows where it is.`);
    return sendForReview(env, d, d.clips.map((c, i) => i));
  }
  if (d.step === 'song') {
    const f = m.audio || m.voice || m.video || m.video_note || (m.document && /audio|video|octet/.test(m.document.mime_type || '') ? m.document : null);
    if (!f) return say(env, chat, 'Please send the song as an audio file (MP3, M4A, WAV…) or a video with the sound. /cancel to stop.\n\n💡 <b>Don\'t have the file?</b>\n• Forward the song from any Telegram chat or channel where you have it\n• Or send a video with the sound you want: I use its audio\n• Or tap 📎 → File to pick it from your phone');
    if (f.file_size > 20 * 1024 * 1024) return say(env, chat, 'That file is over 20 MB, which bots cannot download. Please send a smaller MP3.');
    d.song = { file_id: f.file_id, name: f.file_name || f.title || (m.video ? 'video.mp4' : 'song.mp3'), video: !!(m.video || m.video_note || /video/.test((m.document || {}).mime_type || '')), dur: f.duration || 0 };
    d.step = 'clips'; d.clips = []; await putJ(env, 'draft:' + chat, d, 86400);
    return say(env, chat, `✅ Got the song 🎵\n\n<b>Step 2:</b> send up to <b>${limitFor(env, d)}</b> photos or videos (you can select several at once).\nEach one gets a 👍 when it's saved. When <b>all</b> of them have a 👍, tap <b>Done</b> or send /done.`, { reply_markup: { inline_keyboard: [[{ text: '✅ Done', callback_data: 'done' }]] } });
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
    if (d.clips.length >= limitFor(env, d)) return;
    if (d.clips.some(c => (f.file_unique_id && c.uid === f.file_unique_id) || c.file_id === f.file_id)) { await react(env, chat, m.message_id); return; }   // the same file again: keep one
    d.clips.push({ file_id: f.file_id, uid: f.file_unique_id, kind, name: f.file_name || (kind === 'photo' ? 'photo.jpg' : 'clip.mp4') });
    await putJ(env, 'draft:' + chat, d, 86400);
    if (d.clips.length >= limitFor(env, d)) { await say(env, chat, `That's ${limitFor(env, d)}, the maximum.`); return askPreset(env, d); }
    const liked = await react(env, chat, m.message_id);
    if (!liked && d.clips.length > 1 && d.clips.length % 5 === 0) return say(env, chat, `✅ ${d.clips.length} saved so far. Send more, or tap Done.`, { reply_markup: { inline_keyboard: [[{ text: '✅ Done', callback_data: 'done' }]] } });
    if (d.clips.length === 1) return say(env, chat, `Saving your files… each one gets a 👍.\nSend more if you like (${limitFor(env, d)} max). When <b>every</b> file has a 👍, tap <b>Done</b> or send /done.`, { reply_markup: { inline_keyboard: [[{ text: '✅ Done', callback_data: 'done' }]] } });
    return;
  }
}

async function askPreset(env, d) {
  if (!d.clips || !d.clips.length) return say(env, d.chat, 'Send at least one photo or video first.');
  if (d.custom) { d.step = 'notes'; await putJ(env, 'draft:' + d.chat, d, 86400); return say(env, d.chat, `${d.clips.length} file${d.clips.length === 1 ? '' : 's'} ✔️ Now describe the edit you want in one message: style, mood, length, format (vertical/horizontal), anything special, links to examples…`); }
  d.step = 'preset'; await putJ(env, 'draft:' + d.chat, d, 86400);
  const L = await allPresets(env), rows = [], ST = await myStyles(env);
  for (let i = 0; i < L.length; i += 2) rows.push(L.slice(i, i + 2).map((n, j) => ({ text: (ST[n] ? '⭐ ' : '') + n, callback_data: 'p:' + (i + j) })));
  rows.push([{ text: '🎲 Surprise me', callback_data: 'p:-1' }]);
  const list = L.map(n => `<b>${ST[n] ? '⭐ ' : ''}${esc(n)}</b>: ${esc(DESC[n] || (ST[n] && ST[n].d) || 'a custom style')}`).join('\n');
  return say(env, d.chat, `${d.clips.length} clip${d.clips.length === 1 ? '' : 's'} ✔️ Now pick a style:\n\n${list}\n\n🎲 <b>Surprise me</b>: I pick one for you`, { reply_markup: { inline_keyboard: rows } });
}

async function askShape(env, d) {
  d.step = 'shape'; await putJ(env, 'draft:' + d.chat, d, 86400);
  return say(env, d.chat, `Style: <b>${esc(d.preset)}</b> ✔️ (${esc(await descOf(env, d.preset))})\nWhich format?`, { reply_markup: { inline_keyboard: [Object.keys(SHAPES).map(k => ({ text: SHAPES[k][1] + ' ' + SHAPES[k][0], callback_data: 's:' + k }))] } });
}

async function askLength(env, d) {
  d.step = 'length'; await putJ(env, 'draft:' + d.chat, d, 86400);
  const max = maxSecs(env), dur = Math.floor(d.song.dur || 0), fmt = x => x < 60 ? x + ' s' : (x % 60 ? (x / 60).toFixed(1) : x / 60) + ' min';
  const L = LENGTHS.filter(x => x <= max && (!dur || x < dur - 3)), opts = L.map(x => ({ sec: x, label: fmt(x) }));
  if (dur && dur <= max && !L.includes(dur)) opts.push({ sec: dur, label: 'Whole song (' + (dur < 60 ? dur + ' s' : Math.floor(dur / 60) + ':' + String(dur % 60).padStart(2, '0')) + ')' });
  if (!opts.length) opts.push({ sec: Math.min(max, dur || max), label: fmt(Math.min(max, dur || max)) });
  const rows = []; for (let i = 0; i < opts.length; i += 2) rows.push(opts.slice(i, i + 2).map(o => ({ text: o.label + (per30(env) ? ' · ' + priceFor(env, o.sec) + '⭐' : ''), callback_data: 'l:' + o.sec })));
  let note = '';
  if (creditsOn(env) && per30(env)) {
    const u = await getJ(env, 'user:' + d.user.id), c = (u && u.credits) || 0;
    const fr = freeLens(env).filter(x => x <= c && (!dur || x <= dur + 3)), fmt2 = x => x < 60 ? x + ' s' : (x % 60 ? (x / 60).toFixed(1) : x / 60) + ' min';
    const frow = fr.map(x => ({ text: `🎁 ${fmt2(x)} free · ${x} credits`, callback_data: 'l:f' + x })), fRows = [];
    for (let i = 0; i < frow.length; i += 2) fRows.push(frow.slice(i, i + 2));
    rows.unshift(...fRows);
    if (d.trial) { const ts = dur ? Math.min(trialSecs(env), dur) : trialSecs(env); rows.unshift([{ text: `🎁 ${ts} s · free trial`, callback_data: 'l:trial' }]); }
    const nx = freeLens(env).find(x => x > c);
    note = fr.length ? `\n🎁 You have ${c} credits: pick a free length above, or pay and keep saving${nx ? ` (${nx} credits = ${fmt2(nx)} free)` : ''}.` : `\n🎁 You have ${c} credit${c === 1 ? '' : 's'}; at ${FREE_SECS} you can get a ${FREE_SECS} s video for free (/daily, /invite).`;
  }
  return say(env, d.chat, `Format: <b>${SHAPES[d.shape][0]}</b> ✔️ How long should the video be?${per30(env) ? `\n(${per30(env)}⭐ for every 30 s)` : ''}\nThe best part of your song, with the drop in the middle, is used.${note}`, { reply_markup: { inline_keyboard: rows } });
}

async function askSpeed(env, d) {
  d.step = 'speed'; await putJ(env, 'draft:' + d.chat, d, 86400);
  const ahead = (await listOrders(env)).filter(o => o.status === 'queued' || o.status === 'rendering').length, base = priceFor(env, d.seconds);
  return say(env, d.chat, `Length: <b>${d.seconds} s</b> ✔️ ${ahead ? `There ${ahead === 1 ? 'is 1 order' : 'are ' + ahead + ' orders'} in the queue right now.` : 'The queue is empty right now.'}\nWant to skip the line?`, { reply_markup: { inline_keyboard: [[{ text: `Standard${base ? ' · ' + base + '⭐' : ''}`, callback_data: 'k:0' }], [{ text: `⚡ Skip the line · ${base + prio(env)}⭐`, callback_data: 'k:1' }]] } });
}

async function checkout(env, d) {
  d.step = 'pay';
  const price = totalFor(env, d);
  if (price <= 0) { await env.ORDERS.delete('draft:' + d.chat); return placeOrder(env, d); }
  await putJ(env, 'draft:' + d.chat, d, 86400);
  return TG(env, 'sendInvoice', { chat_id: d.chat, title: 'Music video', description: `${d.priority ? '⚡ ' : ''}${d.seconds || ''} s, ${d.preset}, ${SHAPES[d.shape || 'v'][0]}: "${d.song.name}" with ${d.clips.length} clips`.slice(0, 255), payload: d.id, currency: 'XTR', prices: [{ label: `Music video, ${d.seconds} s${d.priority ? ', skip the line' : ''}`, amount: price }] });
}

// the free-video banner: free.jpg next to the Mini App on GitHub Pages, or PROMO_IMAGE to use another picture
const promoImg = env => env.PROMO_IMAGE || String(env.APP_URL || '').split(/[?#]/)[0].replace(/[^/]*$/, '') + 'free.jpg';
// the text people see on the empty chat screen before they press Start ("What can this bot do?") and on the bot's profile; updated by itself when the trial or its length changes
async function syncDesc(env) {
  const free = trialOn(env);
  const desc = (free ? `🎁 YOUR FIRST VIDEO IS FREE!\n${trialSecs(env)} s · up to ${trialClips(env)} photos or videos · no payment\n\n` : '') + '🎬 Send a song and your photos or videos: I cut them into a music video synced to the beat.\n\n👇 Press START to make yours';
  const short = free ? `🎁 First video FREE · music videos cut to the beat of your song` : 'Music videos cut to the beat of your song';
  const key = await sha(desc + '|' + short);
  if (await env.ORDERS.get('meta:desc') === key) return;
  const a = await TG(env, 'setMyDescription', { description: desc.slice(0, 512) }), b = await TG(env, 'setMyShortDescription', { short_description: short.slice(0, 120) });
  if (a && a.ok && b && b.ok) await env.ORDERS.put('meta:desc', key);
}

const TERMS = `📋 <b>Before your first video</b>

By continuing you confirm that:
• You only send photos, videos and music you own or have permission to use
• Every person shown in your media is <b>18 or older</b> and agreed to be in it
• Nothing you send is illegal or shows someone without their consent

RhythmGen can decline any order. Breaking these rules gets you blocked.`;
async function startOrder(env, chat, from, custom) {
  if (custom && !customOn(env)) return;
  const u = await onStart(env, from, '');   // make sure every customer has a record (credits, invites)
  if (!u.agreed && !isOwner(env, from.id)) return say(env, chat, TERMS, { reply_markup: { inline_keyboard: [[{ text: '✅ I agree', callback_data: custom ? 'agree:c' : 'agree:o' }]] } });
  const trial = !custom && trialOn(env) && !u.trialUsed;
  await putJ(env, 'draft:' + chat, { id: newId(), chat, user: { id: from.id, first_name: from.first_name, username: from.username }, step: 'song', created: Date.now(), custom: !!custom, trial }, 86400);
  return say(env, chat, (custom ? '✨ <b>Custom edit</b>\n' : '') + (trial ? `🎁 <b>Your first video is free!</b> ${trialSecs(env)} s with up to ${limitFor(env, { trial: true })} photos or videos.\n\n` : '') + '<b>Step 1:</b> 🎵 send me the song as an audio file (MP3 is best, max 20 MB). Photos and videos come next. /cancel to stop.\n\n💡 <b>Don\'t have the file?</b>\n• Forward the song from any Telegram chat or channel where you have it\n• Or send a video with the sound you want: I use its audio\n• Or tap 📎 → File to pick it from your phone');
}

async function sendFile(env, chat, blob, name, caption, markup, thread) {
  const send = async asVideo => {
    const fd = new FormData();
    fd.append('chat_id', String(chat)); if (thread) fd.append('message_thread_id', String(thread)); if (caption) fd.append('caption', caption); if (markup) fd.append('reply_markup', JSON.stringify(markup));
    if (asVideo) { fd.append('video', blob, name); fd.append('supports_streaming', 'true'); } else fd.append('document', blob, name);
    return (await fetch(`https://api.telegram.org/bot${tok(env)}/${asVideo ? 'sendVideo' : 'sendDocument'}`, { method: 'POST', body: fd })).json();
  };
  if (/\.(mp4|mov)$/i.test(name)) { const r = await send(true); if (r.ok) return r; }   // MOV usually works as a video too; if not, it goes as a file
  return send(false);
}

// ---- Cloudflare's free daily storage limit: when it runs out, storage calls fail until 00:00 UTC. Telegram still works,
// so the bot says it is taking a break (and when it is back), refuses new payments, and refunds one that slipped through.
const isKvLimit = e => /KV|D1|limit|exceed|429|Too Many/i.test(String(e && (e.message || e)));
const untilReset = () => { const ms = (Math.floor(Date.now() / 86400000) + 1) * 86400000 - Date.now(), m = Math.ceil(ms / 60000); return (m >= 60 ? Math.floor(m / 60) + ' h ' : '') + (m % 60) + ' min'; };
const told = new Map(); let ownerTold = 0;
async function onOutage(env, u) {
  const back = untilReset(), msg = `😴 The bot is taking a short break and will be back in about <b>${back}</b>. Anything you send during the break can't be saved, so please send it again then.`;
  try {
    if (u.pre_checkout_query) return await TG(env, 'answerPreCheckoutQuery', { pre_checkout_query_id: u.pre_checkout_query.id, ok: false, error_message: `The bot is taking a short break. Please try again in about ${back}.` });
    const m = u.message || (u.callback_query && u.callback_query.message), from = (u.message && u.message.from) || (u.callback_query && u.callback_query.from) || {};
    if (u.message && u.message.successful_payment) {   // paid just as the limit hit: give the Stars back right away
      const sp = u.message.successful_payment, r = await TG(env, 'refundStarPayment', { user_id: from.id, telegram_payment_charge_id: sp.telegram_payment_charge_id });
      await say(env, u.message.chat.id, r.ok ? `😴 The bot is taking a short break, so your ${sp.total_amount}⭐ were refunded. Please order again in about <b>${back}</b>.` : msg);
      await say(env, env.OWNER_ID, `⚠️ A payment of ${sp.total_amount}⭐ arrived during the storage break and was ${r.ok ? 'refunded' : 'NOT refunded (' + esc(r.description || '') + '); charge ' + esc(sp.telegram_payment_charge_id)}.`);
      return;
    }
    if (Date.now() - ownerTold > 3 * 3600000) { ownerTold = Date.now(); await say(env, env.OWNER_ID, `⚠️ Cloudflare's free daily storage limit is used up. Until it resets in ${back} (00:00 UTC) the bot can't save or read orders: customers are told it's on a break and payments are refused. ${env._store === 'KV' ? 'Connecting D1 (see /storage) gives 100× more room; the' : 'The'} $5/month Workers Paid plan removes this limit.`); }
    if (m && m.chat && m.chat.type === 'private' && !isOwner(env, from.id) && Date.now() - (told.get(m.chat.id) || 0) > 1800000) { told.set(m.chat.id, Date.now()); await say(env, m.chat.id, msg); }
  } catch (e) {}
}

// ---- Storage: Cloudflare D1 (binding DB) when it is connected, otherwise KV (binding ORDERS) ----
// D1's free plan allows 100,000 saves and 5 million reads a day (KV: 1,000 saves). The bot talks to both through the same
// get/put/delete/list calls. Within one request, reads are remembered and saves are sent together at the end, which
// keeps each request well under D1's 50 queries. The first time D1 is connected, everything in KV is copied over.
let D1READY = false, MIGRATED = false;
function d1Store(db) {
  const cache = new Map(), pending = new Map(), now = () => Math.floor(Date.now() / 1000);
  const S = {
    async get(k) {
      if (pending.has(k)) { const p = pending.get(k); return p === null ? null : p.v; }
      if (cache.has(k)) return cache.get(k);
      const r = await db.prepare('SELECT v, exp FROM kv WHERE k = ?1').bind(k).first();
      const v = r && (!r.exp || r.exp > now()) ? r.v : null; cache.set(k, v); return v;
    },
    async getMany(keys) {   // one query for many keys
      const out = new Map(), need = [];
      for (const k of keys) { if (pending.has(k)) { const p = pending.get(k); out.set(k, p === null ? null : p.v); } else if (cache.has(k)) out.set(k, cache.get(k)); else need.push(k); }
      for (let i = 0; i < need.length; i += 90) {
        const part = need.slice(i, i + 90), r = await db.prepare(`SELECT k, v, exp FROM kv WHERE k IN (${part.map((_, j) => '?' + (j + 1)).join(',')})`).bind(...part).all();
        const got = new Map((r.results || []).map(x => [x.k, x.exp && x.exp <= now() ? null : x.v]));
        for (const k of part) { const v = got.has(k) ? got.get(k) : null; cache.set(k, v); out.set(k, v); }
      }
      return out;
    },
    async put(k, v, o) { const ttl = o && o.expirationTtl; pending.set(k, { v: String(v), exp: ttl ? now() + ttl : null }); cache.set(k, String(v)); },
    async delete(k) { pending.set(k, null); cache.set(k, null); },
    async list(o) {
      const pre = (o && o.prefix) || '', r = await db.prepare('SELECT k FROM kv WHERE k >= ?1 AND k < ?2 AND (exp IS NULL OR exp > ?3) ORDER BY k LIMIT 1000').bind(pre, pre + '\uffff', now()).all();
      const names = new Set((r.results || []).map(x => x.k));
      for (const [k, p] of pending) { if (!k.startsWith(pre)) continue; if (p === null) names.delete(k); else names.add(k); }
      return { keys: [...names].sort().map(name => ({ name })), list_complete: true };
    },
    async flush() {
      if (!pending.size) return;
      const st = [];
      for (const [k, p] of pending) st.push(p === null ? db.prepare('DELETE FROM kv WHERE k = ?1').bind(k) : db.prepare('INSERT INTO kv (k, v, exp) VALUES (?1, ?2, ?3) ON CONFLICT(k) DO UPDATE SET v = excluded.v, exp = excluded.exp').bind(k, p.v, p.exp));
      pending.clear();
      for (let i = 0; i < st.length; i += 50) await db.batch(st.slice(i, i + 50));
    },
    kind: 'D1'
  };
  return S;
}
function kvStore(kv) {   // the old KV, with the same extras
  return { get: k => kv.get(k), put: (k, v, o) => kv.put(k, v, o), delete: k => kv.delete(k), list: o => kv.list(o),
    async getMany(keys) { const out = new Map(); for (const k of keys) out.set(k, await kv.get(k)); return out; }, async flush() {}, kind: 'KV' };
}
async function openStore(env) {
  if (!env.DB) return env.ORDERS ? kvStore(env.ORDERS) : null;
  if (!D1READY) { await env.DB.prepare('CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT, exp INTEGER)').run(); D1READY = true; }
  const st = d1Store(env.DB);
  if (!MOVED_CHECKED) { MOVED_CHECKED = true; MIGRATED = !!(await st.get('meta:migrated')); }
  if (!MIGRATED && env.ORDERS) await migrate(env, st);
  return st;
}
let MOVED_CHECKED = false;
async function migrate(env, st) {   // copy everything from KV into D1, once
  // several copies of the bot can start at the same moment: only the one that claims the move does it (and messages you)
  if (await st.get('meta:migrated')) { MIGRATED = true; return; }
  const claim = await env.DB.prepare("INSERT INTO kv (k, v, exp) VALUES ('meta:migrating', ?1, NULL) ON CONFLICT(k) DO NOTHING").bind(String(Date.now())).run();
  if (!claim || !claim.meta || !claim.meta.changes) { MIGRATED = true; return; }
  const kv = env.ORDERS, now = Math.floor(Date.now() / 1000); let n = 0, cursor, rows = [];
  do {
    const r = await kv.list({ cursor }); cursor = r.list_complete ? null : r.cursor;
    for (const key of r.keys) { const v = await kv.get(key.name); if (v === null) continue; rows.push([key.name, v, key.expiration && key.expiration > now ? key.expiration : null]); }
  } while (cursor);
  for (let i = 0; i < rows.length; i += 50) await env.DB.batch(rows.slice(i, i + 50).map(([k, v, e]) => env.DB.prepare('INSERT INTO kv (k, v, exp) VALUES (?1, ?2, ?3) ON CONFLICT(k) DO NOTHING').bind(k, v, e)));
  n = rows.length;
  await st.put('meta:migrated', JSON.stringify({ at: Date.now(), items: n })); await st.flush();
  MIGRATED = true;
  try { await TG(env, 'sendMessage', { chat_id: env.OWNER_ID, parse_mode: 'HTML', text: `✅ <b>Storage moved to D1.</b> ${n} saved item${n === 1 ? '' : 's'} (orders, customers, credits, settings) were copied over. The daily limit is now 100,000 saves instead of 1,000. Nothing else to do.` }); } catch (e) {}
}

export default {
  async fetch(req, env) {
    let st = null;
    try { st = await openStore(env); if (st) env = Object.assign({}, env, { ORDERS: st, _store: st.kind }); return await handle(req, env); }
    catch (e) {
      if (isKvLimit(e)) return text(req, `Cloudflare's free daily storage limit is used up. The bot is paused until 00:00 UTC (about ${untilReset()}).`, 503);
      return text(req, 'Error: ' + (e && e.message || e), 500);
    }
    finally { if (st) try { await st.flush(); } catch (e) { console.log('save failed', e && e.message); } }
  }
};

async function handle(req, env) {
  {
    const url = new URL(req.url), path = url.pathname; ORIGIN = url.origin;
    if (env.ORDERS) { if (Date.now() - CFG.at > 30000) { try { const [md, hb] = await Promise.all([env.ORDERS.get('mode'), env.ORDERS.get('hub')]); CFG = { at: Date.now(), pc: md === 'pc', hub: hb || '' }; } catch (e) {} } env = Object.assign({}, env, { _pc: CFG.pc, _hub: CFG.hub }); }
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
      const a = await TG(env, 'setWebhook', { url: url.origin + '/tg', secret_token: sec, allowed_updates: ['message', 'callback_query', 'pre_checkout_query', 'channel_post'], max_connections: 1 });   // one at a time: album photos never overwrite each other
      await env.ORDERS.delete('meta:desc'); await syncDesc(env);
      const b = await TG(env, 'setChatMenuButton', { chat_id: Number(env.OWNER_ID), menu_button: { type: 'web_app', text: 'RhythmForge', web_app: { url: app } } });
      const c = await TG(env, 'setMyCommands', { commands: [{ command: 'order', description: 'Order a music video' }, { command: 'custom', description: 'Custom edit, made by hand' }, { command: 'daily', description: 'Claim your free daily credit' }, { command: 'invite', description: 'Invite friends, get credits' }, { command: 'credits', description: 'My credits' }, { command: 'status', description: 'My orders' }, { command: 'cancel', description: 'Cancel' }, { command: 'rules', description: 'What you can send' }, { command: 'help', description: 'All commands' }] });
      try { await TG(env, 'setMyCommands', { scope: { type: 'chat', chat_id: Number(env.OWNER_ID) }, commands: [{ command: 'admin', description: 'All your commands' }, { command: 'help', description: 'Customer commands + yours' }, { command: 'orders', description: 'Open orders' }, { command: 'station', description: 'Private link to render from a computer' }, { command: 'clearqueue', description: 'Remove all unfinished orders' }, { command: 'here', description: '(in a group) open a topic per order there' }, { command: 'blocked', description: 'Blocked customers' }, { command: 'pinlink', description: 'Pin the 18+ link in your public channel' }, { command: 'styles', description: 'Your own styles' }, { command: 'give', description: 'Give credits: /give USER_ID N' }, { command: 'mine', description: 'Your own edit: what is in it' }, { command: 'newedit', description: 'Your own edit: start over' }, { command: 'order', description: 'Test an order' }, { command: 'status', description: 'Order status' }] }); } catch (e) {}
      if (a.error_code === 401) return text(req, 'Telegram says the BOT_TOKEN is wrong (401 Unauthorized). Get it again: @BotFather → /mybots → your bot → API Token, copy it, set BOT_TOKEN again (Secret, Settings → Variables and Secrets), Deploy, retry. The token looks like 1234567890:AA… (' + tok(env).length + ' characters saved now; a real one is about 46).', 400);
      if (b.error_code === 400 && /chat not found/i.test(b.description || '')) return text(req, 'Webhook is set, but Telegram does not know OWNER_ID ' + env.OWNER_ID + ' yet: open your bot in Telegram, press Start, then open this link again.', 400);
      return text(req, (a.ok && b.ok && c.ok) ? '✅ Done. Open your bot in Telegram: the menu button opens RhythmForge.' : 'Something failed: ' + JSON.stringify({ webhook: a, menu: b, commands: c }));
    }

    if (path === '/tg' && req.method === 'POST') {
      const secret = (await crypto.subtle.digest('SHA-256', new TextEncoder().encode(tok(env) + String(env.SETUP_KEY).trim())));
      const sec = [...new Uint8Array(secret)].slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');
      if (req.headers.get('X-Telegram-Bot-Api-Secret-Token') !== sec) return new Response('no', { status: 403 });
      let upd = null;
      try { upd = await req.json(); await onUpdate(env, upd); } catch (e) { console.log('update error', e && e.stack); if (upd && isKvLimit(e)) await onOutage(env, upd); }
      return new Response('ok');
    }

    if (path.startsWith('/api/')) {
      let user = await checkInit(env, req.headers.get('X-Init-Data'));
      const sk = req.headers.get('X-Station-Key');
      if (!user && sk) { const h = await env.ORDERS.get('station'); if (h && h === await sha(sk)) user = { id: Number(env.OWNER_ID), first_name: 'Station' }; else return text(req, 'This Station link is no longer valid. Send /station to the bot for a new one.', 401); }
      if (!user) return text(req, 'Open RhythmForge from the bot again (sign-in expired).', 401);
      const owner = isOwner(env, user.id);
      if (path === '/api/me') return json(req, { owner, name: user.first_name, bot: owner ? await botName(env) : '' });
      if (!owner) return text(req, 'Only the owner can do this.', 403);
      if (path === '/api/orders') return json(req, { orders: (await listOrders(env)).slice(0, 50).map(o => withMark(env, o)), maxSeconds: maxSecs(env), mine: await getJ(env, 'mine') });
      if (path === '/api/ping') { const off = url.searchParams.get('on') === '0'; await putJ(env, 'station:seen', { at: Date.now(), off }); return json(req, { ok: true }); }   // the Station checks in every minute
      if (path === '/api/styles') return json(req, { styles: await myStyles(env) });
      if (path === '/api/styles/save' && req.method === 'POST') {
        const name = (url.searchParams.get('name') || '').replace(/[<>]/g, '').trim().slice(0, 40), desc = (url.searchParams.get('desc') || '').replace(/[<>]/g, '').trim().slice(0, 140);
        if (!name) return text(req, 'A name is needed.', 400);
        if (presets(env).includes(name) || ALL_PRESETS.includes(name)) return text(req, 'That name is taken by a built-in style.', 400);
        let settings; try { settings = JSON.parse(await req.text()); } catch (e) { return text(req, 'Bad settings.', 400); }
        const st = await myStyles(env); st[name] = { s: settings, d: desc, at: Date.now() }; await putJ(env, 'styles', st);
        return json(req, { ok: true, count: Object.keys(st).length });
      }
      if (path === '/api/styles/del') { const st = await myStyles(env); delete st[url.searchParams.get('name') || '']; await putJ(env, 'styles', st); return json(req, { ok: true }); }
      if (path === '/api/sections' && req.method === 'POST') {   // hand-set calm/medium/hard sections for one order (or your edit); [] = automatic again
        let L; try { L = JSON.parse(await req.text()); } catch (e) { return text(req, 'Bad sections.', 400); }
        L = (Array.isArray(L) ? L : []).filter(x => x && isFinite(x.t) && ['quiet', 'mid', 'high'].includes(x.level)).slice(0, 300).map(x => ({ t: Math.max(0, Math.round(x.t * 1000) / 1000), level: x.level }));
        const id = url.searchParams.get('order');
        if (id === 'mine') { const b = await getJ(env, 'mine'); if (!b) return text(req, 'No edit in progress.', 404); if (L.length) b.sections = L; else delete b.sections; await putJ(env, 'mine', b, 7 * 86400); return json(req, { ok: true }); }
        const o = await getJ(env, 'order:' + id); if (!o) return text(req, 'Order not found.', 404);
        if (L.length) o.sections = L; else delete o.sections; await saveOrder(env, o); return json(req, { ok: true, n: L.length });
      }
      if (path === '/api/mine/clear') { await env.ORDERS.delete('mine'); return json(req, { ok: true }); }
      if (path === '/api/queue') return json(req, { orders: (await listOrders(env)).filter(o => o.status === 'queued').sort(queueSort).map(o => Object.assign(withMark(env, o), { clips: o.clips.filter(c => !c.declined) })), maxSeconds: maxSecs(env) });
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
        const pc = url.searchParams.get('pc'); if (pc === '1') await env.ORDERS.put('mode', 'pc'); else if (pc === '0') await env.ORDERS.delete('mode'); CFG.at = 0;
        return json(req, { ok: true, pc: (await env.ORDERS.get('mode')) === 'pc', maxClips: pc === '1' ? Math.max(1, Math.min(100, Number(env.MAX_CLIPS_PC) || 50)) : pc === '0' ? Math.max(1, Math.min(100, Number(env.MAX_CLIPS) || 15)) : maxClips(env) });
      }
      if (path === '/api/note') { const no = url.searchParams.get('order') ? await getJ(env, 'order:' + url.searchParams.get('order')) : null; await sayO(env, no, esc(url.searchParams.get('msg') || '').slice(0, 900)); return json(req, { ok: true }); }
      if (path === '/api/file') { // any customer file by its Telegram file id (owner only)
        const f = await TG(env, 'getFile', { file_id: url.searchParams.get('id') }); if (!f.ok) return text(req, 'Telegram could not give the file: ' + (f.description || ''), 502);
        const r = await fetch(`https://api.telegram.org/file/bot${tok(env)}/${f.result.file_path}`);
        return new Response(r.body, { headers: cors(req, { 'Content-Type': r.headers.get('Content-Type') || 'application/octet-stream', 'Cache-Control': 'no-store', 'X-File-Name': encodeURIComponent(f.result.file_path.split('/').pop()) }) });
      }
      if (path === '/api/mark') {
        const o = await getJ(env, 'order:' + url.searchParams.get('order')); if (!o) return text(req, 'No such order.', 404);
        const st = url.searchParams.get('status');
        if (!['queued', 'rendering', 'failed'].includes(st)) return text(req, 'Bad status.', 400);
        o.status = st; o.note = (url.searchParams.get('msg') || '').slice(0, 300); if (st === 'rendering') o.renderStart = Date.now(); if (st === 'failed') o.failedAt = Date.now(); await saveOrder(env, o);
        if (st === 'rendering') await say(env, o.chat, `🎬 Making your video now (#${o.id})…`);
        if (st === 'failed') { await say(env, o.chat, `⚠️ Something went wrong with #${o.id}. It has been reported and will be sorted out.`); await sayO(env, o, `⚠️ #${o.id} failed: ${esc(o.note)}`); }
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
        if (url.searchParams.get('mine') === '1') {   // your own edit: back to where you sent the files, then forget their IDs
          const b = await getJ(env, 'mine'), w = (b && b.where) || { chat_id: env.OWNER_ID };
          let job = null; try { job = JSON.parse(url.searchParams.get('job') || 'null'); } catch (e) {}
          const kb = scOn(env) ? postKb(env, 'mine') : { inline_keyboard: [] }; kb.inline_keyboard.push([{ text: '🔁 Redo this edit', callback_data: 'mine:redo' }]);
          const r = await sendFile(env, w.chat_id, blob, name, '🎬 Your edit' + (b && b.song ? ': ' + b.song.name : '') + (scOn(env) ? '\nPost it to a showcase?' : ''), kb, w.message_thread_id);
          if (!r.ok) return text(req, 'Telegram refused it: ' + (r.description || ''), 502);
          if (b) await putJ(env, 'mine:last', Object.assign({}, b, { job: job && typeof job === 'object' ? job : null, sentAt: Date.now() }), 7 * 86400);
          await env.ORDERS.delete('mine'); return json(req, { ok: true });
        }
        let o = null;
        if (oid) { o = await getJ(env, 'order:' + oid); if (!o) return text(req, 'No such order.', 404); }
        if (!o) { const r0 = await sendFile(env, env.OWNER_ID, blob, name, ''); if (!r0.ok) return text(req, 'Telegram refused it: ' + (r0.description || ''), 502); return json(req, { ok: true }); }
        if (reviewResult(env) && !o.custom) { // you see it first
          const D = await dest(env, o), r1 = await sendFile(env, D.chat_id, blob, name, `#${o.id} finished (${esc(o.preset)}). Send it?`, { inline_keyboard: [[{ text: '✅ Send to customer', callback_data: `d:${o.id}` }, { text: '🔁 Redo (new take)', callback_data: `o:${o.id}` }]] }, D.message_thread_id);
          if (!r1.ok) return text(req, 'Telegram refused it: ' + (r1.description || ''), 502);
          const res = r1.result || {}, vid = res.video || res.animation, doc = res.document;
          o.result = { file_id: (vid || doc || {}).file_id, kind: vid ? 'video' : 'document' }; o.status = 'check'; o.renderedAt = Date.now(); await saveOrder(env, o);
          return json(req, { ok: true, review: true });
        }
        const r = await sendFile(env, o.chat, blob, name, `🎬 Your video is ready! (order #${o.id})`);
        if (!r.ok) return text(req, 'Telegram refused it: ' + (r.description || ''), 502);
        o.status = 'done'; o.delivered = o.renderedAt = Date.now(); await saveOrder(env, o);
        const res2 = r.result || {}, f2 = res2.video || res2.document;
        if (f2 && !o.result) { o.result = { file_id: f2.file_id, kind: res2.video ? 'video' : 'document' }; await saveOrder(env, o); }
        await onDelivered(env, o);
        if (f2) { try { await TG(env, res2.video ? 'sendVideo' : 'sendDocument', Object.assign({ [res2.video ? 'video' : 'document']: f2.file_id, caption: `✅ Delivered #${o.id}` }, await dest(env, o))); } catch (e) {} }
        return json(req, { ok: true });
      }
      return text(req, 'Unknown request.', 404);
    }
    return text(req, 'RhythmForge bot is running.');
  }
}
