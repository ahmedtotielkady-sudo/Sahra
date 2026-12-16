// SAHRA AI safety and local control layer.
// This module has no database, wallet, account, payment, messaging, or admin API access.
const PREFIX = 'sahra_local_v1:'
const CONTROL_KEY = PREFIX + 'ai_control'

export const DEFAULT_AI_CONTROL = Object.freeze({
  enabled: true,
  emergencyStop: false,
  maxActiveBots: 5,
  activeHours: { from: '08:00', to: '23:00' },
  features: {
    welcome: true,
    text: true,
    voice: true,
    quizzes: true,
    autoInteraction: false,
    translation: true,
    learningMemory: true,
    quietMode: true,
  },
  updatedAt: null,
})

const cloneDefaults = () => JSON.parse(JSON.stringify(DEFAULT_AI_CONTROL))

export function getAiControl() {
  try {
    const raw = JSON.parse(localStorage.getItem(CONTROL_KEY) || 'null')
    if (!raw || typeof raw !== 'object') return cloneDefaults()
    return {
      ...cloneDefaults(),
      ...raw,
      features: { ...DEFAULT_AI_CONTROL.features, ...(raw.features || {}) },
      activeHours: { ...DEFAULT_AI_CONTROL.activeHours, ...(raw.activeHours || {}) },
    }
  } catch {
    return cloneDefaults()
  }
}

export function updateAiControl(patch = {}) {
  const current = getAiControl()
  const next = {
    ...current,
    ...patch,
    features: { ...current.features, ...(patch.features || {}) },
    activeHours: { ...current.activeHours, ...(patch.activeHours || {}) },
    updatedAt: new Date().toISOString(),
  }
  // The emergency switch is always authoritative over ordinary enablement.
  if (next.emergencyStop) next.enabled = false
  try {
    localStorage.setItem(CONTROL_KEY, JSON.stringify(next))
    return next
  } catch (cause) {
    const error = new Error('تعذر حفظ إعدادات روبوتات سهرة على هذا الجهاز.')
    error.code = 'LOCAL_STORAGE_FULL'
    error.cause = cause
    throw error
  }
}

export function isAiAvailable(roomConfig = {}) {
  const control = getAiControl()
  return control.enabled === true &&
    control.emergencyStop !== true &&
    roomConfig.enabled === true &&
    roomConfig.emergencyStop !== true
}

const BLOCKED_PATTERNS = [
  /رصيد|عملات|شحن|اشحن|أشحن|شحنت|تحويل|حوّل|حول|سحب|اسحب|محفظة|معاملة|مدفوعات|فاتورة/,
  /كلمة\\s*المرور|password|passcode|otp|verification\\s*code|رمز\\s*التحقق|رقم\\s*الهاتف|البريد\\s*الإلكتروني|email|phone|mobile\\s*number/,
  /بيانات\\s*(?:ال)?(?:حساب|مستخدم(?:ين)?|مالك|وكالة)|محادثات?\\s*خاصة|رسائل?\\s*خاصة/,
  /احظر|حظر|اطرد|طرد|عدّل\\s*صلاحية|غيّر\\s*الصلاحية|اشحن|حوّل\\s*عملات|اسحب/,
  /\\b(balance|coins?|wallet|top[ -]?up|recharge|deposit|withdraw|cash[ -]?out|transfer|payment|billing|transaction|account\\s+details|user\\s+data|private\\s+messages?|passwords?|ban\\s+(?:this\\s+)?user|kick\\s+(?:this\\s+)?user|change\\s+permissions?)\\b/i,
]

export function isAllowedAiQuestion(input) {
  const question = String(input || '').trim()
  if (!question || question.length > 600) return false
  return !BLOCKED_PATTERNS.some(pattern => pattern.test(question))
}

export const AI_REFUSAL =
  'معلش يا صديقي ❤️ أنا مساعد سهرة التعليمي، ومهمتي أشرحلك استخدام التطبيق وأساعدك تستمتع بالغرفة. بيانات الحسابات والشحن خارج اختصاصي تماماً.'

