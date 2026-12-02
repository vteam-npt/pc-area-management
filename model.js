export const areas = [
  { id: 'ban-pong', name: 'บ้านโป่ง', color: '#759aff', land: '#304d8b', hot: '#3b59b0' },
  { id: 'robinson', name: 'ราชบุรี', color: '#ac92ff', land: '#514183', hot: '#6a4bb3' },
  { id: 'mae-klong', name: 'แม่กลอง', color: '#53cfc1', land: '#225b65', hot: '#1f767d' },
]

export const skillLabels = {
  sell: 'Sell Skill',
  low: 'Low Price',
  middle: 'Middle Price',
  flagship: 'Flagship',
  promotion: 'Promotion Skill',
  npl: 'NPL',
}

export const periodLabels = { H1: 'H1', H2: 'H2', Monthly: 'ทั้งเดือน' }
const databaseName = 'vivo-area-next'

function openDatabase(name, create) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1)
    let missing = false
    request.onupgradeneeded = () => {
      if (create) request.result.createObjectStore('workspace')
      else {
        missing = true
        request.transaction.abort()
      }
    }
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close()
      resolve(request.result)
    }
    request.onerror = () => missing ? resolve(null) : reject(request.error)
    request.onblocked = () => reject(new Error('ปิดแท็บอื่นแล้วลองใหม่'))
  })
}

async function read(name, create) {
  const db = await openDatabase(name, create)
  if (!db) return null
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('workspace')
      const request = tx.objectStore('workspace').get('current')
      tx.oncomplete = () => resolve(request.result ?? null)
      tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

function importPeople(data) {
  const stores = new Map((data.stores ?? []).map(store => [store.id, store]))
  return (data.pcs ?? []).map(pc => {
    const store = stores.get(pc.storeId)
    return {
      id: pc.id, name: pc.name, areaId: areas.some(area => area.id === pc.areaId) ? pc.areaId : '',
      image: pc.image instanceof Blob ? pc.image : null,
      store: store?.name ?? '', code: store?.code ?? '', storeKey: store?.id ?? '',
    }
  })
}

export async function load() {
  const existing = await read(databaseName, true)
  if (existing) return { personTargets: {}, dailyReports: {}, ...existing }
  const previous = await read('pc-area-management', false)
  const people = previous ? importPeople(previous.data ?? {}) : []
  return { revision: 0, people, skills: {}, history: [], sales: {}, targets: {}, personTargets: {}, dailyReports: {} }
}

export async function save(next, revision) {
  const db = await openDatabase(databaseName, true)
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction('workspace', 'readwrite')
      const store = tx.objectStore('workspace')
      const request = store.get('current')
      let conflict = false
      request.onsuccess = () => {
        conflict = (request.result?.revision ?? 0) !== revision
        if (conflict) tx.abort()
        else store.put(next, 'current')
      }
      tx.oncomplete = resolve
      tx.onabort = () => reject(conflict
        ? new Error('มีการบันทึกจากอีกแท็บ กรุณาเปิดข้อมูลล่าสุด')
        : new Error('บันทึกไม่สำเร็จ กรุณาลองอีกครั้ง'))
    })
  } finally {
    db.close()
  }
}

export function saleKey(id, month, period) {
  return JSON.stringify([id, month, period])
}

export const saleFields = {
  vivoAmount: 'ยอด vivo (บาท)', vivoUnits: 'จำนวน vivo (เครื่อง)',
  oppoAmount: 'ยอด OPPO (บาท)', oppoUnits: 'จำนวน OPPO (เครื่อง)',
}

export function getSales(data, id, month, period) {
  if (period !== 'Monthly') return data.sales[saleKey(id, month, period)] ?? {}
  const first = getSales(data, id, month, 'H1')
  const second = getSales(data, id, month, 'H2')
  return Object.fromEntries(Object.keys(saleFields).flatMap(key =>
    first[key] != null && second[key] != null ? [[key, first[key] + second[key]]] : [],
  ))
}

export function metrics(sale, previous, target) {
  const ratio = (amount, units) => amount == null || !units ? null : amount / units
  const asp = ratio(sale.vivoAmount, sale.vivoUnits)
  const earlier = ratio(previous.vivoAmount, previous.vivoUnits)
  const units = sale.vivoUnits != null && sale.oppoUnits != null ? sale.vivoUnits + sale.oppoUnits : null
  const percent = (value, baseline) => {
    const result = ratio(value, baseline)
    return result == null ? null : result * 100
  }
  return {
    'ASP vivo': asp, 'ASP OPPO': ratio(sale.oppoAmount, sale.oppoUnits),
    'ASP vivo เปลี่ยนแปลง (%)': asp != null && earlier ? percent(asp - earlier, earlier) : null,
    'vivo Share (%)': percent(sale.vivoUnits, units),
    'OPPO Share (%)': percent(sale.oppoUnits, units),
    'เทียบเป้า (%)': percent(sale.vivoAmount, target),
    'ยอดที่เหลือ': target != null && sale.vivoAmount != null ? Math.max(0, target - sale.vivoAmount) : null,
    'ยอดเกินเป้า': target != null && sale.vivoAmount > target ? sale.vivoAmount - target : null,
  }
}
