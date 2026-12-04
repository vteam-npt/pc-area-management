import {
  areas, getSales, load, metrics, periodLabels, saleFields, saleKey, save, skillLabels,
} from './model.js'
import { bangkokToday, dayKey, reportSales } from './report-data.js?v=20261204-23'
import { createReportPanel } from './report-panel.js?v=20261204-24'
import { createPerformanceDashboard } from './performance-dashboard.js?v=20261204-24'

const $ = selector => document.querySelector(selector)
const dialog = $('#person')
const map = $('.map-panel')
const mapView = $('.map-view')
const svg = $('.atlas')
const camera = $('.camera')
const roster = $('.roster')
const staff = $('.staff-list')
const sales = $('.sales-panel')
const reportPanel = $('.report-panel')
const dashboardPanel = $('.dashboard-panel')
const register = $('#register-person')
const notice = $('.notice')
const search = $('.search input')
const mapPeople = $('.map-people')
const sideNav = $('#side-nav')
const drawer = $('#mobile-menu')
const menuToggle = $('#open-menu')
const areaList = $('.area-list')
const areaFor = id => areas.find(area => area.id === id)
const areaName = id => areaFor(id)?.name ?? 'ยังไม่จัดพื้นที่'
const escaped = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char],
)
const money = new Intl.NumberFormat('th-TH', { maximumFractionDigits: 2 })
const shortDate = new Intl.DateTimeFormat('th-TH', { dateStyle: 'medium' })
const photos = new Map()
const viewScroll = new Map()
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
const pressable = 'button, a[href], summary, select, input:not([type=hidden]), .map-pin'

let saved
let draft
let dirty = false
let saving = false
let selected = ''
let view = 'map'
let profile = null
let noticeTimer
let dragId = ''
let mapData = []
let mapReady = false
let lastProfileButton
const targetPeriods = ['Monthly', 'H1', 'H2']
const salesView = {
  month: bangkokToday().slice(0, 7), period: 'H1', person: '',
}

function playMotion(element, id, frames, duration) {
  if (!element || reducedMotion.matches) return
  for (const animation of element.getAnimations()) {
    if (animation.id === id) animation.cancel()
  }
  element.animate(frames, { id, duration, easing: 'ease-out' })
}

function pressFeedback(element) {
  playMotion(element, 'app-press', [{ filter: 'brightness(.83)' }, { filter: 'brightness(1)' }], 145)
}

function revealContent(element) {
  playMotion(element, 'app-reveal', [{ opacity: .76, transform: 'translateY(4px)' },
    { opacity: 1, transform: 'none' }], 165)
}

document.addEventListener('click', event => {
  const control = event.target.closest?.(pressable)
  if (!control || control.matches(':disabled,[aria-disabled=true]')) return
  pressFeedback(control.matches('.map-pin') ? control.querySelector('.pin-head') : control)
}, { capture: true })

reducedMotion.addEventListener('change', () => {
  if (!reducedMotion.matches) return
  for (const animation of document.getAnimations()) {
    if (animation.id === 'app-press' || animation.id === 'app-reveal') animation.cancel()
  }
})

function alertStatus(message) {
  clearTimeout(noticeTimer)
  notice.textContent = message
  notice.hidden = false
  revealContent(notice)
  noticeTimer = setTimeout(() => { notice.hidden = true }, 4000)
}

function changes(value) {
  dirty = value
  $('.savebar').hidden = !value
}

function setBusy(value) {
  saving = value
  $('#save').disabled = value
  $('#cancel').disabled = value
  register.disabled = value
}

function disposeUnusedPhotos() {
  const kept = new Set([...saved.people, ...draft.people].map(person => person.image))
  for (const [blob, url] of photos) {
    if (!kept.has(blob)) {
      URL.revokeObjectURL(url)
      photos.delete(blob)
    }
  }
}

function avatar(person) {
  if (!(person.image instanceof Blob)) {
    return '<span class="avatar" aria-hidden="true">' + escaped(person.name.slice(0, 1)) + '</span>'
  }
  if (!photos.has(person.image)) photos.set(person.image, URL.createObjectURL(person.image))
  return '<img class="avatar" width="40" height="40" src="' + photos.get(person.image) + '" alt="" decoding="async">'
}

function announceMove(person, area) {
  alertStatus(person.name + ' · ' + areaName(area))
}

function movePerson(id, area) {
  if (!draft || saving) return
  const person = draft.people.find(item => item.id === id)
  if (!person || person.areaId === area) return
  person.areaId = area
  changes(true)
  renderRoster()
  announceMove(person, area)
}

function connectDrop(node, area) {
  node.addEventListener('dragover', event => {
    if (!dragId) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    node.classList.add('drop')
  })
  node.addEventListener('dragleave', event => {
    if (!node.contains(event.relatedTarget)) node.classList.remove('drop')
  })
  node.addEventListener('drop', event => {
    if (!dragId) return
    event.preventDefault()
    node.classList.remove('drop')
    movePerson(dragId, area)
  })
}