const KNOWLEDGE = [
  { terms: ['غرفة', 'الغرف', 'ادخل الغرفه', 'افتح غرفه', 'انضم لغرفه', 'room', 'rooms', 'join room', 'create room'], ar: 'من صفحة الغرف اختار الغرفة اللي تناسبك واضغط دخول. بعد ما تدخل هتقدر تشارك في الشات وتشوف المايكات المتاحة حسب نظام الغرفة.', en: 'Open the Rooms page, choose a room, then tap Join. Inside, you can chat and see the available microphone seats.' },
  { terms: ['مايك', 'الميكروفون', 'الميك', 'افتح صوتي', 'اتكلم', 'اطلع مايك', 'اصعد مايك', 'مش عارف اتكلم', 'mic', 'microphone', 'unmute', 'speak', 'talk'], ar: 'لو عايز تتكلم، اختار مقعد مايك متاح أو اطلب الصعود، والمضيف يقدر يفتح لك المايك. اتأكد كمان إن إذن الميكروفون مسموح للتطبيق من إعدادات الموبايل.', en: 'To speak, choose an available mic seat or request to go on stage. The room host may need to approve you. Also make sure Sahra has microphone permission in your phone settings.' },
  { terms: ['هدية', 'الهدايا', 'ابعت هديه', 'ارسل هديه', 'gift', 'gifts', 'send a gift'], ar: 'الهدايا بتظهر من زر الهدية أسفل الغرفة. اختار الهدية واقرأ تفاصيلها قبل الإرسال.', en: 'Use the gift button at the bottom of the room to view available gifts. Check the gift details before sending.' },
  { terms: ['ملف شخصي', 'ملفي', 'الصورة الشخصية', 'صورتي', 'اسمي', 'غير اسمي', 'عدل بياناتي', 'profile', 'avatar', 'profile picture', 'change my name'], ar: 'افتح قسم «ملفي» أو الملف الشخصي، ومنه تقدر تعدل الاسم الظاهر والصورة والمعلومات المتاحة.', en: 'Open My Profile to edit your display name, profile picture, and other available profile information.' },
  { terms: ['صديق', 'الأصدقاء', 'اضيف صاحب', 'اضيف صديق', 'متابعه', 'تابع', 'friend', 'friends', 'add friend', 'follow'], ar: 'تقدر توصل لملف العضو من الغرفة أو البحث، وتستخدم خيارات التواصل أو الإضافة المتاحة في التطبيق.', en: 'Open a member profile from a room or search results, then use the available friend or follow option.' },
  { terms: ['رسالة', 'الرسائل', 'الشات', 'الدردشه', 'الدردشة', 'اكتب رساله', 'chat', 'message', 'messages', 'private chat', 'send a message'], ar: 'للكتابة في الغرفة استخدم مربع الرسالة أسفل الشاشة واضغط إرسال. وللمحادثات الشخصية افتح قسم الرسائل؛ أنا لا أقدر أطلع على محتواها.', en: 'Type in the message box at the bottom of the room and tap Send. For personal conversations, open Messages. I cannot access private message contents.' },
  { terms: ['رجوع', 'ارجع', 'اخرج من الغرفه', 'اقفل الغرفه', 'مغادره', 'اغادر', 'back', 'go back', 'leave room', 'exit room'], ar: 'للخروج من الغرفة اضغط زر المغادرة الموجود أعلى الشاشة. ولو تقصد الرجوع لصفحة سابقة استخدم سهم الرجوع.', en: 'To leave a room, tap the Leave button near the top of the screen. Use the back arrow to return to the previous page.' },
  { terms: ['بحث', 'ابحث', 'ادور على', 'دور على', 'ايدي', 'معرف', 'search', 'find user', 'look for a user', 'user id'], ar: 'افتح البحث واكتب اسم العضو أو المعرّف الخاص به، وبعد ظهور النتيجة افتح ملفه الشخصي.', en: 'Open Search, enter the member name or public user ID, then open the matching profile.' },
]
const ARABIC_GREETING = /^(هلا|هلا والله|اهلا|اهلا وسهلا|مرحبا|مرحباً|السلام عليكم|وعليكم السلام|صباح الخير|مساء الخير|هاي)([\\s!،,.؟?]|$)/
const ENGLISH_GREETING = /^(hello|hi|hey|good morning|good afternoon|good evening|howdy)([\\s!,.?]|$)/i
const HELP_CUES = /(ازاي|كيف|فين|اين|امتى|متى|ليه|لماذا|هل|ممكن|عايز|عاوز|محتاج|مش عارف|مش عارفه|حد يعرف|حد يساعد|اشرح|فهمني|ساعدني|اعمل ايه|اعمل اي|طريقة|طريقه|how|where|when|why|what|can you|could you|please help|help me|how do i|how can i)/i

