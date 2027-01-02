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
//   MIN_PAID_SECONDS      shortest paid video (default 15 s, priced per second like the rest; 0 = 30 s minimum like before)
//   DEAL_PCT / DEAL_HOURS first-order deal offered right after someone's free video (default 40% off for 24 h; DEAL_PCT=0 = off)
//   QUICK=0               asks every question for the free video too (default: song + files, then one tap)
//   TIMEZONE              for the days and months in /money, e.g. America/New_York (default UTC)
//   UNLOCK_STARS          price to get a free video again without the watermark, per 30 s (default 99; 0 = off)
//   FOLLOWUP_REPORT=0     no note to you after each round of follow-ups
//   FOLLOWUPS=0           turns off the follow-up messages (free-video reminder, deal reminder, the one-question survey)
//   PRICE_STARS           price in Telegram Stars for every 30 s of video (200 → 30 s = 200⭐, 60 s = 400⭐; 0 = free, no payment step)
//   MAX_CLIPS             most photos/videos a customer can send (default 15)
//   PRIORITY_STARS        extra Stars to skip the line (0 = no such option)
//   FREE_TRIAL            1 (default) = once you charge (PRICE_STARS > 0), each new customer's first video is free; 0 = off
//   TRIAL_SECONDS         length of the free trial video (default 30)
//   PROMO_IMAGE           optional: link to the "first video is free" picture (default: free.jpg next to the Mini App)
//   INVITE_TRIAL_BONUS    extra free-trial seconds for someone who joins with a friend's link (default 15; 0 = off)
//   INVITE_FRIEND_CREDITS credits for them instead when there is no free trial (default 5)
//   INVITE_MILESTONES     bonus credits at invite counts, e.g. 3:8,10:25,25:60 (default); off = none
//   RECOMMEND_STYLE       style shown first as recommended (default Owner's Special; off = none) · RECOMMEND_SHAPE: h, v or q (default h)
//   STREAK_BONUS          bonus credits for claiming /daily 7 days in a row (default 3; 0 = no streaks); STREAK_DAYS changes the 7
//   INVITE_PAID           1 = invite credits only after the friend pays for a video with Stars (default: their first video of any kind)
//   TRIAL_CLIPS           most photos/videos in the free trial (default 10)
//   LOOKS                 1 (default) = customers can pick a colour look (LUT); 0 = off
//   ADVANCED              1 (default) = customers can open ⚙️ Advanced (effects / cutting pace / speed ramps); 0 = off
//   SHOWCASE_SFW          your public (suggestive) showcase channel: @channelname or its -100… ID (the bot must be an admin that can post)
//   SHOWCASE_SFW_LINK     link shown to customers (default: t.me/channelname)
//   SHOWCASE_NSFW         your 18+ showcase channel's -100… ID (post /id in the channel and the bot tells you the ID)
//   SHOWCASE_NSFW_LINK    its invite link, shown to customers
//   SHOWCASE_REWARD       credits a customer gets when their edit is featured (default 5; 0 = none)
//   LEVELS                1 (default) = levels and XP instead of credits; 0 = back to credits (everything below about credits is for that)
//   FREE_PER_DAY          free videos per person every 24 h with levels (default 3; one at a time)
//   XP_PACKS              XP:Stars packs in the shop (default 100:100,300:250; off = none)
//   CREDITS               1 (default) = free credits: 1 credit = 1 second of video, taken off the price at checkout; 0 = off
//   CREDIT_DAILY          credits a customer can claim once a day with /daily (default 1)
//   CREDIT_INVITE         credits for every new user who starts the bot with someone's invite link (default 2)
//   CUSTOM_IMAGE=0        hides 🎨 Custom image (or send /images off to the bot)
//   CUSTOM                1 (default) = customers can ask for a custom edit you make by hand and price yourself; 0 = off
// Orders group (optional): make a group, turn on Topics, add the bot as admin with "Manage topics", send /here in it.
//   Every order then gets its own topic; text you write in a topic goes to that customer and their replies come back.
//   MAX_CLIPS_PC          most photos/videos while you render in PC mode (default 50; short videos take fewer, see CLIPS_FOR)
//   MAX_SECONDS           longest video made (default 90; longer songs use the part around the drop)
//   PRESETS               optional: the styles customers can pick, comma separated (default: all)
//   REVIEW_MEDIA          1 (default) = you get every photo/video to approve or decline before it is queued; 0 = skip
//   REVIEW_RESULT         1 (default) = finished videos come to you first with Send / Redo buttons; 0 = straight to the customer
// Binding (Worker → Settings → Bindings): KV namespace bound as ORDERS

// ╔══════════════════════════════════════════════════════════════════════════════════════════════════════════╗
// ║  🎨 CUSTOM IMAGE: EVERY TEXT A CUSTOMER SEES. Edit freely.                                                ║
// ║  Easiest: send /imagetexts to the bot and change them there (no upload needed; those win over this list). ║
// ║  Here: change only the words between the ` ` marks. <b>bold</b> and <i>italic</i> work, not on buttons.    ║
// ║  {id} {desc} {n} {note} {text} are filled in by the bot; you can move them or leave them out.              ║
// ╚══════════════════════════════════════════════════════════════════════════════════════════════════════════╝
const IMG_TEXTS = {
  menu_button: { about: 'Button in the menu',
    en: `🎨 Custom image`,
    es: `🎨 Imagen personalizada`,
    ru: `🎨 Картинка на заказ`,
    pt: `🎨 Imagem personalizada` },
  rules: { about: '1. First message, with the rules',
    en: `🎨 <b>Custom image</b>\n\nSend us an image, tell us what you want, and we make it for you by hand.\n\n<b>Only send images of:</b>\n• yourself, or someone who agreed to it\n• drawn or AI characters\n\nEveryone must be <b>18 or older</b>. We turn down anything else.`,
    es: `🎨 <b>Imagen personalizada</b>\n\nEnvíanos una imagen, dinos qué quieres y te la hacemos a mano.\n\n<b>Envía solo imágenes de:</b>\n• ti, o de alguien que esté de acuerdo\n• personajes dibujados o hechos con IA\n\nTodos deben tener <b>18 años o más</b>. Rechazamos todo lo demás.`,
    ru: `🎨 <b>Картинка на заказ</b>\n\nПришлите изображение, опишите, что хотите, и мы сделаем это вручную.\n\n<b>Присылайте только изображения:</b>\n• свои или человека, который согласен\n• рисованных или созданных ИИ персонажей\n\nВсем должно быть <b>18 лет или больше</b>. Остальное мы отклоняем.`,
    pt: `🎨 <b>Imagem personalizada</b>\n\nEnvie uma imagem, diga o que você quer e nós fazemos à mão.\n\n<b>Envie só imagens de:</b>\n• você, ou de alguém que concordou\n• personagens desenhados ou feitos com IA\n\nTodos devem ter <b>18 anos ou mais</b>. Recusamos qualquer outra coisa.` },
  agree_button: { about: 'Button under the rules',
    en: `✅ I agree, start`, es: `✅ Acepto, empezar`, ru: `✅ Согласен, начать`, pt: `✅ Concordo, começar` },
  ask_image: { about: '2. Asks for the image',
    en: `🖼 Send us your image (up to {n}).`, es: `🖼 Envíanos tu imagen (hasta {n}).`, ru: `🖼 Пришлите изображение (до {n}).`, pt: `🖼 Envie sua imagem (até {n}).` },
  ask_description: { about: '3. Asks what they want',
    en: `✍️ Got it! Now <b>describe what you want</b> in one message. The more detail, the better.`,
    es: `✍️ ¡Listo! Ahora <b>describe lo que quieres</b> en un solo mensaje. Mientras más detalles, mejor.`,
    ru: `✍️ Получено! Теперь <b>опишите, что вы хотите</b>, одним сообщением. Чем подробнее, тем лучше.`,
    pt: `✍️ Recebemos! Agora <b>descreva o que você quer</b> em uma mensagem. Quanto mais detalhes, melhor.` },
  check: { about: '4. Shows the request before sending it',
    en: `👀 <b>Ready to send?</b>\n\n🖼 Images: {n}\n✍️ {desc}\n\nWant to change the description? Just write it again.`,
    es: `👀 <b>¿Lo envío?</b>\n\n🖼 Imágenes: {n}\n✍️ {desc}\n\n¿Quieres cambiar la descripción? Escríbela otra vez.`,
    ru: `👀 <b>Отправить?</b>\n\n🖼 Изображений: {n}\n✍️ {desc}\n\nХотите изменить описание? Просто напишите его ещё раз.`,
    pt: `👀 <b>Podemos enviar?</b>\n\n🖼 Imagens: {n}\n✍️ {desc}\n\nQuer mudar a descrição? É só escrever de novo.` },
  send_button: { about: 'Button: send the request', en: `✅ Send request`, es: `✅ Enviar pedido`, ru: `✅ Отправить`, pt: `✅ Enviar pedido` },
  cancel_button: { about: 'Button: cancel', en: `✖ Cancel`, es: `✖ Cancelar`, ru: `✖ Отмена`, pt: `✖ Cancelar` },
  sent: { about: '5. The request was sent to you',
    en: `📨 <b>Request #{id} sent!</b>\nOur team will look at it and send you the price and payment link here.`,
    es: `📨 <b>¡Pedido #{id} enviado!</b>\nNuestro equipo lo revisa y te envía aquí el precio y el enlace de pago.`,
    ru: `📨 <b>Заказ #{id} отправлен!</b>\nНаша команда посмотрит его и пришлёт сюда цену и ссылку для оплаты.`,
    pt: `📨 <b>Pedido #{id} enviado!</b>\nNossa equipe vai olhar e mandar aqui o preço e o link de pagamento.` },
  payment: { about: '6. Your payment link ({note} = what you wrote next to the link)',
    en: `💳 <b>Your custom image #{id} is approved!</b>\n{note}\n\n1️⃣ Tap <b>Pay</b>\n2️⃣ Take a screenshot of the screen you see after paying\n3️⃣ Tap <b>I paid</b> and send it here\n\n🔒 Cover any card or account numbers in the screenshot.`,
    es: `💳 <b>¡Tu imagen personalizada #{id} está aprobada!</b>\n{note}\n\n1️⃣ Toca <b>Pagar</b>\n2️⃣ Toma una captura de la pantalla que sale después de pagar\n3️⃣ Toca <b>Ya pagué</b> y envíala aquí\n\n🔒 Tapa cualquier número de tarjeta o cuenta en la captura.`,
    ru: `💳 <b>Ваша картинка #{id} одобрена!</b>\n{note}\n\n1️⃣ Нажмите <b>Оплатить</b>\n2️⃣ Сделайте скриншот экрана, который появится после оплаты\n3️⃣ Нажмите <b>Я оплатил(а)</b> и пришлите его сюда\n\n🔒 Закройте номера карт и счетов на скриншоте.`,
    pt: `💳 <b>Sua imagem personalizada #{id} foi aprovada!</b>\n{note}\n\n1️⃣ Toque em <b>Pagar</b>\n2️⃣ Tire um print da tela que aparece depois de pagar\n3️⃣ Toque em <b>Já paguei</b> e envie aqui\n\n🔒 Cubra números de cartão ou conta no print.` },
  pay_button: { about: 'Button: opens your payment link', en: `💳 Pay`, es: `💳 Pagar`, ru: `💳 Оплатить`, pt: `💳 Pagar` },
  paid_button: { about: 'Button: I paid', en: `📸 I paid`, es: `📸 Ya pagué`, ru: `📸 Я оплатил(а)`, pt: `📸 Já paguei` },
  ask_screenshot: { about: '7. Asks for the payment screenshot',
    en: `📸 Send the <b>screenshot</b> of the screen you got after paying.`,
    es: `📸 Envía la <b>captura</b> de la pantalla que te salió después de pagar.`,
    ru: `📸 Пришлите <b>скриншот</b> экрана, который появился после оплаты.`,
    pt: `📸 Envie o <b>print</b> da tela que apareceu depois de pagar.` },
  checking: { about: '8. Screenshot received',
    en: `🔎 Thanks! We're checking your payment and will write to you here.`,
    es: `🔎 ¡Gracias! Estamos revisando tu pago y te avisamos por aquí.`,
    ru: `🔎 Спасибо! Проверяем оплату и напишем вам здесь.`,
    pt: `🔎 Obrigado! Estamos conferindo seu pagamento e avisamos por aqui.` },
  accepted: { about: '9. You accepted the payment',
    en: `✅ <b>Payment confirmed, thank you!</b>\nYour image #{id} is being made. It will be <b>sent to you directly in a private message</b>, outside this bot.`,
    es: `✅ <b>¡Pago confirmado, gracias!</b>\nTu imagen #{id} se está haciendo. Se te <b>enviará directamente por mensaje privado</b>, fuera de este bot.`,
    ru: `✅ <b>Оплата подтверждена, спасибо!</b>\nВаша картинка #{id} в работе. Её <b>пришлют вам напрямую в личные сообщения</b>, вне этого бота.`,
    pt: `✅ <b>Pagamento confirmado, obrigado!</b>\nSua imagem #{id} está sendo feita. Ela será <b>enviada direto para você por mensagem privada</b>, fora deste bot.` },
  ask_contact: { about: '9b. Only for people with no @username: where to send it',
    en: `📬 You have no @username, so we may not be able to message you. Where should we send the image? Write a contact (or set a @username in Telegram and write it here).`,
    es: `📬 No tienes @usuario, así que quizá no podamos escribirte. ¿A dónde te enviamos la imagen? Escribe un contacto (o ponte un @usuario en Telegram y escríbelo aquí).`,
    ru: `📬 У вас нет @имени, и мы, возможно, не сможем вам написать. Куда прислать картинку? Напишите контакт (или создайте @имя в Telegram и пришлите его сюда).`,
    pt: `📬 Você não tem @usuário, então talvez a gente não consiga te escrever. Para onde enviamos a imagem? Escreva um contato (ou crie um @usuário no Telegram e escreva aqui).` },
  contact_ok: { about: '9c. Contact received', en: `👍 Got it, thanks!`, es: `👍 ¡Anotado, gracias!`, ru: `👍 Записано, спасибо!`, pt: `👍 Anotado, obrigado!` },
  not_received: { about: 'You could not find the payment',
    en: `⚠️ We couldn't find your payment for #{id}. If you paid, send a clearer screenshot that shows the amount and the date.`,
    es: `⚠️ No encontramos tu pago del pedido #{id}. Si pagaste, envía una captura más clara donde se vean el monto y la fecha.`,
    ru: `⚠️ Не удалось найти оплату заказа #{id}. Если вы оплатили, пришлите более чёткий скриншот с суммой и датой.`,
    pt: `⚠️ Não encontramos seu pagamento do pedido #{id}. Se você pagou, envie um print mais claro com o valor e a data.` },
  delivered: { about: '10. You tapped Delivered',
    en: `🎉 Your image #{id} was sent to you directly. Check your messages. Thank you!`,
    es: `🎉 Tu imagen #{id} ya se te envió directamente. Revisa tus mensajes. ¡Gracias!`,
    ru: `🎉 Ваша картинка #{id} отправлена вам напрямую. Проверьте сообщения. Спасибо!`,
    pt: `🎉 Sua imagem #{id} foi enviada direto para você. Confira suas mensagens. Obrigado!` },
  declined: { about: 'You declined the request',
    en: `🙏 Sorry, we can't make image request #{id}. You were not charged.`,
    es: `🙏 Lo sentimos, no podemos hacer el pedido de imagen #{id}. No se te cobró nada.`,
    ru: `🙏 К сожалению, мы не можем выполнить заказ картинки #{id}. Деньги не списаны.`,
    pt: `🙏 Desculpe, não podemos fazer o pedido de imagem #{id}. Nada foi cobrado.` },
  message: { about: 'A message you wrote to them',
    en: `💬 <b>About your image #{id}:</b>\n{text}`, es: `💬 <b>Sobre tu imagen #{id}:</b>\n{text}`, ru: `💬 <b>О вашей картинке #{id}:</b>\n{text}`, pt: `💬 <b>Sobre sua imagem #{id}:</b>\n{text}` },
  answer_button: { about: 'Button: answer you', en: `💬 Answer`, es: `💬 Responder`, ru: `💬 Ответить`, pt: `💬 Responder` },
  ask_answer: { about: 'After they tap Answer', en: `💬 Write your answer and we'll pass it on.`, es: `💬 Escribe tu respuesta y la pasamos.`, ru: `💬 Напишите ответ, и мы его передадим.`, pt: `💬 Escreva sua resposta e nós repassamos.` },
  answer_ok: { about: 'Their answer reached you', en: `👍 Sent.`, es: `👍 Enviado.`, ru: `👍 Отправлено.`, pt: `👍 Enviado.` },
  need_image: { about: 'They sent something that is not an image', en: `🖼 We need an image here (a photo or a picture file).`, es: `🖼 Aquí necesitamos una imagen (una foto o un archivo de imagen).`, ru: `🖼 Здесь нужно изображение (фото или файл с картинкой).`, pt: `🖼 Aqui precisamos de uma imagem (uma foto ou um arquivo de imagem).` },
  cancelled: { about: 'They cancelled', en: `✖ Cancelled. Nothing was sent.`, es: `✖ Cancelado. No se envió nada.`, ru: `✖ Отменено. Ничего не отправлено.`, pt: `✖ Cancelado. Nada foi enviado.` },
  too_many: { about: 'They already have several requests open', en: `⏳ You already have {n} image requests open. Please wait for those first.`, es: `⏳ Ya tienes {n} pedidos de imagen abiertos. Espera a que terminen primero.`, ru: `⏳ У вас уже {n} открытых заказа картинок. Сначала дождитесь их.`, pt: `⏳ Você já tem {n} pedidos de imagem abertos. Espere esses primeiro.` },
  closed: { about: 'Custom images are switched off (/images off)', en: `🎨 Custom images are closed right now. Please try again later.`, es: `🎨 Las imágenes personalizadas están cerradas por ahora. Intenta más tarde.`, ru: `🎨 Заказы картинок сейчас закрыты. Попробуйте позже.`, pt: `🎨 As imagens personalizadas estão fechadas agora. Tente mais tarde.` },
  gone: { about: 'An old button that no longer works', en: `That request is no longer open.`, es: `Ese pedido ya no está abierto.`, ru: `Этот заказ уже закрыт.`, pt: `Esse pedido não está mais aberto.` }
};
const IMG_MAX = 5, IMG_OPEN = 3;   // most images in one request · most open requests per person
// ═══════════════════════════════ end of the custom image texts ═══════════════════════════════

const tok = env => String(env.BOT_TOKEN || '').trim().replace(/^bot/i, '');   // copied tokens often carry a space or line break
const NO_WAIT = new Set(['setMessageReaction', 'deleteMessage', 'editForumTopic', 'closeForumTopic', 'reopenForumTopic', 'answerCallbackQuery', 'editMessageReplyMarkup']);
let REACT_PAUSE = 0;   // Telegram limits reactions: when it says "slow down", skip them for a minute
async function react(env, chat, mid) {
  if (Date.now() < REACT_PAUSE) return false;
  try { const r = await TG(env, 'setMessageReaction', { chat_id: chat, message_id: mid, reaction: [{ type: 'emoji', emoji: '👍' }] }); if (r.error_code === 429) { REACT_PAUSE = Date.now() + Math.max(30, (r.parameters && r.parameters.retry_after) || 60) * 1000; return false; } return !!r.ok; } catch (e) { return false; }
}
// ---- languages: customers see the bot in English, Spanish, Russian or Portuguese (from their Telegram language, or picked with /language).
// Anything else gets English. Only messages to customers' private chats are translated; your own messages, the orders group and channels stay in English.
// Each entry: [English, Español, Русский, Português]. {1} {2}… are the parts that change (numbers, names); {s} is an optional plural "s".
const LANGS = { en: '🇬🇧 English', es: '🇪🇸 Español', ru: '🇷🇺 Русский', pt: '🇧🇷 Português' };
const LANG_IX = { es: 1, ru: 2, pt: 3 };
const autoLang = code => { const c = String(code || '').toLowerCase().slice(0, 2); return LANG_IX[c] ? c : 'en'; };
const I18N = [
  // welcome, banner, language
  ['🎁 <b>NEW HERE? YOUR FIRST VIDEO IS FREE!</b>', '🎁 <b>¿ERES NUEVO? ¡TU PRIMER VIDEO ES GRATIS!</b>', '🎁 <b>ВПЕРВЫЕ ЗДЕСЬ? ПЕРВОЕ ВИДЕО — БЕСПЛАТНО!</b>', '🎁 <b>NOVO POR AQUI? SEU PRIMEIRO VÍDEO É GRÁTIS!</b>'],
  ['{1} seconds, up to {2} photos or videos, no payment.', '{1} segundos, hasta {2} fotos o videos, sin pagar nada.', '{1} секунд, до {2} фото или видео, без оплаты.', '{1} segundos, até {2} fotos ou vídeos, sem pagar nada.'],
  ['👇 Tap the button to start', '👇 Toca el botón para empezar', '👇 Нажмите кнопку, чтобы начать', '👇 Toque no botão para começar'],
  ['🎁 Make my FREE video', '🎁 Hacer mi video GRATIS', '🎁 Сделать БЕСПЛАТНОЕ видео', '🎁 Fazer meu vídeo GRÁTIS'],
  ['🎬 Make my video', '🎬 Hacer mi video', '🎬 Сделать видео', '🎬 Fazer meu vídeo'],
  ['✨ Custom edit (made by hand)', '✨ Edición personalizada (hecha a mano)', '✨ Индивидуальный монтаж (вручную)', '✨ Edição personalizada (feita à mão)'],
  ['👋 Hi! We make music videos cut to the beat of your song.', '👋 ¡Hola! Hacemos videos musicales cortados al ritmo de tu canción.', '👋 Привет! Мы делаем музыкальные видео, смонтированные в ритм вашей песни.', '👋 Oi! Fazemos videoclipes cortados no ritmo da sua música.'],
  ['🟢 <b>Online</b>: new videos usually arrive within minutes.', '🟢 <b>En línea</b>: los videos nuevos suelen llegar en minutos.', '🟢 <b>Онлайн</b>: новые видео обычно приходят за несколько минут.', '🟢 <b>Online</b>: os vídeos novos costumam chegar em minutos.'],
  ["🌙 <b>The bot is off right now.</b> It's still new, so we can't keep it running all day yet. You can still order: your video is made as soon as it's back on.", "🌙 <b>El bot está apagado ahora.</b> Todavía es nuevo, así que aún no podemos dejarlo encendido todo el día. Igual puedes pedir: tu video se hace en cuanto vuelva a encenderse.", "🌙 <b>Бот сейчас выключен.</b> Он ещё новый, поэтому пока не может работать весь день. Заказать всё равно можно: видео сделают, как только он снова включится.", "🌙 <b>O bot está desligado agora.</b> Ele ainda é novo, então por enquanto não dá para deixá-lo ligado o dia todo. Você ainda pode pedir: seu vídeo é feito assim que ele voltar."],
  ["🌙 <b>The bot is off right now.</b> It's still new, so we can't keep it running all day yet and it has to be turned off sometimes. Your order is saved, keeps its place in the queue, and gets made as soon as the bot is back on.", "🌙 <b>El bot está apagado ahora.</b> Todavía es nuevo, así que aún no podemos dejarlo encendido todo el día y a veces hay que apagarlo. Tu pedido está guardado, conserva su lugar en la fila y se hará en cuanto el bot vuelva a encenderse.", "🌙 <b>Бот сейчас выключен.</b> Он ещё новый, поэтому пока не может работать весь день, и иногда его приходится выключать. Ваш заказ сохранён, остаётся в очереди и будет сделан, как только бот снова включится.", "🌙 <b>O bot está desligado agora.</b> Ele ainda é novo, então por enquanto não dá para deixá-lo ligado o dia todo e às vezes precisa ser desligado. Seu pedido está salvo, mantém o lugar na fila e será feito assim que o bot voltar."],
  ["🌙 <b>Your video #{1} isn't made yet, because the bot had to be turned off for now.</b> It's still new, so we can't keep it running all day yet. Your order is saved and keeps its place. There's nothing you need to do: the video arrives here once the bot is back on.", "🌙 <b>Tu video #{1} aún no está hecho, porque tuvimos que apagar el bot por ahora.</b> Todavía es nuevo, así que aún no podemos dejarlo encendido todo el día. Tu pedido está guardado y conserva su lugar. No tienes que hacer nada: el video llegará aquí cuando el bot vuelva a encenderse.", "🌙 <b>Ваше видео #{1} ещё не готово: бота пришлось пока выключить.</b> Он ещё новый, поэтому пока не может работать весь день. Заказ сохранён и остаётся в очереди. Делать ничего не нужно: видео придёт сюда, когда бот снова включится.", "🌙 <b>Seu vídeo #{1} ainda não foi feito, porque tivemos que desligar o bot por enquanto.</b> Ele ainda é novo, então por enquanto não dá para deixá-lo ligado o dia todo. Seu pedido está salvo e mantém o lugar. Você não precisa fazer nada: o vídeo chega aqui quando o bot voltar."],
  ['🎁 <b>Remember: your first video is free.</b>', '🎁 <b>Recuerda: tu primer video es gratis.</b>', '🎁 <b>Напоминаем: первое видео бесплатно.</b>', '🎁 <b>Lembre-se: seu primeiro vídeo é grátis.</b>'],
  ['🎁 Your credits: <b>{1}</b> · /daily to claim today\'s · /invite to earn more · /credits to check', '🎁 Tus créditos: <b>{1}</b> · /daily para reclamar el de hoy · /invite para ganar más · /credits para ver', '🎁 Ваши кредиты: <b>{1}</b> · /daily — забрать сегодняшний · /invite — заработать больше · /credits — проверить', '🎁 Seus créditos: <b>{1}</b> · /daily para pegar o de hoje · /invite para ganhar mais · /credits para conferir'],
  ['Type /help any time to see all commands.', 'Escribe /help cuando quieras para ver todos los comandos.', 'Напишите /help, чтобы увидеть все команды.', 'Digite /help a qualquer momento para ver todos os comandos.'],
  ['🌐 Language', '🌐 Idioma', '🌐 Язык', '🌐 Idioma'],
  ['🌐 Choose your language:', '🌐 Elige tu idioma:', '🌐 Выберите язык:', '🌐 Escolha seu idioma:'],
  ['✅ Language: English', '✅ Idioma: Español', '✅ Язык: русский', '✅ Idioma: Português'],
  ['📺 Showcase', '📺 Galería', '📺 Витрина', '📺 Vitrine'],
  ['🔞 18+ showcase', '🔞 Galería +18', '🔞 Витрина 18+', '🔞 Vitrine +18'],
  // how it works
  ['<b>How it works</b>', '<b>Cómo funciona</b>', '<b>Как это работает</b>', '<b>Como funciona</b>'],
  ['1️⃣ Send your song: an MP3 (or a video; we use its sound)', '1️⃣ Envía tu canción: un MP3 (o un video; usamos su audio)', '1️⃣ Отправьте песню: MP3 (или видео — мы возьмём его звук)', '1️⃣ Envie sua música: um MP3 (ou um vídeo; usamos o som dele)'],
  ["2️⃣ Send your photos or videos (up to {1} for a 10 s video, up to {2} for a long one, max 20 MB each), then tap <b>Done</b>", "2️⃣ Envía tus fotos o videos (hasta {1} para un video de 10 s, hasta {2} para uno largo, máx. 20 MB cada uno) y toca <b>Listo</b>", "2️⃣ Отправьте фото или видео (до {1} для видео на 10 с, до {2} для длинного, до 20 МБ каждое), затем нажмите <b>Готово</b>", "2️⃣ Envie suas fotos ou vídeos (até {1} para um vídeo de 10 s, até {2} para um longo, máx. 20 MB cada) e toque em <b>Pronto</b>"],
  ["That's {1} files, plenty for a {2} s video.", "Ya son {1} archivos, de sobra para un video de {2} s.", "Это {1} файлов: для видео на {2} с более чем достаточно.", "São {1} arquivos, mais que suficiente para um vídeo de {2} s."],
  ["That's {1} files, the most for your free first video.", "Ya son {1} archivos, el máximo para tu primer video gratis.", "Это {1} файлов, максимум для первого бесплатного видео.", "São {1} arquivos, o máximo para seu primeiro vídeo grátis."],
  ["📁 Your free first video takes up to {1} files, and you sent {2}. What should we do?", "📁 Tu primer video gratis lleva hasta {1} archivos, y enviaste {2}. ¿Qué hacemos?", "📁 В первое бесплатное видео помещается до {1} файлов, а вы отправили {2}. Как поступить?", "📁 Seu primeiro vídeo grátis aceita até {1} arquivos, e você enviou {2}. O que fazemos?"],
  ["➕ I want a longer video with more files", "➕ Quiero un video más largo con más archivos", "➕ Хочу видео длиннее и больше файлов", "➕ Quero um vídeo mais longo com mais arquivos"],
  ["👍 You can send up to {1} files now ({2} saved). Videos longer than your free one are paid: {3}⭐ for every 30 s.", "👍 Ahora puedes enviar hasta {1} archivos ({2} guardados). Los videos más largos que el gratis se pagan: {3}⭐ por cada 30 s.", "👍 Теперь можно отправить до {1} файлов (сохранено: {2}). Видео длиннее бесплатного платные: {3}⭐ за каждые 30 с.", "👍 Agora você pode enviar até {1} arquivos ({2} salvos). Vídeos mais longos que o grátis são pagos: {3}⭐ a cada 30 s."],
  ["Send the ones that didn't fit, then tap <b>Done</b>.", "Envía los que no cupieron y toca <b>Listo</b>.", "Отправьте те, что не поместились, и нажмите <b>Готово</b>.", "Envie os que não couberam e toque em <b>Pronto</b>."],
  ["📁 A {1} s video has room for about {2} files, and you sent {3}. What should we do?", "📁 En un video de {1} s caben unos {2} archivos, y enviaste {3}. ¿Qué hacemos?", "📁 В видео на {1} с помещается около {2} файлов, а вы отправили {3}. Как поступить?", "📁 Um vídeo de {1} s comporta uns {2} arquivos, e você enviou {3}. O que fazemos?"],
  ["✅ Use the first {1}", "✅ Usar los primeros {1}", "✅ Взять первые {1}", "✅ Usar os primeiros {1}"],
  ["📸 Send other files", "📸 Enviar otros archivos", "📸 Отправить другие файлы", "📸 Enviar outros arquivos"],
  ["⏱ Pick a longer video", "⏱ Elegir un video más largo", "⏱ Выбрать видео длиннее", "⏱ Escolher um vídeo mais longo"],
  ['3️⃣ Pick a style, the format (vertical, horizontal or square) and how long it should be (up to {1} s)', '3️⃣ Elige un estilo, el formato (vertical, horizontal o cuadrado) y la duración (hasta {1} s)', '3️⃣ Выберите стиль, формат (вертикальный, горизонтальный или квадрат) и длительность (до {1} с)', '3️⃣ Escolha um estilo, o formato (vertical, horizontal ou quadrado) e a duração (até {1} s)'],
  ['4️⃣ Pay {1}⭐ for every 30 s and you get a place in the queue', '4️⃣ Paga {1}⭐ por cada 30 s y obtienes un lugar en la fila', '4️⃣ Оплатите {1}⭐ за каждые 30 с — и вы в очереди', '4️⃣ Pague {1}⭐ a cada 30 s e você ganha um lugar na fila'],
  ['4️⃣ Confirm and you get a place in the queue', '4️⃣ Confirma y obtienes un lugar en la fila', '4️⃣ Подтвердите — и вы в очереди', '4️⃣ Confirme e você ganha um lugar na fila'],
  ['5️⃣ Your beat-synced video arrives right here, always with the drop of your song in it', '5️⃣ Tu video sincronizado al ritmo llega aquí mismo, siempre con el drop de tu canción', '5️⃣ Готовое видео в ритм приходит прямо сюда — всегда с дропом вашей песни', '5️⃣ Seu vídeo sincronizado com a batida chega aqui mesmo, sempre com o drop da sua música'],
  ['🎁 <b>Free videos:</b> 1 credit = 1 second of a free video. From {1} credits you can get a free {2} s video, or keep saving for a longer one. Claim {3} every day with /daily and get {4} for every friend who joins with your link and buys a video (/invite).', '🎁 <b>Videos gratis:</b> 1 crédito = 1 segundo de video gratis. Desde {1} créditos puedes obtener un video gratis de {2} s, o seguir ahorrando para uno más largo. Reclama {3} cada día con /daily y gana {4} por cada amigo que entre con tu enlace y compre un video (/invite).', '🎁 <b>Бесплатные видео:</b> 1 кредит = 1 секунда бесплатного видео. С {1} кредитов можно получить бесплатное видео на {2} с или копить на более длинное. Забирайте {3} каждый день через /daily и получайте {4} за каждого друга, который придёт по вашей ссылке и купит видео (/invite).', '🎁 <b>Vídeos grátis:</b> 1 crédito = 1 segundo de vídeo grátis. A partir de {1} créditos você ganha um vídeo grátis de {2} s, ou continua juntando para um mais longo. Pegue {3} todo dia com /daily e ganhe {4} por cada amigo que entrar pelo seu link e comprar um vídeo (/invite).'],
  ['✨ <b>Want something special?</b> Choose Custom edit: send your song, media and notes, our team makes it by hand and tells you the price.', '✨ <b>¿Quieres algo especial?</b> Elige Edición personalizada: envía tu canción, tus archivos y notas; nuestro equipo la hace a mano y te dice el precio.', '✨ <b>Хотите что-то особенное?</b> Выберите индивидуальный монтаж: отправьте песню, медиа и пожелания — наша команда сделает его вручную и назовёт цену.', '✨ <b>Quer algo especial?</b> Escolha Edição personalizada: envie sua música, mídias e observações; o RhythmGen faz à mão e te diz o preço.'],
  // terms
  ['📋 <b>Before your first video</b>', '📋 <b>Antes de tu primer video</b>', '📋 <b>Перед первым видео</b>', '📋 <b>Antes do seu primeiro vídeo</b>'],
  ['By continuing you confirm that:', 'Al continuar confirmas que:', 'Продолжая, вы подтверждаете, что:', 'Ao continuar, você confirma que:'],
  ['When you order you confirm that:', 'Al hacer un pedido confirmas que:', 'Делая заказ, вы подтверждаете, что:', 'Ao fazer um pedido, você confirma que:'],
  ['• You only send photos, videos and music you own or have permission to use', '• Solo envías fotos, videos y música que son tuyos o que tienes permiso de usar', '• Вы отправляете только свои фото, видео и музыку или те, на которые у вас есть разрешение', '• Você só envia fotos, vídeos e músicas que são seus ou que tem permissão para usar'],
  ['• Every person shown in your media is <b>18 or older</b> and agreed to be in it', '• Toda persona que aparece en tus archivos tiene <b>18 años o más</b> y aceptó aparecer', '• Всем людям в ваших материалах <b>18 лет или больше</b>, и они согласились в них участвовать', '• Toda pessoa que aparece nas suas mídias tem <b>18 anos ou mais</b> e concordou em aparecer'],
  ['• Nothing you send is illegal or shows someone without their consent', '• Nada de lo que envías es ilegal ni muestra a alguien sin su consentimiento', '• Ничего из отправленного не нарушает закон и не показывает никого без согласия', '• Nada do que você envia é ilegal ou mostra alguém sem consentimento'],
  ['Our team can see the files you send, to check them and make your video.', 'Nuestro equipo puede ver los archivos que envías, para revisarlos y hacer tu video.', 'Наша команда видит присланные файлы: мы их проверяем и делаем видео.', 'Nossa equipe pode ver os arquivos que você envia, para verificá-los e fazer seu vídeo.'],
  ['We can decline any order. Breaking these rules gets you blocked.', 'Podemos rechazar cualquier pedido. Romper estas reglas causa un bloqueo.', 'Мы можем отклонить любой заказ. За нарушение правил — блокировка.', 'Podemos recusar qualquer pedido. Quebrar estas regras resulta em bloqueio.'],
  ['✅ I agree', '✅ Acepto', '✅ Согласен(на)', '✅ Concordo'],
  ['✅ Agreed', '✅ Aceptado', '✅ Принято', '✅ Aceito'],
  // starting an order
  ['✨ <b>Custom edit</b>', '✨ <b>Edición personalizada</b>', '✨ <b>Индивидуальный монтаж</b>', '✨ <b>Edição personalizada</b>'],
  ['🎁 <b>Your first video is free!</b> {1} s with up to {2} photos or videos.', '🎁 <b>¡Tu primer video es gratis!</b> {1} s con hasta {2} fotos o videos.', '🎁 <b>Первое видео бесплатно!</b> {1} с, до {2} фото или видео.', '🎁 <b>Seu primeiro vídeo é grátis!</b> {1} s com até {2} fotos ou vídeos.'],
  ['<b>Step 1:</b> 🎵 send us the song as an audio file (MP3 is best, max 20 MB). Photos and videos come next. /cancel to stop.', '<b>Paso 1:</b> 🎵 envíanos la canción como archivo de audio (MP3 es lo mejor, máx. 20 MB). Las fotos y videos van después. /cancel para salir.', '<b>Шаг 1:</b> 🎵 отправьте песню аудиофайлом (лучше MP3, до 20 МБ). Фото и видео — следующим шагом. /cancel — отмена.', '<b>Passo 1:</b> 🎵 nos envie a música como arquivo de áudio (MP3 é o melhor, máx. 20 MB). Fotos e vídeos vêm depois. /cancel para sair.'],
  ['💡 <b>Don\'t have the file?</b>', '💡 <b>¿No tienes el archivo?</b>', '💡 <b>Нет файла?</b>', '💡 <b>Não tem o arquivo?</b>'],
  ['• Forward the song from any Telegram chat or channel where you have it', '• Reenvía la canción desde cualquier chat o canal de Telegram donde la tengas', '• Перешлите песню из любого чата или канала Telegram, где она есть', '• Encaminhe a música de qualquer chat ou canal do Telegram onde você a tenha'],
  ['• Or send a video with the sound you want: we use its audio', '• O envía un video con el sonido que quieres: usamos su audio', '• Или отправьте видео с нужным звуком — мы возьмём его аудио', '• Ou envie um vídeo com o som que você quer: usamos o áudio dele'],
  ['• Or tap 📎 → File to pick it from your phone', '• O toca 📎 → Archivo para elegirla desde tu teléfono', '• Или нажмите 📎 → Файл, чтобы выбрать её в телефоне', '• Ou toque em 📎 → Arquivo para escolher no seu celular'],
  ['Please send the song as an audio file (MP3, M4A, WAV…) or a video with the sound. /cancel to stop.', 'Envía la canción como archivo de audio (MP3, M4A, WAV…) o un video con el sonido. /cancel para salir.', 'Отправьте песню аудиофайлом (MP3, M4A, WAV…) или видео со звуком. /cancel — отмена.', 'Envie a música como arquivo de áudio (MP3, M4A, WAV…) ou um vídeo com o som. /cancel para sair.'],
  ['That file is over 20 MB, which bots cannot download. Please send a smaller MP3.', 'Ese archivo pesa más de 20 MB y los bots no pueden descargarlo. Envía un MP3 más pequeño.', 'Файл больше 20 МБ — боты не могут его скачать. Отправьте MP3 поменьше.', 'Esse arquivo tem mais de 20 MB e bots não conseguem baixá-lo. Envie um MP3 menor.'],
  ['✅ Got the song 🎵', '✅ Recibimos la canción 🎵', '✅ Песня получена 🎵', '✅ Recebemos a música 🎵'],
  ['<b>Step 2:</b> send up to <b>{1}</b> photos or videos (you can select several at once).', '<b>Paso 2:</b> envía hasta <b>{1}</b> fotos o videos (puedes elegir varios a la vez).', '<b>Шаг 2:</b> отправьте до <b>{1}</b> фото или видео (можно выбрать сразу несколько).', '<b>Passo 2:</b> envie até <b>{1}</b> fotos ou vídeos (dá para escolher vários de uma vez).'],
  ['Each one gets a 👍 when it\'s saved. When <b>all</b> of them have a 👍, tap <b>Done</b> or send /done.', 'Cada uno recibe un 👍 cuando se guarda. Cuando <b>todos</b> tengan su 👍, toca <b>Listo</b> o envía /done.', 'Каждый файл получает 👍, когда сохранён. Когда 👍 будет у <b>всех</b>, нажмите <b>Готово</b> или отправьте /done.', 'Cada um recebe um 👍 quando é salvo. Quando <b>todos</b> tiverem 👍, toque em <b>Pronto</b> ou envie /done.'],
  ['Send photos or videos, then tap Done (or send /done).', 'Envía fotos o videos y luego toca Listo (o envía /done).', 'Отправьте фото или видео, затем нажмите «Готово» (или /done).', 'Envie fotos ou vídeos e depois toque em Pronto (ou envie /done).'],
  ['⚠️ One file is over 20 MB and was skipped (bots can only download up to 20 MB). Send it as a regular video so Telegram compresses it.', '⚠️ Un archivo pesa más de 20 MB y se omitió (los bots solo descargan hasta 20 MB). Envíalo como video normal para que Telegram lo comprima.', '⚠️ Один файл больше 20 МБ и пропущен (боты скачивают только до 20 МБ). Отправьте его как обычное видео, чтобы Telegram его сжал.', '⚠️ Um arquivo tem mais de 20 MB e foi ignorado (bots só baixam até 20 MB). Envie como vídeo normal para o Telegram comprimir.'],
  ['⚠️ That file is over 20 MB. Send it as a regular video so Telegram compresses it.', '⚠️ Ese archivo pesa más de 20 MB. Envíalo como video normal para que Telegram lo comprima.', '⚠️ Файл больше 20 МБ. Отправьте его как обычное видео, чтобы Telegram его сжал.', '⚠️ Esse arquivo tem mais de 20 MB. Envie como vídeo normal para o Telegram comprimir.'],
  ['That\'s {1}, the maximum.', 'Ya son {1}, el máximo.', 'Это {1} — максимум.', 'São {1}, o máximo.'],
  ['✅ {1} saved so far. Send more, or tap Done.', '✅ {1} guardados hasta ahora. Envía más o toca Listo.', '✅ Сохранено: {1}. Отправьте ещё или нажмите «Готово».', '✅ {1} salvos até agora. Envie mais ou toque em Pronto.'],
  ['Saving your files… each one gets a 👍.', 'Guardando tus archivos… cada uno recibe un 👍.', 'Сохраняю файлы… каждый получает 👍.', 'Salvando seus arquivos… cada um recebe um 👍.'],
  ['Send more if you like ({1} max). When <b>every</b> file has a 👍, tap <b>Done</b> or send /done.', 'Envía más si quieres ({1} máx.). Cuando <b>cada</b> archivo tenga su 👍, toca <b>Listo</b> o envía /done.', 'Можно отправить ещё (до {1}). Когда у <b>каждого</b> файла будет 👍, нажмите <b>Готово</b> или /done.', 'Envie mais se quiser ({1} no máx.). Quando <b>todos</b> os arquivos tiverem 👍, toque em <b>Pronto</b> ou envie /done.'],
  ['✅ Done', '✅ Listo', '✅ Готово', '✅ Pronto'],
  ['Send at least one photo or video first.', 'Primero envía al menos una foto o un video.', 'Сначала отправьте хотя бы одно фото или видео.', 'Envie pelo menos uma foto ou vídeo primeiro.'],
  ['{1} file{s} ✔️ Now describe the edit you want in one message: style, mood, length, format (vertical/horizontal), anything special, links to examples…', '{1} archivo(s) ✔️ Ahora describe en un mensaje la edición que quieres: estilo, ambiente, duración, formato (vertical/horizontal), algo especial, enlaces de ejemplo…', 'Файлов: {1} ✔️ Теперь опишите монтаж одним сообщением: стиль, настроение, длительность, формат (вертикальный/горизонтальный), особые пожелания, ссылки на примеры…', '{1} arquivo(s) ✔️ Agora descreva em uma mensagem a edição que você quer: estilo, clima, duração, formato (vertical/horizontal), algo especial, links de exemplo…'],
  ['Please write what you want as a text message.', 'Escribe lo que quieres como mensaje de texto.', 'Напишите, что вы хотите, текстовым сообщением.', 'Escreva o que você quer em uma mensagem de texto.'],
  ['✅ Custom edit request <b>#{1}</b> sent! Our team will look at it and send you a price here. /status shows where it is.', '✅ ¡Solicitud de edición personalizada <b>#{1}</b> enviada! Nuestro equipo la revisará y te mandará un precio aquí. /status muestra cómo va.', '✅ Заявка на индивидуальный монтаж <b>#{1}</b> отправлена! Наша команда посмотрит её и пришлёт цену сюда. /status — где заказ сейчас.', '✅ Pedido de edição personalizada <b>#{1}</b> enviado! Nossa equipe vai analisar e te mandar o preço aqui. /status mostra o andamento.'],
  // style, format, look, advanced
  ['{1} clip{s} ✔️ Now pick a style:', '{1} clip(s) ✔️ Ahora elige un estilo:', 'Клипов: {1} ✔️ Теперь выберите стиль:', '{1} clipe(s) ✔️ Agora escolha um estilo:'],
  ['🎲 <b>Surprise me</b>: we pick one for you', '🎲 <b>Sorpréndeme</b>: elegimos uno por ti', '🎲 <b>Удиви меня</b>: мы выберем сами', '🎲 <b>Me surpreenda</b>: escolhemos um para você'],
  ['🎲 Surprise me', '🎲 Sorpréndeme', '🎲 Удиви меня', '🎲 Me surpreenda'],
  ['Style: <b>{1}</b> ✔️ ({2})', 'Estilo: <b>{1}</b> ✔️ ({2})', 'Стиль: <b>{1}</b> ✔️ ({2})', 'Estilo: <b>{1}</b> ✔️ ({2})'],
  ['Which format?', '¿Qué formato?', 'Какой формат?', 'Qual formato?'],
  ['Vertical 9:16', 'Vertical 9:16', 'Вертикальный 9:16', 'Vertical 9:16'],
  ['Horizontal 16:9', 'Horizontal 16:9', 'Горизонтальный 16:9', 'Horizontal 16:9'],
  ['Square 1:1', 'Cuadrado 1:1', 'Квадрат 1:1', 'Quadrado 1:1'],
  ['Format: <b>{1}</b> ✔️ Want a colour look? (optional)', 'Formato: <b>{1}</b> ✔️ ¿Quieres un look de color? (opcional)', 'Формат: <b>{1}</b> ✔️ Добавить цветовой стиль? (по желанию)', 'Formato: <b>{1}</b> ✔️ Quer um visual de cor? (opcional)'],
  ['🙂 Natural (no look)', '🙂 Natural (sin look)', '🙂 Естественный (без стиля)', '🙂 Natural (sem visual)'],
  ['Look: <b>{1}</b> ✔️', 'Look: <b>{1}</b> ✔️', 'Цвет: <b>{1}</b> ✔️', 'Visual: <b>{1}</b> ✔️'],
  ['All set! Continue, or fine-tune the edit?', '¡Todo listo! ¿Continuar o ajustar la edición?', 'Всё готово! Продолжить или настроить монтаж?', 'Tudo pronto! Continuar ou ajustar a edição?'],
  ['▶ Continue', '▶ Continuar', '▶ Продолжить', '▶ Continuar'],
  ['⚙️ Advanced options', '⚙️ Opciones avanzadas', '⚙️ Дополнительные настройки', '⚙️ Opções avançadas'],
  ['⚙️ Pick what you like, then tap Done. (● = selected)', '⚙️ Elige lo que te guste y toca Listo. (● = elegido)', '⚙️ Выберите, что нравится, и нажмите «Готово». (● = выбрано)', '⚙️ Escolha o que quiser e toque em Pronto. (● = selecionado)'],
  ['✨ Effects', '✨ Efectos', '✨ Эффекты', '✨ Efeitos'],
  ['✂️ Cutting pace', '✂️ Ritmo de cortes', '✂️ Темп склеек', '✂️ Ritmo dos cortes'],
  ['🏎 Speed ramps', '🏎 Rampas de velocidad', '🏎 Изменения скорости', '🏎 Rampas de velocidade'],
  ['Subtle', 'Suaves', 'Мягкие', 'Sutis'], ['Normal', 'Normal', 'Обычно', 'Normal'], ['Extreme', 'Extremos', 'Максимум', 'Extremos'],
  ['Calmer', 'Más calmado', 'Спокойнее', 'Mais calmo'], ['Faster', 'Más rápido', 'Быстрее', 'Mais rápido'],
  ['Off', 'No', 'Выкл.', 'Não'], ['Some', 'Algunas', 'Немного', 'Algumas'], ['Lots', 'Muchas', 'Много', 'Muitas'],
  ['a custom style', 'un estilo personalizado', 'авторский стиль', 'um estilo personalizado'],
  // style descriptions
  ['cuts on every hit, mirrored side panels, neon glow and glitch, building up through the song', 'cortes en cada golpe, paneles laterales en espejo, brillo neón y glitch, subiendo durante toda la canción', 'склейка на каждый удар, зеркальные боковые панели, неон и глитч, нарастание по всей песне', 'cortes em cada batida forte, painéis laterais espelhados, brilho neon e glitch, crescendo ao longo da música'],
  ['PMV Hype plus a pulsing spiral, pink flashes and strobe on drops (⚠️ flashing light)', 'PMV Hype más una espiral que late, destellos rosas y estrobo en los drops (⚠️ luces intermitentes)', 'PMV Hype плюс пульсирующая спираль, розовые вспышки и стробоскоп на дропах (⚠️ мигающий свет)', 'PMV Hype mais uma espiral pulsante, flashes rosa e estrobo nos drops (⚠️ luz piscante)'],
  ['fast cuts in the loud parts, split screens and punchy hits', 'cortes rápidos en las partes fuertes, pantallas divididas y golpes con fuerza', 'быстрые склейки в громких частях, разделённый экран и мощные удары', 'cortes rápidos nas partes fortes, telas divididas e batidas marcantes'],
  ['long shots, slow push-ins and soft dissolves, calm and movie-like', 'tomas largas, acercamientos lentos y fundidos suaves, tranquilo y de película', 'длинные планы, медленные наезды и мягкие переходы — спокойно и кинематографично', 'tomadas longas, aproximações lentas e fusões suaves, calmo e com cara de filme'],
  ['a cut on every beat, grids and speed ramps everywhere, the fastest style', 'un corte en cada beat, cuadrículas y rampas de velocidad por todos lados, el estilo más rápido', 'склейка на каждый бит, сетки и изменения скорости повсюду — самый быстрый стиль', 'um corte a cada batida, grades e rampas de velocidade por toda parte, o estilo mais rápido'],
  ['starts calm and full screen, then panels, pace and effects grow with the music', 'empieza tranquilo y a pantalla completa, luego los paneles, el ritmo y los efectos crecen con la música', 'начинается спокойно на весь экран, затем панели, темп и эффекты растут вместе с музыкой', 'começa calmo e em tela cheia, depois painéis, ritmo e efeitos crescem com a música'],
  ['grids where every clip moves on the same beats, colour-matched, with a riser into each drop', 'cuadrículas donde cada clip se mueve en los mismos beats, con colores igualados y una subida antes de cada drop', 'сетки, где все клипы двигаются на одни биты, с подобранными цветами и нарастанием перед каждым дропом', 'grades onde todos os clipes se movem nas mesmas batidas, com cores combinadas e uma subida antes de cada drop'],
  ['calm and colour-led: clips with similar colours grouped together, dreamy glow, long shots', 'tranquilo y guiado por el color: clips de colores parecidos juntos, brillo soñador, tomas largas', 'спокойно и по цвету: клипы похожих цветов вместе, мечтательное свечение, длинные планы', 'calmo e guiado pela cor: clipes de cores parecidas juntos, brilho sonhador, tomadas longas'],
  ['a big build into every drop: sliding strips, a grid that fills panel by panel, then a slam', 'una gran subida en cada drop: franjas que se deslizan, una cuadrícula que se llena panel por panel y luego un golpe', 'мощное нарастание к каждому дропу: скользящие полосы, сетка заполняется по панелям, затем удар', 'uma grande subida em cada drop: faixas deslizando, uma grade que enche painel por painel e depois uma pancada'],
  ['smooth transitions on every cut: whips, light leaks, flashes on drops, reveals in calm parts', 'transiciones suaves en cada corte: barridos, fugas de luz, destellos en los drops, revelados en las partes calmadas', 'плавные переходы на каждой склейке: свайпы, засветки, вспышки на дропах, проявления в спокойных частях', 'transições suaves em cada corte: chicotes, vazamentos de luz, flashes nos drops, revelações nas partes calmas'],
  ['split screens where the side panels match the main one in colours and setting', 'pantallas divididas donde los paneles laterales combinan con el principal en colores y ambiente', 'разделённый экран, где боковые панели совпадают с главной по цветам и обстановке', 'telas divididas onde os painéis laterais combinam com o principal em cores e cenário'],
  ['glowing pink dots glide into a ring on the beat in stroke patterns (1 · 1-2-3, 1-2 · 1-2, 1-2-3-4 · hold…), never more than 4 in a row except every-beat runs; slow when calm, busier when loud, a hold before each drop', 'puntos rosas brillantes entran en un círculo al ritmo con patrones (1 · 1-2-3, 1-2 · 1-2, 1-2-3-4 · pausa…), nunca más de 4 seguidos salvo los tramos en cada beat; lentos en lo calmado, más rápidos en lo fuerte, con una pausa antes de cada drop', 'светящиеся розовые точки влетают в кольцо в ритм узорами (1 · 1-2-3, 1-2 · 1-2, 1-2-3-4 · пауза…), не больше 4 подряд, кроме отрезков на каждый бит; медленно в спокойных частях, быстрее в громких, с паузой перед каждым дропом', 'pontos rosa brilhantes entram num círculo na batida em padrões (1 · 1-2-3, 1-2 · 1-2, 1-2-3-4 · pausa…), nunca mais de 4 seguidos, exceto nos trechos a cada batida; lentos no calmo, mais rápidos no forte, com uma pausa antes de cada drop'],
  ["🔞 two groups of clips, babe and cock, reacting to each other on the beat (you tell us which is which)", "🔞 dos grupos de clips, babe y cock, que reaccionan entre sí al ritmo (tú nos dices cuál es cuál)", "🔞 две группы клипов, babe и cock, реагируют друг на друга в бит (вы говорите, где какая)", "🔞 dois grupos de clipes, babe e cock, reagindo um ao outro na batida (você nos diz qual é qual)"],
  ["👩🍆 <b>Babecock</b> uses two groups of clips. Files so far: <b>{1}</b>. What are they?", "👩🍆 <b>Babecock</b> usa dos grupos de clips. Archivos hasta ahora: <b>{1}</b>. ¿Qué son?", "👩🍆 <b>Babecock</b> использует две группы клипов. Файлов сейчас: <b>{1}</b>. Что это?", "👩🍆 <b>Babecock</b> usa dois grupos de clipes. Arquivos até agora: <b>{1}</b>. O que são?"],
  ["⚠️ Only adult performers, or adults who agreed to be in this kind of video. No photos taken from social media and no celebrities. Our team checks every order first.", "⚠️ Solo actores adultos, o adultos que aceptaron salir en este tipo de video. Nada de fotos sacadas de redes sociales ni famosos. Nuestro equipo revisa cada pedido primero.", "⚠️ Только взрослые исполнители или взрослые, согласившиеся на такое видео. Никаких фото из соцсетей и знаменитостей. Наша команда сначала проверяет каждый заказ.", "⚠️ Só artistas adultos, ou adultos que concordaram em aparecer nesse tipo de vídeo. Nada de fotos tiradas de redes sociais nem famosos. Cada pedido é conferido à mão antes."],
  ["That's the maximum for this video, so we can't take more: tap Both if you already sent the two groups.","Es el máximo para este video, así que no caben más: toca Ambos si ya enviaste los dos grupos.","Это максимум для этого видео, больше не поместится: нажмите «И то и то», если обе группы уже отправлены.","É o máximo para este vídeo, então não cabem mais: toque em Os dois se você já enviou os dois grupos."],
  ["👩 All babe", "👩 Todos babe", "👩 Всё babe", "👩 Todos babe"],
  ["🍆 All cock", "🍆 Todos cock", "🍆 Всё cock", "🍆 Todos cock"],
  ["🔀 Both, let me sort them", "🔀 Ambos, los separo yo", "🔀 И то и то, я разберу", "🔀 Os dois, eu separo"],
  ["🎨 Pick another style", "🎨 Elegir otro estilo", "🎨 Выбрать другой стиль", "🎨 Escolher outro estilo"],
  ["🔀 Tap a number to switch it between 👩 babe and 🍆 cock, then tap Done.", "🔀 Toca un número para cambiarlo entre 👩 babe y 🍆 cock, y luego toca Listo.", "🔀 Нажмите номер, чтобы переключить 👩 babe и 🍆 cock, затем «Готово».", "🔀 Toque num número para trocar entre 👩 babe e 🍆 cock, depois toque em Pronto."],
  ["We still need at least one 👩 babe clip.", "Todavía necesitamos al menos un clip 👩 babe.", "Нужен ещё хотя бы один клип 👩 babe.", "Ainda precisamos de pelo menos um clipe 👩 babe."],
  ["We still need at least one 🍆 cock clip.", "Todavía necesitamos al menos un clip 🍆 cock.", "Нужен ещё хотя бы один клип 🍆 cock.", "Ainda precisamos de pelo menos um clipe 🍆 cock."],
  ["Now send the 🍆 <b>cock</b> clips", "Ahora envía los clips 🍆 <b>cock</b>", "Теперь отправьте клипы 🍆 <b>cock</b>", "Agora envie os clipes 🍆 <b>cock</b>"],
  ["Now send the 👩 <b>babe</b> clips", "Ahora envía los clips 👩 <b>babe</b>", "Теперь отправьте клипы 👩 <b>babe</b>", "Agora envie os clipes 👩 <b>babe</b>"],
  ["(up to {1}, 2 or more look best). When every file has a 👍, tap <b>Done</b>.", "(hasta {1}; con 2 o más queda mejor). Cuando cada archivo tenga un 👍, toca <b>Listo</b>.", "(до {1}; лучше 2 и больше). Когда у каждого файла будет 👍, нажмите <b>Готово</b>.", "(até {1}; com 2 ou mais fica melhor). Quando cada arquivo tiver um 👍, toque em <b>Pronto</b>."],
  ['clean cuts on the beat, no effects, full screen', 'cortes limpios al ritmo, sin efectos, pantalla completa', 'чистые склейки в бит, без эффектов, на весь экран', 'cortes limpos na batida, sem efeitos, tela cheia'],
  ['teal shadows and hot pink highlights, rich and punchy: club and night vibes', 'sombras turquesa y brillos rosa intenso, rico y potente: vibra de club y de noche', 'бирюзовые тени и ярко-розовые блики, сочно и контрастно: атмосфера клуба и ночи', 'sombras azul-petróleo e realces rosa-choque, rico e marcante: clima de balada e noite'],
  ['warm sunset glow, soft contrast, skin looks great', 'brillo cálido de atardecer, contraste suave, la piel se ve genial', 'тёплое свечение заката, мягкий контраст, кожа выглядит отлично', 'brilho quente de pôr do sol, contraste suave, a pele fica ótima'],
  ['cool blue and crisp, a little desaturated: moody and clean', 'azul frío y nítido, un poco desaturado: con ambiente y limpio', 'холодный синий и чёткость, слегка приглушённые цвета: атмосферно и чисто', 'azul frio e nítido, um pouco dessaturado: com clima e limpo'],
  ['soft pastel pinks and lilacs with faded blacks: dreamy and light', 'rosas y lilas pastel suaves con negros lavados: soñador y ligero', 'мягкие пастельные розовые и сиреневые тона с выцветшим чёрным: воздушно и мечтательно', 'rosas e lilases pastel suaves com pretos desbotados: sonhador e leve'],
  ['faded old-film colours with a gentle green-gold tint', 'colores desgastados de película antigua con un suave tinte verde dorado', 'выцветшие цвета старой плёнки с мягким зелёно-золотым оттенком', 'cores desbotadas de filme antigo com um leve tom verde-dourado'],
  // length, speed, payment
  ['Format: <b>{1}</b> ✔️ How long should the video be?', 'Formato: <b>{1}</b> ✔️ ¿Cuánto debe durar el video?', 'Формат: <b>{1}</b> ✔️ Какой длины будет видео?', 'Formato: <b>{1}</b> ✔️ Quanto tempo o vídeo deve ter?'],
  ['({1}⭐ for every 30 s)', '({1}⭐ por cada 30 s)', '({1}⭐ за каждые 30 с)', '({1}⭐ a cada 30 s)'],
  ['The best part of your song, with the drop in the middle, is used.', 'Se usa la mejor parte de tu canción, con el drop en medio.', 'Берётся лучшая часть песни с дропом посередине.', 'É usada a melhor parte da sua música, com o drop no meio.'],
  ['🎁 You have {1} credits: pick a free length above, or pay and keep saving ({2} credits = {3} free).', '🎁 Tienes {1} créditos: elige arriba una duración gratis, o paga y sigue ahorrando ({2} créditos = {3} gratis).', '🎁 У вас {1} кредитов: выберите бесплатную длину выше или оплатите и копите дальше ({2} кредитов = {3} бесплатно).', '🎁 Você tem {1} créditos: escolha acima uma duração grátis, ou pague e continue juntando ({2} créditos = {3} grátis).'],
  ['🎁 You have {1} credits: pick a free length above, or pay and keep saving.', '🎁 Tienes {1} créditos: elige arriba una duración gratis, o paga y sigue ahorrando.', '🎁 У вас {1} кредитов: выберите бесплатную длину выше или оплатите и копите дальше.', '🎁 Você tem {1} créditos: escolha acima uma duração grátis, ou pague e continue juntando.'],
  ['🎁 You have {1} credit{s}; at {2} you can get a {3} s video for free (/daily, /invite).', '🎁 Tienes {1} crédito(s); con {2} puedes obtener un video de {3} s gratis (/daily, /invite).', '🎁 У вас {1} кредит(ов); с {2} можно получить видео на {3} с бесплатно (/daily, /invite).', '🎁 Você tem {1} crédito(s); com {2} você ganha um vídeo de {3} s grátis (/daily, /invite).'],
  ['🎁 {1} free · {2} credits', '🎁 {1} gratis · {2} créditos', '🎁 {1} бесплатно · {2} кредитов', '🎁 {1} grátis · {2} créditos'],
  ['🎁 {1} s · free trial', '🎁 {1} s · prueba gratis', '🎁 {1} с · бесплатная проба', '🎁 {1} s · teste grátis'],
  ['Whole song ({1})', 'Canción completa ({1})', 'Вся песня ({1})', 'Música inteira ({1})'],
  ['Length: <b>{1} s</b> ✔️', 'Duración: <b>{1} s</b> ✔️', 'Длина: <b>{1} с</b> ✔️', 'Duração: <b>{1} s</b> ✔️'],
  ['There is 1 order in the queue right now.', 'Ahora hay 1 pedido en la fila.', 'Сейчас в очереди 1 заказ.', 'Agora há 1 pedido na fila.'],
  ['There are {1} orders in the queue right now.', 'Ahora hay {1} pedidos en la fila.', 'Сейчас в очереди заказов: {1}.', 'Agora há {1} pedidos na fila.'],
  ['The queue is empty right now.', 'La fila está vacía ahora mismo.', 'Очередь сейчас пуста.', 'A fila está vazia agora.'],
  ['Want to skip the line?', '¿Quieres saltarte la fila?', 'Хотите пройти без очереди?', 'Quer furar a fila?'],
  ['^Standard{1}$', 'Normal{1}', 'Обычный{1}', 'Normal{1}'],
  ['⚡ Skip the line · {1}⭐', '⚡ Saltar la fila · {1}⭐', '⚡ Без очереди · {1}⭐', '⚡ Furar a fila · {1}⭐'],
  ['Music video, {1} s', 'Video musical, {1} s', 'Музыкальное видео, {1} с', 'Videoclipe, {1} s'],
  [', skip the line', ', sin fila', ', без очереди', ', furando a fila'],
  ['^Music video$', 'Video musical', 'Музыкальное видео', 'Videoclipe'],
  [': "{1}" with {2} clips', ': "{1}" con {2} clips', ': «{1}», клипов: {2}', ': "{1}" com {2} clipes'],
  ['Your free trial was already used. Pick a length below.', 'Ya usaste tu prueba gratis. Elige una duración abajo.', 'Бесплатная проба уже использована. Выберите длину ниже.', 'Seu teste grátis já foi usado. Escolha uma duração abaixo.'],
  ['Your free trial was already used. Send /order to start a new video.', 'Ya usaste tu prueba gratis. Envía /order para empezar un video nuevo.', 'Бесплатная проба уже использована. Отправьте /order, чтобы начать новое видео.', 'Seu teste grátis já foi usado. Envie /order para começar um vídeo novo.'],
  ['You need {1} credits for a free {2} s video.', 'Necesitas {1} créditos para un video gratis de {2} s.', 'Для бесплатного видео на {2} с нужно {1} кредитов.', 'Você precisa de {1} créditos para um vídeo grátis de {2} s.'],
  ['You don\'t have {1} credits anymore. Send /order to start again.', 'Ya no tienes {1} créditos. Envía /order para empezar de nuevo.', 'У вас уже нет {1} кредитов. Отправьте /order, чтобы начать заново.', 'Você não tem mais {1} créditos. Envie /order para começar de novo.'],
  ['This order expired. Send /order to start again.', 'Este pedido caducó. Envía /order para empezar de nuevo.', 'Срок заказа истёк. Отправьте /order, чтобы начать заново.', 'Este pedido expirou. Envie /order para começar de novo.'],
  ['That order expired. Send /order to start again.', 'Ese pedido caducó. Envía /order para empezar de nuevo.', 'Срок заказа истёк. Отправьте /order, чтобы начать заново.', 'Esse pedido expirou. Envie /order para começar de novo.'],
  ['Sorry, you can\'t place orders here.', 'Lo sentimos, no puedes hacer pedidos aquí.', 'Извините, здесь вы не можете делать заказы.', 'Desculpe, você não pode fazer pedidos aqui.'],
  // order placed, status
  ['✅ Order <b>#{1}</b> received! Our team is reviewing your media; then it goes into the queue. /status shows where it is.', '✅ ¡Pedido <b>#{1}</b> recibido! Nuestro equipo está revisando tus archivos; luego entra en la fila. /status muestra cómo va.', '✅ Заказ <b>#{1}</b> получен! Наша команда проверяет ваши материалы, затем заказ встанет в очередь. /status — где он сейчас.', '✅ Pedido <b>#{1}</b> recebido! O Nuestro equipo está revisando suas mídias; depois ele entra na fila. /status mostra o andamento.'],
  ['✅ Order <b>#{1}</b> is in the queue (place {2}). Style: {3}, {4}. Your video will arrive here. /status shows where it is.', '✅ El pedido <b>#{1}</b> está en la fila (lugar {2}). Estilo: {3}, {4}. Tu video llegará aquí. /status muestra cómo va.', '✅ Заказ <b>#{1}</b> в очереди (место {2}). Стиль: {3}, {4}. Видео придёт сюда. /status — где он сейчас.', '✅ O pedido <b>#{1}</b> está na fila (posição {2}). Estilo: {3}, {4}. Seu vídeo vai chegar aqui. /status mostra o andamento.'],
  [', ⚡ skipping the line', ', ⚡ saltando la fila', ', ⚡ без очереди', ', ⚡ furando a fila'],
  ['Your order #{1} was cancelled and your {2}⭐ were refunded.', 'Tu pedido #{1} se canceló y se te devolvieron tus {2}⭐.', 'Ваш заказ #{1} отменён, {2}⭐ возвращены.', 'Seu pedido #{1} foi cancelado e seus {2}⭐ foram devolvidos.'],
  ['Your order #{1} was cancelled.', 'Tu pedido #{1} se canceló.', 'Ваш заказ #{1} отменён.', 'Seu pedido #{1} foi cancelado.'],
  ['❌ Sorry, we can\'t take order #{1}.', '❌ Lo sentimos, no podemos aceptar el pedido #{1}.', '❌ Извините, мы не можем взять заказ #{1}.', '❌ Desculpe, não podemos aceitar o pedido #{1}.'],
  [' Your {1}⭐ were refunded.', ' Se te devolvieron tus {1}⭐.', ' {1}⭐ возвращены.', ' Seus {1}⭐ foram devolvidos.'],
  ['No orders yet. Send /order.', 'Aún no hay pedidos. Envía /order.', 'Заказов пока нет. Отправьте /order.', 'Ainda não há pedidos. Envie /order.'],
  ['✅ delivered', '✅ entregado', '✅ доставлен', '✅ entregue'],
  ['🎬 rendering now', '🎬 haciéndose ahora', '🎬 сейчас монтируется', '🎬 sendo feito agora'],
  ['⚠️ problem, it is being checked', '⚠️ hubo un problema, se está revisando', '⚠️ проблема, её проверяют', '⚠️ houve um problema, está sendo verificado'],
  ["🌙 Every finished video is checked by our team before it is sent. It is night here, so yours may arrive in the morning.", "🌙 Cada video terminado lo revisa nuestro equipo antes de enviarse. Aquí es de noche, así que el tuyo puede llegar por la mañana.", "🌙 Наша команда проверяет каждое готовое видео перед отправкой. Здесь ночь, поэтому ваше может прийти утром.", "🌙 Nossa equipe confere cada vídeo pronto antes do envio. Aqui é noite, então o seu pode chegar de manhã."],
  ["You have a <b>free {1} s video without a watermark</b>, in any style. Send your song and clips, and tap the 🎁 button when we ask for the length.", "Tienes un <b>video gratis de {1} s sin marca de agua</b>, en cualquier estilo. Envía tu canción y tus clips, y toca el botón 🎁 cuando te preguntemos la duración.", "У вас есть <b>бесплатное видео на {1} с без водяного знака</b>, в любом стиле. Отправьте песню и клипы и нажмите кнопку 🎁, когда мы спросим длину.", "Você tem um <b>vídeo grátis de {1} s sem marca d'água</b>, em qualquer estilo. Envie sua música e seus clipes e toque no botão 🎁 quando perguntarmos a duração."],
  ["🎁 <b>A gift for you!</b>", "🎁 <b>¡Un regalo para ti!</b>", "🎁 <b>Подарок для вас!</b>", "🎁 <b>Um presente para você!</b>"],
  ["🎁 <b>Code accepted!</b>", "🎁 <b>¡Código aceptado!</b>", "🎁 <b>Код принят!</b>", "🎁 <b>Código aceito!</b>"],
  ["🎁 Make my gift video", "🎁 Hacer mi video de regalo", "🎁 Сделать подарочное видео", "🎁 Fazer meu vídeo de presente"],
  ["🎁 <b>Your gift:</b> {1} s, any style, no watermark.", "🎁 <b>Tu regalo:</b> {1} s, cualquier estilo, sin marca de agua.", "🎁 <b>Ваш подарок:</b> {1} с, любой стиль, без водяного знака.", "🎁 <b>Seu presente:</b> {1} s, qualquer estilo, sem marca d'água."],
  ["🎁 {1} s · your gift, no watermark", "🎁 {1} s · tu regalo, sin marca", "🎁 {1} с · подарок, без знака", "🎁 {1} s · seu presente, sem marca"],
  ["🎁 That gift was already used.", "🎁 Ese regalo ya se usó.", "🎁 Этот подарок уже использован.", "🎁 Esse presente já foi usado."],
  ["🎁 That gift code was already used.", "🎁 Ese código ya se usó.", "🎁 Этот код уже использован.", "🎁 Esse código já foi usado."],
  ["🎁 That gift code does not exist or has expired.", "🎁 Ese código no existe o ya venció.", "🎁 Такого кода нет или он истёк.", "🎁 Esse código não existe ou expirou."],
  ["🎁 You already have a gift. Use that one first, then this code.", "🎁 Ya tienes un regalo. Usa ese primero y luego este código.", "🎁 У вас уже есть подарок. Сначала используйте его, потом этот код.", "🎁 Você já tem um presente. Use esse primeiro e depois este código."],
  ["🎁 Your gift is not lost: you can use it for another video.", "🎁 Tu regalo no se perdió: puedes usarlo para otro video.", "🎁 Подарок не пропал: его можно использовать для другого видео.", "🎁 Seu presente não se perdeu: você pode usá-lo em outro vídeo."],
  ["🏆 <b>You earned a no-watermark video!</b>", "🏆 <b>¡Ganaste un video sin marca de agua!</b>", "🏆 <b>Вы получили видео без водяного знака!</b>", "🏆 <b>Você ganhou um vídeo sem marca d'água!</b>"],
  ["Every {1} XP brings another one.", "Cada {1} XP te dan otro.", "Каждые {1} XP — ещё одно.", "Cada {1} XP dão mais um."],
  ["🏆 After that, every {1} XP · {2} s without a watermark", "🏆 Después, cada {1} XP · {2} s sin marca de agua", "🏆 Дальше каждые {1} XP · {2} с без водяного знака", "🏆 Depois, a cada {1} XP · {2} s sem marca d'água"],
  [" XP to your next no-watermark video", " XP para tu próximo video sin marca de agua", " XP до следующего видео без водяного знака", " XP para o próximo vídeo sem marca d'água"],
  ["🎵 <b>Pick a song</b> 👇", "🎵 <b>Elige una canción</b> 👇", "🎵 <b>Выберите песню</b> 👇", "🎵 <b>Escolha uma música</b> 👇"],
  ["🎵 <b>Now pick a song</b> 👇", "🎵 <b>Ahora elige una canción</b> 👇", "🎵 <b>Теперь выберите песню</b> 👇", "🎵 <b>Agora escolha uma música</b> 👇"],
  ["📸 Got it, your files are saved.", "📸 Listo, tus archivos están guardados.", "📸 Файлы сохранены.", "📸 Pronto, seus arquivos estão salvos."],
  ["Or send us your own: an MP3, or any video with music in it.", "O envíanos la tuya: un MP3 o cualquier video con música.", "Или отправьте свою: MP3 или любое видео с музыкой.", "Ou envie a sua: um MP3 ou qualquer vídeo com música."],
  ["Next you send your photos or videos. /cancel to stop.", "Después envías tus fotos o videos. /cancel para salir.", "Потом отправьте фото или видео. /cancel — отмена.", "Depois você envia suas fotos ou vídeos. /cancel para sair."],
  ["🎶 More songs", "🎶 Más canciones", "🎶 Ещё песни", "🎶 Mais músicas"],
  ["1️⃣ Pick a song, or send your own\n2️⃣ Send your photos or videos\n3️⃣ One tap and it's made", "1️⃣ Elige una canción o envía la tuya\n2️⃣ Envía tus fotos o videos\n3️⃣ Un toque y se hace", "1️⃣ Выберите песню или отправьте свою\n2️⃣ Отправьте фото или видео\n3️⃣ Одно нажатие — и готово", "1️⃣ Escolha uma música ou envie a sua\n2️⃣ Envie suas fotos ou vídeos\n3️⃣ Um toque e pronto"],
  ["🎮 The free ones are enough", "🎮 Con los gratis me basta", "🎮 Хватает бесплатных", "🎮 Os grátis já bastam"],
  ["Good to know, enjoy them! 🎮 /level shows how to get longer ones.", "¡Gracias por decírnoslo, disfrútalos! 🎮 /level muestra cómo conseguir más largos.", "Спасибо за ответ! 🎮 /level показывает, как получить видео длиннее.", "Bom saber, aproveite! 🎮 /level mostra como conseguir mais longos."],
  ["🔥 <b>Fast and loud</b>", "🔥 <b>Rápidos y potentes</b>", "🔥 <b>Быстрые и мощные</b>", "🔥 <b>Rápidos e intensos</b>"],
  ["· neon, a cut on every hit", "· neón, un corte en cada golpe", "· неон, склейка на каждый удар", "· neon, um corte em cada batida"],
  ["· spirals and strobe ⚠️ flashing", "· espirales y estrobo ⚠️ destellos", "· спирали и строб ⚠️ вспышки", "· espirais e estrobo ⚠️ flashes"],
  ["· split screens, punchy hits", "· pantallas divididas, golpes fuertes", "· сплит-экраны, резкие удары", "· telas divididas, batidas fortes"],
  ["· the fastest one", "· el más rápido", "· самый быстрый", "· o mais rápido"],
  ["· dots to follow on the beat", "· puntos que siguen el ritmo", "· точки в ритм музыки", "· pontos para seguir no ritmo"],
  ["🌊 <b>Smooth</b>", "🌊 <b>Suaves</b>", "🌊 <b>Плавные</b>", "🌊 <b>Suaves</b>"],
  ["· long, calm, like a movie", "· largo y tranquilo, como una película", "· длинные кадры, как в кино", "· longo e calmo, como um filme"],
  ["· a smooth transition on every cut", "· una transición suave en cada corte", "· плавный переход на каждой склейке", "· uma transição suave em cada corte"],
  ["· dreamy, clips grouped by colour", "· de ensueño, clips agrupados por color", "· мечтательно, клипы по цветам", "· sonhador, clipes agrupados por cor"],
  ["· clean cuts, no effects", "· cortes limpios, sin efectos", "· чистые склейки, без эффектов", "· cortes limpos, sem efeitos"],
  ["📈 <b>Build-ups</b>", "📈 <b>De menos a más</b>", "📈 <b>С нарастанием</b>", "📈 <b>Crescentes</b>"],
  ["· starts calm, ends wild", "· empieza tranquilo, termina a tope", "· начинается спокойно, кончается мощно", "· começa calmo, termina intenso"],
  ["· a big build before every drop", "· gran subida antes de cada drop", "· большой разгон перед каждым дропом", "· grande subida antes de cada drop"],
  ["🔲 <b>Panels</b>", "🔲 <b>Paneles</b>", "🔲 <b>Панели</b>", "🔲 <b>Painéis</b>"],
  ["· a grid moving on the beat", "· una cuadrícula al ritmo", "· сетка клипов в ритм", "· uma grade no ritmo"],
  ["· side clips that match the main one", "· clips laterales a juego con el principal", "· боковые клипы в тон главному", "· clipes laterais que combinam com o principal"],
  ["· 🔞 two groups of clips", "· 🔞 dos grupos de clips", "· 🔞 две группы клипов", "· 🔞 dois grupos de clipes"],
  ["⭐ <b>Exclusive</b>", "⭐ <b>Exclusivos</b>", "⭐ <b>Эксклюзив</b>", "⭐ <b>Exclusivos</b>"],
  ["👑 <b>Recommended</b>", "👑 <b>Recomendado</b>", "👑 <b>Рекомендуем</b>", "👑 <b>Recomendado</b>"],
  ["✔️ <b>Pick a style</b> 👇", "✔️ <b>Elige un estilo</b> 👇", "✔️ <b>Выберите стиль</b> 👇", "✔️ <b>Escolha um estilo</b> 👇"],
  ["🎲 Surprise me · we pick one for you", "🎲 Sorpréndeme · elegimos uno por ti", "🎲 Удиви меня · выберем за вас", "🎲 Me surpreenda · escolhemos por você"],
  ['🔎 Our team is reviewing your media', '🔎 Nuestro equipo está revisando tus archivos', '🔎 Наша команда проверяет ваши материалы', '🔎 O Nuestro equipo está revisando suas mídias'],
  ['🔁 waiting for {1} replacement{s} from you', '🔁 esperando {1} reemplazo(s) de tu parte', '🔁 ждём от вас замену: {1}', '🔁 aguardando {1} substituição(ões) sua(s)'],
  ['🎬 finished, final check', '🎬 terminado, revisión final', '🎬 готово, финальная проверка', '🎬 pronto, revisão final'],
  ['💰 price {1}⭐, pay with the button we sent', '💰 precio {1}⭐, paga con el botón que te enviamos', '💰 цена {1}⭐, оплатите кнопкой, которую мы прислали', '💰 preço {1}⭐, pague com o botão que enviamos'],
  ['💬 Our team is looking at it and will send you a price', '💬 Nuestro equipo lo está revisando y te enviará un precio', '💬 Наша команда смотрит заказ и пришлёт цену', '💬 Nossa equipe está analisando e vai te mandar um preço'],
  ['🛠 being made by hand', '🛠 haciéndose a mano', '🛠 делается вручную', '🛠 sendo feito à mão'],
  ['⏳ #{1} in the queue', '⏳ #{1} en la fila', '⏳ #{1} в очереди', '⏳ #{1} na fila'],
  ['🎁 <b>Free videos:</b> 1 credit = 1 second of a free video. From {1} credits you can get a free {2} s video, or keep saving for a longer one. Claim {3} every day with /daily and get {4} for every friend who joins with your link and gets a video (/invite).', '🎁 <b>Videos gratis:</b> 1 crédito = 1 segundo de video gratis. Desde {1} créditos puedes obtener un video gratis de {2} s, o seguir ahorrando para uno más largo. Reclama {3} cada día con /daily y gana {4} por cada amigo que entre con tu enlace y reciba su primer video (/invite).', '🎁 <b>Бесплатные видео:</b> 1 кредит = 1 секунда бесплатного видео. С {1} кредитов можно получить бесплатное видео на {2} с или копить на более длинное. Забирайте {3} каждый день через /daily и получайте {4} за каждого друга, который придёт по вашей ссылке и получит видео (/invite).', '🎁 <b>Vídeos grátis:</b> 1 crédito = 1 segundo de vídeo grátis. A partir de {1} créditos você ganha um vídeo grátis de {2} s, ou continua juntando para um mais longo. Pegue {3} todo dia com /daily e ganhe {4} por cada amigo que entrar pelo seu link e receber um vídeo (/invite).'],
  ['👥 Share your link. For every new person who starts the bot with it and gets their first video, you get <b>{1} credits</b>.', '👥 Comparte tu enlace. Por cada persona nueva que inicie el bot con él y reciba su primer video, recibes <b>{1} créditos</b>.', '👥 Поделитесь ссылкой. За каждого нового человека, который запустит бота по ней и получит первое видео, вы получите <b>{1} кредитов</b>.', '👥 Compartilhe seu link. Para cada pessoa nova que iniciar o bot por ele e receber o primeiro vídeo, você ganha <b>{1} créditos</b>.'],
  ['👋 {1} joined with your link! You get <b>{2} credits</b> as soon as they get their first video.', '👋 ¡{1} entró con tu enlace! Recibes <b>{2} créditos</b> en cuanto reciba su primer video.', '👋 {1} пришёл(ла) по вашей ссылке! Вы получите <b>{2} кредитов</b>, когда он(а) получит первое видео.', '👋 {1} entrou pelo seu link! Você ganha <b>{2} créditos</b> assim que receber o primeiro vídeo.'],
  ['🎉 {1} got their first video: +{2} credits for inviting them! You have <b>{3}</b> now (/credits).', '🎉 {1} recibió su primer video: ¡+{2} créditos por invitarle! Ahora tienes <b>{3}</b> (/credits).', '🎉 {1} получил(а) первое видео: +{2} кредитов за приглашение! Теперь у вас <b>{3}</b> (/credits).', '🎉 {1} recebeu o primeiro vídeo: +{2} créditos pelo convite! Agora você tem <b>{3}</b> (/credits).'],
  ['/invite: your invite link; +{1} credits for every new friend who gets a video', '/invite: tu enlace de invitación; +{1} créditos por cada amigo nuevo que reciba un video', '/invite: ваша ссылка-приглашение; +{1} кредитов за каждого нового друга, получившего видео', '/invite: seu link de convite; +{1} créditos por cada amigo novo que receber um vídeo'],
  ["{1} seconds (+{2} s from your friend's link 🎁), up to {3} photos or videos, no payment.", '{1} segundos (+{2} s por el enlace de tu amigo 🎁), hasta {3} fotos o videos, sin pagar nada.', '{1} секунд (+{2} с за ссылку друга 🎁), до {3} фото или видео, без оплаты.', '{1} segundos (+{2} s pelo link do seu amigo 🎁), até {3} fotos ou vídeos, sem pagar nada.'],
  ["🎁 You joined with a friend's link: <b>{1} credits</b> to start!", '🎁 Entraste con el enlace de un amigo: ¡<b>{1} créditos</b> para empezar!', '🎁 Вы пришли по ссылке друга: <b>{1} кредитов</b> для старта!', '🎁 Você entrou pelo link de um amigo: <b>{1} créditos</b> para começar!'],
  ['👥 Invites: {1}/{2} {3} · {4} more for <b>+{5} bonus credits</b>', '👥 Invitaciones: {1}/{2} {3} · faltan {4} para <b>+{5} créditos extra</b>', '👥 Приглашения: {1}/{2} {3} · ещё {4} — и <b>+{5} бонусных кредитов</b>', '👥 Convites: {1}/{2} {3} · faltam {4} para <b>+{5} créditos bônus</b>'],
  ['👥 Invites: {1} 🏆 all bonuses unlocked', '👥 Invitaciones: {1} 🏆 todos los bonos desbloqueados', '👥 Приглашения: {1} 🏆 все бонусы открыты', '👥 Convites: {1} 🏆 todos os bônus desbloqueados'],
  ['🏆 {1} friends invited: <b>+{2} bonus credits</b>! You have <b>{3}</b> now.', '🏆 {1} amigos invitados: ¡<b>+{2} créditos extra</b>! Ahora tienes <b>{3}</b>.', '🏆 Приглашено друзей: {1}! <b>+{2} бонусных кредитов</b>. Теперь у вас <b>{3}</b>.', '🏆 {1} amigos convidados: <b>+{2} créditos bônus</b>! Agora você tem <b>{3}</b>.'],
  ['🔗 Share it! Friends who start the bot with your link get a bonus, and you get credits:', '🔗 ¡Compártelo! Tus amigos que entren con tu enlace reciben un bono, y tú ganas créditos:', '🔗 Поделитесь! Друзья, которые запустят бота по вашей ссылке, получат бонус, а вы — кредиты:', '🔗 Compartilhe! Amigos que entrarem pelo seu link ganham um bônus, e você ganha créditos:'],
  ['🔥 Streak: 0/{1} · claim {2} days in a row for <b>+{3} bonus credits</b>', '🔥 Racha: 0/{1} · reclama {2} días seguidos para <b>+{3} créditos extra</b>', '🔥 Серия: 0/{1} · забирайте {2} дней подряд — и <b>+{3} бонусных кредитов</b>', '🔥 Sequência: 0/{1} · pegue {2} dias seguidos para <b>+{3} créditos bônus</b>'],
  ['🔥 Streak: {1}/{2} {3} · {4} more day{s} for <b>+{5} bonus credits</b>', '🔥 Racha: {1}/{2} {3} · faltan {4} día(s) para <b>+{5} créditos extra</b>', '🔥 Серия: {1}/{2} {3} · ещё дней: {4} — и <b>+{5} бонусных кредитов</b>', '🔥 Sequência: {1}/{2} {3} · faltam {4} dia(s) para <b>+{5} créditos bônus</b>'],
  ['🔥 {1} days in a row: <b>+{2} bonus credits</b>! You have <b>{3}</b> now. A new streak starts tomorrow.', '🔥 ¡{1} días seguidos: <b>+{2} créditos extra</b>! Ahora tienes <b>{3}</b>. Mañana empieza una racha nueva.', '🔥 {1} дней подряд: <b>+{2} бонусных кредитов</b>! Теперь у вас <b>{3}</b>. Завтра начнётся новая серия.', '🔥 {1} dias seguidos: <b>+{2} créditos bônus</b>! Agora você tem <b>{3}</b>. Uma nova sequência começa amanhã.'],
  ['📤 Send to a friend', '📤 Enviar a un amigo', '📤 Отправить другу', '📤 Enviar para um amigo'],
  ['🧪 Tester: free', '🧪 Tester: gratis', '🧪 Тестер: бесплатно', '🧪 Testador: grátis'],
  ["🧪 You're now a RhythmGen tester: your videos are free (they carry a small tag at the bottom). Thanks for helping!", '🧪 Ahora eres tester de RhythmGen: tus videos son gratis (llevan una pequeña marca abajo). ¡Gracias por ayudar!', '🧪 Теперь вы тестер RhythmGen: ваши видео бесплатны (с небольшой подписью внизу). Спасибо за помощь!', '🧪 Agora você é testador do RhythmGen: seus vídeos são grátis (com uma pequena marca embaixo). Obrigado pela ajuda!'],
  ['Your tester access ended. Thanks for testing!', 'Tu acceso de tester terminó. ¡Gracias por probar!', 'Ваш доступ тестера закончился. Спасибо за тестирование!', 'Seu acesso de testador terminou. Obrigado por testar!'],
  ['👑 {1} (recommended)', '👑 {1} (recomendado)', '👑 {1} (рекомендуем)', '👑 {1} (recomendado)'],
  ['{1} {2} (recommended)', '{1} {2} (recomendado)', '{1} {2} (рекомендуем)', '{1} {2} (recomendado)'],
  ['👑 <b>Recommended:</b>', '👑 <b>Recomendado:</b>', '👑 <b>Рекомендуем:</b>', '👑 <b>Recomendado:</b>'],
  ['👑 Recommended: <b>{1}</b>', '👑 Recomendado: <b>{1}</b>', '👑 Рекомендуем: <b>{1}</b>', '👑 Recomendado: <b>{1}</b>'],
  ['^Cancelled.$', 'Cancelado.', 'Отменено.', 'Cancelado.'],
  ['⬇️ <b>Your video in full HD quality</b>', '⬇️ <b>Tu video en calidad HD completa</b>', '⬇️ <b>Ваше видео в полном HD-качестве</b>', '⬇️ <b>Seu vídeo em qualidade HD completa</b>'],
  ['The video above was compressed to fit Telegram. Here is the sharp version to watch or save:', 'El video de arriba se comprimió para caber en Telegram. Aquí está la versión nítida para ver o guardar:', 'Видео выше сжато, чтобы поместиться в Telegram. Вот чёткая версия — смотрите или сохраняйте:', 'O vídeo acima foi comprimido para caber no Telegram. Aqui está a versão nítida para assistir ou salvar:'],
  ['The link works for 7 days.', 'El enlace funciona durante 7 días.', 'Ссылка работает 7 дней.', 'O link funciona por 7 dias.'],
  // replacements, delivery
  ['🔁 <b>{1}</b> of your photos/videos for order #{2} need replacing (shown below). Please send {3} new one{s}.', '🔁 Hay que reemplazar <b>{1}</b> de tus fotos/videos del pedido #{2} (abajo). Envía {3} nuevo(s), por favor.', '🔁 Нужно заменить <b>{1}</b> фото/видео в заказе #{2} (см. ниже). Пожалуйста, отправьте новые: {3}.', '🔁 <b>{1}</b> das suas fotos/vídeos do pedido #{2} precisam ser trocadas (abaixo). Envie {3} nova(s), por favor.'],
  ['❌ please replace this one', '❌ reemplaza este, por favor', '❌ пожалуйста, замените этот файл', '❌ troque este, por favor'],
  ['Please send {1} photo{s}/video{s} to replace the declined ones.', 'Envía {1} foto(s)/video(s) para reemplazar los rechazados.', 'Отправьте фото/видео для замены отклонённых: {1}.', 'Envie {1} foto(s)/vídeo(s) para trocar os recusados.'],
  ['Got it 👍 {1} more to go.', 'Recibido 👍 Faltan {1}.', 'Получено 👍 Осталось: {1}.', 'Recebido 👍 Faltam {1}.'],
  ['Thanks! Our team will review the new ones.', '¡Gracias! Nuestro equipo revisará los nuevos.', 'Спасибо! Наша команда проверит новые файлы.', 'Obrigado! Nossa equipe vai revisar os novos.'],
  ['🎬 Your video is ready! (order #{1})', '🎬 ¡Tu video está listo! (pedido #{1})', '🎬 Ваше видео готово! (заказ #{1})', '🎬 Seu vídeo está pronto! (pedido #{1})'],
  ['🎬 Your video (#{1}) is getting a final polish, it\'ll be here soon.', '🎬 Tu video (#{1}) está recibiendo un último retoque, llegará pronto.', '🎬 Ваше видео (#{1}) проходит финальную доработку и скоро будет здесь.', '🎬 Seu vídeo (#{1}) está recebendo um último retoque, logo chega aqui.'],
  ['🎬 Making your video now (#{1})…', '🎬 Haciendo tu video ahora (#{1})…', '🎬 Делаю ваше видео (#{1})…', '🎬 Fazendo seu vídeo agora (#{1})…'],
  ['⚠️ Something went wrong with #{1}. It has been reported and will be sorted out.', '⚠️ Algo salió mal con el #{1}. Ya se reportó y se va a resolver.', '⚠️ С заказом #{1} что-то пошло не так. Мы уже знаем и всё исправим.', '⚠️ Algo deu errado com o #{1}. Já foi reportado e será resolvido.'],
  // custom edits
  ['🎁 Good news: your custom edit #{1} is on the house! It\'s being made now and will arrive here.', '🎁 ¡Buenas noticias: tu edición personalizada #{1} va por cuenta de la casa! Ya se está haciendo y llegará aquí.', '🎁 Хорошие новости: индивидуальный монтаж #{1} — бесплатно! Его уже делают, он придёт сюда.', '🎁 Boa notícia: sua edição personalizada #{1} é por conta da casa! Já está sendo feita e vai chegar aqui.'],
  ['💰 The price for your custom edit #{1}: <b>{2}⭐</b>. Pay below and they start working on it.', '💰 El precio de tu edición personalizada #{1}: <b>{2}⭐</b>. Paga abajo y se empieza a trabajar en ella.', '💰 Цена индивидуального монтажа #{1}: <b>{2}⭐</b>. Оплатите ниже, и работа начнётся.', '💰 O preço da sua edição personalizada #{1}: <b>{2}⭐</b>. Pague abaixo e o trabalho começa.'],
  ['^Custom music video$', 'Video musical personalizado', 'Индивидуальное музыкальное видео', 'Videoclipe personalizado'],
  ['Custom edit: ', 'Edición personalizada: ', 'Индивидуальный монтаж: ', 'Edição personalizada: '],
  ['Custom edit #{1}', 'Edición personalizada #{1}', 'Индивидуальный монтаж #{1}', 'Edição personalizada #{1}'],
  ['This price is no longer valid. Ask for a new one by writing in this chat.', 'Este precio ya no es válido. Pide uno nuevo escribiendo en este chat.', 'Эта цена больше не действует. Напишите в этот чат, чтобы получить новую.', 'Este preço não vale mais. Peça um novo escrevendo neste chat.'],
  ['✅ Paid, thank you! Your custom edit #{1} is being made by hand. It will arrive here.', '✅ ¡Pagado, gracias! Tu edición personalizada #{1} se está haciendo a mano. Llegará aquí.', '✅ Оплачено, спасибо! Индивидуальный монтаж #{1} делается вручную и придёт сюда.', '✅ Pago, obrigado! Sua edição personalizada #{1} está sendo feita à mão. Vai chegar aqui.'],
  ['Payment received, but we could not find the order. Write in this chat with this code: {1}', 'Pago recibido, pero no encontramos el pedido. Escribe en este chat con este código: {1}', 'Оплата получена, но заказ не найден. Напишите в этот чат с этим кодом: {1}', 'Pagamento recebido, mas não encontramos o pedido. Escreva neste chat com este código: {1}'],
  // credits
  ['🎁 Claim daily credit', '🎁 Reclamar crédito diario', '🎁 Забрать кредит дня', '🎁 Pegar crédito diário'],
  ['👥 Invite friends for more', '👥 Invita amigos para más', '👥 Пригласите друзей — получите больше', '👥 Convide amigos para ganhar mais'],
  ['👥 Invite friends', '👥 Invitar amigos', '👥 Пригласить друзей', '👥 Convidar amigos'],
  ['📤 Share', '📤 Compartir', '📤 Поделиться', '📤 Compartilhar'],
  ['🎁 You have <b>{1}</b> credit{s} (1 credit = 1 second of a free video, from {2} s up: pick it when you choose the length).', '🎁 Tienes <b>{1}</b> crédito(s) (1 crédito = 1 segundo de video gratis, desde {2} s: elígelo al escoger la duración).', '🎁 У вас <b>{1}</b> кредит(ов) (1 кредит = 1 секунда бесплатного видео, от {2} с: выберите при выборе длины).', '🎁 Você tem <b>{1}</b> crédito(s) (1 crédito = 1 segundo de vídeo grátis, a partir de {2} s: escolha ao definir a duração).'],
  ['👥 Friends invited: {1}', '👥 Amigos invitados: {1}', '👥 Приглашено друзей: {1}', '👥 Amigos convidados: {1}'],
  ['⏳ You already claimed today\'s credit. Next one in {1} h {2} min. You have <b>{3}</b>.', '⏳ Ya reclamaste el crédito de hoy. El siguiente en {1} h {2} min. Tienes <b>{3}</b>.', '⏳ Сегодняшний кредит уже получен. Следующий через {1} ч {2} мин. У вас <b>{3}</b>.', '⏳ Você já pegou o crédito de hoje. O próximo em {1} h {2} min. Você tem <b>{3}</b>.'],
  ['🎁 +{1} credit! You have <b>{2}</b> now ({3} = a free {4} s video). Come back tomorrow for another.', '🎁 ¡+{1} crédito! Ahora tienes <b>{2}</b> ({3} = un video gratis de {4} s). Vuelve mañana por otro.', '🎁 +{1} кредит! Теперь у вас <b>{2}</b> ({3} = бесплатное видео на {4} с). Возвращайтесь завтра за новым.', '🎁 +{1} crédito! Agora você tem <b>{2}</b> ({3} = um vídeo grátis de {4} s). Volte amanhã para pegar outro.'],
  ['🎁 +{1} credit! You have <b>{2}</b> now. Come back tomorrow for another.', '🎁 ¡+{1} crédito! Ahora tienes <b>{2}</b>. Vuelve mañana por otro.', '🎁 +{1} кредит! Теперь у вас <b>{2}</b>. Возвращайтесь завтра за новым.', '🎁 +{1} crédito! Agora você tem <b>{2}</b>. Volte amanhã para pegar outro.'],
  ['🎉 You can now use your credits for a free <b>{1}</b> video (/order), or keep saving for a longer one: {2} credits = {3}.', '🎉 Ya puedes usar tus créditos para un video gratis de <b>{1}</b> (/order), o seguir ahorrando para uno más largo: {2} créditos = {3}.', '🎉 Теперь кредитов хватает на бесплатное видео <b>{1}</b> (/order), или копите на более длинное: {2} кредитов = {3}.', '🎉 Agora você pode usar seus créditos num vídeo grátis de <b>{1}</b> (/order), ou continuar juntando para um mais longo: {2} créditos = {3}.'],
  ['🎉 You can now use your credits for a free <b>{1}</b> video (/order).', '🎉 Ya puedes usar tus créditos para un video gratis de <b>{1}</b> (/order).', '🎉 Теперь кредитов хватает на бесплатное видео <b>{1}</b> (/order).', '🎉 Agora você pode usar seus créditos num vídeo grátis de <b>{1}</b> (/order).'],
  ['Invite links are not ready yet, try again in a minute.', 'Los enlaces de invitación aún no están listos, intenta en un minuto.', 'Ссылки-приглашения ещё не готовы, попробуйте через минуту.', 'Os links de convite ainda não estão prontos, tente de novo em um minuto.'],
  ['👥 Share your link. For every new person who starts the bot with it and buys their first video, you get <b>{1} credits</b>.', '👥 Comparte tu enlace. Por cada persona nueva que inicie el bot con él y compre su primer video, recibes <b>{1} créditos</b>.', '👥 Поделитесь ссылкой. За каждого нового человека, который запустит бота по ней и купит первое видео, вы получите <b>{1} кредитов</b>.', '👥 Compartilhe seu link. Para cada pessoa nova que iniciar o bot por ele e comprar o primeiro vídeo, você ganha <b>{1} créditos</b>.'],
  ['Invited so far: {1} · your credits: {2}', 'Invitados hasta ahora: {1} · tus créditos: {2}', 'Приглашено: {1} · ваши кредиты: {2}', 'Convidados até agora: {1} · seus créditos: {2}'],
  ['🎉 {1} bought their first video: +{2} credits for inviting them! You have <b>{3}</b> now (/credits).', '🎉 {1} compró su primer video: ¡+{2} créditos por invitarle! Ahora tienes <b>{3}</b> (/credits).', '🎉 {1} купил(а) первое видео: +{2} кредитов за приглашение! Теперь у вас <b>{3}</b> (/credits).', '🎉 {1} comprou o primeiro vídeo: +{2} créditos pelo convite! Agora você tem <b>{3}</b> (/credits).'],
  ['👋 {1} joined with your link! You get <b>{2} credits</b> as soon as they buy their first video.', '👋 ¡{1} entró con tu enlace! Recibes <b>{2} créditos</b> en cuanto compre su primer video.', '👋 {1} пришёл(ла) по вашей ссылке! Вы получите <b>{2} кредитов</b>, когда он(а) купит первое видео.', '👋 {1} entrou pelo seu link! Você ganha <b>{2} créditos</b> assim que comprar o primeiro vídeo.'],
  ['⚠️ The song for order #{1} couldn\'t be opened (the file seems damaged or in an unusual format).\n\nPlease <b>send the song again</b>, as an MP3 or M4A, or a video with the sound. Your order keeps its place in the queue.', '⚠️ No se pudo abrir la canción del pedido #{1} (el archivo parece dañado o tiene un formato poco común).\n\nPor favor <b>envía la canción otra vez</b>, en MP3 o M4A, o un video con el sonido. Tu pedido conserva su lugar en la fila.', '⚠️ Не удалось открыть песню для заказа #{1} (файл повреждён или в необычном формате).\n\nПожалуйста, <b>отправьте песню ещё раз</b> в MP3 или M4A, или видео со звуком. Заказ сохраняет место в очереди.', '⚠️ Não foi possível abrir a música do pedido #{1} (o arquivo parece danificado ou em um formato incomum).\n\nPor favor, <b>envie a música de novo</b>, em MP3 ou M4A, ou um vídeo com o som. Seu pedido mantém o lugar na fila.'],
  ['🔇 The video you sent as the song for order #{1} has no sound in it.\n\nPlease <b>send the song</b> as an MP3 or M4A, or a video that has the music in it. Your order keeps its place in the queue.', '🔇 El video que enviaste como canción del pedido #{1} no tiene sonido.\n\nPor favor <b>envía la canción</b> en MP3 o M4A, o un video que tenga la música. Tu pedido conserva su lugar en la fila.', '🔇 Видео, которое вы отправили как песню для заказа #{1}, без звука.\n\nПожалуйста, <b>отправьте песню</b> в MP3 или M4A, или видео с музыкой. Заказ сохраняет место в очереди.', '🔇 O vídeo que você enviou como música do pedido #{1} não tem som.\n\nPor favor, <b>envie a música</b> em MP3 ou M4A, ou um vídeo que tenha a música. Seu pedido mantém o lugar na fila.'],
  ['Please send the song as an MP3 or M4A file, or a video with the sound.', 'Envía la canción como archivo MP3 o M4A, o un video con el sonido.', 'Отправьте песню файлом MP3 или M4A или видео со звуком.', 'Envie a música como arquivo MP3 ou M4A, ou um vídeo com o som.'],
  ['✅ Got the new song. Order #{1} is back in the queue.', '✅ Recibimos la nueva canción. El pedido #{1} volvió a la fila.', '✅ Новая песня получена. Заказ #{1} снова в очереди.', '✅ Recebemos a nova música. O pedido #{1} voltou para a fila.'],
  ['🔥 <b>Liked it?</b> Your first paid video is <b>{1}% off</b> for the next {2} hours. Videos start at <b>{3}⭐</b>, without the watermark.', '🔥 <b>¿Te gustó?</b> Tu primer video pagado tiene <b>{1}% de descuento</b> durante las próximas {2} horas. Los videos empiezan en <b>{3}⭐</b>, sin marca de agua.', '🔥 <b>Понравилось?</b> Ваше первое платное видео со скидкой <b>{1}%</b> в течение {2} часов. Видео от <b>{3}⭐</b>, без водяного знака.', '🔥 <b>Gostou?</b> Seu primeiro vídeo pago tem <b>{1}% de desconto</b> nas próximas {2} horas. Os vídeos começam em <b>{3}⭐</b>, sem marca d\'água.'],
  ["⛓ <b>Streak ×{1}</b>: order again in the next {2} hours and get <b>+{3}% extra time for free</b> (30 s becomes {4} s).", "⛓ <b>Racha ×{1}</b>: pide otro en las próximas {2} horas y recibe <b>+{3}% de tiempo extra gratis</b> (30 s se vuelven {4} s).", "⛓ <b>Серия ×{1}</b>: закажите ещё раз в ближайшие {2} ч и получите <b>+{3}% времени бесплатно</b> (30 с станут {4} с).", "⛓ <b>Sequência ×{1}</b>: peça outro nas próximas {2} horas e ganhe <b>+{3}% de tempo extra grátis</b> (30 s viram {4} s)."],
  ["Each order in a row adds more: +20%, +35%, then +50%.", "Cada pedido seguido suma más: +20%, +35% y luego +50%.", "Каждый заказ подряд даёт больше: +20%, +35%, затем +50%.", "Cada pedido seguido soma mais: +20%, +35% e depois +50%."],
  ["⛓ Your <b>+{1}% extra time</b> ends in about {2} hours. Order before then to use it and keep your streak.", "⛓ Tu <b>+{1}% de tiempo extra</b> termina en unas {2} horas. Pide antes para usarlo y mantener tu racha.", "⛓ Ваши <b>+{1}% времени</b> закончатся примерно через {2} ч. Закажите раньше, чтобы использовать их и сохранить серию.", "⛓ Seu <b>+{1}% de tempo extra</b> termina em cerca de {2} horas. Peça antes para usar e manter sua sequência."],
  ["⛓ <b>Streak ×{1}</b>: +{2}% extra time for free, already added below.", "⛓ <b>Racha ×{1}</b>: +{2}% de tiempo extra gratis, ya sumado abajo.", "⛓ <b>Серия ×{1}</b>: +{2}% времени бесплатно, уже добавлено ниже.", "⛓ <b>Sequência ×{1}</b>: +{2}% de tempo extra grátis, já somado abaixo."],
  ["💎 <b>{1}</b> is our premium style: paid videos only, without the watermark.", "💎 <b>{1}</b> es nuestro estilo premium: solo videos de pago, sin marca de agua.", "💎 <b>{1}</b> — наш премиум-стиль: только платные видео, без водяного знака.", "💎 <b>{1}</b> é o nosso estilo premium: só vídeos pagos, sem marca d’água."],
  ["💎 <b>Premium</b>", "💎 <b>Premium</b>", "💎 <b>Премиум</b>", "💎 <b>Premium</b>"],
  ["Obsidian · build-ups, shattering glass, slow motion ⚠️ flashing", "Obsidian · subidas de tensión, cristal que estalla, cámara lenta ⚠️ destellos", "Obsidian · нарастания, разбивающееся стекло, замедление ⚠️ вспышки", "Obsidian · crescendos, vidro estilhaçando, câmera lenta ⚠️ flashes"],
  ["⛓ Paid video, +{1}% extra time", "⛓ Video de pago, +{1}% de tiempo extra", "⛓ Платное видео, +{1}% времени", "⛓ Vídeo pago, +{1}% de tempo extra"],
  ["🔁 Same edit, your media", "🔁 Mismo edit, tus archivos", "🔁 Тот же эдит с вашими файлами", "🔁 Mesmo edit, suas mídias"],
  ["🔁 <b>Same edit, your media</b>", "🔁 <b>Mismo edit, tus archivos</b>", "🔁 <b>Тот же эдит с вашими файлами</b>", "🔁 <b>Mesmo edit, suas mídias</b>"],
  ["Pick an edit you like. We make it again with your own photos and videos: the same cuts, effects and song.", "Elige un edit que te guste. Lo hacemos otra vez con tus propias fotos y videos: los mismos cortes, efectos y canción.", "Выберите понравившийся эдит. Мы сделаем его заново с вашими фото и видео: те же склейки, эффекты и песня.", "Escolha um edit de que goste. Fazemos de novo com suas próprias fotos e vídeos: os mesmos cortes, efeitos e música."],
  ["Length: {1} s, {2}", "Duración: {1} s, {2}", "Длина: {1} с, {2}", "Duração: {1} s, {2}"],
  ["Song: {1}", "Canción: {1}", "Песня: {1}", "Música: {1}"],
  ["Price: <b>{1}⭐</b>, no watermark", "Precio: <b>{1}⭐</b>, sin marca de agua", "Цена: <b>{1}⭐</b>, без водяного знака", "Preço: <b>{1}⭐</b>, sem marca d’água"],
  ["You send your photos and videos, everything else stays the same.", "Tú envías tus fotos y videos, todo lo demás queda igual.", "Вы присылаете фото и видео, всё остальное остаётся таким же.", "Você envia suas fotos e vídeos, todo o resto fica igual."],
  ["✅ Make it with my media", "✅ Hacerlo con mis archivos", "✅ Сделать с моими файлами", "✅ Fazer com minhas mídias"],
  ["⬅️ Other edits", "⬅️ Otros edits", "⬅️ Другие эдиты", "⬅️ Outros edits"],
  ["Now send your photos and videos: at least <b>{1}</b>. The original uses {2} different ones, so the more you send, the less they repeat.", "Ahora envía tus fotos y videos: al menos <b>{1}</b>. El original usa {2} diferentes, así que cuantos más envíes, menos se repiten.", "Теперь отправьте фото и видео: минимум <b>{1}</b>. В оригинале их {2}, поэтому чем больше отправите, тем меньше повторов.", "Agora envie suas fotos e vídeos: pelo menos <b>{1}</b>. O original usa {2} diferentes, então quanto mais você enviar, menos eles se repetem."],
  ["Videos look best, up to 20 MB each.", "Los videos quedan mejor, hasta 20 MB cada uno.", "Лучше всего смотрятся видео, до 20 МБ каждое.", "Vídeos ficam melhores, até 20 MB cada."],
  ["This edit needs at least <b>{1}</b> photos or videos. You have sent {2}.", "Este edit necesita al menos <b>{1}</b> fotos o videos. Has enviado {2}.", "Для этого эдита нужно минимум <b>{1}</b> фото или видео. Вы отправили {2}.", "Este edit precisa de pelo menos <b>{1}</b> fotos ou vídeos. Você enviou {2}."],
  ["Sorry, that edit is no longer available. /order makes you a new one.", "Lo sentimos, ese edit ya no está disponible. /order te hace uno nuevo.", "Извините, этот эдит больше недоступен. /order — сделать новый.", "Desculpe, esse edit não está mais disponível. /order faz um novo."],
  ["There are no ready-made edits right now. /order makes you a new one.", "Ahora no hay edits listos. /order te hace uno nuevo.", "Сейчас готовых эдитов нет. /order — сделать новый.", "Não há edits prontos agora. /order faz um novo."],
  ["💎 This is Obsidian", "💎 Esto es Obsidian", "💎 Это Obsidian", "💎 Este é o Obsidian"],
  ["premium: dark and glossy, light over the calm parts, and every drop gets its own build-up: a heartbeat, a tunnel of clips, glass that shatters into slow motion (⚠️ flashing light)", "premium: oscuro y brillante, luz en las partes tranquilas, y cada drop con su propia subida: un latido, un túnel de clips, cristal que estalla en cámara lenta (⚠️ luces intermitentes)", "премиум: тёмный и глянцевый, свет в спокойных местах, и у каждого дропа своё нарастание: сердцебиение, туннель из клипов, стекло, разбивающееся в замедлении (⚠️ мигающий свет)", "premium: escuro e brilhante, luz nas partes calmas, e cada drop com seu próprio crescendo: um batimento, um túnel de clipes, vidro que estilhaça em câmera lenta (⚠️ luzes piscando)"],
  ["💜 <b>Thank you for ordering from us!</b> There is something new for you:", "💜 <b>¡Gracias por pedir con nosotros!</b> Hay algo nuevo para ti:", "💜 <b>Спасибо, что заказываете у нас!</b> У нас есть кое-что новое для вас:", "💜 <b>Obrigado por pedir com a gente!</b> Temos novidades para você:"],
  ["⛓ <b>Streaks</b>: order again within {1} hours of your last one and your video gets extra time for free: +20%, then +35%, then +50%.", "⛓ <b>Rachas</b>: pide otra vez dentro de {1} horas desde el último y tu video recibe tiempo extra gratis: +20%, luego +35% y luego +50%.", "⛓ <b>Серии</b>: закажите снова в течение {1} ч после последнего — и видео станет длиннее бесплатно: +20%, затем +35%, затем +50%.", "⛓ <b>Sequências</b>: peça de novo em até {1} horas depois do último e seu vídeo ganha tempo extra grátis: +20%, depois +35%, depois +50%."],
  ["🎁 Yours starts now: <b>+20%</b> on your next paid video, for the next {1} hours.", "🎁 La tuya empieza ahora: <b>+20%</b> en tu próximo video de pago, durante las próximas {1} horas.", "🎁 Ваша начинается сейчас: <b>+20%</b> к следующему платному видео в ближайшие {1} ч.", "🎁 A sua começa agora: <b>+20%</b> no seu próximo vídeo pago, nas próximas {1} horas."],
  ["💎 <b>Obsidian</b>: our new premium style. Dark and glossy, with real build-ups, glass that shatters on the drop and slow motion.", "💎 <b>Obsidian</b>: nuestro nuevo estilo premium. Oscuro y brillante, con subidas de tensión de verdad, cristal que estalla en el drop y cámara lenta.", "💎 <b>Obsidian</b>: наш новый премиум-стиль. Тёмный и глянцевый, с настоящими нарастаниями, стеклом, которое разбивается на дропе, и замедлением.", "💎 <b>Obsidian</b>: nosso novo estilo premium. Escuro e brilhante, com crescendos de verdade, vidro que estilhaça no drop e câmera lenta."],
  ['🎬 Make my next video', '🎬 Hacer mi siguiente video', '🎬 Сделать следующее видео', '🎬 Fazer meu próximo vídeo'],
  ['🎁 Your <b>free video</b> is still waiting! Send a song and a few photos or videos and we\'ll cut them to the beat.', '🎁 ¡Tu <b>video gratis</b> te sigue esperando! Envía una canción y unas fotos o videos y los cortamos al ritmo.', '🎁 Ваше <b>бесплатное видео</b> всё ещё ждёт! Отправьте песню и несколько фото или видео, и мы смонтируем их в ритм.', '🎁 Seu <b>vídeo grátis</b> ainda está esperando! Envie uma música e algumas fotos ou vídeos e nós cortamos no ritmo.'],
  ['⏳ Your {1}% off ends in about {2} hours. Videos start at <b>{3}⭐</b>.', '⏳ Tu {1}% de descuento termina en unas {2} horas. Los videos empiezan en <b>{3}⭐</b>.', '⏳ Ваша скидка {1}% закончится примерно через {2} ч. Видео от <b>{3}⭐</b>.', '⏳ Seu desconto de {1}% termina em cerca de {2} horas. Os vídeos começam em <b>{3}⭐</b>.'],
  ['Quick question: what stopped you from getting another video?', 'Una pregunta rápida: ¿qué te detuvo de pedir otro video?', 'Короткий вопрос: что помешало вам заказать ещё одно видео?', 'Uma pergunta rápida: o que te impediu de pedir outro vídeo?'],
  ['💰 Too expensive', '💰 Muy caro', '💰 Слишком дорого', '💰 Caro demais'],
  ['⭐ Not sure how to pay', '⭐ No sé cómo pagar', '⭐ Не знаю, как оплатить', '⭐ Não sei como pagar'],
  ['👎 Didn\'t love the video', '👎 No me encantó el video', '👎 Видео не очень понравилось', '👎 Não amei o vídeo'],
  ['⏳ Maybe later', '⏳ Quizá después', '⏳ Может, позже', '⏳ Talvez depois'],
  ['Thanks for telling us! Short videos start at <b>{1}⭐</b>, and inviting friends with your link earns free credits (/invite).', '¡Gracias por decírnoslo! Los videos cortos empiezan en <b>{1}⭐</b>, e invitar amigos con tu enlace te da créditos gratis (/invite).', 'Спасибо, что сказали! Короткие видео от <b>{1}⭐</b>, а приглашая друзей по своей ссылке, вы получаете бесплатные кредиты (/invite).', 'Obrigado por contar! Vídeos curtos começam em <b>{1}⭐</b>, e convidar amigos com seu link dá créditos grátis (/invite).'],
  ['⭐ <b>Paying with Stars</b>\nWhen you pick a length, tap <b>Pay</b>. If you have no Stars yet, Telegram lets you buy them right there with a card, Apple Pay or Google Pay; it takes a few seconds.', '⭐ <b>Pagar con Stars</b>\nCuando eliges la duración, toca <b>Pagar</b>. Si aún no tienes Stars, Telegram te deja comprarlas ahí mismo con tarjeta, Apple Pay o Google Pay; toma unos segundos.', '⭐ <b>Оплата звёздами</b>\nКогда выберете длительность, нажмите <b>Оплатить</b>. Если звёзд ещё нет, Telegram предложит купить их прямо там картой, Apple Pay или Google Pay; это займёт пару секунд.', '⭐ <b>Pagando com Stars</b>\nQuando escolher a duração, toque em <b>Pagar</b>. Se ainda não tiver Stars, o Telegram deixa você comprar na hora com cartão, Apple Pay ou Google Pay; leva poucos segundos.'],
  ['Thanks for being honest! Try another style, or send clips with more movement: it makes a big difference.', '¡Gracias por tu sinceridad! Prueba otro estilo o envía clips con más movimiento: hace una gran diferencia.', 'Спасибо за честность! Попробуйте другой стиль или пришлите клипы с большим движением: это сильно меняет результат.', 'Obrigado pela sinceridade! Tente outro estilo ou envie clipes com mais movimento: faz muita diferença.'],
  ['No problem! Whenever you\'re ready, send /order.', '¡Sin problema! Cuando quieras, envía /order.', 'Без проблем! Когда будете готовы, отправьте /order.', 'Sem problema! Quando quiser, envie /order.'],
  ['🔥 First-order deal: <b>{1}% off</b> (already in the prices below).', '🔥 Oferta de primer pedido: <b>{1}% de descuento</b> (ya incluido en los precios).', '🔥 Скидка на первый заказ: <b>{1}%</b> (уже учтена в ценах ниже).', '🔥 Oferta do primeiro pedido: <b>{1}% de desconto</b> (já incluído nos preços abaixo).'],
  ['🎉 <b>Ready to go!</b> Files: {1} · Song: ✔️', '🎉 <b>¡Todo listo!</b> Archivos: {1} · Canción: ✔️', '🎉 <b>Всё готово!</b> Файлы: {1} · Песня: ✔️', '🎉 <b>Tudo pronto!</b> Arquivos: {1} · Música: ✔️'],
  ['Your free video: <b>{1} s</b>, style <b>{2}</b>, {3}, with a watermark.\nOne tap and we start. You can also pick everything yourself.', 'Tu video gratis: <b>{1} s</b>, estilo <b>{2}</b>, {3}, con marca de agua.\nUn toque y empezamos. También puedes elegir todo tú.', 'Ваше бесплатное видео: <b>{1} с</b>, стиль <b>{2}</b>, {3}, с водяным знаком.\nОдно нажатие, и мы начинаем. Можно и выбрать всё самому.', 'Seu vídeo grátis: <b>{1} s</b>, estilo <b>{2}</b>, {3}, com marca d\'água.\nUm toque e começamos. Você também pode escolher tudo.'],
  ['⚡ Make my free video now', '⚡ Hacer mi video gratis ya', '⚡ Сделать бесплатное видео', '⚡ Fazer meu vídeo grátis agora'],
  ['🎛 Let me choose the style', '🎛 Quiero elegir el estilo', '🎛 Выбрать стиль самому', '🎛 Quero escolher o estilo'],
  ['📸 Got it, your files are saved. Now we need a song: send an MP3, or any video with the music in it.', '📸 Listo, tus archivos están guardados. Ahora necesitamos una canción: envía un MP3 o cualquier video que tenga la música.', '📸 Файлы сохранены. Теперь нужна песня: отправьте MP3 или любое видео с этой музыкой.', '📸 Pronto, seus arquivos estão salvos. Agora precisamos de uma música: envie um MP3 ou qualquer vídeo que tenha a música.'],
  ['🔊 Use the sound of my video', '🔊 Usar el sonido de mi video', '🔊 Взять звук из моего видео', '🔊 Usar o som do meu vídeo'],
  ['🎶 No song? Pick one here', '🎶 ¿Sin canción? Elige una aquí', '🎶 Нет песни? Выберите здесь', '🎶 Sem música? Escolha uma aqui'],
  ['🎶 Pick a song for your video:', '🎶 Elige una canción para tu video:', '🎶 Выберите песню для видео:', '🎶 Escolha uma música para o seu vídeo:'],
  ['That video is no longer available. Send /order to make a new one.', 'Ese video ya no está disponible. Envía /order para hacer uno nuevo.', 'Это видео больше недоступно. Отправьте /order, чтобы сделать новое.', 'Esse vídeo não está mais disponível. Envie /order para fazer um novo.'],
  ['Video without the watermark', 'Video sin la marca de agua', 'Видео без водяного знака', 'Vídeo sem a marca d\'água'],
  ['Your video made again with the same song, files and style, without the watermark.', 'Tu video hecho otra vez con la misma canción, archivos y estilo, sin la marca de agua.', 'Ваше видео ещё раз: та же песня, файлы и стиль, но без водяного знака.', 'Seu vídeo feito de novo com a mesma música, arquivos e estilo, sem a marca d\'água.'],
  ['💎 No watermark · {1}⭐', '💎 Sin marca de agua · {1}⭐', '💎 Без водяного знака · {1}⭐', '💎 Sem marca d\'água · {1}⭐'],
  ['^No watermark$', 'Sin marca de agua', 'Без водяного знака', 'Sem marca d\'água'],
  ['🔁 Same files, new style', '🔁 Mismos archivos, otro estilo', '🔁 Те же файлы, новый стиль', '🔁 Mesmos arquivos, outro estilo'],
  ['✨ <b>Want more from this one?</b> Your song and files are still here, nothing to send again.', '✨ <b>¿Quieres más de este?</b> Tu canción y tus archivos siguen aquí, no tienes que enviar nada otra vez.', '✨ <b>Хотите ещё?</b> Песня и файлы сохранены, ничего не нужно отправлять снова.', '✨ <b>Quer mais deste?</b> Sua música e seus arquivos ainda estão aqui, não precisa enviar nada de novo.'],
  ['💎 Paid, thank you! Your video is being made again without the watermark.', '💎 ¡Pagado, gracias! Tu video se está haciendo otra vez sin la marca de agua.', '💎 Оплачено, спасибо! Делаю ваше видео ещё раз без водяного знака.', '💎 Pago, obrigado! Seu vídeo está sendo feito de novo sem a marca d\'água.'],
  ['🎬 <b>Your clips + a song = an edit cut to the beat.</b>', '🎬 <b>Tus clips + una canción = un edit al ritmo.</b>', '🎬 <b>Ваши клипы + песня = эдит в ритм.</b>', '🎬 <b>Seus clipes + uma música = um edit no ritmo.</b>'],
  ['🎁 <b>YOUR FIRST VIDEO IS FREE!</b> {1} s, up to {2} photos or videos, no payment.', '🎁 <b>¡TU PRIMER VIDEO ES GRATIS!</b> {1} s, hasta {2} fotos o videos, sin pagar.', '🎁 <b>ПЕРВОЕ ВИДЕО БЕСПЛАТНО!</b> {1} с, до {2} фото или видео, без оплаты.', '🎁 <b>SEU PRIMEIRO VÍDEO É GRÁTIS!</b> {1} s, até {2} fotos ou vídeos, sem pagar.'],
  ['1️⃣ Send a song (or a video with music)\n2️⃣ Send your photos or videos\n3️⃣ One tap and it\'s made', '1️⃣ Envía una canción (o un video con música)\n2️⃣ Envía tus fotos o videos\n3️⃣ Un toque y se hace', '1️⃣ Отправьте песню (или видео с музыкой)\n2️⃣ Отправьте фото или видео\n3️⃣ Одно нажатие, и всё готово', '1️⃣ Envie uma música (ou um vídeo com música)\n2️⃣ Envie suas fotos ou vídeos\n3️⃣ Um toque e está feito'],
  ['🟢 Online now: your video usually takes minutes.', '🟢 En línea ahora: tu video suele tardar minutos.', '🟢 Сейчас онлайн: видео обычно готово за несколько минут.', '🟢 Online agora: seu vídeo costuma levar minutos.'],
  ["🌙 The bot is off right now. It's still new, so we can't keep it running all day yet. You can still order: your video is made as soon as it's back on.", "🌙 El bot está apagado ahora. Todavía es nuevo, así que aún no podemos dejarlo encendido todo el día. Igual puedes pedir: tu video se hace en cuanto vuelva a encenderse.", "🌙 Бот сейчас выключен. Он ещё новый, поэтому пока не может работать весь день. Заказать всё равно можно: видео сделают, как только он снова включится.", "🌙 O bot está desligado agora. Ele ainda é novo, então por enquanto não dá para deixá-lo ligado o dia todo. Você ainda pode pedir: seu vídeo é feito assim que ele voltar."],
  ['🎉 <b>HAPPY HOUR!</b> Free {1} s videos for the next {2} min. Spots left: <b>{3}</b>. One per person.', '🎉 <b>¡HAPPY HOUR!</b> Videos gratis de {1} s durante los próximos {2} min. Lugares: <b>{3}</b>. Uno por persona.', '🎉 <b>СЧАСТЛИВЫЙ ЧАС!</b> Бесплатные видео {1} с ещё {2} мин. Осталось мест: <b>{3}</b>. Одно на человека.', '🎉 <b>HAPPY HOUR!</b> Vídeos grátis de {1} s pelos próximos {2} min. Vagas: <b>{3}</b>. Um por pessoa.'],
  ['🎉 Get my free video', '🎉 Quiero mi video gratis', '🎉 Получить бесплатное видео', '🎉 Quero meu vídeo grátis'],
  ['🎉 <b>Happy hour:</b> this one can be free ({1} s).', '🎉 <b>Happy hour:</b> este puede ser gratis ({1} s).', '🎉 <b>Счастливый час:</b> это видео может быть бесплатным ({1} с).', '🎉 <b>Happy hour:</b> este pode ser grátis ({1} s).'],
  ['🎉 {1} s · happy hour, free', '🎉 {1} s · happy hour, gratis', '🎉 {1} с · счастливый час, бесплатно', '🎉 {1} s · happy hour, grátis'],
  ['🎉 Happy hour just ended, or the spots ran out. Your files are saved: you can still make this video.', '🎉 El happy hour acaba de terminar o se acabaron los lugares. Tus archivos están guardados: aún puedes hacer este video.', '🎉 Счастливый час закончился, или места разобрали. Файлы сохранены: это видео всё ещё можно сделать.', '🎉 O happy hour acabou de terminar ou as vagas esgotaram. Seus arquivos estão salvos: você ainda pode fazer este vídeo.'],
  ['🎵 <b>Send us the song</b>\n• an MP3 or audio file\n• or a video with music: a screen recording works too, we use its sound\n• or forward a song from any Telegram chat\n\nPhotos and videos can come before or after, in any order. /cancel to stop.', '🎵 <b>Envíanos la canción</b>\n• un MP3 o archivo de audio\n• o un video con música: también sirve una grabación de pantalla, usamos su sonido\n• o reenvía una canción de cualquier chat de Telegram\n\nLas fotos y videos pueden llegar antes o después, en cualquier orden. /cancel para parar.', '🎵 <b>Отправьте песню</b>\n• MP3 или аудиофайл\n• или видео с музыкой: подойдёт и запись экрана, мы возьмём звук\n• или перешлите песню из любого чата Telegram\n\nФото и видео можно отправить до или после, в любом порядке. /cancel, чтобы остановить.', '🎵 <b>Nos envie a música</b>\n• um MP3 ou arquivo de áudio\n• ou um vídeo com música: gravação de tela também serve, usamos o som\n• ou encaminhe uma música de qualquer chat do Telegram\n\nFotos e vídeos podem vir antes ou depois, em qualquer ordem. /cancel para parar.'],
  ['🎬 Use that video as my clip too', '🎬 Usar ese video también como clip', '🎬 Взять это видео и как клип', '🎬 Usar esse vídeo também como clipe'],
  ['✅ Got the song 🎵 Files saved so far: <b>{1}</b>. Send more, or tap <b>Done</b>.', '✅ Recibimos la canción 🎵 Archivos guardados: <b>{1}</b>. Envía más o toca <b>Listo</b>.', '✅ Песня получена 🎵 Файлов сохранено: <b>{1}</b>. Отправьте ещё или нажмите <b>Готово</b>.', '✅ Recebemos a música 🎵 Arquivos salvos: <b>{1}</b>. Envie mais ou toque em <b>Pronto</b>.'],
  ['📸 <b>Now send your photos or videos</b> (up to {1}, several at once is fine). Even one video is enough.\nEach one gets a 👍 when it\'s saved. Then tap <b>Done</b>.', '📸 <b>Ahora envía tus fotos o videos</b> (hasta {1}, puedes enviar varios a la vez). Con un solo video basta.\nCada uno recibe un 👍 cuando se guarda. Luego toca <b>Listo</b>.', '📸 <b>Теперь отправьте фото или видео</b> (до {1}, можно сразу несколько). Хватит и одного видео.\nКаждый файл получит 👍, когда сохранится. Затем нажмите <b>Готово</b>.', '📸 <b>Agora envie suas fotos ou vídeos</b> (até {1}, pode enviar vários de uma vez). Um só vídeo já basta.\nCada um recebe um 👍 quando é salvo. Depois toque em <b>Pronto</b>.'],
  ['We need the song first: send an MP3 or a video with the music in it. Can\'t find a file? Screen-record the song for a few seconds and send us that video.', 'Primero necesitamos la canción: envía un MP3 o un video que tenga la música. ¿No tienes el archivo? Graba la pantalla con la canción unos segundos y envíanos ese video.', 'Сначала нужна песня: отправьте MP3 или видео с музыкой. Нет файла? Запишите экран с песней и отправьте нам это видео.', 'Primeiro precisamos da música: envie um MP3 ou um vídeo que tenha a música. Não tem o arquivo? Grave a tela com a música por alguns segundos e nos envie esse vídeo.'],
  ['Send us a song and your photos or videos, and we make the edit. Or tap the button 👇', 'Envíanos una canción y tus fotos o videos, y nosotros hacemos el edit. O toca el botón 👇', 'Отправьте песню и свои фото или видео, и мы сделаем эдит. Или нажмите кнопку 👇', 'Nos envie uma música e suas fotos ou vídeos, e nós fazemos o edit. Ou toque no botão 👇'],
  ['Please accept the rules first (the button above).', 'Primero acepta las reglas (el botón de arriba).', 'Сначала примите правила (кнопка выше).', 'Primeiro aceite as regras (o botão acima).'],
  ['🔕 OK, no more reminders. /order whenever you want a video.', '🔕 OK, no más recordatorios. /order cuando quieras un video.', '🔕 Хорошо, больше никаких напоминаний. /order, когда захотите видео.', '🔕 OK, sem mais lembretes. /order quando quiser um vídeo.'],
  ['🔕 No more reminders', '🔕 No más recordatorios', '🔕 Без напоминаний', '🔕 Sem mais lembretes'],
  ['👋 Your files are saved. Accept the rules and we can start on your video.', '👋 Tus archivos están guardados. Acepta las reglas y podemos empezar tu video.', '👋 Файлы сохранены. Примите правила, и мы начнём делать видео.', '👋 Seus arquivos estão salvos. Aceite as regras e podemos começar seu vídeo.'],
  ['👋 Your video is waiting for a song. An MP3, a video with music or even a screen recording of the song works.', '👋 Tu video está esperando una canción. Sirve un MP3, un video con música o hasta una grabación de pantalla de la canción.', '👋 Вашему видео не хватает песни. Подойдёт MP3, видео с музыкой или даже запись экрана с песней.', '👋 Seu vídeo está esperando uma música. Serve um MP3, um vídeo com música ou até uma gravação de tela da música.'],
  ['👋 Your video is almost ready: your song and files are saved. Want to finish it?', '👋 Tu video está casi listo: tu canción y tus archivos están guardados. ¿Lo terminamos?', '👋 Видео почти готово: песня и файлы сохранены. Закончим?', '👋 Seu vídeo está quase pronto: sua música e seus arquivos estão salvos. Vamos terminar?'],
  ['▶ Finish my video', '▶ Terminar mi video', '▶ Закончить видео', '▶ Terminar meu vídeo'],
  ['✖ Start over', '✖ Empezar de nuevo', '✖ Начать заново', '✖ Começar de novo'],
  ['Quick question: what stopped you from making your free video? One tap helps us fix it 🙏', 'Una pregunta rápida: ¿qué te detuvo de hacer tu video gratis? Un toque nos ayuda a arreglarlo 🙏', 'Короткий вопрос: что помешало сделать бесплатное видео? Одно нажатие поможет нам это исправить 🙏', 'Uma pergunta rápida: o que te impediu de fazer seu vídeo grátis? Um toque nos ajuda a melhorar 🙏'],
  ['🎵 I don\'t have the song file', '🎵 No tengo el archivo de la canción', '🎵 Нет файла песни', '🎵 Não tenho o arquivo da música'],
  ['📁 I don\'t have clips', '📁 No tengo clips', '📁 Нет клипов', '📁 Não tenho clipes'],
  ['🤔 It was confusing', '🤔 Fue confuso', '🤔 Было непонятно', '🤔 Achei confuso'],
  ['👀 I was just looking', '👀 Solo estaba viendo', '👀 Просто смотрю', '👀 Só estava olhando'],
  ['🎵 You don\'t need an MP3! Screen-record the song for a few seconds, or save any video that has it, and send us that video. We use its sound.', '🎵 ¡No necesitas un MP3! Graba la pantalla con la canción unos segundos, o guarda cualquier video que la tenga, y envíanos ese video. Usamos su sonido.', '🎵 MP3 не нужен! Запишите экран с песней или сохраните любое видео с ней и отправьте нам. Мы возьмём звук.', '🎵 Você não precisa de um MP3! Grave a tela com a música por alguns segundos, ou salve qualquer vídeo que a tenha, e nos envie esse vídeo. Usamos o som.'],
  ['📸 Any photos or videos from your phone work: selfies, a trip, your pet, gaming clips. Even one video is enough.', '📸 Sirve cualquier foto o video de tu teléfono: selfies, un viaje, tu mascota, clips de juegos. Con un solo video basta.', '📸 Подойдут любые фото и видео с телефона: селфи, поездка, питомец, игровые клипы. Хватит и одного видео.', '📸 Qualquer foto ou vídeo do seu celular serve: selfies, uma viagem, seu pet, clipes de jogos. Um só vídeo já basta.'],
  ['👌 The easy way: send us ONE video with music. Tap "Use that video as my clip too", then "Make my free video now". That\'s it.', '👌 Lo más fácil: envíanos UN video con música. Toca "Usar ese video también como clip" y luego "Hacer mi video gratis ya". Eso es todo.', '👌 Проще всего: отправьте ОДНО видео с музыкой. Нажмите «Взять это видео и как клип», затем «Сделать бесплатное видео». И всё.', '👌 O jeito fácil: nos envie UM vídeo com música. Toque em "Usar esse vídeo também como clipe" e depois em "Fazer meu vídeo grátis agora". Só isso.'],
  ['No problem! Your free video doesn\'t expire. Whenever you feel like it, just send us a song.', '¡Sin problema! Tu video gratis no caduca. Cuando quieras, solo envíanos una canción.', 'Без проблем! Бесплатное видео не сгорает. Когда захочется, просто отправьте песню.', 'Sem problema! Seu vídeo grátis não expira. Quando quiser, é só nos enviar uma música.'],
  ['💎 Want your last video <b>without the watermark</b>? We still have your song and files: one tap, {1}⭐, nothing to send again.', '💎 ¿Quieres tu último video <b>sin la marca de agua</b>? Aún tenemos tu canción y tus archivos: un toque, {1}⭐, sin enviar nada otra vez.', '💎 Хотите последнее видео <b>без водяного знака</b>? Песня и файлы у нас сохранены: одно нажатие, {1}⭐, ничего отправлять не нужно.', '💎 Quer seu último vídeo <b>sem a marca d\'água</b>? Ainda temos sua música e seus arquivos: um toque, {1}⭐, sem enviar nada de novo.'],
  ['🎮 <b>Level {1}</b> 🏆 {2} XP · top level', '🎮 <b>Nivel {1}</b> 🏆 {2} XP · nivel máximo', '🎮 <b>Уровень {1}</b> 🏆 {2} XP · максимум', '🎮 <b>Nível {1}</b> 🏆 {2} XP · nível máximo'],
  ['🎮 <b>Level {1}</b> · {2} XP\n', '🎮 <b>Nivel {1}</b> · {2} XP\n', '🎮 <b>Уровень {1}</b> · {2} XP\n', '🎮 <b>Nível {1}</b> · {2} XP\n'],
  [' XP to level ', ' XP para el nivel ', ' XP до уровня ', ' XP para o nível '],
  ['🎬 Free videos: up to <b>{1} s</b> · {2} left today', '🎬 Videos gratis: hasta <b>{1} s</b> · te quedan {2} hoy', '🎬 Бесплатные видео: до <b>{1} с</b> · осталось сегодня: {2}', '🎬 Vídeos grátis: até <b>{1} s</b> · restam {2} hoje'],
  ['✅ Level {1} · ', '✅ Nivel {1} · ', '✅ Уровень {1} · ', '✅ Nível {1} · '],
  ['🔒 Level {1} · ', '🔒 Nivel {1} · ', '🔒 Уровень {1} · ', '🔒 Nível {1} · '],
  ['🎬 Free videos', '🎬 Videos gratis', '🎬 Бесплатные видео', '🎬 Vídeos grátis'],
  ['🎨 More styles', '🎨 Más estilos', '🎨 Больше стилей', '🎨 Mais estilos'],
  ['🎨 Every style', '🎨 Todos los estilos', '🎨 Все стили', '🎨 Todos os estilos'],
  ['⏫ Ahead of lower levels in line', '⏫ Antes que los niveles bajos en la fila', '⏫ Раньше младших уровней в очереди', '⏫ Na frente dos níveis menores na fila'],
  ['💸 20% off paid videos', '💸 20% de descuento en videos pagados', '💸 Скидка 20% на платные видео', '💸 20% de desconto em vídeos pagos'],
  ['<b>Earn XP</b>\n🎬 Make a video: +{1}\n📅 Daily check-in: +{2}\n👥 A friend\'s first video: +{3}\n🌟 Your edit in our showcase: +{4}\n⭐ Paying: +1 for every 2⭐', '<b>Gana XP</b>\n🎬 Hacer un video: +{1}\n📅 Registro diario: +{2}\n👥 Primer video de un amigo: +{3}\n🌟 Tu edit en nuestro canal: +{4}\n⭐ Pagar: +1 por cada 2⭐', '<b>Как получить XP</b>\n🎬 Сделать видео: +{1}\n📅 Ежедневная отметка: +{2}\n👥 Первое видео друга: +{3}\n🌟 Ваш эдит в нашем канале: +{4}\n⭐ Оплата: +1 за каждые 2⭐', '<b>Ganhe XP</b>\n🎬 Fazer um vídeo: +{1}\n📅 Check-in diário: +{2}\n👥 Primeiro vídeo de um amigo: +{3}\n🌟 Seu edit no nosso canal: +{4}\n⭐ Pagar: +1 a cada 2⭐'],
  ['⬆️ <b>LEVEL {1}!</b>\nYour free videos can now be <b>{2} s</b> long.\nUnlocked: ', '⬆️ <b>¡NIVEL {1}!</b>\nTus videos gratis ahora pueden durar <b>{2} s</b>.\nDesbloqueado: ', '⬆️ <b>УРОВЕНЬ {1}!</b>\nБесплатные видео теперь до <b>{2} с</b>.\nОткрыто: ', '⬆️ <b>NÍVEL {1}!</b>\nSeus vídeos grátis agora podem ter <b>{2} s</b>.\nDesbloqueado: '],
  ['🛒 Shop', '🛒 Tienda', '🛒 Магазин', '🛒 Loja'],
  ['🛒 <b>Shop</b>', '🛒 <b>Tienda</b>', '🛒 <b>Магазин</b>', '🛒 <b>Loja</b>'],
  ['📅 Daily check-in', '📅 Registro diario', '📅 Отметиться', '📅 Check-in diário'],
  ['🎁 Invite a friend', '🎁 Invitar a un amigo', '🎁 Пригласить друга', '🎁 Convidar um amigo'],
  ['🎮 My level', '🎮 Mi nivel', '🎮 Мой уровень', '🎮 Meu nível'],
  ['⏳ Your free video <b>#{1}</b> is still being made. The next free one opens when it arrives.', '⏳ Tu video gratis <b>#{1}</b> todavía se está haciendo. El siguiente gratis se abre cuando llegue.', '⏳ Ваше бесплатное видео <b>#{1}</b> ещё делается. Следующее откроется, когда оно придёт.', '⏳ Seu vídeo grátis <b>#{1}</b> ainda está sendo feito. O próximo grátis abre quando ele chegar.'],
  ['⏳ You used today\'s free videos. The next one opens in about {1} h.', '⏳ Ya usaste los videos gratis de hoy. El siguiente se abre en unas {1} h.', '⏳ Бесплатные видео на сегодня закончились. Следующее откроется примерно через {1} ч.', '⏳ Você já usou os vídeos grátis de hoje. O próximo abre em cerca de {1} h.'],
  [' You can pay for one now.', ' Puedes pagar uno ahora.', ' Можно оплатить видео сейчас.', ' Você pode pagar por um agora.'],
  ['⚡ <b>XP</b>: level up right away for longer free videos', '⚡ <b>XP</b>: sube de nivel al instante para videos gratis más largos', '⚡ <b>XP</b>: сразу поднимите уровень, и бесплатные видео станут длиннее', '⚡ <b>XP</b>: suba de nível na hora para vídeos grátis mais longos'],
  ['💎 <b>No watermark</b>: your last video again, clean', '💎 <b>Sin marca de agua</b>: tu último video otra vez, limpio', '💎 <b>Без водяного знака</b>: ваше последнее видео ещё раз, чистое', '💎 <b>Sem marca d\'água</b>: seu último vídeo de novo, limpo'],
  ['🎬 <b>Paid videos</b>: any length, every style, no watermark, and +1 XP for every 2⭐', '🎬 <b>Videos pagados</b>: cualquier duración, todos los estilos, sin marca de agua y +1 XP por cada 2⭐', '🎬 <b>Платные видео</b>: любая длина, все стили, без водяного знака и +1 XP за каждые 2⭐', '🎬 <b>Vídeos pagos</b>: qualquer duração, todos os estilos, sem marca d\'água e +1 XP a cada 2⭐'],
  ['🎬 A longer video, from {1}⭐', '🎬 Un video más largo, desde {1}⭐', '🎬 Видео подлиннее, от {1}⭐', '🎬 Um vídeo mais longo, a partir de {1}⭐'],
  ['📅 You already checked in today. Next one in {1} h {2} min.', '📅 Ya te registraste hoy. El siguiente en {1} h {2} min.', '📅 Вы уже отметились сегодня. Снова через {1} ч {2} мин.', '📅 Você já fez o check-in de hoje. O próximo em {1} h {2} min.'],
  ['📅 Checked in: <b>+{1} XP</b>', '📅 Registrado: <b>+{1} XP</b>', '📅 Отмечено: <b>+{1} XP</b>', '📅 Check-in feito: <b>+{1} XP</b>'],
  [' Day {1} of 7', ' Día {1} de 7', ' День {1} из 7', ' Dia {1} de 7'],
  ['🏆 A full week: <b>+{1} XP</b> more!', '🏆 Semana completa: ¡<b>+{1} XP</b> más!', '🏆 Целая неделя: ещё <b>+{1} XP</b>!', '🏆 Semana completa: mais <b>+{1} XP</b>!'],
  ['7 days in a row = +{1} XP more', '7 días seguidos = +{1} XP más', '7 дней подряд = ещё +{1} XP', '7 dias seguidos = mais +{1} XP'],
  ['🎉 {1} got their first video: <b>+{2} XP</b> for inviting them!', '🎉 {1} recibió su primer video: ¡<b>+{2} XP</b> por invitarle!', '🎉 {1} получил(а) первое видео: <b>+{2} XP</b> за приглашение!', '🎉 {1} recebeu o primeiro vídeo: <b>+{2} XP</b> pelo convite!'],
  ['👋 {1} joined with your link! You get <b>+{2} XP</b> when they get their first video.', '👋 ¡{1} entró con tu enlace! Recibes <b>+{2} XP</b> cuando reciba su primer video.', '👋 {1} пришёл(ла) по вашей ссылке! Вы получите <b>+{2} XP</b>, когда выйдет первое видео.', '👋 {1} entrou com seu link! Você ganha <b>+{2} XP</b> quando receber o primeiro vídeo.'],
  ['👋 {1} joined with your link! You get <b>+{2} XP</b> when they buy their first video.', '👋 ¡{1} entró con tu enlace! Recibes <b>+{2} XP</b> cuando compre su primer video.', '👋 {1} пришёл(ла) по вашей ссылке! Вы получите <b>+{2} XP</b> после первой покупки.', '👋 {1} entrou com seu link! Você ganha <b>+{2} XP</b> quando comprar o primeiro vídeo.'],
  ['Level up right away. Higher levels make longer free videos and unlock more styles.', 'Sube de nivel al instante. Los niveles altos dan videos gratis más largos y más estilos.', 'Сразу поднимите уровень. Чем он выше, тем длиннее бесплатные видео и больше стилей.', 'Suba de nível na hora. Níveis altos dão vídeos grátis mais longos e mais estilos.'],
  ['🏆 Top level: <b>{1}% off</b> (already in the prices below).', '🏆 Nivel máximo: <b>{1}% de descuento</b> (ya incluido en los precios).', '🏆 Максимальный уровень: <b>скидка {1}%</b> (уже в ценах ниже).', '🏆 Nível máximo: <b>{1}% de desconto</b> (já incluído nos preços).'],
  ['🔒 Free videos with <b>{1}</b> need level {2}. Paid ones can use every style.', '🔒 Los videos gratis con <b>{1}</b> necesitan nivel {2}. Los pagados pueden usar todos los estilos.', '🔒 Для бесплатного видео в стиле <b>{1}</b> нужен уровень {2}. В платных доступны все стили.', '🔒 Vídeos grátis com <b>{1}</b> precisam do nível {2}. Os pagos podem usar todos os estilos.'],
  ['🎨 Pick another style and make it free', '🎨 Elegir otro estilo y hacerlo gratis', '🎨 Выбрать другой стиль бесплатно', '🎨 Escolher outro estilo e fazer grátis'],
  ['🎮 {1} s free · level {2}', '🎮 {1} s gratis · nivel {2}', '🎮 {1} с бесплатно · уровень {2}', '🎮 {1} s grátis · nível {2}'],
  ['🎮 Level {1}: free up to {2} s, with a watermark. {3} left today.', '🎮 Nivel {1}: gratis hasta {2} s, con marca de agua. Te quedan {3} hoy.', '🎮 Уровень {1}: бесплатно до {2} с, с водяным знаком. Осталось сегодня: {3}.', '🎮 Nível {1}: grátis até {2} s, com marca d\'água. Restam {3} hoje.'],
  ['🎮 <b>Level {1}:</b> this one can be free, up to {2} s ({3} left today).', '🎮 <b>Nivel {1}:</b> este puede ser gratis, hasta {2} s (te quedan {3} hoy).', '🎮 <b>Уровень {1}:</b> это видео может быть бесплатным, до {2} с (осталось сегодня: {3}).', '🎮 <b>Nível {1}:</b> este pode ser grátis, até {2} s (restam {3} hoje).'],
  ['🔒 = the level a <b>free</b> video needs for that style (you are level {1}). Paid videos can use every style.', '🔒 = el nivel que necesita un video <b>gratis</b> para ese estilo (eres nivel {1}). Los pagados pueden usar todos.', '🔒 = уровень, нужный для <b>бесплатного</b> видео в этом стиле (у вас уровень {1}). В платных доступны все стили.', '🔒 = o nível que um vídeo <b>grátis</b> precisa para esse estilo (você é nível {1}). Os pagos podem usar todos.'],
  ['Your song and files are still here, nothing to send again.', 'Tu canción y tus archivos siguen aquí, no tienes que enviar nada otra vez.', 'Песня и файлы сохранены, ничего не нужно отправлять снова.', 'Sua música e seus arquivos ainda estão aqui, não precisa enviar nada de novo.'],
  ['🔗 Share it! Friends who start with your link get a longer free video, and you get +{1} XP:', '🔗 ¡Compártelo! Tus amigos reciben un video gratis más largo y tú +{1} XP:', '🔗 Поделитесь! Друзья получат бесплатное видео подлиннее, а вы +{1} XP:', '🔗 Compartilhe! Seus amigos ganham um vídeo grátis mais longo e você +{1} XP:'],
  ['🎁 <b>Free XP: invite a friend</b>\nWhen someone new starts with your link and gets their first video, you get <b>+{1} XP</b>. Their first free video is longer too.', '🎁 <b>XP gratis: invita a un amigo</b>\nCuando alguien nuevo entra con tu enlace y recibe su primer video, ganas <b>+{1} XP</b>. Su primer video gratis también es más largo.', '🎁 <b>Бесплатный XP: пригласите друга</b>\nКогда новый человек придёт по вашей ссылке и получит первое видео, вы получите <b>+{1} XP</b>. Его первое бесплатное видео тоже будет длиннее.', '🎁 <b>XP grátis: convide um amigo</b>\nQuando alguém novo entra com seu link e recebe o primeiro vídeo, você ganha <b>+{1} XP</b>. O primeiro vídeo grátis dele também é mais longo.'],
  ['Invited so far: {1}', 'Invitados hasta ahora: {1}', 'Приглашено: {1}', 'Convidados até agora: {1}'],
  [' You get <b>+{1} XP</b> when it\'s posted.', ' Recibes <b>+{1} XP</b> cuando se publique.', ' Вы получите <b>+{1} XP</b>, когда его опубликуют.', ' Você ganha <b>+{1} XP</b> quando for publicado.'],
  ['🌟 Your edit was featured in our showcase! <b>+{1} XP</b>', '🌟 ¡Tu edit salió en nuestro canal! <b>+{1} XP</b>', '🌟 Ваш эдит опубликован в нашем канале! <b>+{1} XP</b>', '🌟 Seu edit apareceu no nosso canal! <b>+{1} XP</b>'],
  ['🎮 <b>Free videos, every day:</b> one at a time, up to {1} a day. Each one gives you XP, and a higher level means longer free videos (up to 30 s) and more styles. /level shows yours.', '🎮 <b>Videos gratis todos los días:</b> uno a la vez, hasta {1} al día. Cada uno te da XP, y un nivel más alto significa videos gratis más largos (hasta 30 s) y más estilos. /level muestra el tuyo.', '🎮 <b>Бесплатные видео каждый день:</b> по одному, до {1} в день. За каждое вы получаете XP, а чем выше уровень, тем длиннее бесплатные видео (до 30 с) и больше стилей. Ваш уровень: /level.', '🎮 <b>Vídeos grátis todo dia:</b> um de cada vez, até {1} por dia. Cada um dá XP, e um nível mais alto significa vídeos grátis mais longos (até 30 s) e mais estilos. /level mostra o seu.'],
  ['/level: your level, XP and free videos', '/level: tu nivel, XP y videos gratis', '/level: ваш уровень, XP и бесплатные видео', '/level: seu nível, XP e vídeos grátis'],
  ['/shop: XP, no watermark, longer videos', '/shop: XP, sin marca de agua, videos más largos', '/shop: XP, без водяного знака, видео подлиннее', '/shop: XP, sem marca d\'água, vídeos mais longos'],
  ['/daily: check in once a day for +{1} XP', '/daily: regístrate una vez al día por +{1} XP', '/daily: отмечайтесь раз в день, +{1} XP', '/daily: check-in uma vez por dia, +{1} XP'],
  ['/invite: your link; +{1} XP for every friend who gets a video', '/invite: tu enlace; +{1} XP por cada amigo que reciba un video', '/invite: ваша ссылка; +{1} XP за каждого друга, получившего видео', '/invite: seu link; +{1} XP por cada amigo que receber um vídeo'],
  ['Thanks for telling us! Short videos start at <b>{1}⭐</b>, and you can make free ones every day (/level).', '¡Gracias por decírnoslo! Los videos cortos empiezan en <b>{1}⭐</b>, y puedes hacer videos gratis todos los días (/level).', 'Спасибо, что сказали! Короткие видео от <b>{1}⭐</b>, а бесплатные можно делать каждый день (/level).', 'Obrigado por contar! Vídeos curtos começam em <b>{1}⭐</b>, e você pode fazer vídeos grátis todo dia (/level).'],
  ['⚡ <b>+{1} XP</b>, thank you!', '⚡ <b>+{1} XP</b>, ¡gracias!', '⚡ <b>+{1} XP</b>, спасибо!', '⚡ <b>+{1} XP</b>, obrigado!'],
  ['🎮 <b>New: free videos every day!</b>\nEvery video gives you XP, and higher levels make longer free ones. What you did before already counts:', '🎮 <b>Nuevo: ¡videos gratis todos los días!</b>\nCada video te da XP, y los niveles altos dan videos gratis más largos. Lo que ya hiciste cuenta:', '🎮 <b>Новое: бесплатные видео каждый день!</b>\nЗа каждое видео вы получаете XP, а чем выше уровень, тем они длиннее. Всё, что было раньше, уже засчитано:', '🎮 <b>Novo: vídeos grátis todo dia!</b>\nCada vídeo dá XP, e níveis altos dão vídeos grátis mais longos. O que você já fez conta:'],
  ['🎁 RhythmGen gave you <b>+{1} XP</b>!', '🎁 ¡RhythmGen te dio <b>+{1} XP</b>!', '🎁 RhythmGen подарил вам <b>+{1} XP</b>!', '🎁 O RhythmGen te deu <b>+{1} XP</b>!'],
  ['🎁 Thanks for being one of the first {1} people on RhythmGen! Here are <b>+{2} XP</b>.', '🎁 ¡Gracias por ser una de las primeras {1} personas en RhythmGen! Aquí tienes <b>+{2} XP</b>.', '🎁 Спасибо, что вы среди первых {1} пользователей RhythmGen! Вот <b>+{2} XP</b>.', '🎁 Obrigado por ser uma das primeiras {1} pessoas no RhythmGen! Aqui estão <b>+{2} XP</b>.'],
  ['🎁 Thanks for being one of the first {1} people on RhythmGen! Here are {2} credits. You have <b>{3}</b> now.', '🎁 ¡Gracias por ser una de las primeras {1} personas en RhythmGen! Aquí tienes {2} créditos. Ahora tienes <b>{3}</b>.', '🎁 Спасибо, что вы среди первых {1} пользователей RhythmGen! Вот {2} кредитов. Теперь у вас <b>{3}</b>.', '🎁 Obrigado por ser uma das primeiras {1} pessoas no RhythmGen! Aqui estão {2} créditos. Agora você tem <b>{3}</b>.'],
  ['🎁 RhythmGen gave you {1} credit{s}! You have <b>{2}</b> now.', '🎁 ¡RhythmGen te dio {1} crédito(s)! Ahora tienes <b>{2}</b>.', '🎁 RhythmGen подарил вам кредиты: {1}! Теперь у вас <b>{2}</b>.', '🎁 O RhythmGen te deu {1} crédito(s)! Agora você tem <b>{2}</b>.'],
  // sharing
  ['🎉 Like it? Want it featured in our showcase channel?', '🎉 ¿Te gustó? ¿Quieres que aparezca en nuestro canal de galería?', '🎉 Нравится? Хотите, чтобы видео попало в наш канал-витрину?', '🎉 Gostou? Quer que ele apareça no nosso canal de vitrine?'],
  [' Featured edits get <b>{1} free credits</b>.', ' Las ediciones destacadas reciben <b>{1} créditos gratis</b>.', ' За попадание в витрину — <b>{1} бесплатных кредитов</b>.', ' Edições em destaque ganham <b>{1} créditos grátis</b>.'],
  ['✅ Yes, show {1}', '✅ Sí, mostrar {1}', '✅ Да, указать {1}', '✅ Sim, mostrar {1}'],
  ['my name', 'mi nombre', 'моё имя', 'meu nome'],
  ['🕶 Yes, anonymously', '🕶 Sí, de forma anónima', '🕶 Да, анонимно', '🕶 Sim, anonimamente'],
  ['No thanks', 'No, gracias', 'Нет, спасибо', 'Não, obrigado'],
  ['🕶 Shared anonymously ✔️', '🕶 Compartido de forma anónima ✔️', '🕶 Отправлено анонимно ✔️', '🕶 Compartilhado anonimamente ✔️'],
  ['✅ Shared with your name ✔️', '✅ Compartido con tu nombre ✔️', '✅ Отправлено с вашим именем ✔️', '✅ Compartilhado com seu nome ✔️'],
  ['🌟 Your edit was featured in our showcase! +{1} credits (you have <b>{2}</b>).', '🌟 ¡Tu edición apareció en nuestra galería! +{1} créditos (tienes <b>{2}</b>).', '🌟 Ваше видео попало в витрину! +{1} кредитов (у вас <b>{2}</b>).', '🌟 Sua edição entrou na nossa vitrine! +{1} créditos (você tem <b>{2}</b>).'],
  ['🌟 Your edit was featured in our showcase!', '🌟 ¡Tu edición apareció en nuestra galería!', '🌟 Ваше видео попало в витрину!', '🌟 Sua edição entrou na nossa vitrine!'],
  // help
  ['<b>Commands</b>', '<b>Comandos</b>', '<b>Команды</b>', '<b>Comandos</b>'],
  ['/order: make a music video (song → photos/videos → style → format → length)', '/order: hacer un video musical (canción → fotos/videos → estilo → formato → duración)', '/order: сделать музыкальное видео (песня → фото/видео → стиль → формат → длина)', '/order: fazer um videoclipe (música → fotos/vídeos → estilo → formato → duração)'],
  ['/custom: ask for a custom edit made by hand; you send notes and get a price', '/custom: pedir una edición personalizada hecha a mano; envías notas y recibes un precio', '/custom: заказать индивидуальный монтаж вручную; вы пишете пожелания и получаете цену', '/custom: pedir uma edição personalizada feita à mão; você manda observações e recebe um preço'],
  ['/status: where your orders are', '/status: cómo van tus pedidos', '/status: где ваши заказы', '/status: andamento dos seus pedidos'],
  ['/cancel: stop the order you are making right now', '/cancel: detener el pedido que estás haciendo', '/cancel: остановить текущий заказ', '/cancel: parar o pedido que você está fazendo'],
  ['/daily: claim your free credit (once a day)', '/daily: reclamar tu crédito gratis (una vez al día)', '/daily: забрать бесплатный кредит (раз в день)', '/daily: pegar seu crédito grátis (uma vez por dia)'],
  ['/invite: your invite link; +{1} credits for every new friend who buys a video', '/invite: tu enlace de invitación; +{1} créditos por cada amigo nuevo que compre un video', '/invite: ваша ссылка-приглашение; +{1} кредитов за каждого нового друга, купившего видео', '/invite: seu link de convite; +{1} créditos por cada amigo novo que comprar um vídeo'],
  ['/credits: how many credits you have (1 credit = 1 s of a free video, from {1} s)', '/credits: cuántos créditos tienes (1 crédito = 1 s de video gratis, desde {1} s)', '/credits: сколько у вас кредитов (1 кредит = 1 с бесплатного видео, от {1} с)', '/credits: quantos créditos você tem (1 crédito = 1 s de vídeo grátis, a partir de {1} s)'],
  ['/rules: what you can and can\'t send', '/rules: qué puedes y qué no puedes enviar', '/rules: что можно и нельзя отправлять', '/rules: o que você pode e não pode enviar'],
  ['/language: change the language', '/language: cambiar el idioma', '/language: сменить язык', '/language: mudar o idioma'],
  ['/help: this list', '/help: esta lista', '/help: этот список', '/help: esta lista'],
  ['Anything else you write here goes to our team.', 'Cualquier otra cosa que escribas aquí le llega a nuestro equipo.', 'Всё остальное, что вы напишете здесь, попадёт нашей команде.', 'Qualquer outra coisa que você escrever aqui vai para a nossa equipe.'],
  ['Send /order to make a video, or /help for everything we can do.', 'Envía /order para hacer un video, o /help para ver todo lo que podemos hacer.', 'Отправьте /order, чтобы сделать видео, или /help — всё, что мы умеем.', 'Envie /order para fazer um vídeo, ou /help para ver tudo o que fazemos.'],
  // storage break
  ['😴 The bot is taking a short break and will be back in about <b>{1}</b>. Anything you send during the break can\'t be saved, so please send it again then.', '😴 El bot está tomando un descanso corto y vuelve en unas <b>{1}</b>. Lo que envíes durante el descanso no se puede guardar, así que vuelve a enviarlo después.', '😴 Бот ненадолго на перерыве и вернётся примерно через <b>{1}</b>. Отправленное во время перерыва не сохранится, пришлите его потом ещё раз.', '😴 O bot está fazendo uma pausa curta e volta em cerca de <b>{1}</b>. O que você enviar durante a pausa não pode ser salvo, então envie de novo depois.'],
  ['The bot is taking a short break. Please try again in about {1}.', 'El bot está tomando un descanso corto. Intenta de nuevo en unas {1}.', 'Бот ненадолго на перерыве. Попробуйте примерно через {1}.', 'O bot está fazendo uma pausa curta. Tente de novo em cerca de {1}.'],
  ['😴 The bot is taking a short break, so your {1}⭐ were refunded. Please order again in about <b>{2}</b>.', '😴 El bot está tomando un descanso corto, así que se te devolvieron tus {1}⭐. Vuelve a pedir en unas <b>{2}</b>.', '😴 Бот ненадолго на перерыве, поэтому {1}⭐ возвращены. Закажите снова примерно через <b>{2}</b>.', '😴 O bot está fazendo uma pausa curta, então seus {1}⭐ foram devolvidos. Peça de novo em cerca de <b>{2}</b>.']
];
// compile: longest English first, so a whole sentence wins over a phrase inside it
const I18N_RX = I18N.map(e => {
  let src = e[0], anchored = false; if (src[0] === '^' && src.endsWith('$')) { anchored = true; src = src.slice(1, -1); }
  const parts = src.split(/(\{\d\}|\{s\})/); let rx = '';
  parts.forEach((p, i) => { if (p === '{s}') rx += 's?'; else if (/^\{\d\}$/.test(p)) rx += i === parts.length - 2 && parts[parts.length - 1] === '' ? '([^\\n]*)' : '([^\\n]*?)'; else rx += p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); });
  const short = !anchored && /^[A-Za-z]+$/.test(src);   // single words (button labels like "Normal") only match a whole button
  const order = parts.filter(p => /^\{\d\}$/.test(p)).map(p => Number(p[1]));
  return { len: src.length, re: new RegExp(anchored || short ? '^' + rx + '$' : rx, 'g'), exact: anchored || short, short, out: e.slice(1), order };
}).sort((a, b) => b.len - a.len);
function trText(s, lang, isButton) {
  const ix = LANG_IX[lang]; if (!ix || !s || typeof s !== 'string') return s;
  let pre = ''; if (isButton && s.startsWith('● ')) { pre = '● '; s = s.slice(2); }
  for (const e of I18N_RX) {
    if (e.short && !isButton) continue;
    e.re.lastIndex = 0;
    s = s.replace(e.re, (...m) => e.out[ix - 1].replace(/\{(\d)\}/g, (_, n) => { const k = e.order.indexOf(Number(n)); return k < 0 ? '' : m[1 + k]; }));
  }
  return pre + s;
}
const LANGC = new Map();   // user id → language, so a message doesn't need a storage read each time
async function langOf(env, id) {
  if (!(Number(id) > 0) || isOwner(env, id)) return 'en';
  const c = LANGC.get(String(id)); if (c && Date.now() - c.at < 600000) return c.l;
  let l = 'en'; try { const u = await getJ(env, 'user:' + id); l = (u && (u.lang || autoLang(u.lc))) || 'en'; } catch (e) {}
  LANGC.set(String(id), { l, at: Date.now() }); return l;
}
async function noteLang(env, from) {   // remember the customer's Telegram language (unless they picked one with /language)
  if (!from || isOwner(env, from.id)) return;
  const auto = autoLang(from.language_code), c = LANGC.get(String(from.id));
  if (c && (c.picked || c.l === auto)) return;
  const u = await getJ(env, 'user:' + from.id);
  if (!u) { LANGC.set(String(from.id), { l: auto, at: Date.now() }); return; }
  if (u.lang) { LANGC.set(String(from.id), { l: u.lang, at: Date.now(), picked: true }); return; }
  if (u.lc !== from.language_code && from.language_code) { u.lc = from.language_code; await putJ(env, 'user:' + u.id, u); }
  LANGC.set(String(from.id), { l: auto, at: Date.now() });
}
const TR_METHODS = new Set(['sendMessage', 'sendPhoto', 'sendVideo', 'sendDocument', 'sendAnimation', 'editMessageText', 'editMessageCaption', 'editMessageReplyMarkup', 'sendInvoice', 'copyMessage', 'sendMediaGroup']);
async function localize(env, method, body) {
  if (body && body._raw) { const b0 = Object.assign({}, body); delete b0._raw; return b0; }
  if (!body || !TR_METHODS.has(method) || !(Number(body.chat_id) > 0)) return body;
  const lang = await langOf(env, body.chat_id); if (lang === 'en') return body;
  const b = Object.assign({}, body);
  for (const k of ['text', 'caption', 'title', 'description']) if (typeof b[k] === 'string') b[k] = trText(b[k], lang);
  if (Array.isArray(b.prices)) b.prices = b.prices.map(p => Object.assign({}, p, { label: trText(trText(p.label, lang, true), lang) }));
  if (Array.isArray(b.media)) b.media = b.media.map(x => x && x.caption ? Object.assign({}, x, { caption: trText(x.caption, lang) }) : x);
  if (b.reply_markup && b.reply_markup.inline_keyboard) b.reply_markup = { inline_keyboard: b.reply_markup.inline_keyboard.map(r => r.map(btn => Object.assign({}, btn, { text: trText(trText(btn.text, lang, true), lang) }))) };
  return b;
}
function langKb() { const k = Object.keys(LANGS); return { inline_keyboard: [k.slice(0, 2), k.slice(2)].map(r => r.map(l => ({ text: LANGS[l], callback_data: 'lang:' + l }))) }; }
const CMD_TR = {   // the command menu (/ button) in each language
  es: ['Pedir un video musical', 'Mi nivel y videos gratis', 'Tienda: XP, sin marca de agua', 'Edición personalizada, hecha a mano', 'Registro diario', 'Invita amigos, gana recompensas', 'Mis créditos', 'Mis pedidos', 'Cancelar', 'Qué puedes enviar', 'Todos los comandos', 'Cambiar idioma', 'Imagen personalizada'],
  ru: ['Заказать музыкальное видео', 'Мой уровень и бесплатные видео', 'Магазин: XP, без водяного знака', 'Индивидуальный монтаж вручную', 'Ежедневная отметка', 'Приглашайте друзей, получайте награды', 'Мои кредиты', 'Мои заказы', 'Отмена', 'Что можно отправлять', 'Все команды', 'Сменить язык', 'Картинка на заказ'],
  pt: ['Pedir um videoclipe', 'Meu nível e vídeos grátis', 'Loja: XP, sem marca d’água', 'Edição personalizada, feita à mão', 'Check-in diário', 'Convide amigos, ganhe recompensas', 'Meus créditos', 'Meus pedidos', 'Cancelar', 'O que você pode enviar', 'Todos os comandos', 'Mudar idioma', 'Imagem personalizada']
};
const CMD_KEYS = ['order', 'level', 'shop', 'custom', 'daily', 'invite', 'credits', 'status', 'cancel', 'rules', 'help', 'language', 'image'];
const CMD_EN = ['Order a music video', 'My level and free videos', 'Shop: XP, no watermark', 'Custom edit, made by hand', 'Daily check-in', 'Invite friends, get rewards', 'My credits', 'My orders', 'Cancel', 'What you can send', 'All commands', 'Change language', 'Custom image'];
const DESC_TR = {   // what people see before pressing Start, per language: [free line, main text, short line with free, short line]
  es: ['🎁 ¡TU PRIMER VIDEO ES GRATIS!\n{1} s · hasta {2} fotos o videos · sin pagar nada\n\n', '🎬 Envía una canción y tus fotos o videos: los cortamos en un video musical sincronizado al ritmo.\n\n👇 Toca INICIAR para hacer el tuyo', '🎁 Primer video GRATIS · videos musicales al ritmo de tu canción', 'Videos musicales al ritmo de tu canción'],
  ru: ['🎁 ПЕРВОЕ ВИДЕО — БЕСПЛАТНО!\n{1} с · до {2} фото или видео · без оплаты\n\n', '🎬 Отправьте песню и свои фото или видео — мы смонтируем из них музыкальное видео в ритм.\n\n👇 Нажмите ЗАПУСТИТЬ, чтобы сделать своё', '🎁 Первое видео БЕСПЛАТНО · музыкальные видео в ритм вашей песни', 'Музыкальные видео в ритм вашей песни'],
  pt: ['🎁 SEU PRIMEIRO VÍDEO É GRÁTIS!\n{1} s · até {2} fotos ou vídeos · sem pagar nada\n\n', '🎬 Envie uma música e suas fotos ou vídeos: cortamos tudo num videoclipe sincronizado com a batida.\n\n👇 Toque em INICIAR para fazer o seu', '🎁 Primeiro vídeo GRÁTIS · videoclipes no ritmo da sua música', 'Videoclipes no ritmo da sua música']
};

const TG = async (env, method, body) => {
  body = await localize(env, method, body);   // customers get their language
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

const ALL_PRESETS = ['PMV Hype', 'PMV Hypno', 'High Energy Montage', 'Smooth Cinematic', 'Rapid Fire', 'Building Intensity', 'Sync Wall', 'Colour Story', 'Drop Riser', 'Flow', 'Matched Panels', 'Cock Hero', 'Minimal', 'Babecock'];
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
  'Cock Hero': 'glowing pink dots glide into a ring on the beat in stroke patterns (1 · 1-2-3, 1-2 · 1-2, 1-2-3-4 · hold…), never more than 4 in a row except every-beat runs; slow when calm, busier when loud, a hold before each drop',
  'Minimal': 'clean cuts on the beat, no effects, full screen',
  'Obsidian': 'premium: dark and glossy, light over the calm parts, and every drop gets its own build-up: a heartbeat, a tunnel of clips, glass that shatters into slow motion (⚠️ flashing light)',
  'Babecock': '🔞 two groups of clips, babe and cock, reacting to each other on the beat (you tell us which is which)'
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
// how many files a video of that length can really show (about one per second, fewer on long ones because clips come back)
const CLIPS_FOR = [[10, 10], [15, 15], [20, 18], [25, 20], [30, 25], [45, 35], [60, 40], [Infinity, 50]];
const clipsFor = (env, sec, d) => d && d.own ? 100 : Math.min(maxClips(env), CLIPS_FOR.find(x => sec <= x[0])[1] + (isDuo(d) ? 6 : 0));   // Babecock: a few more, it has two groups to fill
const freeSecs = (env, u, trial, hh, lf) => trial ? trialFor(env, u) : hh ? HAPPY_SECS : lf && lf.ok ? lf.s : 0;   // the free video they are about to make (0 = a paid one)
const trialMax = (env, sec, d) => Math.min(trialClips(env) + (isDuo(d) ? 6 : 0), clipsFor(env, sec, d));
const songMax = (env, d) => Math.min(maxSecs(env), Math.floor((d.song && d.song.dur) || 0) || Infinity);
const limitFor = (env, d) => !d || d.tpl ? maxClips(env) : d.custom ? customMax(env) : d.trial && !d.big ? trialMax(env, d.freeS ? Math.min(d.freeS, songMax(env, d)) : 30, d) : clipsFor(env, Math.min(d.freeS && !d.big ? d.freeS : Infinity, songMax(env, d)), d);
const maxClips = env => env._pc ? Math.max(1, Math.min(100, Number(env.MAX_CLIPS_PC) || 50)) : Math.max(1, Math.min(100, Number(env.MAX_CLIPS) || 15));   // PC mode (set from the Station) allows more
const maxSecs = env => Math.max(15, Math.min(300, Number(env.MAX_SECONDS) || 90));
const SHAPES = { v: ['Vertical 9:16', '📱'], h: ['Horizontal 16:9', '🖥'], q: ['Square 1:1', '⬛'] };
const reviewMedia = env => String(env.REVIEW_MEDIA ?? '1') !== '0';
const reviewResult = env => String(env.REVIEW_RESULT ?? '1') !== '0';
const per30 = env => Math.max(0, Math.round(Number(env.PRICE_STARS) || 0));
const minPaid = env => { const v = env.MIN_PAID_SECONDS === undefined || env.MIN_PAID_SECONDS === '' ? 15 : Number(env.MIN_PAID_SECONDS); return v > 0 ? Math.min(30, Math.max(5, Math.round(v))) : 30; };
const priceFor = (env, sec) => Math.ceil(per30(env) * Math.max(minPaid(env), sec || 30) / 30);   // paid videos are at least 30 s; 200 per 30 s → 45 s = 300, 60 s = 400
const FREE_SECS = 10;   // 1 credit = 1 second of a free video; the shortest free video is 10 s
const freeLens = env => [FREE_SECS, 30, 45, 60, 90, 120, 180, 240, 300].filter(x => x <= maxSecs(env));
const prio = env => Math.max(0, Math.round(Number(env.PRIORITY_STARS) || 0));
const customOn = env => String(env.CUSTOM ?? '1') !== '0';
const customMax = env => Math.max(1, Math.min(100, Number(env.MAX_CLIPS_PC) || 50));
const withDeal = (p, pct) => pct > 0 ? Math.max(1, Math.round(p * (100 - pct) / 100)) : p;
const totalFor = (env, d) => d.tpl ? (d.tester || d.own ? 0 : d.tplPrice || 0) : d.custom ? (d.quote || 0) : (d.free || d.tester) ? 0 : withDeal(basePrice(env, d) + (d.priority ? prio(env) : 0), d.deal || 0);
const basePrice = (env, d) => premPrice(priceFor(env, (d.seconds || 0) - (d.bonus || 0)), d.prem);   // streak seconds are free
const premPrice = (p, pct) => pct > 0 ? Math.round(p * (100 + pct) / 100) : p;
// ---- first-order deal: offered once, right after someone's free video, for people who have never paid
const dealPct = env => { const v = env.DEAL_PCT === undefined || env.DEAL_PCT === '' ? 40 : Number(env.DEAL_PCT); return Math.max(0, Math.min(90, Math.round(v) || 0)); };
const dealHours = env => Math.max(1, Number(env.DEAL_HOURS) || 24);
const everPaid = u => !!(u && ((u.st && u.st.stars) > 0 || u.paidOnce));
const dealFor = u => u && !everPaid(u) && u.deal && u.deal.until > Date.now() ? u.deal.pct : 0;
const offPct = (env, u) => Math.max(dealFor(u), lvOff(env, u));
const fromPrice = (env, u) => withDeal(priceFor(env, minPaid(env)), offPct(env, u));
// ---- ⛓ streaks: buy again within 48 h of your last purchase (or its delivery) and the next paid video gets extra time for free: +20%, +35%, then +50%
// u.combo = { n: purchases in a row, until }. The extra time is on top of what they pay for, also past MAX_SECONDS. STREAK=0 turns it off
const STREAK = [0, 20, 35, 50], STREAK_H = 48, streakOn = env => String(env.STREAK ?? '1') !== '0' && per30(env) > 0;
const comboOf = (env, u) => streakOn(env) && u && u.combo && u.combo.until > Date.now() ? u.combo : null;
const comboPct = (env, u) => { const c = comboOf(env, u); return c ? STREAK[Math.min(3, c.n)] : 0; };
function comboBuy(env, u) { if (!streakOn(env)) return; const c = comboOf(env, u); u.combo = { n: c ? c.n + 1 : 1, until: Date.now() + STREAK_H * 3600000 }; }
const bonusSecs = (sec, pct, dur) => { const x = sec + Math.round(sec * pct / 100); return Math.max(0, (dur ? Math.min(x, dur) : x) - sec); };
const comboTxt = (env, u) => { const c = comboOf(env, u), p = comboPct(env, u); return c ? `⛓ <b>Streak ×${c.n}</b>: order again in the next ${Math.max(1, Math.round((c.until - Date.now()) / 3600000))} hours and get <b>+${p}% extra time for free</b> (30 s becomes ${30 + Math.round(30 * p / 100)} s).${c.n < 3 ? `\nEach order in a row adds more: +20%, +35%, then +50%.` : ''}` : ''; };
const STARS_HELP = '⭐ <b>Paying with Stars</b>\nWhen you pick a length, tap <b>Pay</b>. If you have no Stars yet, Telegram lets you buy them right there with a card, Apple Pay or Google Pay; it takes a few seconds.';
async function offerNext(env, o) {   // after every automatic video; the first-order deal rides along when it applies
  if (!o || !o.user || isOwner(env, o.user.id)) return;
  let xp = '';
  if (o.gotXp && levelsOn(env)) { const u = await getJ(env, 'user:' + o.user.id); if (u) { xp = `✨ <b>+${o.gotXp} XP</b>\n${lvBar(u)}`; if (o.lvUp) await sayUp(env, o.chat, o.lvUp); } }
  if (o.paid > 0) { const u = await getJ(env, 'user:' + o.user.id), ct = u && comboTxt(env, u); if (ct) xp = (xp ? xp + '\n\n' : '') + ct; }
  if (o.custom || o.unlockOf) return xp ? say(env, o.chat, xp, { reply_markup: { inline_keyboard: lvKb() } }) : undefined;
  if (await offerDeal(env, o, xp)) return;
  if (xp) return say(env, o.chat, xp + '\n\nYour song and files are still here, nothing to send again.', { reply_markup: { inline_keyboard: afterKb(env, o).concat(lvKb()) } });
  const kb = afterKb(env, o); if (kb.length) return say(env, o.chat, '✨ <b>Want more from this one?</b> Your song and files are still here, nothing to send again.', { reply_markup: { inline_keyboard: kb } });
}
async function offerDeal(env, o, pre) {
  if (!dealPct(env) || !per30(env) || !o.user || isOwner(env, o.user.id) || o.paid > 0) return;
  const u = await getJ(env, 'user:' + o.user.id); if (!u || u.tester || everPaid(u) || u.dealSent) return;
  u.dealSent = Date.now(); u.deal = { pct: dealPct(env), until: Date.now() + dealHours(env) * 3600000 }; bump(u, 'deals', 1); await putJ(env, 'user:' + u.id, u);
  await say(env, o.chat, (pre ? pre + '\n\n' : '') + `🔥 <b>Liked it?</b> Your first paid video is <b>${u.deal.pct}% off</b> for the next ${dealHours(env)} hours. Videos start at <b>${fromPrice(env, u)}⭐</b>, without the watermark.`, { reply_markup: { inline_keyboard: afterKb(env, o).concat([[{ text: '🎬 Make my next video', callback_data: 'order' }]]).concat(pre ? [[{ text: '🎮 My level', callback_data: 'level' }]] : []) } });
  return true;
}
// ---- where people drop off: the first time each customer reaches a step (shown in /stats)
const FN = ['open', 'song', 'clips', 'placed'];
async function fnStep(env, id, k) { if (!id || isOwner(env, id)) return; const u = await getJ(env, 'user:' + id); if (!u || (u.fn && u.fn[k])) return; u.fn = u.fn || {}; u.fn[k] = Date.now(); await putJ(env, 'user:' + u.id, u); }
// ---- where people come from: t.me/bot?start=s_NAME (/source NAME makes the link, /sources shows how each one does)
const srcOf = p => /^r\d+$/.test(p) ? 'invite' : /^s_[\w-]+$/.test(p) ? p.slice(2).toLowerCase() : /^(sc$|y)/.test(p) ? 'channel' : 'direct';
const styleLink = n => { const x = 'y' + b64u(n); return x.length <= 64 ? x : 'sc'; };   // opens the bot with that style already picked
const b64u = x => btoa(String.fromCharCode(...new TextEncoder().encode(x))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = x => { try { return new TextDecoder().decode(Uint8Array.from(atob(x.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))); } catch (e) { return ''; } };
// ---- happy hour: free 15 s videos, one per person, limited spots, full watermark (/happyhour MINUTES SPOTS)
const HAPPY_SECS = 15;
async function happyNow(env) { const h = await getJ(env, 'happy'); return h && h.until > Date.now() && h.left > 0 ? h : null; }
async function happyFor(env, u) { const h = await happyNow(env); return h && u && !u.tester && u.happyUsed !== h.id ? h : null; }
const minsLeft = h => Math.max(1, Math.round((h.until - Date.now()) / 60000));
// ---- the quick way: after the song and files, one tap makes the free video with the recommended style and format
const quickOn = env => String(env.QUICK ?? '1') !== '0';
async function quickPick(env, u) {
  const L = await allPresets(env), find = n => n && L.find(x => normName(x) === normName(n));
  const want = find(u && u.wantStyle), locked = want && levelsOn(env) && u && u.trialUsed && styleLv(env, L, want) > lvOf(lvInit(u).xp);
  return { preset: (!locked && want) || find(recStyle(env)) || L[0], shape: recShape(env) || 'v' };
}
// ---- 🎁 gifts: one free video without a watermark, any style, up to N seconds. /gift USER_ID 60 [your words] gives it, /code 60 [NAME] makes a one-time code
const giftOf = (u, d) => u && u.gift && !(d && (d.custom || d.tester)) ? u.gift : null;
const giftTxt = s => `You have a <b>free ${s} s video without a watermark</b>, in any style. Send your song and clips, and tap the 🎁 button when we ask for the length.`;
const GIFT_KB = { reply_markup: { inline_keyboard: [[{ text: '🎁 Make my gift video', callback_data: 'order' }]] } };
const giftSecs = (env, x) => Math.max(10, Math.min(maxSecs(env), Math.round(Number(x)) || 60));
async function giftDraft(env, id, s) { const d = await getJ(env, 'draft:' + id); if (!d || d.custom || d.tester) return; d.trial = false; d.freeS = s; delete d.trialUse; await putJ(env, 'draft:' + id, d, 86400); if (d.step === 'length') await askLength(env, d); }   // an order they already started can use it
async function giftCmd(env, chat, t, wh) {   // /gift USER_ID [SECONDS] [your words]
  const m = /^\/gift(?:@\w+)?\s+(\d{4,})(?:\s+(\d{1,3})(?=\s|$))?\s*([\s\S]*)$/.exec(t); if (!m) return say(env, chat, 'Use: /gift USER_ID 60 Thank you for inviting so many people!\n(the text is optional; the id is in /top)', wh);
  const u = await getJ(env, 'user:' + m[1]); if (!u) return say(env, chat, `No customer with id ${m[1]}.`, wh); if (u.gift) return say(env, chat, `${esc(u.name || u.id)} already has a gift waiting (${u.gift.s} s).`, wh);
  const s = giftSecs(env, m[2]); u.gift = { s, at: Date.now() }; await putJ(env, 'user:' + u.id, u);
  if (m[3].trim()) await TG(env, 'sendMessage', { chat_id: u.id, text: '💌 ' + m[3].trim().slice(0, 1500) });
  const r = await say(env, u.id, '🎁 <b>A gift for you!</b>\n' + giftTxt(s), GIFT_KB); await giftDraft(env, u.id, s);
  return say(env, chat, r && r.ok === false ? `⚠️ The gift is saved, but the message didn't reach ${esc(u.name || u.id)}: ${esc(r.description || '')}` : `🎁 Sent! ${esc(u.name || u.id)} has a free ${s} s video without a watermark. /user ${u.id} shows if it's used.`, wh);
}
async function msgCmd(env, m, t, wh) {   // /msg USER_ID TEXT, or /msg USER_ID as a reply to a photo, video or message: goes to them as the bot
  const chat = m.chat.id, x = /^\/msg(?:@\w+)?\s+(\d{4,})\s*([\s\S]*)$/.exec(t), R = m.reply_to_message && !m.reply_to_message.forum_topic_created ? m.reply_to_message : null, txt = x ? x[2].trim() : '';
  if (!x || (!txt && !R)) return say(env, chat, 'Use: /msg USER_ID Hi, your text here\nFor a photo or video: send it to me first, then reply to it with /msg USER_ID\n(the id is in /top and in the order topic; inside an order topic you can just write)', wh);
  const u = await getJ(env, 'user:' + x[1]); if (!u) return say(env, chat, `No customer with id ${x[1]}. The bot can only write to people who have started it.`, wh);
  let r = R ? await TG(env, 'copyMessage', { chat_id: u.id, from_chat_id: chat, message_id: R.message_id }) : null; if (txt && (!r || r.ok)) r = await TG(env, 'sendMessage', { chat_id: u.id, text: txt.slice(0, 4000) });
  if (!r.ok) return say(env, chat, `⚠️ Not sent to ${esc(u.name || u.id)}: ${/blocked/.test(r.description || '') ? 'they blocked the bot' : esc(r.description || 'Telegram refused it')}.`, wh);
  await putJ(env, 'dm:' + u.id, { chat, th: m.message_thread_id || 0 }, 7 * 86400);
  return say(env, chat, `✅ Sent to ${esc(u.name || u.id)}. If they write back within 7 days, it comes here.`, wh);
}
async function msgBack(env, m, from) {   // they answered a /msg
  const D = await getJ(env, 'dm:' + from.id); if (!D) return false; const to = Object.assign({ chat_id: D.chat }, D.th ? { message_thread_id: D.th } : {});
  await TG(env, 'sendMessage', Object.assign({ parse_mode: 'HTML', text: `💬 ${esc(from.first_name || 'Customer')} (<code>${from.id}</code>) wrote back:` }, to));
  const r = await TG(env, 'copyMessage', Object.assign({ from_chat_id: m.chat.id, message_id: m.message_id }, to)); if (!r.ok) return false;
  try { await TG(env, 'setMessageReaction', { chat_id: m.chat.id, message_id: m.message_id, reaction: [{ type: 'emoji', emoji: '👍' }] }); } catch (e) {} return true;
}
async function codeCmd(env, chat, t, wh) {   // /code [SECONDS] [NAME]: works once, for whoever uses it first
  const [, a, b] = t.split(/\s+/), named = String((/^\d{1,3}$/.test(a || '') ? b : a) || '').toUpperCase(), s = giftSecs(env, /^\d{1,3}$/.test(a || '') ? a : 60);
  if (named && !/^[A-Z0-9_-]{5,24}$/.test(named)) return say(env, chat, 'A code needs 5 to 24 letters or numbers, without spaces. Example: /code 60 THANKYOU95', wh);
  const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', code = named || 'GIFT-' + [...crypto.getRandomValues(new Uint8Array(8))].map(x => abc[x % abc.length]).join(''); if (await env.ORDERS.get('gcode:' + code)) return say(env, chat, `The code ${code} exists already. Pick another name.`, wh);
  await putJ(env, 'gcode:' + code, { s, at: Date.now() }, 30 * 86400); const bn = await botName(env);
  return say(env, chat, `🎁 <b>One free ${s} s video without a watermark</b>\nCode: <code>${code}</code>${bn ? `\nLink: https://t.me/${bn}?start=g_${code}` : ''}\n\nThey tap the link, or send the code to the bot. It works once, for whoever uses it first, and lasts 30 days.`, wh);
}
async function redeem(env, chat, from, code) {   // true = it was a gift code
  code = String(code).toUpperCase(); const k = 'gcode:' + code, g = env.ORDERS.fresh ? JSON.parse(await env.ORDERS.fresh(k) || 'null') : await getJ(env, k); if (!g) return false;
  if (g.used) { await say(env, chat, '🎁 That gift code was already used.'); return true; }
  const u = await userRec(env, from); if (u.gift) { await say(env, chat, '🎁 You already have a gift. Use that one first, then this code.'); return true; }
  g.used = from.id; await putJ(env, k, g, 30 * 86400); u.gift = { s: g.s, at: Date.now(), code }; await saveUser(env, u);
  await say(env, chat, '🎁 <b>Code accepted!</b>\n' + giftTxt(g.s), GIFT_KB); await giftDraft(env, chat, g.s);
  if (!isOwner(env, from.id)) await say(env, env.OWNER_ID, `🎁 ${esc(from.first_name || 'Someone')} (<code>${from.id}</code>) used the code ${code}.`); return true;
}
async function goLv(env, d, u) {   // order the free video of their level
  const f = await lvFree(env, u); if (!f || !f.ok) { if (f) await say(env, d.chat, lvWhy(f)); return askLength(env, d); }
  const dur = Math.floor((d.song && d.song.dur) || 0); d.lvFree = true; d.lv = f.n; d.free = true; d.priority = false; d.seconds = dur ? Math.min(f.s, dur) : f.s; return checkout(env, d);
}
// ---- 🔁 templates: one of your finished edits, made again with a customer's own photos and videos. Every cut, panel, ramp and effect stays
// tpls = [{ id, name, song, secs, shape, n (different files in the original), pv (preview), price, at, sold, off }] · tpl:e:<id> = the saved edit
const TPL_MIN = 385;   // about $5 for you; a longer edit costs at least what a normal video of that length costs
const tplsOf = async env => (await getJ(env, 'tpls')) || [];
const tplLive = async env => per30(env) > 0 ? (await tplsOf(env)).filter(t => !t.off) : [];
const tplPrice = (env, t) => t.price > 0 ? t.price : Math.max(TPL_MIN, priceFor(env, t.secs));
const tplFew = t => Math.max(3, Math.min(10, Math.ceil((t.n || 10) / 3)));
const tplRow = async env => (await tplLive(env)).length ? [[{ text: '🔁 Same edit, your media', callback_data: 'tpls' }]] : [];
async function templateCmd(env, m, chat, t, wh) {
  const out = x => TG(env, 'sendMessage', Object.assign({ chat_id: chat, text: x, parse_mode: 'HTML', disable_web_page_preview: true }, wh || {})), cmd = t.split(/\s+/)[0].split('@')[0], L = await tplsOf(env); let name = t.split(/\s+/).slice(1).join(' ').trim();
  const find = n => L.find(x => x.name.toLowerCase() === String(n).toLowerCase());
  if (cmd === '/template_off' || cmd === '/template_on') { const x = find(name); if (!x) return out('No template with that name. /templates shows them.'); if (cmd === '/template_off') x.off = true; else delete x.off; await putJ(env, 'tpls', L); return out(`${x.off ? '🙈' : '✅'} <b>${esc(x.name)}</b> is ${x.off ? 'hidden from customers' : 'on sale again'}.`); }
  if (cmd === '/template_price') { const w = name.split(/\s+/), v = Number(w.pop()), x = find(w.join(' ')); if (!x || !(v >= 0)) return out('Use: /template_price NAME 385 (0 = automatic)'); if (v > 0) x.price = Math.min(10000, Math.round(v)); else delete x.price; await putJ(env, 'tpls', L); return out(`💰 <b>${esc(x.name)}</b>: ${tplPrice(env, x)}⭐`); }
  if (cmd === '/templates' || !name) return out((L.length ? `🔁 <b>Templates</b>\n${L.map(x => `${x.off ? '🙈' : '✅'} <b>${esc(x.name)}</b>: ${x.secs} s, ${SHAPES[x.shape][0]}, ${tplPrice(env, x)}⭐, sold ${x.sold || 0}`).join('\n')}\n\n` : '🔁 No templates yet.\n\n') + '<b>To add one:</b> make an edit of your own, then send /template NAME. As a reply to a finished edit, it uses that one.\n/template_price NAME 385 · /template_off NAME · /template_on NAME');
  name = name.replace(/[<>&]/g, '').slice(0, 30); const rp = m.reply_to_message && !m.reply_to_message.forum_topic_created && (m.reply_to_message.video || m.reply_to_message.document || m.reply_to_message.animation) ? m.reply_to_message : null;
  let src = null, key = ''; if (rp) { const f = await findMine(env, '', rp); if (f.e) { src = f.e; key = 'mine:' + src.k; } else if (f.order) { const o = await getJ(env, 'order:' + f.order); if (o && o.own) { src = o; key = o.id; } } if (!src) return out('That is not one of your own edits (or it was made too long ago). A template has to be your own edit, because customers see its video as the preview.'); }
  else { src = await getJ(env, 'mine:last'); key = src && src.k ? 'mine:' + src.k : ''; }
  const data = src && key ? await env.ORDERS.get('edit:' + key) : null, info = data ? await getJ(env, 'einfo:' + key) : null;
  if (!data || !info) return out('This edit was made before templates existed, so its cuts were not saved. Make it once more (🔁 Redo) with the newest page, then send /template NAME.');
  if (info.duo) return out('Babecock edits can\'t be templates: they need two sorted groups of clips.');
  const rf = src.result; if (!rf || !rf.file_id) return out('The finished video of that edit is gone. Make it once more, then send /template NAME.');
  const old = find(name), id = old ? old.id : newId(), T = Object.assign(old || {}, { id, name, song: src.song, secs: info.s, shape: info.w > info.h * 1.1 ? 'h' : info.h > info.w * 1.1 ? 'v' : 'q', n: info.n, pv: rf, at: Date.now() }); delete T.off; if (src.bpm !== undefined) T.bpm = src.bpm;
  await env.ORDERS.put('tpl:e:' + id, data); if (!old) L.push(T); await putJ(env, 'tpls', L);
  return out(`🔁 <b>${esc(name)}</b> is ${old ? 'updated' : 'on sale'}!\n${T.secs} s, ${SHAPES[T.shape][0]}, ${T.n} different files in the original · <b>${tplPrice(env, T)}⭐</b>\n\nCustomers find it under /start → 🔁 Same edit, your media, and see your finished video as the preview.\n/template_price ${esc(name)} STARS changes the price · /template_off ${esc(name)} hides it`);
}
async function tplList(env, chat) {
  const L = await tplLive(env); if (!L.length) return say(env, chat, 'There are no ready-made edits right now. /order makes you a new one.');
  return say(env, chat, '🔁 <b>Same edit, your media</b>\nPick an edit you like. We make it again with your own photos and videos: the same cuts, effects and song.', { reply_markup: { inline_keyboard: L.slice(0, 20).map(t => [{ text: `${t.name} · ${t.secs} s · ${tplPrice(env, t)}⭐`, callback_data: 'tpl:' + t.id }]) } });
}
async function tplShow(env, chat, id) {
  const t = (await tplLive(env)).find(x => x.id === id); if (!t) return tplList(env, chat);
  const v = t.pv.kind === 'video';
  return TG(env, v ? 'sendVideo' : 'sendDocument', { chat_id: chat, [v ? 'video' : 'document']: t.pv.file_id, protect_content: true, parse_mode: 'HTML', caption: `🔁 <b>${esc(t.name)}</b>\nLength: ${t.secs} s, ${SHAPES[t.shape][0]}\nSong: ${esc(t.song.name || '')}\nPrice: <b>${tplPrice(env, t)}⭐</b>, no watermark\n\nYou send your photos and videos, everything else stays the same.`, reply_markup: { inline_keyboard: [[{ text: '✅ Make it with my media', callback_data: 'tplgo:' + t.id }], [{ text: '⬅️ Other edits', callback_data: 'tpls' }]] } });
}
async function tplStart(env, chat, from, id) {
  const t = (await tplLive(env)).find(x => x.id === id); if (!t) return tplList(env, chat);
  const u = await onStart(env, from, ''), own = isOwner(env, from.id);
  if (!u.agreed && !own) return say(env, chat, TERMS, { reply_markup: { inline_keyboard: [[{ text: '✅ I agree', callback_data: 'tplok:' + id }]] } });
  const d = { id: newId(), chat, user: { id: from.id, first_name: from.first_name, username: from.username }, step: 'clips', clips: [], created: Date.now(), at: Date.now(), custom: false, trial: false, tester: !!u.tester, own: own || undefined, tpl: t.id, tplPrice: tplPrice(env, t), tplN: t.n, tplMin: tplFew(t), song: t.song, seconds: t.secs, shape: t.shape, preset: t.name, payOnly: true };
  if (t.bpm !== undefined) d.bpm = t.bpm; await putJ(env, 'draft:' + chat, d, 86400);
  return say(env, chat, `🔁 <b>${esc(t.name)}</b> ✔️\nNow send your photos and videos: at least <b>${d.tplMin}</b>. The original uses ${t.n} different ones, so the more you send, the less they repeat.\nVideos look best, up to 20 MB each.`);
}
async function tplDone(env, d) {
  if ((d.clips || []).length < d.tplMin) return say(env, d.chat, `This edit needs at least <b>${d.tplMin}</b> photos or videos. You have sent ${(d.clips || []).length}.`);
  const t = (await tplLive(env)).find(x => x.id === d.tpl); if (!t) { await env.ORDERS.delete('draft:' + d.chat); return say(env, d.chat, 'Sorry, that edit is no longer available. /order makes you a new one.'); }
  d.tplPrice = tplPrice(env, t); return checkout(env, d);
}
async function tplTap(env, q) {
  const [k, id] = q.data.split(':'), chat = q.message.chat.id; if (k === 'tpls') return tplList(env, chat); if (k === 'tpl') return tplShow(env, chat, id);
  if (k === 'tplok') { const u = await userRec(env, q.from); if (!u.agreed) { u.agreed = Date.now(); await saveUser(env, u); } try { await TG(env, 'editMessageReplyMarkup', { chat_id: chat, message_id: q.message.message_id, reply_markup: { inline_keyboard: [[{ text: '✅ Agreed', callback_data: 'noop' }]] } }); } catch (e) {} }
  return tplStart(env, chat, q.from, id);
}
async function afterClips(env, d) {
  if (d.tpl) return tplDone(env, d);
  if (d.step === 'duoadd') return duoDone(env, d);
  if (d.step === 'duo') return askDuo(env, d);
  if (!d.clips || !d.clips.length) return say(env, d.chat, 'Send at least one photo or video first.');
  if (!d.song) return askSong(env, d);
  await fnStep(env, d.user && d.user.id, 'clips');
  if (d.custom || d.tester || !quickOn(env)) return askPreset(env, d);
  const u = await getJ(env, 'user:' + d.user.id); if (giftOf(u, d)) return askPreset(env, d);   // a gift: they pick the style themselves
  const trial = d.trial && !(u && u.trialUsed), h = trial ? null : await happyFor(env, u);
  const lf = trial || h ? null : await lvFree(env, u);
  if (!trial && !h && !(lf && lf.ok)) return askPreset(env, d);
  const q = await quickPick(env, u); if (isDuo(q)) { d.preset = DUO; return askDuo(env, d); }   // it needs its two groups first
  const most = trial ? trialFor(env, u) : h ? HAPPY_SECS : lf.s, sec = d.song.dur ? Math.min(most, Math.floor(d.song.dur)) : most;
  d.step = 'quick'; d.at = Date.now(); await putJ(env, 'draft:' + d.chat, d, 86400);
  const cp = comboPct(env, await getJ(env, 'user:' + d.user.id));   // on a streak: that button comes first
  return say(env, d.chat, `🎉 <b>Ready to go!</b> Files: ${d.clips.length} · Song: ✔️\n\nYour free video: <b>${sec} s</b>, style <b>${esc(q.preset)}</b>, ${SHAPES[q.shape][0]}, with a watermark.\nOne tap and we start. You can also pick everything yourself.`,
    { reply_markup: { inline_keyboard: (cp ? [[{ text: `⛓ Paid video, +${cp}% extra time`, callback_data: 'quick:more' }]] : []).concat([[{ text: '⚡ Make my free video now', callback_data: 'quick:go' }], [{ text: '🎛 Let me choose the style', callback_data: 'quick:more' }]]) } });
}
async function askSong(env, d) {   // we have photos/videos but no song yet
  d.step = 'song'; d.at = Date.now(); await putJ(env, 'draft:' + d.chat, d, 86400);
  if (d.first && ((await getJ(env, 'songs')) || []).length) return say(env, d.chat, '📸 Got it, your files are saved.\n\n🎵 <b>Now pick a song</b> 👇\nOr send us your own: an MP3, or any video with music in it.', { reply_markup: { inline_keyboard: await songKb(env, d) } });
  return say(env, d.chat, '📸 Got it, your files are saved. Now we need a song: send an MP3, or any video with the music in it.', { reply_markup: { inline_keyboard: await songKb(env, d) } });
}
// their first video: your songs right there to tap, no file needed. From the second one on: send a song, with the list behind a button
const isFirst = (u, d) => !(d && (d.custom || d.own)) && !!u && !u.trialUsed && !((u.st && u.st.vids) > 0) && !(u.fd && u.fd.length);
const FIRST_SONGS = 8;
async function songKb(env, d) {
  const rows = [];
  if (d && d.first) { const L = (await getJ(env, 'songs')) || []; if (L.length) {
    L.slice(0, FIRST_SONGS).forEach((x, i) => rows.push([{ text: '🎵 ' + x.name, callback_data: 'sg:' + i }])); if (L.length > FIRST_SONGS) rows.push([{ text: '🎶 More songs', callback_data: 'shelf' }]);
    if ((d.clips || []).some(c => c.kind === 'video' && c.as !== 'animation')) rows.push([{ text: '🔊 Use the sound of my video', callback_data: 'soundclip' }]); return rows; } }
  if ((d.clips || []).some(c => c.kind === 'video' && c.as !== 'animation')) rows.push([{ text: '🔊 Use the sound of my video', callback_data: 'soundclip' }]);
  if (((await getJ(env, 'songs')) || []).length) rows.push([{ text: '🎶 No song? Pick one here', callback_data: 'shelf' }]);
  return rows;
}
function clipFrom(m) {
  let f = null, kind = 'video', as;
  if (m.photo && m.photo.length) { f = m.photo[m.photo.length - 1]; kind = 'photo'; }
  else if (m.animation) { f = m.animation; as = 'animation'; }
  else if (m.video) f = m.video;
  else if (m.document && /^(image|video)\//.test(m.document.mime_type || '')) { f = m.document; as = 'document'; if (/^image/.test(m.document.mime_type)) kind = 'photo'; }
  return f && { f, c: Object.assign({ file_id: f.file_id, uid: f.file_unique_id, kind, name: f.file_name || (kind === 'photo' ? 'photo.jpg' : 'clip.mp4') }, as ? { as } : {}) };
}
// a song or photos/videos sent out of the blue: that's someone trying to order, so start the order with it
async function autoStart(env, m, from, chat) {
  const u = await onStart(env, from, '');
  const tester = !!u.tester, trial = !tester && trialOn(env) && !u.trialUsed && !u.gift;
  const hh = trial || tester ? null : await happyFor(env, u), lf = trial || tester || hh ? null : await lvFree(env, u);
  const d = { id: newId(), chat, user: { id: from.id, first_name: from.first_name, username: from.username }, step: 'song', clips: [], created: Date.now(), at: Date.now(), custom: false, trial, tester, first: !tester && isFirst(u), freeS: tester ? 0 : u.gift ? u.gift.s : freeSecs(env, u, trial, hh, lf) };
  if (!u.agreed) d.held = true;   // nothing goes further until they accept the rules
  await putJ(env, 'draft:' + chat, d, 86400); await fnStep(env, from.id, 'open');
  if (d.held) await say(env, chat, TERMS, { reply_markup: { inline_keyboard: [[{ text: '✅ I agree', callback_data: 'agree:o' }]] } });
  return d;
}
// ---- buy the free video again without the watermark: same song, clips and style, nothing to send again
const unlockBase = env => Math.max(0, Math.round(Number(env.UNLOCK_STARS ?? 99) || 0));
const unlockPrice = (env, o) => { const s2 = Math.max(30, o.seconds || 30); return Math.min(Math.ceil(unlockBase(env) * s2 / 30), Math.ceil(per30(env) * s2 / 30)); };
const canUnlock = (env, o) => !!(o && unlockBase(env) && per30(env) && !o.custom && !(o.paid > 0) && !o.gift && !o.tester && !o.unlocked && o.song && o.clips && o.clips.length && o.status === 'done');
const afterKb = (env, o) => (canUnlock(env, o) ? [[{ text: `💎 No watermark · ${unlockPrice(env, o)}⭐`, callback_data: 'unl:' + o.id }]] : []).concat(o.custom ? [] : [[{ text: '🔁 Same files, new style', callback_data: 'rem:' + o.id }]]);
async function askUnlock(env, chat, from, id) {
  const o = await getJ(env, 'order:' + id);
  if (!o || String(o.user && o.user.id) !== String(from.id) || !canUnlock(env, o)) return say(env, chat, 'That video is no longer available. Send /order to make a new one.');
  const u = await getJ(env, 'user:' + from.id); if (u && !everPaid(u) && !u.starsHelp) { u.starsHelp = Date.now(); await putJ(env, 'user:' + u.id, u); await say(env, chat, STARS_HELP); }
  return TG(env, 'sendInvoice', { chat_id: chat, title: 'Video without the watermark', description: 'Your video made again with the same song, files and style, without the watermark.', payload: 'u:' + o.id, currency: 'XTR', prices: [{ label: 'No watermark', amount: unlockPrice(env, o) }] });
}
async function remix(env, chat, from, id) {   // same song and files, another style: goes straight to picking the style
  const o = await getJ(env, 'order:' + id);
  if (!o || String(o.user && o.user.id) !== String(from.id) || !o.song || !(o.clips || []).length) return say(env, chat, 'That video is no longer available. Send /order to make a new one.');
  const u = await onStart(env, from, '');
  const d = { id: newId(), chat, user: { id: from.id, first_name: from.first_name, username: from.username }, song: o.song, clips: o.clips.filter(c => !c.declined), created: Date.now(), at: Date.now(), custom: false, trial: false, tester: !!u.tester, remixOf: o.id };
  return askPreset(env, d);
}
// follow-ups, run every ~10 min while the Station is open: a nudge for people who never made their free video, a reminder before the deal ends, then one question
let CTX = null;   // the request's context, so background jobs can finish after the reply
const FU = { cart: '🛒 unfinished order', levels: '🎮 levels news', nudge: '🎁 free-video reminder', ask0: '❓ "what stopped you?"', deal: '🔥 first-order deal', remind: '⏳ deal-ending reminder', unlock: '💎 no-watermark offer', survey: '📝 survey', streak: '⛓ streak reminder' };
const fuParts = tally => Object.keys(tally).filter(k => tally[k]).map(k => `${tally[k]} ${FU[k]}${tally[k] === 1 || k === 'ask0' || k === 'levels' ? '' : 's'}`).join(', ');
// the job notes where it is ('fu:step'), so /stats can say where it stopped if it doesn't finish
const fuStep = async (env, s, n) => { await putJ(env, 'fu:step', { at: Date.now(), s, n }); if (env.ORDERS.flush) await env.ORDERS.flush(); };
async function followups(env, force) {
  try { return await followupsRun(env, force); } catch (e) { try { await fuStep(env, 'error: ' + String(e && e.message || e).slice(0, 150)); } catch (x) {} throw e; }
}
async function followupsRun(env, force) {
  if (env.FOLLOWUPS === '0') return { off: true };
  const S = env.ORDERS, fresh = async k => { try { return JSON.parse((S.fresh ? await S.fresh(k) : await S.get(k)) || 'null'); } catch (e) { return null; } };
  const last = Number(await S.get('fu:last')) || 0; if (!force && Date.now() - last < 540000) return { skipped: true };   // 9 min, so the 10-minute timer never misses a round by a few seconds
  const an = await fresh('ann'); if (an && an.state === 'go') return { busy: true };   // an announcement is going out: nobody gets two messages
  await S.put('fu:last', String(Date.now())); if (S.flush) await S.flush();
  // 150 people per round, then the next 150: reading everyone at once is too much for one free Cloudflare run
  const every = (await S.list({ prefix: 'user:' })).keys.map(k => k.name).filter(k => /^user:\d+$/.test(k)).sort(), at0 = Number(await S.get('fu:pos')) || 0, p0 = at0 < every.length ? at0 : 0, names = every.slice(p0, p0 + 150);
  await S.put('fu:pos', String(p0 + 150 < every.length ? p0 + 150 : 0)); await fuStep(env, 'reading people', p0);
  const all = []; if (S.getMany) { const g = await S.getMany(names); for (const k of names) { try { const v = JSON.parse(g.get(k) || 'null'); if (v && v.id) all.push(v); } catch (e) {} } } else for (const k of names) { const v = await getJ(env, k); if (v) all.push(v); }
  const now = Date.now(), H = 3600000, users = all.filter(u => !isOwner(env, u.id) && !u.tester && !u.hush && !u.gone);
  const mineIds = new Set(names.map(k => k.slice(5))), dk = (await S.list({ prefix: 'draft:' })).keys.map(k => k.name).filter(k => mineIds.has(k.slice(6))), drafts = new Set(dk.map(k => k.slice(6))), dv = S.getMany ? await S.getMany(dk) : null, lastFree = (await getJ(env, 'lastfree')) || {};
  const byUser = {}; for (const o of await listOpen(env)) if (o.user) (byUser[o.user.id] = byUser[o.user.id] || []).push(o);
  const making = [[{ text: '🎬 Make my video', callback_data: 'order' }]], next = [[{ text: '🎬 Make my next video', callback_data: 'order' }]];
  // what this person should get now, if anything: [kind, text, buttons]; marks it on u
  const pick = async (u, now2) => {
    const mine = byUser[u.id] || [], vids = (u.st && u.st.vids) || 0, busy = mine.some(o => !['done', 'cancelled', 'failed'].includes(o.status) && !(['replace', 'resong', 'quote'].includes(o.status) && now - ((o.stAt && o.stAt[1]) || o.created || 0) > 48 * H));   // a failed one, or one they left waiting for days, doesn't count
    if (dealFor(u) && u.deal.until - now < 4 * H && !u.deal.reminded) { u.deal.reminded = now; return ['remind', `⏳ Your ${u.deal.pct}% off ends in about ${Math.max(1, Math.round((u.deal.until - now) / H))} hours. Videos start at <b>${fromPrice(env, u)}⭐</b>.`, next]; }
    if (now - Math.max(u.lastAuto || 0, u.dealSent || 0, u.nudged || 0, u.surveyed || 0) < 20 * H) return null;   // never more than about one a day
    if (drafts.has(String(u.id))) {   // started an order and left it
      const d = now2 || !dv ? await fresh('draft:' + u.id) : JSON.parse(dv.get('draft:' + u.id) || 'null'), idle = d ? now - (d.at || d.created || now) : 0;
      if (d && ['song', 'clips', 'quick', 'duo', 'duoadd', 'preset', 'shape', 'look', 'adv', 'length', 'speed', 'pay'].includes(d.step) && u.cart !== d.id) {
        if (idle < 0.75 * H) return null;   // probably still at it
        u.cart = d.id;
        if (d.held) return ['cart', '👋 Your files are saved. Accept the rules and we can start on your video.', [[{ text: '✅ I agree', callback_data: 'agree:o' }]]];
        if (d.step === 'song') return ['cart', '👋 Your video is waiting for a song. An MP3, a video with music or even a screen recording of the song works.', [...(await songKb(env, d)), [{ text: '✖ Start over', callback_data: 'order' }]]];
        return ['cart', '👋 Your video is almost ready: your song and files are saved. Want to finish it?', [[{ text: '▶ Finish my video', callback_data: 'done' }], [{ text: '✖ Start over', callback_data: 'order' }]]];
      }
    }
    if (busy) return null;
    if (comboOf(env, u) && u.combo.until - now < 10 * H && !u.combo.told) { u.combo.told = now; return ['streak', `⛓ Your <b>+${comboPct(env, u)}% extra time</b> ends in about ${Math.max(1, Math.round((u.combo.until - now) / H))} hours. Order before then to use it and keep your streak.`, next]; }
    if (trialOn(env) && !u.trialUsed && !vids && !u.nudged && u.joined && now - u.joined > 2 * H && now - u.joined < 14 * 24 * H) { u.nudged = now; return ['nudge', '🎁 Your <b>free video</b> is still waiting! Send a song and a few photos or videos and we\'ll cut them to the beat.', making]; }
    if (trialOn(env) && !u.trialUsed && !vids && u.nudged && !u.asked0 && now - (u.joined || now) < 30 * 24 * H) { u.asked0 = now; return ['ask0', 'Quick question: what stopped you from making your free video? One tap helps us fix it 🙏', [[{ text: '🎵 I don\'t have the song file', callback_data: 'ask0:song' }], [{ text: '📁 I don\'t have clips', callback_data: 'ask0:clips' }, { text: '🤔 It was confusing', callback_data: 'ask0:how' }], [{ text: '👀 I was just looking', callback_data: 'ask0:look' }]]]; }
    if (levelsOn(env) && (vids || u.trialUsed) && !u.lvTold) { u.lvTold = now; lvInit(u); return ['levels', `🎮 <b>New: free videos every day!</b>\nEvery video gives you XP, and higher levels make longer free ones. What you did before already counts:\n\n${lvBar(u)}`, lvKb()]; }
    if (everPaid(u)) return null;
    if (dealPct(env) && per30(env) && (vids || u.trialUsed) && !u.dealSent) {   // got free videos before deals existed: offer it once now
      u.dealSent = now; u.deal = { pct: dealPct(env), until: now + dealHours(env) * H }; bump(u, 'deals', 1);
      return ['deal', `🔥 <b>Liked it?</b> Your first paid video is <b>${u.deal.pct}% off</b> for the next ${dealHours(env)} hours. Videos start at <b>${fromPrice(env, u)}⭐</b>, without the watermark.`, next];
    }
    if (u.deal && u.deal.until < now && !u.surveyed && now - u.deal.until < 10 * 24 * H) { u.surveyed = now; return ['survey', 'Quick question: what stopped you from getting another video?', [[{ text: '💰 Too expensive', callback_data: 'why:price' }, { text: '⭐ Not sure how to pay', callback_data: 'why:stars' }], [{ text: '👎 Didn\'t love the video', callback_data: 'why:quality' }, { text: '⏳ Maybe later', callback_data: 'why:later' }], [{ text: '🎮 The free ones are enough', callback_data: 'why:free' }]]]; }
    if (!u.unlockAsked && !dealFor(u)) { const o = lastFree[u.id] ? await getJ(env, 'order:' + lastFree[u.id]) : null; if (o && canUnlock(env, o) && !o.unlockSeen) { u.unlockAsked = now; return ['unlock', `💎 Want your last video <b>without the watermark</b>? We still have your song and files: one tap, ${unlockPrice(env, o)}⭐, nothing to send again.`, afterKb(env, o)]; } }
    return null;
  };
  await fuStep(env, 'choosing', p0); let sent = 0, copied = 0; const tally = {}; for (const k of Object.keys(FU)) tally[k] = 0;
  for (const u0 of users) {
    if (sent >= 5) break;   // a few each run, the bot can only make so many calls at once
    if (!(await pick(Object.assign({}, u0, u0.deal && { deal: Object.assign({}, u0.deal) }, u0.combo && { combo: Object.assign({}, u0.combo) }, u0.st && { st: Object.assign({}, u0.st) })))) continue;   // nothing for them (checked on a copy, no extra reads)
    if (env.RAW_KV && env.RAW_KV !== S) {   // an earlier timer run saved its "already sent" marks in the old storage: respect them
      try { const old = JSON.parse((await env.RAW_KV.get('user:' + u0.id)) || 'null'), f = old && await fresh('user:' + u0.id); let ch = false; if (f) { for (const k of ['nudged', 'dealSent', 'surveyed']) if (old[k] && !f[k]) { f[k] = old[k]; ch = true; } if (old.deal && !f.deal) { f.deal = old.deal; ch = true; } if (ch) { await putJ(env, 'user:' + f.id, f); if (S.flush) await S.flush(); copied++; } } } catch (e) {}
    }
    const u = await fresh('user:' + u0.id); if (!u || u.hush) continue;   // read again right now: they may have ordered or paid since
    const g = await pick(u, true); if (!g || await S.get('block:' + u.id)) continue;
    if (g[0] !== 'remind') u.lastAuto = now;
    await putJ(env, 'user:' + u.id, u); if (S.flush) await S.flush();
    let r = null; try { r = await say(env, u.id, g[1], { reply_markup: { inline_keyboard: g[2].concat([[{ text: '🔕 No more reminders', callback_data: 'hush' }]]) } }); } catch (e) {}
    if (r && r.ok === false && r.error_code === 403) { u.gone = now; await putJ(env, 'user:' + u.id, u); if (S.flush) await S.flush(); continue; }   // they blocked the bot: never try again
    sent++; tally[g[0]]++;
  }
  if (sent && env.FOLLOWUP_REPORT !== '0' && !force) {   // a quiet note to you: what went out this round
    try { await TG(env, 'sendMessage', { chat_id: env.OWNER_ID, text: `📬 Sent ${sent} follow-up${sent === 1 ? '' : 's'}: ${fuParts(tally)}. (/stats for totals)`, disable_notification: true }); } catch (e) {}
  }
  await putJ(env, 'fu:done', { at: Date.now(), sent }); await fuStep(env, 'done', p0); return { sent, copied, tally, from: p0 + 1, to: Math.min(every.length, p0 + 150), of: every.length };
}
// ---- /announce: one message to everyone who started the bot, each in their language. You see it first; nothing goes out until you tap Send.
const ANN = env => { const n = freeCap(env); return {
  en: `🎮 <b>New: free videos every day!</b>\n\n🎬 Up to ${n} free videos a day, one at a time\n✨ Every video gives you XP\n⬆️ Higher level = longer free videos (up to 30 s) and more styles\n\nWhat you did before already counts. Tap 🎮 to see your level.`,
  es: `🎮 <b>Nuevo: ¡videos gratis todos los días!</b>\n\n🎬 Hasta ${n} videos gratis al día, uno a la vez\n✨ Cada video te da XP\n⬆️ Más nivel = videos gratis más largos (hasta 30 s) y más estilos\n\nLo que ya hiciste cuenta. Toca 🎮 para ver tu nivel.`,
  ru: `🎮 <b>Новое: бесплатные видео каждый день!</b>\n\n🎬 До ${n} бесплатных видео в день, по одному\n✨ За каждое видео вы получаете XP\n⬆️ Выше уровень = бесплатные видео длиннее (до 30 с) и больше стилей\n\nВсё, что было раньше, уже засчитано. Нажмите 🎮, чтобы увидеть свой уровень.`,
  pt: `🎮 <b>Novo: vídeos grátis todo dia!</b>\n\n🎬 Até ${n} vídeos grátis por dia, um de cada vez\n✨ Cada vídeo dá XP\n⬆️ Nível mais alto = vídeos grátis mais longos (até 30 s) e mais estilos\n\nO que você já fez conta. Toque em 🎮 para ver seu nível.` }; };
const annKb = env => ({ inline_keyboard: [[{ text: '🎬 Make my video', callback_data: 'order' }].concat(levelsOn(env) ? [{ text: '🎮 My level', callback_data: 'level' }] : []), [{ text: '🔕 No more reminders', callback_data: 'hush' }]] });
function annSend(env, a, l, chat) {
  const text = a.texts[l] || a.texts.en, md = a.media && (a.media[l] || a.media.en), b = { chat_id: chat, parse_mode: 'HTML', reply_markup: annKb(env) };
  return md ? TG(env, md.kind === 'photo' ? 'sendPhoto' : 'sendVideo', Object.assign(b, { [md.kind === 'photo' ? 'photo' : 'video']: md.id, caption: text }, md.kind === 'photo' ? {} : { supports_streaming: true, width: md.w, height: md.h })) : TG(env, 'sendMessage', Object.assign(b, { text }));
}
const annWho = async env => (await allUsers(env)).filter(u => !isOwner(env, u.id) && !u.gone && !u.hush);
async function announceCmd(env, m, chat, t) {
  const arg = t.replace(/^\/announce\S*/, '').trim(), cur = await getJ(env, 'ann');
  if (/^(stop|off)$/i.test(arg)) { await env.ORDERS.delete('ann'); return say(env, chat, cur && cur.state === 'go' ? `📣 Stopped. It had reached ${cur.sent} of ${cur.ids.length}.` : '📣 No announcement is waiting.'); }
  if (cur && cur.state === 'go') return say(env, chat, `📣 An announcement is going out: ${cur.pos} of ${cur.ids.length} done. /announce stop ends it.`);
  const a = { id: newId(), state: 'draft', texts: {}, media: null }, R = m.reply_to_message, src = [m, R].find(x => x && (x.video || x.animation || x.photo));
  if (src) { const v = src.video || src.animation, one = v ? { kind: 'video', id: v.file_id, w: v.width, h: v.height } : { kind: 'photo', id: src.photo[src.photo.length - 1].file_id }; a.media = { en: one }; }
  if (arg) {
    let l = 'en'; for (const line of arg.split('\n')) { const k = line.match(/^\s*(en|es|ru|pt)\s*:\s*(.*)$/i); if (k) { l = k[1].toLowerCase(); a.texts[l] = k[2]; } else a.texts[l] = (a.texts[l] ? a.texts[l] + '\n' : '') + line; }
    for (const k of Object.keys(a.texts)) a.texts[k] = esc(a.texts[k].trim());
    if (!a.texts.en) return say(env, chat, 'I need the English text too: people whose language has no text get that one.\n\n/announce en: Hello\nes: Hola\nru: Привет\npt: Olá');
  } else {   // the ready-made one: levels, with its video per language
    a.levels = true; a.texts = ANN(env); const base = String(env.APP_URL || '').split(/[?#]/)[0].replace(/[^/]*$/, '');
    if (!a.media) { a.media = {}; for (const l of ['en', 'es', 'ru', 'pt']) a.media[l] = { kind: 'video', id: base + 'announce-' + l + '.mp4', w: 1080, h: 1350 }; }
  }
  const cnt = {}, who = await annWho(env); who.forEach(u => { const l = u.lang || autoLang(u.lc); cnt[l] = (cnt[l] || 0) + 1; });
  let miss = 0;
  for (const l of ['en', 'es', 'ru', 'pt'].filter(x => a.texts[x])) {   // your preview, exactly as people get it (and it keeps Telegram's copy of each video)
    const r = await annSend(env, a, l, chat), f = r && r.result && (r.result.video || r.result.animation);
    if (r && r.ok && f && a.media && a.media[l]) a.media[l].id = f.file_id;
    if (!r || !r.ok) { miss++; if (a.media) { if (a.media[l] && l !== 'en') delete a.media[l]; else if (l === 'en') a.media = null; } }
  }
  await putJ(env, 'ann', a, 86400);
  return say(env, chat, `👆 That is what people will get.${miss ? '\n⚠️ A video could not be loaded, so that version goes out without it. Are the announce-….mp4 files on GitHub? Fix it and send /announce again.' : ''}\n\n📣 Send it to <b>${who.length}</b> people? (${Object.keys(cnt).map(l => `${LANGS[l] || l} ${cnt[l]}`).join(' · ')})\nPeople who blocked the bot or muted reminders are left out.`, { reply_markup: { inline_keyboard: [[{ text: `📣 Send to ${who.length}`, callback_data: 'ann:go:' + a.id }], [{ text: '✖ Cancel', callback_data: 'ann:no:' + a.id }]] } });
}
async function annTap(env, q) {
  const [, w, id] = q.data.split(':'), chat = q.message.chat.id, a = await getJ(env, 'ann');
  try { await TG(env, 'editMessageReplyMarkup', { chat_id: chat, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } }); } catch (e) {}
  if (!a || a.id !== id || a.state !== 'draft') return say(env, chat, 'That announcement was already sent or cancelled.');
  if (w === 'no') { await env.ORDERS.delete('ann'); return say(env, chat, '✖ Cancelled, nothing was sent.'); }
  Object.assign(a, { state: 'go', ids: (await annWho(env)).map(u => u.id), pos: 0, sent: 0, lost: 0, at: Date.now() }); await putJ(env, 'ann', a, 7 * 86400); if (env.ORDERS.flush) await env.ORDERS.flush();
  await say(env, chat, `📣 Sending to ${a.ids.length} people, 25 at a time. I'll tell you when it's done. /announce stop ends it early.`);
  return annRun(env, true);
}
async function annRun(env, now) {   // the next 25 people (from the timer, the Station's check-ins and your tap)
  const S = env.ORDERS, fresh = async k => { try { return JSON.parse((S.fresh ? await S.fresh(k) : await S.get(k)) || 'null'); } catch (e) { return null; } };
  const a = await fresh('ann'); if (!a || a.state !== 'go' || (!now && Date.now() - (a.last || 0) < 25000)) return;
  const from = a.pos, part = a.ids.slice(from, from + 25); a.pos = from + part.length; a.last = Date.now();   // claimed and saved before sending: nobody can get it twice
  const got = S.getMany ? await S.getMany(part.map(i => 'user:' + i)) : null, L = [];
  for (const i of part) { let u = null; try { u = got ? JSON.parse(got.get('user:' + i) || 'null') : await getJ(env, 'user:' + i); } catch (e) {} if (!u || u.hush || u.gone) continue; u.lastAuto = Date.now(); if (a.levels) u.lvTold = u.lvTold || Date.now(); await putJ(env, 'user:' + i, u); L.push({ i, l: u.lang || autoLang(u.lc) }); }
  await putJ(env, 'ann', a, 7 * 86400); if (S.flush) await S.flush();
  let ok = 0, lost = 0, back = -1; const gone = [];
  for (let k = 0; k < L.length; k++) {
    let r = null; try { r = await annSend(env, a, L[k].l, L[k].i); if (r && !r.ok && r.error_code === 429) { await waitTG(r); r = await annSend(env, a, L[k].l, L[k].i); } } catch (e) {}
    if (r && r.ok) ok++; else if (r && r.error_code === 429) { back = part.indexOf(L[k].i); break; } else { lost++; if (r && r.error_code === 403) gone.push(L[k].i); }
  }
  for (const i of gone) { const u = await fresh('user:' + i); if (u) { u.gone = Date.now(); await putJ(env, 'user:' + i, u); } }
  const b = await fresh('ann'); if (!b || b.id !== a.id) return;   // stopped meanwhile
  b.sent += ok; b.lost += lost; if (back >= 0) b.pos = from + back;   // Telegram asked to slow down: continue from there next round
  if (b.pos >= b.ids.length) { b.state = 'done'; try { await TG(env, 'sendMessage', { chat_id: env.OWNER_ID, parse_mode: 'HTML', text: `📣 <b>Announcement done.</b> Delivered to ${b.sent} of ${b.ids.length} people.${b.lost ? ` ${b.lost} could not be reached (most have blocked the bot).` : ''}` }); } catch (e) {} }
  await putJ(env, 'ann', b, 7 * 86400); if (S.flush) await S.flush();
}
async function ask0Answer(env, q) {   // why someone never made the free video: tell you, and help with exactly that
  const k = q.data.slice(5), chat = q.message.chat.id, u = await getJ(env, 'user:' + q.from.id), T = { song: '🎵 no song file', clips: '📁 no clips', how: '🤔 confusing', look: '👀 just looking' };
  if (!T[k]) return;
  if (u && !u.why0) { u.why0 = k; await putJ(env, 'user:' + u.id, u); try { await TG(env, 'sendMessage', { chat_id: env.OWNER_ID, text: `❓ ${esc(u.name || q.from.first_name || '')} <code>${u.id}</code> never made the free video: ${T[k]}`, parse_mode: 'HTML', disable_notification: true }); } catch (e) {} }
  try { await TG(env, 'editMessageReplyMarkup', { chat_id: chat, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } }); } catch (e) {}
  const msg = { song: '🎵 You don\'t need an MP3! Screen-record the song for a few seconds, or save any video that has it, and send us that video. We use its sound.', clips: '📸 Any photos or videos from your phone work: selfies, a trip, your pet, gaming clips. Even one video is enough.', how: '👌 The easy way: send us ONE video with music. Tap "Use that video as my clip too", then "Make my free video now". That\'s it.', look: 'No problem! Your free video doesn\'t expire. Whenever you feel like it, just send us a song.' }[k];
  return say(env, chat, msg, { reply_markup: { inline_keyboard: [[{ text: '🎁 Make my FREE video', callback_data: 'order' }]] } });
}
async function happyPost(env, q) {   // announce the happy hour in your channel(s)
  const h = await happyNow(env), bn = await botName(env), chat = q.message.chat.id; if (!h) return say(env, chat, 'No happy hour is running.');
  let n = 0; for (const c of [env.SHOWCASE_SFW, env.SHOWCASE_NSFW].filter(Boolean)) { const r = await TG(env, 'sendMessage', { chat_id: c, parse_mode: 'HTML', text: `🎉 <b>HAPPY HOUR!</b>\nFree ${HAPPY_SECS} s edits for the next <b>${minsLeft(h)} minutes</b>. Only <b>${h.left} spots</b>, one per person.\n\nSend your song and clips, and get an edit cut to the beat.`, reply_markup: { inline_keyboard: [[{ text: '🎉 Get my free edit', url: `https://t.me/${bn}?start=s_happyhour` }]] } }); if (r && r.ok) n++; }
  try { await TG(env, 'editMessageReplyMarkup', { chat_id: chat, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } }); } catch (e) {}
  return say(env, chat, n ? `📣 Announced in ${n} channel${n === 1 ? '' : 's'}.` : 'Could not post it: set SHOWCASE_SFW / SHOWCASE_NSFW and make the bot an admin there.');
}
// ---- your growth commands: /happyhour /source /sources /sample /addsong /songs
async function growthCmd(env, m, chat, t) {
  const [cmd, ...a] = t.split(/\s+/), R = m.reply_to_message;
  if (cmd === '/happyhour') {
    if (/^(off|stop|0)$/i.test(a[0] || '')) { await env.ORDERS.delete('happy'); await say(env, chat, '🎉 Happy hour ended.'); return true; }
    const cur = await happyNow(env); if (!a.length && cur) { await say(env, chat, `🎉 Happy hour is on: ${minsLeft(cur)} min and ${cur.left} spots left. /happyhour off ends it.`, { reply_markup: { inline_keyboard: [[{ text: '📣 Announce in my channels', callback_data: 'hhpost' }]] } }); return true; }
    const min = Math.max(5, Math.min(720, Number(a[0]) || 60)), left = Math.max(1, Math.min(200, Number(a[1]) || 20)), h = { id: newId(), at: Date.now(), until: Date.now() + min * 60000, left, spots: left };
    await putJ(env, 'happy', h, 7 * 86400);
    await say(env, chat, `🎉 <b>Happy hour is on!</b> ${min} minutes, ${left} spots: one free ${HAPPY_SECS} s video per person, with the full watermark.${(await stationOn(env)) ? '' : '\n⚠️ Your Station is off: start it, or people will wait.'}\n/happyhour off ends it early.`, { reply_markup: { inline_keyboard: [[{ text: '📣 Announce in my channels', callback_data: 'hhpost' }]] } }); return true;
  }
  if (cmd === '/source') {
    const n = (a[0] || '').toLowerCase().replace(/[^\w-]/g, '').slice(0, 40), bn = await botName(env);
    await say(env, chat, n ? `🔗 Your link for <b>${esc(n)}</b>:\nhttps://t.me/${bn}?start=s_${n}\n\nUse it only there. /sources shows how many people it brings and how many of them make a video or pay.` : 'Use /source NAME, e.g. /source reddit or /source x. You get a link to use only in that place.'); return true;
  }
  if (cmd === '/sources') {
    const G = {}; for (const u of (await allUsers(env)).filter(u => !isOwner(env, u.id))) { const k = u.src || (u.invitedBy ? 'invite' : 'before tracking'), g = G[k] = G[k] || { n: 0, v: 0, p: 0 }; g.n++; if (u.trialUsed || (u.st && u.st.vids)) g.v++; if (everPaid(u)) g.p++; }
    await say(env, chat, '🧭 <b>Where people come from</b>\nsource: started · made a video · paid\n\n' + (Object.keys(G).sort((x, y) => G[y].n - G[x].n).map(k => `<b>${esc(k)}</b>: ${G[k].n} · ${G[k].v} (${Math.round(G[k].v * 100 / G[k].n)}%) · ${G[k].p}`).join('\n') || 'Nobody yet.') + '\n\n/source NAME makes a new link.'); return true;
  }
  const vid = x => x && (x.video || x.animation), aud = x => x && (x.audio || (x.document && /^audio\//.test(x.document.mime_type || '') ? x.document : null));
  if (cmd === '/sample' || cmd === 'sample') {
    if (/^off$/i.test(a[0] || '')) { await env.ORDERS.delete('sample'); await say(env, chat, 'Sample video removed. New people see the picture again.'); return true; }
    const v = vid(m) || vid(R); if (!v) { await say(env, chat, 'Reply /sample to a video (or send one with the caption "sample"). New people see it the moment they press Start. Use one that is OK for someone who hasn\'t confirmed they are 18.'); return true; }
    await putJ(env, 'sample', { file_id: v.file_id }); await say(env, chat, '✅ That video is now the first thing new people see. /sample off removes it.'); return true;
  }
  if (cmd === '/addsong' || cmd === 'addsong') {
    const f = aud(m) || aud(R); if (!f) { await say(env, chat, 'Reply /addsong to an audio file (or send one with the caption "addsong"). Customers without a song can pick it. Only add music you made or have the rights to (royalty-free).'); return true; }
    const L = (await getJ(env, 'songs')) || [], name = (a.join(' ') || [f.performer, f.title].filter(Boolean).join(' - ') || (f.file_name || 'Song').replace(/\.[^.]+$/, '')).slice(0, 50);
    const O0 = (await getJ(env, 'songs:own')) || [], was = O0.find(x => x.uid && x.uid === f.file_unique_id); if (was) await putJ(env, 'songs:own', O0.filter(x => x !== was));   // it was only yours: it moves, with its sections
    L.push(Object.assign({}, was || {}, { file_id: f.file_id, uid: f.file_unique_id, name, dur: f.duration || 0 })); await putJ(env, 'songs', L.slice(-20)); await say(env, chat, `🎶 Added: <b>${esc(name)}</b> (${Math.min(20, L.length)} in the list). /songs shows them.\n🎚 Want to set its calm / medium / hard parts yourself? Open your Station → 🎶 Songs.`); return true;
  }
  if (cmd === '/songs' || cmd === '/delsong') {
    const L = (await getJ(env, 'songs')) || [], M = (await getJ(env, 'songs:own')) || [], dm = cmd === '/delsong' && /^m(\d+)$/i.exec(a[0] || ''); if (dm) { if (M[dm[1] - 1]) { M.splice(dm[1] - 1, 1); await putJ(env, 'songs:own', M); } } else if (cmd === '/delsong') { const k = Number(a[0]) - 1; if (L[k]) { L.splice(k, 1); await putJ(env, 'songs', L); } }
    await say(env, chat, (L.length ? '🎶 <b>Songs customers can pick</b>\n' + L.map((x, k) => `${k + 1}. ${esc(x.name)}${x.sections ? ' · 🎚 your sections' : ''}`).join('\n') + '\n\n/delsong NUMBER removes one. Set their sections in your Station → 🎶 Songs.' : 'No songs for customers yet. Reply /addsong to an audio file you have the rights to.') + (M.length ? '\n\n💾 <b>Only for your own edits</b>\n' + M.map((x, k) => `m${k + 1}. ${esc(x.name)}${x.sections ? ' · 🎚 your sections' : ''}`).join('\n') + '\n\n/delsong m1 removes one.' : '') + '\n\n/song picks one for your own edit.'); return true;
  }
  return false;
}
const levelsOn = env => String(env.LEVELS ?? '1') !== '0';
const creditsOn = env => !levelsOn(env) && String(env.CREDITS ?? '1') !== '0';
// ---- levels: XP for making videos, checking in, inviting and paying. A higher level = longer free videos (never over 30 s: longer is paid)
const LV = [{ xp: 0, s: 10, p: '🎬 Free videos' }, { xp: 40, s: 15, p: '🎨 More styles' }, { xp: 120, s: 20, p: '🎨 Every style' }, { xp: 300, s: 25, p: '⏫ Ahead of lower levels in line' }, { xp: 700, s: 30, p: '💸 20% off paid videos' }];
const XP = { video: 10, daily: 2, week: 10, friend: 25, feat: 10 };
const freeCap = env => Math.max(1, Math.round(Number(env.FREE_PER_DAY ?? 3)) || 3);
function lvInit(u) {   // the first time: what they already did counts, and credits become XP (5 each)
  if (!u) return u; const st = u.st || {};
  if (!u.xpInit) { u.xpInit = Date.now(); u.xp = (u.xp || 0) + XP.video * (st.vids || 0) + Math.floor((st.stars || 0) / 2) + XP.friend * (u.invites || 0); }
  if (u.credits > 0) { u.xp += 5 * u.credits; u.wasCredits = (u.wasCredits || 0) + u.credits; u.credits = 0; }
  return u;
}
const lvOf = xp => { let n = 1; LV.forEach((l, i) => { if ((xp || 0) >= l.xp) n = i + 1; }); return n; };
function addXp0(u, n) {   // returns the level they just reached, or 0
  lvInit(u); const a = lvOf(u.xp); u.xp = Math.max(0, (u.xp || 0) + Math.round(n)); const b = lvOf(u.xp); return b > a ? b : 0;
}
// after the top level: every LEG_XP more XP = a free LEG_S s video without a watermark (a gift, like /gift). u.lg = how many they've earned
const LEG_XP = 500, LEG_S = 30, legN = u => Math.max(0, Math.floor(((u.xp || 0) - LV[LV.length - 1].xp) / LEG_XP));
function addXp(u, n) {   // returns the level they just reached, 100 = a reward after the top level, or 0
  const up = addXp0(u, n), k = legN(u); if (!(n > 0) || k <= (u.lg || 0)) return up;
  const g = u.lg === undefined ? 1 : k - u.lg; u.lg = k; for (let i = 0; i < g; i++) giftAdd(u, { s: LEG_S, at: Date.now(), lg: true }); return 100;
}
function giftAdd(u, g) { if (!u.gift) u.gift = g; else (u.gifts = u.gifts || []).push(g); }   // one is used at a time, the others wait
function giftTake(u) { const g = u.gift; delete u.gift; if (u.gifts && u.gifts.length) u.gift = u.gifts.shift(); if (u.gifts && !u.gifts.length) delete u.gifts; return g; }
function lvBar(u) {
  const n = lvOf(u.xp), nx = LV[n]; if (!nx) return `🎮 <b>Level ${n}</b> 🏆 ${u.xp} XP · top level\n${(k => '▰'.repeat(k) + '▱'.repeat(10 - k))(Math.floor((u.xp - LV[n - 1].xp) % LEG_XP * 10 / LEG_XP))} ${LEG_XP - (u.xp - LV[n - 1].xp) % LEG_XP} XP to your next no-watermark video`;
  const base = LV[n - 1].xp, k = Math.max(0, Math.min(10, Math.floor((u.xp - base) * 10 / (nx.xp - base))));
  return `🎮 <b>Level ${n}</b> · ${u.xp} XP\n${'▰'.repeat(k)}${'▱'.repeat(10 - k)} ${nx.xp - u.xp} XP to level ${n + 1}`;
}
const lvKb = () => [[{ text: '🎬 Make my video', callback_data: 'order' }, { text: '🛒 Shop', callback_data: 'shop' }], [{ text: '📅 Daily check-in', callback_data: 'daily' }, { text: '🎁 Invite a friend', callback_data: 'invite' }]];
async function sayUp(env, id, n) {   // ⬆️ level up
  if (n === 100) return say(env, id, `🏆 <b>You earned a no-watermark video!</b>\n${giftTxt(LEG_S)}\nEvery ${LEG_XP} XP brings another one.`, GIFT_KB);
  if (!n) return; const l = LV[n - 1];
  return say(env, id, `⬆️ <b>LEVEL ${n}!</b>\nYour free videos can now be <b>${l.s} s</b> long.\nUnlocked: ${l.p}`, { reply_markup: { inline_keyboard: [[{ text: '🎬 Make my video', callback_data: 'order' }], [{ text: '🎮 My level', callback_data: 'level' }]] } });
}
// can they make a free video right now? One at a time, FREE_PER_DAY in 24 h
async function lvFree(env, u) {
  if (!levelsOn(env) || !u) return null; lvInit(u);
  const n = lvOf(u.xp), used = (u.fd || []).filter(t => t > Date.now() - DAY), left = Math.max(0, freeCap(env) - used.length), r = { n, s: LV[n - 1].s, left, ok: left > 0 };
  const open = (await listOrders(env)).find(o => String(o.user && o.user.id) === String(u.id) && !o.custom && !o.gift && !(o.paid > 0) && !['done', 'cancelled', 'failed'].includes(o.status));
  if (open) { r.ok = false; r.open = open.id; } else if (!left) r.wait = Math.max(1, Math.ceil((Math.min(...used) + DAY - Date.now()) / 3600000));
  return r;
}
const lvWhy = f => f.open ? `⏳ Your free video <b>#${f.open}</b> is still being made. The next free one opens when it arrives.` : `⏳ You used today's free videos. The next one opens in about ${f.wait} h.`;
// which level a style needs for a FREE video (paid videos can use every style): the recommended one and the first 40% are open to all
function styleLv(env, L, name) {
  const R = L.filter(n => normName(n) !== normName(recStyle(env) || '')), i = R.indexOf(name); if (i < 0) return 1;
  return i < Math.ceil(R.length * 0.4) ? 1 : i < Math.ceil(R.length * 0.7) ? 2 : 3;
}
const lvOff = (env, u) => levelsOn(env) && u && lvOf(lvInit(u).xp) >= LV.length ? 20 : 0;   // top level: 20% off
const lvImg = env => String(env.APP_URL || '').split(/[?#]/)[0].replace(/[^/]*$/, '') + 'levels.jpg';
async function showLevel(env, chat, from) {
  const u = await userRec(env, from); lvInit(u); await saveUser(env, u);
  const f = await lvFree(env, u), n = f.n;
  const txt = `${lvBar(u)}\n\n${f.ok ? `🎬 Free videos: up to <b>${f.s} s</b> · ${f.left} left today` : lvWhy(f)}\n\n${LV.map((l, i) => `${i < n ? '✅' : '🔒'} Level ${i + 1} · ${l.s} s · ${l.p}`).join('\n')}\n🏆 After that, every ${LEG_XP} XP · ${LEG_S} s without a watermark\n\n<b>Earn XP</b>\n🎬 Make a video: +${XP.video}\n📅 Daily check-in: +${XP.daily}\n👥 A friend's first video: +${XP.friend}\n🌟 Your edit in our showcase: +${XP.feat}\n⭐ Paying: +1 for every 2⭐`;
  const kb = { reply_markup: { inline_keyboard: lvKb() } };
  const r = await TG(env, 'sendPhoto', Object.assign({ chat_id: chat, photo: lvImg(env), caption: txt, parse_mode: 'HTML' }, kb));
  if (!r || !r.ok) return say(env, chat, txt, kb);
}
const xpPacks = env => { const v = String(env.XP_PACKS ?? '100:100,300:250').trim(); return v === 'off' || v === '0' ? [] : v.split(',').map(x => x.split(':').map(Number)).filter(x => x[0] > 0 && x[1] > 0); };
async function showShop(env, chat, from) {
  const u = await userRec(env, from); lvInit(u); await saveUser(env, u); const rows = [];
  if (lvOf(u.xp) < LV.length) for (const [x, st] of xpPacks(env)) rows.push([{ text: `⚡ +${x} XP · ${st}⭐`, callback_data: `xp:${x}:${st}` }]);
  const last = (await listOrders(env)).filter(o => String(o.user && o.user.id) === String(from.id) && canUnlock(env, o)).sort((a, b) => (b.delivered || b.created || 0) - (a.delivered || a.created || 0))[0];
  if (last) rows.push([{ text: `💎 No watermark · ${unlockPrice(env, last)}⭐`, callback_data: 'unl:' + last.id }]);
  if (per30(env)) rows.push([{ text: `🎬 A longer video, from ${withDeal(priceFor(env, minPaid(env)), offPct(env, u))}⭐`, callback_data: 'order' }]);
  if (customOn(env)) rows.push([{ text: '✨ Custom edit (made by hand)', callback_data: 'custom' }]);
  rows.push([{ text: '🎮 My level', callback_data: 'level' }]);
  return say(env, chat, `🛒 <b>Shop</b>\n${lvBar(u)}\n\n${lvOf(u.xp) < LV.length && xpPacks(env).length ? '⚡ <b>XP</b>: level up right away for longer free videos\n' : ''}${last ? '💎 <b>No watermark</b>: your last video again, clean\n' : ''}🎬 <b>Paid videos</b>: any length, every style, no watermark, and +1 XP for every 2⭐`, { reply_markup: { inline_keyboard: rows } });
}
async function lvDaily(env, chat, from) {
  const u = await userRec(env, from), left = (u.lastDaily || 0) + DAY - Date.now(); lvInit(u);
  if (left > 0) return say(env, chat, `📅 You already checked in today. Next one in ${Math.floor(Math.ceil(left / 60000) / 60)} h ${Math.ceil(left / 60000) % 60} min.`, { reply_markup: { inline_keyboard: lvKb() } });
  u.streak = u.lastDaily && Date.now() - u.lastDaily < 2 * DAY && (u.streak || 0) < 7 ? (u.streak || 0) + 1 : 1; u.lastDaily = Date.now(); bump(u, 'daily', 1);
  const wk = u.streak >= 7, up = addXp(u, XP.daily + (wk ? XP.week : 0)); await saveUser(env, u);
  await say(env, chat, `📅 Checked in: <b>+${XP.daily} XP</b>\n${'🔥'.repeat(u.streak)}${'▫️'.repeat(7 - u.streak)} Day ${u.streak} of 7${wk ? `\n🏆 A full week: <b>+${XP.week} XP</b> more!` : `\n7 days in a row = +${XP.week} XP more`}\n\n${lvBar(u)}`, { reply_markup: { inline_keyboard: lvKb() } });
  return sayUp(env, chat, up);
}
async function friendXp(env, r, name) {   // the inviter's reward
  r.invites = (lvInit(r).invites || 0) + 1; const up = addXp(r, XP.friend); bump(r, 'invite', XP.friend); await putJ(env, 'user:' + r.id, r);
  await say(env, r.id, `🎉 ${name} got their first video: <b>+${XP.friend} XP</b> for inviting them!\n\n${lvBar(r)}`, { reply_markup: { inline_keyboard: lvKb() } });
  return sayUp(env, r.id, up);
}
async function buyXp(env, chat, from, x, st) {
  if (!xpPacks(env).some(k => k[0] === x && k[1] === st)) return;
  const u = await getJ(env, 'user:' + from.id); if (u && !everPaid(u) && !u.starsHelp) { u.starsHelp = Date.now(); await putJ(env, 'user:' + u.id, u); await say(env, chat, STARS_HELP); }
  return TG(env, 'sendInvoice', { chat_id: chat, title: `+${x} XP`, description: 'Level up right away. Higher levels make longer free videos and unlock more styles.', payload: `x:${x}:${st}`, currency: 'XTR', prices: [{ label: `+${x} XP`, amount: st }] });
}
const crDaily = env => Math.max(0, Math.round(Number(env.CREDIT_DAILY ?? 1)));
// invite extras: the friend's free video is longer (or they get credits when there is no free trial), and inviters get
// bonus credits at milestones. Defaults: +15 s trial (INVITE_TRIAL_BONUS), 5 credits if no trial (INVITE_FRIEND_CREDITS),
// milestones 3 invites +8, 10 invites +25, 25 invites +60 (INVITE_MILESTONES = "3:8,10:25,25:60"; "off" to disable)
const inviteTrialBonus = env => Math.max(0, Math.round(Number(env.INVITE_TRIAL_BONUS ?? 15)));
const inviteFriendCredits = env => Math.max(0, Math.round(Number(env.INVITE_FRIEND_CREDITS ?? 5)));
const trialFor = (env, u) => Math.min(maxSecs(env), trialSecs(env) + (u && u.invitedBy ? inviteTrialBonus(env) : 0));
function miles(env) { const v = String(env.INVITE_MILESTONES ?? '3:8,10:25,25:60').trim(); if (!v || v === 'off' || v === '0') return []; return v.split(',').map(x => x.split(':').map(Number)).filter(x => x[0] > 0 && x[1] > 0).sort((a, b) => a[0] - b[0]); }
function inviteProgress(env, u) {   // "👥 Invites: 2/3 ▰▰▱ · 1 more for +8 bonus credits"
  const n = (u && u.invites) || 0, M = miles(env); if (!M.length || !creditsOn(env) || !crInvite(env)) return '';
  const next = M.find(m => m[0] > n);
  if (!next) return `👥 Invites: ${n} 🏆 all bonuses unlocked`;
  const prev = (M.filter(m => m[0] <= n).pop() || [0])[0], span = next[0] - prev, done = n - prev, bar = '▰'.repeat(done) + '▱'.repeat(Math.max(0, span - done));
  return `👥 Invites: ${n}/${next[0]} ${span <= 12 ? bar : ''} · ${next[0] - n} more for <b>+${next[1]} bonus credits</b>`;
}
function milestoneBonus(env, r) {   // after r.invites went up by one: a milestone reached? adds the bonus, returns the line to show
  const m = miles(env).find(x => x[0] === (r.invites || 0)); if (!m) return '';
  r.credits = (r.credits || 0) + m[1]; bump(r, 'mile', m[1]);
  return `\n🏆 ${m[0]} friends invited: <b>+${m[1]} bonus credits</b>! You have <b>${r.credits}</b> now.`;
}
const crInvite = env => Math.max(0, Math.round(Number(env.CREDIT_INVITE ?? 2)));
const DAY = 24 * 3600 * 1000;
// free videos for anyone but you carry a "made with @bot" tag: free trial, price 0, or a custom edit priced 0 get the corner tag + end card; videos paid with earned credits get only the end card
const needsMark = (env, o) => !!o && !o.gift && !o.clean && !(o.user && isOwner(env, o.user.id)) && !!(o.trialUse || o.free || (o.custom ? !(o.quote > 0) : !(o.paid > 0)));
// 60 fps takes about twice as long to render: 'paid' = paid orders and your own edits, 'mine' = only your own, 'off' = nobody (/fps)
const fpsMode = async env => (await env.ORDERS.get('fps60')) || 'paid';
const with60 = (F, o) => (F !== 'off' && (o.own || (F === 'paid' && (o.paid > 0 || o.custom)))) ? Object.assign({}, o, { hf: true }) : o;
async function fpsCmd(env, chat, a, wh) {
  a = String(a || '').toLowerCase(); const T = { paid: 'paid orders and your own edits', mine: 'only your own edits', off: 'nothing: every order is 30 fps' }; if (T[a]) await env.ORDERS.put('fps60', a);
  return say(env, chat, `🎞 <b>60 fps is on for:</b> ${T[await fpsMode(env)]}${T[a] ? ' ✔️' : ''}.\nIt looks smoother but takes about twice as long. Videos over 75 s stay at 30 fps so they keep their quality.\n\n/fps paid · /fps mine · /fps off`, wh);
}
const withMark = (env, o) => Object.assign({}, o, { watermark: !needsMark(env, o) ? false : o.tester ? 'tag' : (o.free && !o.trialUse && !o.happyUse && !o.lvFree) ? 'end' : 'full' });   // testers: the bottom tag only   // credits: end card only
// 🎶 Your song list: sections set once in the Station are used by every edit with that song. Sections set on the order itself win; [] there = automatic on purpose.
const songKey = x => String(x.name || '').toLowerCase().replace(/\.[a-z0-9]{2,4}$/, '').replace(/\s+/g, ' ').trim();
// a page opened before the ♩ BPM setting existed doesn't know o.bpm, but it does follow a tempo written on each section
const oldTempo = o => o.bpm > 0 && (o.sections || []).length ? Object.assign({}, o, { sections: o.sections.map(x => Object.assign({}, x, { bpm: o.bpm })) }) : o;
const rkey = () => Math.random().toString(36).slice(2, 10);
// songs = the ones customers can pick · songs:own = saved only for your own edits
async function songSecs(env) { const m = new Map(); for (const x of ((await getJ(env, 'songs:own')) || []).concat((await getJ(env, 'songs')) || [])) if ((x.sections && x.sections.length) || x.bpm) { m.set(x.file_id, x); if (x.uid) m.set('u:' + x.uid, x); if (songKey(x) && x.dur) m.set('n:' + songKey(x), x); } return m; }
// a list song, or the same song sent by the customer (same name, and the same length within a second)
const songFor = (m, g) => { if (!g) return null; if (m.has(g.file_id)) return m.get(g.file_id); if (g.uid && m.has('u:' + g.uid)) return m.get('u:' + g.uid); const x = m.get('n:' + songKey(g)); return x && g.dur && Math.abs(g.dur - x.dur) <= 1 ? x : null; };
const secsFor = (m, g) => { const x = songFor(m, g); return x && x.sections && x.sections.length ? x.sections : null; };
const withSecs = (m, o) => { const L = o && o.song && o.sections === undefined ? secsFor(m, o.song) : null; const x = o && o.song && o.bpm === undefined ? songFor(m, o.song) : null; return L || (x && x.bpm) ? Object.assign({}, o, L ? { sections: L, listSecs: true } : {}, x && x.bpm ? { bpm: x.bpm } : {}) : o; };
const qRank = o => o.priority ? 3 : (o.paid > 0 || o.custom || o.gift || o.own) ? 2 : o.lvFree && !(o.lv >= 4) ? 0 : 1;   // paid first, then first videos and level 4+, then the other free ones
const queueSort = (a, b) => qRank(b) - qRank(a) || (a.queuedAt || a.created) - (b.queuedAt || b.created);
const OWN_MAX = 900;   // your own edits: up to 15 minutes, not the customers' MAX_SECONDS
const LENGTHS = [15, 20, 30, 45, 60, 90, 120, 180, 240, 300];
const HOW = env => `<b>How it works</b>
1️⃣ Send your song: an MP3 (or a video; we use its sound)
2️⃣ Send your photos or videos (up to ${clipsFor(env, 10)} for a 10 s video, up to ${maxClips(env)} for a long one, max 20 MB each), then tap <b>Done</b>
3️⃣ Pick a style, the format (vertical, horizontal or square) and how long it should be (up to ${maxSecs(env)} s)
4️⃣ ${per30(env) > 0 ? `Pay ${per30(env)}⭐ for every 30 s` : 'Confirm'} and you get a place in the queue
5️⃣ Your beat-synced video arrives right here, always with the drop of your song in it${levelsOn(env) ? `\n\n🎮 <b>Free videos, every day:</b> one at a time, up to ${freeCap(env)} a day. Each one gives you XP, and a higher level means longer free videos (up to 30 s) and more styles. /level shows yours.` : ''}${creditsOn(env) ? `\n\n🎁 <b>Free videos:</b> 1 credit = 1 second of a free video. From ${FREE_SECS} credits you can get a free ${FREE_SECS} s video, or keep saving for a longer one. Claim ${crDaily(env)} every day with /daily and get ${crInvite(env)} for every friend who joins with your link and ${invitePaid(env) ? 'buys' : 'gets'} a video (/invite).` : ''}${customOn(env) ? `\n\n✨ <b>Want something special?</b> Choose Custom edit: send your song, media and notes, our team makes it by hand and tells you the price.` : ''}`;

let ORIGIN = '', CFG = { at: 0, pc: false, hub: '' };   // this worker's own address, filled in on every request
async function sha(s) { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join(''); }
// Station link: a private key that lets RhythmForge Station run in a normal browser window (no Telegram needed). Only its hash is stored.
async function newStationLink(env) {
  const key = [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, '0')).join('');
  await env.ORDERS.put('station', await sha(key));
  return env.APP_URL + (env.APP_URL.includes('?') ? '&' : '?') + 'station=1&api=' + encodeURIComponent(ORIGIN) + '#k=' + key;
}
// Remove an order. A paid order gets its Stars back and the customer is told; unpaid ones (tests) go quietly unless notify is set.
// ✏️ a custom order you already sent, open again: back in the Orders window with your edit. The customer isn't told and nothing is refunded or charged
const REOPEN_KEEP = 30 * 86400;
async function reopen(env, o) {
  if (!o.custom) return `#${o.id} isn't a custom order. To make an automatic one again, use the 🔁 Redo button under its video, or /redo as a reply to it.`;
  if (o.status !== 'done') return `#${o.id} is open already: Station or Mini App → ✈ Orders → ✨ Open in editor.`;
  if (!(o.clips || []).length || !o.song) return `The files of #${o.id} are gone, so it can't be opened again.`;
  o.status = 'custom'; o.reopened = Date.now(); if (o.result) o.sentResult = o.result; delete o.result; await saveOrder(env, o); await idxAdd(env, o.id);   // after 7 days it had left the list
  return `✏️ <b>#${o.id} is open again.</b>\nGo to ✈ Orders → ✨ Open in editor. ${o.edit ? 'Your edit comes back as you left it.' : 'It was sent before I kept your settings, so the song and files come back, but you set up the edit again.'}\n\nWhen you tap Deliver, the customer gets the new version. They haven't been told anything yet.\nChanged your mind? /reopen ${o.id} off`;
}
async function unReopen(env, o) { o.status = 'done'; delete o.reopened; if (o.sentResult && !o.result) o.result = o.sentResult; delete o.sentResult; await saveOrder(env, o); }
// /nomark ID: this order goes out clean, whatever its price says (set to free by mistake, paid another way…). The customer isn't told
async function noMarkCmd(env, chat, t, wh, topicOrder) {
  const a = t.trim().split(/\s+/).slice(1), off = /^off$/i.test(a[a.length - 1] || ''); if (off) a.pop();
  const id = (a[0] || topicOrder || '').replace('#', ''), o = id && await getJ(env, 'order:' + id); if (!o) return say(env, chat, id ? `I can't find #${esc(id)}.` : 'Use: /nomark ORDER_ID (or just /nomark inside the order\'s topic). /nomark ORDER_ID off undoes it.', wh);
  if (off) delete o.clean; else o.clean = true; await saveOrder(env, o);
  return say(env, chat, off ? `#${o.id} follows the normal rule again: ${needsMark(env, o) ? 'with watermark' : 'no watermark'}.` : `✅ <b>#${o.id} goes out without a watermark.</b> The customer isn't told and no price changes.\nIf it's open in the editor, you can just export: it checks this first. A video you already exported still has the mark, so export it again.`, wh);
}
async function reopenCmd(env, chat, t, wh) {
  const [, id, off] = t.trim().split(/\s+/), o = id && await getJ(env, 'order:' + id.replace('#', '')); if (!o) return say(env, chat, id ? `I can't find #${esc(id.replace('#', ''))}. Orders are kept for a limited time after delivery.` : 'Use: /reopen ORDER_ID (the number is under the video you sent)', wh);
  if (/^off$/i.test(off || '')) { if (!o.reopened) return say(env, chat, `#${o.id} isn't reopened.`, wh); await unReopen(env, o); return say(env, chat, `✅ #${o.id} is closed again. The customer keeps the version you sent.`, wh); }
  return say(env, chat, await reopen(env, o), wh);
}
async function cancelOrder(env, o, notify, quiet) {
  if (o.reopened && o.custom && o.status !== 'done') { await unReopen(env, o); return false; }   // it was delivered and paid for: closing it again never refunds or deletes it
  let refunded = false;
  if (o.trialUse && o.user) { const u = await getJ(env, 'user:' + o.user.id); if (u) { delete u.trialUsed; await putJ(env, 'user:' + u.id, u); } o.trialUse = false; }
  if (o.fdAt && o.user) { const u = await getJ(env, 'user:' + o.user.id); if (u) { u.fd = (u.fd || []).filter(t => t !== o.fdAt); await putJ(env, 'user:' + u.id, u); } delete o.fdAt; }   // a cancelled free video doesn't count
  if (o.creditsUsed && o.user) { const u = await getJ(env, 'user:' + o.user.id); if (u) { u.credits = (u.credits || 0) + o.creditsUsed; bump(u, 'spent', -o.creditsUsed); await putJ(env, 'user:' + u.id, u); } o.creditsUsed = 0; }
  if (o.gift && o.gift.s && o.user && o.status !== 'done') { const u = await getJ(env, 'user:' + o.user.id); if (u) { giftAdd(u, o.gift); await putJ(env, 'user:' + u.id, u); await say(env, o.chat, '🎁 Your gift is not lost: you can use it for another video.', GIFT_KB); } delete o.gift; }
  if (o.paid && o.charge && o.user && o.user.id) { const r = await TG(env, 'refundStarPayment', { user_id: o.user.id, telegram_payment_charge_id: o.charge }); refunded = !!r.ok; if (refunded) { const u = await getJ(env, 'user:' + o.user.id); if (u && u.combo) { if (--u.combo.n < 1) delete u.combo; await putJ(env, 'user:' + u.id, u); } } }   // a refunded order doesn't count for the streak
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
  if (o && o.own) return Object.assign({}, o.ownWhere || { chat_id: env.OWNER_ID });   // your own edit: where you started it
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
  if (!isOver(o) && !isNew && (!o.stAt || isOver({ status: o.stAt[0] }))) { const D = (await getJ(env, 'idxd')) || []; if (D.includes(o.id)) await putJ(env, 'idxd', D.filter(x => x !== o.id)); }   // a finished order made again
  if (!o.stAt || o.stAt[0] !== o.status) o.stAt = [o.status, Date.now()];   // since when it has been in this state (for your reminders)
  const retitle = !!(env._hub && o.topic && o.topicHub === env._hub && o.topicTitle !== topicName(o));
  if (retitle) o.topicTitle = topicName(o);
  const rv = o.rvm && o.rvFor !== o.status ? [o.rvm, rvDone(o)] : null; if (rv) { delete o.rvm; delete o.rvFor; }
  await putJ(env, 'order:' + o.id, o, o.status === 'done' ? 30 * 86400 : 0);
  if (isNew) await idxAdd(env, o.id);
  if (rv) for (const m of rv[0]) try { await rvLabel(env, m, rv[1]); } catch (e) {}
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
  h.set('Access-Control-Expose-Headers', 'X-File-Name, Content-Length');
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
// The Stations ask for orders all day, and finished ones never change: their ids are kept in 'idxd' so those checks don't read them again
// (D1's free plan counts every row read). The 10-minute job builds the list again from scratch, so a mistake in it can't last.
const isOver = o => o.status === 'done' || o.status === 'cancelled';
async function listOpen(env, recent) {   // orders that aren't finished; recent = also the newest N, finished or not
  const ids = await getJ(env, 'idx'); if (!Array.isArray(ids)) { const L = await listOrders(env); return recent ? L : L.filter(o => !isOver(o)); }
  const over = new Set((await getJ(env, 'idxd')) || []), last = new Set(recent ? ids.slice(-recent) : []), ask = ids.filter(id => !over.has(id) || last.has(id)), got = await env.ORDERS.getMany(ask.map(id => 'order:' + id)), out = []; let add = false;
  for (const id of ask) { const raw = got.get('order:' + id), o = raw ? JSON.parse(raw) : null; if (!o) continue; if (isOver(o)) { if (!over.has(id)) { over.add(id); add = true; } if (!last.has(id)) continue; } out.push(o); }
  if (add) await putJ(env, 'idxd', ids.filter(id => over.has(id))); return out.sort((a, b) => b.created - a.created);
}
async function idxdFix(env) {   // about once an hour: it reads every order, too heavy for each round
  if (Date.now() - (Number(await env.ORDERS.get('idxd:at')) || 0) < 55 * 60000) return; await env.ORDERS.put('idxd:at', String(Date.now()));
  const all = await listOrders(env), ids = all.filter(isOver).map(o => o.id).sort(), was = (await getJ(env, 'idxd')) || []; if (ids.join() !== was.slice().sort().join()) await putJ(env, 'idxd', ids);
  const M = {}; for (const o of all.filter(x => x.user && canUnlock(env, x) && (x.trialUse || x.free) && !x.unlockSeen).sort((a, b) => (a.delivered || 0) - (b.delivered || 0))) M[o.user.id] = o.id; await putJ(env, 'lastfree', M);   // each person's newest free video, for the "no watermark" offer
}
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

// ---- 🌙 night mode (/night): new orders render without waiting for your review; you still check every finished video before it goes out.
// Not for: people whose files you declined before, Babecock, custom edits. Switches itself off after 12 h.
const NIGHT_MS = 12 * 3600000;
async function nightOn(env) { const n = await getJ(env, 'night'); return !!(n && Date.now() - n.at < NIGHT_MS); }
async function flagMedia(env, o, all) { await auForget(env, o, all); const u = o.user && await getJ(env, 'user:' + o.user.id); if (u) { u.rep = (u.rep || 0) + 1; u.cl = []; await putJ(env, 'user:' + u.id, u); } }   // you declined something of theirs
async function nightPass(env, o) {   // 0 = needs your review, 1 = someone new, 2 = you've approved them before
  if (o.held || o.custom || isDuo(o) || !o.user || (o.clips || []).some(c => c.declined || c.fresh)) return 0;
  const u = await getJ(env, 'user:' + o.user.id); if (!u || u.rep) return 0; return u.okd || (u.st && u.st.vids > 0) ? 2 : 1;
}
async function nightFix(env) {   // once: who already had files declined, from the orders still kept
  if (await env.ORDERS.get('meta:repfix')) return; const names = (await env.ORDERS.list({ prefix: 'order:' })).keys.map(k => k.name), ids = new Set();
  if (env.ORDERS.getMany && names.length) { const g = await env.ORDERS.getMany(names); for (const k of names) { let o = null; try { o = JSON.parse(g.get(k) || 'null'); } catch (e) {} if (o && o.user && (o.need !== undefined || (o.clips || []).some(c => c.declined))) ids.add(o.user.id); } }
  for (const id of ids) { const u = await getJ(env, 'user:' + id); if (u && !u.rep) { u.rep = 1; await putJ(env, 'user:' + id, u); } }
  await env.ORDERS.put('meta:repfix', '1');
}
async function nightQueue(env, o, p) { o.night = Date.now(); if (p < 2) o.unseen = true; else delete o.unseen; return queueOrder(env, o); }
async function nightSweep(env) {   // orders that were already waiting for your review, a few at a time; returns [queued now, still to do]
  let n = 0, more = 0; for (const x of (await listOrders(env)).filter(o => o.status === 'review').sort((a, b) => a.created - b.created)) { const p = await nightPass(env, x); if (!p) continue; if (n >= 5) { more++; continue; } const o = await getJ(env, 'order:' + x.id); if (!o || o.status !== 'review') continue; await nightQueue(env, o, p); n++; }
  return [n, more];
}
async function nightCmd(env, chat, a, wh) {
  const to = Object.assign({ chat_id: chat }, wh || {}), send = (text, k) => TG(env, 'sendMessage', Object.assign({ text, parse_mode: 'HTML' }, k ? { reply_markup: { inline_keyboard: k } } : {}, to));
  if (/^off$/i.test(a)) { if (!await env.ORDERS.get('night')) return send('☀️ Night mode is already off.'); return nightEnd(env, to); }
  await nightFix(env); const was = await nightOn(env); await putJ(env, 'night', { at: Date.now() }); const [n, more] = await nightSweep(env); if (!was) try { await rvNight(env, true); } catch (e) {} const rn = (await revsOf(env)).map(r => esc(r.name)).join(', ');
  return send(`🌙 <b>Night mode is ${was ? 'still ' : ''}on.</b> Good night!\n\n• New orders go straight to the queue, and nothing reaches a customer until you check the finished video.\n• These still wait for you: Babecock, custom edits, and anyone whose files you declined before.\n• Orders from completely new people only render on your own Station. To let helpers make them, check their files in /helpers.\n${rn ? `• 👀 ${rn} ${rn.includes(',') ? 'were' : 'was'} told, and can send finished videos while you sleep.\n` : ''}${n ? `\n🎬 ${n} order${n === 1 ? '' : 's'} that waited for review ${n === 1 ? 'is' : 'are'} in the queue now${more ? `, ${more} more follow within minutes` : ''}.\n` : ''}${(await stationOn(env)) ? '' : '\n⚠️ No Station is running right now, so nothing gets made until one is.\n'}\nIt switches off by itself in 12 hours.`, [[{ text: '☀️ Turn off', callback_data: 'night:off' }]]);
}
async function nightEnd(env, to) {
  await env.ORDERS.delete('night'); to = to || { chat_id: env.OWNER_ID };
  for (const x of (await listOrders(env)).filter(o => o.status === 'queued' && o.unseen)) { const o = await getJ(env, 'order:' + x.id); if (!o || o.status !== 'queued' || !o.unseen) continue; o.status = 'review'; delete o.unseen; delete o.night; o.btnAt = Date.now(); await saveOrder(env, o); }   // new people nobody made yet: back to your review (they're in the list below)
  try { await rvNight(env, false); await rvCatch(env, true); } catch (e) { console.log('reviewers', e && e.message); }
  const L = await waitingOnYou(env), made = L.filter(o => o.status === 'check').length;
  return TG(env, 'sendMessage', Object.assign(L.length ? waitMsg(L, `☀️ <b>Good morning! Night mode is off.</b>\n${made} finished video${made === 1 ? '' : 's'} to check, ${L.length - made} other${L.length - made === 1 ? '' : 's'} waiting.`) : { text: '☀️ Good morning! Night mode is off. Nothing is waiting for you.' }, to));
}
async function nightRun(env) {   // every 10 minutes
  const n = await getJ(env, 'night'); if (!n) return; if (Date.now() - n.at >= NIGHT_MS) return nightEnd(env); await nightSweep(env);
}
// under a finished video. Made at night or for an approved user: also its original files (you haven't seen them) and Deny
const checkKb = (o, ask) => ({ inline_keyboard: ask ? [[{ text: '⚠️ Yes, deny it' + (o.paid ? ` and refund ${o.paid}⭐` : ''), callback_data: `N:${o.id}` }], [{ text: '↩️ No, go back', callback_data: `j:${o.id}:0` }]]
  : [[{ text: '✅ Send to customer', callback_data: `d:${o.id}` }, { text: '🔁 Redo (new take)', callback_data: `o:${o.id}` }], [{ text: '🎞 Before/After', callback_data: `ba:${o.id}` }]].concat(o.night || o.auto ? [[{ text: '📎 Their files', callback_data: `f:${o.id}` }, { text: '⛔ Deny', callback_data: `j:${o.id}` }]] : []) });
const checkCap = o => `#${o.id} finished (${o.preset || 'custom'}). Send it?${o.night ? (o.unseen ? '\n🌙 Made at night. You haven\'t seen this person\'s files yet: tap 📎 to check them first.' : '\n🌙 Made at night, without your review.') : o.auto ? '\n✅ Approved user: their new files were not reviewed.' : ''}`;
async function placeOrder(env, o) {
  if (o.gift) {   // take the gift (checked again here: two taps can't make two)
    const u = await getJ(env, 'user:' + o.user.id); if (!u || !u.gift) { delete o.gift; delete o.free; await say(env, o.chat, '🎁 That gift was already used.'); return askLength(env, o); }
    o.gift = giftTake(u); await putJ(env, 'user:' + u.id, u);
  }
  o.created = Date.now(); delete o.step; delete o.at; if (!o.seed) o.seed = 1 + Math.floor(Math.random() * 999983);   // kept, so a copy without the watermark comes out the same
  if (o.happyUse) {   // take a happy-hour spot
    const h = await happyNow(env), u = await getJ(env, 'user:' + o.user.id);
    if (!h || h.id !== o.happyUse || !u || u.happyUsed === h.id) { delete o.happyUse; delete o.free; await say(env, o.chat, '🎉 Happy hour just ended, or the spots ran out. Your files are saved: you can still make this video.'); return askPreset(env, o); }
    h.left--; await putJ(env, 'happy', h, 7 * 86400); u.happyUsed = h.id; await putJ(env, 'user:' + u.id, u);
  }
  if (o.lvFree) {   // take one of today's free videos (checked again here: two taps can't make two)
    const u = await getJ(env, 'user:' + o.user.id), f = await lvFree(env, u);
    if (!f || !f.ok) { delete o.lvFree; delete o.free; if (f) await say(env, o.chat, lvWhy(f)); return askLength(env, o); }
    o.fdAt = Date.now(); u.fd = (u.fd || []).filter(t => t > Date.now() - DAY).concat(o.fdAt); await putJ(env, 'user:' + u.id, u);
  }
  await fnStep(env, o.user && o.user.id, 'placed');
  if (o.tpl) { const L = await tplsOf(env), t = L.find(x => x.id === o.tpl); if (t && o.paid > 0) { t.sold = (t.sold || 0) + 1; await putJ(env, 'tpls', L); } }
  if (o.trialUse) { const u = (await getJ(env, 'user:' + o.user.id)) || { id: o.user.id, credits: 0, joined: Date.now(), invites: 0 }; if (u.trialUsed) return say(env, o.chat, 'Your free trial was already used. Send /order to start a new video.'); u.trialUsed = Date.now(); await putJ(env, 'user:' + u.id, u); }
  if (o.creditsUsed) { const u = await getJ(env, 'user:' + o.user.id); if (!u || (u.credits || 0) < o.creditsUsed) return say(env, o.chat, `You don't have ${o.creditsUsed} credits anymore. Send /order to start again.`); u.credits -= o.creditsUsed; bump(u, 'spent', o.creditsUsed); await putJ(env, 'user:' + u.id, u); }
  if (o.own) { const b = await getJ(env, 'mine'); if (b && b.created === o.mineAt) await env.ORDERS.delete('mine'); return queueOrder(env, o); }
  const seen = reviewMedia(env) ? await auSeen(env, o) : null, dark = reviewMedia(env) && await nightOn(env), known = seen && !seen.length, trusted = reviewMedia(env) && !o.held && await auTrusted(env, o);
  if (trusted || (known && !dark)) { if (known) o.okFiles = true; else o.auto = true; return showMedia(env, o, queueOrder(env, o)); }   // → APPROVED USERS: every file was approved before, or they are an approved user (auto = nobody has seen the new files)
  const np = dark ? await nightPass(env, o) : 0; if (np) return showMedia(env, o, nightQueue(env, o, np));
  if (reviewMedia(env) || isDuo(o)) {   // Babecock is always checked by you first
    o.status = 'review'; if (seen && seen.length < o.clips.length) o.okN = o.clips.length - seen.length; await saveOrder(env, o);
    await say(env, o.chat, `✅ Order <b>#${o.id}</b> received! Our team is reviewing your media; then it goes into the queue. /status shows where it is.`, (kb => kb ? { reply_markup: kb } : undefined)(await shareKb(env, o)));
    return sendForReview(env, o, o.okN ? seen : o.clips.map((c, i) => i));   // → APPROVED USERS: only the new files
  }
  return showMedia(env, o, queueOrder(env, o));
}

// ---- Is your Station rendering right now? It checks in every minute while auto-render runs.
// A render that stops midway (page closed, crash, PC asleep) goes back to its place in the queue. The Station says every minute which order
// it is making (beat:<id>); after 6 silent minutes the order is free again. A page from before this update sends no beats: 90 minutes then.
const STALL_MS = 6 * 60000, STALL_OLD = 90 * 60000, STALL_MAX = 3;
async function freeStalled(env) {
  for (const x of (await listOpen(env)).filter(o => o.status === 'rendering')) {
    const b = env.ORDERS.fresh ? JSON.parse(await env.ORDERS.fresh('beat:' + x.id) || 'null') : await getJ(env, 'beat:' + x.id), mine = b && b.by === x.claim, at = Math.max(mine ? b.at : 0, x.renderStart || x.created || 0);
    if (Date.now() - at < (mine ? STALL_MS : STALL_OLD)) continue;
    const o = await getJ(env, 'order:' + x.id); if (!o || o.status !== 'rendering') continue;
    o.stalls = (o.stalls || 0) + 1; delete o.claim; await env.ORDERS.delete('beat:' + o.id);
    if (o.stalls >= STALL_MAX) { o.status = 'failed'; o.failedAt = Date.now(); o.note = 'the render stopped midway ' + o.stalls + ' times'; await saveOrder(env, o); await sayO(env, o, `⚠️ #${o.id}: the render stopped midway ${o.stalls} times, so I took it out of the queue. One of its files may be crashing the Station. /retry ${o.id} tries again, /review ${o.id} shows its files.`); continue; }
    o.status = 'queued'; await saveOrder(env, o); await sayO(env, o, `🔄 #${o.id}: its render stopped midway (Station closed, crashed or asleep). It's back in the queue, in its old place.`);
  }
}
// ---- ⏰ your reminders: orders that are waiting for YOU (a finished edit to send, media to review, a custom edit to make) and got lost in the chats
const WAITS = { check: ['🎬', 'finished, not sent yet'], review: ['🔎', 'photos and videos to review'], custom: ['✨', 'custom edit to make'] };
const waitSince = o => (o.stAt && o.stAt[0] === o.status && o.stAt[1]) || (o.status === 'check' && o.renderedAt) || (o.status === 'custom' && o.paidAt) || o.created || Date.now();
async function waitingOnYou(env) {
  const L = (await listOrders(env)).filter(o => WAITS[o.status] && (o.status !== 'check' || o.result) && o.user && !isOwner(env, o.user.id)); if (!L.length) return [];
  const U = {}, ids = [...new Set(L.map(o => String(o.user.id)))], got = env.ORDERS.getMany ? await env.ORDERS.getMany(ids.map(i => 'user:' + i)) : null;
  for (const i of ids) { const v = got ? (got instanceof Map ? got.get('user:' + i) : got['user:' + i]) : await env.ORDERS.get('user:' + i); if (v) try { U[i] = typeof v === 'string' ? JSON.parse(v) : v; } catch (e) {} }
  return L.filter(o => !(U[o.user.id] && U[o.user.id].gone)).sort((a, b) => waitSince(a) - waitSince(b));   // blocked the bot: you were already asked about that one
}
const agoTxt = ms => { const m = Math.max(1, Math.round(ms / 60000)); return m < 60 ? m + ' min' : m < 48 * 60 ? Math.round(m / 60) + ' h' : Math.round(m / 1440) + ' days'; };
function waitMsg(L, head) {
  const S = L.slice(0, 15), rows = []; let row = [];
  for (const o of S) { row.push({ text: `${WAITS[o.status][0]} Show #${o.id}`, callback_data: 'w:' + o.id }); if (row.length === 2) { rows.push(row); row = []; } } if (row.length) rows.push(row);
  return { parse_mode: 'HTML', text: `${head}\n\n` + S.map(o => `${WAITS[o.status][0]} <b>#${o.id}</b> ${esc((o.user && o.user.first_name) || '')}${o.paid ? ` · paid ${o.paid}⭐` : ''}: ${WAITS[o.status][1]} · ${agoTxt(Date.now() - waitSince(o))}`).join('\n') + (L.length > 15 ? `\n…and ${L.length - 15} more` : ''), reply_markup: { inline_keyboard: rows } };
}
const REM_MIN = 10;   // minutes before the first reminder, unless you set it with /reminders
const remCfg = async env => { const m = await env.ORDERS.get('rem:m'); if (m !== null && m !== undefined) return Number(m) || 0; return (await env.ORDERS.get('rem:h')) === '0' ? 0 : REM_MIN; };   // in minutes; 0 = off (rem:h = switched off before this was in minutes)
const remTxt = m => m % 60 ? m + ' min' : m / 60 + ' h';
async function remindYou(env) {   // every 10 minutes. One message for everything; again after 8 h if something still waits
  const h = await remCfg(env); if (!h || await nightOn(env)) return; const L = await waitingOnYou(env), now = Date.now(), old = (id => L.some(o => String(o.id) === id)), S = env.ORDERS;
  if (!L.length) return;
  const R = JSON.parse((S.fresh ? await S.fresh('rem:last') : await S.get('rem:last')) || 'null') || { seen: {} };
  const due = L.filter(o => now - waitSince(o) >= (o.status === 'custom' ? Math.max(720, h) : h) * 60000 - 60000), key = o => o.status + ':' + waitSince(o);
  if (!due.some(o => { const x = R.seen[o.id]; return !x || x[0] !== key(o) || now - x[1] >= 8 * 3600000; }) || (R.at && now - R.at < Math.min(60, h) * 60000 - 60000)) return;   // one message at a time; with a short wait, a new order isn't held back by the last reminder
  const n = { at: now, seen: {} }; for (const k in R.seen) if (old(k)) n.seen[k] = R.seen[k]; for (const o of due) n.seen[o.id] = [key(o), now];
  await putJ(env, 'rem:last', n); if (S.flush) await S.flush();
  const r = await TG(env, 'sendMessage', Object.assign({ chat_id: env.OWNER_ID }, waitMsg(due, `⏰ <b>${due.length === 1 ? 'An order is' : due.length + ' orders are'} waiting for you</b>`)));
  if (R.mid) try { await TG(env, 'deleteMessage', { chat_id: env.OWNER_ID, message_id: R.mid }); } catch (e) {}   // the old reminder goes, so they don't pile up
  if (r.ok && r.result) { n.mid = r.result.message_id; await putJ(env, 'rem:last', n); }
}
async function waitCmd(env, chat, t, wh) {   // /waiting · /reminders 30 · /reminders 2h · /reminders off
  const to = Object.assign({ chat_id: chat }, wh || {}), a = t.split(/\s+/)[1] || '';
  if (/^\/reminders/.test(t)) {
    if (a) { const x = /^(\d+)\s*(m|min|h)?$/i.exec(a), h = /^(off|stop|0)$/i.test(a) ? 0 : /^on$/i.test(a) ? REM_MIN : x ? Number(x[1]) * (/h/i.test(x[2] || '') ? 60 : 1) : -1; if (h !== 0 && !(h >= 10 && h <= 4320)) return TG(env, 'sendMessage', Object.assign({ text: 'Use /reminders 10 (minutes, 10 or more), /reminders 2h (hours, up to 72h) or /reminders off.' }, to)); await env.ORDERS.put('rem:m', String(h)); }
    const h = await remCfg(env); return TG(env, 'sendMessage', Object.assign({ text: h ? `⏰ I remind you when an order has waited about ${remTxt(h)} for you (custom edits: 12 h), and again every 8 h until it's done.\n/reminders 30 = 30 minutes · /reminders 2h = 2 hours · /reminders off · /waiting shows the list now` : '⏰ Reminders are off. /reminders on turns them back on. /waiting shows the list any time.' }, to));
  }
  const L = await waitingOnYou(env); return TG(env, 'sendMessage', Object.assign(L.length ? waitMsg(L, `⏰ <b>Waiting for you: ${L.length}</b>`) : { text: '✅ Nothing is waiting for you.' }, to));
}
async function stationOn(env) { const s = await getJ(env, 'station:seen'); return !!(s && !s.off && Date.now() - s.at < 3 * 60000); }
const AWAY = '🌙 <b>The bot is off right now.</b> It\'s still new, so we can\'t keep it running all day yet and it has to be turned off sometimes. Your order is saved, keeps its place in the queue, and gets made as soon as the bot is back on.';
async function awayNote(env) { return (await stationOn(env)) ? '' : '\n\n' + AWAY; }
async function awayTell(env) {   // the Station has been off for 15 minutes: tell the people in the queue why their video isn't here (once per time off, at most once in 20 h)
  const s = await getJ(env, 'station:seen'), now = Date.now(); if (!s || now - s.at < 15 * 60000 || await stationOn(env)) return; let n = 0;
  for (const x of (await listOpen(env)).filter(o => o.status === 'queued' && !o.anyway && !isOwner(env, o.chat) && !(o.awayAt && (o.awayAt >= s.at || now - o.awayAt < 20 * 3600000))).sort(queueSort)) {
    if (++n > 6) break; const o = await getJ(env, 'order:' + x.id); if (!o || o.status !== 'queued') continue;
    o.awayAt = now; await saveOrder(env, o); if (env.ORDERS.flush) await env.ORDERS.flush();
    if (isGone(await say(env, o.chat, `🌙 <b>Your video #${o.id} isn't made yet, because the bot had to be turned off for now.</b> It's still new, so we can't keep it running all day yet. Your order is saved and keeps its place. There's nothing you need to do: the video arrives here once the bot is back on.`, { disable_notification: true }))) await parkGone(env, o);
  }
}
async function queueOrder(env, o) {
  o.clips = o.clips.filter(c => !c.declined); o.status = 'queued'; o.queuedAt = Date.now(); await saveOrder(env, o);
  const L = (await listOpen(env)).filter(x => x.status === 'queued' || x.status === 'rendering'), q = L.filter(x => x.status === 'rendering').length + L.filter(x => x.status === 'queued').sort(queueSort).findIndex(x => x.id === o.id) + 1;
  const aw = await awayNote(env); if (aw) { o.awayAt = Date.now(); await saveOrder(env, o); }
  const told = await say(env, o.chat, `✅ Order <b>#${o.id}</b> is in the queue (place ${q}${o.priority ? ', ⚡ skipping the line' : ''}). Style: ${esc(o.preset)}, ${SHAPES[o.shape || 'v'][0]}. Your video will arrive here. /status shows where it is.${o.night && !aw ? '\n\n🌙 Every finished video is checked by our team before it is sent. It is night here, so yours may arrive in the morning.' : ''}${aw}`);
  if (o.own) return;
  if (isGone(told)) return parkGone(env, o);   // they blocked the bot while they waited for your review
  const who = o.user ? `${esc(o.user.first_name || '')}${o.user.username ? ' (@' + esc(o.user.username) + ')' : ''}` : 'someone';
  await sayO(env, o, `⏳ Queued #${o.id} from ${who}${o.paid ? ` · paid ${o.paid}⭐` : ''}: ${esc(o.preset)}, ${SHAPES[o.shape || 'v'][0]}, ${o.clips.length} clips. ${q} in the queue.${o.night ? ' 🌙 Night mode: you check the finished video.' : o.auto ? ' ✅ Approved user: new files not reviewed.' : ''}`, o.night ? { disable_notification: true } : undefined);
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
// The message with Approve / Decline. Telegram limits how fast a bot may post in a group: if it refuses there, the buttons go to your private chat, and if that
// fails too, the 10-minute check sends them again. An order never waits for you without buttons.
async function reviewBtns(env, o, D, again) {
  const n = (o.reviewIdx || o.clips).length, who = o.user ? o.user.first_name || 'Customer' : 'Customer', text = `#${o.id} · ${who} · ${o.custom ? 'custom edit' : o.preset}${o.paid ? ` · paid ${o.paid}⭐` : ''}: ${n} item${n === 1 ? '' : 's'}${n > 10 && !again ? ' (shown 10 at a time below)' : ''}. Tap a number to decline that item (❌), then:`;
  let r = await TG(env, 'sendMessage', Object.assign({ text, reply_markup: reviewKb(o) }, D));
  if (!(r && r.ok) && String(D.chat_id) !== String(env.OWNER_ID)) r = await TG(env, 'sendMessage', { chat_id: env.OWNER_ID, text: '🔎 ' + text + '\n(The files are in its topic. /review ' + o.id + ' sends them again.)', reply_markup: reviewKb(o) });
  if (r && r.ok) { o.btnAt = Date.now(); o.btnM = r.result && r.result.message_id ? [r.result.chat ? r.result.chat.id : D.chat_id, r.result.message_id] : null; } else { delete o.btnAt; console.log('review buttons failed', r && r.description); }
  o.stAt = o.stAt || [o.status, waitSince(o)];   // sending buttons again doesn't restart your reminder clock
  await saveOrder(env, o); return !!(r && r.ok);
}
async function lostBtns(env) {   // every 10 minutes
  let n = 0; for (const x of (await listOpen(env)).filter(o => o.status === 'review' && !o.btnAt && Date.now() - waitSince(o) > 60000)) { if (++n > 4) break; const o = await getJ(env, 'order:' + x.id); if (o && o.status === 'review' && !o.btnAt) await reviewBtns(env, o, await dest(env, o), true); }
}
async function sendForReview(env, o, idx) {
  const who = o.user ? `${esc(o.user.first_name || '')}${o.user.username ? ' (@' + esc(o.user.username) + ')' : ''}` : 'someone';
  const D = await dest(env, o), full = idx.length === o.clips.length;
  const what = o.custom ? `✨ <b>Custom edit</b>` : `${esc(o.preset)}, ${SHAPES[o.shape || 'v'][0]}${o.seconds ? ', ' + o.seconds + ' s' : ''}${o.look && LOOKS[o.look] ? ', ' + LOOKS[o.look][0] : ''}${o.adv && Object.keys(o.adv).length ? ', ⚙️ ' + Object.entries(o.adv).map(([k, v]) => k + ' ' + v).join(' ') : ''}${o.priority ? ', ⚡ skip the line' : ''}`;
  await TG(env, 'sendMessage', Object.assign({ parse_mode: 'HTML', text: `🔎 <b>Review #${o.id}</b> from ${who}: ${what}${o.paid ? `, paid ${o.paid}⭐` : ''}${o.tester ? ', 🧪 tester (free)' : ''}${o.lvFree ? ', 🎮 free (level ' + o.lv + ')' : ''}${o.gift ? ', 🎁 your gift (no watermark)' : o.trialUse ? ', 🎁 free trial' : o.free ? `, 🎁 free with ${o.creditsUsed} credits` : ''}. ${idx.length} item${idx.length === 1 ? '' : 's'} to check.${!full && o.okN ? ` ♻️ You approved their other ${o.okN} before.` : ''}${o.custom && o.notes && full ? `\n\n📝 <b>Notes:</b>\n${esc(o.notes).slice(0, 3000)}` : ''}` }, D));
  if (full) { try { await TG(env, o.song.video ? 'sendVideo' : 'sendAudio', Object.assign({ [o.song.video ? 'video' : 'audio']: o.song.file_id, caption: `#${o.id} song` }, D)); } catch (e) {} }
  o.reviewIdx = idx; delete o.btnAt; await saveOrder(env, o);
  if (isDuo(o)) await TG(env, 'sendMessage', Object.assign({ text: `👩 Babe: ${o.clips.map((c, i) => c.grp !== 'side' ? i + 1 : 0).filter(Boolean).join(', ')}\n🍆 Cock: ${o.clips.map((c, i) => c.grp === 'side' ? i + 1 : 0).filter(Boolean).join(', ')}\n\n⚠️ Approve only if everyone is clearly an adult performer or agreed to this. Social media photos of other people or celebrities: decline.` }, D));
  // the buttons come first, so you can always decide (and set a price) even if the photos/videos are slow to arrive
  await reviewBtns(env, o, D);
  await reviewPage(env, o, 0, D);
  try { await rvSend(env, o); } catch (e) { console.log('reviewers', e && e.message); }
}
// 10 photos/videos per message; a "show more" button posts the next 10 (Telegram limits how many messages a bot can post in a group per minute)
const waitTG = r => new Promise(z => setTimeout(z, Math.min(15, (r && r.parameters && r.parameters.retry_after) || 5) * 1000));
async function tgRetry(env, method, body) { let r = await TG(env, method, body); if (!r.ok && r.error_code === 429) { await waitTG(r); r = await TG(env, method, body); } return r; }
// returns how many of `part` reached the chat (stops early only when Telegram keeps saying slow down)
async function sendMediaPart(env, o, part, D) {
  const one = async i => {   // a file sent as a document or GIF can't be shown as a photo/video: try the other ways
    const c = o.clips[i], cap = { caption: String(i + 1) };
    const ways = c.as === 'document' ? ['sendDocument'] : c.as === 'animation' ? ['sendAnimation', 'sendDocument'] : [c.kind === 'photo' ? 'sendPhoto' : 'sendVideo', 'sendDocument', 'sendAnimation'];
    let r = null;
    for (const w of ways) { const key = { sendPhoto: 'photo', sendVideo: 'video', sendDocument: 'document', sendAnimation: 'animation' }[w]; r = await tgRetry(env, w, Object.assign({ [key]: c.file_id }, cap, D)); if (r.ok || r.error_code === 429) break; }
    return r;
  };
  const groupable = part.every(i => !o.clips[i].as);
  if (part.length > 1 && groupable) {
    const body = Object.assign({ media: part.map(i => ({ type: o.clips[i].kind === 'photo' ? 'photo' : 'video', media: o.clips[i].file_id, caption: String(i + 1) })) }, D);
    const r = await tgRetry(env, 'sendMediaGroup', body);
    if (r.ok) return part.length;
    if (r.error_code === 429) return 0;
  }
  let n = 0;
  for (const i of part) { const r = await one(i); if (r && !r.ok && r.error_code === 429) break; n++; }   // one by one (files, GIFs, or a group Telegram refused)
  return n;
}
async function reviewPage(env, o, start, D) {
  D = D || await dest(env, o);
  const idx = o.reviewIdx || o.clips.map((c, i) => i), part = idx.slice(start, start + 10);
  if (!part.length) return;
  const n = await sendMediaPart(env, o, part, D), next = start + n;
  if (next >= idx.length) return;
  const slow = n < part.length;   // Telegram asked to slow down part-way
  return tgRetry(env, 'sendMessage', Object.assign({ text: slow ? `#${o.id}: showing ${next} of ${idx.length}. Telegram asked to slow down: tap in a minute for the rest.` : `#${o.id}: showing ${next} of ${idx.length}.`, reply_markup: { inline_keyboard: [[{ text: `📎 Show ${next + 1}–${Math.min(idx.length, next + 10)}`, callback_data: `rvp:${o.id}:${next}` }]] } }, D));
}
// ---- 👀 reviewers: people you trust who check customers' photos/videos and the finished edits, in their own private chat with the bot ----
// They see the files, the song, the style and the order number. Never a name, a price, notes or messages. Custom orders, Babecock and your own edits stay with you.
// revs = [{ id, name, at, m, e }] · rvc:<code> = an invite (once, 7 days) · o.rvm = where their buttons are, updated as soon as anyone decides
const REV_MAX = 3;   // each reviewer costs several messages per order, and a request can only make so many
const revsOf = async env => (await getJ(env, 'revs')) || [];
const rvOk = o => !!o && !o.own && !o.custom && !isDuo(o) && !o.held && (o.status === 'review' || (o.status === 'check' && !!o.result));
const rvTG = (env, method, chat, body) => tgRetry(env, method, Object.assign({ _raw: true, chat_id: chat, protect_content: true }, body));   // protect_content: can't be forwarded or saved
const rvIdx = o => o.status === 'review' && o.reviewIdx ? o.reviewIdx : o.clips.map((c, i) => i);
function rvKb(o, sure) {
  if (sure) return { inline_keyboard: [[{ text: '⚠️ Yes, deny the whole order', callback_data: 'rv:N:' + o.id }], [{ text: '↩️ No, go back', callback_data: 'rv:b:' + o.id }]] };
  const no = { text: '⛔ Deny', callback_data: 'rv:n:' + o.id };
  const ask = { text: '🙋 Ask the owner', callback_data: 'rv:w:' + o.id }, rows = [];
  if (o.status === 'check') return { inline_keyboard: [[{ text: '✅ Send to customer', callback_data: 'rv:d:' + o.id }], [{ text: '🔁 Redo (new take)', callback_data: 'rv:o:' + o.id }, no], [{ text: '📎 Their files', callback_data: `rv:f:${o.id}:0` }, ask]] };
  const idx = rvIdx(o); for (let k = 0; k < idx.length; k += 5) rows.push(idx.slice(k, k + 5).map(i => ({ text: (o.clips[i] && o.clips[i].declined ? '❌' : '') + (i + 1), callback_data: `rv:x:${o.id}:${i}` })));
  return { inline_keyboard: rows.concat([[{ text: '✅ Approve', callback_data: 'rv:a:' + o.id }], [{ text: '↩️ Ask for replacements', callback_data: 'rv:r:' + o.id }], [no, ask]]) };
}
async function rvPage(env, o, chat, start) {
  const idx = rvIdx(o), part = idx.slice(start, start + 10); if (!part.length) return;
  const next = start + await sendMediaPart(env, o, part, { chat_id: chat, protect_content: true, _raw: true });
  if (next < idx.length) await rvTG(env, 'sendMessage', chat, { text: `#${o.id}: showing ${next} of ${idx.length}.`, reply_markup: { inline_keyboard: [[{ text: `📎 Show ${next + 1}–${Math.min(idx.length, next + 10)}`, callback_data: `rv:f:${o.id}:${next}` }]] } });
}
async function rvSend(env, o, only) {   // a new review or a finished edit: to every reviewer
  if (!rvOk(o)) return; const all = await revsOf(env), was = o.rvFor === o.status ? o.rvm || [] : [], L = (only ? all.filter(r => r.id === only) : all).filter(r => !(o.user && o.user.id === r.id) && !was.some(m => m[0] === r.id)); if (!L.length) return;
  const info = `${o.preset}, ${SHAPES[o.shape || 'v'][0]}${o.seconds ? ', ' + o.seconds + ' s' : ''}`, idx = rvIdx(o), n = idx.length, sent = [], quiet = {}, gone = [];   // these ring at night too: a reviewer who is awake can send them out
  for (const r of L) {
    const x = o.status === 'check'
      ? await rvTG(env, o.result.kind === 'video' ? 'sendVideo' : 'sendDocument', r.id, Object.assign({ [o.result.kind === 'video' ? 'video' : 'document']: o.result.file_id, caption: `🎬 #${o.id} is finished (${info}).\nWatch it to the end: is it on the beat, with no broken clips?${o.unseen ? '\n⚠️ Nobody has checked these files yet: tap 📎 first.' : ''}`, reply_markup: rvKb(o) }, quiet))
      : await rvTG(env, 'sendMessage', r.id, Object.assign({ text: `🔎 Review #${o.id}: ${info}\n${n} file${n === 1 ? '' : 's'} to check. Tap a number to decline that one (❌), then choose:`, reply_markup: rvKb(o) }, quiet));
    if (isGone(x)) { gone.push(r); continue; }
    if (!x.ok) { console.log('reviewer', x.description); continue; }
    sent.push([r.id, (x.result || {}).message_id]);
    if (o.status === 'review') {
      if (o.song && o.song.file_id && n === o.clips.length) await rvTG(env, o.song.video ? 'sendVideo' : 'sendAudio', r.id, Object.assign({ [o.song.video ? 'video' : 'audio']: o.song.file_id, caption: `#${o.id} song` }, quiet));
      if (idx.slice(0, 10).some(i => o.clips[i].as)) await rvTG(env, 'sendMessage', r.id, { text: `#${o.id}: the files`, reply_markup: { inline_keyboard: [[{ text: '📎 Show the files', callback_data: `rv:f:${o.id}:0` }]] } });   // these go one by one: only when asked
      else await rvPage(env, o, r.id, 0);
    }
  }
  if (gone.length) { await putJ(env, 'revs', (await revsOf(env)).filter(r => !gone.some(g => g.id === r.id))); await say(env, env.OWNER_ID, `👀 ${gone.map(g => esc(g.name)).join(', ')} blocked the bot, so they are not a reviewer any more. /reviewer NAME makes a new link.`); }
  if (!sent.length) return;
  const now = await getJ(env, 'order:' + o.id); if (!now || now.status !== o.status) { for (const m of sent) await rvLabel(env, m, '✅ Already handled'); return; }   // someone decided while these were on their way
  now.rvm = (now.rvFor === now.status ? now.rvm || [] : []).concat(sent); now.rvFor = now.status; o.rvm = now.rvm; o.rvFor = now.rvFor; await saveOrder(env, now);
}
async function rvCatch(env, now) {   // every 10 minutes: anything waiting that a reviewer never got (left over from the night, a failed send, a new reviewer). Two at a time
  const R = await revsOf(env); if (!R.length) return; let n = 0;
  for (const x of (await listOpen(env)).filter(o => rvOk(o) && (o.rvTry || 0) < 3 && (now || Date.now() - waitSince(o) > 3 * 60000)).sort((a, b) => waitSince(a) - waitSince(b))) {
    const has = x.rvFor === x.status ? x.rvm || [] : []; if (!R.some(r => !(x.user && x.user.id === r.id) && !has.some(m => m[0] === r.id))) continue;
    if (++n > 2) break; const o = await getJ(env, 'order:' + x.id); if (!rvOk(o)) continue; o.rvTry = (o.rvTry || 0) + 1; await saveOrder(env, o); await rvSend(env, o);
  }
}
async function rvNight(env, on) {   // tell the reviewers
  for (const r of await revsOf(env)) await rvTG(env, 'sendMessage', r.id, { text: on ? '🌙 Night mode is on: the owner is away.\n\nNew orders are now made without checking the files first, so you mostly get finished videos. If you are awake, you can send them out, redo or deny them.\n\n⚠️ When it says nobody has checked the files yet, tap 📎 Their files before you send it.' : '☀️ Night mode is off. New files come to you first again, before the edit is made.' });
}
const rvLabel = (env, m, t) => m[1] ? TG(env, 'editMessageReplyMarkup', { _raw: true, chat_id: m[0], message_id: m[1], reply_markup: { inline_keyboard: [[{ text: t, callback_data: 'noop' }]] } }) : null;
const rvDone = o => o.rvFor === 'check' ? (o.status === 'done' ? '✅ Sent to the customer' : o.status === 'queued' ? '🔁 Being made again' : '✔️ Handled') : o.status === 'queued' ? '✅ Approved' : o.status === 'replace' ? '↩️ Asked for replacements' : '✔️ Handled';
async function rvSync(env, o, not) {   // a number was tapped: everyone sees the same ❌
  for (const m of o.rvm || []) if (m[1] && !(not && m[0] === not)) await TG(env, 'editMessageReplyMarkup', { _raw: true, chat_id: m[0], message_id: m[1], reply_markup: rvKb(o) });
}
async function rvButton(env, q) {
  const [, kind, id, n] = q.data.split(':'), chat = q.message.chat.id, back = (t, x) => rvTG(env, 'sendMessage', chat, Object.assign({ text: t }, x || {}));
  const R = await revsOf(env), me = R.find(r => r.id === q.from.id); if (!me) return back('You are not a reviewer any more.');
  const o = await getJ(env, 'order:' + id);
  if (!rvOk(o) || (o.user && o.user.id === me.id)) { if (q.message.message_id) await rvLabel(env, [chat, q.message.message_id], '✔️ Handled'); return back(`#${id} was already handled. Nothing to do.`); }
  if (kind === 'f') return rvPage(env, o, chat, Math.max(0, Number(n) || 0));
  if (kind === 'w') { await sayO(env, o, `🙋 <b>${esc(me.name)}</b> wants you to decide on #${o.id} (${o.status === 'check' ? 'the finished edit' : 'the files'}).`, { reply_markup: { inline_keyboard: [[{ text: '👀 Show it', callback_data: 'w:' + o.id }]] } }); return back(`👍 #${o.id}: the owner was asked to decide. You can leave this one.`); }
  if ((['x', 'a', 'r'].includes(kind) && o.status !== 'review') || (['d', 'o'].includes(kind) && o.status !== 'check')) return back(`#${o.id} has moved on. Use its newest message.`);
  if (kind === 'n' || kind === 'b') return q.message.message_id ? TG(env, 'editMessageReplyMarkup', { _raw: true, chat_id: chat, message_id: q.message.message_id, reply_markup: rvKb(o, kind === 'n') }) : undefined;
  if (kind === 'N' && o.paid > 0) {   // denying gives Stars back: that stays your decision
    if (q.message.message_id) await TG(env, 'editMessageReplyMarkup', { _raw: true, chat_id: chat, message_id: q.message.message_id, reply_markup: rvKb(o) });
    await sayO(env, o, `⛔ <b>${esc(me.name)}</b> wants to deny #${o.id}. It was paid (${o.paid}⭐), so you decide.`, { reply_markup: { inline_keyboard: [[{ text: '👀 Show it', callback_data: 'w:' + o.id }]] } }); return back(`👍 #${o.id}: the owner has to confirm this one, and was asked. You can leave it.`);
  }
  if (kind === 'x') { const c = o.clips[Number(n)]; if (!c) return; c.declined = !c.declined; await saveOrder(env, o); await rvSync(env, o); if (o.btnM && o.btnM[1]) await TG(env, 'editMessageReplyMarkup', { chat_id: o.btnM[0], message_id: o.btnM[1], reply_markup: reviewKb(o) }); return; }
  if (kind === 'a' && !o.clips.some(c => !c.declined)) return back('Every file is declined. Tap "Ask for replacements" instead.');
  if (kind === 'r' && !o.clips.some(c => c.declined)) return back('First tap the numbers of the files to replace, then this button.');
  if (!['a', 'r', 'd', 'o', 'N'].includes(kind)) return;
  // the same steps as your own buttons; what they answer (it can hold a name or a price) goes to your side, not to the reviewer
  const D = await dest(env, o), was = o.status, all = o.rvm || [];
  await ownerButton(env, { data: `${kind}:${id}`, from: q.from, message: { message_id: (o.btnM || [])[1] || 0, message_thread_id: D.message_thread_id, chat: { id: D.chat_id } } });
  const a = await getJ(env, 'order:' + id);
  if (a && a.status === was) return back(`⚠️ #${id}: that didn't work. The owner can see why.`);
  const w = R.find(r => r.id === me.id); w[was === 'check' ? 'e' : 'm'] = (w[was === 'check' ? 'e' : 'm'] || 0) + 1; await putJ(env, 'revs', R);
  if (kind === 'N') { for (const m of all) await rvLabel(env, m, '⛔ Denied'); await say(env, env.OWNER_ID, `👀 <b>${esc(me.name)}</b> denied #${id} (free order).`, { disable_notification: true }); return back(`⛔ #${id} was denied and the customer was told.`); }
  if (a) await sayO(env, a, `👀 <b>${esc(me.name)}</b> ${{ a: 'approved the files', r: 'asked for replacements', d: 'sent the finished edit to the customer', o: 'asked for a new take' }[kind]} (#${id}).`, { disable_notification: true });
  return back({ a: `✅ #${id} approved. It gets made now.`, r: `↩️ #${id}: the customer was asked for new files. They come to you when they arrive.`, d: `✅ #${id} was sent to the customer.`, o: `🔁 #${id} is being made again. The new take comes to you.` }[kind]);
}
async function rvStart(env, chat, from, code) {   // they opened your invite link
  if (isOwner(env, from.id)) return say(env, chat, '👀 This link is for your reviewer: send it to them. It works once.');
  const c = await getJ(env, 'rvc:' + code); if (!c) return say(env, chat, 'This link was already used or has expired.');
  return TG(env, 'sendMessage', { _raw: true, chat_id: chat, parse_mode: 'HTML', text: `👀 <b>Hi ${esc(c.name)}! You are invited to the review team.</b>\n\nYou get people's photos and videos to check before their edit is made, and the finished edit before it is sent. Some of it can be adult content.\n\n• You are 18 or older\n• Everything you see here is private: no saving, sharing or talking about it\n• Decline anything that looks underage, stolen, or shared without consent, and tap 🙋 Ask the owner`, reply_markup: { inline_keyboard: [[{ text: "✅ I'm 18+ and I'll keep it private", callback_data: 'rvj:' + code }]] } });
}
async function rvJoin(env, q) {
  const chat = q.message.chat.id, code = q.data.slice(4), k = 'rvc:' + code, c = env.ORDERS.fresh ? JSON.parse(await env.ORDERS.fresh(k) || 'null') : await getJ(env, k), R = await revsOf(env);
  if (isOwner(env, q.from.id)) return; if (R.some(r => r.id === q.from.id)) return rvTG(env, 'sendMessage', chat, { text: 'You are already on the team 👍' });
  if (!c) return say(env, chat, 'This link was already used or has expired.');
  if (R.length >= REV_MAX) return say(env, chat, 'The review team is full right now.');
  await env.ORDERS.delete(k); R.push({ id: q.from.id, name: c.name, at: Date.now() }); await putJ(env, 'revs', R);
  await rvTG(env, 'sendMessage', chat, { text: '🎉 You are on the review team!\n\n🔎 New files: tap the number of a bad one, then "Ask for replacements". All good? "Approve".\n🎬 Finished edits: "Send to customer" or "Redo".\n⛔ "Deny" turns down the whole order.\n🙋 Not sure? "Ask the owner".\n\nIf someone else decides first, your buttons change by themselves. Keep notifications on for this chat.' });
  await say(env, env.OWNER_ID, `👀 <b>${esc(c.name)}</b> joined as a reviewer. /reviewers shows what they did.`);
  let n = 0; for (const x of (await listOrders(env)).filter(rvOk)) { if (++n > 3) break; const o = await getJ(env, 'order:' + x.id); if (o) await rvSend(env, o, q.from.id); }   // what is waiting right now
}
async function reviewersCmd(env, chat, t, wh) {
  const out = x => TG(env, 'sendMessage', Object.assign({ chat_id: chat, text: x, parse_mode: 'HTML', disable_web_page_preview: true }, wh || {})), cmd = t.split(/\s+/)[0].split('@')[0], name = hName(t.split(/\s+/).slice(1).join(' ')), R = await revsOf(env);
  if (cmd === '/reviewer' && name) {
    if (R.some(r => r.name.toLowerCase() === name.toLowerCase())) return out(`${esc(name)} is already a reviewer. /reviewer_off ${esc(name)} removes them.`);
    if (R.length >= REV_MAX) return out(`You already have ${REV_MAX} reviewers, the most possible. /reviewer_off NAME removes one.`);
    const b = new Uint8Array(12); crypto.getRandomValues(b); const code = [...b].map(x => x.toString(16).padStart(2, '0')).join(''); await putJ(env, 'rvc:' + code, { name }, 7 * 86400);
    return out(`👀 <b>Link for ${esc(name)}</b> (works once, for 7 days). Send it only to them:\n\nhttps://t.me/${await botName(env)}?start=rev_${code}\n\nThey check customers' files and finished edits in their own chat with the bot. They don't see names, prices, notes or messages, and can't forward or save what they get. Custom orders and Babecock still come only to you. You keep getting everything too: whoever decides first wins.`);
  }
  if (cmd === '/reviewer_off') {
    const r = R.find(r => r.name.toLowerCase() === name.toLowerCase()); if (!r) return out(name ? `No reviewer called ${esc(name)}. /reviewers shows the list.` : 'Use: /reviewer_off NAME');
    await putJ(env, 'revs', R.filter(x => x !== r)); await rvTG(env, 'sendMessage', r.id, { text: 'You are no longer on the review team. Thank you for your help! Please delete this chat.' }); return out(`✅ ${esc(r.name)} is not a reviewer any more. Their buttons stopped working.`);
  }
  if (!R.length) return out('👀 No reviewers yet. /reviewer NAME makes a link for someone you trust.');
  return out(`👀 <b>Reviewers</b>\n${R.map(r => `<b>${esc(r.name)}</b>: ${r.m || 0} media check${r.m === 1 ? '' : 's'}, ${r.e || 0} finished edit${r.e === 1 ? '' : 's'}`).join('\n')}\n\n/reviewer NAME adds one · /reviewer_off NAME removes one`);
}
// ---- 📤 /autosend: once somebody approved the files of an order, its finished video goes straight to the customer. 'on' = made on your own Station, 'all' = on a helper's PC too, 'off' = you check every finished video
const autoSend = async env => (await env.ORDERS.get('autosend')) || 'on';
async function filesOk(env, o) {   // every file in it was approved by you or a reviewer. Not: night orders nobody checked, a new take you asked for, or someone you marked ✋
  if (!o.okFiles || o.custom || o.night || o.unseen || o.watch || !o.user || o.clips.some(c => c.fresh)) return false; const u = await getJ(env, 'user:' + o.user.id); return !(u && u.noauto);
}
async function autoCmd(env, chat, t, wh) {
  const a = (t.trim().split(/\s+/)[1] || '').toLowerCase(); if (['on', 'all', 'off'].includes(a)) await env.ORDERS.put('autosend', a); const v = await autoSend(env);
  return TG(env, 'sendMessage', Object.assign({ chat_id: chat, parse_mode: 'HTML', text: (v === 'off' ? '✋ <b>Auto-send is off.</b> You check every finished video before it goes out.' : `📤 <b>Auto-send is on${v === 'all' ? ', helpers included' : ''}.</b> When the files of an order were approved, the finished video goes straight to the customer and you get a copy.${v === 'all' ? '' : '\n\nVideos made on a helper\'s PC still come to you first, except for /approved users.'}`) + '\n\n/autosend on = your own Station\n/autosend all = helpers too\n/autosend off = check everything' }, wh));
}
// ---- 👁 /showmedia: an order that didn't need your review still shows you its files. One sound per order, day and night (/showmedia silent = none). Nothing waits for you; ⛔ stops it
const showOn = async env => (await env.ORDERS.get('showmedia')) !== '0';
const showKb = (o, sure) => ({ inline_keyboard: sure ? [[{ text: '⚠️ Yes, deny it' + (o.paid ? ` and refund ${o.paid}⭐` : ''), callback_data: 'N:' + o.id }], [{ text: '↩️ No, go back', callback_data: 'sm:b:' + o.id }]] : [[{ text: '⛔ Something is wrong: deny it', callback_data: 'sm:n:' + o.id }]] });
async function showMedia(env, o, queued) {
  const r = await queued; try {   // first into the queue: if Telegram is slow, the order is already safe
    if (!o.user || isOwner(env, o.user.id) || !(await showOn(env))) return r; const D0 = await dest(env, o), D = Object.assign({ disable_notification: true }, D0), n = o.clips.length, mute = (await env.ORDERS.get('showmedia')) === 'silent';
    await TG(env, 'sendMessage', Object.assign({ parse_mode: 'HTML', text: `👁 <b>#${o.id}</b>: ${n} file${n === 1 ? '' : 's'}, no review needed. Already in the queue.`, reply_markup: showKb(o) }, mute ? D : D0)); await reviewPage(env, o, 0, D);
  } catch (e) { console.log('showmedia', e && e.message); } return r;
}
async function showTap(env, q) { const [, k, id] = q.data.split(':'), o = await getJ(env, 'order:' + id); return TG(env, 'editMessageReplyMarkup', { chat_id: q.message.chat.id, message_id: q.message.message_id, reply_markup: !o || ['done', 'cancelled'].includes(o.status) ? { inline_keyboard: [[{ text: o && o.status === 'done' ? '✔️ Already sent to the customer' : '✔️ Already cancelled', callback_data: 'noop' }]] } : showKb(o, k === 'n') }); }
async function showCmd(env, chat, t, wh) {
  const a = (t.trim().split(/\s+/)[1] || '').toLowerCase(); if (a === 'on') await env.ORDERS.delete('showmedia'); else if (a === 'off') await env.ORDERS.put('showmedia', '0'); else if (a === 'silent') await env.ORDERS.put('showmedia', 'silent'); const on = await showOn(env), mute = (await env.ORDERS.get('showmedia')) === 'silent';
  return TG(env, 'sendMessage', Object.assign({ chat_id: chat, parse_mode: 'HTML', text: on ? '👁 <b>Showing media is on.</b> When an order skips your review, you still get its files, ' + (mute ? 'without a sound' : 'with a sound, at night too') + '. The order doesn\'t wait for you.\n' + (mute ? '/showmedia on = with a sound' : '/showmedia silent = no sound') + '\n/showmedia off = only the finished video' : '🙈 <b>Showing media is off.</b> Orders that skip your review only show you the finished video.\n/showmedia on turns it back on' }, wh));
}
async function denyOrder(env, o, block) {
  const refunded = await cancelOrder(env, o, false, true);
  await say(env, o.chat, `❌ Sorry, we can't take order #${o.id}.${refunded ? ` Your ${o.paid}⭐ were refunded.` : ''}`);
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
  if (!u) u = { id: from.id, credits: 0, joined: Date.now(), invites: 0, isNew: true, lc: from.language_code || '' };
  u.name = from.first_name || u.name || ''; u.username = from.username || u.username || '';
  return u;
}
// per-customer tallies (from this update on): credits earned by source, credits spent, Stars paid, videos received
function bump(u, k, n) { if (!u) return; u.st = u.st || { since: Date.now() }; u.st[k] = (u.st[k] || 0) + n; }
const saveUser = (env, u) => { const c = Object.assign({}, u); delete c.isNew; return putJ(env, 'user:' + u.id, c); };
async function botName(env) {
  let n = await env.ORDERS.get('botname'); if (n) return n;
  const r = await TG(env, 'getMe', {}); n = r.ok ? r.result.username : ''; if (n) await env.ORDERS.put('botname', n); return n;
}
// when a customer's video is delivered: pay their inviter (once), then offer the showcase
// ---- HD copies: a long video is squeezed to fit Telegram's 50 MB. The Station also keeps a full-quality copy and uploads it to your
// R2 bucket only when you tap "Send HD link". The customer gets a link like https://pub-….r2.dev/hd/<random>.mp4 (nothing about you in it), deleted after 7 days.
const hdOn = env => !!(env.HD && env.HD_URL);
async function hdList(env, k, id, add) { const L = (await getJ(env, k)) || [], i = L.indexOf(id); if (add && i < 0) L.push(id); if (!add && i >= 0) L.splice(i, 1); else if (!add) return L; await putJ(env, k, L.slice(-30)); return L; }
// Bots can't download a file over 20 MB back from Telegram. So for a big finished video the Station also uploads it in pieces under 20 MB
// (stored in Telegram, silently, the messages are deleted right away). Before/After downloads the pieces and joins them again: same file, no quality lost.
async function partsStart(env, id, fileId, url) {
  const n = Math.min(4, Number(url.searchParams.get('parts')) || 0); if (!n || !fileId) { await env.ORDERS.delete('rparts:' + id); return undefined; }
  const t = Math.random().toString(36).slice(2, 12); await putJ(env, 'rparts:' + id, { t, n, f: fileId, ids: [], at: Date.now() }, 30 * 86400); return t;
}
// Every edit of yours is remembered by itself for 30 days (mine:e:<key>), found again by its Redo button or by the video you reply to
const MINE_KEEP = 30 * 86400;
async function findMine(env, key, msg) {   // {e: the edit} | {order: id} | {old: true} (made before edits were remembered one by one) | {}
  if (!key && msg && msg.reply_markup) for (const b of (msg.reply_markup.inline_keyboard || []).flat()) {
    const d = b.callback_data || ''; if (d.startsWith('mine:redo:')) key = d.slice(10); else if (/^o:\w+$/.test(d)) return { order: d.slice(2) };
  }
  const v = msg && (msg.video || msg.document || msg.animation), u = v && v.file_unique_id;
  if (!key && u) key = await env.ORDERS.get('mine:u:' + u);
  if (key) { const e = await getJ(env, 'mine:e:' + key); return e ? { e } : { gone: true }; }
  if (!v) return {};
  const l = await getJ(env, 'mine:last'); if (l && ((l.result && l.result.file_id === v.file_id) || (u && await env.ORDERS.get('bc:last:mine') === u))) return { e: l };
  return { old: true };
}
async function redoReply(env, m, from, wh) {   // /redo: alone = your last edit, as a reply to a finished video = that one
  const R = m.reply_to_message, msg = { chat: m.chat, message_id: m.message_id, message_thread_id: m.message_thread_id };
  if (!R || R.forum_topic_created) return onUpdate(env, { callback_query: { id: '0', data: 'mine:redo', from, message: msg } });
  const f = await findMine(env, '', R);
  if (f.order) return onUpdate(env, { callback_query: { id: '0', data: 'o:' + f.order, from, message: R } });
  if (f.e) return redoMineEdit(env, f.e, wh);
  return TG(env, 'sendMessage', Object.assign({ text: f.gone ? 'That edit is no longer kept (30 days).' : f.old ? "I can't find the files of that video: it isn't one of your own edits, or it was made before I kept each edit separately. Your latest edit: send /redo without replying." : 'Reply /redo to a finished video, or send /redo by itself for your latest edit.' }, wh));
}
// ---- 📥 /hd: one of your own finished edits again in full quality (also ones a helper's PC made). Your own Station renders it from the saved
// cuts, or, for edits made before cuts were saved, from the same settings and seed. hdc = where its edit is kept: an order id, or mine:<key>
const hdBtn = d => ({ text: '📥 HD copy', callback_data: 'hd:k:' + d });
async function hdCmd(env, m, wh, tap) {
  const out = x => TG(env, 'sendMessage', Object.assign({ text: x, parse_mode: 'HTML' }, wh)), R = m.reply_to_message, rp = R && !R.forum_topic_created ? R : null;
  let src = null, key = '', mine = false, older = false;
  if (rp) {
    const f = await findMine(env, '', rp); if (f.gone) return out('That edit is no longer kept (30 days).');
    if (f.e) { src = f.e; mine = true; key = src.k ? 'mine:' + src.k : ''; }
    else if (f.order) {
      src = await getJ(env, 'order:' + f.order); key = f.order; if (!src) return out('That edit is no longer kept (30 days).'); if (!src.own) return out('/hd is only for your own edits, and that one is a customer\'s.');
      const v = rp.video || rp.document || rp.animation, u = v && v.file_unique_id, last = u && await env.ORDERS.get('bc:last:' + src.id); older = !!(last && last !== u);
    }
    if (!src) return out('I can\'t tell which edit that is. Reply /hd to the video I sent you, the one with the 🔁 Redo button under it.');
  } else {
    const a = await getJ(env, 'mine:last'), b = await getJ(env, 'own:last'), o = b && !(a && a.sentAt > b.at) ? await getJ(env, 'order:' + b.id) : null;
    if (o) { src = o; key = o.id; } else if (a) { src = a; mine = true; key = a.k ? 'mine:' + a.k : ''; } else return out('Reply /hd to one of your own finished edits.');
  }
  const H = key ? await getJ(env, 'hdc:' + key) : null;   // made before: the same file or link again, no new render
  if (H && H.f) { const r = await TG(env, 'sendDocument', Object.assign({ document: H.f, caption: '📥 Your edit in full quality. Open it, then Share → Save Video.' }, wh)); if (r.ok) return; }
  if (H && H.t && await env.ORDERS.get('full:' + H.t)) return TG(env, 'sendMessage', Object.assign({ text: '📥 <b>Your edit in full quality</b>\n\nOpen it on your phone and save it.', parse_mode: 'HTML', link_preview_options: { is_disabled: true }, reply_markup: { inline_keyboard: [[{ text: '📥 Open and save', url: ORIGIN + '/v/' + H.t }]] } }, wh));
  const J = mine ? src.job : src, kept = key && !src.tpl ? !!(await env.ORDERS.get('edit:' + key)) : false;
  if (!src.song || !(src.clips || []).length || (!kept && !(J && J.preset && J.seed))) return out('I didn\'t keep the cuts of that edit (it was set up by hand in the editor before cuts were saved), so I can\'t make the same one again. Its full-quality copy came right after the video: search this chat for "full quality".');
  if (!mine && src.status !== 'done') return out(`#${src.id} is being made again right now. Send /hd when it's finished.`);
  const dup = (await listOpen(env)).find(x => x.hdc && x.hdc === key && ['queued', 'rendering'].includes(x.status)); if (dup) return out('📥 The HD copy of that edit is already in line.');
  const me = Number(env.OWNER_ID), d = { id: newId(), chat: me, user: { id: me, first_name: 'You' }, created: Date.now(), custom: false, trial: false, tester: true, own: true, ownWhere: wh, hdc: key || 'x', hdx: kept, toldMaking: true, anyway: true, song: src.song, clips: src.clips.filter(c => !c.declined), preset: (J && J.preset) || 'My edit', shape: (J && J.shape) || 'v', seconds: Math.min(OWN_MAX, Number(J && J.seconds) || OWN_MAX) };
  for (const k of ['cuts', 'sections', 'from', 'bpm', 'tpl']) if (src[k] !== undefined) d[k] = src[k]; for (const k of ['seed', 'look', 'adv']) if (J && J[k]) d[k] = J[k]; if (mine) d.hf = true;
  d.status = 'queued'; d.queuedAt = Date.now(); await saveOrder(env, d);
  return out(`📥 <b>Making the HD copy</b>${src.song.name ? '\n🎵 ' + esc(src.song.name) : ''}\n\n${kept ? 'Same cuts, same effects, just sharper.' : 'I don\'t have its saved cuts, so I make it again with the same settings. It should come out the same or very close.'}${older ? '\n⚠️ You replied to an older take. I make the newest one.' : ''}\n\nOnly your own Station can make it, on the newest page: open it on your PC and tap ▶ Start. It comes here as a file, or as a link if it's over 50 MB.`);
}
async function redoMineEdit(env, last, wh) {
  if (await env.ORDERS.get('mine:hold') === 'waiting') await env.ORDERS.put('mine:hold', 'drop', { expirationTtl: 300 });
  const cur = await getJ(env, 'mine'); if (cur && (cur.song || (cur.clips || []).length)) return TG(env, 'sendMessage', Object.assign({ text: 'You have another edit in progress. Send /newedit first, then redo again.' }, wh));
  const back = Object.assign({}, last, { redoJob: last.job || null, where: wh }); delete back.job; delete back.sentAt; delete back.result;
  await putJ(env, 'mine', back, 7 * 86400);
  const what = (last.song && last.song.name ? '\n🎵 ' + esc(last.song.name) : '') + ` · ${(last.clips || []).length} clips` + (last.sentAt ? ' · made ' + new Date(last.sentAt - 6 * 3600000).toISOString().slice(5, 16).replace('T', ' ') : '');
  return TG(env, 'sendMessage', Object.assign({ parse_mode: 'HTML', text: (back.redoJob ? `🔁 Ready to redo: ${esc(back.redoJob.preset || '')}${back.redoJob.look ? ' · look ' + esc(back.redoJob.look) : ''}. Open the Station → 🎬 My edit → <b>🔁 Redo (same settings)</b>.` : '🔁 The files are back. Open RhythmForge → 🎬 My edit → ✨ Open in editor or ⚡ Auto-generate.') + what }, wh));
}
async function promoJob(env, only) {   // what the Station needs for the next before/after: the raw clips and the finished video
  const L = (await getJ(env, 'promoq')) || [];
  for (const id of L) {
    if (only && id !== only) continue;
    const src = id === 'mine' ? await getJ(env, 'mine:last') : await getJ(env, 'order:' + id);
    if (src && src.result && src.result.file_id && (src.clips || []).length && !only) {
      const rp = await getJ(env, 'rparts:' + id);
      if (rp && rp.f === src.result.file_id) {
        if (rp.ids.filter(Boolean).length === rp.n) src.result = Object.assign({}, src.result, { parts: rp.ids });
        else if (Date.now() - rp.at < 6 * 60000) continue;   // its pieces are still uploading: next round
      }
    }
    if (src && src.result && src.result.file_id && (src.clips || []).length) return { id, clips: src.clips.filter(c => !c.declined).slice(0, 8).map(c => ({ file_id: c.file_id, kind: c.kind })), result: src.result };
    await hdList(env, 'promoq', id, false);
    const wh = await getJ(env, 'promo:where:' + id); if (wh) await TG(env, 'sendMessage', Object.assign({ text: `🎞 Can't make the before/after for ${id === 'mine' ? 'your edit' : '#' + id}: its clips or finished video are gone.` }, wh));
  }
  return null;
}
async function askHd(env, o) {
  return sayO(env, o, `📉 <b>#${o.id}</b>: ${o.seconds || ''} s had to be squeezed to ${(o.hdMbps || 0).toFixed(1)} Mbps to fit Telegram, so it looks softer. The Station also made a <b>full-quality copy</b> (${Math.round(o.hdMb)} MB).\n\nUpload it and send the customer an HD download link? The link shows nothing about you and is deleted after 7 days.`, { reply_markup: { inline_keyboard: [[{ text: '⬆️ Send HD link', callback_data: 'hd:y:' + o.id }, { text: '✖️ No', callback_data: 'hd:n:' + o.id }]] } });
}
const SHARE_TXT = { en: 'Get a music video cut to the beat of your song 🎬', es: 'Consigue un video musical cortado al ritmo de tu canción 🎬', ru: 'Музыкальное видео в ритм твоей песни 🎬', pt: 'Ganhe um videoclipe cortado no ritmo da sua música 🎬' };
const SHARE_FREE = { en: 'Send this bot a song and your clips and it makes an edit cut to the beat 🎬 Your first one is free', es: 'Mándale a este bot una canción y tus clips y te hace un edit al ritmo 🎬 El primero es gratis', ru: 'Отправь этому боту песню и свои клипы, и он сделает эдит в ритм 🎬 Первый бесплатно', pt: 'Manda uma música e seus clipes pra esse bot e ele faz um edit no ritmo 🎬 O primeiro é grátis' };
const shareTxt = (env, l) => (trialOn(env) ? SHARE_FREE[l] || SHARE_FREE.en : SHARE_TXT[l] || SHARE_TXT.en);
async function shareKb(env, o) {   // "📤 Send to a friend": Telegram's share screen with the customer's own invite link
  if (!((levelsOn(env) || (creditsOn(env) && crInvite(env))) && o.user && o.user.id && !isOwner(env, o.user.id))) return null;
  const bn = await botName(env); if (!bn) return null;
  const link = `https://t.me/${bn}?start=r${o.user.id}`, txt = shareTxt(env, await langOf(env, o.user.id));
  return { inline_keyboard: [[{ text: '📤 Send to a friend', url: `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(txt)}` }]] };
}
async function readyCap(env, o) {   // the delivery caption; with credits on, the customer's invite link rides along when they forward the video
  let c = `🎬 Your video is ready! (order #${o.id})`;
  if (levelsOn(env) && o.user && o.user.id && !isOwner(env, o.user.id)) { const bn = await botName(env); if (bn) c += `\n\n🔗 Share it! Friends who start with your link get a longer free video, and you get +${XP.friend} XP:\nt.me/${bn}?start=r${o.user.id}`; }
  if (creditsOn(env) && crInvite(env) && o.user && o.user.id && !isOwner(env, o.user.id)) { const bn = await botName(env); if (bn) c += `\n\n🔗 Share it! Friends who start the bot with your link get a bonus, and you get credits:\nt.me/${bn}?start=r${o.user.id}`; }
  return c;
}
async function sendHdLink(env, o) {
  if (!o.hdLink || o.hdSent) return;
  await say(env, o.chat, `⬇️ <b>Your video in full HD quality</b>\nThe video above was compressed to fit Telegram. Here is the sharp version to watch or save:\n${o.hdLink}\n\nThe link works for 7 days.`);
  o.hdSent = Date.now(); await saveOrder(env, o);
}
async function onDelivered(env, o) {
  if (o.by && !o.byPaid) { try { await helperEarn(env, o); await saveOrder(env, o); } catch (e) { console.log('helper', e && e.message); } }
  if (o.user && o.user.id && !o.counted && !isOwner(env, o.user.id)) {   // tallies for /user and /top
    const cu = await getJ(env, 'user:' + o.user.id);
    if (cu) { if (levelsOn(env)) { o.gotXp = (o.unlockOf ? 0 : XP.video) + Math.floor((o.paid || 0) / 2); o.lvUp = addXp(cu, o.gotXp); cu.lvTold = cu.lvTold || Date.now(); }
      bump(cu, 'vids', 1); if (o.bonus > 0) bump(cu, 'streak', 1); if (o.prem > 0 && o.paid > 0) bump(cu, 'prem', 1); if (o.paid > 0 && cu.combo && streakOn(env)) { cu.combo.until = Math.max(cu.combo.until, Date.now() + STREAK_H * 3600000); delete cu.combo.told; }   /* the 48 h start when they have the video */ if (o.paid > 0) { bump(cu, 'stars', o.paid); bump(cu, 'paidVids', 1); } else if (o.trialUse) bump(cu, 'trialVids', 1); else if (o.creditsUsed) bump(cu, 'creditVids', 1); else bump(cu, 'freeVids', 1); await putJ(env, 'user:' + cu.id, cu); }
    o.counted = true; await saveOrder(env, o);
  }
  if (o.hdLink && !o.hdSent) await sendHdLink(env, o);
  if (o.user && o.user.id) {
    const u = await getJ(env, 'user:' + o.user.id);
    if (u && u.refPending && u.invitedBy && levelsOn(env) && inviteEarns(env, o)) {
      delete u.refPending; await putJ(env, 'user:' + u.id, u); const r = await getJ(env, 'user:' + u.invitedBy);
      if (r && !(await env.ORDERS.get('block:' + r.id))) await friendXp(env, r, esc(u.name || 'Your friend'));
    }
    if (u && u.refPending && u.invitedBy && creditsOn(env) && crInvite(env) && inviteEarns(env, o)) {
      delete u.refPending; await putJ(env, 'user:' + u.id, u);
      const r = await getJ(env, 'user:' + u.invitedBy);
      if (r && !(await env.ORDERS.get('block:' + r.id))) { const b0 = r.credits || 0; r.credits = b0 + crInvite(env); r.invites = (r.invites || 0) + 1; bump(r, 'invite', crInvite(env)); const mb = milestoneBonus(env, r); await putJ(env, 'user:' + r.id, r);
        await say(env, r.id, `🎉 ${esc(u.name || 'Your friend')} ${invitePaid(env) ? 'bought' : 'got'} their first video: +${crInvite(env)} credits for inviting them! You have <b>${r.credits - (mb ? miles(env).find(x => x[0] === r.invites)[1] : 0)}</b> now (/credits).${mb}${milestone(env, b0, r.credits)}${inviteProgress(env, r) ? '\n' + inviteProgress(env, r) : ''}`); }
    }
  }
  await askShare(env, o);
  return offerNext(env, o);
}
async function onStart(env, from, payload) {   // registers the user; a first start through someone's link gives them credits
  const gu = await getJ(env, 'user:' + from.id);
  if (gu && gu.gone) {   // they had blocked the bot and are back
    delete gu.gone; await putJ(env, 'user:' + from.id, gu);
    for (const o of (await listOrders(env)).filter(o => o.user && String(o.user.id) === String(from.id) && (o.status === 'check' && o.result || o.status === 'failed' && /blocked the bot/.test(o.note || '')))) { if (o.status === 'failed') { o.note = 'the customer is back'; await saveOrder(env, o); } await sayO(env, o, `👋 ${esc(from.first_name || 'The customer')} is back, and #${o.id} is still waiting.`, { reply_markup: goneKb(o) }); }
  }
  const u = await userRec(env, from);
  if (/^y./.test(payload || '')) { const n = unb64u(payload.slice(1)); if (n && (await allPresets(env)).includes(n)) u.wantStyle = n; }
  if (u.isNew) {
    u.src = srcOf(payload || '');
    const ref = /^r\d+$/.test(payload || '') ? payload.slice(1) : '';
    if (ref && ref !== String(from.id) && (levelsOn(env) || (creditsOn(env) && crInvite(env))) && !(await env.ORDERS.get('block:' + ref))) {
      const r = await getJ(env, 'user:' + ref);
      if (r) { u.invitedBy = Number(ref); u.refPending = true;
        if (creditsOn(env) && !(trialOn(env) && inviteTrialBonus(env)) && inviteFriendCredits(env)) { u.credits = (u.credits || 0) + inviteFriendCredits(env); bump(u, 'welcome', inviteFriendCredits(env)); u.friendCredits = inviteFriendCredits(env); }   // no free trial to lengthen: a few credits instead
        if (levelsOn(env)) await say(env, ref, `👋 ${esc(from.first_name || 'Someone')} joined with your link! You get <b>+${XP.friend} XP</b> when they ${invitePaid(env) ? 'buy' : 'get'} their first video.`);
        else await say(env, ref, `👋 ${esc(from.first_name || 'Someone')} joined with your link! You get <b>${crInvite(env)} credits</b> as soon as they ${invitePaid(env) ? 'buy' : 'get'} their first video.${inviteProgress(env, r) ? '\n' + inviteProgress(env, r) : ''}`); }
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
  return say(env, chat, `🎁 You have <b>${u.credits || 0}</b> credit${u.credits === 1 ? '' : 's'} (1 credit = 1 second of a free video, from ${FREE_SECS} s up: pick it when you choose the length).\n${inviteProgress(env, u) || '👥 Friends invited: ' + (u.invites || 0)}${streakLine(env, u) ? '\n' + streakLine(env, u) : ''}`, { reply_markup: creditsKb(env) });
}
// daily streak: claim on days in a row (within 48 h of the last claim); the 7th day in a row adds a small bonus, then it starts over.
// Most a week can give: 7 daily credits + 3 bonus = 10 = one free 10 s video. STREAK_BONUS (default 3, 0 = off), STREAK_DAYS (default 7)
const streakBonus = env => Math.max(0, Math.round(Number(env.STREAK_BONUS ?? 3)));
const streakDays = env => Math.max(2, Math.round(Number(env.STREAK_DAYS ?? 7)));
function streakLine(env, u) {
  if (!streakBonus(env) || !crDaily(env)) return '';
  const n = (u.lastDaily && Date.now() - u.lastDaily < 2 * DAY) ? (u.streak || 0) : 0, D = streakDays(env);
  if (n >= D || n === 0) return `🔥 Streak: 0/${D} · claim ${D} days in a row for <b>+${streakBonus(env)} bonus credits</b>`;
  return `🔥 Streak: ${n}/${D} ${'▰'.repeat(n)}${'▱'.repeat(D - n)} · ${D - n} more day${D - n === 1 ? '' : 's'} for <b>+${streakBonus(env)} bonus credits</b>`;
}
async function claimDaily(env, chat, from) {
  const u = await userRec(env, from), left = (u.lastDaily || 0) + DAY - Date.now();
  if (left > 0) return say(env, chat, `⏳ You already claimed today's credit. Next one in ${Math.floor(Math.ceil(left / 60000) / 60)} h ${Math.ceil(left / 60000) % 60} min. You have <b>${u.credits || 0}</b>.`);
  const b0 = u.credits || 0, kept = u.lastDaily && Date.now() - u.lastDaily < 2 * DAY && (u.streak || 0) < streakDays(env);
  u.streak = kept ? (u.streak || 0) + 1 : 1;
  u.credits = b0 + crDaily(env); u.lastDaily = Date.now(); bump(u, 'daily', crDaily(env));
  let sl = '';
  if (streakBonus(env) && u.streak >= streakDays(env)) { u.credits += streakBonus(env); bump(u, 'streak', streakBonus(env)); sl = `\n🔥 ${streakDays(env)} days in a row: <b>+${streakBonus(env)} bonus credits</b>! You have <b>${u.credits}</b> now. A new streak starts tomorrow.`; }
  else if (streakBonus(env)) sl = '\n' + streakLine(env, u);
  await saveUser(env, u);
  return say(env, chat, `🎁 +${crDaily(env)} credit! You have <b>${u.credits - (u.streak >= streakDays(env) ? streakBonus(env) : 0)}</b> now${u.credits < FREE_SECS ? ` (${FREE_SECS} = a free ${FREE_SECS} s video)` : ''}. Come back tomorrow for another.${sl}${milestone(env, b0, u.credits)}`, { reply_markup: { inline_keyboard: [[{ text: '👥 Invite friends for more', callback_data: 'invite' }]] } });
}
async function showInvite(env, chat, from) {
  const u = await userRec(env, from); if (u.isNew) await saveUser(env, u);
  const bn = await botName(env); if (!bn) return say(env, chat, 'Invite links are not ready yet, try again in a minute.');
  const link = `https://t.me/${bn}?start=r${from.id}`;
  if (levelsOn(env)) return say(env, chat, `🎁 <b>Free XP: invite a friend</b>\nWhen someone new starts with your link and ${invitePaid(env) ? 'buys' : 'gets'} their first video, you get <b>+${XP.friend} XP</b>. Their first free video is longer too.\n\n${link}\n\nInvited so far: ${u.invites || 0}`, { reply_markup: { inline_keyboard: [[{ text: '📤 Send to a friend', url: `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(shareTxt(env, await langOf(env, from.id)))}` }], [{ text: '🎮 My level', callback_data: 'level' }]] } });
  return say(env, chat, `👥 Share your link. For every new person who starts the bot with it and ${invitePaid(env) ? 'buys' : 'gets'} their first video, you get <b>${crInvite(env)} credits</b>.\n\n${link}${inviteProgress(env, u) ? '\n\n' + inviteProgress(env, u) : ''}\n\nInvited so far: ${u.invites || 0} · your credits: ${u.credits || 0}`, { reply_markup: { inline_keyboard: [[{ text: '📤 Share', url: `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent('Get a music video cut to the beat of your song 🎬')}` }]] } });
}
// ---- /help (everyone) and /admin (you) ----
function helpText(env) {
  const L = ['<b>Commands</b>', '/order: make a music video (song → photos/videos → style → format → length)'];
  if (customOn(env)) L.push('/custom: ask for a custom edit made by hand; you send notes and get a price');
  if (env.CUSTOM_IMAGE !== '0' && !CIC.v.off) L.push('/image: ask for a custom image');
  L.push('/status: where your orders are', '/cancel: stop the order you are making right now');
  if (levelsOn(env)) L.push('/level: your level, XP and free videos', '/shop: XP, no watermark, longer videos', `/daily: check in once a day for +${XP.daily} XP`, `/invite: your link; +${XP.friend} XP for every friend who gets a video`);
  if (creditsOn(env)) L.push(`/daily: claim your free credit (once a day)`, `/invite: your invite link; +${crInvite(env)} credits for every new friend who ${invitePaid(env) ? 'buys' : 'gets'} a video`, `/credits: how many credits you have (1 credit = 1 s of a free video, from ${FREE_SECS} s)`);
  L.push('/rules: what you can and can\'t send', '/language: change the language', '/help: this list'); if (env._hub) L.push('', 'Anything else you write here goes to our team.');
  return L.join('\n');
}

// ---- watching for abuse: /user ID, /top, /payinvites ----
async function allUsers(env) {
  const keys = (await env.ORDERS.list({ prefix: 'user:' })).keys.map(k => k.name), out = [];
  if (env.ORDERS.getMany) { const m = await env.ORDERS.getMany(keys); for (const k of keys) { try { const v = m.get(k); if (v) out.push(JSON.parse(v)); } catch (e) {} } }
  else for (const k of keys.slice(0, 40)) { const v = await getJ(env, k); if (v) out.push(v); }   // KV storage: only the first 40 (D1 reads them all)
  return out;
}
const uName = u => u ? `${esc(u.name || 'User')}${u.username ? ' @' + esc(u.username) : ''}` : '?';
const fmtD = t => t ? new Date(t).toISOString().slice(0, 10) : '?';
function orderStats(orders, id) {   // from the orders the bot still has
  const L = orders.filter(o => o.user && String(o.user.id) === String(id) && o.status === 'done');
  return { n: L.length, stars: L.reduce((a, o) => a + (o.paid > 0 ? o.paid : 0), 0), paid: L.filter(o => o.paid > 0).length, trial: L.filter(o => o.trialUse).length, credits: L.filter(o => !o.paid && o.creditsUsed).length };
}
function invitees(users, id) {
  const L = users.filter(x => String(x.invitedBy) === String(id));
  const paidOut = L.filter(x => !x.refPending).length, stars = L.filter(x => x.st && x.st.stars > 0).length;
  const trialOnly = L.filter(x => x.trialUsed && !(x.st && x.st.stars > 0)).length, nothing = L.filter(x => !x.trialUsed && !(x.st && x.st.vids)).length;
  return { L, n: L.length, paidOut, waiting: L.length - paidOut, stars, trialOnly, nothing, sus: trialOnly >= 2 && stars === 0 && trialOnly >= 0.6 * L.length };   // several invites, all just the free trial, nobody ever paid
}
function xpFrom(u, st) {   // where their XP came from
  const p = [['🎬 videos', XP.video * (st.vids || 0)], ['📅 check-ins', XP.daily * (st.daily || 0)], ['👥 invites', st.invite || 0], ['🌟 showcase', st.feat || 0], ['⭐ paying', Math.floor((st.stars || 0) / 2)], ['🎁 from you', st.gift || 0]].filter(x => x[1]), rest = Math.round((u.xp || 0) - p.reduce((a, x) => a + x[1], 0));
  return 'XP from: ' + (p.map(x => `${x[0]} ${x[1]}`).join(' · ') || 'nothing yet') + (rest > 0 ? `${p.length ? ' · ' : ' '}other ${rest} <i>(showcase or gifts from before this was counted, or a full week of check-ins)</i>` : '');
}
async function showUser(env, chat, extra, uid) {
  const users = await allUsers(env), u = users.find(x => String(x.id) === String(uid)) || await getJ(env, 'user:' + uid);
  if (!u) return say(env, chat, `No customer with id ${esc(uid)}.`, extra);
  const st = u.st || {}, os = orderStats(await listOrders(env), u.id), iv = invitees(users, u.id), inv = u.invitedBy ? users.find(x => String(x.id) === String(u.invitedBy)) : null;
  const blocked = await env.ORDERS.get('block:' + u.id);
  const lines = [
    `👤 <b>${uName(u)}</b> · id <code>${u.id}</code>${' · ' + langLine(u)} · joined ${fmtD(u.joined)}${blocked ? ' · 🚫 blocked' : ''}`,
    levelsOn(env) ? `🎮 Level <b>${lvOf(lvInit(u).xp)}</b> · ${u.xp} XP · free videos in the last 24 h: ${(u.fd || []).filter(t => t > Date.now() - DAY).length}${u.wasCredits ? ` · had ${u.wasCredits} credits (converted)` : ''}` : `🎁 Credits now: <b>${u.credits || 0}</b>`,
    levelsOn(env) ? xpFrom(u, st) : `Earned: daily ${st.daily || 0} · invites ${st.invite || 0} · showcase ${st.feat || 0} · from you ${st.gift || 0} · spent ${st.spent || 0}${st.since ? ` <i>(counted since ${fmtD(st.since)})</i>` : ' <i>(nothing counted yet)</i>'}`,
    `⭐ Stars paid: <b>${Math.max(st.stars || 0, os.stars)}</b> · videos: ${Math.max(st.vids || 0, os.n)} (${Math.max(st.paidVids || 0, os.paid)} paid, ${Math.max(st.trialVids || 0, os.trial)} free trial, ${Math.max(st.creditVids || 0, os.credits)} with credits)`,
    `${u.gift ? `🎁 <b>Gift waiting: ${u.gift.s} s without a watermark${u.gifts ? ` (+${u.gifts.length} more)` : ''}</b>\n` : ''}🎁 Free trial: ${u.trialUsed ? 'used ' + fmtD(u.trialUsed) : 'not used'}${u.tester ? ' · 🧪 tester since ' + fmtD(u.tester) : ''}`,
    `↪️ Invited by: ${u.invitedBy ? (inv ? uName(inv) : '') + ' <code>' + u.invitedBy + '</code>' + (u.refPending ? ' (their reward is still waiting)' : ' (paid out)') : 'nobody'}`,
    `👥 Invited ${iv.n}: ${iv.paidOut} paid out, ${iv.waiting} waiting · ${iv.stars} bought with Stars, ${iv.trialOnly} only free trial, ${iv.nothing} no video yet`
  ];
  if (iv.L.length) lines.push(iv.L.slice(0, 15).map(x => `   • ${uName(x)} <code>${x.id}</code>: ${x.st && x.st.stars ? '⭐ ' + x.st.stars : x.trialUsed ? 'free trial only' : 'no video'}, joined ${fmtD(x.joined)}`).join('\n'));
  if (iv.sus) lines.push(`⚠️ Most people they invited only used the free trial. Could be extra accounts. /give ${u.id} -N takes credits back, /block works in an order topic.`);
  return say(env, chat, lines.join('\n'), extra);
}
// which language the bot talks to them in, and where that came from
function langLine(u) {
  const l = u.lang || autoLang(u.lc), from = u.lang ? 'picked with /language' : u.lc ? 'from Telegram: ' + u.lc : 'no language set, so English';
  return `${LANGS[l] || LANGS.en} (${esc(from)})`;
}
// ---- how many people started the bot, got a video, paid
// Once: videos delivered before the bot counted them per person were only known from the order list, which forgets finished orders
// after 7 days. Their records are kept 30 days, so write the real number on each person.
async function fixVideoCounts(env) {
  if (!env.ORDERS.getMany || await env.ORDERS.get('meta:vidfix')) return;
  const names = (await env.ORDERS.list({ prefix: 'order:' })).keys.map(k => k.name), got = await env.ORDERS.getMany(names), n = {}, st = {};
  for (const k of names) { let o = null; try { o = JSON.parse(got.get(k) || 'null'); } catch (e) {} if (o && o.status === 'done' && o.user) { n[o.user.id] = (n[o.user.id] || 0) + 1; if (o.paid > 0) st[o.user.id] = (st[o.user.id] || 0) + o.paid; } }
  for (const u of await allUsers(env)) {
    const v = n[u.id] || 0, p = st[u.id] || 0; if (v <= ((u.st && u.st.vids) || 0) && p <= ((u.st && u.st.stars) || 0)) continue;
    u.st = u.st || {}; u.st.vids = Math.max(u.st.vids || 0, v); if (p) u.st.stars = Math.max(u.st.stars || 0, p); await putJ(env, 'user:' + u.id, u);
  }
  await env.ORDERS.put('meta:vidfix', '1');
}
// what a helper gets of an order: what the render needs, nothing about who it is for
const forHelper = o => { const x = Object.assign({}, o, { user: { first_name: 'Customer' }, song: Object.assign({}, o.song, { name: 'song' }) }); for (const k of ['chat', 'notes', 'by', 'own', 'ownWhere', 'mineAt', 'charge', 'note', 'result', 'quote', 'paid', 'contact', 'rvm', 'rvFor', 'rvTry', 'btnM']) delete x[k]; return x; };
// ---- /money: what the bot earned, by kind, straight from Telegram's own list of payments (so it also covers the time before this command)
const MONEY = { auto: '🎬 Automatic edits (longer, skip the line)', unlock: '💎 No watermark', custom: '✨ Custom edits', image: '🎨 Custom images', xp: '🎮 XP packs', other: '❔ Other' };
const kindOf = p => /^c:/.test(p) ? 'custom' : /^u:/.test(p) ? 'unlock' : /^x:/.test(p) ? 'xp' : /^i:/.test(p) ? 'image' : p ? 'auto' : 'other';
const dayKey = (env, ms) => { try { return new Intl.DateTimeFormat('en-CA', { timeZone: env.TIMEZONE || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).format(ms); } catch (e) { return new Date(ms).toISOString().slice(0, 10); } };
async function showMoney(env, chat, arg, extra) {
  const T = []; let cut = false;
  for (let i = 0; ; i++) {
    if (i >= 35) { cut = true; break; } const r = await TG(env, 'getStarTransactions', { offset: i * 100, limit: 100 });
    if (!r.ok) return say(env, chat, 'Telegram did not give me the payments: ' + esc(r.description || ''), extra);
    const L = (r.result && r.result.transactions) || []; T.push(...L); if (L.length < 100) break;
  }
  const M = {}, add = (k, t, n) => { const x = M[k] = M[k] || { sum: 0, n: 0, back: 0 }; x[t] = (x[t] || 0) + n; x.sum += n; if (n > 0) x.n++; else x.back -= n; };
  const orig = {}; for (const t of T) if (t.source && t.source.invoice_payload) orig[t.id] = t.source.invoice_payload;   // a refund has the id of its payment
  for (const t of T) {   // money in = a payment; out to a person = a refund; a cash-out is not counted
    const p = t.source || t.receiver; if (!p || p.type !== 'user' || (t.source && p.transaction_type && p.transaction_type !== 'invoice_payment')) continue;
    if (p.user && isOwner(env, p.user.id)) continue; const n = (t.source ? 1 : -1) * t.amount, k = kindOf(p.invoice_payload || orig[t.id] || ''), d = dayKey(env, t.date * 1000); add(d.slice(0, 7), k, n); add(d, k, n); add('all', k, n);
  }
  const usd = n => '$' + (n * 0.013).toFixed(2), now = dayKey(env, Date.now()), show = (k, title) => { const x = M[k]; if (!x) return `<b>${title}</b>: nothing yet`; return `<b>${title}: ${x.sum}⭐</b> (about ${usd(x.sum)} for you) · ${x.n} payment${x.n === 1 ? '' : 's'}${x.back ? ` · ${x.back}⭐ refunded` : ''}\n` + Object.keys(MONEY).filter(t => x[t]).map(t => `   ${MONEY[t]}: ${x[t]}⭐ (${usd(x[t])})`).join('\n'); };
  if (/^\d{4}-\d{2}$/.test(arg)) return say(env, chat, `💵 ${show(arg, arg)}`, extra);
  const months = Object.keys(M).filter(k => /^\d{4}-\d{2}$/.test(k) && k !== now.slice(0, 7)).sort().reverse().slice(0, 5);
  return say(env, chat, ['💵 <b>Money</b>', show(now, 'Today'), show(now.slice(0, 7), 'This month'), ...months.map(k => show(k, k)), show('all', 'All time')].join('\n\n') + `\n\n<i>Refunds are taken off. Dollars are at $0.013 per Star.${env.TIMEZONE ? '' : ' Days and months are in UTC time.'}${cut ? ' Only the first 3,500 payments are counted.' : ''}</i>`, extra);
}
// ---- 🤝 helpers: each has their own link (/helper Leo 50). They earn their % of the automatic paid edits their computer made, counted when the video is delivered.
const helpersOf = async env => (await getJ(env, 'helpers')) || [];
const hName = x => String(x || '').replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 20);
async function helperEarn(env, o) {   // called once per delivered order
  if (!o.by || o.byPaid) return; const k = 'hpay:' + o.by, P = (await getJ(env, k)) || { m: {}, paid: 0 }, mo = dayKey(env, Date.now()).slice(0, 7), x = P.m[mo] = P.m[mo] || { n: 0, pn: 0, st: 0, sh: 0 };
  const h = (await helpersOf(env)).find(h => h.id === o.by), st = o.paid > 0 && !o.custom && !o.unlockOf ? o.paid : 0; o.byPaid = true;
  const sh = Math.round(st * (h ? h.pct : 0)) / 100, day = dayKey(env, Date.now()); if (!P.d || P.d.k !== day) P.d = { k: day, sh: 0 };
  x.n++; if (st) { x.pn++; x.st += st; x.sh += sh; P.d.sh += sh; } await putJ(env, k, P);
}
async function helperMoney(env, id, open) {   // 💰 on the helper's own Station: only their part, never what customers paid in total or what others made
  const h = (await helpersOf(env)).find(h => h.id === id); if (!h) return null; const P = (await getJ(env, 'hpay:' + id)) || { m: {}, paid: 0 }, day = dayKey(env, Date.now()), M = Object.values(P.m), r = n => Math.round(n * 100) / 100, sum = k => M.reduce((a, x) => a + (x[k] || 0), 0), all = sum('sh');
  return { pct: h.pct, owed: r(all - (P.paid || 0)), today: r(P.d && P.d.k === day ? P.d.sh : 0), month: r((P.m[day.slice(0, 7)] || { sh: 0 }).sh), all: r(all), n: sum('n'), pn: sum('pn'), wait: open.filter(o => o.by === id && o.status === 'check').length };
}
// what each helper's page last did: at = its minute signal (Auto-render on), q = last time it asked for orders, cur = the order it is making
async function helperSeen(env, id, queue, p) {
  const k = 'hseen:' + id, w = (await getJ(env, k)) || {}, now = Date.now(); if (queue) { if (now - (w.q || 0) < 50000) return; w.q = now; if (!w.off) w.at = now; } else { const off = p.get('on') === '0', cur = p.get('cur') || ''; if (now - (w.at || 0) < 90000 && !!w.off === off && (w.cur || '') === cur) return; w.off = off; w.at = now; w.cur = cur; } await putJ(env, k, w);
}
async function helperNow(env, h, w, os) {   // one line: working, waiting or stuck, and why
  const now = Date.now(), at = Math.max(w.at || 0, h.seen || 0), up = !!h.sha && at && !w.off && now - at < 4 * 60000; if (!h.sha) return '🔴 link off'; if (!at) return '⚪ never connected';
  const cur = w.cur && os.find(o => o.id === w.cur && o.status === 'rendering'); if (cur && now - at < 4 * 60000) return `🎬 making #${cur.id} now (${agoTxt(now - (cur.renderStart || now))})`;
  if (!up) return `⚪ ${w.off ? 'stopped (they need to tap ▶ Start)' : 'not connected (PC asleep, offline or page closed)'}, last signal ${agoTxt(now - at)} ago`;
  if (now - (w.q || 0) > 3 * 60000) return '⚠️ connected, but not asking for orders. Ask them to press Ctrl+Shift+R, tap ▶ Start and keep that window open in front';
  return os.some(o => o.status === 'queued' && !o.unseen && !(o.notBefore > now)) ? '🟢 connected, about to take an order' : '🟢 connected, waiting: nothing in the queue for them';
}
async function helpersCmd(env, chat, t, wh) {
  const out = x => TG(env, 'sendMessage', Object.assign({ chat_id: chat, text: x, parse_mode: 'HTML', disable_web_page_preview: true }, wh || {})), cmd = t.split(/\s+/)[0].split('@')[0], rest = t.split(/\s+/).slice(1), H = await helpersOf(env), r2 = n => Math.round(n * 100) / 100, usd = n => '$' + (n * 0.013).toFixed(2);
  const find = n => H.find(h => h.name.toLowerCase() === hName(n).toLowerCase());
  if (cmd === '/helper') {   // /helper NAME [PERCENT]
    const last = rest[rest.length - 1], hasP = rest.length > 1 && /^\d{1,3}%?$/.test(last), pct = hasP ? Math.min(100, parseInt(last, 10)) : null, name = hName((hasP ? rest.slice(0, -1) : rest).join(' ')); if (!name) return out('Use: /helper NAME 50');
    let h = find(name); if (h && pct !== null && pct !== h.pct && h.sha) { h.pct = pct; await putJ(env, 'helpers', H); return out(`🤝 <b>${esc(h.name)}</b> now gets ${pct}% of new sales. Their link stays the same.`); }
    const key = [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, '0')).join('');
    if (!h) { h = { id: 'h' + Math.random().toString(36).slice(2, 9), name, pct: 50, at: Date.now() }; H.push(h); } if (pct !== null) h.pct = pct; h.sha = await sha(key); await putJ(env, 'helpers', H);
    const link = env.APP_URL + (env.APP_URL.includes('?') ? '&' : '?') + 'station=1&api=' + encodeURIComponent(ORIGIN) + '#k=' + key;
    return out(`🤝 <b>Station link for ${esc(h.name)}</b> (${h.pct}% of the automatic paid edits their computer makes)\n\nThey can only render the queue. Finished videos come to you first, except for /approved users or with /autosend all. The files are downloaded to their computer, so only give this to someone you trust.\n\n/helpers shows what they made · /helper ${esc(h.name)} makes a new link and the old one stops · /helper_off ${esc(h.name)} switches it off\n<code>${esc(link)}</code>`);
  }
  if (cmd === '/helper_off') { const h = find(rest.join(' ')); if (!h) return out('No helper with that name. /helpers lists them.'); delete h.sha; await putJ(env, 'helpers', H); return out(`🤝 ${esc(h.name)}'s link no longer works. What they earned stays in /helpers.`); }
  if (cmd === '/helper_paid') {   // /helper_paid NAME STARS: you paid them
    const st = Number(rest[rest.length - 1]), h = find(rest.slice(0, -1).join(' ')); if (!h || !isFinite(st) || !st) return out('Use: /helper_paid NAME STARS (a minus number takes it back)'); const P = (await getJ(env, 'hpay:' + h.id)) || { m: {}, paid: 0 }; P.paid = r2((P.paid || 0) + st); await putJ(env, 'hpay:' + h.id, P); return out(`✅ Noted: ${st}⭐ paid to ${esc(h.name)}. /helpers shows what's left.`);
  }
  if (!H.length) return out('🤝 No helpers yet. /helper NAME 50 makes a link for someone who gets 50% of the automatic paid edits their computer makes.');
  const now = dayKey(env, Date.now()).slice(0, 7), L = [], os = await listOrders(env), un = os.filter(o => o.status === 'queued' && o.unseen), qn = os.filter(o => o.status === 'queued' && !o.unseen), rv = os.filter(o => o.status === 'review').length, ck = os.filter(o => o.status === 'check').length;
  for (const h of H) {
    const P = (await getJ(env, 'hpay:' + h.id)) || { m: {}, paid: 0 }, line = (t, x) => `${t}: ${x.n} video${x.n === 1 ? '' : 's'} (${x.pn} paid) · made ${x.st}⭐ → their part <b>${r2(x.sh)}⭐</b> (${usd(x.sh)})`, all = Object.values(P.m).reduce((a, x) => ({ n: a.n + x.n, pn: a.pn + x.pn, st: a.st + x.st, sh: a.sh + x.sh }), { n: 0, pn: 0, st: 0, sh: 0 });
    L.push(`<b>${esc(h.name)}</b> · ${h.pct}%`, await helperNow(env, h, (await getJ(env, 'hseen:' + h.id)) || {}, os),
      line('This month', P.m[now] || { n: 0, pn: 0, st: 0, sh: 0 }), ...Object.keys(P.m).filter(k => k !== now).sort().reverse().slice(0, 3).map(k => line(k, P.m[k])), line('All time', all), `Paid to them: ${P.paid || 0}⭐ · <b>you owe ${r2(all.sh - (P.paid || 0))}⭐ (${usd(all.sh - (P.paid || 0))})</b>`, '');
  }
  const Q = `📋 <b>Orders now</b>\n⏳ ${qn.length} any PC can make${un.length ? `\n🔒 ${un.length} from new people: only your own Station makes these. Check their files below and helpers can take them` : ''}${rv ? `\n🔎 ${rv} waiting for your review (/waiting)` : ''}${ck ? `\n✅ ${ck} finished, waiting for you to send ${ck === 1 ? 'it' : 'them'} (/waiting)` : ''}\n\n`;
  return TG(env, 'sendMessage', Object.assign({ chat_id: chat, parse_mode: 'HTML', disable_web_page_preview: true }, un.length ? { reply_markup: { inline_keyboard: un.sort(queueSort).slice(0, 8).map(o => [{ text: `🔎 Check #${o.id}`, callback_data: 'hv:' + o.id }]) } } : {}, wh || {}, { text: '🤝 <b>Helpers</b>\n\n' + Q + L.join('\n') + '\n<i>Counted when a video is delivered. Free videos, custom edits and no-watermark sales pay nothing. Dollars at $0.013 per Star.</i>' }));
}
async function showStats(env, chat, extra) {
  await fixVideoCounts(env);
  const users = (await allUsers(env)).filter(u => !isOwner(env, u.id)), orders = await listOrders(env), now = Date.now(), D = 86400000;
  const since = ms => users.filter(u => u.joined && now - u.joined < ms).length;
  const vids = u => Math.max((u.st && u.st.vids) || 0, orderStats(orders, u.id).n), stars = u => Math.max((u.st && u.st.stars) || 0, orderStats(orders, u.id).stars);
  const made = users.filter(u => vids(u) > 0 || u.trialUsed).length, paid = users.filter(u => stars(u) > 0 || everPaid(u)).length;
  const fd = await getJ(env, 'fu:done'), fs = await getJ(env, 'fu:step'), ca = Number(await env.ORDERS.get('cron:at')) || 0, totalVids = users.reduce((a, u) => a + vids(u), 0), totalStars = users.reduce((a, u) => a + stars(u), 0) + orders.filter(o => o.paid > 0 && o.status !== 'done' && o.status !== 'cancelled' && !(o.user && isOwner(env, o.user.id))).reduce((a, o) => a + o.paid, 0), invited = users.filter(u => u.invitedBy).length;
  const pct = n => users.length ? ` (${Math.round(n * 100 / users.length)}%)` : '';
  const L = [
    `📈 <b>RhythmGen in numbers</b>${env.ORDERS.getMany ? '' : ' (first 40 only on KV storage)'}`, '',
    `👥 Started the bot: <b>${users.length}</b>`,
    `   new: ${since(D)} today · ${since(7 * D)} this week · ${since(30 * D)} this month`,
    `🎬 Got at least one video: <b>${made}</b>${pct(made)}`,
    `⭐ Paid at least once: <b>${paid}</b>${pct(paid)}`,
    `🤝 Came through an invite link: <b>${invited}</b>${pct(invited)}`, '',
    ...(() => { const T = users.filter(u => u.fn), c = k => T.filter(u => u.fn[k]).length, o = c('open'), pc = k => o ? ` (${Math.round(c(k) * 100 / o)}%)` : ''; return [`🪜 <b>Ordering, step by step</b> (since this was added)`, `   opened an order ${o} → sent a song ${c('song')}${pc('song')} → sent files ${c('clips')}${pc('clips')} → ordered ${c('placed')}${pc('placed')}`, `❓ Never made the free video because: 🎵 ${users.filter(u => u.why0 === 'song').length} no song · 📁 ${users.filter(u => u.why0 === 'clips').length} no clips · 🤔 ${users.filter(u => u.why0 === 'how').length} confusing · 👀 ${users.filter(u => u.why0 === 'look').length} just looking`, `🔕 Blocked the bot or muted reminders: ${users.filter(u => u.gone || u.hush).length}`, '']; })(),
    `💎 Bought "no watermark": ${orders.filter(o => o.unlockOf).length} · 🛒 ${users.filter(u => u.cart).length} unfinished-order reminders`,
    `📬 Follow-ups sent: 🎁 ${users.filter(u => u.nudged).length} free-video reminders · 🔥 ${users.filter(u => u.dealSent).length} first-order deals · ⏳ ${users.filter(u => u.deal && u.deal.reminded).length} deal-ending reminders · 📝 ${users.filter(u => u.surveyed).length} surveys`,
    `   ⏱ timer: ${ca ? `ran ${agoTxt(Date.now() - ca)} ago` : 'has not run yet'} · follow-ups: ${fd ? `last finished ${agoTxt(Date.now() - fd.at)} ago` : 'never finished yet'}${fs && fs.s !== 'done' ? ` · stopped at "${esc(fs.s)}" ${agoTxt(Date.now() - fs.at)} ago` : ''}`,
    `⛓ Streak orders: ${users.reduce((a, u) => a + ((u.st && u.st.streak) || 0), 0)} · on a streak now: ${users.filter(u => comboOf(env, u)).length} · 💎 Obsidian sold: ${users.reduce((a, u) => a + ((u.st && u.st.prem) || 0), 0)}`,
    `🔥 Deals used: ${users.filter(u => u.dealSent && everPaid(u)).length} of ${users.filter(u => u.dealSent).length} bought after getting the deal`,
    `📝 Survey: ${['price', 'stars', 'quality', 'free', 'later'].map(k => ({ free: '🎮', price: '💰', stars: '⭐', quality: '👎', later: '⏳' })[k] + ' ' + users.filter(u => u.why === k).length).join(' · ')} (💰 too expensive · ⭐ how to pay · 👎 video · 🎮 free ones are enough · ⏳ later)`, '',
    ...(levelsOn(env) ? [`🎮 Levels: ${LV.map((l, i) => `L${i + 1}: ${users.filter(u => lvOf(lvInit(Object.assign({}, u)).xp) === i + 1).length}`).join(' · ')} · XP packs sold: ${users.reduce((a, u) => a + (u.xpPay || []).length, 0)}`] : []),
    `Videos delivered: ${totalVids} · Stars received: ${totalStars}⭐`,
    `Waiting now: ${orders.filter(o => o.status === 'queued').length} in the queue, ${orders.filter(o => o.status === 'review').length} to review`,
  ];
  return say(env, chat, L.join('\n'), extra);
}
// ---- early users: who joined first, and a one-time thank-you gift (each person gets it once, ever)
async function earlyList(env) {
  const users = (await allUsers(env)).filter(u => !isOwner(env, u.id));
  return users.sort((a, b) => (a.joined || 0) - (b.joined || 0));   // no join date = joined before dates were kept, so first
}
async function showEarly(env, chat, extra, n, give, go) {
  n = Math.max(1, Math.min(200, n || 30)); give = Math.max(0, Math.min(100, give || 0));
  const all = await earlyList(env), first = all.slice(0, n), orders = await listOrders(env);
  if (!first.length) return say(env, chat, 'Nobody has joined yet.', extra);
  if (!give) {
    const L = [`🌱 <b>First ${first.length} people</b> (of ${all.length}), oldest first: joined · videos · ⭐ spent`];
    first.forEach((u, i) => { const os = orderStats(orders, u.id); L.push(`${i + 1}. ${uName(u)} <code>${u.id}</code> · ${u.joined ? fmtD(u.joined) : 'early'} · ${(u.st && u.st.vids) || os.n || 0} · ${Math.max((u.st && u.st.stars) || 0, os.stars)}⭐${u.earlyGift ? ' · 🎁 got ' + u.earlyGift : ''}`); });
    L.push('', levelsOn(env) ? `To thank them: <code>/early ${first.length} 40</code> gives 40 XP to each of these ${first.length} (40 XP = level 2). Each person can only get this gift once.` : `To thank them: <code>/early ${first.length} 10</code> gives 10 credits to each of these ${first.length} (10 credits = a free 10 s video). Each person can only get this gift once.`);
    return say(env, chat, L.join('\n').slice(0, 4000), extra);
  }
  const todo = [];
  for (const u of first) if (!u.earlyGift && !(await env.ORDERS.get('block:' + u.id))) todo.push(u);
  if (!todo.length) return say(env, chat, `✅ Everyone in the first ${first.length} already got their early gift (or is blocked).`, extra);
  if (!go) return say(env, chat, `🎁 Give <b>${give}</b> ${levelsOn(env) ? 'XP' : 'credits'} to each of the first ${first.length} people? <b>${todo.length}</b> of them haven't had an early gift yet (blocked people are skipped). Each one gets a thank-you message.`,
    Object.assign({}, extra || {}, { reply_markup: { inline_keyboard: [[{ text: `🎁 Give ${give} ${levelsOn(env) ? 'XP' : 'credits'} to ${todo.length}`, callback_data: `early:${first.length}:${give}` }]] } }));
  const batch = todo.slice(0, 15);   // a few at a time: the bot can only make so many calls per tap
  for (const u of batch) {
    if (levelsOn(env)) { const up = addXp(u, give); u.earlyGift = give; await putJ(env, 'user:' + u.id, u); try { await say(env, u.id, `🎁 Thanks for being one of the first ${first.length} people on RhythmGen! Here are <b>+${give} XP</b>.\n\n${lvBar(u)}`, { reply_markup: { inline_keyboard: lvKb() } }); await sayUp(env, u.id, up); } catch (e) {} continue; }
    const b0 = u.credits || 0; u.credits = b0 + give; u.earlyGift = give; bump(u, 'gift', give); await putJ(env, 'user:' + u.id, u);
    try { await say(env, u.id, `🎁 Thanks for being one of the first ${first.length} people on RhythmGen! Here are ${give} credits. You have <b>${u.credits}</b> now.`); } catch (e) {}
  }
  const left = todo.length - batch.length;
  return say(env, chat, `✅ Gave ${give} ${levelsOn(env) ? 'XP' : 'credits'} to ${batch.length} ${batch.length === 1 ? 'person' : 'people'}.${left ? ` ${left} still to go:` : ''}`,
    left ? Object.assign({}, extra || {}, { reply_markup: { inline_keyboard: [[{ text: `🎁 Give the next ${Math.min(15, left)}`, callback_data: `early:${first.length}:${give}` }]] } }) : extra);
}
async function showTop(env, chat, extra) {
  const users = await allUsers(env), orders = await listOrders(env);
  const stars = u => Math.max((u.st && u.st.stars) || 0, orderStats(orders, u.id).stars);
  const sp = users.map(u => [u, stars(u)]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 10);
  const ivs = users.map(u => [u, invitees(users, u.id)]).filter(x => x[1].n > 0).sort((a, b) => b[1].n - a[1].n).slice(0, 10);
  if (levelsOn(env)) users.forEach(lvInit);
  const cr = levelsOn(env) ? users.filter(u => u.xp > 0).sort((a, b) => b.xp - a.xp).slice(0, 10) : users.filter(u => (u.credits || 0) > 0).sort((a, b) => (b.credits || 0) - (a.credits || 0)).slice(0, 10);
  const L = [`📊 <b>Customers</b>: ${users.length}${env.ORDERS.getMany ? '' : ' (first 40 only on KV storage)'}`, '', '⭐ <b>Top spenders</b>'];
  L.push(sp.length ? sp.map((x, i) => `${i + 1}. ${uName(x[0])} <code>${x[0].id}</code>: ${x[1]}⭐`).join('\n') : '   nobody yet');
  L.push('', '👥 <b>Top inviters</b> (invited · paid out · bought · trial only)');
  L.push(ivs.length ? ivs.map((x, i) => `${i + 1}. ${uName(x[0])} <code>${x[0].id}</code>: ${x[1].n} · ${x[1].paidOut} · ${x[1].stars} · ${x[1].trialOnly}${x[1].sus ? ' ⚠️' : ''}`).join('\n') : '   nobody yet');
  L.push('', levelsOn(env) ? '🎮 <b>Highest levels</b> (XP · from invites)' : '🎁 <b>Most credits</b> (now · earned from invites)');
  L.push(cr.length ? cr.map((u, i) => `${i + 1}. ${uName(u)} <code>${u.id}</code>: ${levelsOn(env) ? 'L' + lvOf(u.xp) + ', ' + u.xp + ' XP' : u.credits} · ${(u.st && u.st.invite) || 0}`).join('\n') : '   nobody yet');
  const lc = {}; users.forEach(u => { const l = u.lang || autoLang(u.lc); lc[l] = (lc[l] || 0) + 1; });
  L.push('', '🌐 <b>Languages</b>: ' + Object.keys(lc).sort((a, b) => lc[b] - lc[a]).map(l => `${LANGS[l] || l} ${lc[l]}`).join(' · '));
  L.push('', '⚠️ = most of the people they invited only used the free trial. /user ID for the details.');
  return say(env, chat, L.join('\n'), extra);
}
// invites made before "credits on the first video": friends who already got a video, whose inviter is still waiting
async function invitesOwed(env) {
  const users = await allUsers(env), orders = await listOrders(env), byId = new Map(users.map(u => [String(u.id), u]));
  return users.filter(u => u.refPending && u.invitedBy && byId.has(String(u.invitedBy)) && (u.trialUsed || (u.st && u.st.vids) || orderStats(orders, u.id).n)).map(u => ({ friend: u, inviter: byId.get(String(u.invitedBy)) }));
}
async function payInvites(env, chat, extra, go) {
  if (!levelsOn(env) && (!creditsOn(env) || !crInvite(env))) return say(env, chat, 'Credits or invite rewards are switched off.', extra);
  const rwd = levelsOn(env) ? XP.friend + ' XP' : crInvite(env) + ' credits';
  const owed = await invitesOwed(env);
  if (!owed.length) return say(env, chat, '✅ Nobody is owed invite credits.', extra);
  if (!go) return say(env, chat, `💸 <b>${owed.length}</b> invited ${owed.length === 1 ? 'person has' : 'people have'} already made a video, but their inviter didn't get the ${rwd} (the old rule waited for a Stars purchase):\n\n${owed.slice(0, 30).map(x => `• ${uName(x.inviter)} <code>${x.inviter.id}</code> ← ${uName(x.friend)}`).join('\n')}\n\nPay them now? Each inviter gets a message.`, Object.assign({ reply_markup: { inline_keyboard: [[{ text: `✅ Pay ${owed.length * crInvite(env)} credits`, callback_data: 'payinv:go' }]] } }, extra || {}));
  let n = 0;
  for (const x of owed) {
    if (await env.ORDERS.get('block:' + x.inviter.id)) continue;
    const f = await getJ(env, 'user:' + x.friend.id), r = await getJ(env, 'user:' + x.inviter.id); if (!f || !r || !f.refPending) continue;
    delete f.refPending; await putJ(env, 'user:' + f.id, f);
    if (levelsOn(env)) { await friendXp(env, r, esc(f.name || 'Your friend')); n++; continue; }
    const b0 = r.credits || 0; r.credits = b0 + crInvite(env); r.invites = (r.invites || 0) + 1; bump(r, 'invite', crInvite(env)); const mb = milestoneBonus(env, r); await putJ(env, 'user:' + r.id, r);
    await say(env, r.id, `🎉 ${esc(f.name || 'Your friend')} got their first video: +${crInvite(env)} credits for inviting them! You have <b>${r.credits - (mb ? miles(env).find(x => x[0] === r.invites)[1] : 0)}</b> now (/credits).${mb}${milestone(env, b0, r.credits)}${inviteProgress(env, r) ? '\n' + inviteProgress(env, r) : ''}`); n++;
  }
  return say(env, chat, `✅ Paid ${n} invite reward${n === 1 ? '' : 's'}.`, extra);
}
// /testinvite: a pretend new user joins with YOUR link (the real join code runs, so you get the real message), then a button
// pretends they got their first video (the real reward code runs). Afterwards the pretend user and the test credits are removed.
async function testInvite(env, chat, extra) {
  const bn = await botName(env), me = await getJ(env, 'user:' + env.OWNER_ID), checks = [
    [creditsOn(env) || levelsOn(env), levelsOn(env) ? 'Levels are on' : 'Credits are on', 'Credits are OFF (variable CREDITS = 0), so invites give nothing'],
    [levelsOn(env) || crInvite(env) > 0, `Invite reward: ${levelsOn(env) ? XP.friend + ' XP' : crInvite(env) + ' credits'}`, 'Invite reward is 0 (variable CREDIT_INVITE)'],
    [!!bn, 'The bot knows its @username', 'The bot can\'t get its @username yet'],
    [!!me, 'You have a customer record (needed to receive invite rewards)', 'You have no customer record yet: send /start once']
  ];
  const ok = checks.every(c => c[0]), link = bn ? `https://t.me/${bn}?start=r${env.OWNER_ID}` : '';
  await say(env, chat, `🧪 <b>Invite test</b>\n${checks.map(c => (c[0] ? '✅ ' + c[1] : '❌ ' + c[2])).join('\n')}${link ? `\n\nYour link: ${link}` : ''}`, extra);
  if (!ok) return;
  const fake = { id: 9000000000000 + Math.floor(Math.random() * 1e6), first_name: 'Test friend', language_code: 'en' };
  await env.ORDERS.put('tinv:snap', JSON.stringify(me), { expirationTtl: 3600 });
  await onStart(env, fake, 'r' + env.OWNER_ID);   // the real "joined with your link" code: its message should arrive now
  return say(env, chat, `👆 If the "joined with your link" message arrived, joining works.\n\nNow pretend they got their first video (the real reward code runs; the test reward is taken back after):`, Object.assign({ reply_markup: { inline_keyboard: [[{ text: '▶ Simulate their first video', callback_data: 'tinv:' + fake.id }]] } }, extra || {}));
}
async function testInviteVideo(env, chat, extra, fid) {
  const f = await getJ(env, 'user:' + fid);
  if (!f) return say(env, chat, 'That test already finished. Send /testinvite again.', extra);
  await onDelivered(env, { id: 'test', user: { id: fid, first_name: 'Test friend' }, chat: fid, trialUse: true, counted: true, status: 'done' });
  const snap = await env.ORDERS.get('tinv:snap');
  if (snap) { await env.ORDERS.put('user:' + env.OWNER_ID, snap); await env.ORDERS.delete('tinv:snap'); }   // your credits and invite count go back to what they were
  await env.ORDERS.delete('user:' + fid);
  return say(env, chat, '👆 If the "for inviting them" message arrived, rewards work too. ✅ The pretend user and the test reward were removed.\n\nIf both work here but real friends give nothing, they probably opened the bot before (only a first-ever start counts) or didn\'t start it through your link.', extra);
}
async function sayAdmin(env, chat) { const i = ADMIN.indexOf('<b>Rendering</b>'); await say(env, chat, ADMIN.slice(0, i).trim()); return say(env, chat, ADMIN.slice(i)); }   // two messages: Telegram allows 4096 characters each
const ADMIN = `<b>Your commands</b> (only you can use these)

<b>Orders</b>
/orders: list unfinished orders
/cancel ORDER_ID: cancel one (paid ones are refunded)
/images: open custom images (reply to one with a payment link) · /images off, /images on
/imagetexts: change every custom image text
/clearqueue: remove every unfinished order (paid ones are refunded)
/price ID N: send a custom edit a price of N⭐ (or tap 💰 Set price)
/deny ID: turn an order down (refunds Stars; a free video doesn't count as used)
/block ID: turn it down and block that customer
/done ID: mark an order delivered (e.g. you sent the video yourself)

<b>Customers</b>
/blocked: list customers you blocked
/money: Stars earned today, per month and in total, by kind · /money 2026-12: one month
/gone: unfinished orders from people who blocked the bot
/unblock USER_ID: let them use the bot again
/give USER_ID N: give XP (a negative N takes it away). Levels: 40, 120, 300 and 700 XP
/msg USER_ID TEXT: write to a customer as the bot
/gift USER_ID 60 TEXT: a free 60 s video without a watermark · /code 60 NAME: the same as a one-time code
/user USER_ID: everything about a customer: credits earned and spent, Stars paid, who invited them and who they invited (in an order topic: no ID needed)
/top: top spenders, top inviters (⚠️ marks likely fake invites), highest levels
/happyhour [MINUTES] [SPOTS]: free 15 s videos for a while, one per person, full watermark (default 60 min, 20 spots) · /happyhour off
/sample: reply to a video and new people see it when they press Start · /sample off
/addsong: reply to an audio you have the rights to; customers without a song can pick it · /songs · /delsong N
/song: pick one of your saved songs for your own edit
/source NAME: a link to use in one place (reddit, x, a creator…) · /sources: which places bring people who order and pay
/announce: message everyone about levels and free daily videos, with the video, in their language (you see it first). Your own text: /announce en: … then es: … ru: … pt: … on new lines, also as the caption of a photo or video · /announce stop
/followups: send the due follow-ups now (free-video reminders, deals, surveys) and see what went out
/waiting: finished edits you haven't sent, media to review and custom edits to make
/reminders N: remind me after N minutes (default 10; 2h = 2 hours) · /reminders off
/retry ORDER_ID: put a failed order back in the queue
/review ORDER_ID: show an order's photos/videos again with the review buttons (❌ one, then ↩️ to ask the customer for new ones)
/resong ORDER_ID: ask a customer to send their song again (it re-queues when they do)
/nomark ORDER_ID: send it without the watermark
/reopen ORDER_ID: change a custom order you already sent
/fps paid|mine|off: who gets 60 fps
/night: render new orders while you sleep; you check the finished videos · /night off
/helper NAME 50: a limited Station link for someone you trust, who gets 50% of the paid edits their computer makes · /helpers: what each one made · /helper_paid NAME STARS · /helper_off NAME
/reviewer NAME: a link for someone who checks files and finished edits with you · /reviewers · /reviewer_off NAME
/autosend on | all | off: finished videos send themselves
/showmedia on | silent | off: show files that skip review
/approved: who skips your check · on | off · USER_ID off
/hd (as a reply to one of your own edits, or alone for the last one): make it again in full quality on your own Station
/template NAME: sell your last own edit as "same edit, your media" · /templates
/obsidian: the premium style for customers, its price and sample · /buyers: tell past buyers about streaks and Obsidian
/stats: how many people started the bot, got a video, paid; new this week/month
/early [N] [XP]: the first N people who joined; add an amount of XP to thank them (once per person)
/payinvites: pay invite rewards that the old rule held back
/testinvite: check that invites work (a pretend friend joins with your link)
/tester USER_ID: free automatic edits for them (with the small tag at the bottom) · /tester USER_ID off · /testers: the list

<b>Rendering</b>
/station: private link to run RhythmForge Station in a browser (Telegram can stay closed)
/station_off: switch that link off
/storage: which storage the bot uses (D1 or KV)
/styles: your own styles (made with ⭐ Save as bot style in the app), with delete buttons
Station buttons: ▶ Start / ■ Stop, 🖥 PC 1080p (50 files) / 📱 Phone 720p (15 files), ✕ remove an order, 🧹 Clear all

<b>Your own edits</b>
Send a song + photos/videos to me here (or in the 🎬 My edits topic: /myedits in your group makes it). Then RhythmForge → ✈ Orders → 🎬 My edit → Open in editor; the finished edit comes back to the same place.
/babecock: sort your clips into 👩 and 🍆 for the Babecock style
/mine: what's in your edit · /newedit: start over · /redo: bring back your last edit to make it again; reply /redo to any finished edit (30 days) to redo that one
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
// 🎶 a song from your lists for your own edit: picked with /song, or recognised when you send it
async function mySongs(env) {
  const P = (await getJ(env, 'songs')) || [], M = (await getJ(env, 'songs:own')) || []; for (const [L, key] of [[P, 'songs'], [M, 'songs:own']]) { let ch = false; for (const x of L) if (!x.k) { x.k = rkey(); ch = true; } if (ch) await putJ(env, key, L); }
  return { P, M, all: P.concat(M) };
}
const songNames = f => [f.file_name, [f.performer, f.title].filter(Boolean).join(' - '), f.title].filter(Boolean).map(n => songKey({ name: n }).slice(0, 50).trim());
async function knownSong(env, f) {   // the same file, or the same name and length
  const S = await mySongs(env), N = songNames(f); let x = S.all.find(x => x.file_id === f.file_id || (x.uid && x.uid === f.file_unique_id)) || S.all.find(x => x.dur && f.duration && Math.abs(x.dur - f.duration) <= 1 && N.includes(songKey(x))); if (x) return x;
  let n = 0, ch = [false, false]; for (const y of S.all) if (y.uid === undefined && n < 15) {   // songs saved before this: ask Telegram once which file each one is
    n++; const r = await TG(env, 'getFile', { file_id: y.file_id }); if (r.ok || /too big|wrong file|invalid/i.test(r.description || '')) { y.uid = (r.ok && r.result.file_unique_id) || ''; ch[S.P.includes(y) ? 0 : 1] = true; if (y.uid && y.uid === f.file_unique_id) { x = y; break; } }
  }
  if (ch[0]) await putJ(env, 'songs', S.P); if (ch[1]) await putJ(env, 'songs:own', S.M); return x || null;
}
const songState = x => x.sections && x.sections.length ? '✓ your saved sections' + (x.bpm ? ' and tempo' : '') : x.bpm ? '✓ your saved tempo, automatic sections' : 'from your list, automatic sections';
const setMineSong = (b, song) => { for (const k of ['cuts', 'sections', 'from', 'partLen', 'bpm']) delete b[k]; b.song = song; };
const mySongBtn = [{ text: '🎶 My songs', callback_data: 'ms:list' }];
async function songMenu(env, where) {
  const S = await mySongs(env); if (!S.all.length) return TG(env, 'sendMessage', Object.assign({ parse_mode: 'HTML', text: '🎶 No saved songs yet. Send a song for your edit and tap 💾 under my answer, or reply /addsong to one customers may pick too.' }, where));
  const row = x => [{ text: (x.sections && x.sections.length ? '🎚 ' : '🎵 ') + x.name + (x.dur ? ` · ${Math.floor(x.dur / 60)}:${String(Math.round(x.dur % 60)).padStart(2, '0')}` : ''), callback_data: 'ms:' + x.k }];
  return TG(env, 'sendMessage', Object.assign({ parse_mode: 'HTML', text: '🎶 <b>Pick a song for your edit</b>\n🎚 = has your own sections', reply_markup: { inline_keyboard: S.M.concat(S.P).slice(0, 60).map(row) } }, where));
}
async function songTap(env, q, where) {
  const k = q.data.slice(3), out = (text, kb) => TG(env, 'sendMessage', Object.assign({ parse_mode: 'HTML', text }, kb ? { reply_markup: { inline_keyboard: kb } } : {}, where)); if (k === 'list') return songMenu(env, where);
  let b = await getJ(env, 'mine');
  if (k === 'save') {   // the song of the edit you're making → your own list
    if (!b || !b.song) return out('That edit is already finished or cleared. Send the song again to save it.'); const S = await mySongs(env); if (S.all.some(x => x.file_id === b.song.file_id || (x.uid && x.uid === b.song.uid))) return out('🎶 That song is already in your list.');
    if (S.M.length >= 40) return out('You have 40 songs of your own saved, that\'s the most. /songs shows how to remove one.'); const x = { k: rkey(), file_id: b.song.file_id, uid: b.song.uid || undefined, name: String(b.song.name || 'Song').replace(/\.[a-z0-9]{2,4}$/i, '').slice(0, 50), dur: b.song.dur || 0 }; if (b.sections && b.sections.length) x.sections = b.sections; if (b.bpm) x.bpm = b.bpm;
    S.M.push(x); await putJ(env, 'songs:own', S.M); return out(`💾 Saved: <b>${esc(x.name)}</b>. Only you can pick it, with /song.\n🎚 Set its calm, medium and hard parts in your Station → 🎶 Songs.`);
  }
  const x = (await mySongs(env)).all.find(x => x.k === k); if (!x) return out('That song is no longer in your list. /song shows the list.');
  const fresh = !b; if (!b) b = { clips: [], created: Date.now() }; b.where = where; const had = !!b.song; setMineSong(b, { file_id: x.file_id, uid: x.uid || undefined, name: x.name, video: false, dur: x.dur || 0 }); await putJ(env, 'mine', b, 7 * 86400);
  return out(`🎵 ${had ? 'Song replaced' : 'Song set'}: <b>${esc(x.name)}</b>\n${songState(x)}\n\n` + (b.clips.length ? `${b.clips.length} file${b.clips.length === 1 ? '' : 's'} so far. Send more, or /done.` : `<b>Step 2:</b> send your photos and videos (up to 20 MB each). When all of them have a 👍, send /done.`));
}
async function takeMine(env, m, where) {
  const x = mediaOf(m); if (!x) return false;
  if (x.f.file_size > 20 * 1024 * 1024) { await TG(env, 'sendMessage', Object.assign({ text: `⚠️ ${esc(x.f.file_name || 'That file')} is over 20 MB, and bots can only download up to 20 MB. Send it as a normal video (Telegram compresses it) or a smaller version.`, reply_to_message_id: m.message_id }, where)); return true; }
  let b = await getJ(env, 'mine'), fresh = false;
  if (!b) { b = { clips: [], created: Date.now() }; fresh = true; }
  b.where = where;
  const name = x.f.file_name || x.f.title || (x.role === 'song' ? (x.video ? 'song.mp4' : 'song.mp3') : (x.kind === 'photo' ? 'photo.jpg' : 'clip.mp4'));
  let said = '', known = null;
  if (x.role === 'song') { const had = !!b.song, K = await knownSong(env, x.f).catch(() => null); known = K;
    setMineSong(b, K ? { file_id: K.file_id, uid: x.f.file_unique_id, name: K.name, video: false, dur: K.dur || x.f.duration || 0 } : { file_id: x.f.file_id, uid: x.f.file_unique_id, name, video: !!x.video, dur: x.f.duration || 0 });
    said = `🎵 ${had ? 'Song replaced' : 'Song set'}: <b>${esc(b.song.name)}</b>\n${K ? songState(K) : 'New song, automatic sections'}`; }
  else {
    const uid = x.f.file_unique_id;
    if (b.clips.some(c => (uid && c.uid === uid) || c.file_id === x.f.file_id)) { b.dupes = (b.dupes || 0) + 1; await putJ(env, 'mine', b, 7 * 86400); await react(env, m.chat.id, m.message_id); return true; }   // already have it
    if (b.clips.length >= 100) { await TG(env, 'sendMessage', Object.assign({ text: '100 files is the most for one edit.' }, where)); return true; }
    b.clips.push({ file_id: x.f.file_id, uid, kind: x.kind, name });
  }
  await putJ(env, 'mine', b, 7 * 86400);
  const liked = await react(env, m.chat.id, m.message_id);
  if (!liked && x.role !== 'song' && b.clips.length % 10 === 0) said = (said ? said + '\n' : '') + `✅ ${b.clips.length} files saved so far (Telegram limits 👍 reactions, so I'm counting instead).`;
  // a video while there's no song yet: it might be the song — offer a button to use its sound
  let kb;
  if (x.role !== 'song' && x.video && !b.song && !b.askedSong) { b.askedSong = true; await putJ(env, 'mine', b, 7 * 86400); kb = { inline_keyboard: [[{ text: '🎵 Use this video\'s sound as the song', callback_data: 'minesong:' + (x.f.file_unique_id || '').slice(0, 40) }]] }; }
  if (x.role === 'song') said += b.clips.length ? '' : `\n\n<b>Step 2:</b> send your photos and videos (up to 20 MB each). Each one gets a 👍 when it's saved. When <b>all</b> of them have a 👍, send /done.`;
  else if (fresh) said = `🎬 <b>New edit started.</b> Don't forget the song 🎵: send it too. Each file gets a 👍 when it's saved; when all have one, send /done.`;
  if (kb && x.role !== 'song') said = (said ? said + '\n\n' : '') + `🎵 Was that video meant to be the song? Tap below to use its sound. (Next time you can also write <b>song</b> as its caption.)`;
  if (x.role === 'song' && !known) kb = { inline_keyboard: [[{ text: '💾 Save it to my songs', callback_data: 'ms:save' }]] };
  if (x.role !== 'song' && fresh) { kb = kb || { inline_keyboard: [] }; kb.inline_keyboard.push(mySongBtn); }
  if (said) await TG(env, 'sendMessage', Object.assign({ text: said, parse_mode: 'HTML' }, kb ? { reply_markup: kb, reply_to_message_id: m.message_id } : {}, where));
  return true;
}
async function mineDone(env, where) {   // /done: check it's complete and say what's next
  const b = await getJ(env, 'mine');
  if (!b || (!b.song && !b.clips.length)) return TG(env, 'sendMessage', Object.assign({ parse_mode: 'HTML', text: '🎬 Nothing here yet. <b>Step 1:</b> send the song 🎵 or pick one', reply_markup: { inline_keyboard: [mySongBtn] } }, where));
  if (!b.song) return TG(env, 'sendMessage', Object.assign({ parse_mode: 'HTML', text: `🎵 Almost: you sent ${b.clips.length} file${b.clips.length === 1 ? '' : 's'}, but no song yet. Send the song or pick one, then /done again.`, reply_markup: { inline_keyboard: [mySongBtn] } }, where));
  if (!b.clips.length) return TG(env, 'sendMessage', Object.assign({ parse_mode: 'HTML', text: '📸 Got the song, now send your photos/videos, then /done again.' }, where));
  const ph = b.clips.filter(c => c.kind === 'photo').length;
  return TG(env, 'sendMessage', Object.assign({ parse_mode: 'HTML', text: `✅ <b>Ready!</b> 🎵 ${esc(b.song.name)} · 🖼 ${ph} · 🎞 ${b.clips.length - ph}${b.dupes ? `\n(${b.dupes} file${b.dupes === 1 ? ' was' : 's were'} sent twice and kept once)` : ''}\n\n<b>Step 3:</b> open RhythmForge → ✈ Orders (or the Station) → <b>🎬 My edit</b> → ✨ Open in editor, or ⚡ Auto-generate. The finished edit comes back here.\n\n<b>PC off?</b> 🤝 lets a helper's PC make it (your files download to that PC).`, reply_markup: mineKb(b) }, where));
}
// 🤝 one of your own edits through the order queue, for when your PC is off: any running Station (a helper's too) makes it. Free, no watermark, no review
const mineKb = b => ({ inline_keyboard: (b && b.song && (b.clips || []).length ? [[{ text: '🤝 Send to a helper PC', callback_data: 'mine:help' }]] : []).concat([[{ text: '🗑 Start over', callback_data: 'mine:clear' }]]) });
async function mineHelp(env, q) {
  const b = await getJ(env, 'mine'), me = Number(env.OWNER_ID), wh = Object.assign({ chat_id: q.message.chat.id }, q.message.message_thread_id ? { message_thread_id: q.message.message_thread_id } : {}); if (!b || !b.song || !(b.clips || []).length) return TG(env, 'sendMessage', Object.assign({ text: '🎬 That edit is gone or not complete. Send the song and the clips, then /done.' }, wh));
  const d = { id: newId(), chat: me, user: { id: me, first_name: q.from.first_name || 'You' }, song: b.song, clips: b.clips.slice(), created: Date.now(), at: Date.now(), custom: false, trial: false, tester: true, own: true, ownWhere: b.where || wh, mineAt: b.created }; for (const k of ['cuts', 'sections', 'from', 'bpm']) if (b[k] !== undefined) d[k] = b[k];
  if (String(wh.chat_id) !== String(me)) await TG(env, 'sendMessage', Object.assign({ text: '🤝 Pick the style in your private chat with me. The finished edit comes back here.' }, wh));
  return askPreset(env, d);
}
async function mineDuo(env, where) {   // sort your own clips into the two groups
  const b = await getJ(env, 'mine'); if (!b || (b.clips || []).length < 2) return TG(env, 'sendMessage', Object.assign({ text: '👩🍆 Send the song and at least 2 clips first, then /babecock.' }, where));
  await duoSort(env, b.clips, where, 'mg'); return putJ(env, 'mine', b, 7 * 86400);
}
async function mineStatus(env, where) {
  const b = await getJ(env, 'mine');
  if (!b) return TG(env, 'sendMessage', Object.assign({ text: '🎬 No edit in progress. Step 1: send the song 🎵 here or pick one.', reply_markup: { inline_keyboard: [mySongBtn] } }, where));
  const ph = b.clips.filter(c => c.kind === 'photo').length, vd = b.clips.length - ph;
  return TG(env, 'sendMessage', Object.assign({ parse_mode: 'HTML', text: `🎬 <b>My edit</b>\n🎵 ${b.song ? esc(b.song.name) : '<i>no song yet</i>'}\n🖼 ${ph} photo${ph === 1 ? '' : 's'} · 🎞 ${vd} video${vd === 1 ? '' : 's'}\n\nOpen RhythmForge → ✈ Orders → 🎬 My edit.`, reply_markup: mineKb(b) }, where));
}
// ---- Showcase channels: customers can offer their edit (with their @name or anonymously); you post it to the public or 18+ channel
// invite reward: by default as soon as the friend gets their first video (any kind); INVITE_PAID = 1 waits for their first video paid with Stars
const invitePaid = env => String(env.INVITE_PAID || '0') === '1';
const inviteEarns = (env, o) => !!o && !(o.user && isOwner(env, o.user.id)) && (invitePaid(env) ? earnsFeature(env, o) : true);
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
  return say(env, o.chat, '🎉 Like it? Want it featured in our showcase channel?' + (levelsOn(env) ? ` You get <b>+${XP.feat} XP</b> when it's posted.` : Number(env.SHOWCASE_REWARD ?? 5) > 0 && earnsFeature(env, o) ? ` Featured edits get <b>${Number(env.SHOWCASE_REWARD ?? 5)} free credits</b>.` : ''), { reply_markup: { inline_keyboard: [[{ text: `✅ Yes, show ${nm}`, callback_data: `sh:name:${o.id}` }], [{ text: '🕶 Yes, anonymously', callback_data: `sh:anon:${o.id}` }], [{ text: 'No thanks', callback_data: `sh:no:${o.id}` }]] } });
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
  const styled = o && o.preset && !o.custom ? styleLink(o.preset) : 'sc';
  const mk = { inline_keyboard: [[{ text: styled === 'sc' ? '🎬 Make yours' : '🎬 Make one like this', url: `https://t.me/${bn}?start=${styled}` }]] }, cc = o && withMark(env, o).watermark === 'full' ? null : await channelCopy(env, q.message);   // a clean one: the channel gets the copy with the small tag. A free one goes up exactly as its customer got it, big watermark included, so nobody can save a cleaner one from the channel
  const r = cc ? await TG(env, cc.kind === 'document' ? 'sendDocument' : 'sendVideo', { chat_id: target, [cc.kind === 'document' ? 'document' : 'video']: cc.file_id, caption, parse_mode: 'HTML', supports_streaming: true, reply_markup: mk })
    : await TG(env, 'copyMessage', { chat_id: target, from_chat_id: chat, message_id: mid, caption, parse_mode: 'HTML', reply_markup: mk });
  if (!r.ok) return TG(env, 'sendMessage', { chat_id: chat, message_thread_id: q.message.message_thread_id, text: 'Could not post it: ' + (r.description || '') + ' (is the bot an admin of that channel, allowed to post?)' });
  await done(where === 's' ? '✅ Posted to public' : '✅ Posted to 18+');
  if (o && o.chat) {
    const rw = Math.max(0, Math.round(Number(env.SHOWCASE_REWARD ?? 5)));
    if (levelsOn(env) && o.user && o.user.id && !o.featured) { const u = await getJ(env, 'user:' + o.user.id), up = u ? addXp(u, XP.feat) : 0; if (u) bump(u, 'feat', XP.feat); if (u) await putJ(env, 'user:' + u.id, u); o.featured = Date.now(); await saveOrder(env, o); await say(env, o.chat, `🌟 Your edit was featured in our showcase! <b>+${XP.feat} XP</b>`, { reply_markup: { inline_keyboard: scButtons(env).concat([[{ text: '🎮 My level', callback_data: 'level' }]]) } }); return sayUp(env, o.chat, up); }
    if (rw && o.user && !o.featured && earnsFeature(env, o)) { const u = (await getJ(env, 'user:' + o.user.id)) || { id: o.user.id, credits: 0, joined: Date.now(), invites: 0 }; const b0 = u.credits || 0; u.credits = b0 + rw; bump(u, 'feat', rw); await putJ(env, 'user:' + u.id, u); o.featured = Date.now(); await saveOrder(env, o);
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
const paidAlready = (env, o, where) => { const x = { text: `#${o.id} is already paid (${o.paid}⭐), so its price stays. /nomark ${o.id} takes a watermark off.` }; return where ? TG(env, 'sendMessage', Object.assign(x, where)) : sayO(env, o, x.text); };
async function askPrice(env, o, where) {
  if (o.paid > 0) return paidAlready(env, o, where);
  await env.ORDERS.put('ask:price', JSON.stringify({ id: o.id, where }), { expirationTtl: 1800 });
  return TG(env, 'sendMessage', Object.assign({ text: `💰 Send the price for #${o.id} in Stars (just the number, e.g. 800), or 0 to make it free.` }, where));
}
async function sendQuote(env, o, stars) {
  if (o.paid > 0) return paidAlready(env, o);   // a new price would forget the payment and put a watermark on a paid video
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

// The customer blocked the bot (or deleted their account): nothing can reach them. You choose: cancel, or keep it and try again later.
const isGone = r => !!(r && !r.ok && (r.error_code === 403 || /bot was blocked|user is deactivated|chat not found/i.test(r.description || '')));
const goneKb = o => ({ inline_keyboard: [[{ text: '🗑 Cancel order' + (o.paid ? ` + refund ${o.paid}⭐` : ''), callback_data: 'z:' + o.id }], [o.result ? { text: '🔄 Try sending again', callback_data: 'd:' + o.id } : { text: '🎬 Make it anyway', callback_data: 'G:' + o.id }]] });
async function markGone(env, o) { const u = o.user && await getJ(env, 'user:' + o.user.id); if (u && !u.gone) { u.gone = Date.now(); await putJ(env, 'user:' + u.id, u); } }   // no more reminders or announcements to them
const reach = async (env, o) => !isGone(await TG(env, 'sendChatAction', { chat_id: o.chat, action: 'typing' }));   // can the bot still write to them? (they see nothing but "typing…")
const goneNote = o => o.status === 'failed' && /blocked the bot/.test(o.note || '');
async function parkGone(env, o) {   // out of the queue; you decide what happens with it
  await markGone(env, o); if (!['queued', 'review', 'replace', 'resong'].includes(o.status)) return;
  o.goneFrom = o.status === 'queued' ? 'queued' : 'review'; o.status = 'failed'; o.failedAt = Date.now(); o.note = 'the customer blocked the bot'; delete o.claim; await saveOrder(env, o);
  await sayO(env, o, `🔕 #${o.id}: ${esc((o.user && o.user.first_name) || 'the customer')} blocked the bot, so I took it out of the queue. /gone lists all of these.`, { reply_markup: goneKb(o) });
}
async function onBlock(env, m) {   // Telegram says it the moment someone blocks the bot
  if (!m.chat || m.chat.type !== 'private' || !m.new_chat_member || m.new_chat_member.status !== 'kicked' || isOwner(env, m.chat.id)) return;
  const u = await getJ(env, 'user:' + m.chat.id); if (u && !u.gone) { u.gone = Date.now(); await putJ(env, 'user:' + u.id, u); }
  for (const x of (await listOrders(env)).filter(o => String(o.chat) === String(m.chat.id) && ['queued', 'review', 'replace', 'resong'].includes(o.status))) { const o = await getJ(env, 'order:' + x.id); if (o) await parkGone(env, o); }
}
async function sweepGone(env) {   // every 10 minutes: anyone in the queue who blocked the bot without us noticing (each order is checked at most every 6 h)
  let n = 0;
  for (const x of (await listOpen(env)).filter(o => o.status === 'queued' && !o.anyway && !isOwner(env, o.chat) && !(Date.now() - (o.reachAt || 0) < 6 * 3600000)).sort(queueSort)) {
    if (++n > 5) break; const ok = await reach(env, x), o = await getJ(env, 'order:' + x.id); if (!o || o.status !== 'queued') continue;
    if (!ok) { await parkGone(env, o); continue; } o.reachAt = Date.now(); await saveOrder(env, o);
  }
}
async function goneList(env, chat, wh) {   // /gone
  const L = [], R = (await listOrders(env)).filter(o => !['done', 'cancelled', 'rendering'].includes(o.status) && !isOwner(env, o.chat)); let n = 0;
  for (const x of R) {
    if (goneNote(x)) { L.push(x); continue; } if (x.anyway) continue;
    const u = x.user && await getJ(env, 'user:' + x.user.id); let g = !!(u && u.gone);
    if (!g && n < 15) { n++; g = !(await reach(env, x)); }
    if (!g) continue; const o = await getJ(env, 'order:' + x.id); if (!o) continue; await markGone(env, o);
    if (['queued', 'review', 'replace', 'resong'].includes(o.status)) { o.goneFrom = o.status === 'queued' ? 'queued' : 'review'; o.status = 'failed'; o.failedAt = Date.now(); o.note = 'the customer blocked the bot'; delete o.claim; await saveOrder(env, o); }
    L.push(o);
  }
  const to = Object.assign({ chat_id: chat }, wh || {}); if (!L.length) return TG(env, 'sendMessage', Object.assign({ text: '✅ No unfinished orders from people who blocked the bot.' }, to));
  const S = L.slice(0, 20), rows = []; S.forEach((o, i) => { if (i % 2 === 0) rows.push([]); rows[rows.length - 1].push({ text: `👀 Show #${o.id}`, callback_data: 'w:' + o.id }); });
  const free = L.filter(o => !o.paid).length; if (free) rows.push([{ text: `🗑 Cancel the free ones (${free})`, callback_data: 'gx:0' }]);
  return TG(env, 'sendMessage', Object.assign({ parse_mode: 'HTML', text: `🔕 <b>${L.length} from people who blocked the bot</b>\nNone of these are in the queue.\n\n` + S.map(o => `<b>#${o.id}</b> ${esc((o.user && o.user.first_name) || '')}${o.paid ? ` · paid ${o.paid}⭐` : ''}: ${o.result ? '🎬 finished, not delivered' : o.status === 'failed' ? 'not made' : STAGE[o.status] + ' ' + o.status} · ${agoTxt(Date.now() - (o.created || Date.now()))}`).join('\n') + (L.length > 20 ? `\n…and ${L.length - 20} more` : ''), reply_markup: { inline_keyboard: rows } }, to));
}
async function goneTap(env, q) {   // cancel all the free ones; paid ones are decided one by one, because of the refund
  const kb = k => TG(env, 'editMessageReplyMarkup', { chat_id: q.message.chat.id, message_id: q.message.message_id, reply_markup: { inline_keyboard: k } });
  if (q.data === 'gx:0') return kb([[{ text: '⚠️ Yes, cancel the free ones', callback_data: 'gx:1' }], [{ text: '↩️ No, keep them', callback_data: 'gx:2' }]]);
  await kb([]); const to = Object.assign({ chat_id: q.message.chat.id }, q.message.message_thread_id ? { message_thread_id: q.message.message_thread_id } : {}); if (q.data !== 'gx:1') return TG(env, 'sendMessage', Object.assign({ text: 'Kept. /gone shows them again.' }, to));
  let n = 0, more = 0; for (const o of (await listOrders(env)).filter(o => !o.paid && !['done', 'cancelled', 'rendering', 'queued'].includes(o.status))) { const u = o.user && await getJ(env, 'user:' + o.user.id); if (!goneNote(o) && !(u && u.gone)) continue; if (n >= 15) { more++; continue; } await cancelOrder(env, o, false, true); n++; }
  return TG(env, 'sendMessage', Object.assign({ text: `🗑 ${n} cancelled.${more ? ` ${more} left: send /gone again.` : ''}` }, to));
}
async function ownerCancel(env, o) {
  if (o.status === 'done') return `#${o.id} was already delivered, so there is nothing to cancel.`;
  const paid = o.paid, refunded = await cancelOrder(env, o, true); await env.ORDERS.delete('beat:' + o.id);
  return `🗑 #${o.id} cancelled${refunded ? `, ${paid}⭐ refunded` : paid ? `. ⚠️ The ${paid}⭐ refund did NOT go through` : ''}.`;
}
async function ownerButton(env, q) {
  const [kind, id, n] = q.data.split(':'), o = await getJ(env, 'order:' + id), chat = q.message.chat.id;
  const reply = (t, x) => say(env, chat, t, Object.assign(q.message.message_thread_id ? { message_thread_id: q.message.message_thread_id } : {}, x || {}));
  if (!o) return reply('That order no longer exists.');
  if (kind === 'w') { // from a reminder: show it again, right here
    const gu = goneNote(o) ? { gone: 1 } : o.user && o.status !== 'done' && await getJ(env, 'user:' + o.user.id);
    if (gu && gu.gone) {   // from /gone
      const cap = `🔕 #${o.id} · ${esc((o.user && o.user.first_name) || 'the customer')} blocked the bot${o.paid ? ` · paid ${o.paid}⭐` : ''}\n${esc(o.preset || 'custom')}, ${o.clips.length} files${o.result ? ', finished' : ', not made'}`, kb = o.result || o.status === 'failed' ? goneKb(o) : { inline_keyboard: goneKb(o).inline_keyboard.slice(0, 1) };
      if (!o.result) return reply(cap, { reply_markup: kb }); const r = await TG(env, o.result.kind === 'video' ? 'sendVideo' : 'sendDocument', Object.assign({ chat_id: chat, [o.result.kind === 'video' ? 'video' : 'document']: o.result.file_id, caption: cap, parse_mode: 'HTML', reply_markup: kb }, q.message.message_thread_id ? { message_thread_id: q.message.message_thread_id } : {})); return r.ok ? undefined : reply(cap, { reply_markup: kb });
    }
    if (o.status === 'check' && o.result) { const r = await TG(env, o.result.kind === 'video' ? 'sendVideo' : 'sendDocument', Object.assign({ chat_id: chat, [o.result.kind === 'video' ? 'video' : 'document']: o.result.file_id, caption: checkCap(o), reply_markup: checkKb(o) }, q.message.message_thread_id ? { message_thread_id: q.message.message_thread_id } : {})); return r.ok ? undefined : reply('Could not show it: ' + esc(r.description || '')); }
    if (o.status === 'review') { await sendForReview(env, o, o.clips.map((c, i) => i)); return env._hub ? reply(`🔎 #${o.id}: sent again in its topic.`) : undefined; }
    if (o.status === 'custom') return reply(`✨ <b>#${o.id}</b>${o.paid ? ` · paid ${o.paid}⭐` : ''}${o.notes ? '\n📝 ' + esc(o.notes) : ''}\n\nMake it in RhythmForge (✈ Orders → Open in editor), then Deliver. Already sent it yourself? /done ${o.id}`);
    return reply(`✅ #${o.id} is no longer waiting for you (it is ${o.status === 'done' ? 'sent' : o.status}).`);
  }
  if (kind === 'x') { // decline / undo one item
    const c = o.clips[Number(n)]; if (!c) return; c.declined = !c.declined; await saveOrder(env, o);
    if (o.rvm) await rvSync(env, o); if (q.data.endsWith(':k')) return TG(env, 'editMessageReplyMarkup', { chat_id: chat, message_id: q.message.message_id, reply_markup: reviewKb(o) });
    return TG(env, 'editMessageReplyMarkup', { chat_id: chat, message_id: q.message.message_id, reply_markup: { inline_keyboard: [[{ text: c.declined ? '↩️ Declined: tap to undo' : '❌ Decline', callback_data: `x:${o.id}:${n}` }]] } });
  }
  if (kind === 'f') { delete o.reviewIdx; await saveOrder(env, o); return reviewPage(env, o, 0, Object.assign({ chat_id: chat }, q.message.message_thread_id ? { message_thread_id: q.message.message_thread_id } : {})); }   // the original files of a video made at night
  if (kind === 'j') return TG(env, 'editMessageReplyMarkup', { chat_id: chat, message_id: q.message.message_id, reply_markup: checkKb(o, n !== '0') });
  if (kind === 'n' || kind === 'b') return TG(env, 'editMessageReplyMarkup', { chat_id: chat, message_id: q.message.message_id, reply_markup: reviewKb(o, kind === 'n' ? 'deny' : 'block') });
  if (kind === 'N' || kind === 'B') {
    if (o.status === 'done') return reply(`#${o.id} was already sent.`); await flagMedia(env, o, true);
    const refunded = await denyOrder(env, o, kind === 'B');
    await TG(env, 'editMessageReplyMarkup', { chat_id: chat, message_id: q.message.message_id, reply_markup: { inline_keyboard: [[{ text: kind === 'B' ? '🚫 Denied and blocked' : '⛔ Denied', callback_data: 'noop' }]] } });
    return reply(`#${o.id} ${kind === 'B' ? 'denied and the customer is blocked (/unblock ' + o.user.id + ' to undo)' : 'denied'}${refunded ? `, ${o.paid}⭐ refunded` : ''}.`);
  }
  if (kind === 'm') return askPrice(env, o, Object.assign({ chat_id: chat }, q.message.message_thread_id ? { message_thread_id: q.message.message_thread_id } : {}));
  if (kind === 'a') {
    if (o.status !== 'review') return reply(`#${o.id} is already ${o.status}.`);
    if (!o.clips.some(c => !c.declined)) return reply(`#${o.id}: everything is declined. Ask for replacements instead.`);
    if (o.clips.some(c => c.declined)) await flagMedia(env, o); else { const au = o.user && await getJ(env, 'user:' + o.user.id); if (au && !au.okd) { au.okd = Date.now(); await putJ(env, 'user:' + au.id, au); } }
    delete o.unseen; delete o.night; delete o.auto; o.okFiles = true; await auKeep(env, o); return queueOrder(env, o);   // → APPROVED USERS
  }
  if (kind === 'r') {
    const bad = o.clips.map((c, i) => c.declined ? i : -1).filter(i => i >= 0);
    if (!bad.length) return reply(`#${o.id}: nothing is declined. Tap ❌ on the items to replace first.`);
    o.status = 'replace'; o.need = bad.length; await saveOrder(env, o); await flagMedia(env, o);
    await putJ(env, 'draft:' + o.chat, { id: o.id, chat: o.chat, step: 'replace', replaceFor: o.id }, 7 * 86400);
    await say(env, o.chat, `🔁 <b>${bad.length}</b> of your photos/videos for order #${o.id} need replacing (shown below). Please send ${bad.length} new one${bad.length === 1 ? '' : 's'}.`);
    for (const i of bad) { const c = o.clips[i]; try { await TG(env, c.kind === 'photo' ? 'sendPhoto' : 'sendVideo', { chat_id: o.chat, [c.kind === 'photo' ? 'photo' : 'video']: c.file_id, caption: '❌ please replace this one' }); } catch (e) {} }
    return reply(`#${o.id}: asked the customer for ${bad.length} replacement${bad.length === 1 ? '' : 's'}.`);
  }
  const bare = kb => TG(env, 'editMessageReplyMarkup', { chat_id: chat, message_id: q.message.message_id, reply_markup: kb });
  if (kind === 'z') return bare({ inline_keyboard: [[{ text: '⚠️ Yes, cancel it' + (o.paid ? ` and refund ${o.paid}⭐` : ''), callback_data: 'Z:' + o.id }], [{ text: '↩️ No, keep it', callback_data: 'y:' + o.id }]] });
  if (kind === 'y') return bare(goneKb(o));
  if (kind === 'Z') { const t = await ownerCancel(env, o); await bare({ inline_keyboard: [] }); return reply(t); }
  if (kind === 'G') { if (o.status !== 'failed') return reply(`#${o.id} is already ${o.status}.`); const gb = o.user && await getJ(env, 'user:' + o.user.id);
    if (o.goneFrom === 'review') { o.status = 'review'; delete o.goneFrom; await saveOrder(env, o); await bare({ inline_keyboard: [] }); return sendForReview(env, o, o.clips.map((c, i) => i)); }   // you never got to review its files
    o.status = 'queued'; if (gb && gb.gone) o.anyway = o.toldMaking = true; delete o.goneFrom; delete o.note; delete o.claim; delete o.errs; await saveOrder(env, o); await bare({ inline_keyboard: [] }); return reply(`🎬 #${o.id} is back in the queue.`); }
  if (kind === 'd') { // result approved: send it to the customer
    if (o.status === 'done') return reply(`#${o.id} was already sent.`);
    if (!o.result) return reply(`#${o.id} has no finished video yet.`);
    const r = await TG(env, o.result.kind === 'video' ? 'sendVideo' : 'sendDocument', { chat_id: o.chat, [o.result.kind === 'video' ? 'video' : 'document']: o.result.file_id, caption: await readyCap(env, o), supports_streaming: true, reply_markup: (await shareKb(env, o)) || undefined });
    if (isGone(r)) { await markGone(env, o); return reply(`🔕 #${o.id} can't be delivered: ${esc((o.user && o.user.first_name) || 'the customer')} blocked the bot. If they come back, you can still send it.`, { reply_markup: goneKb(o) }); }
    if (!r.ok) return reply('Could not send it: ' + esc(r.description));
    o.status = 'done'; o.delivered = Date.now(); await saveOrder(env, o); await auCount(env, o);   // → APPROVED USERS
    await TG(env, 'editMessageReplyMarkup', { chat_id: chat, message_id: q.message.message_id, reply_markup: { inline_keyboard: [[{ text: '✅ Sent to the customer', callback_data: 'noop' }]] } });
    return onDelivered(env, o);
  }
  if (kind === 'o' && o.custom) return reply(await reopen(env, o));   // you made this one by hand: it goes back to the editor, not to the automatic queue
  if (kind === 'o') { // redo with a new take
    if (!o.anyway && !(await reach(env, o))) { await markGone(env, o); return reply(`🔕 #${o.id}: ${esc((o.user && o.user.first_name) || 'the customer')} blocked the bot, so I didn't queue a new take.`, { reply_markup: goneKb(o) }); }
    o.status = 'queued'; o.seed = (o.seed || 1) + 7919; o.result = null; o.watch = true; await saveOrder(env, o);   // → APPROVED USERS: you asked for a new take, so you see it first
    await TG(env, 'editMessageReplyMarkup', { chat_id: chat, message_id: q.message.message_id, reply_markup: { inline_keyboard: [[{ text: '🔁 Back in the queue (new take)', callback_data: 'noop' }]] } });
    return say(env, o.chat, `🎬 Your video (#${o.id}) is getting a final polish, it'll be here soon.`);
  }
}


// ---- 🎨 Custom images: request → your payment link → their screenshot → you accept → you send the image yourself ----
// ci:<id> = a request · cidraft:<chat> = where a customer is in the steps · cimsg:<chat>:<message> = which request a message belongs to (for replies)
const CI_TTL = 60 * 86400;
let CIC = { at: 0, v: {} };   // your edited texts, kept a minute in memory
async function ciConf(env, now) { if (now || Date.now() - CIC.at > 60000) CIC = { at: Date.now(), v: (await getJ(env, 'imgtexts')) || {} }; return CIC.v; }
const ciFill = (s, d) => String(s).replace(/\{(\w+)\}/g, (m, k) => d && d[k] !== undefined ? d[k] : m).replace(/\n{3,}/g, '\n\n').trim();
function ciPick(conf, key, lang) { const o = conf[key] || {}, T = IMG_TEXTS[key]; return o[lang] || T[lang] || T.en; }
async function ciT(env, chat, key, d) { return ciFill(ciPick(await ciConf(env), key, await langOf(env, chat)), d); }
const ciB = async (env, chat, key) => (await ciT(env, chat, key)).replace(/<[^>]+>/g, '');   // button labels: no bold
const ciRaw = (env, method, body) => TG(env, method, Object.assign({ _raw: true }, body));   // already in their language: don't translate again
async function ciSay(env, chat, key, d, kb, id) {
  let text = await ciT(env, chat, key, d); const x = { chat_id: chat, text, parse_mode: 'HTML', disable_web_page_preview: true }; if (kb) x.reply_markup = { inline_keyboard: kb };
  let r = await ciRaw(env, 'sendMessage', x);
  if (!r.ok && /parse/i.test(r.description || '')) { delete x.parse_mode; x.text = text.replace(/<[^>]+>/g, ''); r = await ciRaw(env, 'sendMessage', x); }
  if (r.ok && id) await env.ORDERS.put(`cimsg:${chat}:${r.result.message_id}`, 'c:' + id, { expirationTtl: CI_TTL });
  return r;
}
async function ciDest(env, again) {   // one topic "🎨 Custom images" in your orders group, or your private chat
  if (!env._hub) return { chat_id: env.OWNER_ID };
  let t = again ? 0 : Number(await env.ORDERS.get('citopic:' + env._hub)) || 0;
  if (!t) { const r = await TG(env, 'createForumTopic', { chat_id: env._hub, name: '🎨 Custom images' }); if (!r.ok) return { chat_id: env.OWNER_ID }; t = r.result.message_thread_id; await env.ORDERS.put('citopic:' + env._hub, String(t)); }
  return { chat_id: env._hub, message_thread_id: t };
}
async function ciOwner(env, method, body, id) {   // to you; reply to any of these messages to answer that request
  let D = await ciDest(env), r = await TG(env, method, Object.assign({}, body, D));
  if (!r.ok && D.message_thread_id && /thread|topic/i.test(r.description || '')) { D = await ciDest(env, true); r = await TG(env, method, Object.assign({}, body, D)); }
  if (r.ok && r.result && id) await env.ORDERS.put(`cimsg:${D.chat_id}:${r.result.message_id}`, 'o:' + id, { expirationTtl: CI_TTL });
  return r;
}
const ciTell = (env, id, text, kb) => ciOwner(env, 'sendMessage', Object.assign({ text, parse_mode: 'HTML', disable_web_page_preview: true }, kb ? { reply_markup: { inline_keyboard: kb } } : {}), id);
const ciSave = (env, r) => putJ(env, 'ci:' + r.id, r, CI_TTL);
const ciWho = r => `${esc(r.user.first_name || 'Customer')}${r.user.username ? ' @' + esc(r.user.username) : ''} · <a href="tg://user?id=${r.user.id}">open chat</a> · <code>${r.user.id}</code>`;
const CI_STATE = { new: '🆕 waiting for your payment link', pay: '💳 waiting for them to pay', check: '🔎 check their payment', paid: '🛠 paid: make it and send it', done: '✅ delivered', no: '✖️ declined' };
const ciFile = m => (m.photo && m.photo.length) ? { f: m.photo[m.photo.length - 1].file_id, k: 'photo' } : (m.document && /^image\//.test(m.document.mime_type || '')) ? { f: m.document.file_id, k: 'document' } : null;
async function ciAll(env) { const L = await env.ORDERS.list({ prefix: 'ci:' }), names = L.keys.map(k => k.name).slice(-300), out = [];
  if (env.ORDERS.getMany) { const m = await env.ORDERS.getMany(names); for (const k of names) { const v = m.get(k); if (v) out.push(JSON.parse(v)); } } else for (const k of names.slice(-25)) { const r = await getJ(env, k); if (r) out.push(r); }
  return out.sort((a, b) => b.created - a.created); }
async function ciImgs(env, id) { const L = await env.ORDERS.list({ prefix: `ciimg:${id}:` }), out = []; for (const k of L.keys.map(k => k.name).sort((a, b) => Number(a.split(':')[2]) - Number(b.split(':')[2])).slice(0, IMG_MAX)) { const f = await getJ(env, k); if (f) out.push(f); } return out; }
async function ciMenu(env, chat) { const c = await ciConf(env); return c.off || env.CUSTOM_IMAGE === '0' ? [] : [[{ text: await ciB(env, chat, 'menu_button'), callback_data: 'ci:start' }]]; }
async function ciStart(env, chat, from) {
  if (!(await ciMenu(env, chat)).length) return ciSay(env, chat, 'closed');
  await onStart(env, from, '');
  const open = (await ciAll(env)).filter(r => String(r.chat) === String(chat) && !['done', 'no'].includes(r.status)).length;
  if (open >= IMG_OPEN && !isOwner(env, from.id)) return ciSay(env, chat, 'too_many', { n: open });
  return ciSay(env, chat, 'rules', {}, [[{ text: await ciB(env, chat, 'agree_button'), callback_data: 'ci:ok' }]]);
}
async function ciCheck(env, chat, d, edit) {   // edit: more images of the same album arrived, only the number changes
  const n = (await ciImgs(env, d.id)).length;
  const kb = [[{ text: await ciB(env, chat, 'send_button'), callback_data: 'ci:send' }], [{ text: await ciB(env, chat, 'cancel_button'), callback_data: 'ci:x' }]];
  if (edit) return ciRaw(env, 'editMessageText', { chat_id: chat, message_id: edit, text: await ciT(env, chat, 'check', { n, desc: esc(d.desc) }), parse_mode: 'HTML', reply_markup: { inline_keyboard: kb } });
  return ciSay(env, chat, 'check', { n, desc: esc(d.desc) }, kb);
}
const ciStep = (env, chat, d) => putJ(env, 'cidraft:' + chat, d, 3 * 86400);
async function ciShot(env, r, file) {   // their payment screenshot, to you
  r.status = 'check'; r.shotAt = Date.now(); await ciSave(env, r); await env.ORDERS.delete('cidraft:' + r.chat);
  await ciOwner(env, file.k === 'photo' ? 'sendPhoto' : 'sendDocument', { [file.k]: file.f, parse_mode: 'HTML', caption: `🔎 <b>#${r.id}: payment screenshot</b>\n${ciWho(r)}${r.note ? '\n💬 ' + esc(r.note) : ''}\n\n⚠️ Screenshots can be faked: check that the money really arrived first.`, reply_markup: { inline_keyboard: [[{ text: '✅ Accept payment', callback_data: 'ci:a:' + r.id }, { text: '❌ Not received', callback_data: 'ci:r:' + r.id }]] } }, r.id);
  return ciSay(env, r.chat, 'checking', { id: r.id }, null, r.id);
}
async function ciPaid(env, r) {   // accepted (or paid in Stars)
  r.status = 'paid'; r.paidAt = Date.now(); await ciSave(env, r);
  await ciSay(env, r.chat, 'accepted', { id: r.id }, null, r.id);
  if (!r.user.username && !r.contact) { await ciStep(env, r.chat, { id: r.id, step: 'contact' }); await ciSay(env, r.chat, 'ask_contact', { id: r.id }, null, r.id); }
  return ciTell(env, r.id, `🛠 <b>#${r.id} is paid.</b> Make it and send it to them yourself:\n${ciWho(r)}${r.user.username ? '' : '\n(no @username: I asked them where to send it)'}\n\n✍️ ${esc(r.desc)}`, [[{ text: '📦 I delivered it', callback_data: 'ci:d:' + r.id }]]);
}
async function ciButton(env, q) {
  const [, a, id] = q.data.split(':'), chat = q.message.chat.id, own = isOwner(env, q.from.id), bare = () => TG(env, 'editMessageReplyMarkup', { chat_id: chat, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } });
  if (a === 'start') return ciStart(env, chat, q.from);
  if (a === 'ok') { if (!(await ciMenu(env, chat)).length) return ciSay(env, chat, 'closed'); await bare(); await ciStep(env, chat, { id: newId(), step: 'image' }); return ciSay(env, chat, 'ask_image', { n: IMG_MAX }, [[{ text: await ciB(env, chat, 'cancel_button'), callback_data: 'ci:x' }]]); }
  if (a === 'x') { await env.ORDERS.delete('cidraft:' + chat); await bare(); return ciSay(env, chat, 'cancelled'); }
  if (a === 'send') {
    const d = await getJ(env, 'cidraft:' + chat); await bare(); if (!d || !d.desc || d.step !== 'desc') return ciSay(env, chat, 'gone');
    await env.ORDERS.delete('cidraft:' + chat);
    const f = q.from, r = { id: d.id, chat, user: { id: f.id, first_name: f.first_name || '', username: f.username || '' }, imgs: await ciImgs(env, d.id), desc: d.desc, status: 'new', created: Date.now() }; await ciSave(env, r);
    await ciSay(env, chat, 'sent', { id: r.id }, null, r.id);
    for (const [i, x] of r.imgs.entries()) await ciOwner(env, x.k === 'photo' ? 'sendPhoto' : 'sendDocument', { [x.k]: x.f, caption: `🎨 #${r.id} · image ${i + 1} of ${r.imgs.length}` }, r.id);
    return ciTell(env, r.id, `🎨 <b>Custom image #${r.id}</b>\n${ciWho(r)}\n\n✍️ ${esc(r.desc)}\n\n<b>Reply to this message</b> with:\n• your payment link (you can add the price: <i>$20 https://…</i>)\n• or <i>500 stars</i> to charge Telegram Stars\n• or any text, to write to them`, [[{ text: '✖ Decline', callback_data: 'ci:n:' + r.id }, { text: '🚫 Decline + block', callback_data: 'ci:b:' + r.id }]]);
  }
  if (a === 'p' || a === 'q') {   // customer: I paid / answer
    const r = await getJ(env, 'ci:' + id); if (!r || String(r.chat) !== String(chat) || (a === 'p' && !['pay', 'check'].includes(r.status))) return ciSay(env, chat, 'gone');
    await ciStep(env, chat, { id, step: a === 'p' ? 'shot' : 'answer' }); return ciSay(env, chat, a === 'p' ? 'ask_screenshot' : 'ask_answer', { id }, null, id);
  }
  if (!own) return;
  if (a === 't') return ciTexts(env, q, id, q.data.split(':')[3]);
  const r = await getJ(env, 'ci:' + id); if (!r) return ciTell(env, null, 'That request no longer exists.');
  const was = r.status, late = () => ciTell(env, id, `#${id}: ${CI_STATE[r.status]}.`);
  if (a === 'a') { if (was !== 'check') return late(); await bare(); return ciPaid(env, r); }
  if (a === 'r') { if (was !== 'check') return late(); await bare(); r.status = 'pay'; await ciSave(env, r); await ciStep(env, r.chat, { id, step: 'shot' }); await ciSay(env, r.chat, 'not_received', { id }, null, id); return ciTell(env, id, `❌ #${id}: I told them the payment wasn't found and asked for a clearer screenshot. Reply here to write to them.`); }
  if (a === 'n' || a === 'b') {
    if (!['new', 'pay'].includes(was)) return late(); await bare(); r.status = 'no'; await ciSave(env, r); await env.ORDERS.delete('cidraft:' + r.chat); await ciSay(env, r.chat, 'declined', { id });
    if (a === 'b' && !isOwner(env, r.user.id)) await env.ORDERS.put('block:' + r.user.id, JSON.stringify({ name: r.user.first_name + (r.user.username ? ' @' + r.user.username : ''), at: Date.now() }));
    return ciTell(env, id, `✖️ #${id} declined${a === 'b' ? ` and ${esc(r.user.first_name)} blocked (/unblock ${r.user.id} undoes it)` : ''}.`);
  }
  if (a === 'd') { if (was !== 'paid') return late(); await bare(); r.status = 'done'; r.doneAt = Date.now(); await ciSave(env, r); await ciSay(env, r.chat, 'delivered', { id }); return ciTell(env, id, `✅ #${id} done. I told them to check their messages.`); }
}
const CI_LINK = /(?:https?:\/\/|www\.)[^\s<>"]+|(?:[a-z0-9-]+\.)+(?:com|me|net|org|io|app|link|co|shop|store|page|mx|gg|to|cash)(?:\/[^\s<>"]*)?/i;
async function ciOwnerReply(env, m, id, t) {   // you replied to one of a request's messages
  const r = await getJ(env, 'ci:' + id), here = Object.assign({ chat_id: m.chat.id, reply_to_message_id: m.message_id, parse_mode: 'HTML' }, m.message_thread_id ? { message_thread_id: m.message_thread_id } : {}), back = x => TG(env, 'sendMessage', Object.assign({ text: x }, here));
  if (!r) { await back('That request is no longer kept (60 days).'); return true; }
  const st = t.match(/^(\d{1,6})\s*(⭐️?|stars?)$/i), ln = !st && t.match(CI_LINK), open = ['new', 'pay'].includes(r.status);
  if ((st || ln) && !open) { await back(`#${id} is already ${CI_STATE[r.status]}, so I didn't send a payment.`); return true; }
  let s;
  if (st) {
    r.stars = Number(st[1]); r.status = 'pay'; r.link = ''; r.note = r.stars + '⭐'; await ciSave(env, r);
    s = await ciRaw(env, 'sendInvoice', { chat_id: r.chat, title: (await ciB(env, r.chat, 'menu_button')).slice(0, 32), description: (r.desc || '#' + id).slice(0, 250), payload: 'i:' + id, currency: 'XTR', prices: [{ label: '#' + id, amount: r.stars }] });
  } else if (ln) {
    const url = /^https?:/i.test(ln[0]) ? ln[0] : 'https://' + ln[0]; r.link = url; r.stars = 0; r.note = t.replace(ln[0], '').trim().slice(0, 500); r.status = 'pay'; await ciSave(env, r); await env.ORDERS.put('cipay:' + r.chat, id, { expirationTtl: CI_TTL });
    s = await ciSay(env, r.chat, 'payment', { id, note: esc(r.note) }, [[{ text: await ciB(env, r.chat, 'pay_button'), url }], [{ text: await ciB(env, r.chat, 'paid_button'), callback_data: 'ci:p:' + id }], [{ text: await ciB(env, r.chat, 'answer_button'), callback_data: 'ci:q:' + id }]], id);
  } else {
    const kb = [[{ text: await ciB(env, r.chat, 'answer_button'), callback_data: 'ci:q:' + id }]];
    if (t) s = await ciSay(env, r.chat, 'message', { id, text: ciHtml(m) }, kb, id);
    else { s = await ciRaw(env, 'copyMessage', { chat_id: r.chat, from_chat_id: m.chat.id, message_id: m.message_id, reply_markup: { inline_keyboard: kb } }); if (s.ok) await env.ORDERS.put(`cimsg:${r.chat}:${s.result.message_id}`, 'c:' + id, { expirationTtl: CI_TTL }); }
  }
  if (!s || !s.ok) { await back('⚠️ It did not reach them: ' + esc((s && s.description) || 'unknown error')); return true; }
  await back(st ? `⭐ #${id}: sent a ${r.stars}⭐ invoice. When they pay it is accepted by itself.` : ln ? `💳 #${id}: payment link sent${r.note ? ` with “${esc(r.note)}”` : ''}. Next: their screenshot, here.` : `💬 #${id}: sent.`);
  return true;
}
// returns true when the message belonged to a custom image
async function ciMessage(env, m, chat, from, t) {
  const own = isOwner(env, from.id), R = m.reply_to_message && !m.reply_to_message.forum_topic_created ? m.reply_to_message : null, cmd = t.split(/[\s@]/)[0].toLowerCase();
  if (own && cmd === '/images') { await ciList(env, m, t); return true; }
  if (own && cmd === '/imagetexts') { await ciTexts(env, { message: { chat: m.chat, message_thread_id: m.message_thread_id } }); return true; }
  if (own) {
    const e = await getJ(env, 'ciedit');
    if (e && String(e.chat) === String(chat) && (e.thread || 0) === (m.message_thread_id || 0) && t) {
      await env.ORDERS.delete('ciedit'); if (!t.startsWith('/')) { await ciSetText(env, m, e); return true; }
    }
  }
  if (R && !t.startsWith('/')) {
    const v = await env.ORDERS.get(`cimsg:${chat}:${R.message_id}`);
    if (v && v[0] === 'o' && own) return ciOwnerReply(env, m, v.slice(2), t || (m.caption || '').trim());
    if (v && v[0] === 'c' && m.chat.type === 'private' && t) { const dd = await getJ(env, 'cidraft:' + chat); if (!dd) { await ciFrom(env, m, v.slice(2), t); return true; } }
  }
  if (m.chat.type !== 'private') return false;
  if (cmd === '/image') { await ciStart(env, chat, from); return true; }
  if (t.startsWith('/')) { if (['/start', '/order', '/custom', '/cancel'].includes(cmd)) await env.ORDERS.delete('cidraft:' + chat); return false; }
  const f = ciFile(m), d = await getJ(env, 'cidraft:' + chat);
  if (!d) {   // a picture out of nowhere while a payment is open and no video order is being made: their screenshot
    if (!f || own || await env.ORDERS.get('draft:' + chat)) return false;
    const w = await env.ORDERS.get('cipay:' + chat), r = w && await getJ(env, 'ci:' + w); if (!r || r.status !== 'pay' || !r.link) return false;
    await ciShot(env, r, f); return true;
  }
  if (d.step === 'image' || d.step === 'desc') {
    if (f) {
      if ((await ciImgs(env, d.id)).length < IMG_MAX) await putJ(env, `ciimg:${d.id}:${m.message_id}`, f, 3 * 86400);
      const c = (m.caption || '').trim(), first = d.step === 'image'; if (c && !d.desc) d.desc = c.slice(0, 1500);
      if (first || c) { d.step = 'desc'; await ciStep(env, chat, d); }
      if (d.desc) { if (!m.media_group_id || c) { const k = await ciCheck(env, chat, d); if (k.ok) { d.mid = k.result.message_id; await ciStep(env, chat, d); } } else if (d.mid) await ciCheck(env, chat, d, d.mid); } else if (first) await ciSay(env, chat, 'ask_description');
      return true;
    }
    if (d.step === 'image' || !t) { await ciSay(env, chat, d.step === 'image' ? 'need_image' : 'ask_description'); return true; }
    d.desc = t.slice(0, 1500); await ciStep(env, chat, d); await ciCheck(env, chat, d); return true;
  }
  if (d.step === 'shot') {
    if (!f) { if (t) await ciFrom(env, m, d.id, t, true); await ciSay(env, chat, 'need_image'); return true; }
    const r = await getJ(env, 'ci:' + d.id); if (!r || !['pay', 'check'].includes(r.status)) { await env.ORDERS.delete('cidraft:' + chat); await ciSay(env, chat, 'gone'); return true; }
    await ciShot(env, r, f); return true;
  }
  if (d.step === 'contact' || d.step === 'answer') {
    if (!t && !(f && d.step === 'answer')) return false;
    await env.ORDERS.delete('cidraft:' + chat);
    if (d.step === 'contact') { const r = await getJ(env, 'ci:' + d.id); if (r) { r.contact = t.slice(0, 300); await ciSave(env, r); await ciTell(env, d.id, `📬 #${d.id}: send it to → <b>${esc(r.contact)}</b>`); } await ciSay(env, chat, 'contact_ok'); return true; }
    await ciFrom(env, m, d.id, t); return true;
  }
  return false;
}
async function ciFrom(env, m, id, t, quiet) {   // a customer's words about a request, to you
  const r = await getJ(env, 'ci:' + id); if (!r) return ciSay(env, m.chat.id, 'gone');
  const f = ciFile(m); if (f) await ciOwner(env, f.k === 'photo' ? 'sendPhoto' : 'sendDocument', { [f.k]: f.f, caption: `💬 #${id}` + (m.caption ? ': ' + m.caption.slice(0, 900) : '') }, id);
  else await ciTell(env, id, `💬 <b>#${id}</b> ${esc(r.user.first_name)}: ${esc(t.slice(0, 3000))}\n<i>Reply to answer.</i>`);
  if (!quiet) return ciSay(env, m.chat.id, 'answer_ok');
}
async function ciStars(env, m) {   // paid in Stars: nothing to check by hand
  const sp = m.successful_payment, r = await getJ(env, 'ci:' + sp.invoice_payload.slice(2)); if (!r) return say(env, m.chat.id, 'Payment received, but we could not find the order. Write in this chat with this code: ' + esc(sp.telegram_payment_charge_id));
  r.charge = sp.telegram_payment_charge_id; r.paidStars = sp.total_amount; return ciPaid(env, r);
}
async function ciList(env, m, t) {
  const wh = m.message_thread_id ? { message_thread_id: m.message_thread_id } : {}, sw = (t.split(/\s+/)[1] || '').toLowerCase();
  if (sw === 'on' || sw === 'off') { const c = await ciConf(env, true); if (sw === 'off') c.off = 1; else delete c.off; await putJ(env, 'imgtexts', c); CIC = { at: Date.now(), v: c }; return say(env, m.chat.id, sw === 'off' ? '🎨 Custom images are <b>off</b>: the button is gone and no new requests come in. Open ones continue. /images on brings it back.' : '🎨 Custom images are <b>on</b>.', wh); }
  const L = (await ciAll(env)).filter(r => !['done', 'no'].includes(r.status)).slice(0, 20);
  await say(env, m.chat.id, `🎨 <b>Open custom images: ${L.length}</b>\n/images off stops new ones · /imagetexts changes the texts`, wh);
  for (const r of L) {
    const kb = r.status === 'check' ? [[{ text: '✅ Accept payment', callback_data: 'ci:a:' + r.id }, { text: '❌ Not received', callback_data: 'ci:r:' + r.id }]] : r.status === 'paid' ? [[{ text: '📦 I delivered it', callback_data: 'ci:d:' + r.id }]] : [[{ text: '✖ Decline', callback_data: 'ci:n:' + r.id }]];
    const x = await TG(env, 'sendMessage', Object.assign({ chat_id: m.chat.id, parse_mode: 'HTML', disable_web_page_preview: true, text: `<b>#${r.id}</b> ${CI_STATE[r.status]}\n${ciWho(r)}${r.contact ? '\n📬 ' + esc(r.contact) : ''}\n✍️ ${esc(r.desc.slice(0, 300))}`, reply_markup: { inline_keyboard: kb } }, wh));
    if (x.ok) await env.ORDERS.put(`cimsg:${m.chat.id}:${x.result.message_id}`, 'o:' + r.id, { expirationTtl: CI_TTL });
  }
}
// ---- changing the texts from Telegram ----
const CI_LN = { en: '🇬🇧 English', es: '🇪🇸 Español', ru: '🇷🇺 Русский', pt: '🇧🇷 Português' };
function ciHtml(m) {   // what you typed, with its bold / italic / links kept
  const s = m.text || '', E = (m.entities || []).map(e => { const g = { bold: ['<b>', '</b>'], italic: ['<i>', '</i>'], underline: ['<u>', '</u>'], strikethrough: ['<s>', '</s>'], code: ['<code>', '</code>'], spoiler: ['<tg-spoiler>', '</tg-spoiler>'], text_link: [`<a href="${esc(e.url || '').replace(/"/g, '&quot;')}">`, '</a>'] }[e.type]; return g && { a: e.offset, b: e.offset + e.length, g }; }).filter(Boolean);
  let out = ''; const stack = [];
  for (let i = 0; i <= s.length; i++) {
    while (stack.length && stack[stack.length - 1].b <= i) out += stack.pop().g[1];
    for (const e of E.filter(e => e.a === i).sort((x, y) => y.b - x.b)) { if (stack.length && stack[stack.length - 1].b < e.b) e.b = stack[stack.length - 1].b; out += e.g[0]; stack.push(e); }
    if (i < s.length) out += esc(s[i]);
  }
  return out.trim();
}
async function ciTexts(env, q, key, what) {   // the list · one text · edit it · put it back
  const wh = Object.assign({ chat_id: q.message.chat.id }, q.message.message_thread_id ? { message_thread_id: q.message.message_thread_id } : {}), send = (text, kb) => TG(env, 'sendMessage', Object.assign({ text, parse_mode: 'HTML', disable_web_page_preview: true, reply_markup: { inline_keyboard: kb } }, wh)), conf = await ciConf(env, true), T = IMG_TEXTS[key];
  if (!T) return send('✏️ <b>Custom image texts</b>\nIn the order customers see them. ✏️ = you changed it. Tap one:', Object.keys(IMG_TEXTS).map(k => [{ text: (conf[k] ? '✏️ ' : '') + IMG_TEXTS[k].about, callback_data: 'ci:t:' + k }]));
  if (what === 'reset') { delete conf[key]; await putJ(env, 'imgtexts', conf); CIC = { at: Date.now(), v: conf }; return send(`↩️ “${esc(T.about)}” is back to the original in every language.`, [[{ text: '⬅ All texts', callback_data: 'ci:t:list' }]]); }
  if (what) {
    await putJ(env, 'ciedit', { key, lang: what, chat: q.message.chat.id, thread: q.message.message_thread_id || 0 }, 3600);
    const v = [...new Set(T.en.match(/\{\w+\}/g) || [])];
    return send(`✏️ Send me the new text for <b>${esc(T.about)}</b> (${what === 'all' ? 'the same text for every language' : CI_LN[what]}).${/_button$/.test(key) ? '\nIt\'s a button: keep it short.' : '\nBold, italic and links are kept.'}${v.length ? `\nFilled in by the bot: <code>${v.join('</code> <code>')}</code>` : ''}\n\n/cancel to leave it as it is.`, []);
  }
  let out = `<b>${esc(T.about)}</b>`; for (const l of Object.keys(CI_LN)) out += `\n\n${CI_LN[l]}${conf[key] && conf[key][l] ? ' ✏️' : ''}\n${ciPick(conf, key, l)}`;
  return send(out.slice(0, 4000), [Object.keys(CI_LN).slice(0, 2), Object.keys(CI_LN).slice(2)].map(r => r.map(l => ({ text: '✏️ ' + CI_LN[l], callback_data: `ci:t:${key}:${l}` }))).concat([[{ text: '✏️ Same text for all', callback_data: `ci:t:${key}:all` }], conf[key] ? [{ text: '↩️ Original', callback_data: `ci:t:${key}:reset` }, { text: '⬅ All texts', callback_data: 'ci:t:list' }] : [{ text: '⬅ All texts', callback_data: 'ci:t:list' }]]));
}
async function ciSetText(env, m, e) {
  const wh = Object.assign({ chat_id: m.chat.id }, m.message_thread_id ? { message_thread_id: m.message_thread_id } : {}), btn = /_button$/.test(e.key), v = btn ? (m.text || '').trim().slice(0, 60) : ciHtml(m).slice(0, 3000), conf = await ciConf(env, true);
  const r = await TG(env, 'sendMessage', Object.assign({ text: ciFill(btn ? esc(v) : v, { id: 'abc123', n: 1, desc: '(their description)', note: '(your note)', text: '(your message)' }), parse_mode: 'HTML', disable_web_page_preview: true }, wh));   // exactly what they'll see
  if (!r.ok) return TG(env, 'sendMessage', Object.assign({ text: '⚠️ Telegram refused that text, so nothing changed: ' + (r.description || '') }, wh));
  conf[e.key] = conf[e.key] || {}; for (const l of e.lang === 'all' ? Object.keys(CI_LN) : [e.lang]) conf[e.key][l] = v;
  await putJ(env, 'imgtexts', conf); CIC = { at: Date.now(), v: conf };
  return TG(env, 'sendMessage', Object.assign({ text: `✅ Saved (${e.lang === 'all' ? 'every language' : CI_LN[e.lang]}). That's how it looks ☝️ Customers get it within a minute.`, reply_markup: { inline_keyboard: [[{ text: '⬅ All texts', callback_data: 'ci:t:list' }, { text: '✏️ This one again', callback_data: 'ci:t:' + e.key }]] } }, wh));
}

async function onUpdate(env, u) {
  if (u.my_chat_member) return onBlock(env, u.my_chat_member);
  if (u.channel_post) {   // post /id in a channel where the bot is admin: it tells you the channel's ID (for SHOWCASE_NSFW) and removes the post
    const cp = u.channel_post;
    if ((cp.text || '').trim().split('@')[0] === '/id') { await say(env, env.OWNER_ID, `🆔 <b>${esc(cp.chat.title || 'Channel')}</b>: <code>${cp.chat.id}</code>\nPaste it into SHOWCASE_SFW or SHOWCASE_NSFW in Cloudflare.`); try { await TG(env, 'deleteMessage', { chat_id: cp.chat.id, message_id: cp.message_id }); } catch (e) {} }
    return;
  }
  { const fr = (u.message && u.message.chat && u.message.chat.type === 'private' && u.message.from) || (u.callback_query && u.callback_query.from) || (u.pre_checkout_query && u.pre_checkout_query.from); if (fr) await noteLang(env, fr); }
  if (u.pre_checkout_query) { // Stars payment: confirm the order still exists and the amount is right
    const pq = u.pre_checkout_query, blocked = await env.ORDERS.get('block:' + pq.from.id);
    if (pq.invoice_payload.startsWith('c:')) {
      const o = await getJ(env, 'order:' + pq.invoice_payload.slice(2));
      const ok = !blocked && o && o.status === 'quote' && o.quote === pq.total_amount && String(o.user && o.user.id) === String(pq.from.id);
      return TG(env, 'answerPreCheckoutQuery', ok ? { pre_checkout_query_id: pq.id, ok: true } : { pre_checkout_query_id: pq.id, ok: false, error_message: 'This price is no longer valid. Ask for a new one by writing in this chat.' });
    }
    if (pq.invoice_payload.startsWith('i:')) { const r = await getJ(env, 'ci:' + pq.invoice_payload.slice(2)), ok = !blocked && r && r.status === 'pay' && r.stars === pq.total_amount && String(r.user.id) === String(pq.from.id); return TG(env, 'answerPreCheckoutQuery', ok ? { pre_checkout_query_id: pq.id, ok: true } : { pre_checkout_query_id: pq.id, ok: false, error_message: 'This price is no longer valid. Ask for a new one by writing in this chat.' }); }
    if (pq.invoice_payload.startsWith('x:')) { const [, x, st] = pq.invoice_payload.split(':').map(Number), ok = !blocked && levelsOn(env) && xpPacks(env).some(k => k[0] === x && k[1] === st) && st === pq.total_amount; return TG(env, 'answerPreCheckoutQuery', ok ? { pre_checkout_query_id: pq.id, ok: true } : { pre_checkout_query_id: pq.id, ok: false, error_message: 'That offer changed. Open /shop again.' }); }
    if (pq.invoice_payload.startsWith('u:')) {
      const o = await getJ(env, 'order:' + pq.invoice_payload.slice(2)), ok = !blocked && canUnlock(env, o) && unlockPrice(env, o) === pq.total_amount && String(o.user && o.user.id) === String(pq.from.id);
      return TG(env, 'answerPreCheckoutQuery', ok ? { pre_checkout_query_id: pq.id, ok: true } : { pre_checkout_query_id: pq.id, ok: false, error_message: 'This order expired. Send /order to start again.' });
    }
    const d = await getJ(env, 'draft:' + pq.from.id);
    return TG(env, 'answerPreCheckoutQuery', !blocked && d && d.id === pq.invoice_payload && pq.total_amount === totalFor(env, d) ? { pre_checkout_query_id: u.pre_checkout_query.id, ok: true } : { pre_checkout_query_id: u.pre_checkout_query.id, ok: false, error_message: 'This order expired. Send /order to start again.' });
  }
  if (u.callback_query) {
    const q = u.callback_query; await TG(env, 'answerCallbackQuery', { callback_query_id: q.id });
    if (q.data.startsWith('buyers:') && isOwner(env, q.from.id)) return buyersTap(env, q);
    if (q.data.startsWith('rv:')) return rvButton(env, q);
    if (q.data.startsWith('rvj:')) return rvJoin(env, q);
    if (q.data.startsWith('rvp:') && isOwner(env, q.from.id)) {   // next 10 photos/videos of a review
      const [, id, st] = q.data.split(':'), o = await getJ(env, 'order:' + id);
      try { await TG(env, 'editMessageReplyMarkup', { chat_id: q.message.chat.id, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } }); } catch (e) {}
      if (!o) return; return reviewPage(env, o, Number(st) || 0);
    }
    if (q.data.startsWith('why:')) {   // the one-question survey
      const why = q.data.slice(4), u = await getJ(env, 'user:' + q.from.id);
      if (u && !u.why) { u.why = why; await putJ(env, 'user:' + u.id, u); const L = { free: '🎮 the free ones are enough', price: '💰 too expensive', stars: '⭐ not sure how to pay', quality: '👎 didn\'t love the video', later: '⏳ maybe later' };
        try { await TG(env, 'sendMessage', { chat_id: env.OWNER_ID, text: `📝 Survey: ${esc(u.name || q.from.first_name || '')} <code>${u.id}</code>: ${L[why] || why}`, parse_mode: 'HTML', disable_notification: true }); } catch (e) {} }
      try { await TG(env, 'editMessageReplyMarkup', { chat_id: q.message.chat.id, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } }); } catch (e) {}
      const msg = why === 'price' ? `Thanks for telling us! Short videos start at <b>${fromPrice(env, u)}⭐</b>, and you can make free ones every day (/level).` : why === 'stars' ? STARS_HELP : why === 'quality' ? 'Thanks for being honest! Try another style, or send clips with more movement: it makes a big difference.' : why === 'free' ? 'Good to know, enjoy them! 🎮 /level shows how to get longer ones.' : 'No problem! Whenever you\'re ready, send /order.';
      return say(env, q.message.chat.id, msg, why === 'later' ? undefined : { reply_markup: { inline_keyboard: [[{ text: '🎬 Make my next video', callback_data: 'order' }]] } });
    }
    if (q.data.startsWith('ci:') && (isOwner(env, q.from.id) || !(await env.ORDERS.get('block:' + q.from.id)))) return ciButton(env, q);
    if (q.data === 'order' || q.data === 'custom') await env.ORDERS.delete('cidraft:' + q.message.chat.id);
    if (/^(tpls|tpl:|tplgo:|tplok:)/.test(q.data)) return tplTap(env, q);
    if (q.data === 'order') return startOrder(env, q.message.chat.id, q.from);
    if (/^[xardonNbBmzZyGwfj]:/.test(q.data) && isOwner(env, q.from.id)) return ownerButton(env, q);
    if (q.data.startsWith('sc:') && isOwner(env, q.from.id)) { const [, w, id] = q.data.split(':'); if (id === 'mine' && await env.ORDERS.get('mine:hold') === 'waiting') await env.ORDERS.put('mine:hold', 'drop', { expirationTtl: 300 }); return showcasePost(env, q, w, id); }
    if (q.data.startsWith('sh:')) { const [, mode, id] = q.data.split(':'); if (['name', 'anon', 'no'].includes(mode)) return shareAnswer(env, q, mode, id); return; }
    if (q.data.startsWith('stdel:') && isOwner(env, q.from.id)) {
      const st = await myStyles(env), n = Object.keys(st)[Number(q.data.slice(6))]; if (!n) return;
      delete st[n]; await putJ(env, 'styles', st);
      return TG(env, 'sendMessage', { chat_id: q.message.chat.id, text: `🗑 Deleted the style "${n}".` });
    }
    if (/^mine:redo(:|$)/.test(q.data) && isOwner(env, q.from.id)) {
      const wh = Object.assign({ chat_id: q.message.chat.id }, q.message.message_thread_id ? { message_thread_id: q.message.message_thread_id } : {});
      const f = q.data.length > 10 || q.message.video || q.message.document ? await findMine(env, q.data.slice(10), q.message) : { e: await getJ(env, 'mine:last') };
      if (f.e) return redoMineEdit(env, f.e, wh);
      return TG(env, 'sendMessage', Object.assign({ text: f.old ? "That video was made before I kept each edit separately, so I can't bring back its files. Your latest edit: send /redo." : 'Nothing to redo: that edit is no longer kept.' }, wh));
    }
    if (q.data.startsWith('sm:') && isOwner(env, q.from.id)) return showTap(env, q);
    if (q.data.startsWith('au:') && isOwner(env, q.from.id)) return auTap(env, q);   // → APPROVED USERS
    if (q.data.startsWith('ms:') && isOwner(env, q.from.id)) return songTap(env, q, Object.assign({ chat_id: q.message.chat.id }, q.message.message_thread_id ? { message_thread_id: q.message.message_thread_id } : {}));
    if (q.data.startsWith('hd:k:') && isOwner(env, q.from.id)) return hdCmd(env, { reply_to_message: Object.assign({}, q.message, { reply_markup: { inline_keyboard: [[{ callback_data: q.data.slice(5) }]] } }) }, Object.assign({ chat_id: q.message.chat.id }, q.message.message_thread_id ? { message_thread_id: q.message.message_thread_id } : {}), true);
    if (q.data.startsWith('minesong:') && isOwner(env, q.from.id)) {   // that video is the song, not a clip
      const uid = q.data.slice(9), b = await getJ(env, 'mine'), ix = b ? b.clips.findIndex(c => c.uid === uid) : -1;
      if (ix < 0) return TG(env, 'editMessageText', { chat_id: q.message.chat.id, message_id: q.message.message_id, text: 'That edit is gone (already made or cleared).' });
      const c = b.clips.splice(ix, 1)[0]; b.song = { file_id: c.file_id, name: c.name || 'song.mp4', video: true, dur: 0 }; await putJ(env, 'mine', b, 7 * 86400);
      return TG(env, 'editMessageText', { chat_id: q.message.chat.id, message_id: q.message.message_id, parse_mode: 'HTML', text: `🎵 Song set: that video's sound.${b.clips.length ? ` ${b.clips.length} clip${b.clips.length === 1 ? '' : 's'} so far.` : ''}\n\nNow send your photos and videos; when all have a 👍, send /done.` });
    }
    if (q.data === 'mine:help' && isOwner(env, q.from.id)) return mineHelp(env, q);
    if (q.data === 'mine:clear' && isOwner(env, q.from.id)) { await env.ORDERS.delete('mine'); return TG(env, 'editMessageText', { chat_id: q.message.chat.id, message_id: q.message.message_id, text: '🗑 Cleared. Step 1: send the song 🎵 to start another edit.' }); }
    if (await env.ORDERS.get('block:' + q.from.id)) return;
    if (q.data === 'custom') return startOrder(env, q.message.chat.id, q.from, true);
    if (/^hd:[yn]:/.test(q.data) && isOwner(env, q.from.id)) {
      const id = q.data.slice(5), o = await getJ(env, 'order:' + id);
      const edit = t => TG(env, 'editMessageText', { chat_id: q.message.chat.id, message_id: q.message.message_id, text: t, parse_mode: 'HTML' });
      if (!o) return edit('That order no longer exists.');
      if (q.data[3] === 'n') { o.hdState = 'no'; await saveOrder(env, o); await hdList(env, 'hdq', id, false); await hdList(env, 'hdno', id, true); return edit(`#${id}: no HD link. The Station deletes its copy.`); }
      if (o.hdState === 'uploaded' || o.hdSent) return edit(`#${id}: the HD link was already sent.`);
      o.hdState = 'go'; o.hdTries = 0; await saveOrder(env, o); await hdList(env, 'hdq', id, true);
      return edit(`⬆️ #${id}: the Station uploads the HD copy next (keep it running), then the customer gets the link.`);
    }
    if (q.data.startsWith('lang:') && LANGS[q.data.slice(5)]) {   // picked a language: save it and show the welcome again in it
      const l = q.data.slice(5), uu = await userRec(env, q.from); uu.lang = l; await saveUser(env, uu); LANGC.set(String(q.from.id), { l, at: Date.now(), picked: true });
      try { await TG(env, 'deleteMessage', { chat_id: q.message.chat.id, message_id: q.message.message_id }); } catch (e) {}
      await say(env, q.message.chat.id, '✅ Language: English');
      return onUpdate(env, { message: { message_id: 0, chat: { id: q.message.chat.id, type: 'private' }, from: q.from, text: '/start' } });
    }
    if (q.data.startsWith('ba:') && isOwner(env, q.from.id)) {   // before/after promo: the Station makes it next
      const id = q.data.slice(3), wh = Object.assign({ chat_id: q.message.chat.id }, q.message.message_thread_id ? { message_thread_id: q.message.message_thread_id } : {});
      const ok = id === 'mine' ? await getJ(env, 'mine:last') : await getJ(env, 'order:' + id);
      if (!ok) return TG(env, 'sendMessage', Object.assign({ text: id === 'mine' ? 'Your last edit is no longer kept (7 days).' : 'That order no longer exists.' }, wh));
      await putJ(env, 'promo:where:' + id, wh, 86400); await hdList(env, 'promoq', id, true);
      if (id === 'mine' && await env.ORDERS.get('mine:hold') === 'waiting') await env.ORDERS.put('mine:hold', 'ba', { expirationTtl: 300 });
      return TG(env, 'sendMessage', Object.assign({ text: `🎞 The Station makes a before/after for ${id === 'mine' ? 'your edit' : '#' + id} next (keep it open). About 15 s: your raw clips, then the edit.` }, wh));
    }
    if (q.data.startsWith('tinv:') && isOwner(env, q.from.id)) { try { await TG(env, 'editMessageReplyMarkup', { chat_id: q.message.chat.id, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } }); } catch (e) {} return testInviteVideo(env, q.message.chat.id, null, q.data.slice(5)); }
    if (q.data.startsWith('early:') && isOwner(env, q.from.id)) { const [, n, c] = q.data.split(':'); try { await TG(env, 'editMessageReplyMarkup', { chat_id: q.message.chat.id, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } }); } catch (e) {} return showEarly(env, q.message.chat.id, q.message.message_thread_id ? { message_thread_id: q.message.message_thread_id } : null, Number(n), Number(c), true); }
    if (q.data === 'payinv:go' && isOwner(env, q.from.id)) { try { await TG(env, 'editMessageReplyMarkup', { chat_id: q.message.chat.id, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } }); } catch (e) {} return payInvites(env, q.message.chat.id, q.message.message_thread_id ? { message_thread_id: q.message.message_thread_id } : null, true); }
    if (q.data.startsWith('hv:')) {   // /helpers: an order from someone new. You check its files, then any PC can make it
      if (!isOwner(env, q.from.id)) return; const o = await getJ(env, 'order:' + q.data.slice(3)); if (!o) return;
      if (o.status === 'queued' && o.unseen) { o.status = 'review'; o.held = true; delete o.unseen; delete o.night; o.btnAt = Date.now(); await saveOrder(env, o); }   // held: night mode leaves it with you
      return onUpdate(env, { callback_query: Object.assign({}, q, { data: 'w:' + o.id }) });
    }
    if (q.data === 'night:off') return isOwner(env, q.from.id) ? nightCmd(env, q.message.chat.id, 'off', q.message.message_thread_id ? { message_thread_id: q.message.message_thread_id } : {}) : undefined;
    if (q.data.startsWith('gx:')) return isOwner(env, q.from.id) ? goneTap(env, q) : undefined;
    if (q.data.startsWith('mg:') && isOwner(env, q.from.id)) {
      const b = await getJ(env, 'mine'), W = Object.assign({ chat_id: q.message.chat.id }, q.message.message_thread_id ? { message_thread_id: q.message.message_thread_id } : {}); if (!b) return;
      if (q.data === 'mg:ok') return TG(env, 'sendMessage', Object.assign({ text: duoBoth(b.clips) ? '✅ Sorted. Now pick Babecock in your Station (⚡ Auto-generate), or open it in the editor.' : 'I need at least one 👩 and one 🍆.' }, W));
      if (await duoPick(env, q, b.clips, 'mg')) await putJ(env, 'mine', b, 7 * 86400); return;
    }
    if (q.data === 'langs') return say(env, q.message.chat.id, '🌐 Choose your language:', { reply_markup: langKb() });
    if (q.data === 'agree:o' || q.data === 'agree:c') {
      const u = await userRec(env, q.from); u.agreed = Date.now(); await saveUser(env, u);
      try { await TG(env, 'editMessageReplyMarkup', { chat_id: q.message.chat.id, message_id: q.message.message_id, reply_markup: { inline_keyboard: [[{ text: '✅ Agreed', callback_data: 'noop' }]] } }); } catch (e) {}
      { const hd = await getJ(env, 'draft:' + q.message.chat.id);
        if (hd && hd.held) { delete hd.held; hd.at = Date.now(); await putJ(env, 'draft:' + hd.chat, hd, 86400);
          if (hd.song) return askClips(env, hd); if ((hd.clips || []).length) return askSong(env, hd); } }
      return startOrder(env, q.message.chat.id, q.from, q.data === 'agree:c');
    }
    if (q.data.startsWith('unl:')) return askUnlock(env, q.message.chat.id, q.from, q.data.slice(4));
    if (q.data.startsWith('rem:')) return remix(env, q.message.chat.id, q.from, q.data.slice(4));
    if (q.data === 'hush') { const u = await getJ(env, 'user:' + q.from.id); if (u) { u.hush = Date.now(); await putJ(env, 'user:' + u.id, u); } return say(env, q.message.chat.id, '🔕 OK, no more reminders. /order whenever you want a video.'); }
    if (q.data.startsWith('ann:') && isOwner(env, q.from.id)) return annTap(env, q);
    if (q.data === 'hhpost' && isOwner(env, q.from.id)) return happyPost(env, q);
    if (q.data.startsWith('ask0:')) return ask0Answer(env, q);
    if (levelsOn(env) && q.data === 'daily') return lvDaily(env, q.message.chat.id, q.from);
    if (levelsOn(env) && q.data === 'level') return showLevel(env, q.message.chat.id, q.from);
    if (levelsOn(env) && q.data === 'shop') return showShop(env, q.message.chat.id, q.from);
    if (levelsOn(env) && q.data.startsWith('xp:')) { const [, x, st] = q.data.split(':').map(Number); return buyXp(env, q.message.chat.id, q.from, x, st); }
    if (q.data === 'daily' && creditsOn(env)) return claimDaily(env, q.message.chat.id, q.from);
    if (q.data === 'invite' && (creditsOn(env) || levelsOn(env))) return showInvite(env, q.message.chat.id, q.from);
    const cd = await getJ(env, 'draft:' + q.message.chat.id); if (!cd) return say(env, q.message.chat.id, 'That order expired. Send /order to start again.');
    if (cd.held) return say(env, cd.chat, 'Please accept the rules first (the button above).');
    if (q.data === 'done') return cd.step === 'song' && !cd.song ? askSong(env, cd) : afterClips(env, cd);
    if (q.data === 'clipsong' && cd.song && cd.song.video) {   // one video is enough: its sound is the song, its picture is the clip
      cd.clips = cd.clips || []; if (!cd.clips.some(c => c.file_id === cd.song.file_id)) cd.clips.push({ file_id: cd.song.file_id, uid: cd.song.uid, kind: 'video', name: cd.song.name || 'clip.mp4' });
      return afterClips(env, cd);
    }
    if (q.data === 'soundclip' && !cd.song) { const c = (cd.clips || []).find(x => x.kind === 'video' && x.as !== 'animation'); if (!c) return; cd.song = { file_id: c.file_id, uid: c.uid, name: c.name || 'video.mp4', video: true, dur: 0 }; return askClips(env, cd); }
    if (q.data === 'shelf' && !cd.song) { const L = (await getJ(env, 'songs')) || []; if (!L.length) return; return say(env, cd.chat, '🎶 Pick a song for your video:', { reply_markup: { inline_keyboard: L.slice(0, 20).map((x, i) => [{ text: '🎵 ' + x.name, callback_data: 'sg:' + i }]) } }); }
    if (q.data.startsWith('sg:') && !cd.song) { const x = ((await getJ(env, 'songs')) || [])[Number(q.data.slice(3))]; if (!x) return; cd.song = { file_id: x.file_id, name: x.name, video: false, dur: x.dur || 0, shelf: true }; return askClips(env, cd); }
    if (q.data === 'more' && !cd.custom && ['clips', 'quick', 'preset'].includes(cd.step)) {   // they want a long (paid) one: room for more files
      cd.big = true; cd.step = 'clips'; cd.at = Date.now(); await putJ(env, 'draft:' + cd.chat, cd, 86400);
      return say(env, cd.chat, `👍 You can send up to ${limitFor(env, cd)} files now (${cd.clips.length} saved). Videos longer than your free one are paid: ${per30(env)}⭐ for every 30 s.\nSend the ones that didn't fit, then tap <b>Done</b>.`, { reply_markup: { inline_keyboard: [[{ text: '✅ Done', callback_data: 'done' }]] } });
    }
    if (q.data.startsWith('cut:') && ['quick', 'length'].includes(cd.step)) {   // keep only what fits that length, then go on with the button they tapped before
      const go = q.data.slice(4); if (go === 'again') { cd.clips = []; delete cd.preset; return askClips(env, cd); } if (go === 'back') return askLength(env, cd);
      const n = await fitClips(env, cd, go, q.from.id); if (!n) return; if (cd.clips.length > n) { cd.clips = keepClips(cd, n); await putJ(env, 'draft:' + cd.chat, cd, 86400); }
      return onUpdate(env, { callback_query: Object.assign({}, q, { data: go }) });
    }
    if (cd.step === (q.data === 'quick:go' ? 'quick' : 'length') && (q.data === 'quick:go' || q.data.startsWith('l:'))) {   // more files than that length can show?
      const n = await fitClips(env, cd, q.data, q.from.id);
      if (n && cd.clips.length > n) return say(env, cd.chat, q.data === 'l:trial' || q.data === 'quick:go' && cd.trialCap ? `📁 Your free first video takes up to ${n} files, and you sent ${cd.clips.length}. What should we do?` : `📁 A ${cd._s} s video has room for about ${n} files, and you sent ${cd.clips.length}. What should we do?`, { reply_markup: { inline_keyboard: [[{ text: `✅ Use the first ${n}`, callback_data: 'cut:' + q.data }], [{ text: '📸 Send other files', callback_data: 'cut:again' }], [cd.step === 'quick' ? { text: '⏱ Pick a longer video', callback_data: 'quick:more' } : { text: '⏱ Pick a longer video', callback_data: 'cut:back' }]] } });
    }
    if (q.data === 'quick:more' && cd.step === 'quick') return askPreset(env, cd);
    if (q.data === 'quick:go' && cd.step === 'quick') {
      const u = await getJ(env, 'user:' + q.from.id), pk = await quickPick(env, u), dur = Math.floor(cd.song.dur || 0);
      cd.preset = pk.preset; cd.shape = pk.shape; cd.look = ''; cd.quick = true; cd.free = true;
      if (cd.trial && !(u && u.trialUsed)) { cd.trialUse = true; cd.seconds = dur ? Math.min(trialFor(env, u), dur) : trialFor(env, u); return checkout(env, cd); }
      if (levelsOn(env) && !(await happyFor(env, u))) { delete cd.free; return goLv(env, cd, u); }
      const h = await happyFor(env, u); if (!h) { delete cd.free; await say(env, cd.chat, '🎉 Happy hour just ended, or the spots ran out. Your files are saved: you can still make this video.'); return askPreset(env, cd); }
      cd.happyUse = h.id; cd.seconds = dur ? Math.min(HAPPY_SECS, dur) : HAPPY_SECS; return checkout(env, cd);
    }
    if (q.data === 'p:ob') { const sell = await obSell(env, cd); if (!premiumFor(cd) && !sell) return; cd.preset = PREMIUM; if (sell) { cd.prem = sell.pct || 0; cd.payOnly = true; if (sell.sample) await TG(env, sell.sampleDoc ? 'sendDocument' : 'sendVideo', { chat_id: cd.chat, [sell.sampleDoc ? 'document' : 'video']: sell.sample, caption: '💎 This is Obsidian' }); } return askShape(env, cd); }
    if (cd.payOnly && /^(l:(trial|lv|happy|f\d+)|quick:go)$/.test(q.data)) return;   // premium: paid videos (or a gift)
    if (q.data.startsWith('p:')) { delete cd.prem; delete cd.payOnly; const L = await allPresets(env), i = Number(q.data.slice(2)); const su = i < 0 && levelsOn(env) ? await getJ(env, 'user:' + q.from.id) : null, O = su && !cd.trial && !cd.tester ? L.filter(n => styleLv(env, L, n) <= lvOf(lvInit(su).xp)) : L.slice(); if (i < 0 && O.includes(DUO)) O.splice(O.indexOf(DUO), 1); cd.preset = i < 0 ? O[Math.floor(Math.random() * O.length)] : L[i]; if (!cd.preset) return; return isDuo(cd) ? askDuo(env, cd) : askShape(env, cd); }
    if (q.data.startsWith('duo:')) return duoTap(env, q, cd);
    if (q.data.startsWith('dg:') && isDuo(cd) && cd.step === 'duo') { if (q.data === 'dg:ok') return duoDone(env, cd); if (await duoPick(env, q, cd.clips, 'dg')) await putJ(env, 'draft:' + cd.chat, cd, 86400); return; }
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
      const dur = Math.floor(cd.song.dur || 0); cd.seconds = dur ? Math.min(trialFor(env, u), dur) : trialFor(env, u); cd.free = true; cd.trialUse = true; return checkout(env, cd);
    }
    if (q.data === 'l:g' && cd.step === 'length') { const u = await getJ(env, 'user:' + q.from.id), g = giftOf(u, cd); if (!g) return say(env, cd.chat, '🎁 That gift was already used.'); const dur = Math.floor(cd.song.dur || 0); cd.gift = { s: g.s }; cd.free = true; cd.priority = false; for (const k of ['trialUse', 'lvFree', 'happyUse', 'creditsUsed']) delete cd[k]; cd.seconds = dur ? Math.min(g.s, dur) : g.s; return checkout(env, cd); }
    if (q.data === 'l:style' && cd.step === 'length') return askPreset(env, cd);
    if (q.data === 'l:lv' && cd.step === 'length') return goLv(env, cd, await getJ(env, 'user:' + q.from.id));
    if (q.data === 'l:happy' && cd.step === 'length') { const h = await happyFor(env, await getJ(env, 'user:' + q.from.id)); if (!h) return say(env, cd.chat, '🎉 Happy hour just ended, or the spots ran out. Your files are saved: you can still make this video.'); const dur = Math.floor(cd.song.dur || 0); cd.happyUse = h.id; cd.free = true; cd.seconds = dur ? Math.min(HAPPY_SECS, dur) : HAPPY_SECS; return checkout(env, cd); }
    if (q.data.startsWith('l:f') && cd.step === 'length') { const n = Number(q.data.slice(3)), u = await getJ(env, 'user:' + q.from.id); if (!freeLens(env).includes(n)) return; if (!u || (u.credits || 0) < n) return say(env, cd.chat, `You need ${n} credits for a free ${n} s video.`); cd.seconds = n; cd.free = true; cd.creditsUsed = n; return checkout(env, cd); }
    if (q.data.startsWith('l:') && cd.step === 'length') { const sec = Number(q.data.slice(2)); if (!(sec >= 5 && sec <= (cd.own ? OWN_MAX : maxSecs(env)))) return; cd.bonus = cd.sb && !cd.own ? bonusSecs(sec, cd.sb, Math.floor(cd.song.dur || 0)) : 0; cd.seconds = sec + cd.bonus; return prio(env) ? askSpeed(env, cd) : checkout(env, cd); }
    if (q.data === 'rt:go' && cd.step === 'rate') { cd.rateOk = true; return checkout(env, cd); }
    if (q.data.startsWith('k:') && cd.step === 'speed') { cd.priority = q.data === 'k:1'; return checkout(env, cd); }
    return;
  }
  const m = u.message; if (!m || !m.chat) return;
  const chat = m.chat.id, from = m.from || {}, t = (m.text || '').trim();
  if (/^\/obsidian(\s|$)/.test(m.caption || '') && isOwner(env, from.id)) return obsidianCmd(env, m, chat, m.caption.trim(), m.message_thread_id ? { message_thread_id: m.message_thread_id } : {});   // the command as the caption of the video
  if (!isOwner(env, from.id) && await env.ORDERS.get('block:' + from.id)) { if (t === '/start' || t === '/order') return say(env, chat, 'Sorry, you can\'t place orders here.'); return; }
  if (!m.successful_payment && (m.chat.type === 'private' || isOwner(env, from.id)) && await ciMessage(env, m, chat, from, t)) return;   // 🎨 custom images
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
    if (cmd === '/msg') return msgCmd(env, m, t, m.message_thread_id ? { message_thread_id: m.message_thread_id } : {});
    if (cmd === '/gift' || cmd === '/code') return (cmd === '/gift' ? giftCmd : codeCmd)(env, chat, t, m.message_thread_id ? { message_thread_id: m.message_thread_id } : {});
    if (cmd === '/nomark') return noMarkCmd(env, chat, t, m.message_thread_id ? { message_thread_id: m.message_thread_id } : {}, toid);
    if (cmd === '/reopen') return reopenCmd(env, chat, t, m.message_thread_id ? { message_thread_id: m.message_thread_id } : {});
    if (cmd === '/fps') return fpsCmd(env, chat, t.split(/\s+/)[1], m.message_thread_id ? { message_thread_id: m.message_thread_id } : {});
    if (cmd === '/night') return nightCmd(env, chat, t.split(/\s+/)[1] || '', m.message_thread_id ? { message_thread_id: m.message_thread_id } : {});
    if (cmd === '/autosend') return autoCmd(env, chat, t, m.message_thread_id ? { message_thread_id: m.message_thread_id } : {});
    if (cmd === '/showmedia') return showCmd(env, chat, t, m.message_thread_id ? { message_thread_id: m.message_thread_id } : {});
    if (cmd === '/approved') return auCmd(env, chat, t, m.message_thread_id ? { message_thread_id: m.message_thread_id } : {});   // → APPROVED USERS
    if (cmd === '/hd') return hdCmd(env, m, Object.assign({ chat_id: chat }, m.message_thread_id ? { message_thread_id: m.message_thread_id } : {}));
    if (/^\/template(s|_off|_on|_price)?$/.test(cmd)) return templateCmd(env, m, chat, t, m.message_thread_id ? { message_thread_id: m.message_thread_id } : {});
    if (cmd === '/obsidian') return obsidianCmd(env, m, chat, t, m.message_thread_id ? { message_thread_id: m.message_thread_id } : {});
    if (cmd === '/buyers') return buyersCmd(env, chat, m.message_thread_id ? { message_thread_id: m.message_thread_id } : {});
    if (/^\/reviewer(s|_off)?$/.test(cmd)) return reviewersCmd(env, chat, t, m.message_thread_id ? { message_thread_id: m.message_thread_id } : {});
    if (cmd === '/helpers' || cmd === '/helper_paid' || (/^\/helper(_off)?$/.test(cmd) && t.split(/\s+/)[1])) return helpersCmd(env, chat, t, m.message_thread_id ? { message_thread_id: m.message_thread_id } : {});
    if (cmd === '/money') return showMoney(env, chat, t.split(/\s+/)[1] || '', m.message_thread_id ? { message_thread_id: m.message_thread_id } : {});
    if (cmd === '/gone') return goneList(env, chat, m.message_thread_id ? { message_thread_id: m.message_thread_id } : {});
    if (cmd === '/waiting' || cmd === '/reminders') return waitCmd(env, chat, t, m.message_thread_id ? { message_thread_id: m.message_thread_id } : {});
    if (cmd === '/top' || cmd === '/payinvites' || cmd === '/user' || cmd === '/early' || cmd === '/stats') {   // also inside the orders group (in an order topic, /user = that customer)
      const wh = tid ? { message_thread_id: tid } : null;
      if (cmd === '/stats') return showStats(env, chat, wh);
      if (cmd === '/early') { const a = t.split(/\s+/); return showEarly(env, chat, wh, Number(a[1]) || 30, Number(a[2]) || 0, false); }
      if (cmd === '/top') return showTop(env, chat, wh);
      if (cmd === '/payinvites') return payInvites(env, chat, wh, false);
      let uid = (t.split(/\s+/)[1] || '').replace(/\D/g, '');
      if (!uid && toid) { const oo = await getJ(env, 'order:' + toid); if (oo && oo.user) uid = String(oo.user.id); }
      return uid ? showUser(env, chat, wh, uid) : say(env, chat, 'Use /user USER_ID, or send /user inside an order topic.', wh);
    }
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
      return say(env, chat, '🎬 <b>My edits</b>\n<b>Step 1:</b> send the song 🎵 or pick one with /song\n<b>Step 2:</b> send your photos/videos; each gets a 👍 when saved\n<b>Step 3:</b> when all have a 👍, send /done\nThe finished edit comes back to this topic. /mine shows what\'s in it, /newedit starts over.', { message_thread_id: tid });
    }
    if (myT && String(m.message_thread_id) === myT) {
      if (cmd === '/babecock') return mineDuo(env, here);
      if (cmd === '/song') return songMenu(env, here);
      if (cmd === '/mine') return mineStatus(env, here);
      if (cmd === '/done') return mineDone(env, here);
      if (cmd === '/redo') return redoReply(env, m, from, Object.assign({ chat_id: chat }, m.message_thread_id ? { message_thread_id: m.message_thread_id } : {}));
      if (cmd === '/newedit') { await env.ORDERS.delete('mine'); return say(env, chat, '🗑 Cleared. Send a new song and files to start another edit.', { message_thread_id: m.message_thread_id, reply_markup: { inline_keyboard: [mySongBtn] } }); }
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

  if (m.successful_payment) { try { const pu = await getJ(env, 'user:' + m.from.id); if (pu) { if (!pu.paidOnce) pu.paidOnce = Date.now(); if (!/^x:/.test(m.successful_payment.invoice_payload)) comboBuy(env, pu); await putJ(env, 'user:' + pu.id, pu); } } catch (e) {} }
  if (m.successful_payment && m.successful_payment.invoice_payload.startsWith('i:')) return ciStars(env, m);   // a custom image paid in Stars
  if (m.successful_payment && m.successful_payment.invoice_payload.startsWith('c:')) {
    const o = await getJ(env, 'order:' + m.successful_payment.invoice_payload.slice(2));
    if (o) { o.paid = m.successful_payment.total_amount; o.charge = m.successful_payment.telegram_payment_charge_id; o.status = 'custom'; o.paidAt = Date.now(); await saveOrder(env, o);
      await say(env, chat, `✅ Paid, thank you! Your custom edit #${o.id} is being made by hand. It will arrive here.`);
      return sayO(env, o, `✅ #${o.id} paid ${o.paid}⭐. Make it in RhythmForge (✈ Orders → Open in editor), then Deliver. Or send the video in this topic and write /done.`); }
  }
  if (m.successful_payment && m.successful_payment.invoice_payload.startsWith('x:')) {   // XP from the shop
    const x = Number(m.successful_payment.invoice_payload.split(':')[1]), st = m.successful_payment.total_amount, u = (await getJ(env, 'user:' + from.id)) || (await userRec(env, from)), up = addXp(u, x);
    bump(u, 'stars', st); bump(u, 'xpBought', x); u.xpPay = (u.xpPay || []).concat({ at: Date.now(), x, st, charge: m.successful_payment.telegram_payment_charge_id }).slice(-10); await putJ(env, 'user:' + u.id, u);
    await say(env, chat, `⚡ <b>+${x} XP</b>, thank you!\n\n${lvBar(u)}`, { reply_markup: { inline_keyboard: lvKb() } }); await sayUp(env, chat, up);
    return TG(env, 'sendMessage', { chat_id: env.OWNER_ID, parse_mode: 'HTML', text: `⚡ ${uName(u)} <code>${u.id}</code> bought +${x} XP for ${st}⭐ (now level ${lvOf(u.xp)}).` });
  }
  if (m.successful_payment && m.successful_payment.invoice_payload.startsWith('u:')) {   // the free video again, without the watermark
    const o = await getJ(env, 'order:' + m.successful_payment.invoice_payload.slice(2));
    if (o) {
      const c = { id: newId(), chat: o.chat, user: o.user, song: o.song, clips: o.clips.filter(x => !x.declined), preset: o.preset, shape: o.shape, look: o.look || '', seconds: o.seconds, created: Date.now(), unlockOf: o.id, paid: m.successful_payment.total_amount, charge: m.successful_payment.telegram_payment_charge_id };
      for (const k of ['adv', 'seed', 'sections', 'cuts', 'from', 'auto', 'okFiles']) if (o[k] !== undefined && o[k] !== null) c[k] = o[k];
      o.unlocked = c.id; await saveOrder(env, o);
      await say(env, chat, '💎 Paid, thank you! Your video is being made again without the watermark.');
      return queueOrder(env, c);   // its photos/videos were already approved the first time
    }
  }
  if (m.successful_payment) {
    const d = await getJ(env, 'draft:' + chat);
    if (d && d.id === m.successful_payment.invoice_payload) { d.paid = m.successful_payment.total_amount; d.charge = m.successful_payment.telegram_payment_charge_id; await env.ORDERS.delete('draft:' + chat); return placeOrder(env, d); }
    return say(env, chat, 'Payment received, but we could not find the order. Write in this chat with this code: ' + esc(m.successful_payment.telegram_payment_charge_id));
  }
  if (t === '/start' || t.startsWith('/start ')) {
    if (/^\/start rev_[0-9a-f]+$/.test(t)) return rvStart(env, chat, from, t.slice(11));
    const su = await onStart(env, from, t.split(' ')[1] || '');
    if (/^\/start g_/.test(t)) return (await redeem(env, chat, from, t.split(' ')[1].slice(2))) || say(env, chat, '🎁 That gift code does not exist or has expired.');
    const extra = isOwner(env, from.id) ? '\n\n<b>You are the owner.</b> Menu button → RhythmForge → ✈ Orders → ▶ Auto-render queue. /orders lists the queue, /clearqueue removes unfinished orders, /station gives you a link to render from a computer without Telegram.' : '';
    const onl = await stationOn(env);
    const freeNow = trialOn(env) && !su.trialUsed && !isOwner(env, from.id);
    await syncDesc(env);
    if (freeNow) {
      const cap = `🎬 <b>Your clips + a song = an edit cut to the beat.</b>\n\n🎁 <b>YOUR FIRST VIDEO IS FREE!</b> ${trialFor(env, su)} s, up to ${limitFor(env, { trial: true, freeS: trialFor(env, su) })} photos or videos, no payment.\n\n${((await getJ(env, 'songs')) || []).length ? '1️⃣ Pick a song, or send your own' : '1️⃣ Send a song (or a video with music)'}\n2️⃣ Send your photos or videos\n3️⃣ One tap and it's made\n\n${onl ? '🟢 Online now: your video usually takes minutes.' : '🌙 The bot is off right now. It\'s still new, so we can\'t keep it running all day yet. You can still order: your video is made as soon as it\'s back on.'}`;
      const kb = { reply_markup: { inline_keyboard: [[{ text: '🎁 Make my FREE video', callback_data: 'order' }]].concat(await ciMenu(env, chat)).concat(scButtons(env)).concat([[{ text: '🌐 Language', callback_data: 'langs' }]]) } };
      const sm = await getJ(env, 'sample');   // /sample: an example video, so they see what they get
      let r = sm ? await TG(env, 'sendVideo', Object.assign({ chat_id: chat, video: sm.file_id, caption: cap, parse_mode: 'HTML', supports_streaming: true }, kb)) : null;
      if (!r || !r.ok) r = await TG(env, 'sendPhoto', Object.assign({ chat_id: chat, photo: promoImg(env, await langOf(env, from.id)), caption: cap, parse_mode: 'HTML' }, kb));
      if (!r || !r.ok) await say(env, chat, cap, kb);
      return;
    }
    const hh = await happyFor(env, su);
    if (hh && !isOwner(env, from.id)) await say(env, chat, `🎉 <b>HAPPY HOUR!</b> Free ${HAPPY_SECS} s videos for the next ${minsLeft(hh)} min. Spots left: <b>${hh.left}</b>. One per person.`, { reply_markup: { inline_keyboard: [[{ text: '🎉 Get my free video', callback_data: 'order' }]] } });
    return say(env, chat, `👋 Hi! We make music videos cut to the beat of your song.\n${onl ? '🟢 <b>Online</b>: new videos usually arrive within minutes.' : '🌙 <b>The bot is off right now.</b> It\'s still new, so we can\'t keep it running all day yet. You can still order: your video is made as soon as it\'s back on.'}\n\n${HOW(env)}${freeNow ? `\n\n🎁 <b>Remember: your first video is free.</b>` : ''}${su.isNew && su.friendCredits ? `\n\n🎁 You joined with a friend's link: <b>${su.friendCredits} credits</b> to start!` : ''}${levelsOn(env) && !freeNow ? '\n\n' + lvBar(lvInit(su)) : ''}${creditsOn(env) ? `\n\n🎁 Your credits: <b>${su.credits || 0}</b> · /daily to claim today's · /invite to earn more · /credits to check` : ''}${su.isNew ? `\n\nType /help any time to see all commands.` : ''}${extra}`, { reply_markup: { inline_keyboard: [[{ text: freeNow ? '🎁 Make my FREE video' : '🎬 Make my video', callback_data: 'order' }]].concat(customOn(env) ? [[{ text: '✨ Custom edit (made by hand)', callback_data: 'custom' }]] : []).concat(await tplRow(env)).concat(await ciMenu(env, chat)).concat(levelsOn(env) ? [[{ text: '🎮 My level', callback_data: 'level' }, { text: '🛒 Shop', callback_data: 'shop' }], lvKb()[1]] : creditsOn(env) ? creditsKb(env).inline_keyboard : []).concat(scButtons(env)).concat(isOwner(env, from.id) ? [] : [[{ text: '🌐 Language', callback_data: 'langs' }]]) } });
  }
  if (isOwner(env, from.id)) { const g = t || (m.caption || '').trim(); if (/^\/(happyhour|sources?|sample|addsong|songs|delsong)\b/.test(g) || ((m.video || m.animation || m.audio || m.document) && /^(sample|addsong)\b/i.test(g))) { if (await growthCmd(env, m, chat, g.replace(/^(sample|addsong)/i, x => x.toLowerCase()))) return; } }
  if (isOwner(env, from.id) && /^\/announce\b/.test(t || (m.caption || '').trim())) return announceCmd(env, m, chat, t || m.caption.trim());
  if (t === '/language' || t === '/idioma' || t === '/lang') return say(env, chat, '🌐 Choose your language:', { reply_markup: langKb() });
  if (t === '/rules') return say(env, chat, TERMS.replace('By continuing you confirm that:', 'When you order you confirm that:'));
  if (t === '/help') { await say(env, chat, helpText(env)); if (isOwner(env, from.id)) await sayAdmin(env, chat); return; }
  if (t === '/admin' && isOwner(env, from.id)) return sayAdmin(env, chat);
  if (t === '/order') return startOrder(env, chat, from);
  if (levelsOn(env) && ['/level', '/credits', '/xp', '/shop', '/daily', '/invite'].includes(t)) return t === '/daily' ? lvDaily(env, chat, from) : t === '/invite' ? showInvite(env, chat, from) : t === '/shop' ? showShop(env, chat, from) : showLevel(env, chat, from);
  if (creditsOn(env) && (t === '/daily' || t === '/credits' || t === '/invite')) return t === '/daily' ? claimDaily(env, chat, from) : t === '/invite' ? showInvite(env, chat, from) : showCredits(env, chat, from);
  if (t === '/testinvite' && isOwner(env, from.id)) return testInvite(env, chat);
  if ((t === '/testers' || t === '/tester' || t.startsWith('/tester ')) && isOwner(env, from.id)) {   // testers: free automatic edits, with the bottom tag
    if (t === '/testers' || t === '/tester') { const L = (await allUsers(env)).filter(u => u.tester); return say(env, chat, L.length ? '🧪 <b>Testers</b>\n' + L.map(u => `• ${uName(u)} <code>${u.id}</code>`).join('\n') + '\n\n/tester ID off removes one.' : '🧪 No testers yet. /tester USER_ID makes someone a tester (free edits, with the small tag at the bottom).'); }
    const [, id, onoff] = t.split(/\s+/), uid = (id || '').replace(/\D/g, '');
    const u = uid && await getJ(env, 'user:' + uid);
    if (!u) return say(env, chat, uid ? `No customer with id ${uid} yet (they need to start the bot first).` : 'Use /tester USER_ID (ids are in /top or the order topic name). /tester USER_ID off removes it.');
    const on = !/^(off|0|no|remove)$/i.test(onoff || ''); if (on) u.tester = Date.now(); else delete u.tester; await putJ(env, 'user:' + u.id, u);
    await say(env, u.id, on ? '🧪 You\'re now a RhythmGen tester: your videos are free (they carry a small tag at the bottom). Thanks for helping!' : 'Your tester access ended. Thanks for testing!');
    return say(env, chat, `🧪 ${uName(u)} is ${on ? 'now a tester: free automatic edits, with the bottom tag' : 'no longer a tester'}.`);
  }
  if (/^\/msg\b/.test(t) && isOwner(env, from.id)) return msgCmd(env, m, t);
  if (/^\/(gift|code)\b/.test(t) && isOwner(env, from.id)) return (/^\/gift/.test(t) ? giftCmd : codeCmd)(env, chat, t);
  if (/^[\w-]{5,24}$/.test(t) && await redeem(env, chat, from, t)) return;   // a gift code, typed or pasted
  if (/^\/nomark\b/.test(t) && isOwner(env, from.id)) return noMarkCmd(env, chat, t);
  if (/^\/reopen\b/.test(t) && isOwner(env, from.id)) return reopenCmd(env, chat, t);
  if (/^\/fps\b/.test(t) && isOwner(env, from.id)) return fpsCmd(env, chat, t.split(/\s+/)[1]);
  if (/^\/night\b/.test(t) && isOwner(env, from.id)) return nightCmd(env, chat, t.split(/\s+/)[1] || '');
  if (/^\/autosend\b/.test(t) && isOwner(env, from.id)) return autoCmd(env, chat, t, {});
  if (/^\/showmedia\b/.test(t) && isOwner(env, from.id)) return showCmd(env, chat, t, {});
  if (/^\/approved\b/.test(t) && isOwner(env, from.id)) return auCmd(env, chat, t, {});   // → APPROVED USERS
  if (/^\/hd(@\w+)?$/.test(t) && isOwner(env, from.id)) return hdCmd(env, m, { chat_id: chat });
  if (/^\/template(s|_off|_on|_price)?(\s|$)/.test(t) && isOwner(env, from.id)) return templateCmd(env, m, chat, t);
  if (/^\/templates?$/.test(t)) return tplList(env, chat);
  if (/^\/obsidian(\s|$)/.test(t) && isOwner(env, from.id)) return obsidianCmd(env, m, chat, t);
  if (t === '/buyers' && isOwner(env, from.id)) return buyersCmd(env, chat);
  if (/^\/reviewer(s|_off)?(\s|$)/.test(t) && isOwner(env, from.id)) return reviewersCmd(env, chat, t);
  if ((/^\/(helpers|helper_paid)\b/.test(t) || /^\/helper(_off)?\s+\S/.test(t)) && isOwner(env, from.id)) return helpersCmd(env, chat, t);
  if (/^\/money\b/.test(t) && isOwner(env, from.id)) return showMoney(env, chat, t.split(/\s+/)[1] || '');
  if (t === '/gone' && isOwner(env, from.id)) return goneList(env, chat);
  if (/^\/(waiting|reminders)\b/.test(t) && isOwner(env, from.id)) return waitCmd(env, chat, t);
  if ((t === '/top' || t === '/payinvites' || t === '/user' || t.startsWith('/user ') || t === '/early' || t.startsWith('/early ') || t === '/stats') && isOwner(env, from.id)) {
    if (t === '/stats') return showStats(env, chat);
    if (t.startsWith('/early')) { const a = t.split(/\s+/); return showEarly(env, chat, null, Number(a[1]) || 30, Number(a[2]) || 0, false); }
    if (t === '/top') return showTop(env, chat);
    if (t === '/payinvites') return payInvites(env, chat, null, false);
    const uid = (t.split(/\s+/)[1] || '').replace(/\D/g, '');
    if (!uid) return say(env, chat, 'Use /user USER_ID (the id is in /top, /blocked or the order topic name).');
    return showUser(env, chat, null, uid);
  }
  if (t.startsWith('/give ') && isOwner(env, from.id)) {
    const [, id, n] = t.split(/\s+/), uid = (id || '').replace(/\D/g, ''), u = uid && ((await getJ(env, 'user:' + uid)) || { id: Number(uid), credits: 0, joined: Date.now(), invites: 0 });
    if (!u || !Number(n)) return say(env, chat, 'Use /give USER_ID NUMBER (the id is in the order topic name or /blocked). Negative numbers take credits away.');
    if (levelsOn(env)) { const up = addXp(u, Number(n)); bump(u, 'gift', Math.round(Number(n))); await putJ(env, 'user:' + u.id, u); if (Number(n) > 0) { await say(env, u.id, `🎁 RhythmGen gave you <b>+${Math.round(Number(n))} XP</b>!\n\n${lvBar(u)}`, { reply_markup: { inline_keyboard: lvKb() } }); await sayUp(env, u.id, up); } return say(env, chat, `${esc(u.name || u.id)} has ${u.xp} XP now (level ${lvOf(u.xp)}).`); }
    const b0 = u.credits || 0; u.credits = Math.max(0, b0 + Math.round(Number(n))); bump(u, 'gift', u.credits - b0); await putJ(env, 'user:' + u.id, u);
    if (Number(n) > 0) await say(env, u.id, `🎁 RhythmGen gave you ${Math.round(Number(n))} credit${Number(n) === 1 ? '' : 's'}! You have <b>${u.credits}</b> now.${milestone(env, b0, u.credits)}`);
    return say(env, chat, `${esc(u.name || u.id)} has ${u.credits} credits now.`);
  }
  if (t === '/custom' && customOn(env)) return startOrder(env, chat, from, true);
  if (t === '/status') {
    const mine = (await listOrders(env)).filter(o => String(o.chat) === String(chat)).slice(0, 5);
    const all = await listOrders(env), queue = all.filter(o => o.status === 'queued').sort(queueSort), waiting = mine.some(o => o.status === 'queued'), away = waiting && !(await stationOn(env));
    return say(env, chat, mine.length ? mine.map(o => `#${o.id}: ${o.status === 'done' ? '✅ delivered' : o.status === 'rendering' ? '🎬 rendering now' : o.status === 'resong' ? '🎵 waiting for you to send the song again' : o.status === 'failed' ? '⚠️ problem, it is being checked' : o.status === 'review' ? '🔎 Our team is reviewing your media' : o.status === 'replace' ? `🔁 waiting for ${o.need} replacement${o.need === 1 ? '' : 's'} from you` : o.status === 'check' ? '🎬 finished, final check' : o.status === 'quote' ? (o.quote ? `💰 price ${o.quote}⭐, pay with the button we sent` : '💬 Our team is looking at it and will send you a price') : o.status === 'custom' ? '🛠 being made by hand' : `⏳ #${queue.findIndex(x => x.id === o.id) + 1} in the queue`} (${esc(o.song.name)})`).join('\n') + (away ? '\n\n' + AWAY : '') : 'No orders yet. Send /order.');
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
  if (t === '/followups' && isOwner(env, from.id)) {   // run a round of follow-ups now and say what happened
    const r = await followups(env, true);
    if (r.off) return say(env, chat, 'Follow-ups are switched off (FOLLOWUPS=0).');
    if (r.busy) return say(env, chat, '📣 An announcement is going out. Follow-ups continue when it is done.');
    return say(env, chat, (r.sent ? `📬 Sent ${r.sent}: ${fuParts(r.tally)}.` : '📬 Nothing to send right now.') + (r.copied ? `\n♻️ ${r.copied} ${r.copied === 1 ? 'person was' : 'people were'} already reminded by the earlier run: marked as done, not sent again.` : '') + (r.of ? `\nChecked people ${r.from}–${r.to} of ${r.of}. The next ones come by themselves, or send /followups again.` : '') + '\n/stats shows the totals.');
  }
  if ((t.startsWith('/retry') || t.startsWith('/review ')) && isOwner(env, from.id)) {   // put a failed order back in the queue / show its photos and videos again with the review buttons
    const o = await getJ(env, 'order:' + (t.split(/\s+/)[1] || '').replace('#', ''));
    if (!o || o.status === 'done') return say(env, chat, `Use: ${t.startsWith('/retry') ? '/retry' : '/review'} ORDER_ID (an order that isn't delivered yet).`);
    if (t.startsWith('/retry') && !(await reach(env, o))) { await markGone(env, o); if (!o.result) { o.status = 'failed'; o.failedAt = Date.now(); o.note = 'the customer blocked the bot'; delete o.claim; await saveOrder(env, o); } return say(env, chat, `🔕 #${o.id}: this customer blocked the bot, so I didn't queue it.`, { reply_markup: goneKb(o) }); }
    if (t.startsWith('/retry')) { o.status = 'queued'; delete o.claim; delete o.retries; delete o.notBefore; delete o.errs; delete o.stalls; await saveOrder(env, o); return say(env, chat, `🔄 #${o.id} is back in the queue. If a file still can't be downloaded, the customer is asked for that one automatically.`); }
    o.clips.forEach(c => delete c.declined); if (!(o.custom && o.status === 'quote')) o.status = 'review'; await saveOrder(env, o); return sendForReview(env, o, o.clips.map((c, i) => i));
  }
  if (t.startsWith('/resong') && isOwner(env, from.id)) {   // ask a customer to send their song again
    const o = await getJ(env, 'order:' + (t.split(/\s+/)[1] || '').replace('#', ''));
    if (!o || o.status === 'done') return say(env, chat, 'Use: /resong ORDER_ID (an order that isn\'t delivered yet).');
    o.status = 'resong'; await saveOrder(env, o);
    await putJ(env, 'draft:' + o.chat, { id: o.id, chat: o.chat, step: 'resong', replaceFor: o.id }, 7 * 86400);
    await say(env, o.chat, `⚠️ The song for order #${o.id} couldn't be opened (the file seems damaged or in an unusual format).\n\nPlease <b>send the song again</b>, as an MP3 or M4A, or a video with the sound. Your order keeps its place in the queue.`);
    return say(env, chat, `#${o.id}: asked the customer for the song again. It goes back in the queue by itself when they send it.`);
  }
  if (t === '/helper' && isOwner(env, from.id)) {   // a limited Station link for someone you trust
    const key = [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, '0')).join('');
    await env.ORDERS.put('station:helper', await sha(key));
    const link = env.APP_URL + (env.APP_URL.includes('?') ? '&' : '?') + 'station=1&api=' + encodeURIComponent(ORIGIN) + '#k=' + key;
    return say(env, chat, '🤝 <b>Helper Station link</b>\nThey can render orders. Finished videos come to you first to approve, except for /approved users or with /autosend all. They only see the queue: no editor, no preview, no customer names or song titles. They can\'t cancel, clear or change anything, or see your own edits.\n\n⚠️ The files are still downloaded to their computer to render them, so only give this to someone you trust. Your own /station link keeps working.\n\nSending /helper again makes a new link and the old one stops working; /helper_off switches it off.\n<code>' + esc(link) + '</code>');
  }
  if (t === '/helper_off' && isOwner(env, from.id)) { await env.ORDERS.delete('station:helper'); return say(env, chat, '🤝 Helper link switched off. It no longer works.'); }
  if (t === '/station_off' && isOwner(env, from.id)) { await env.ORDERS.delete('station'); return say(env, chat, 'Station link switched off.'); }
  if (t === '/clearqueue' && isOwner(env, from.id)) {
    const L = (await listOrders(env)).filter(o => o.status !== 'done');
    let ref = 0; for (const o of L) if (await cancelOrder(env, o, false)) ref++;
    return say(env, chat, `🧹 Removed ${L.length} unfinished order${L.length === 1 ? '' : 's'}${ref ? ` (${ref} refunded)` : ''}.`);
  }
  if (t === '/orders' && isOwner(env, from.id)) {
    const all = (await listOrders(env)).filter(o => !isOver(o)), un = all.filter(o => o.custom && o.status === 'quote').length, L = all.filter(o => !(o.custom && o.status === 'quote')).slice(0, 20);   // custom requests nobody paid for yet are only counted
    return say(env, chat, (L.length ? L.map(o => `#${o.id} · ${o.status} · ${esc(o.song.name)} · ${esc(o.preset || '')} · ${o.seconds ? o.seconds + ' s · ' : ''}${(o.clips || []).length} clips`).join('\n') : 'No open orders.') + (un ? `\n\n💬 ${un} custom request${un === 1 ? '' : 's'} not paid yet.` : ''));
  }
  if (/^\/cancel(@\w+)?\s+#?\w+$/i.test(t) && isOwner(env, from.id)) {   // /cancel ORDER_ID: any unfinished order
    const o = await getJ(env, 'order:' + t.split(/\s+/)[1].replace('#', ''));
    if (!o) return say(env, chat, 'I can\'t find that order. /orders lists the unfinished ones.');
    if (o.status === 'done') return say(env, chat, `#${o.id} was already delivered, so there is nothing to cancel.`);
    return say(env, chat, `Cancel <b>#${o.id}</b> (${esc((o.user && o.user.first_name) || 'customer')}, ${o.status})?${o.paid ? ` Their ${o.paid}⭐ go back to them.` : ''}`, { reply_markup: { inline_keyboard: [[{ text: '🗑 Yes, cancel it', callback_data: 'Z:' + o.id }], [{ text: '↩️ No, keep it', callback_data: 'noop' }]] } });
  }
  if (t === '/cancel') { await env.ORDERS.delete('draft:' + chat); return say(env, chat, 'Cancelled.'); }

  const d = await getJ(env, 'draft:' + chat);
  if (!d) {   // not in the middle of an order: pass it to you, in the topic of their latest order
    if (isOwner(env, from.id)) {
      if (t === '/pinlink' || t.startsWith('/pinlink ')) return pinLink(env, chat, t.slice(8).trim());
      const capP = (m.caption || '').trim(); if (/^\/?post\b/i.test(capP) && await offerPost(env, m, { chat_id: chat }, capP.replace(/^\/?post\b\s*/i, ''))) return;
      if (/^\/post\b/.test(t) && m.reply_to_message) { if (!(await offerPost(env, m.reply_to_message, { chat_id: chat }, t.replace(/^\/post\b\s*/, '')))) await say(env, chat, 'Reply /post to a video.'); return; }
      if (/^\/song(@\w+)?$/.test(t)) return songMenu(env, { chat_id: chat });
      if (t === '/mine') return mineStatus(env, { chat_id: chat });
      if (t === '/babecock') return mineDuo(env, { chat_id: chat });
      if (t === '/done') return mineDone(env, { chat_id: chat });
      if (/^\/redo(@\w+)?$/.test(t)) return redoReply(env, m, from, { chat_id: chat }); if (t === '/newedit') { await env.ORDERS.delete('mine'); return say(env, chat, '🗑 Cleared. Send a new song and files to start another edit.', { reply_markup: { inline_keyboard: [mySongBtn] } }); } if (!t.startsWith('/')) await takeMine(env, m, { chat_id: chat }); return; }
    if (!isOwner(env, from.id) && !t.startsWith('/')) {
      const cf = clipFrom(m), au = m.audio || (m.document && /^audio\//.test(m.document.mime_type || ''));
      const openOne = cf && !au ? (await listOrders(env)).some(x => String(x.chat) === String(chat) && x.status !== 'done' && x.status !== 'cancelled') : false;   // about an order being made: that's a message for you, below
      if (au || (cf && !openOne)) { await autoStart(env, m, from, chat); return onUpdate(env, { message: m }); }
    }
    if (!isOwner(env, from.id) && !t.startsWith('/') && await msgBack(env, m, from)) return;
    if (!isOwner(env, from.id) && !env._hub && t && !t.startsWith('/')) return say(env, chat, 'Send us a song and your photos or videos, and we make the edit. Or tap the button 👇', { reply_markup: { inline_keyboard: [[{ text: '🎬 Make my video', callback_data: 'order' }]] } });
    if (!env._hub || t.startsWith('/')) return;
    const o = (await listOrders(env)).filter(x => String(x.chat) === String(chat))[0];
    if (!o) return say(env, chat, 'Send /order to make a video, or /help for everything we can do.');
    const D = await dest(env, o);
    await TG(env, 'sendMessage', Object.assign({ text: `💬 ${esc(whoTxt(o))} wrote:`, parse_mode: 'HTML' }, D));
    const r = await TG(env, 'copyMessage', Object.assign({ from_chat_id: chat, message_id: m.message_id }, D));
    if (r.ok) try { await TG(env, 'setMessageReaction', { chat_id: chat, message_id: m.message_id, reaction: [{ type: 'emoji', emoji: '👍' }] }); } catch (e) {}
    return;
  }
  if (d.step === 'resong') {   // a new copy of a song that couldn't be read
    const o = await getJ(env, 'order:' + d.replaceFor); if (!o || o.status !== 'resong') { await env.ORDERS.delete('draft:' + chat); return; }
    const f = m.audio || m.voice || m.video || m.video_note || (m.document && /audio|video|octet/.test(m.document.mime_type || '') ? m.document : null);
    if (!f) return say(env, chat, 'Please send the song as an MP3 or M4A file, or a video with the sound.');
    if (f.file_size > 20 * 1024 * 1024) return say(env, chat, 'That file is over 20 MB, which bots cannot download. Please send a smaller MP3.');
    o.song = { file_id: f.file_id, name: f.file_name || f.title || (m.video ? 'video.mp4' : 'song.mp3'), video: !!(m.video || m.video_note || /video/.test((m.document || {}).mime_type || '')), dur: f.duration || 0 };
    for (const k of ['cuts', 'sections', 'from', 'bpm']) delete o[k];   // they were for the old song
    o.status = 'queued'; delete o.claim; await saveOrder(env, o); await env.ORDERS.delete('draft:' + chat);
    await say(env, chat, `✅ Got the new song. Order #${o.id} is back in the queue.`);
    return sayO(env, o, `🎵 #${o.id}: new song arrived, back in the queue.`);
  }
  if (d.step === 'replace') {
    const o = await getJ(env, 'order:' + d.replaceFor); if (!o || o.status !== 'replace') { await env.ORDERS.delete('draft:' + chat); return; }
    let f = null, kind = '';
    if (m.photo && m.photo.length) { f = m.photo[m.photo.length - 1]; kind = 'photo'; }
    else if (m.video || m.animation) { f = m.video || m.animation; kind = 'video'; }
    else if (m.document && /^(image|video)\//.test(m.document.mime_type || '')) { f = m.document; kind = /^image/.test(m.document.mime_type) ? 'photo' : 'video'; }
    if (!f) return say(env, chat, `Please send ${o.need} photo${o.need === 1 ? '' : 's'}/video${o.need === 1 ? '' : 's'} to replace the declined ones.`);
    if (f.file_size > 20 * 1024 * 1024) return say(env, chat, '⚠️ That file is over 20 MB. Send it as a regular video so Telegram compresses it.');
    const i = o.clips.findIndex(c => c.declined); if (i < 0) return; const wasG = o.clips[i].grp;
    o.clips[i] = { file_id: f.file_id, uid: f.file_unique_id, kind, name: f.file_name || (kind === 'photo' ? 'photo.jpg' : 'clip.mp4'), fresh: true }; if (wasG) o.clips[i].grp = wasG; if (m.document) o.clips[i].as = 'document'; else if (m.animation) o.clips[i].as = 'animation'; o.need--;
    if (o.need > 0) { await saveOrder(env, o); if (!m.media_group_id) await say(env, chat, `Got it 👍 ${o.need} more to go.`); return; }
    const fresh = o.clips.map((c, j) => c.fresh ? j : -1).filter(j => j >= 0); o.clips.forEach(c => delete c.fresh);
    o.status = 'review'; await saveOrder(env, o); await env.ORDERS.delete('draft:' + chat);
    await say(env, chat, 'Thanks! Our team will review the new ones.');
    await sayO(env, o, `🔁 #${o.id}: the replacement${fresh.length === 1 ? '' : 's'} arrived.`);
    return sendForReview(env, o, fresh);
  }
  if (d.step === 'notes') {
    const notes = (m.text || m.caption || '').trim();
    if (!notes) return say(env, chat, 'Please write what you want as a text message.');
    d.notes = notes.slice(0, 3500); d.status = 'quote'; d.created = Date.now(); delete d.step;
    await env.ORDERS.delete('draft:' + chat); await saveOrder(env, d);
    await say(env, chat, `✅ Custom edit request <b>#${d.id}</b> sent! Our team will look at it and send you a price here. /status shows where it is.`);
    return sendForReview(env, d, d.clips.map((c, i) => i));
  }
  if (d.step === 'song') {
    const early = clipFrom(m), isPic = early && (early.c.kind === 'photo' || early.c.as === 'animation'), album = early && !!m.media_group_id;
    if (isPic || album) {   // photos (or an album) before the song: keep them, then ask for the song once
      if (early.f.file_size > 20 * 1024 * 1024) return say(env, chat, '⚠️ One file is over 20 MB and was skipped (bots can only download up to 20 MB). Send it as a regular video so Telegram compresses it.');
      d.clips = d.clips || []; if (d.clips.length >= limitFor(env, d) || d.clips.some(c => c.uid && c.uid === early.c.uid)) return;
      d.clips.push(early.c); d.at = Date.now(); await putJ(env, 'draft:' + chat, d, 86400); await react(env, chat, m.message_id);
      return d.held || d.clips.length > 1 ? undefined : askSong(env, d);
    }
    const f = m.audio || m.voice || m.video || m.video_note || (m.document && /audio|video|octet/.test(m.document.mime_type || '') ? m.document : null);
    if (!f) return d.held ? undefined : say(env, chat, 'We need the song first: send an MP3 or a video with the music in it. Can\'t find a file? Screen-record the song for a few seconds and send us that video.', { reply_markup: { inline_keyboard: await songKb(env, d) } });
    if (f.file_size > 20 * 1024 * 1024) return say(env, chat, 'That file is over 20 MB, which bots cannot download. Please send a smaller MP3.');
    d.song = { file_id: f.file_id, uid: f.file_unique_id, name: f.file_name || f.title || (m.video ? 'video.mp4' : 'song.mp3'), video: !!(m.video || m.video_note || /video/.test((m.document || {}).mime_type || '')), dur: f.duration || 0 };
    if (d.held) { d.step = 'clips'; d.at = Date.now(); await putJ(env, 'draft:' + chat, d, 86400); await react(env, chat, m.message_id); return; }
    return askClips(env, d);
  }
  if (d.step === 'clips' || d.step === 'quick' || d.step === 'duoadd') {
    if (d.step === 'quick') d.step = 'clips';   // one more file after the summary: back to collecting
    if (t === '/done') return d.held ? undefined : afterClips(env, d);
    let f = null, kind = '';
    if (m.photo && m.photo.length) { f = m.photo[m.photo.length - 1]; kind = 'photo'; }
    else if (m.video) { f = m.video; kind = 'video'; }
    else if (m.animation) { f = m.animation; kind = 'video'; }
    else if (m.document && /^(image|video)\//.test(m.document.mime_type || '')) { f = m.document; kind = /^image/.test(m.document.mime_type) ? 'photo' : 'video'; }
    if (!f) return say(env, chat, 'Send photos or videos, then tap Done (or send /done).', { reply_markup: { inline_keyboard: [[{ text: '✅ Done', callback_data: 'done' }]] } });
    if (f.file_size > 20 * 1024 * 1024) return say(env, chat, '⚠️ One file is over 20 MB and was skipped (bots can only download up to 20 MB). Send it as a regular video so Telegram compresses it.');
    if (d.clips.length >= limitFor(env, d)) return;
    if (d.clips.some(c => (f.file_unique_id && c.uid === f.file_unique_id) || c.file_id === f.file_id)) { await react(env, chat, m.message_id); return; }   // the same file again: keep one
    d.clips.push({ file_id: f.file_id, uid: f.file_unique_id, kind, name: f.file_name || (kind === 'photo' ? 'photo.jpg' : 'clip.mp4') }); if (m.document) d.clips[d.clips.length - 1].as = 'document'; else if (m.animation) d.clips[d.clips.length - 1].as = 'animation';
    if (d.step === 'duoadd') d.clips[d.clips.length - 1].grp = d.duoTo;
    d.at = Date.now(); await putJ(env, 'draft:' + chat, d, 86400);
    if (d.held) { await react(env, chat, m.message_id); return; }
    if (d.clips.length >= limitFor(env, d)) { 
      const more = d.freeS && !d.big && !d.custom && !isDuo(d) && per30(env) > 0 && maxClips(env) > d.clips.length;
      await say(env, chat, more && d.trial ? `That's ${d.clips.length} files, the most for your free first video.` : more ? `That's ${d.clips.length} files, plenty for a ${Math.min(d.freeS, songMax(env, d))} s video.` : `That's ${limitFor(env, d)}, the maximum.`, more ? { reply_markup: { inline_keyboard: [[{ text: '➕ I want a longer video with more files', callback_data: 'more' }]] } } : {}); return afterClips(env, d); }
    const liked = await react(env, chat, m.message_id);
    if (!liked && d.clips.length > 1 && d.clips.length % 5 === 0) return say(env, chat, `✅ ${d.clips.length} saved so far. Send more, or tap Done.`, { reply_markup: { inline_keyboard: [[{ text: '✅ Done', callback_data: 'done' }]] } });
    if (d.clips.length === 1) return say(env, chat, `Saving your files… each one gets a 👍.\nSend more if you like (${limitFor(env, d)} max). When <b>every</b> file has a 👍, tap <b>Done</b> or send /done.`, { reply_markup: { inline_keyboard: [[{ text: '✅ Done', callback_data: 'done' }]] } });
    return;
  }
}

// your picks, shown first: RECOMMEND_STYLE (default "Owner's Special"; off = none) and RECOMMEND_SHAPE (h, v or q; default h)
const normName = x => String(x || '').toLowerCase().replace(/[’`´]/g, "'").replace(/\s+/g, ' ').trim();
const recStyle = env => { const v = String(env.RECOMMEND_STYLE ?? "Owner's Special").trim(); return /^(off|none|0)$/i.test(v) ? '' : v; };
const recShape = env => { const v = String(env.RECOMMEND_SHAPE ?? 'h').trim().toLowerCase(); return SHAPES[v] ? v : ''; };
// the style list customers see: by mood, a few words each (the full description comes after they pick one)
const STYLE_GROUPS = [["🔥 ", "Fast and loud", {"PMV Hype": ["⚡", "neon, a cut on every hit"], "PMV Hypno": ["🌀", "spirals and strobe ⚠️ flashing"], "High Energy Montage": ["💥", "split screens, punchy hits"], "Rapid Fire": ["⏩", "the fastest one"], "Cock Hero": ["🎯", "dots to follow on the beat"]}], ["🌊 ", "Smooth", {"Smooth Cinematic": ["🎬", "long, calm, like a movie"], "Flow": ["💫", "a smooth transition on every cut"], "Colour Story": ["🎨", "dreamy, clips grouped by colour"], "Minimal": ["⚪", "clean cuts, no effects"]}], ["📈 ", "Build-ups", {"Building Intensity": ["🌡", "starts calm, ends wild"], "Drop Riser": ["🎢", "a big build before every drop"]}], ["🔲 ", "Panels", {"Sync Wall": ["🧱", "a grid moving on the beat"], "Matched Panels": ["🪞", "side clips that match the main one"], "Babecock": ["🍆", "🔞 two groups of clips"]}]];
const styleIco = n => { for (const g of STYLE_GROUPS) if (g[2][n]) return g[2][n][0] + ' '; return ''; };
const shortTxt = (t, n) => { t = String(t || ''); return t.length <= n ? t : t.slice(0, n + 1).replace(/\s+\S*$/, '').replace(/[,;:.\s]+$/, '') + '…'; };
// 💎 the premium style: for now only for your own edits and testers. Customers don't see it
// /obsidian = { off, pct (how much more it costs), sample }
const PREMIUM = 'Obsidian', premiumFor = d => !!d && !d.custom && !!(d.own || d.tester);
const obCfg = async env => Object.assign({ pct: 50 }, (await getJ(env, 'obsidian')) || {});
async function obSell(env, d) {   // may this customer buy it? (not before their free first video: that path stays simple)
  if (!d || d.custom || d.own || d.tester || !per30(env)) return null; const c = await obCfg(env); if (c.off) return null;
  if (d.trial) { const u = await getJ(env, 'user:' + d.user.id); if (!u || !u.trialUsed) return null; } return c;
}
async function obsidianCmd(env, m, chat, t, wh) {
  const out = (x, e) => TG(env, 'sendMessage', Object.assign({ chat_id: chat, text: x, parse_mode: 'HTML' }, wh || {}, e || {})), a = (t.split(/\s+/)[1] || '').toLowerCase(), c = await obCfg(env), isV = x => x && (x.video || x.animation || (x.document && /^video\//.test(x.document.mime_type || '') ? x.document : null)), v = [m, m.reply_to_message].map(isV).find(Boolean);
  if (a === 'sample') { if (!v) return out('Send a video with the caption <code>/obsidian sample</code>, or reply that to one. People see it when they tap Obsidian. Use one that is fine to show everyone.'); c.sample = v.file_id; c.sampleDoc = [m, m.reply_to_message].some(x => x && x.document && !x.animation && x.document.file_id === v.file_id); }
  else if (a === 'nosample') delete c.sample; else if (a === 'off') c.off = true; else if (a === 'on') delete c.off;
  else if (/^\d+%?$/.test(a)) { c.pct = Math.min(300, parseInt(a, 10)); delete c.off; }
  if (a) await putJ(env, 'obsidian', c);
  return out(`💎 <b>Obsidian</b> for customers: ${c.off ? 'off' : `on, +${c.pct}% (30 s = ${premPrice(priceFor(env, 30), c.pct)}⭐ instead of ${priceFor(env, 30)}⭐)`}\nSample video: ${c.sample ? 'yes' : 'none yet'}\n\n/obsidian 50: how much more it costs, in %\n/obsidian sample: as the caption of a video (or a reply to one), people see it before they buy · /obsidian nosample\n/obsidian off · /obsidian on\n\nPaid videos only, shown after someone's free first video. Free for you and testers.`);
}
// /buyers: one message to everyone who has paid, about the streak and Obsidian. Their streak starts with it. Each person gets it once
const buyersOf = async env => (await allUsers(env)).filter(u => !isOwner(env, u.id) && !u.gone && !u.hush && !u.buyerMsg && everPaid(u));
const buyersTxt = async env => { const c = await obCfg(env); return `💜 <b>Thank you for ordering from us!</b> There is something new for you:\n\n⛓ <b>Streaks</b>: order again within ${STREAK_H} hours of your last one and your video gets extra time for free: +20%, then +35%, then +50%.\n🎁 Yours starts now: <b>+20%</b> on your next paid video, for the next ${STREAK_H} hours.${c.off ? '' : '\n\n💎 <b>Obsidian</b>: our new premium style. Dark and glossy, with real build-ups, glass that shatters on the drop and slow motion.'}`; };
async function buyersCmd(env, chat, wh) {
  const L = await buyersOf(env), out = (x, e) => TG(env, 'sendMessage', Object.assign({ _raw: true, chat_id: chat, text: x, parse_mode: 'HTML' }, wh || {}, e || {}));
  if (!streakOn(env)) return out('Streaks are switched off (STREAK=0).'); if (!L.length) return out('Every buyer who can be reached already got this message.');
  await out(await buyersTxt(env)); return out(`👆 Send this to your <b>${L.length}</b> buyers, each in their language?\nIt starts their +20%.`, { reply_markup: { inline_keyboard: [[{ text: `💜 Send to ${L.length}`, callback_data: 'buyers:go' }], [{ text: '✖ Cancel', callback_data: 'buyers:no' }]] } });
}
async function buyersTap(env, q) {
  const chat = q.message.chat.id, wh = q.message.message_thread_id ? { message_thread_id: q.message.message_thread_id } : {}, out = x => TG(env, 'sendMessage', Object.assign({ chat_id: chat, text: x }, wh));
  await TG(env, 'editMessageReplyMarkup', { chat_id: chat, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } }); if (q.data !== 'buyers:go') return out('✖ Cancelled, nothing was sent.');
  const L = await buyersOf(env), part = L.slice(0, 20), text = await buyersTxt(env); let ok = 0;
  for (const u of part) { u.buyerMsg = u.lastAuto = Date.now(); if (!comboOf(env, u)) u.combo = { n: 1, until: Date.now() + STREAK_H * 3600000 }; await putJ(env, 'user:' + u.id, u); } if (env.ORDERS.flush) await env.ORDERS.flush();   // marked first: nobody gets it twice
  for (const u of part) { const r = await say(env, u.id, text, { reply_markup: { inline_keyboard: [[{ text: '🎬 Make my next video', callback_data: 'order' }]] } }); if (r && r.ok) ok++; else if (isGone(r)) { u.gone = Date.now(); await putJ(env, 'user:' + u.id, u); } }
  return out(`💜 Sent to ${ok} of ${part.length}.${L.length > part.length ? ` ${L.length - part.length} left: send /buyers again.` : ''}`);
}
async function askPreset(env, d) {
  if (!d.clips || !d.clips.length) return say(env, d.chat, 'Send at least one photo or video first.');
  if (d.custom) { d.step = 'notes'; await putJ(env, 'draft:' + d.chat, d, 86400); return say(env, d.chat, `${d.clips.length} file${d.clips.length === 1 ? '' : 's'} ✔️ Now describe the edit you want in one message: style, mood, length, format (vertical/horizontal), anything special, links to examples…`); }
  d.step = 'preset'; await putJ(env, 'draft:' + d.chat, d, 86400);
  const L = await allPresets(env), rows = [], ST = await myStyles(env);
  const ri = recStyle(env) ? L.findIndex(n => normName(n) === normName(recStyle(env))) : -1;   // the recommended style gets its own button on top
  if (ri >= 0) rows.push([{ text: '👑 ' + L[ri] + ' (recommended)', callback_data: 'p:' + ri }]);
  const secs = STYLE_GROUPS.map(g => [g[0], g[1], L.filter((n, i) => i !== ri && g[2][n])]).concat([['⭐ ', 'Exclusive', L.filter((n, i) => i !== ri && !styleIco(n))]]).filter(g => g[2].length);
  const btns = secs.flatMap(g => g[2]).map(n => ({ text: (ST[n] ? '⭐ ' : styleIco(n)) + n, callback_data: 'p:' + L.indexOf(n) })); for (let i = 0; i < btns.length; i += 2) rows.push(btns.slice(i, i + 2));   // same order and icons as the list
  const sell = await obSell(env, d); if (premiumFor(d) || sell) rows.unshift([{ text: '💎 ' + PREMIUM + ' (premium)', callback_data: 'p:ob' }]);
  rows.push([{ text: '🎲 Surprise me', callback_data: 'p:-1' }]);
  const pu = levelsOn(env) && !d.tester ? await getJ(env, 'user:' + d.user.id) : null, myLv = pu && !(d.trial && !pu.trialUsed) ? lvOf(lvInit(pu).xp) : 9, lock = n => styleLv(env, L, n) > myLv; let anyLock = false;
  for (const r of rows) for (const b of r) { const n = L[Number(b.callback_data.slice(2))]; if (n && lock(n)) { b.text = '🔒' + styleLv(env, L, n) + ' ' + b.text; anyLock = true; } }
  const blurb = n => { for (const g of STYLE_GROUPS) if (g[2][n]) return g[2][n][1]; return shortTxt((ST[n] && ST[n].d) || DESC[n] || 'a custom style', 45); };
  const list = (sell ? `💎 <b>Premium</b>\n${PREMIUM} · build-ups, shattering glass, slow motion ⚠️ flashing\n\n` : '') + (ri >= 0 ? `👑 <b>Recommended</b>\n${esc(L[ri])} · ${esc(blurb(L[ri]))}\n\n` : '') + secs.map(g => `${g[0]}<b>${g[1]}</b>\n` + g[2].map(n => `${ST[n] ? '' : styleIco(n)}${esc(n)} · ${esc(blurb(n))}`).join('\n')).join('\n\n');
  return say(env, d.chat, `${d.clips.length} clip${d.clips.length === 1 ? '' : 's'} ✔️ <b>Pick a style</b> 👇\n\n${list}\n\n🎲 Surprise me · we pick one for you${anyLock ? `\n\n🔒 = the level a <b>free</b> video needs for that style (you are level ${myLv}). Paid videos can use every style.` : ''}`, { reply_markup: { inline_keyboard: rows.filter(r => r.length) } });
}

// ---- 👩🍆 Babecock: two groups of clips. grp = 'center' (babe) or 'side' (cock)
const DUO = 'Babecock', DUO_RULE = '⚠️ Only adult performers, or adults who agreed to be in this kind of video. No photos taken from social media and no celebrities. Our team checks every order first.';
const isDuo = d => !!d && d.preset === DUO, duoBoth = L => (L || []).some(c => c.grp === 'center') && (L || []).some(c => c.grp === 'side');
async function askDuo(env, d) {
  if (d.clips.every(c => c.grp) && duoBoth(d.clips)) return askShape(env, d);   // sorted already (same files, new video)
  const full = d.clips.length >= limitFor(env, d), n = d.clips.length; d.step = 'duo'; await putJ(env, 'draft:' + d.chat, d, 86400);
  const rows = []; if (!full) rows.push([{ text: '👩 All babe', callback_data: 'duo:center' }, { text: '🍆 All cock', callback_data: 'duo:side' }]);
  if (n > 1) rows.push([{ text: '🔀 Both, let me sort them', callback_data: 'duo:sort' }]); rows.push([{ text: '🎨 Pick another style', callback_data: 'duo:style' }]);
  return say(env, d.chat, `👩🍆 <b>Babecock</b> uses two groups of clips. Files so far: <b>${n}</b>. What are they?${full ? `\nThat's the maximum for this video, so we can't take more: tap Both if you already sent the two groups.` : ''}\n\n${DUO_RULE}`, { reply_markup: { inline_keyboard: rows } });
}
const duoKb = (L, k) => { const rows = []; L.forEach((c, i) => { if (i % 4 === 0) rows.push([]); rows[rows.length - 1].push({ text: `${c.grp === 'side' ? '🍆' : '👩'} ${i + 1}`, callback_data: `${k}:${i}` }); }); rows.push([{ text: '✅ Done', callback_data: k + ':ok' }]); return { inline_keyboard: rows }; };
async function duoSort(env, L, where, k) {   // the files with their numbers, then one button per file
  L.forEach(c => { if (!c.grp) c.grp = 'center'; });
  const loose = []; let G = []; const flush = async () => { if (G.length) await sendMediaPart(env, { clips: L }, G, where); G = []; };
  for (let i = 0; i < L.length; i++) { if (L[i].as) { loose.push(i); continue; } G.push(i); if (G.length === 10) await flush(); }
  await flush(); for (const i of loose.slice(0, 15)) await sendMediaPart(env, { clips: L }, [i], where);
  return TG(env, 'sendMessage', Object.assign({ text: '🔀 Tap a number to switch it between 👩 babe and 🍆 cock, then tap Done.', reply_markup: duoKb(L, k) }, where));
}
async function duoDone(env, d) {
  if (!duoBoth(d.clips)) return say(env, d.chat, d.clips.some(c => c.grp === 'side') ? 'We still need at least one 👩 babe clip.' : 'We still need at least one 🍆 cock clip.');
  return askShape(env, d);
}
async function duoTap(env, q, d) {
  const v = q.data.split(':')[1]; if (!isDuo(d) || !['duo', 'duoadd'].includes(d.step)) return;
  if (v === 'style') return askPreset(env, d);
  if (v === 'sort') { await duoSort(env, d.clips, { chat_id: d.chat }, 'dg'); return putJ(env, 'draft:' + d.chat, d, 86400); }
  if (v !== 'center' && v !== 'side') return;
  d.clips.forEach(c => { c.grp = v; }); d.duoTo = v === 'center' ? 'side' : 'center'; d.step = 'duoadd'; d.at = Date.now(); await putJ(env, 'draft:' + d.chat, d, 86400);
  const left = limitFor(env, d) - d.clips.length;
  return say(env, d.chat, `${d.duoTo === 'side' ? 'Now send the 🍆 <b>cock</b> clips' : 'Now send the 👩 <b>babe</b> clips'} (up to ${left}, 2 or more look best). When every file has a 👍, tap <b>Done</b>.`, { reply_markup: { inline_keyboard: [[{ text: '✅ Done', callback_data: 'done' }]] } });
}
async function duoPick(env, q, L, k) {   // a number was tapped; true = changed
  const i = Number(q.data.split(':')[1]), c = L[i]; if (!c) return false; c.grp = c.grp === 'side' ? 'center' : 'side';
  await TG(env, 'editMessageReplyMarkup', { chat_id: q.message.chat.id, message_id: q.message.message_id, reply_markup: duoKb(L, k) }); return true;
}
async function fitClips(env, d, data, uid) {   // how many files fit the length behind that button (0 = not a length)
  const u = await getJ(env, 'user:' + uid), most = data === 'l:g' ? (u && u.gift ? u.gift.s : 0) : data === 'l:trial' ? trialFor(env, u) : data === 'l:lv' ? LV[lvOf(lvInit(u || {}).xp) - 1].s : data === 'l:happy' ? HAPPY_SECS
    : data === 'quick:go' ? (d.trial && !(u && u.trialUsed) ? trialFor(env, u) : (await happyFor(env, u)) ? HAPPY_SECS : LV[lvOf(lvInit(u || {}).xp) - 1].s) : Number(data.replace(/^l:f?/, '')) || 0;
  if (!most) return 0; const s = Math.min(most, songMax(env, d)); Object.defineProperty(d, '_s', { value: s, configurable: true, enumerable: false }); const tr = data === 'l:trial' || data === 'quick:go' && d.trial && !(u && u.trialUsed); Object.defineProperty(d, 'trialCap', { value: tr, configurable: true, enumerable: false }); return tr ? trialMax(env, s, d) : clipsFor(env, s, d);
}
function keepClips(d, n) {   // the first n; with two groups, a fair share of each
  if (!isDuo(d)) return d.clips.slice(0, n);
  const C = d.clips.filter(c => c.grp !== 'side').length, S = d.clips.length - C, a = Math.min(C, Math.max(Math.round(n / 2), n - S)), b = Math.min(S, n - a); let i = 0, j = 0;
  return d.clips.filter(c => c.grp === 'side' ? j++ < b : i++ < a);
}
async function askShape(env, d) {
  d.step = 'shape'; await putJ(env, 'draft:' + d.chat, d, 86400);
  return say(env, d.chat, `Style: <b>${esc(d.preset)}</b> ✔️ (${esc(await descOf(env, d.preset))})\nWhich format?${recShape(env) ? `\n👑 Recommended: <b>${SHAPES[recShape(env)][0]}</b>` : ''}`, { reply_markup: { inline_keyboard: recShape(env) ? [[{ text: SHAPES[recShape(env)][1] + ' ' + SHAPES[recShape(env)][0] + ' (recommended)', callback_data: 's:' + recShape(env) }], Object.keys(SHAPES).filter(k => k !== recShape(env)).map(k => ({ text: SHAPES[k][1] + ' ' + SHAPES[k][0], callback_data: 's:' + k }))] : [Object.keys(SHAPES).map(k => ({ text: SHAPES[k][1] + ' ' + SHAPES[k][0], callback_data: 's:' + k }))] } });
}

async function askLength(env, d) {
  d.step = 'length'; delete d.bonus; delete d.sb; await putJ(env, 'draft:' + d.chat, d, 86400);
  const max = d.own ? OWN_MAX : maxSecs(env), dur = Math.floor(d.song.dur || 0), fmt = x => x < 60 ? x + ' s' : (x % 60 ? (x / 60).toFixed(1) : x / 60) + ' min';
  const L = LENGTHS.filter(x => x <= max && (d.own || x >= minPaid(env)) && (!dur || x < dur - 3)), opts = L.map(x => ({ sec: x, label: fmt(x) }));
  if (d.own) opts.unshift({ sec: dur ? Math.max(5, Math.min(max, dur + 1)) : max, label: '🎵 Whole song' + (dur ? ' (' + Math.floor(dur / 60) + ':' + String(dur % 60).padStart(2, '0') + ')' : '') });   // +1: the last fraction of a second too
  const du = d.tester ? null : await getJ(env, 'user:' + d.user.id), dl = offPct(env, du); if (dl) d.deal = dl; else delete d.deal; const sb = d.own || d.tester ? 0 : comboPct(env, du); if (sb) d.sb = sb; await putJ(env, 'draft:' + d.chat, d, 86400);
  if (!d.own && dur && dur <= max && !L.includes(dur)) opts.push({ sec: dur, label: 'Whole song (' + (dur < 60 ? dur + ' s' : Math.floor(dur / 60) + ':' + String(dur % 60).padStart(2, '0')) + ')' });
  if (!opts.length) opts.push({ sec: Math.min(max, dur || max), label: fmt(Math.min(max, dur || max)) });
  const showP = per30(env) && !d.tester, per = sb ? 1 : 2, xs = o => sb ? bonusSecs(o.sec, sb, dur) : 0; const rows = []; for (let i = 0; i < opts.length; i += per) rows.push(opts.slice(i, i + per).map(o => ({ text: o.label + (xs(o) ? ` 🎁 +${xs(o)} s` : '') + (showP ? ' · ' + withDeal(premPrice(priceFor(env, o.sec), d.prem), dl) + '⭐' : ''), callback_data: 'l:' + o.sec })));
  let note = dl && dl !== dealFor(du) ? `\n🏆 Top level: <b>${dl}% off</b> (already in the prices below).` : dl ? `\n🔥 First-order deal: <b>${dl}% off</b> (already in the prices below).` : '';
  if (sb) note += `\n⛓ <b>Streak ×${du.combo.n}</b>: +${sb}% extra time for free, already added below.`;
  if (d.payOnly) { note += `\n💎 <b>${PREMIUM}</b> is our premium style: paid videos only, without the watermark.`; rows.push([{ text: '🎨 Pick another style', callback_data: 'l:style' }]); }
  if (levelsOn(env) && !d.tester && !d.custom && !d.payOnly) {
    const u = await getJ(env, 'user:' + d.user.id), cap = n => dur ? Math.min(n, dur) : n;
    const f = d.trial && !(u && u.trialUsed) ? null : await lvFree(env, u), hh = f ? await happyFor(env, u) : null;
    if (!f) rows.unshift([{ text: `🎁 ${cap(trialFor(env, u))} s · free trial`, callback_data: 'l:trial' }]);
    else if (!f.ok) note += '\n' + lvWhy(f) + ' You can pay for one now.';
    else if (styleLv(env, await allPresets(env), d.preset) > f.n) { note += `\n🔒 Free videos with <b>${esc(d.preset)}</b> need level ${styleLv(env, await allPresets(env), d.preset)}. Paid ones can use every style.`; rows.unshift([{ text: '🎨 Pick another style and make it free', callback_data: 'l:style' }]); }
    else { rows.unshift([{ text: `🎮 ${cap(f.s)} s free · level ${f.n}`, callback_data: 'l:lv' }]); note += `\n🎮 Level ${f.n}: free up to ${f.s} s, with a watermark. ${f.left} left today.`; }
    if (hh) rows.unshift([{ text: `🎉 ${cap(HAPPY_SECS)} s · happy hour, free`, callback_data: 'l:happy' }]);
  }
  const gf = giftOf(du, d); if (gf) { rows.unshift([{ text: `🎁 ${dur ? Math.min(gf.s, dur) : gf.s} s · your gift, no watermark`, callback_data: 'l:g' }]); }
  if (creditsOn(env) && per30(env) && !d.tester && !d.payOnly) {
    const u = await getJ(env, 'user:' + d.user.id), c = (u && u.credits) || 0;
    const fr = freeLens(env).filter(x => x <= c && (!dur || x <= dur + 3)), fmt2 = x => x < 60 ? x + ' s' : (x % 60 ? (x / 60).toFixed(1) : x / 60) + ' min';
    const frow = fr.map(x => ({ text: `🎁 ${fmt2(x)} free · ${x} credits`, callback_data: 'l:f' + x })), fRows = [];
    for (let i = 0; i < frow.length; i += 2) fRows.push(frow.slice(i, i + 2));
    rows.unshift(...fRows);
    if (d.trial) { const tu = await getJ(env, 'user:' + d.user.id), ts = dur ? Math.min(trialFor(env, tu), dur) : trialFor(env, tu); rows.unshift([{ text: `🎁 ${ts} s · free trial`, callback_data: 'l:trial' }]); }
    const hh = d.trial ? null : await happyFor(env, u); if (hh) rows.unshift([{ text: `🎉 ${dur ? Math.min(HAPPY_SECS, dur) : HAPPY_SECS} s · happy hour, free`, callback_data: 'l:happy' }]);
    const nx = freeLens(env).find(x => x > c);
    note += fr.length ? `\n🎁 You have ${c} credits: pick a free length above, or pay and keep saving${nx ? ` (${nx} credits = ${fmt2(nx)} free)` : ''}.` : `\n🎁 You have ${c} credit${c === 1 ? '' : 's'}; at ${FREE_SECS} you can get a ${FREE_SECS} s video for free (/daily, /invite).`;
  }
  return say(env, d.chat, `Format: <b>${SHAPES[d.shape][0]}</b> ✔️ How long should the video be?${d.own ? '\n🎬 Your own edit: free, no watermark' : d.tester ? '\n🧪 Tester: free' : per30(env) ? `\n(${premPrice(per30(env), d.prem)}⭐ for every 30 s)` : ''}\n${d.own ? 'If you pick a part, it uses the one you marked, or the best part with the drop in the middle.' : 'The best part of your song, with the drop in the middle, is used.'}${note}`, { reply_markup: { inline_keyboard: rows } });
}

async function askSpeed(env, d) {
  if (d.tester) { d.priority = false; return checkout(env, d); }   // testers: free, normal place in the queue
  d.step = 'speed'; await putJ(env, 'draft:' + d.chat, d, 86400);
  const ahead = (await listOpen(env)).filter(o => o.status === 'queued' || o.status === 'rendering').length, base = withDeal(basePrice(env, d), d.deal || 0), fast = withDeal(basePrice(env, d) + prio(env), d.deal || 0);
  return say(env, d.chat, `Length: <b>${d.seconds} s</b> ✔️ ${ahead ? `There ${ahead === 1 ? 'is 1 order' : 'are ' + ahead + ' orders'} in the queue right now.` : 'The queue is empty right now.'}\nWant to skip the line?`, { reply_markup: { inline_keyboard: [[{ text: `Standard${base ? ' · ' + base + '⭐' : ''}`, callback_data: 'k:0' }], [{ text: `⚡ Skip the line · ${fast}⭐`, callback_data: 'k:1' }]] } });
}

// ⭐ media ratings. A clip carries r = { s: stars 1-5, p: 1 calm / 2 medium / 3 hard, x: how explicit 0-5, off: leave it out }; 'ratings' remembers them by file for next time
const cleanRate = r => { if (!r || typeof r !== 'object') return null; const o = {}, n = (v, a, z) => v !== null && v !== '' && Number.isInteger(Number(v)) && Number(v) >= a && Number(v) <= z; if (n(r.s, 1, 5)) o.s = Number(r.s); if (n(r.p, 1, 3)) o.p = Number(r.p); if (n(r.x, 0, 5)) o.x = Number(r.x); if (r.off === true) o.off = true; return Object.keys(o).length ? o : null; };
async function askRate(env, d) {
  d.step = 'rate'; await putJ(env, 'draft:' + d.chat, d, 86400); const n = d.clips.filter(c => c.r).length, app = env.APP_URL + (env.APP_URL.includes('?') ? '&' : '?') + 'api=' + encodeURIComponent(ORIGIN) + '&rate=draft';
  return say(env, d.chat, `⭐ <b>Rate your media first?</b>\n\nTap Calm, Medium or Hard for each one, and it goes in that part of the song. Works on a helper's PC too.${n ? `\n\n✓ ${n} of ${d.clips.length} rated already.` : ''}`, { reply_markup: { inline_keyboard: [[{ text: n ? '⭐ Change my ratings' : '⭐ Rate my media', web_app: { url: app } }], [{ text: n ? '🤝 Send it like this' : '⏭ Skip and send', callback_data: 'rt:go' }]] } });
}
async function checkout(env, d) {
  if (d.own && !d.tpl && !d.rateOk) return askRate(env, d); delete d.rateOk;
  d.step = 'pay';
  const price = totalFor(env, d);
  if (price <= 0) { await env.ORDERS.delete('draft:' + d.chat); return placeOrder(env, d); }
  await putJ(env, 'draft:' + d.chat, d, 86400);
  const pu = await getJ(env, 'user:' + d.user.id); if (pu && !everPaid(pu) && !pu.starsHelp) { pu.starsHelp = Date.now(); await putJ(env, 'user:' + pu.id, pu); await say(env, d.chat, STARS_HELP); }
  return TG(env, 'sendInvoice', { chat_id: d.chat, title: 'Music video', description: `${d.priority ? '⚡ ' : ''}${d.seconds || ''} s, ${d.preset}, ${SHAPES[d.shape || 'v'][0]}: "${d.song.name}" with ${d.clips.length} clips`.slice(0, 255), payload: d.id, currency: 'XTR', prices: [{ label: `Music video, ${d.seconds} s${d.priority ? ', skip the line' : ''}`, amount: price }] });
}

// the free-video banner: free.jpg next to the Mini App on GitHub Pages, or PROMO_IMAGE to use another picture
const promoImg = (env, lang) => env.PROMO_IMAGE || String(env.APP_URL || '').split(/[?#]/)[0].replace(/[^/]*$/, '') + (lang && lang !== 'en' ? 'free-' + lang + '.jpg' : 'free.jpg');
// the text people see on the empty chat screen before they press Start ("What can this bot do?") and on the bot's profile; updated by itself when the trial or its length changes
async function syncDesc(env) {   // per language too: Telegram shows each person the version for their app language (others get English)
  const free = trialOn(env), ts = trialSecs(env), tc = trialClips(env);
  const sets = { en: [(free ? `🎁 YOUR FIRST VIDEO IS FREE!\n${ts} s · up to ${tc} photos or videos · no payment\n\n` : '') + '🎬 Send a song and your photos or videos: we cut them into a music video synced to the beat.\n\n👇 Press START to make yours', free ? '🎁 First video FREE · music videos cut to the beat of your song' : 'Music videos cut to the beat of your song'] };
  for (const l of Object.keys(DESC_TR)) { const d = DESC_TR[l]; sets[l] = [(free ? d[0].replace('{1}', ts).replace('{2}', tc) : '') + d[1], free ? d[2] : d[3]]; }
  const imgOff = env.CUSTOM_IMAGE === '0' || !!(await ciConf(env)).off;
  const keep = k => !((k === 'custom' && !customOn(env)) || (k === 'image' && imgOff) || (['daily', 'invite'].includes(k) && !creditsOn(env) && !levelsOn(env)) || (k === 'credits' && !creditsOn(env)) || (['level', 'shop'].includes(k) && !levelsOn(env)));
  const cmds = l => CMD_KEYS.map((k, i) => ({ command: k, description: (l === 'en' ? CMD_EN : CMD_TR[l])[i] })).filter(c => keep(c.command));
  const key = await sha(JSON.stringify([sets, cmds('en'), cmds('es')]) + '|v2');
  if (await env.ORDERS.get('meta:desc') === key) return;
  let ok = true;
  for (const l of Object.keys(sets)) {
    const lc = l === 'en' ? {} : { language_code: l };
    const a = await TG(env, 'setMyDescription', Object.assign({ description: sets[l][0].slice(0, 512) }, lc)), b = await TG(env, 'setMyShortDescription', Object.assign({ short_description: sets[l][1].slice(0, 120) }, lc)), c = await TG(env, 'setMyCommands', Object.assign({ commands: cmds(l) }, lc));
    ok = ok && !!(a && a.ok && b && b.ok && c && c.ok);
  }
  if (ok) await env.ORDERS.put('meta:desc', key);
}

const TERMS = `📋 <b>Before your first video</b>

By continuing you confirm that:
• You only send photos, videos and music you own or have permission to use
• Every person shown in your media is <b>18 or older</b> and agreed to be in it
• Nothing you send is illegal or shows someone without their consent

Our team can see the files you send, to check them and make your video.
We can decline any order. Breaking these rules gets you blocked.`;
async function askClips(env, d) {   // the song is in: ask for the photos/videos, or go on if they're already here
  d.step = 'clips'; d.clips = d.clips || []; d.at = Date.now(); await putJ(env, 'draft:' + d.chat, d, 86400); await fnStep(env, d.user && d.user.id, 'song');
  const kb = [[{ text: '✅ Done', callback_data: 'done' }]];
  if (d.song.video && !d.clips.some(c => c.file_id === d.song.file_id)) kb.unshift([{ text: '🎬 Use that video as my clip too', callback_data: 'clipsong' }]);
  if (d.clips.length) return say(env, d.chat, `✅ Got the song 🎵 Files saved so far: <b>${d.clips.length}</b>. Send more, or tap <b>Done</b>.`, { reply_markup: { inline_keyboard: kb } });
  return say(env, d.chat, `✅ Got the song 🎵\n\n📸 <b>Now send your photos or videos</b> (up to ${limitFor(env, d)}, several at once is fine). Even one video is enough.\nEach one gets a 👍 when it's saved. Then tap <b>Done</b>.`, { reply_markup: { inline_keyboard: d.song.video ? kb : kb } });
}
async function startOrder(env, chat, from, custom) {
  if (custom && !customOn(env)) return;
  const u = await onStart(env, from, '');   // make sure every customer has a record (credits, invites)
  if (!u.agreed && !isOwner(env, from.id)) return say(env, chat, TERMS, { reply_markup: { inline_keyboard: [[{ text: '✅ I agree', callback_data: custom ? 'agree:c' : 'agree:o' }]] } });
  const tester = !custom && !!u.tester, gift = giftOf(u, { custom, tester }), trial = !custom && !tester && !gift && trialOn(env) && !u.trialUsed;
const hh = custom || trial || tester ? null : await happyFor(env, u), lf = custom || trial || tester ? null : await lvFree(env, u);
  const d = { id: newId(), chat, user: { id: from.id, first_name: from.first_name, username: from.username }, step: 'song', clips: [], created: Date.now(), at: Date.now(), custom: !!custom, trial, tester, first: !tester && isFirst(u, { custom }), freeS: custom || tester ? 0 : gift ? gift.s : freeSecs(env, u, trial, hh, lf) };
  await putJ(env, 'draft:' + chat, d, 86400); await fnStep(env, from.id, 'open');
  return say(env, chat, (custom ? '✨ <b>Custom edit</b>\n' : '') + (gift ? `🎁 <b>Your gift:</b> ${gift.s} s, any style, no watermark.\n\n` : trial ? `🎁 <b>Your first video is free!</b> ${trialFor(env, u)} s with up to ${limitFor(env, d)} photos or videos.\n\n` : hh ? `🎉 <b>Happy hour:</b> this one can be free (${HAPPY_SECS} s).\n\n` : lf ? (lf.ok ? `🎮 <b>Level ${lf.n}:</b> this one can be free, up to ${lf.s} s (${lf.left} left today).\n\n` : lvWhy(lf) + ' You can pay for one now.\n\n') : '') + (d.first && ((await getJ(env, 'songs')) || []).length ? '🎵 <b>Pick a song</b> 👇\nOr send us your own: an MP3, or any video with music in it.\n\nNext you send your photos or videos. /cancel to stop.' : '🎵 <b>Send us the song</b>\n• an MP3 or audio file\n• or a video with music: a screen recording works too, we use its sound\n• or forward a song from any Telegram chat\n\nPhotos and videos can come before or after, in any order. /cancel to stop.'), { reply_markup: { inline_keyboard: await songKb(env, d) } });
}

// the video's real size and length (sent by the Station): without them Telegram guesses the shape and shows it squashed or stretched
const vmeta = url => { const w = Math.round(Number(url.searchParams.get('w')) || 0), h = Math.round(Number(url.searchParams.get('h')) || 0), d = Math.round(Number(url.searchParams.get('d')) || 0); return w > 0 && h > 0 ? { width: w, height: h, duration: d } : null; };
// ---- channel copies: a video delivered without the full watermark gets a watermarked twin, used only when it's posted to a channel
const sentId = r => { const x = r && r.result; const f = x && (x.video || x.document || x.animation); return f && f.file_unique_id; };
async function noteSent(env, id, r) { const u = sentId(r); if (u) await env.ORDERS.put('bc:last:' + id, u, { expirationTtl: 86400 }); }
async function channelCopy(env, msg) { const v = msg && (msg.video || msg.document || msg.animation); return v && v.file_unique_id ? await getJ(env, 'bcopy:' + v.file_unique_id) : null; }
async function sendFile(env, chat, blob, name, caption, markup, thread, meta) {
  if (Number(chat) > 0 && (caption || markup)) { const l0 = await localize(env, 'sendVideo', { chat_id: chat, caption, reply_markup: markup }); caption = l0.caption; markup = l0.reply_markup; }
  const send = async asVideo => {
    const fd = new FormData();
    fd.append('chat_id', String(chat)); if (meta && meta.silent) fd.append('disable_notification', 'true'); if (thread) fd.append('message_thread_id', String(thread)); if (caption) fd.append('caption', caption); if (markup) fd.append('reply_markup', JSON.stringify(markup));
    if (asVideo) { fd.append('video', blob, name); fd.append('supports_streaming', 'true'); if (meta && meta.width) { fd.append('width', String(meta.width)); fd.append('height', String(meta.height)); if (meta.duration) fd.append('duration', String(meta.duration)); } } else { fd.append('document', blob, name); if (meta && meta.asDoc) fd.append('disable_content_type_detection', 'true'); }
    return (await fetch(`https://api.telegram.org/bot${tok(env)}/${asVideo ? 'sendVideo' : 'sendDocument'}`, { method: 'POST', body: fd })).json();
  };
  if (/\.(mp4|mov)$/i.test(name) && !(meta && meta.asDoc)) { const r = await send(true); if (r.ok) return r; }   // MOV usually works as a video too; if not, it goes as a file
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
    async fresh(k) { if (!pending.has(k)) cache.delete(k); return S.get(k); },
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
  async scheduled(ev, env, ctx) {   // a Cron Trigger (every 10 min): follow-ups go out even when no Station is open
    const raw = env.ORDERS, st = await openStore(env);   // the same storage the bot uses (D1), saved at the end
    const ev2 = st ? Object.assign({}, env, { ORDERS: st, _store: st.kind, RAW_KV: raw }) : env;
    try { await st.put('cron:at', String(Date.now())); } catch (e) {}
    const mineFirst = Math.floor((ev && ev.scheduledTime || Date.now()) / 600000) % 2 === 1; if (mineFirst) { try { await followups(ev2); } catch (e) { console.log('followups', e && e.message); } }
    try { await freeStalled(ev2); } catch (e) { console.log('stalled', e && e.message); }
    try { await lostBtns(ev2); } catch (e) { console.log('buttons', e && e.message); }
    try { await rvCatch(ev2); } catch (e) { console.log('reviewers', e && e.message); }
    try { await nightRun(ev2); } catch (e) { console.log('night', e && e.message); }
    try { await sweepGone(ev2); } catch (e) { console.log('sweep', e && e.message); }
    try { await awayTell(ev2); } catch (e) { console.log('away', e && e.message); }
    try { await remindYou(ev2); } catch (e) { console.log('remind', e && e.message); }
    try { await annRun(ev2); } catch (e) { console.log('announce', e && e.message); }
    if (st) try { await st.flush(); } catch (e) { console.log('save', e && e.message); }
    if (!mineFirst) try { await idxdFix(ev2); } catch (e) { console.log('idxd', e && e.message); }   // last: the heaviest one
    finally { if (st) try { await st.flush(); } catch (e) { console.log('save failed', e && e.message); } }
  },
  async fetch(req, env, ctx) {
    CTX = ctx || null;
    let st = null;
    try { st = await openStore(env); if (st) env = Object.assign({}, env, { ORDERS: st, _store: st.kind, RAW_KV: env.ORDERS }); return await handle(req, env); }
    catch (e) {
      if (isKvLimit(e)) return text(req, `Cloudflare's free daily storage limit is used up. The bot is paused until 00:00 UTC (about ${untilReset()}).`, 503);
      return text(req, 'Error: ' + (e && e.message || e), 500);
    }
    finally { if (st) try { await st.flush(); } catch (e) { console.log('save failed', e && e.message); } }
  }
};

const HOOK_UPD = ['message', 'callback_query', 'pre_checkout_query', 'channel_post', 'my_chat_member'];
const hdJob = async (env, url) => { const o = url.searchParams.get('order') ? await getJ(env, 'order:' + url.searchParams.get('order')) : null; return o && (o.hdc || o.own) ? o : null; };
const hdKeep = (env, ho, last, v) => { const k = ho ? (ho.hdc && ho.hdc !== 'x' ? ho.hdc : ho.hdc ? '' : ho.id) : last && last.k ? 'mine:' + last.k : ''; return k ? putJ(env, 'hdc:' + k, v, v.t ? FULL_KEEP : MINE_KEEP) : null; };
async function hdJobDone(env, o) { if (!o || !o.hdc) return; o.status = 'done'; o.delivered = o.renderedAt = Date.now(); await saveOrder(env, o); }
const FULL_PARTS = 22, FULL_KEEP = 7 * 86400;   // a free Worker may make 50 requests per visit, and each piece takes two
// /v/<token> = a page to watch and save the video, /v/<token>/file = the video itself, read from Telegram piece by piece
async function fullLink(req, env, path) {
  const m = path.match(/^\/v\/([0-9a-f]{40})(\/file)?$/), F = m && await getJ(env, 'full:' + m[1]), H = { 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'private, no-store' };
  let whole = !!F; if (F) for (let j = 0; j < F.n; j++) if (!F.ids[j]) whole = false;
  if (!whole) return new Response('This link has expired. Render the edit again to get a new one.', { status: 404, headers: Object.assign({ 'Content-Type': 'text/plain; charset=utf-8' }, H) });
  if (!m[2]) return new Response(fullPage(F), { headers: Object.assign({ 'Content-Type': 'text/html; charset=utf-8' }, H) });
  let a = 0, z = F.size - 1; const rg = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('Range') || '');
  if (rg && (rg[1] || rg[2])) { if (rg[1]) { a = Number(rg[1]); if (rg[2]) z = Math.min(z, Number(rg[2])); } else a = Math.max(0, F.size - Number(rg[2])); }
  Object.assign(H, { 'Content-Type': F.ext === 'mov' ? 'video/quicktime' : 'video/mp4', 'Accept-Ranges': 'bytes', 'Content-Disposition': (/[?&]dl=1/.test(req.url) ? 'attachment' : 'inline') + `; filename="rhythmgen-edit.${F.ext}"` });
  if (a > z) { H['Content-Range'] = 'bytes */' + F.size; return new Response(null, { status: 416, headers: H }); }
  const len = z - a + 1, part = !!(rg && (rg[1] || rg[2])); H['Content-Length'] = String(len); if (part) H['Content-Range'] = `bytes ${a}-${z}/${F.size}`;
  if (req.method === 'HEAD') return new Response(null, { status: part ? 206 : 200, headers: H });
  const open = async i => {   // piece i, only the bytes asked for
    const from = Math.max(0, a - i * F.ps), full = Math.min(F.ps, F.size - i * F.ps), to = Math.min(full - 1, z - i * F.ps), g = await TG(env, 'getFile', { file_id: F.ids[i] }); if (!g.ok) throw new Error('getFile: ' + g.description);
    const cut = from > 0 || to < full - 1, r = await fetch(`https://api.telegram.org/file/bot${tok(env)}/${g.result.file_path}`, cut ? { headers: { Range: `bytes=${from}-${to}` } } : {}); if (!r.ok) throw new Error('piece ' + i + ': ' + r.status);
    if (!cut || r.status === 206) return r.body;
    let at = 0; return r.body.pipeThrough(new TransformStream({ transform(c, ctl) { const s = Math.max(0, from - at), e = Math.min(c.byteLength, to + 1 - at); at += c.byteLength; if (e > s) ctl.enqueue(c.subarray(s, e)); } }));   // the server ignored the range
  };
  const first = Math.floor(a / F.ps), end = Math.floor(z / F.ps), b0 = await open(first), pipe = typeof FixedLengthStream === 'function' ? new FixedLengthStream(len) : new TransformStream();
  const run = (async () => { try { for (let i = first; i <= end; i++) await (i === first ? b0 : await open(i)).pipeTo(pipe.writable, { preventClose: true }); await pipe.writable.close(); } catch (e) { try { await pipe.writable.abort(e); } catch (e2) {} } })();
  if (CTX && CTX.waitUntil) CTX.waitUntil(run);
  return new Response(pipe.readable, { status: part ? 206 : 200, headers: H });
}
const fullPage = F => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex"><title>Your edit</title>
<style>*{box-sizing:border-box}body{margin:0;min-height:100vh;background:#0d0d12;color:#f2f2f5;font:16px/1.45 system-ui,-apple-system,sans-serif;display:flex;flex-direction:column;align-items:center;gap:14px;padding:18px 16px calc(24px + env(safe-area-inset-bottom))}video{max-width:100%;max-height:62vh;border-radius:12px;background:#000}button,a.b{display:block;width:100%;max-width:420px;padding:15px;border:0;border-radius:12px;font:600 17px system-ui,-apple-system,sans-serif;text-align:center;text-decoration:none;color:#fff;background:#ff7a1a}a.b{background:#24242e}button:disabled{opacity:.75}p{margin:0;color:#a9a9b6;max-width:420px;text-align:center;font-size:14px}</style>
<video controls playsinline preload="metadata"></video><button id="s">Save to Photos</button><a class="b" href="#" id="d">Download the file</a><p id="m">${Math.round(F.size / 1048576)} MB${F.w ? ` · ${F.w}×${F.h}` : ''} · full quality</p>
<script>
var U=location.pathname.replace(/\\/$/,'')+'/file',B=document.getElementById('s'),M=document.getElementById('m'),V=document.querySelector('video'),file=null,N='rhythmgen-edit.${F.ext}',T='${F.ext === 'mov' ? 'video/quicktime' : 'video/mp4'}';
V.src=U;document.getElementById('d').href=U+'?dl=1';
var can=false;try{can=!!navigator.canShare&&navigator.canShare({files:[new File(['x'],N,{type:T})]});}catch(e){}
if(!can)B.style.display='none';
function share(){navigator.share({files:[file]}).then(function(){M.textContent='Done.';}).catch(function(e){if(e.name!=='AbortError')M.textContent='Your phone did not allow it. Use “Download the file” instead.';});}
B.onclick=async function(){
  if(file)return share();
  B.disabled=true;V.pause();
  try{var r=await fetch(U);if(!r.ok)throw new Error(await r.text());var rd=r.body.getReader(),c=[],g=0;for(;;){var x=await rd.read();if(x.done)break;c.push(x.value);g+=x.value.length;B.textContent='Getting it… '+Math.floor(g*100/${F.size})+'%';}
    if(g!==${F.size})throw new Error('The download stopped early.');
    file=new File(c,N,{type:T});B.textContent='Ready: tap to save';M.textContent='Then choose “Save Video”.';}
  catch(e){B.textContent='Save to Photos';M.textContent=e.message+' Try again.';}
  B.disabled=false;
};
</script></html>`;
async function handle(req, env) {
  {
    const url = new URL(req.url), path = url.pathname; ORIGIN = url.origin;
    if (env.ORDERS) { if (Date.now() - CFG.at > 30000) { try { const [md, hb] = await Promise.all([env.ORDERS.get('mode'), env.ORDERS.get('hub')]); CFG = { at: Date.now(), pc: md === 'pc', hub: hb || '' }; } catch (e) {} } env = Object.assign({}, env, { _pc: CFG.pc, _hub: CFG.hub }); }
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });

    if (path.startsWith('/v/') && env.ORDERS) return fullLink(req, env, path);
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
      const a = await TG(env, 'setWebhook', { url: url.origin + '/tg', secret_token: sec, allowed_updates: HOOK_UPD, max_connections: 1 });   // one at a time: album photos never overwrite each other
      await env.ORDERS.delete('meta:desc'); await syncDesc(env);
      const b = await TG(env, 'setChatMenuButton', { chat_id: Number(env.OWNER_ID), menu_button: { type: 'web_app', text: 'RhythmForge', web_app: { url: app } } });
      const c = await TG(env, 'setMyCommands', { commands: [{ command: 'order', description: 'Order a music video' }, { command: 'custom', description: 'Custom edit, made by hand' }, { command: 'daily', description: 'Claim your free daily credit' }, { command: 'invite', description: 'Invite friends, get credits' }, { command: 'credits', description: 'My credits' }, { command: 'status', description: 'My orders' }, { command: 'cancel', description: 'Cancel' }, { command: 'rules', description: 'What you can send' }, { command: 'help', description: 'All commands' }, { command: 'language', description: 'Change language' }, { command: 'image', description: 'Custom image' }] });
      try { await TG(env, 'setMyCommands', { scope: { type: 'chat', chat_id: Number(env.OWNER_ID) }, commands: [{ command: 'admin', description: 'All your commands' }, { command: 'top', description: 'Top spenders and inviters' }, { command: 'user', description: 'A customer: /user USER_ID' }, { command: 'stats', description: 'How many people use the bot' }, { command: 'early', description: 'First people who joined (+ thank-you credits)' }, { command: 'help', description: 'Customer commands + yours' }, { command: 'orders', description: 'Open orders' }, { command: 'images', description: 'Open custom images (/images off, /images on)' }, { command: 'imagetexts', description: 'Change the custom image texts' }, { command: 'station', description: 'Private link to render from a computer' }, { command: 'clearqueue', description: 'Remove all unfinished orders' }, { command: 'here', description: '(in a group) open a topic per order there' }, { command: 'blocked', description: 'Blocked customers' }, { command: 'pinlink', description: 'Pin the 18+ link in your public channel' }, { command: 'styles', description: 'Your own styles' }, { command: 'give', description: 'Give credits: /give USER_ID N' }, { command: 'mine', description: 'Your own edit: what is in it' }, { command: 'newedit', description: 'Your own edit: start over' }, { command: 'order', description: 'Test an order' }, { command: 'status', description: 'Order status' }] }); } catch (e) {}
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
      if (await env.ORDERS.get('meta:hook') !== '2') { const h = await TG(env, 'setWebhook', { url: url.origin + '/tg', secret_token: sec, allowed_updates: HOOK_UPD, max_connections: 1 }); if (h.ok) await env.ORDERS.put('meta:hook', '2'); }   // once: also hear when someone blocks the bot
      return new Response('ok');
    }

    if (path === '/api/release' && req.method === 'POST') {   // a Station's page is closing: its order is free right away (the sign-in is in the body, so browsers can send it while closing)
      let b = {}; try { b = JSON.parse(await req.text()); } catch (e) {}
      const ks = b.key ? await sha(String(b.key)) : '', iu = !b.key && b.init ? await checkInit(env, b.init) : null;
      if (!(iu && isOwner(env, iu.id)) && !(ks && (ks === await env.ORDERS.get('station') || ks === await env.ORDERS.get('station:helper') || (await helpersOf(env)).some(h => h.sha === ks)))) return text(req, 'No.', 403);
      const o = b.order && b.by ? await getJ(env, 'order:' + b.order) : null;
      if (o && o.status === 'rendering' && o.claim === b.by) { o.status = 'queued'; delete o.claim; await saveOrder(env, o); await env.ORDERS.delete('beat:' + o.id); }
      return json(req, { ok: true });
    }

    if (path.startsWith('/api/')) {
      let user = await checkInit(env, req.headers.get('X-Init-Data'));
      const sk = req.headers.get('X-Station-Key');
      let helper = false, helperId = '';
      if (!user && sk) {
        const h = await env.ORDERS.get('station'), hh = await env.ORDERS.get('station:helper'), ks = await sha(sk);
        if (h && h === ks) user = { id: Number(env.OWNER_ID), first_name: 'Station' };
        else if (hh && hh === ks) { user = { id: Number(env.OWNER_ID), first_name: 'Helper' }; helper = true; }
        else { const HL = await helpersOf(env), hx = HL.find(x => x.sha && x.sha === ks); if (hx) { user = { id: Number(env.OWNER_ID), first_name: 'Helper' }; helper = true; helperId = hx.id; if (path === '/api/ping' || path === '/api/queue') await helperSeen(env, hx.id, path === '/api/queue', url.searchParams); } }
        if (!user) return text(req, 'This Station link is no longer valid. Ask the bot\'s owner for a new one.', 401);
      }
      // A helper link only renders: it gets waiting orders without names, notes or song titles, and only the files of those orders. Everything not listed here is refused.
      if (helper) {
        if (url.searchParams.get('hv') !== '2') return text(req, 'This page was updated. Press Ctrl+Shift+R to reload it.', 403);   // an old copy of the page still had the editor
        const no = () => text(req, 'A helper link can\'t do this. Only the owner can.', 403), id = url.searchParams.get('order') || url.searchParams.get('id') || '';
        if (!(['/api/me', '/api/orders', '/api/queue', '/api/ping', '/api/styles', '/api/mode', '/api/note', '/api/file', '/api/mark', '/api/send', '/api/brandcopy', '/api/resultpart'].includes(path) || path.startsWith('/api/hd/')) || url.searchParams.get('mine') || id === 'mine') return no();
        const live = o => o && ['queued', 'rendering'].includes(o.status) && !o.unseen && !o.hdc;   // files you haven't seen from someone new stay on your own computer
        if (path === '/api/mode') return json(req, { ok: true, pc: (await env.ORDERS.get('mode')) === 'pc', maxClips: maxClips(env) });   // how many files customers can send stays your choice
        if (path === '/api/mark' || path === '/api/send') { if (!live(await getJ(env, 'order:' + id))) return no(); }
        if (path === '/api/file' && !(await listOpen(env)).some(o => live(o) && ((o.song && o.song.file_id === id) || (o.clips || []).some(c => c.file_id === id && !c.declined)))) return no();
      }
      if (!user) return text(req, 'Open RhythmForge from the bot again (sign-in expired).', 401);
      const owner = isOwner(env, user.id);
      if (path === '/api/me') return json(req, { owner, helper, name: user.first_name, bot: owner ? await botName(env) : '' });
      if (!owner) return text(req, 'Only the owner can do this.', 403);
      if (path === '/api/hold') { const h = await env.ORDERS.get('mine:hold'); return json(req, { state: h || 'none', job: h === 'ba' ? await promoJob(env, 'mine') : null }); }
      if (path === '/api/orders') { const SM = await songSecs(env), pj = !helper && (await getJ(env, 'promoq') || []).length ? await promoJob(env) : null; if (helper) { const HO = await listOpen(env); return json(req, { earn: helperId ? await helperMoney(env, helperId, HO) : null, orders: HO.filter(o => ['queued', 'rendering'].includes(o.status) && !o.unseen && !o.hdc).map(o => forHelper(withSecs(SM, withMark(env, o)))), maxSeconds: maxSecs(env), mine: null, promo: null, helper }); } return json(req, { orders: (await listOpen(env, 20)).slice(0, 50).map(o => withSecs(SM, withMark(env, o))), maxSeconds: maxSecs(env), mine: helper ? null : withSecs(SM, await getJ(env, 'mine')), promo: pj, helper }); }
      if (path === '/api/ping') { const off = url.searchParams.get('on') === '0', by = (url.searchParams.get('by') || '').slice(0, 40), cur = (url.searchParams.get('cur') || '').slice(0, 20), was = await getJ(env, 'station:seen');
        if (!(off && was && was.by && by && was.by !== by && Date.now() - was.at < 3 * 60000)) await putJ(env, 'station:seen', { at: Date.now(), off, by });   // one of several Stations stopping doesn't make you offline
        if (cur && by) await putJ(env, 'beat:' + cur, { at: Date.now(), by }, 86400);
        return json(req, { ok: true }); }   // the Station checks in every minute
      if (path === '/api/songs') {   // the songs customers can pick, for the Station
        const S = await mySongs(env); return json(req, { songs: S.M.concat(S.P).map(x => ({ k: x.k, name: x.name, dur: x.dur || 0, file_id: x.file_id, sections: x.sections || null, bpm: x.bpm, own: S.M.includes(x) || undefined })) });
      }
      if (path === '/api/styles') return json(req, { styles: await myStyles(env) });
      if (path === '/api/styles/save' && req.method === 'POST') {
        const name = (url.searchParams.get('name') || '').replace(/[<>]/g, '').trim().slice(0, 40), desc = (url.searchParams.get('desc') || '').replace(/[<>]/g, '').trim().slice(0, 140);
        if (!name) return text(req, 'A name is needed.', 400);
        if (presets(env).includes(name) || ALL_PRESETS.includes(name) || name === PREMIUM) return text(req, 'That name is taken by a built-in style.', 400);
        let settings; try { settings = JSON.parse(await req.text()); } catch (e) { return text(req, 'Bad settings.', 400); }
        const st = await myStyles(env); st[name] = { s: settings, d: desc, at: Date.now() }; await putJ(env, 'styles', st);
        return json(req, { ok: true, count: Object.keys(st).length });
      }
      if (path === '/api/styles/del') { const st = await myStyles(env); delete st[url.searchParams.get('name') || '']; await putJ(env, 'styles', st); return json(req, { ok: true }); }
      // ♩ a corrected tempo (0 = the detected one; kept as 0 on an order whose list song has its own)
      const setBpm = (x, SM) => { if (!url.searchParams.has('bpm')) return; const v = Number(url.searchParams.get('bpm')); if (v >= 30 && v <= 300) x.bpm = Math.round(v * 1000) / 1000; else if (SM && (songFor(SM, x.song) || {}).bpm) x.bpm = 0; else delete x.bpm; };
      const setPart = x => {   // 🎯 the part of the song shown in the panel (start in seconds; for your own edit also its length)
        const f = Number(url.searchParams.get('from')), l = Number(url.searchParams.get('len')); if (!url.searchParams.has('from') || !isFinite(f) || f < 0) return;
        x.from = Math.round(f * 1000) / 1000; if (x.clips && !x.user && l > 0) x.partLen = l;
        if (x.own && l > 0) x.seconds = Math.min(OWN_MAX, Math.max(5, Math.ceil(l)));   // your own edit sent to a helper: also its length
      };
      if (path === '/api/sections' && req.method === 'POST') {   // hand-set calm/medium/hard sections for one order (or your edit); [] = automatic again
        let L; try { L = JSON.parse(await req.text()); } catch (e) { return text(req, 'Bad sections.', 400); }
        L = (Array.isArray(L) ? L : []).filter(x => x && isFinite(x.t) && ['quiet', 'mid', 'high'].includes(x.level)).slice(0, 300).map(x => ({ t: Math.max(0, Math.round(x.t * 1000) / 1000), level: x.level }));
        const id = url.searchParams.get('order') || '';
        if (id.startsWith('song:')) {   // a song of your list: for everyone who uses it
          const MS = await mySongs(env), S = MS.M.some(x => x.k === id.slice(5)) ? MS.M : MS.P, x = S.find(x => x.k === id.slice(5)); if (!x) return text(req, 'That song is no longer in your list.', 404);
          if (L.length) x.sections = L; else delete x.sections; setBpm(x); await putJ(env, S === MS.M ? 'songs:own' : 'songs', S); return json(req, { ok: true, n: L.length });
        }
        const SM2 = await songSecs(env), auto = (o) => { if (secsFor(SM2, o.song)) o.sections = []; else delete o.sections; };   // 🤖 Automatic on one order of a list song: really automatic, not the list's
        if (id === 'mine') { const b = await getJ(env, 'mine'); if (!b) return text(req, 'No edit in progress.', 404); setPart(b); setBpm(b, SM2); if (L.length) b.sections = L; else auto(b); await putJ(env, 'mine', b, 7 * 86400); return json(req, { ok: true }); }
        const o = await getJ(env, 'order:' + id); if (!o) return text(req, 'Order not found.', 404);
        setPart(o); setBpm(o, SM2); if (L.length) o.sections = L; else auto(o); await saveOrder(env, o); return json(req, { ok: true, n: L.length });
      }
      if (path === '/api/cuts' && req.method === 'POST') {   // ✂ your own cut marks (seconds into the song) for one order or your edit; [] = automatic cuts again
        let L; try { L = JSON.parse(await req.text()); } catch (e) { return text(req, 'Bad cuts.', 400); }
        L = (Array.isArray(L) ? L : []).map(Number).filter(t => isFinite(t) && t > 0).map(t => Math.round(t * 1000) / 1000).sort((a, b) => a - b).slice(0, 3000);
        const id = url.searchParams.get('order');
        if (id === 'mine') { const b = await getJ(env, 'mine'); if (!b) return text(req, 'No edit in progress.', 404); setPart(b); setBpm(b, await songSecs(env)); if (L.length) b.cuts = L; else delete b.cuts; await putJ(env, 'mine', b, 7 * 86400); return json(req, { ok: true }); }
        const o = await getJ(env, 'order:' + id); if (!o) return text(req, 'Order not found.', 404);
        setPart(o); setBpm(o, await songSecs(env)); if (L.length) o.cuts = L; else delete o.cuts; await saveOrder(env, o); return json(req, { ok: true, n: L.length });
      }
      if (path === '/api/rates') {   // ⭐ rate the media of an order, of My edit, or of the edit you're sending to a helper (draft)
        const id = url.searchParams.get('order') || '', key = id === 'mine' ? 'mine' : id === 'draft' ? 'draft:' + env.OWNER_ID : 'order:' + id, x = await getJ(env, key); if (!x || (id === 'draft' && !(x.own && x.step === 'rate'))) return text(req, id === 'draft' ? 'This edit was already sent or cancelled.' : 'That edit is gone.', 404);
        const L = (x.clips || []).filter(c => !c.declined), RM = (await getJ(env, 'ratings')) || {};
        if (req.method !== 'POST') return json(req, { name: x.song ? x.song.name : '', status: x.status || '', clips: L.map(c => ({ file_id: c.file_id, kind: c.kind, r: c.r || null, old: (!c.r && c.uid && cleanRate(RM[c.uid])) || null })) });
        let B; try { B = JSON.parse(await req.text()); } catch (e) { return text(req, 'Bad ratings.', 400); } if (!B || typeof B !== 'object') return text(req, 'Bad ratings.', 400);
        const has = c => Object.prototype.hasOwnProperty.call(B, c.file_id), R = new Map(L.map(c => [c, has(c) ? cleanRate(B[c.file_id]) : c.r || null])); if (L.length && L.every(c => R.get(c) && R.get(c).off)) return text(req, 'Every file is left out. Keep at least one.', 400);
        for (const c of L) { const r = R.get(c); if (r) c.r = r; else delete c.r; if (c.uid && has(c)) { delete RM[c.uid]; if (r) RM[c.uid] = r; } }
        const ks = Object.keys(RM); for (const k of ks.slice(0, Math.max(0, ks.length - 2000))) delete RM[k]; await putJ(env, 'ratings', RM);
        if (id === 'draft') { x.rateOk = true; await checkout(env, x); } else if (id === 'mine') await putJ(env, 'mine', x, 7 * 86400); else await saveOrder(env, x);
        return json(req, { ok: true, n: L.filter(c => c.r).length });
      }
      if (path === '/api/mine/clear') { await env.ORDERS.delete('mine'); return json(req, { ok: true }); }
      if (path === '/api/queue' && !helper) { try { await annRun(env); } catch (e) { console.log('announce', e && e.message); } if (Date.now() - (Number(await env.ORDERS.get('cron:at')) || 0) > 30 * 60000) try { await followups(env); } catch (e) { console.log('followups', e && e.message); } }   // the Station only steps in when the timer isn't running; saved with this request (at most once per 10 min)
      if (path === '/api/queue') { try { await freeStalled(env); } catch (e) { console.log('stalled', e && e.message); } }
      const SM = path === '/api/queue' ? await songSecs(env) : null;
      const F60 = path === '/api/queue' ? await fpsMode(env) : 'off';
      if (path === '/api/queue') { /* a page opened before the premium style existed can't make it: it stays in line for one that can */ const Q = { orders: (await listOpen(env)).filter(o => o.status === 'queued' && !(o.preset === PREMIUM && !url.searchParams.has('obs')) && !(o.tpl && !url.searchParams.has('tpl')) && !(o.hdc && (helper || !url.searchParams.has('hdc'))) && !(helper && o.unseen) && !(o.notBefore > Date.now())).sort(queueSort).map(o => Object.assign({}, withSecs(SM, with60(F60, withMark(env, o))), { clips: o.clips.filter(c => !c.declined) })).map(o => helper ? forHelper(o) : o).map(o => url.searchParams.has('tempo') ? o : oldTempo(o)), maxSeconds: maxSecs(env), hd: hdOn(env), hdq: hdOn(env) && !helper ? (await getJ(env, 'hdq')) || [] : [], hdno: (await getJ(env, 'hdno')) || [], promo: helper ? null : await promoJob(env), helper };
        // pages loaded before the background fix wait up to 45 minutes after an empty answer when their window is hidden, but only a minute after an error: so an empty queue is an error for them
        if (!url.searchParams.has('bg') && !Q.orders.length && !Q.hdq.length && !Q.hdno.length && !Q.promo) return text(req, 'no orders yet, looking again soon. Reload this page (Ctrl+Shift+R) when you can', 503);
        return json(req, Q); }
      if (path === '/api/cancel') {
        const o = await getJ(env, 'order:' + url.searchParams.get('order')); if (!o) return json(req, { ok: true, gone: true });
        const refunded = await cancelOrder(env, o, url.searchParams.get('notify') === '1');
        return json(req, { ok: true, refunded });
      }
      if (path === '/api/edit') {   // your hand-made edit of a custom order, kept so it can be opened again
        const eid = url.searchParams.get('order') || ''; if (eid.startsWith('tpl:')) return text(req, (await env.ORDERS.get('tpl:e:' + eid.slice(4))) || '');
        const einfo = url.searchParams.has('plan') ? { s: Math.max(1, Math.min(OWN_MAX, Number(url.searchParams.get('s')) || 30)), w: Number(url.searchParams.get('w')) || 1920, h: Number(url.searchParams.get('h')) || 1080, n: Math.max(1, Number(url.searchParams.get('n')) || 10), duo: url.searchParams.has('duo') } : null;
        if (eid === 'mine') {   // your own edit, right after it was sent: kept with it for /template
          if (req.method !== 'POST' || helper) return text(req, ''); const ml = await getJ(env, 'mine:last'), mb = await req.text(); if (!ml || !ml.k || !einfo || mb.length > 1500000 || !/^[A-Za-z0-9+/=]+$/.test(mb)) return text(req, 'Not kept.', 400);
          await env.ORDERS.put('edit:mine:' + ml.k, mb, { expirationTtl: MINE_KEEP }); await putJ(env, 'einfo:mine:' + ml.k, einfo, MINE_KEEP); return json(req, { ok: true });
        }
        if (eid.startsWith('mine:')) {   // …read back (or stored late) for /hd
          if (helper) return text(req, ''); if (req.method !== 'POST') return text(req, (await env.ORDERS.get('edit:' + eid)) || ''); const mb = await req.text(); if (!einfo || mb.length > 1500000 || !/^[A-Za-z0-9+/=]+$/.test(mb) || !(await getJ(env, 'mine:e:' + eid.slice(5)))) return text(req, 'Not kept.', 400);
          await env.ORDERS.put('edit:' + eid, mb, { expirationTtl: MINE_KEEP }); await putJ(env, 'einfo:' + eid, einfo, MINE_KEEP); return json(req, { ok: true });
        }
        const eo = await getJ(env, 'order:' + eid); if (!eo) return text(req, 'No such order.', 404);
        if (req.method !== 'POST') return text(req, (await env.ORDERS.get('edit:' + eid)) || '');
        const body = await req.text(); if (body.length > 1500000 || !/^[A-Za-z0-9+/=]+$/.test(body)) return text(req, 'Too big.', 413);
        await env.ORDERS.put('edit:' + eid, body, { expirationTtl: REOPEN_KEEP }); if (einfo) await putJ(env, 'einfo:' + eid, einfo, REOPEN_KEEP); eo.edit = Date.now(); await saveOrder(env, eo); return json(req, { ok: true });
      }
      if (path === '/api/clear') {   // everything unfinished, except an order that is rendering right now (skip=id)
        const skip = url.searchParams.get('skip'), L = (await listOrders(env)).filter(o => o.status !== 'done' && o.id !== skip && !(url.searchParams.get('unpaid') === '0' && o.custom && o.status === 'quote'));   // unpaid custom requests aren't on screen: keep them
        let ref = 0; for (const o of L) if (await cancelOrder(env, o, false)) ref++;
        return json(req, { ok: true, removed: L.length, refunded: ref });
      }
      if (path === '/api/mode') {   // the Station says whether it renders on a computer (more files allowed) or a phone
        const pc = url.searchParams.get('pc'); if (pc === '1') await env.ORDERS.put('mode', 'pc'); else if (pc === '0') await env.ORDERS.delete('mode'); CFG.at = 0;
        return json(req, { ok: true, pc: (await env.ORDERS.get('mode')) === 'pc', maxClips: pc === '1' ? Math.max(1, Math.min(100, Number(env.MAX_CLIPS_PC) || 50)) : pc === '0' ? Math.max(1, Math.min(100, Number(env.MAX_CLIPS) || 15)) : maxClips(env) });
      }
      if (path === '/api/note') { const no = url.searchParams.get('order') ? await getJ(env, 'order:' + url.searchParams.get('order')) : null; await sayO(env, no, esc(url.searchParams.get('msg') || '').slice(0, 900) + (helper || url.searchParams.has('pc') ? `\n💻 ${helper ? 'Helper: <b>' + esc(user.first_name || 'helper') + '</b>' : 'Your own Station'}` : '')); return json(req, { ok: true }); }
      if (path === '/api/file') { // any customer file by its Telegram file id (owner only)
        const f = await TG(env, 'getFile', { file_id: url.searchParams.get('id') }); if (!f.ok) return text(req, 'Telegram could not give the file: ' + (f.description || ''), 502);
        const r = await fetch(`https://api.telegram.org/file/bot${tok(env)}/${f.result.file_path}`);
        const hh = { 'Content-Type': r.headers.get('Content-Type') || 'application/octet-stream', 'Cache-Control': 'no-store', 'X-File-Name': encodeURIComponent(f.result.file_path.split('/').pop()) };
        if (r.headers.get('Content-Length')) hh['Content-Length'] = r.headers.get('Content-Length');   // lets the Station show download progress
        return new Response(r.body, { headers: cors(req, hh) });
      }
      if (path === '/api/mark') {
        const o = await getJ(env, 'order:' + url.searchParams.get('order')); if (!o) return text(req, 'No such order.', 404);
        const st = url.searchParams.get('status');
        if (!['queued', 'rendering', 'failed'].includes(st)) return text(req, 'Bad status.', 400);
        const by = (url.searchParams.get('by') || '').slice(0, 40);
        if (st === 'rendering' && by) {   // two Stations at once: only one gets each order
          if (o.status !== 'queued' && o.claim !== by) return text(req, 'taken', 409);
          o.claim = by; await saveOrder(env, o);
          await new Promise(r => setTimeout(r, 700));   // if another Station claimed it in the same instant, the last one written wins
          const o2 = await getJ(env, 'order:' + o.id); if (!o2 || o2.claim !== by) return text(req, 'taken', 409);
        }
        if (st !== 'rendering' && by && o.claim !== by && (o.claim || o.status !== 'rendering')) return json(req, { ok: true });   // not ours (any more)
        if (st === 'queued' && by) { if (o.status !== 'rendering') return json(req, { ok: true }); delete o.claim; await env.ORDERS.delete('beat:' + o.id); }   // the page is closing: free it right away
        o.status = st; o.note = (url.searchParams.get('msg') || '').slice(0, 300); if (st === 'rendering') o.renderStart = Date.now(); if (st === 'failed') o.failedAt = Date.now(); await saveOrder(env, o);
        if (st === 'rendering') {   // they blocked the bot: don't spend a render on it (redone and retried orders are checked too)
          let bad; if (!o.toldMaking) { o.toldMaking = true; await saveOrder(env, o); bad = isGone(await say(env, o.chat, `🎬 Making your video now (#${o.id})…`)); } else bad = !o.anyway && !(await reach(env, o));
          if (bad) {
            o.status = 'failed'; o.failedAt = Date.now(); o.note = 'the customer blocked the bot'; delete o.claim; o.toldMaking = false; await saveOrder(env, o); await markGone(env, o);
            await sayO(env, o, `🔕 #${o.id}: ${esc((o.user && o.user.first_name) || 'the customer')} blocked the bot, so I didn't make this video.`, { reply_markup: goneKb(o) });
            return text(req, 'taken', 409);   // the Station takes the next one
          }
        }
        const gone = /wrong file_id|temporarily unavailable|file is too big|could not give the file/i.test(o.note);
        if (st === 'failed' && gone && /temporarily|wrong file_id/i.test(o.note) && (o.retries || 0) < 2) {   // often a hiccup on Telegram's side: try again in a bit
          o.retries = (o.retries || 0) + 1; o.status = 'queued'; delete o.claim; o.notBefore = Date.now() + 5 * 60000; await saveOrder(env, o);
          await sayO(env, o, `🔄 #${o.id}: Telegram couldn't hand over a file (${esc(o.note)}). Trying again in 5 minutes (try ${o.retries} of 2).`);
          return json(req, { ok: true });
        }
        if (st === 'failed' && gone && !o.hdc && /^clip (\d+):/.test(o.note)) {   // one photo/video can't be fetched: ask for that one again
          o.clips = o.clips.filter(c => !c.declined);   // ones declined earlier are already left out
          const n = Number(o.note.match(/^clip (\d+):/)[1]), ix = o.clips[n - 1] ? n - 1 : undefined;
          if (ix !== undefined) {
            o.clips[ix].declined = true; o.status = 'replace'; o.need = 1; delete o.retries; await saveOrder(env, o);
            await putJ(env, 'draft:' + o.chat, { id: o.id, chat: o.chat, step: 'replace', replaceFor: o.id }, 7 * 86400);
            await say(env, o.chat, `🔁 <b>1</b> of your photos/videos for order #${o.id} need replacing (shown below). Please send 1 new one.`);
            const c = o.clips[ix]; try { await TG(env, c.kind === 'photo' ? 'sendPhoto' : 'sendVideo', { chat_id: o.chat, [c.kind === 'photo' ? 'photo' : 'video']: c.file_id, caption: '❌ please replace this one' }); } catch (e) {}
            await sayO(env, o, `⚠️ #${o.id}: clip ${n} couldn't be downloaded from Telegram (${esc(o.note)}). The customer was asked to send it again.`);
            return json(req, { ok: true });
          }
        }
        if (st === 'failed' && /^the song:.*no sound/i.test(o.note)) {   // they sent a silent video as the song
          o.status = 'resong'; await saveOrder(env, o);
          await putJ(env, 'draft:' + o.chat, { id: o.id, chat: o.chat, step: 'resong', replaceFor: o.id }, 7 * 86400);
          await say(env, o.chat, `🔇 The video you sent as the song for order #${o.id} has no sound in it.\n\nPlease <b>send the song</b> as an MP3 or M4A, or a video that has the music in it. Your order keeps its place in the queue.`);
          await sayO(env, o, `🔇 #${o.id}: the video sent as the song has no sound. The customer was asked for the song; it re-queues by itself when they send it.`);
          return json(req, { ok: true });
        }
        const songGone = st === 'failed' && gone && /^the song:/.test(o.note);   // the song can't be fetched: ask for it again, like an unreadable one
        if (songGone || st === 'failed' && /decod/i.test(o.note) && o.song && (o.note.includes(o.song.name || '\u0000') || /song/i.test(o.note))) {   // their song file is unreadable: ask for it again
          o.status = 'resong'; await saveOrder(env, o);
          await putJ(env, 'draft:' + o.chat, { id: o.id, chat: o.chat, step: 'resong', replaceFor: o.id }, 7 * 86400);
          await say(env, o.chat, `⚠️ The song for order #${o.id} couldn't be opened (the file seems damaged or in an unusual format).\n\nPlease <b>send the song again</b>, as an MP3 or M4A, or a video with the sound. Your order keeps its place in the queue.`);
          await sayO(env, o, `⚠️ #${o.id}: the song couldn't be read (${esc(o.note)}). The customer was asked to send it again; it re-queues by itself when they do.`);
        }
        else if (st === 'failed' && !(o.errs >= 1)) {   // anything else that went wrong: one more try by itself, a minute later
          o.errs = 1; o.status = 'queued'; delete o.claim; o.notBefore = Date.now() + 60000; await saveOrder(env, o);
          await sayO(env, o, `🔄 #${o.id} didn't finish: ${esc(o.note)}. It's back in the queue for one more try.`);
        }
        else if (st === 'failed') { await say(env, o.chat, `⚠️ Something went wrong with #${o.id}. It has been reported and will be sorted out.`); await sayO(env, o, `⚠️ #${o.id} failed: ${esc(o.note)}`); }
        return json(req, { ok: true });
      }
      if (path === '/api/song') {
        const o = await getJ(env, 'order:' + url.searchParams.get('order')); if (!o) return text(req, 'No such order.', 404);
        const f = await TG(env, 'getFile', { file_id: o.song.file_id }); if (!f.ok) return text(req, 'Telegram could not give the file: ' + (f.description || ''), 502);
        const r = await fetch(`https://api.telegram.org/file/bot${tok(env)}/${f.result.file_path}`);
        return new Response(r.body, { headers: cors(req, { 'Content-Type': r.headers.get('Content-Type') || 'audio/mpeg', 'Cache-Control': 'no-store', 'X-File-Name': encodeURIComponent(o.song.name) }) });
      }
      if (path === '/api/promo' && req.method === 'POST') {
        const id = url.searchParams.get('id') || '', fail = url.searchParams.get('fail'), wh = (await getJ(env, 'promo:where:' + id)) || { chat_id: env.OWNER_ID };
        await hdList(env, 'promoq', id, false);
        if (fail) { await TG(env, 'sendMessage', Object.assign({ text: '🎞 The before/after failed: ' + String(fail).slice(0, 300) }, wh)); return json(req, { ok: true }); }
        const blob = await req.blob(), o = id === 'mine' ? null : await getJ(env, 'order:' + id);
        const canPost = scOn(env) && (id === 'mine' || (o && (o.share === 'name' || o.share === 'anon')));
        let kb;
        if (canPost) { const key = 'p' + Math.random().toString(36).slice(2, 9); await putJ(env, 'post:' + key, { caption: '' }, 7 * 86400); kb = postKb(env, key); }
        const cap = `🎞 Before/After${id === 'mine' ? '' : ' #' + id}` + (canPost ? '\nPost it to a showcase?' : id === 'mine' ? '' : '\n⚠️ The customer didn\'t agree to sharing their edit: post this only with their OK, or use your own clips.');
        const r = await sendFile(env, wh.chat_id, blob, (url.searchParams.get('name') || 'before-after.mp4').replace(/[^\w.\- ()]/g, '_'), cap, kb, wh.message_thread_id, vmeta(url));
        if (!r.ok) return text(req, 'Telegram refused it: ' + (r.description || ''), 502);
        return json(req, { ok: true });
      }
      if (path.startsWith('/api/hd/')) {
        const id = url.searchParams.get('order'), o = id && await getJ(env, 'order:' + id);
        if (path === '/api/hd/lost' || !o) { await hdList(env, 'hdq', id, false); if (o) { o.hdState = 'lost'; await saveOrder(env, o); await sayO(env, o, `⚠️ #${o.id}: the Station no longer has the HD copy (its browser data was cleared, or it was over 2 days old). Nothing was uploaded.`); } return json(req, { ok: true }); }
        if (!hdOn(env)) return text(req, 'HD links are not set up (R2 bucket binding HD + HD_URL).', 400);
        if (path === '/api/hd/start') {
          o.hdTries = (o.hdTries || 0) + 1;
          if (o.hdTries > 3) { await hdList(env, 'hdq', id, false); o.hdState = 'failed'; await saveOrder(env, o); await sayO(env, o, `⚠️ #${o.id}: the HD upload failed 3 times, so it was dropped.`); return text(req, 'Gave up after 3 tries.', 410); }
          const key = 'hd/' + crypto.randomUUID().replace(/-/g, '').slice(0, 24) + '.mp4', mp = await env.HD.createMultipartUpload(key, { httpMetadata: { contentType: 'video/mp4' } });
          o.hdKey = key; o.hdUp = mp.uploadId; await saveOrder(env, o);
          try { const old = (await env.HD.list({ prefix: 'hd/', limit: 500 })).objects.filter(x => Date.now() - new Date(x.uploaded).getTime() > 7 * 86400000).map(x => x.key); if (old.length) await env.HD.delete(old); } catch (e) {}   // links older than 7 days
          return json(req, { ok: true });
        }
        if (!o.hdKey || !o.hdUp) return text(req, 'Start the upload first.', 400);
        const mp = env.HD.resumeMultipartUpload(o.hdKey, o.hdUp);
        if (path === '/api/hd/part') { const n = Number(url.searchParams.get('n')) || 1, part = await mp.uploadPart(n, await req.arrayBuffer()); return json(req, { partNumber: part.partNumber, etag: part.etag }); }
        if (path === '/api/hd/done') {
          const body = await req.json(); await mp.complete((body.parts || []).map(p => ({ partNumber: Number(p.partNumber), etag: String(p.etag) })));
          o.hdLink = String(env.HD_URL).trim().replace(/\/+$/, '') + '/' + o.hdKey; o.hdState = 'uploaded'; delete o.hdUp; await saveOrder(env, o); await hdList(env, 'hdq', id, false);
          if (o.status === 'done') await sendHdLink(env, o);
          await sayO(env, o, `✅ #${o.id}: HD link ${o.status === 'done' ? 'sent to the customer' : 'ready; it goes out right after the video'}.`);
          return json(req, { ok: true });
        }
      }
      if (path === '/api/brandcopy' && req.method === 'POST') {
        const id = url.searchParams.get('order') || '', u = await env.ORDERS.get('bc:last:' + id); if (!u) return text(req, 'Nothing to match it to.', 404);
        const bo = id && id !== 'mine' ? await getJ(env, 'order:' + id) : null; if (bo && withMark(env, bo).watermark === 'full') { await env.ORDERS.delete('bc:last:' + id); return json(req, { ok: true }); }   // free videos have no cleaner copy (a Station not reloaded yet still sends one)
        const blob = await req.blob(); if (blob.size > 50 * 1024 * 1024) return text(req, 'Too big.', 413);
        const r = await sendFile(env, env.OWNER_ID, blob, 'edit.mp4', '', undefined, undefined, Object.assign(vmeta(url) || {}, { silent: true }));
        if (!r.ok) return text(req, 'Telegram refused it: ' + (r.description || ''), 502);
        const x = r.result || {}, f = x.video || x.document;
        if (f) await putJ(env, 'bcopy:' + u, { file_id: f.file_id, kind: x.video ? 'video' : 'document' }, 60 * 86400);
        try { await TG(env, 'deleteMessage', { chat_id: env.OWNER_ID, message_id: x.message_id }); } catch (e) {}
        await env.ORDERS.delete('bc:last:' + id); return json(req, { ok: true });
      }
      // 📥 your own edit in full quality: the Station sends it in pieces, then you get a private link that puts them together
      if (path === '/api/full/file' && req.method === 'POST') {   // under 50 MB: straight into your chat as a file, no link needed
        const blob = await req.blob(), ho = await hdJob(env, url), last = ho ? { where: ho.ownWhere || { chat_id: env.OWNER_ID } } : await getJ(env, 'mine:last'), D = (last && last.where) || { chat_id: env.OWNER_ID }, wh = [url.searchParams.get('w'), url.searchParams.get('h')].map(Number);
        const r = await sendFile(env, D.chat_id, blob, 'rhythmgen-edit.' + (url.searchParams.get('ext') === 'mov' ? 'mov' : 'mp4'), `📥 Your edit in full quality (${Math.round(blob.size / 1048576)} MB${wh[0] ? `, ${wh[0]}×${wh[1]}` : ''}). Open it, then Share → Save Video.`, undefined, D.message_thread_id, { asDoc: true });
        if (r.ok) { await hdJobDone(env, ho); const fd = r.result && (r.result.document || r.result.video); if (fd) await hdKeep(env, ho, last, { f: fd.file_id }); }
        return r.ok ? json(req, { ok: true }) : text(req, 'Telegram refused it: ' + (r.description || ''), 502);
      }
      if (path === '/api/full/start') {
        const q = k => Math.max(0, Number(url.searchParams.get(k)) || 0), n = q('n'), ho = await hdJob(env, url), last = ho ? { where: ho.ownWhere || { chat_id: env.OWNER_ID } } : await getJ(env, 'mine:last'); if (!(n >= 1 && n <= FULL_PARTS) || !q('size') || !q('ps')) return text(req, 'Too big for a link.', 413);
        const t = (crypto.randomUUID() + crypto.randomUUID()).replace(/-/g, '').slice(0, 40);
        await putJ(env, 'full:' + t, { n, size: q('size'), ps: q('ps'), w: q('w'), h: q('h'), ext: url.searchParams.get('ext') === 'mov' ? 'mov' : 'mp4', ids: [], job: ho ? ho.id : undefined, mk: !ho && last && last.k ? last.k : undefined, where: (last && last.where) || { chat_id: env.OWNER_ID } }, FULL_KEEP); return json(req, { t });
      }
      if (path === '/api/full/part' && req.method === 'POST') {
        const k = 'full:' + url.searchParams.get('t'), i = Number(url.searchParams.get('i')), F = await getJ(env, k); if (!F || !(i >= 0 && i < F.n)) return text(req, 'No such upload.', 404);
        const blob = await req.blob(); if (blob.size !== Math.min(F.ps, F.size - i * F.ps)) return text(req, 'Incomplete piece.', 400);
        const r = await sendFile(env, env.OWNER_ID, blob, 'part' + (i + 1) + '.bin', '', undefined, undefined, { silent: true }), d = r.ok && r.result && r.result.document; if (!d) return text(req, 'Telegram refused it: ' + (r.description || ''), 502);
        try { await TG(env, 'deleteMessage', { chat_id: env.OWNER_ID, message_id: r.result.message_id }); } catch (e) {}
        F.ids[i] = d.file_id; await putJ(env, k, F, FULL_KEEP);
        if (i === F.n - 1) {
          for (let j = 0; j < F.n; j++) if (!F.ids[j]) return text(req, 'A piece is missing.', 409);
          const link = url.origin + '/v/' + url.searchParams.get('t');
          await TG(env, 'sendMessage', Object.assign({ text: `📥 <b>Your edit in full quality</b> (${Math.round(F.size / 1048576)} MB${F.w ? `, ${F.w}×${F.h}` : ''})\n\nOpen it on your phone and save it. The link works for 7 days. Anyone who has it can watch the video, so keep it to yourself.`, parse_mode: 'HTML', link_preview_options: { is_disabled: true }, reply_markup: { inline_keyboard: [[{ text: '📥 Open and save', url: link }]] } }, F.where));
          const fo = F.job ? await getJ(env, 'order:' + F.job) : null; await hdKeep(env, fo, { k: F.mk }, { t: url.searchParams.get('t') }); await hdJobDone(env, fo);
        }
        return json(req, { ok: true });
      }
      if (path === '/api/resultpart' && req.method === 'POST') {
        const id = url.searchParams.get('id') || '', i = Number(url.searchParams.get('i')), ok = x => x && x.t === url.searchParams.get('t') && i >= 0 && i < x.n;
        if (!ok(await getJ(env, 'rparts:' + id))) return text(req, 'A newer video replaced this one.', 409);
        const blob = await req.blob(); if (blob.size > 20 * 1000 * 1000) return text(req, 'Too big.', 413);
        const r = await sendFile(env, env.OWNER_ID, blob, 'part' + (i + 1) + '.bin', '', undefined, undefined, { silent: true });
        const d = r.ok && r.result && r.result.document; if (!d) return text(req, 'Telegram refused it: ' + (r.description || ''), 502);
        try { await TG(env, 'deleteMessage', { chat_id: env.OWNER_ID, message_id: r.result.message_id }); } catch (e) {}
        const rp = await getJ(env, 'rparts:' + id); if (!ok(rp)) return text(req, 'A newer video replaced this one.', 409);
        rp.ids[i] = d.file_id; await putJ(env, 'rparts:' + id, rp, 30 * 86400); return json(req, { ok: true });
      }
      if (path === '/api/send' && req.method === 'POST') {
        const sBy = url.searchParams.get('by'), sO = sBy && url.searchParams.get('order') ? await getJ(env, 'order:' + url.searchParams.get('order')) : null;
        if (sO && ((sO.claim && sO.claim !== sBy) || (!sO.claim && sO.result && sO.status !== 'rendering'))) return text(req, 'taken', 409);   // this Station was silent for so long that another one took the order: no double delivery
        const name = (url.searchParams.get('name') || 'video.mp4').replace(/[^\w.\- ()]/g, '_').slice(0, 120), oid = url.searchParams.get('order');
        const blob = await req.blob();
        if (blob.size > 50 * 1024 * 1024) return text(req, 'Telegram bots can send files up to 50 MB; this one is ' + (blob.size / 1048576).toFixed(1) + ' MB. Export shorter, at 720p, or at a lower quality.', 413);
        if (url.searchParams.get('mine') === '1') {   // your own edit: back to where you sent the files, then forget their IDs
          const b = await getJ(env, 'mine'), w = (b && b.where) || { chat_id: env.OWNER_ID };
          let job = null; try { job = JSON.parse(url.searchParams.get('job') || 'null'); } catch (e) {}
          const ek = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
          const kb = scOn(env) ? postKb(env, 'mine') : { inline_keyboard: [] }; kb.inline_keyboard.push([{ text: '🔁 Redo this edit', callback_data: 'mine:redo:' + ek }, { text: '🎞 Before/After', callback_data: 'ba:mine' }], [hdBtn('mine:redo:' + ek)]);
          const r = await sendFile(env, w.chat_id, blob, name, '🎬 Your edit' + (b && b.song ? ': ' + b.song.name : '') + (scOn(env) ? '\nPost it to a showcase?' : ''), kb, w.message_thread_id, vmeta(url));
          if (!r.ok) return text(req, 'Telegram refused it: ' + (r.description || ''), 502);
          await noteSent(env, 'mine', r);
          const rr = r.result || {}, rf = rr.video || rr.document;
          if (b) {
            const rec = Object.assign({}, b, { k: ek, job: job && typeof job === 'object' ? job : null, sentAt: Date.now(), result: rf ? { file_id: rf.file_id, kind: rr.video ? 'video' : 'document' } : null });
            await putJ(env, 'mine:last', rec, 7 * 86400); await putJ(env, 'mine:e:' + ek, rec, MINE_KEEP);
            if (rf && rf.file_unique_id) await env.ORDERS.put('mine:u:' + rf.file_unique_id, ek, { expirationTtl: MINE_KEEP });
          }
          await env.ORDERS.put('mine:hold', 'waiting', { expirationTtl: 300 });   // the Station keeps the files for a minute in case you tap Before/After
          await env.ORDERS.delete('mine'); return json(req, { ok: true, rp: await partsStart(env, 'mine', b && rf && rf.file_id, url) });
        }
        let o = null;
        if (oid) { o = await getJ(env, 'order:' + oid); if (!o) return text(req, 'No such order.', 404); }
        const hdMb = Number(url.searchParams.get('hd') || 0);
        if (o && hdMb > 0 && hdOn(env)) { o.hdState = 'ready'; o.hdMb = hdMb; o.hdMbps = Number(url.searchParams.get('mbps') || 0); delete o.hdLink; delete o.hdSent; await askHd(env, o); }
        if (!o) { const r0 = await sendFile(env, env.OWNER_ID, blob, name, '', undefined, undefined, vmeta(url)); if (!r0.ok) return text(req, 'Telegram refused it: ' + (r0.description || ''), 502); return json(req, { ok: true }); }
        if (helper) { if (!o.result || o.by !== helperId) o.by = helperId; } else delete o.by;   // whose computer made it (for /helpers)
        if (o.own) {   // your own edit made through the queue: it's yours, nothing to approve
          const D = await dest(env, o), kb = scOn(env) ? postKb(env, o.id) : { inline_keyboard: [] }; kb.inline_keyboard.push([{ text: '🔁 Redo (new take)', callback_data: `o:${o.id}` }, { text: '🎞 Before/After', callback_data: `ba:${o.id}` }], [hdBtn('o:' + o.id)]); await env.ORDERS.delete('hdc:' + o.id);
          const r1 = await sendFile(env, D.chat_id, blob, name, `🎬 Your edit is ready (#${o.id}, ${o.preset}).`, kb, D.message_thread_id, vmeta(url)); if (!r1.ok) return text(req, 'Telegram refused it: ' + (r1.description || ''), 502);
          await noteSent(env, o.id, r1); const x = r1.result || {}, v = x.video || x.document || {}; o.result = { file_id: v.file_id, kind: x.video ? 'video' : 'document' }; o.status = 'done'; o.delivered = o.renderedAt = Date.now(); await saveOrder(env, o); await putJ(env, 'own:last', { id: o.id, at: Date.now() }, REOPEN_KEEP);
          return json(req, { ok: true, rp: await partsStart(env, o.id, o.result.file_id, url) });
        }
        const quiet = o.night && await nightOn(env) ? { silent: true } : null;
        const as = await autoSend(env), okd = (helper ? as === 'all' : as !== 'off') && await filesOk(env, o), direct = okd || await auDirect(env, o);   // 📤 /autosend, or → APPROVED USERS
        if ((reviewResult(env) && !o.custom && !direct) || (helper && !direct) || o.night) { // you see it first
          const D = await dest(env, o), r1 = await sendFile(env, D.chat_id, blob, name, checkCap(o), checkKb(o), D.message_thread_id, quiet ? Object.assign(vmeta(url) || {}, quiet) : vmeta(url));
          if (!r1.ok) return text(req, 'Telegram refused it: ' + (r1.description || ''), 502);
          await noteSent(env, o.id, r1);
          const res = r1.result || {}, vid = res.video || res.animation, doc = res.document;
          o.result = { file_id: (vid || doc || {}).file_id, kind: vid ? 'video' : 'document' }; o.status = 'check'; o.renderedAt = Date.now(); o.btnM = res.message_id ? [D.chat_id, res.message_id] : null; await saveOrder(env, o);
          try { await rvSend(env, o); } catch (e) { console.log('reviewers', e && e.message); }
          return json(req, { ok: true, review: true, rp: await partsStart(env, o.id, o.result.file_id, url) });
        }
        const r = await sendFile(env, o.chat, blob, name, await readyCap(env, o), await shareKb(env, o), undefined, vmeta(url));
        if (isGone(r)) {   // blocked while it was being made: the video is kept with you
          await markGone(env, o); const D = await dest(env, o), g = await sendFile(env, D.chat_id, blob, name, `🔕 #${o.id} is finished, but the customer blocked the bot, so it can't be delivered.`, { inline_keyboard: goneKb(Object.assign({}, o, { result: 1 })).inline_keyboard }, D.message_thread_id, vmeta(url)), x = g.result || {}, v = x.video || x.document;
          if (v) { o.result = { file_id: v.file_id, kind: x.video ? 'video' : 'document' }; o.status = 'check'; o.renderedAt = Date.now(); await saveOrder(env, o); return json(req, { ok: true, review: true }); }
        }
        if (!r.ok) return text(req, 'Telegram refused it: ' + (r.description || ''), 502);
        await noteSent(env, o.id, r); delete o.reopened; delete o.sentResult;
        o.status = 'done'; o.delivered = o.renderedAt = Date.now(); await saveOrder(env, o);
        const res2 = r.result || {}, f2 = res2.video || res2.document;
        if (f2 && !o.result) { o.result = { file_id: f2.file_id, kind: res2.video ? 'video' : 'document' }; await saveOrder(env, o); }
        const rpT = await partsStart(env, o.id, o.result && o.result.file_id, url);
        await onDelivered(env, o); if (direct) await auCount(env, o);
        if (f2) { try { await TG(env, res2.video ? 'sendVideo' : 'sendDocument', Object.assign({ [res2.video ? 'video' : 'document']: f2.file_id, caption: `✅ Delivered #${o.id}${direct ? (okd ? ' (sent by itself: the files were approved)' : ' (approved user: it was sent by itself)') : ''}`, reply_markup: { inline_keyboard: [[{ text: '🎞 Before/After', callback_data: `ba:${o.id}` }]].concat(direct && o.user ? [[{ text: '✋ Check their videos first again', callback_data: 'au:off:' + o.user.id }]] : []).concat(o.custom ? [[{ text: '✏️ Reopen and change it', callback_data: `o:${o.id}` }]] : []) } }, await dest(env, o))); } catch (e) {} }
        return json(req, { ok: true, rp: rpT });
      }
      return text(req, 'Unknown request.', 404);
    }
    return text(req, 'RhythmForge bot is running.');
  }
}


// ============================================================================================================================
// =====  APPROVED USERS  (everything about it is here; the lines elsewhere that use it are marked "→ APPROVED USERS")     =====
// 1. Files you already approved for someone are not shown to you again when the same person sends them again. New files are, until they are an approved user.
// 2. After AU_AT clean videos in a row, their new files are approved by themselves and their finished videos go straight to them. You get a copy. One decline or denial = back to 0.
// It doesn't matter whose computer made the video: yours or a helper's.
// Still always with you: Babecock, custom edits, night-mode videos, and new takes you asked for.
// Switch: /approved off turns all of it off (the bot then works as before), /approved on turns it back on.
// ============================================================================================================================
const AU_AT = 3, AU_KEEP = 180 * 86400;   // clean videos needed · how long approved files are remembered
const auOn = async env => (await env.ORDERS.get('au:off')) !== '1';
const auFits = o => !!o && !!o.user && !o.custom && !o.own && !isDuo(o);
// file ids you approved for this person: okf:<user> = [ids]
const auFiles = async (env, uid) => (await getJ(env, 'okf:' + uid)) || [];
async function auSeen(env, o) {   // which files of this order you have NOT approved yet ([] = all known); null = check everything, as always
  if (!auFits(o) || o.held || o.clips.some(c => c.declined || c.fresh) || !(await auOn(env))) return null;
  const K = new Set(await auFiles(env, o.user.id)), L = o.clips.map((c, i) => c.uid && K.has(c.uid) ? -1 : i).filter(i => i >= 0); return L.length === o.clips.length ? null : L;
}
async function auKeep(env, o) {   // you (or a reviewer) approved these
  if (!auFits(o)) return; const ids = o.clips.filter(c => !c.declined && c.uid).map(c => c.uid); if (!ids.length) return;
  const K = await auFiles(env, o.user.id); await putJ(env, 'okf:' + o.user.id, K.filter(x => !ids.includes(x)).concat(ids).slice(-1500), AU_KEEP);
}
async function auForget(env, o, all) {   // declined files (or the whole denied order) are never known again
  if (!o || !o.user) return; const bad = o.clips.filter(c => c.uid && (all || c.declined)).map(c => c.uid), K = bad.length ? await auFiles(env, o.user.id) : []; if (K.some(x => bad.includes(x))) await putJ(env, 'okf:' + o.user.id, K.filter(x => !bad.includes(x)), AU_KEEP);
}
function auClean(u, fixed) {   // clean videos in a row. People from before this existed: what they already have, if nothing of theirs was ever declined
  if (Array.isArray(u.cl)) return u.cl.length; return fixed && !u.rep ? Math.min(AU_AT, (u.st && u.st.vids) || 0) : 0;
}
async function auCount(env, o) {   // you sent them a finished video: one more. The same files again or a copy without the watermark doesn't count
  if (!auFits(o) || o.unlockOf || o.remixOf || o.unseen || !o.okFiles || o.clips.some(c => c.declined)) return; const u = await getJ(env, 'user:' + o.user.id); if (!u) return;
  const L = Array.isArray(u.cl) ? u.cl : Array.from({ length: auClean(u, await env.ORDERS.get('meta:repfix')) }, (x, i) => 'old' + i); if (L.includes(o.id)) return; u.cl = L.concat(o.id).slice(-AU_AT); await putJ(env, 'user:' + u.id, u);
}
async function auTrusted(env, o) {
  if (!auFits(o) || !(await auOn(env))) return false; const u = await getJ(env, 'user:' + o.user.id); return !!u && !u.noauto && !u.blocked && auClean(u, await env.ORDERS.get('meta:repfix')) >= AU_AT;
}
async function auDirect(env, o) {   // may this finished video go straight to them? Only when somebody has checked every file in it, or their files were approved by themselves (auto)
  if (!auFits(o) || o.night || o.unseen || o.watch || !(await auTrusted(env, o))) return false; const use = o.clips.filter(c => !c.declined); if ((o.okFiles || o.auto) && !use.some(c => c.fresh)) return true;
  const K = new Set(await auFiles(env, o.user.id)); return use.length > 0 && use.every(c => c.uid && K.has(c.uid));
}
async function auSet(env, id, off) { const u = await getJ(env, 'user:' + id); if (!u) return null; if (off) u.noauto = true; else delete u.noauto; await putJ(env, 'user:' + id, u); return u; }
async function auTap(env, q) {   // ✋ under the copy you get
  const u = await auSet(env, q.data.split(':')[2], true), to = Object.assign({ chat_id: q.message.chat.id }, q.message.message_thread_id ? { message_thread_id: q.message.message_thread_id } : {});
  return TG(env, 'sendMessage', Object.assign({ parse_mode: 'HTML', text: u ? `✋ ${uName(u)}'s finished videos come to you first again.\nUndo: <code>/approved ${u.id} on</code>` : 'I can\'t find that person any more.' }, to));
}
async function auCmd(env, chat, t, wh) {
  const out = text => TG(env, 'sendMessage', Object.assign({ chat_id: chat, text, parse_mode: 'HTML' }, wh)), a = t.trim().split(/\s+/).slice(1);
  if (/^(on|off)$/i.test(a[0] || '')) { const off = /off/i.test(a[0]); if (off) await env.ORDERS.put('au:off', '1'); else await env.ORDERS.delete('au:off'); return out(off ? '⏸ <b>Approved users are off.</b> You check every file and every finished video again. /approved on turns it back on.' : `✅ <b>Approved users are on.</b> After ${AU_AT} clean videos in a row, their new files are approved by themselves and finished videos send themselves. Files you approved before are skipped for everyone.`); }
  if (/^\d+$/.test(a[0] || '') && /^(on|off)$/i.test(a[1] || '')) { const off = /off/i.test(a[1]), u = await auSet(env, a[0], off); return out(!u ? `No customer with id ${a[0]}.` : off ? `✋ ${uName(u)}'s finished videos always come to you first.` : `👍 ${uName(u)} can be an approved user again (after ${AU_AT} clean videos).`); }
  if (a.length) return out('Use: /approved · /approved on · /approved off · /approved USER_ID off');
  const fx = await env.ORDERS.get('meta:repfix'), U = (await allUsers(env)).filter(u => !isOwner(env, u.id) && !u.gone && auClean(u, fx) >= AU_AT), yes = U.filter(u => !u.noauto), no = U.filter(u => u.noauto), line = u => `• ${uName(u)} <code>${u.id}</code>`;
  return out(`✅ <b>Approved users: ${yes.length}</b>${await auOn(env) ? '' : ' (⏸ switched off)'}\nTheir new files are approved by themselves, and their finished videos go straight to them.\n\n${yes.slice(0, 40).map(line).join('\n') || 'Nobody yet.'}${yes.length > 40 ? `\n…and ${yes.length - 40} more` : ''}${no.length ? `\n\n✋ <b>You check these first</b>\n${no.slice(0, 20).map(line).join('\n')}` : ''}\n\n<code>/approved USER_ID off</code> = check one person's videos first\n/approved off = switch all of this off`);
}
// =====  END OF APPROVED USERS  ==============================================================================================