function drawMap() {
  $('.context').innerHTML = mapData.filter(item => !item.id).map(item =>
    '<path d="' + item.path + '"></path>',
  ).join('')
  $('.districts').innerHTML = areas.map(area => {
    const shape = mapData.find(item => item.id === area.id)
    return '<g class="district" data-area="' + area.id + '" style="--land:' + area.land +
      ';--deep:' + area.color + ';--hot:' + area.hot + ';--edge:' + area.color + '">' +
      '<path class="depth" d="' + shape.path + '"></path><path class="surface" d="' + shape.path + '"></path></g>'
  }).join('')
  $('.pins').innerHTML = areas.map(area => {
    const [x, y] = mapData.find(item => item.id === area.id).pin
    return '<g class="map-pin" data-area="' + area.id + '" role="button" tabindex="0" aria-label="หมุด ' +
      area.name + '" transform="translate(' + x + ' ' + y + ')">' +
      '<ellipse rx="17" ry="7" fill="' + area.color + '" fill-opacity=".23"></ellipse>' +
      '<g class="pin-head"><path fill="' + area.color +
      '" stroke="white" stroke-width="2" d="M0,0C-4,-7 -15,-17 -15,-25A15,15 0 0 1 15,-25C15,-17 4,-7 0,0Z"></path>' +
      '<circle cy="-25" r="5" fill="white"></circle><rect class="pin-tag" x="-63" y="-75" width="126" height="31" rx="9"></rect>' +
      '<text class="pin-label" y="-54">' + area.name + '</text></g></g>'
  }).join('')
  map.querySelectorAll('[data-area]').forEach(node => {
    node.addEventListener('click', () => selectArea(node.dataset.area))
    if (node.classList.contains('map-pin')) {
      node.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          pressFeedback(node.querySelector('.pin-head'))
          selectArea(node.dataset.area)
        }
      })
    }
    connectDrop(node, node.dataset.area)
  })
  connectDrop($('#overview'), '')
  mapReady = true
  updateCamera()
}

function updateCamera() {
  if (!mapReady) return
  map.classList.toggle('focused', Boolean(selected))
  const shape = mapData.find(item => item.id === selected)
  if (shape) {
    const [l, t, r, b] = shape.bounds
    const scale = Math.min(1.95, 625 / (r - l), 420 / (b - t))
    const x = 480 - (l + r) * .5 * scale
    const y = 342 - (t + b) * .5 * scale
    camera.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + scale + ')'
  } else camera.style.transform = 'translate(0px,0px) scale(1)'
  map.querySelectorAll('[data-area]').forEach(node => {
    const active = node.dataset.area === selected
    node.classList.toggle('active', active)
    if (node.matches('button,[role=button]')) node.setAttribute('aria-pressed', String(active))
    if (node.classList.contains('map-pin')) {
      node.setAttribute('tabindex', selected && !active ? '-1' : '0')
      if (selected && !active) node.setAttribute('aria-hidden', 'true')
      else node.removeAttribute('aria-hidden')
    }
  })
}

function selectArea(id) {
  if (!draft) return
  selected = id
  search.value = ''
  updateCamera()
  areaList.querySelectorAll('button').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.area === selected))
  })
  renderRoster(Boolean(id))
}

function storeLine(person, separator = ' · ') {
  const store = String(person.store ?? '').trim()
  const code = String(person.code ?? '').trim()
  return store.split(/\s+/).at(-1) === code ? store : [store, code].filter(Boolean).join(separator)
}

function renderRoster(animate = false) {
  const query = search.value.trim().toLocaleLowerCase('th-TH')
  const people = draft.people.filter(person => {
    const text = [person.name, person.nickname, person.employeeCode, person.store, person.code].join(' ').toLocaleLowerCase('th-TH')
    return text.includes(query)
  })
  $('#staff-count').textContent = String(people.length)
  $('.summary').textContent = view === 'sales' ? 'vivo และ OPPO' :
    view === 'map' || view === 'staff' ? (view === 'map' ? '3 พื้นที่ · ' : '') + draft.people.length + ' คน' : ''
  staff.innerHTML = people.map(person =>
    '<button draggable="true" class="staff-row" data-person="' + escaped(person.id) +
    '">' + avatar(person) + '<span><strong>' +
    escaped(person.name) + '</strong><small>' + escaped(storeLine(person) || areaName(person.areaId)) +
    '</small></span><span aria-hidden="true" class="chevron">›</span></button>',
  ).join('') || '<p class="empty">' + (query ? 'ไม่พบพนักงานที่ค้นหา' : 'ยังไม่มีพนักงาน') + '</p>'
  staff.scrollTop = 0
  const onMap = draft.people.filter(person => selected && person.areaId === selected).slice(0, 9)
  mapPeople.hidden = !onMap.length
  mapPeople.innerHTML = onMap.map((person, index) => {
    const label = escaped(person.nickname || person.name)
    const [initial = ''] = String(person.store ?? '').trim()
    const store = storeLine(person)
    const shortStore = [initial.toUpperCase(), String(person.code ?? '').trim()].filter(Boolean).join(' ')
    return '<button draggable="true" class="map-person" data-person="' + escaped(person.id) + '" aria-label="เปิดข้อมูล ' +
      label + '" title="' + label + (store ? ' · ' + escaped(store) : '') + '"' +
      (store ? ' aria-description="' + escaped(store) + '"' : '') + '><span class="map-person-content' +
      (animate ? ' person-tile' : '') + '" style="--delay:' + (80 + index * 12) + 'ms">' +
      '<span class="portrait-ring">' + avatar(person) + '</span><span class="map-person-name">' +
      label + '</span>' + (shortStore ? '<span class="map-person-store">' + escaped(shortStore) + '</span>' : '') + '</span></button>'
  }).join('')
}

