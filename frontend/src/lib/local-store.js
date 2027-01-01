// Local-only persistence for Sahra. Data stays in this browser/app profile.
const PREFIX = 'sahra_local_v1:'
const listeners = new Map()
const uid = () => (globalThis.crypto?.randomUUID?.() || ('id_' + Date.now() + '_' + Math.random().toString(36).slice(2)))
function read(name) {
  try { const v = JSON.parse(localStorage.getItem(PREFIX + name) || '[]'); return Array.isArray(v) ? v : [] }
  catch { return [] }
}
function write(name, rows) {
  try {
    localStorage.setItem(PREFIX + name, JSON.stringify(rows))
  } catch (cause) {
    const error = new Error('مساحة التخزين على الجهاز ممتلئة. احذف بعض البيانات أو الملفات ثم حاول مرة أخرى.')
    error.code = 'LOCAL_STORAGE_FULL'
    error.cause = cause
    throw error
  }
}
function emit(collection, type, row, id) {
  for (const fn of listeners.get(collection) || []) {
    try { fn({ type, data: row || null, id: id || (row && row.id) }) } catch (e) { console.error(e) }
  }
}
function matches(row, filters = {}) {
  return Object.entries(filters || {}).every(([key, wanted]) => {
    const actual = row?.[key]
    if (wanted && typeof wanted === 'object' && !Array.isArray(wanted)) {
      return Object.entries(wanted).every(([op, val]) => {
        if (op === 'gte') return actual >= val
        if (op === 'gt') return actual > val
        if (op === 'lte') return actual <= val
        if (op === 'lt') return actual < val
        if (op === 'ne') return actual !== val
        if (op === 'in') return Array.isArray(val) && val.includes(actual)
        if (op === 'between') return Array.isArray(val) && actual >= val[0] && actual <= val[1]
        if (op === 'eq') return actual === val
        if (op === 'contains') return Array.isArray(actual) ? actual.includes(val) : String(actual ?? '').includes(String(val))
        return false
      })
    }
    return actual === wanted
  })
}
function selected(collection, params = {}) {
  let rows = read(collection).filter(r => matches(r, params.filters))
  if (params.order) {
    const desc = String(params.order).startsWith('-')
    const key = String(params.order).replace(/^-/, '')
    rows.sort((a,b) => (a?.[key] > b?.[key] ? 1 : a?.[key] < b?.[key] ? -1 : 0) * (desc ? -1 : 1))
  }
  const offset = Math.max(0, Number(params.offset) || 0)
  return rows.slice(offset, params.limit == null ? undefined : offset + Math.max(0, Number(params.limit)))
}
export function subscribeLocal(collection, callback) {
  if (!listeners.has(collection)) listeners.set(collection, new Set())
  listeners.get(collection).add(callback)
  return () => listeners.get(collection)?.delete(callback)
}
export async function localApiCall(action, params = {}) {
  const c = params.collection
  if (!c && !['batch','liveChannels','checkSecret','readSecret','clearSecret'].includes(action)) return null
  let rows = c ? read(c) : []
  const find = id => rows.findIndex(r => r.id === id)
  const save = () => write(c, rows)
  const stamp = new Date().toISOString()
  switch (action) {
    case 'select': case 'selectShared': return selected(c, params)
    case 'get': case 'getShared': return rows.find(r => r.id === params.id) || null
    case 'insert': case 'insertShared': {
      if (c === 'rooms' && params.data?.hostId && rows.some((room) => room.hostId === params.data.hostId)) {
        const error = new Error('يمكن لكل مستخدم إنشاء غرفة واحدة فقط')
        error.code = 'ROOM_LIMIT_REACHED'
        throw error
      }
      const row = { ...params.data, id: params.id || uid(), createdAt: params.data?.createdAt || stamp, updatedAt: stamp }
      rows.push(row); save(); emit(c, 'INSERT', row); return row
    }
    case 'insertMany': case 'insertManyShared': {
      const added = (params.rows || []).map(r => ({ ...r, id: (params.idField && r[params.idField]) || uid(), createdAt: r.createdAt || stamp, updatedAt: stamp }))
      rows.push(...added); save(); added.forEach(r => emit(c, 'INSERT', r)); return added
    }
    case 'update': case 'updateShared': {
      const i = find(params.id); if (i < 0) return null
      rows[i] = { ...rows[i], ...params.data, id: params.id, updatedAt: stamp }; save(); emit(c, 'UPDATE', rows[i]); return rows[i]
    }
    case 'upsert': case 'upsertShared': {
      const i = find(params.id)
      const row = i < 0 ? { ...params.data, id: params.id, createdAt: stamp, updatedAt: stamp } : { ...rows[i], ...params.data, id: params.id, updatedAt: stamp }
      if (i < 0) rows.push(row); else rows[i] = row
      save(); emit(c, i < 0 ? 'INSERT' : 'UPDATE', row); return row
    }
    case 'delete': case 'deleteShared': {
      const i = find(params.id); if (i < 0) return { deleted: false }
      const [row] = rows.splice(i, 1); save(); emit(c, 'DELETE', row, params.id); return { deleted: true }
    }
    case 'deleteMany': case 'deleteManyShared': {
      const removed = rows.filter(r => matches(r, params.filters)); rows = rows.filter(r => !matches(r, params.filters)); save()
      removed.forEach(r => emit(c, 'DELETE', r, r.id)); return { deleted: removed.length }
    }
    case 'count': case 'countShared': return rows.filter(r => matches(r, params.filters)).length
    case 'sum': case 'sumShared': return rows.filter(r => matches(r, params.filters)).reduce((n,r) => n + (Number(r[params.field]) || 0), 0)
    case 'avg': case 'avgShared': { const a=rows.filter(r=>matches(r,params.filters)); return a.length ? a.reduce((n,r)=>n+(Number(r[params.field])||0),0)/a.length : 0 }
    case 'search': case 'searchShared': {
      const q = String(params.query || '').trim().toLowerCase()
      let results = read(c).filter(r => matches(r, params.filters))
      if (q) results = results.filter(r => JSON.stringify(r).toLowerCase().includes(q))
      if (params.order) {
        const desc = String(params.order).startsWith('-')
        const key = String(params.order).replace(/^-/, '')
        results.sort((a,b) => (a?.[key] > b?.[key] ? 1 : a?.[key] < b?.[key] ? -1 : 0) * (desc ? -1 : 1))
      }
      const offset = Math.max(0, Number(params.offset) || 0)
      return results.slice(offset, params.limit == null ? undefined : offset + Math.max(0, Number(params.limit)))
    }
    case 'increment': case 'incrementShared': {
      const i=find(params.id); if(i<0) return null
      rows[i]={...rows[i],[params.field]:(Number(rows[i][params.field])||0)+(Number(params.by)||1),updatedAt:stamp}; save(); emit(c,'UPDATE',rows[i]); return rows[i]
    }
    case 'groupBy': case 'groupByShared': {
      const groups=new Map()
      rows.filter(r=>matches(r,params.filters)).forEach(r=>{const k=r[params.groupField]; const x=groups.get(k)||{key:k,count:0,value:0};x.count++;x.value+=Number(r[params.field])||0;groups.set(k,x)})
      return [...groups.values()]
    }
    case 'history': return []
    case 'batch': {
      const results = []
      for (const op of (Array.isArray(params.ops) ? params.ops : Array.isArray(params.operations) ? params.operations : [])) {
        if (!op || typeof op !== 'object' || typeof op.action !== 'string' || typeof op.collection !== 'string') {
          results.push({ ok: false, error: 'invalid-operation' })
          continue
        }
        const { action: opAction, collection: opCollection, options, ...fields } = op
        const opParams = { ...fields, collection: opCollection }
        if (options && typeof options === 'object') Object.assign(opParams, options)
        const result = await localApiCall(opAction, opParams)
        results.push({ ok: true, result })
      }
      return { results }
    }
    case 'migrateSharedToGroup': return { results: (params.ids||[]).map(id=>({id,ok:false,reason:'local-mode'})) }
    case 'clearSecret': return { cleared: true }
    case 'checkSecret': return { ok: false }
    case 'readSecret': return null
    case 'liveChannels': return []
    default: return null
  }
}
export function clearLocalData() {
  try { Object.keys(localStorage).filter(k => k.startsWith(PREFIX)).forEach(k => localStorage.removeItem(k)) } catch {}
}
