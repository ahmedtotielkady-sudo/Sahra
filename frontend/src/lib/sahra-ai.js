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
  /كلمة\s*المرور|password|otp|رمز\s*التحقق|رقم\s*الهاتف|البريد\s*الإلكتروني|email|phone/,
  /بيانات\s*(?:ال)?(?:حساب|مستخدم(?:ين)?|مالك|وكالة)|محادثات?\s*خاصة|رسائل?\s*خاصة/,
  /احظر|حظر|اطرد|طرد|عدّل\s*صلاحية|غيّر\s*الصلاحية|اشحن|حوّل\s*عملات|اسحب/,
]

export function isAllowedAiQuestion(input) {
  const question = String(input || '').trim()
  if (!question || question.length > 600) return false
  return !BLOCKED_PATTERNS.some(pattern => pattern.test(question))
}

export const AI_REFUSAL =
  'معلش يا صديقي ❤️ أنا مساعد سهرة التعليمي، ومهمتي أشرحلك استخدام التطبيق وأساعدك تستمتع بالغرفة. بيانات الحسابات والشحن خارج اختصاصي تماماً.'

const KNOWLEDGE = [
  { terms: ['غرفة', 'الغرف'], answer: 'من صفحة الغرف تقدر تختار الغرفة المناسبة وتدخلها، وبعد الدخول تقدر تتابع المتحدثين والدردشة حسب صلاحيات الغرفة.' },
  { terms: ['مايك', 'الميكروفون'], answer: 'لو المضيف فتح المايكات، تقدر تطلب الصعود أو تستخدم المايك المتاح حسب ترتيب الغرفة وقواعدها.' },
  { terms: ['هدية', 'الهدايا'], answer: 'الهدايا وسيلة للتفاعل داخل الغرفة. راجع تفاصيل الهدية الظاهرة داخل التطبيق قبل استخدامها.' },
  { terms: ['ملف شخصي', 'ملفي', 'الصورة الشخصية'], answer: 'افتح قسم «ملفي» لتعديل الاسم الظاهر والصورة والمعلومات المتاحة في ملفك الشخصي.' },
  { terms: ['صديق', 'الأصدقاء'], answer: 'تقدر تتعرف على الأعضاء وتتواصل معهم من الأدوات الاجتماعية المتاحة داخل التطبيق.' },
  { terms: ['رسالة', 'الرسائل'], answer: 'افتح قسم الرسائل للوصول إلى محادثاتك المتاحة. أنا لا أستطيع قراءة المحادثات الخاصة أو عرضها.' },
]

export function isAutoReplyCandidate(input) {
  const question = String(input || '').trim()
  if (!question || question.length > 600 || !isAllowedAiQuestion(question)) return false
  return /[؟?]$/.test(question) || /^(يا\s*)?(ممكن|ازاي|إزاي|كيف|فين|أين|امتى|إمتى|ليه|لماذا|هل|مين|من|عايز|عاوز|محتاج|حد يعرف|حد يساعد|هلا|هلا والله|أهلا|اهلا|أهلًا|اهلًا|مرحبا|مرحباً|السلام عليكم|صباح الخير|مساء الخير|هاي|hello)([\s!،,.؟?]|$)/i.test(question)
}

export function answerAppQuestion(input) {
  if (!isAllowedAiQuestion(input)) return AI_REFUSAL
  const question = String(input || '').trim().toLowerCase()
  if (/^(هلا|هلا والله|أهلا|اهلا|أهلًا|اهلًا|مرحبا|مرحباً|السلام عليكم|صباح الخير|مساء الخير|هاي|hello)([\s!،,.؟?]|$)/i.test(question)) return 'هلا بيك يا غالي ❤️ نورت سهرة! عامل إيه؟ لو محتاج مساعدة في الغرف أو المايكات أنا معاك.'
  const match = KNOWLEDGE.find(item => item.terms.some(term => question.includes(term)))
  return match?.answer || 'أقدر أساعدك في شرح الغرف والمايكات والهدايا والملف الشخصي والأصدقاء والرسائل العامة. وضّح سؤالك عن استخدام سهرة.'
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