function updateNavigation() {
  sideNav.querySelectorAll('button').forEach(button => {
    const active = button.dataset.view === view
    if (active) button.setAttribute('aria-current', 'page')
    else button.removeAttribute('aria-current')
  })
}

function setView(next, previousScroll) {
  if (!draft || next === view) return false
  viewScroll.set(view, previousScroll)
  view = next
  const showMap = view === 'map'
  const showSales = view === 'sales'
  const showReports = view === 'reports'
  const showDashboard = view === 'dashboard'
  $('h1').textContent = {
    map: 'พื้นที่ดูแล', staff: 'พนักงาน', reports: 'สรุปรายวัน', dashboard: 'แดชบอร์ด',
    sales: 'เป้ารายพนักงาน',
  }[view]
  mapView.hidden = !showMap
  roster.hidden = view !== 'staff'
  sales.hidden = !showSales
  reportPanel.hidden = !showReports
  dashboardPanel.hidden = !showDashboard
  updateNavigation()
  search.value = ''
  renderRoster()
  if (showSales) renderSales()
  if (showReports) reports.show()
  if (showDashboard) dashboard.show()
  window.scrollTo(0, viewScroll.get(view) ?? 0)
  revealContent([sales, mapView, roster, reportPanel, dashboardPanel].find(element => !element.hidden))
  return true
}

const options = (entries, value) => entries.map(([key, label]) =>
  '<option value="' + escaped(key) + '"' + (key === value ? ' selected' : '') + '>' +
  escaped(label) + '</option>',
).join('')

const field = (label, inner, full = false) =>
  '<label class="field' + (full ? ' full' : '') + '"><span>' + escaped(label) + '</span>' + inner + '</label>'

function scoreChanges(id, scores) {
  return Object.keys(skillLabels).flatMap(skill => {
    const before = saved.skills[id]?.[skill] ?? null
    const after = scores[skill] ?? null
    return before === after ? [] : [{ id, skill, before, after }]
  })
}

