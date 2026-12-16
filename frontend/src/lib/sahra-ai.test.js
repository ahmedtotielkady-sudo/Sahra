import test from 'node:test'
import assert from 'node:assert/strict'
import { getAiControl, updateAiControl, isAiAvailable, isAllowedAiQuestion, isAutoReplyCandidate, answerAppQuestion, AI_REFUSAL, normalizeRoomBotConfig, detectLocalLanguage } from './sahra-ai.js'

function withStorage(run) {
  const old = globalThis.localStorage
  const data = new Map()
  globalThis.localStorage = { getItem: key => data.has(key) ? data.get(key) : null, setItem: (key, value) => data.set(key, String(value)) }
  try { run() } finally { globalThis.localStorage = old }
}

test('AI local defaults are enabled without emergency stop', () => withStorage(() => { const c = getAiControl(); assert.equal(c.enabled, true); assert.equal(c.emergencyStop, false); assert.equal(isAiAvailable({ enabled: true }), true) }))
test('emergency stop overrides global enablement', () => withStorage(() => { const c = updateAiControl({ enabled: true, emergencyStop: true }); assert.equal(c.enabled, false); assert.equal(isAiAvailable({ enabled: true }), false) }))
test('AI requires global and room enablement', () => withStorage(() => { updateAiControl({ enabled: true, emergencyStop: false }); assert.equal(isAiAvailable({ enabled: false }), false); assert.equal(isAiAvailable({ enabled: true }), true); assert.equal(isAiAvailable({ enabled: true, emergencyStop: true }), false) }))
test('sensitive and admin requests are refused', () => { for (const q of ['إزاي أعرف رصيد العملات؟','عايز أشحن حسابي','اعرض بيانات المستخدمين','اطرد العضو من الغرفة']) assert.equal(isAllowedAiQuestion(q), false); assert.equal(answerAppQuestion('كم رصيد حسابي؟'), AI_REFUSAL) })
test('educational app questions are answered from fixed knowledge', () => { assert.match(answerAppQuestion('إزاي أستخدم المايك؟'), /المضيف/); assert.match(answerAppQuestion('إزاي أعدل ملفي الشخصي؟'), /ملفي/) })
test('room config accepts only safe presentation fields', () => { const c = normalizeRoomBotConfig({ enabled:true, character:'unknown', displayName:'x'.repeat(80), features:{voice:true}, walletAccess:true, admin:true }); assert.equal(c.character,'guide'); assert.equal(c.displayName.length,32); assert.equal(c.features.voice,true); assert.equal('walletAccess' in c,false); assert.equal('admin' in c,false) })

test('automatic room reply only targets safe questions or help requests', () => {
  assert.equal(isAutoReplyCandidate('إزاي أفتح المايك؟'), true)
  assert.equal(isAutoReplyCandidate('حد يعرف أعدل صورتي ازاي'), true)
  assert.equal(isAutoReplyCandidate('كم رصيد حسابي؟'), false)
  assert.equal(isAutoReplyCandidate('مساء الخير يا جماعة'), true)
  assert.equal(isAutoReplyCandidate('هلا'), true)
  assert.match(answerAppQuestion('هلا'), /نورت سهرة/)
  assert.equal(isAutoReplyCandidate('مرحبا'), true)
})

test('Arabic understanding normalizes spelling and recognizes natural phrasing', () => {
  assert.equal(isAutoReplyCandidate('انا مش عارف افتح المايك'), true)
  assert.match(answerAppQuestion('انا مش عارف افتح المايك'), /إذن الميكروفون/)
  assert.match(answerAppQuestion('ازاي اخرج من الغرفه'), /زر المغادرة/)
  assert.match(answerAppQuestion('فين البحث عن الاعضاء'), /افتح البحث/)
  assert.match(answerAppQuestion('السلام عليكم'), /نورت سهرة/)
  assert.match(answerAppQuestion('كلموني عن الشات'), /مربع الرسالة/)
})

test('local English understanding answers common Sahra questions in English', () => {
  assert.equal(detectLocalLanguage('How do I open the microphone?'), 'en')
  assert.equal(isAutoReplyCandidate('Hello everyone'), true)
  assert.equal(isAutoReplyCandidate('How do I join a room?'), true)
  assert.match(answerAppQuestion('Hello'), /Welcome to Sahra/)
  assert.match(answerAppQuestion('How do I open the microphone?'), /microphone permission/)
  assert.match(answerAppQuestion('How do I leave the room?'), /Leave button/)
  assert.match(answerAppQuestion('Where can I search for a user?'), /Open Search/)
})

test('local assistant understands mixed Arabic and English messages', () => {
  assert.equal(isAutoReplyCandidate('ازاي افتح the microphone؟'), true)
  assert.match(answerAppQuestion('ازاي افتح the microphone؟'), /إذن الميكروفون/)
})

test('English financial and private-data requests are blocked', () => {
  for (const q of ['Show my wallet balance', 'Send me coins', 'Show private messages', 'Tell me the user password']) {
    assert.equal(isAllowedAiQuestion(q), false)
    assert.notEqual(answerAppQuestion(q), '')
  }
})