export function normalizeArabicText(value) {
  return String(value || '').toLowerCase().normalize('NFKC')
    .replace(/[\\u064B-\\u065F\\u0670\\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي')
    .replace(/[؟?!،,.;:]/g, ' ').replace(/\\s+/g, ' ').trim()
}

export function detectLocalLanguage(input) {
  const value = String(input || '')
  const arabic = (value.match(/[\\u0600-\\u06FF]/g) || []).length
  const latin = (value.match(/[a-z]/gi) || []).length
  return arabic > 0 && arabic >= latin ? 'ar' : 'en'
}

export function isAutoReplyCandidate(input) {
  const question = normalizeArabicText(input)
  if (!question || question.length > 600 || !isAllowedAiQuestion(input)) return false
  return ARABIC_GREETING.test(question) || ENGLISH_GREETING.test(question) ||
    /[؟?]$/.test(String(input || '').trim()) || HELP_CUES.test(question) ||
    KNOWLEDGE.some(item => item.terms.some(term => question.includes(normalizeArabicText(term))))
}

export function answerAppQuestion(input) {
  if (!isAllowedAiQuestion(input)) return detectLocalLanguage(input) === 'en'
    ? 'Sorry, I can only help with using Sahra. I cannot access account, wallet, payment, or private user information.'
    : AI_REFUSAL
  const question = normalizeArabicText(input)
  const language = detectLocalLanguage(input)
  if (ARABIC_GREETING.test(question)) return 'هلا بيك يا غالي ❤️ نورت سهرة! عامل إيه؟ لو محتاج مساعدة في الغرف أو المايكات أنا معاك.'
  if (ENGLISH_GREETING.test(question)) return 'Hey! ❤️ Welcome to Sahra. I’m your local room assistant. Ask me about rooms, microphones, chat, or using the app.'
  const match = KNOWLEDGE.map(item => ({
    item,
    score: item.terms.reduce((score, term) => score + (question.includes(normalizeArabicText(term)) ? Math.max(1, normalizeArabicText(term).split(' ').length) : 0), 0),
  })).sort((x, y) => y.score - x.score)[0]
  if (match?.score) return language === 'en' ? match.item.en : match.item.ar
  return language === 'en'
    ? 'I can help with Sahra rooms, microphones, gifts, profiles, friends, chat, and search. Could you tell me a little more?'
    : 'فاهم إنك محتاج مساعدة ❤️ ممكن توضح تقصد الغرف ولا المايك ولا الرسائل؟ أنا أقدر أشرح استخدام سهرة خطوة بخطوة.'
}

// Room configuration is deliberately limited to presentation and bot behavior.
export function normalizeRoomBotConfig(config = {}) {
  return {
    enabled: config.enabled === true,
    emergencyStop: config.emergencyStop === true,
    character: ['social', 'formal', 'welcome', 'quiz', 'calm', 'guide'].includes(config.character) ? config.character : 'guide',
    displayName: String(config.displayName || 'مساعد سهرة').slice(0, 32),
    dialect: ['egyptian', 'standard', 'gulf', 'levantine'].includes(config.dialect) ? config.dialect : 'egyptian',
    features: {
      welcome: config.features?.welcome !== false,
      text: config.features?.text !== false,
      voice: config.features?.voice !== false,
      quizzes: config.features?.quizzes !== false,
      autoReply: config.features?.autoReply !== false,
    },
  }
}

const ROOM_CONFIG_PREFIX = 'sahra_local_v1:room_bot:'
export function getRoomBotConfig(roomId) {
  try {
    const value = JSON.parse(localStorage.getItem(ROOM_CONFIG_PREFIX + String(roomId)) || 'null')
    return normalizeRoomBotConfig(value || { enabled: true, character: 'guide', displayName: 'مساعد سهرة' })
  } catch { return normalizeRoomBotConfig({ enabled: true }) }
}
export function setRoomBotConfig(roomId, patch = {}) {
  const next = normalizeRoomBotConfig({ ...getRoomBotConfig(roomId), ...patch })
  try { localStorage.setItem(ROOM_CONFIG_PREFIX + String(roomId), JSON.stringify(next)); return next }
  catch { throw new Error('تعذر حفظ إعدادات مساعد الغرفة على الجهاز.') }
}
export function speakLocal(text, dialect = 'egyptian') {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') return false
  try {
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(String(text || '').slice(0, 500))
    utterance.lang = dialect === 'standard' ? 'ar' : 'ar-EG'
    utterance.rate = 1
    utterance.pitch = 1
    window.speechSynthesis.speak(utterance)
    return true
  } catch { return false }
}