function updatePersonDialog(seekFocus = true) {
  const person = draft.people.find(item => item.id === profile.id)
  const editing = profile.tab === 'edit'
  const showingInfo = profile.tab === 'info'
  const newPerson = !person
  const details = person && !showingInfo ? [
    person.employeeCode ? 'รหัส ' + person.employeeCode : '',
    person.nickname && person.nickname !== person.name ? person.nickname : '',
    person.age != null ? person.age + ' ปี' : '',
    storeLine(person),
  ].filter(Boolean).join(' · ') : ''
  const { scores } = profile
  const history = draft.history.filter(item => item.id === person?.id)
  const tabButton = (key, label) => '<button type="button" class="secondary" data-profile-tab="' + key +
    '" aria-pressed="' + (profile.tab === key) + '">' + label + '</button>'
  let body
  if (editing) {
    body = '<form id="staff-form"><fieldset class="form-grid"' + (saving ? ' disabled' : '') + '>' +
      field('ชื่อพนักงาน', '<input name="name" required maxlength="100" value="' + escaped(person?.name) + '">', true) +
      field('ชื่อเล่น', '<input name="nickname" maxlength="40" value="' + escaped(person?.nickname) + '">') +
      field('อายุ (ปี)', '<input name="age" type="number" inputmode="numeric" min="1" step="1" value="' + escaped(person?.age) + '">') +
      field('รหัสพนักงาน', '<input name="employeeCode" maxlength="40" value="' + escaped(person?.employeeCode) + '">', true) +
      field('ร้านประจำ', '<input name="store" maxlength="100" value="' + escaped(person?.store) + '">') +
      field('รหัสร้าน', '<input name="code" maxlength="30" value="' + escaped(person?.code) + '">') +
      field('พื้นที่', '<select name="area">' + options([['', 'ยังไม่จัดพื้นที่'], ...areas.map(area => [area.id, area.name])],
        person?.areaId ?? selected) + '</select>', true) +
      field('รูปพนักงาน', '<input name="picture" type="file" accept="image/*">', true) +
      (person?.image ? field('ลบรูปปัจจุบัน', '<input name="removePicture" type="checkbox">', true) : '') + '</fieldset>' +
      '<div class="form-actions">' + (newPerson ? '' :
        '<button type="button" class="secondary danger" id="delete-person">ลบพนักงาน</button>') +
      '<button class="primary" type="submit">' + (newPerson ? 'เพิ่มพนักงาน' : 'ใช้การแก้ไข') + '</button></div></form>'
  } else if (showingInfo) {
    const fields = [
      ['ชื่อเล่น', person.nickname], ['อายุ', person.age == null ? '' : person.age + ' ปี'],
      ['รหัสพนักงาน', person.employeeCode], ['ร้านประจำ', person.store],
      ['รหัสร้าน', person.code], ['พื้นที่', areaName(person.areaId)],
    ]
    body = '<dl class="person-data">' + fields.map(([label, value]) =>
      '<div><dt>' + label + '</dt><dd>' + escaped(value || '—') + '</dd></div>',
    ).join('') + '</dl>'
  } else if (profile.tab === 'history') {
    body = '<ul class="history-list">' + history.map(item =>
      '<li><span>' + skillLabels[item.skill] + ' · ' + (item.before ?? '–') + ' → ' +
      (item.after ?? '–') + '</span><time datetime="' + escaped(item.time) + '">' +
      shortDate.format(new Date(item.time)) + '</time></li>',
    ).join('') + '</ul>'
  } else {
    body = '<form id="assessment-form">' + Object.entries(skillLabels).map(([skill, label]) =>
      '<div class="skill-row"><strong id="label-' + skill + '">' + label + '</strong><div class="rating" role="group" aria-labelledby="label-' +
      skill + '">' + Array.from({ length: 10 }, (_, index) => {
        const score = index + 1
        return '<button type="button" class="' + (scores[skill] >= score ? 'marked' : '') +
          '" data-skill="' + skill + '" data-score="' + score + '" aria-label="' + score +
          ' จาก 10" aria-pressed="' + (scores[skill] === score) + '">' + (scores[skill] >= score ? '●' : '○') + '</button>'
      }).join('') + '</div></div>',
    ).join('') + '<div class="form-actions"><span role="status"></span>' +
      '<button type="submit" class="primary"' + (scoreChanges(profile.id, scores).length ? '' : ' disabled') +
      '>ส่งผลประเมิน</button></div></form>'
  }
  dialog.innerHTML = '<div class="dialog-inner"><div class="dialog-top"><span>' + (newPerson ? 'พนักงานใหม่' : showingInfo ? 'ข้อมูลพนักงาน' : areaName(person.areaId)) +
    '</span><button type="button" class="close" aria-label="ปิด">×</button></div>' +
    (person ? '<div class="person-head' + (showingInfo ? ' person-head-info' : '') + '">' + avatar(person) + '<div><h2 id="person-heading">' +
      escaped(person.name) + '</h2>' + (details ? '<p>' + escaped(details) + '</p>' : '') + '</div></div>' :
      '<h2 id="person-heading" class="dialog-top">ลงทะเบียนพนักงาน</h2>') +
    (newPerson ? '' : '<nav class="profile-tabs" aria-label="รายละเอียดพนักงาน">' +
      tabButton('info', 'ข้อมูล') + tabButton('skills', 'ประเมิน') +
      (history.length ? tabButton('history', 'ประวัติ') : '') + tabButton('edit', 'แก้ไข') + '</nav>') +
    '<div class="profile-body">' + body + '</div></div>'
  if (seekFocus && dialog.open) {
    const active = dialog.querySelector(editing ? '[name=name]' : '[data-profile-tab][aria-pressed=true]')
    active?.focus()
  }
}

function openPerson(id, source = null, tab = id ? 'skills' : 'edit') {
  if (saving || !draft) return
  lastProfileButton = source
  profile = { id, tab, scores: { ...draft.skills[id] } }
  updatePersonDialog()
  dialog.showModal()
  dialog.querySelector(id ? '.close' : '[name=name]')?.focus()
}

async function submitAssessment(form) {
  const { id, scores } = profile
  const updates = scoreChanges(id, scores)
  if (!updates.length) return
  const feedback = form.querySelector('[role=status]')
  if (!saved.people.some(person => person.id === id)) {
    feedback.textContent = 'กรุณาบันทึกข้อมูลพนักงานก่อนส่งผลประเมิน'
    return
  }
  const submit = form.querySelector('[type=submit]')
  const time = new Date().toISOString()
  submit.disabled = true
  try {
    await persistWorkspaceChange(workspace => ({
      ...workspace,
      skills: { ...workspace.skills, [id]: scores },
      history: [...updates.map(update => ({ ...update, time })), ...workspace.history],
    }))
    dialog.close()
    alertStatus('บันทึกผลประเมินแล้ว')
  } catch (error) {
    feedback.textContent = error.message
    submit.disabled = false
  }
}

async function imageFromFile(file) {
  if (!file?.size) return null
  if (!file.type.startsWith('image/')) throw new Error('กรุณาเลือกไฟล์รูปภาพ')
  const bitmap = await createImageBitmap(file)
  try {
    const side = Math.max(bitmap.width, bitmap.height)
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, 500 / side)
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    return await new Promise((resolve, reject) => canvas.toBlob(blob =>
      blob ? resolve(blob) : reject(new Error('อ่านรูปไม่ได้')), 'image/webp', .9))
  } finally {
    bitmap.close()
  }
}

function normalizeStore(previous, name, code) {
  if (!name && !code) return ''
  if (previous && previous.store === name && previous.code === code) return previous.storeKey
  return draft.people.find(person => person.store === name && person.code === code)?.storeKey ??
    crypto.randomUUID()
}

dialog.addEventListener('submit', async event => {
  event.preventDefault()
  if (saving) return
  if (event.target.id === 'assessment-form') return void submitAssessment(event.target)
  if (event.target.id !== 'staff-form') return
  const form = event.target
  const data = new FormData(form)
  const name = data.get('name').trim()
  if (!name) {
    form.elements.name.setCustomValidity('กรุณาระบุชื่อพนักงาน')
    form.elements.name.reportValidity()
    return
  }
  const nickname = data.get('nickname').trim()
  const employeeCode = data.get('employeeCode').trim()
  const age = data.get('age') === '' ? null : form.elements.age.valueAsNumber
  if (age !== null && (!Number.isSafeInteger(age) || age < 1)) {
    form.elements.age.setCustomValidity('กรุณากรอกอายุเป็นจำนวนเต็มตั้งแต่ 1 ปี')
    form.elements.age.reportValidity()
    return
  }
  const editingProfile = profile
  const old = draft.people.find(person => person.id === editingProfile.id)
  const submit = form.querySelector('[type=submit]')
  submit.disabled = true
  try {
    const image = await imageFromFile(data.get('picture'))
    if (!dialog.open || profile !== editingProfile) return
    const store = data.get('store').trim()
    const code = data.get('code').trim()
    const person = {
      id: old?.id ?? crypto.randomUUID(), name, nickname, age, employeeCode, store, code,
      storeKey: normalizeStore(old, store, code), areaId: data.get('area'),
      image: image ?? (data.has('removePicture') ? null : old?.image ?? null),
    }
    if (old) Object.assign(old, person)
    else draft.people.push(person)
    changes(true)
    renderRoster()
    if (view === 'sales') renderSales()
    disposeUnusedPhotos()
    dialog.close()
  } catch {
    const picture = form.elements.picture
    picture.setCustomValidity('อ่านรูปไม่ได้ กรุณาเลือกรูปใหม่')
    picture.reportValidity()
  } finally {
    submit.disabled = false
  }
})

dialog.addEventListener('input', event => event.target.setCustomValidity?.(''))
dialog.addEventListener('cancel', event => { if (saving) event.preventDefault() })
dialog.addEventListener('click', event => {
  if (saving) return
  if (event.target === dialog || event.target.closest('.close')) return void dialog.close()
  const tab = event.target.closest('[data-profile-tab]')
  if (tab) {
    if (profile.tab === tab.dataset.profileTab) return
    profile.tab = tab.dataset.profileTab
    updatePersonDialog()
    revealContent(dialog.querySelector('.profile-body'))
    return
  }
  const rating = event.target.closest('[data-skill]')
  if (rating) {
    const { skill, score } = rating.dataset
    const values = profile.scores
    values[skill] = values[skill] === Number(score) ? null : Number(score)
    updatePersonDialog(false)
    const nextRating = dialog.querySelector('[data-skill="' + skill + '"][data-score="' + score + '"]')
    nextRating.focus()
    pressFeedback(nextRating)
  }
  if (event.target.id === 'delete-person' && confirm('ลบพนักงานคนนี้?')) {
    draft.people = draft.people.filter(person => person.id !== profile.id)
    changes(true)
    renderRoster()
    dialog.close()
  }
})
dialog.addEventListener('close', () => {
  if (lastProfileButton?.isConnected) lastProfileButton.focus({ preventScroll: true })
  else if (!roster.hidden) register.focus({ preventScroll: true })
  profile = null
})

function previousPeriod(month, period) {
  if (period === 'H2') return [month, 'H1']
  const [year, number] = month.split('-').map(Number)
  const prev = new Date(year, number - 2, 1)
  return [prev.getFullYear() + '-' + String(prev.getMonth() + 1).padStart(2, '0'), period === 'H1' ? 'H2' : period]
}

function salesTotals(values) {
  const complete = Object.entries(values).filter(([, value]) => value != null)
  if (!complete.length) return ''
  return '<dl class="sales-results">' + complete.map(([name, value]) =>
    '<div><dt>' + escaped(name) + '</dt><dd>' + money.format(value) + '</dd></div>',
  ).join('') + '</dl>'
}

function renderSales(formValues) {
  const { month, period } = salesView
  if (!draft.people.some(person => person.id === salesView.person)) salesView.person = draft.people[0]?.id ?? ''
  const id = salesView.person
  const previous = previousPeriod(month, period)
  const key = saleKey(id, month, period)
  const figures = reportSales(draft.dailyReports, id, month, period) ?? getSales(draft, id, month, period)
  const baseline = reportSales(draft.dailyReports, id, ...previous) ?? getSales(draft, id, ...previous)
  const target = draft.personTargets[key]
  const config = id ? field('พนักงาน', '<select id="sales-id">' +
    options(draft.people.map(person => {
      const nickname = String(person.nickname ?? '').trim()
      const label = nickname || String(person.employeeCode ?? '').trim() || 'ยังไม่ระบุชื่อเล่น'
      return [person.id, [label, storeLine(person, ' ')].filter(Boolean).join(' · ')]
    }), id) + '</select>') : ''
  const entries = targetPeriods.map(targetPeriod => {
    const value = formValues?.get(targetPeriod) ?? draft.personTargets[saleKey(id, month, targetPeriod)]
    const label = targetPeriod === 'Monthly' ? 'เป้าทั้งเดือน' : 'เป้า ' + periodLabels[targetPeriod]
    return field(label + ' (บาท)',
      '<input name="' + targetPeriod + '" type="number" min="0" step=".01" value="' + escaped(value) +
      '" inputmode="decimal">', targetPeriod === 'Monthly')
  }).join('')
  sales.innerHTML = '<div class="sales-head"><div class="periods" role="group" aria-label="รอบยอดขาย">' + Object.entries(periodLabels).map(([value, label]) =>
    '<button class="secondary" data-period="' + value + '" aria-pressed="' + (period === value) + '">' + label + '</button>',
  ).join('') + '</div></div><div class="form-grid sales-form">' + config +
    field('เดือน', '<input id="month" type="month" value="' + month + '">') + '</div>' +
    (id ? '<div class="sales-body">' + salesTotals({
      ...Object.fromEntries(Object.entries(figures).map(([name, value]) => [saleFields[name], value])),
      ...metrics(figures, baseline, target),
    }) +
      '<form class="sales-form"><div class="form-grid">' + entries +
      '</div><div class="form-actions"><button class="primary" type="submit">ใช้การแก้ไข</button></div></form></div>' :
      '<p class="empty">ลงทะเบียนพนักงานก่อนตั้งเป้า</p>')
}

sales.addEventListener('click', event => {
  const period = event.target.closest('[data-period]')?.dataset.period
  if (!period || period === salesView.period) return
  const form = sales.querySelector('form')
  salesView.period = period
  renderSales(form ? new FormData(form) : undefined)
  sales.querySelector('[data-period="' + period + '"]')?.focus({ preventScroll: true })
  revealContent(sales.querySelector('.sales-body'))
})
sales.addEventListener('change', event => {
  if (event.target.id === 'month' && event.target.value) salesView.month = event.target.value
  else if (event.target.id === 'sales-id') salesView.person = event.target.value
  else return
  renderSales()
  sales.querySelector('#' + event.target.id)?.focus({ preventScroll: true })
  revealContent(sales.querySelector('.sales-body'))
})
sales.addEventListener('input', ({ target }) => {
  const { form, name, valueAsNumber } = target
  if (!form || !targetPeriods.includes(name) || !target.value || !target.validity.valid) return
  const cents = Math.round(valueAsNumber * 100)
  if (name === 'Monthly') {
    const firstHalf = Math.floor(cents / 2)
    form.elements.H1.value = firstHalf / 100
    form.elements.H2.value = (cents - firstHalf) / 100
  } else {
    const otherHalf = name === 'H1' ? 'H2' : 'H1'
    form.elements[otherHalf].value = cents / 100
    form.elements.Monthly.value = (cents * 2) / 100
  }
})

sales.addEventListener('submit', event => {
  event.preventDefault()
  if (saving) return
  const values = new FormData(event.target)
  for (const targetPeriod of targetPeriods) {
    const value = values.get(targetPeriod)
    const key = saleKey(salesView.person, salesView.month, targetPeriod)
    if (value === '') delete draft.personTargets[key]
    else draft.personTargets[key] = Number(value)
  }
  changes(true)
  renderSales()
  revealContent(sales.querySelector('.sales-body'))
})

$('#save').addEventListener('click', async () => {
  if (!dirty || saving) return
  setBusy(true)
  try {
    const next = { ...draft, revision: saved.revision + 1 }
    await save(next, saved.revision)
    saved = next
    draft = structuredClone(next)
    changes(false)
    renderRoster()
    if (view === 'sales') renderSales()
    if (view === 'reports') reports.show()
    if (view === 'dashboard') dashboard.show()
    dashboard.refreshBadge()
    disposeUnusedPhotos()
    alertStatus('บันทึกแล้ว')
  } catch (error) {
    alertStatus(error.message)
  } finally {
    setBusy(false)
  }
})

$('#cancel').addEventListener('click', () => {
  if (saving) return
  draft = structuredClone(saved)
  changes(false)
  renderRoster()
  if (view === 'sales') renderSales()
  if (view === 'reports') reports.show()
  if (view === 'dashboard') dashboard.show()
  disposeUnusedPhotos()
})

function setupAreaButtons() {
  areaList.innerHTML = areas.map(area =>
    '<button data-area="' + area.id + '" aria-pressed="false" aria-label="เลือกพื้นที่ ' + area.name +
    '" style="--area-color:' + area.color + '"><span class="area-dot"></span>' + area.name + '</button>',
  ).join('')
  areaList.querySelectorAll('button').forEach(button => {
    button.addEventListener('click', () => selectArea(button.dataset.area))
    connectDrop(button, button.dataset.area)
  })
}

function setupNavigation() {
  const smallScreen = matchMedia('(max-width: 860px)')
  function closeMenu() {
    drawer.close()
    menuToggle.setAttribute('aria-expanded', 'false')
  }
  function placeNavigation() {
    if (!smallScreen.matches && drawer.open) closeMenu()
    const container = smallScreen.matches ? drawer.querySelector('.drawer-content') : $('.sidebar')
    container.append(sideNav)
  }
  placeNavigation()
  smallScreen.addEventListener('change', placeNavigation)

  menuToggle.addEventListener('click', () => {
    drawer.showModal()
    menuToggle.setAttribute('aria-expanded', 'true')
  })
  drawer.addEventListener('cancel', event => {
    event.preventDefault()
    closeMenu()
  })
  drawer.addEventListener('click', event => {
    if (event.target === drawer || event.target.closest('.close')) closeMenu()
  })
  sideNav.addEventListener('click', event => {
    const button = event.target.closest('button')
    if (!draft || !button) return
    const page = button.dataset.view
    const previousScroll = window.scrollY
    const fromDrawer = drawer.open
    if (fromDrawer) closeMenu()
    const changed = setView(page, previousScroll)
    if (page === 'map') selectArea('')
    if (fromDrawer) {
      if (changed) $('h1').focus({ preventScroll: true })
      else if (window.scrollY !== previousScroll) window.scrollTo(0, previousScroll)
    }
  })
}
let suppressTouchClick = 0
let mapActionSource
const actionDialog = document.createElement('dialog')
actionDialog.id = 'person-action'
actionDialog.setAttribute('aria-labelledby', 'person-action-title')
actionDialog.innerHTML = '<div class="dialog-inner person-action-content">' +
  '<button type="button" class="close" aria-label="ปิดตัวเลือก" autofocus>×</button>' +
  '<div class="person-action-photo"></div><h2 id="person-action-title"></h2>' +
  '<div class="person-action-buttons"><button type="button" class="primary" data-person-action="reports">ส่งยอด</button>' +
  '<button type="button" class="secondary" data-person-action="skills">Skill</button>' +
  '<button type="button" class="secondary" data-person-action="info">ข้อมูล</button></div></div>'
document.body.append(actionDialog)

staff.addEventListener('click', event => {
  const button = event.target.closest('[data-person]')
  if (button) openPerson(button.dataset.person, button)
})
mapPeople.addEventListener('click', event => {
  if (saving || !draft || (event.detail && performance.now() < suppressTouchClick)) return
  const button = event.target.closest('[data-person]')
  const person = draft.people.find(item => item.id === button?.dataset.person)
  if (!person) return
  mapActionSource = button
  actionDialog.querySelector('.person-action-photo').innerHTML = avatar(person)
  $('#person-action-title').textContent = person.nickname || person.name
  actionDialog.showModal()
})
actionDialog.addEventListener('click', event => {
  if (event.target === actionDialog || event.target.closest('.close')) return void actionDialog.close()
  const button = event.target.closest('[data-person-action]')
  if (!button) return
  const id = mapActionSource.dataset.person
  const action = button.dataset.personAction
  const previousScroll = window.scrollY
  actionDialog.close()
  if (action === 'reports') {
    reports.selectPerson(id)
    setView('reports', previousScroll)
    $('h1').focus({ preventScroll: true })
  } else {
    openPerson(id, mapActionSource, action)
  }
})

let touchDrag
mapPeople.addEventListener('pointerdown', event => {
  if (saving || event.pointerType !== 'touch') return
  const row = event.target.closest('[data-person]')
  if (!row) return
  touchDrag = { pointer: event.pointerId, x: event.clientX, y: event.clientY, id: row.dataset.person }
})
mapPeople.addEventListener('pointermove', event => {
  if (touchDrag?.pointer !== event.pointerId) return
  if (!touchDrag.ghost && Math.hypot(event.clientX - touchDrag.x, event.clientY - touchDrag.y) < 12) return
  if (!touchDrag.ghost) {
    const person = draft.people.find(item => item.id === touchDrag.id)
    const ghost = document.createElement('div')
    ghost.className = 'drag-portrait'
    ghost.innerHTML = avatar(person)
    document.body.append(ghost)
    touchDrag.ghost = ghost
  }
  touchDrag.ghost.style.translate = event.clientX + 'px ' + event.clientY + 'px'
  touchDrag.target?.classList.remove('drop')
  touchDrag.target = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-area],#overview')
  touchDrag.target?.classList.add('drop')
})
function finishTouchDrag(event) {
  if (touchDrag?.pointer !== event.pointerId) return
  const { id, ghost, target } = touchDrag
  touchDrag = null
  if (ghost) suppressTouchClick = performance.now() + 350
  ghost?.remove()
  target?.classList.remove('drop')
  if (event.type === 'pointerup' && ghost && target) movePerson(id, target.dataset.area ?? '')
}
mapPeople.addEventListener('pointerup', finishTouchDrag)
mapPeople.addEventListener('pointercancel', finishTouchDrag)
function startDrag(event) {
  const button = event.target.closest('[data-person]')
  if (!button || saving || touchDrag) {
    event.preventDefault()
    return
  }
  dragId = button.dataset.person
  event.dataTransfer.setData('text/plain', dragId)
  event.dataTransfer.effectAllowed = 'move'
}
staff.addEventListener('dragstart', startDrag)
mapPeople.addEventListener('dragstart', startDrag)
document.addEventListener('dragend', () => {
  dragId = ''
  document.querySelectorAll('.drop').forEach(node => node.classList.remove('drop'))
})
$('#overview').addEventListener('click', () => selectArea(''))
svg.addEventListener('click', event => {
  if (!event.target.closest('[data-area]') && selected) selectArea('')
})
register.addEventListener('click', event => openPerson(null, event.currentTarget))
search.addEventListener('input', () => { if (draft) renderRoster() })
window.addEventListener('beforeunload', event => {
  if (!dirty) return
  event.preventDefault()
  event.returnValue = ''
})

async function persistWorkspaceChange(update) {
  if (saving) throw new Error('กำลังบันทึก กรุณาลองอีกครั้ง')
  setBusy(true)
  try {
    const revision = saved.revision + 1
    const next = { ...update(saved, revision), revision }
    await save(next, saved.revision)
    draft = { ...update(draft, revision), revision }
    saved = next
    dashboard.refreshBadge()
  } finally {
    setBusy(false)
  }
}

async function commitReport(record) {
  if (!saved.people.some(person => person.id === record.id)) throw new Error('กรุณาบันทึกข้อมูลพนักงานก่อนบันทึกรายงาน')
  const key = dayKey(record.id, record.date)
  await persistWorkspaceChange((workspace, revision) => ({
    ...workspace, dailyReports: { ...workspace.dailyReports, [key]: { ...record, savedRevision: revision } },
  }))
}

async function deleteReports(keys) {
  await persistWorkspaceChange(workspace => ({
    ...workspace,
    dailyReports: Object.fromEntries(Object.entries(workspace.dailyReports).filter(([key]) => !keys.has(key))),
  }))
}

const reports = createReportPanel({
  panel: reportPanel, history: $('#report-history'), getWorkspace: () => draft,
  getReports: () => saved.dailyReports,
  getTarget: (id, month, period) => saved.personTargets[saleKey(id, month, period)] ?? null,
  commit: commitReport, remove: deleteReports, notify: alertStatus, field, options, escaped, avatar,
})
const dashboard = createPerformanceDashboard({
  panel: dashboardPanel, badges: [$('#dashboard-count'), $('#mobile-alert-count')], getWorkspace: () => saved, field, options, escaped,
})

async function initialize() {
  setupAreaButtons()
  setupNavigation()
  register.disabled = true
  const atlas = fetch('./atlas.json').then(response => {
    if (!response.ok) throw new Error('เปิดแผนที่ไม่ได้')
    return response.json()
  }).then(data => {
    mapData = data
    drawMap()
  }).catch(() => { $('.map-tools strong').textContent = 'โหลดแผนที่ไม่สำเร็จ' })
  try {
    saved = await load()
    draft = structuredClone(saved)
    register.disabled = false
    renderRoster()
    dashboard.refreshBadge()
  } catch {
    staff.innerHTML = '<p class="empty">เปิดข้อมูลพนักงานไม่ได้ กรุณาโหลดหน้าใหม่</p>'
    alertStatus('เปิดข้อมูลพนักงานไม่ได้ กรุณาโหลดหน้าใหม่')
  }
  await atlas
}

initialize()
