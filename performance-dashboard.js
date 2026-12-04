import { areas, saleKey } from './model.js'
import {
  bangkokToday, brands, dailyBenchmark, dayTargetDifference, periodPaceDifference, periodProgress, personReportLabel,
  reportPeriod, salesBalances, shortReportDate,
} from './report-data.js?v=20261204-23'

const money = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })
const formatMoney = value => value == null ? '—' : money.format(value)

function rowsForMonth(data, date) {
  const byPerson = new Map()
  const month = date.slice(0, 7)
  for (const row of Object.values(data.dailyReports)) {
    if (row.date.slice(0, 7) !== month || row.date > date) continue
    const rows = byPerson.get(row.id) ?? []
    rows.push(row)
    byPerson.set(row.id, rows)
  }
  return byPerson
}

function latestSavedDate(data) {
  const activeIds = new Set(data.people.map(person => person.id))
  return Object.values(data.dailyReports).reduce((latest, row) =>
    activeIds.has(row.id) && row.date > latest ? row.date : latest, '',
  ) || bangkokToday()
}

function chart(rows, date, measure) {
  const days = Number(date.slice(-2))
  const dayOf = row => Number(row.date.slice(-2))
  const series = brands.map(({ key, label }) => ({
    key, label,
    points: rows.filter(row => row[key].hasAmount && row[key][measure] != null).map(row => ({
      date: row.date, day: dayOf(row), amount: row[key][measure],
    })),
  }))
  const amounts = series.flatMap(({ points }) => points.map(point => point.amount))
  const maximum = Math.max(1, ...amounts)
  const upper = Math.ceil(maximum / Math.pow(10, Math.floor(Math.log10(maximum)))) *
    Math.pow(10, Math.floor(Math.log10(maximum)))
  const lower = Math.min(0, ...amounts)
  const x = day => 58 + (day - 1) * 606 / Math.max(1, days - 1)
  const y = amount => 206 - (amount - lower) * 182 / (upper - lower)
  const axes = (lower ? [lower, 0, upper] : [0, upper / 2, upper]).map(value => '<path d="M58 ' + y(value) + 'H664"></path>' +
    '<text x="48" y="' + (y(value) + 4) + '" text-anchor="end">' + money.format(value) + '</text>').join('')
  const tickCount = Math.min(7, days)
  const ticks = Array.from({ length: tickCount }, (_, index) => 1 + Math.round(index * (days - 1) / Math.max(1, tickCount - 1)))
  const dates = ticks.map(day =>
    '<text x="' + x(day) + '" y="228" text-anchor="middle">' + day + '</text>',
  ).join('')
  const lines = series.map(({ key, label, points }) => {
    const path = points.map((point, index) =>
      (points[index - 1]?.day === point.day - 1 ? 'L' : 'M') + x(point.day) + ' ' + y(point.amount),
    ).join(' ')
    return '<g class="chart-series ' + key + '"><path d="' + path + '"></path>' +
      points.map(({ date, day, amount }) => '<circle cx="' + x(day) + '" cy="' + y(amount) + '" r="4.5"><title>' +
        shortReportDate(date) + ' · ' + label + ' ' + formatMoney(amount) + ' บาท</title></circle>',
      ).join('') + '</g>'
  }).join('')
  const title = measure === 'daily' ? 'ยอดขายรายวัน' : 'ยอดขายสะสมเดือนนี้'
  return '<div class="chart-scroll"><svg class="sales-chart" viewBox="0 0 682 244" role="img" ' +
    'aria-label="กราฟ' + title + ' vivo และ OPPO หน่วยบาท"><g class="chart-axes">' +
    axes + dates + '</g>' + lines + '</svg></div>'
}

function paceAdvice(target, done, date, period) {
  const [year, month, day] = date.split('-').map(Number)
  const end = period === 'H1' ? 15 : new Date(Date.UTC(year, month, 0)).getUTCDate()
  const remaining = target - done
  if (remaining <= 0) return 'ยอดถึงเป้ารอบแล้ว ให้ติดตามยอดรายวันเทียบกับ Avg/D'
  if (day === end) return 'ทบทวนวันที่ยอดขาดมากที่สุดกับ PC แล้วนัดติดตามต้นรอบถัดไป'
  return 'ตั้งยอดติดตามอย่างน้อย ' + money.format(Math.ceil(remaining / (end - day))) +
    ' บาท/วัน ใน ' + (end - day) + ' วันที่เหลือของ ' + period
}

function periodReference(sourceDate, cutoff) {
  const cutoffLabel = 'เทียบเป้าถึง ' + shortReportDate(cutoff)
  if (!sourceDate) return cutoffLabel
  const source = (sourceDate > cutoff ? 'ยอดยกมาจากรายงานวันที่ ' : 'รายงานวันที่ ') + shortReportDate(sourceDate)
  return sourceDate === cutoff ? source : source + ' · ' + cutoffLabel
}

function summarizePerson(person, records, date, target, firstHalfTarget) {
  const rows = salesBalances(records)
  const today = rows.find(row => row.date === date)
  const { period, done, recorded, sourceDate } = periodProgress(rows, date)
  const lastVivo = rows.findLast(row => row.vivo.hasAmount)
  const lastOppo = rows.findLast(row => row.oppo.hasAmount)
  const oppo = lastOppo?.oppo.total ?? null
  const vivo = lastVivo?.vivo.total ?? (oppo == null ? null : 0)
  const checkpoints = []
  const average = dailyBenchmark(target)
  const paceDifference = periodPaceDifference(average, date, recorded ? done : null)
  if (paceDifference != null && paceDifference < 0) {
    checkpoints.push({
      topic: 'เป้าสะสม ' + period,
      reference: periodReference(sourceDate, date),
      reason: 'ยอดสะสมต่ำกว่าเป้าตามวัน ' + money.format(-paceDifference) + ' บาท',
      advice: paceAdvice(target, done, date, period),
    })
  }
  const dayDifference = dayTargetDifference(average, today)
  if (dayDifference != null && dayDifference < 0) {
    checkpoints.push({
      topic: 'ยอดขายรายวัน',
      reference: 'รายงานวันที่ ' + shortReportDate(today.date),
      reason: 'ยอดวันนี้ต่ำกว่า Avg/D ' + money.format(-dayDifference) + ' บาท',
      advice: 'เช็กยอดระหว่างวันเทียบกับ ' + money.format(average) + ' บาท และติดตามลูกค้าที่ทดลองเครื่องแล้ว',
    })
  }
  if (oppo != null && oppo > vivo) {
    const sameDate = lastVivo?.date === lastOppo.date
    checkpoints.push({
      topic: 'เทียบยอดกับ OPPO',
      reference: sameDate ? 'รายงาน vivo และ OPPO วันที่ ' + shortReportDate(lastOppo.date) :
        (lastVivo ? 'vivo วันที่ ' + shortReportDate(lastVivo.date) : 'ยังไม่มีรายงานยอดเงิน vivo') +
        ' · OPPO วันที่ ' + shortReportDate(lastOppo.date),
      reason: 'ยอดสะสมเดือนนี้ตามหลัง OPPO ' + money.format(oppo - vivo) + ' บาท',
      advice: sameDate ? 'เช็กโปรและสต็อกรุ่นราคาใกล้กัน แล้วให้ลูกค้าลองเทียบจุดเด่น vivo ที่หน้าร้าน' :
        'อัปเดตยอดสะสม vivo และ OPPO ให้ถึงวันเดียวกันใน Excel แล้วเช็กส่วนต่างอีกครั้ง',
    })
  }
  const h1Cutoff = date.slice(0, 7) + '-15'
  const firstHalf = period === 'H2' && firstHalfTarget != null ? periodProgress(rows, h1Cutoff) : null
  return {
    person, rows, target, period, checkpoints, average,
    done: recorded ? done : null,
    daily: { vivo: today?.vivo.daily ?? null, oppo: today?.oppo.daily ?? null },
    firstHalf: firstHalf?.recorded ? {
      done: firstHalf.done, target: firstHalfTarget, shortfall: Math.max(0, firstHalfTarget - firstHalf.done),
      reference: periodReference(firstHalf.sourceDate, h1Cutoff),
    } : null,
    vivo, oppo,
  }
}

const needsFollowUp = item => item.checkpoints.length > 0 || item.firstHalf?.shortfall > 0

function dailyTotals(employees) {
  return brands.map(({ key, label }) => {
    const values = employees.map(item => item.daily[key]).filter(amount => amount != null)
    const cents = values.reduce((sum, value) => sum + Math.round(value * 100), 0)
    return { label, amount: values.length ? cents / 100 : null, covered: values.length }
  })
}

export function createPerformanceDashboard({ panel, badges, getWorkspace, field, options, escaped }) {
  const selected = { id: '', date: '', firstHalf: false, view: 'person' }

  function snapshot(date) {
    const data = getWorkspace()
    const grouped = rowsForMonth(data, date)
    const month = date.slice(0, 7)
    return data.people.map(person => summarizePerson(
      person, grouped.get(person.id) ?? [], date,
      data.personTargets[saleKey(person.id, month, reportPeriod(date))],
      data.personTargets[saleKey(person.id, month, 'H1')],
    ))
  }

  function followList(items, notes, activeId, firstHalf = false) {
    return '<ul class="follow-list">' + items.map(item => '<li><button type="button" aria-controls="dashboard-sales" data-follow="' +
      escaped(item.person.id) + '"' + (firstHalf ? ' data-first-half' : '') +
      (item.person.id === activeId && firstHalf === selected.firstHalf ? ' aria-current="true"' : '') + '><strong>' +
      escaped(personReportLabel(item.person)) + '</strong>' + notes(item).map(({ topic, reference, reason, advice }) =>
        '<span class="follow-issue"><span class="follow-source"><b>ข้อมูลอ้างอิง</b> ' + escaped(reference) + '</span>' +
        '<b class="follow-topic">ปัญหา · ' + escaped(topic) + '</b><span class="follow-reason">' + escaped(reason) + '</span>' +
        '<span class="follow-advice"><b>แนวทางแก้ไข</b> ' + escaped(advice) + '</span></span>',
      ).join('') + '</button></li>').join('') + '</ul>'
  }

  function refreshBadge() {
    const count = snapshot(latestSavedDate(getWorkspace())).filter(needsFollowUp).length
    for (const badge of badges) {
      badge.hidden = !count
      badge.textContent = count ? String(count) : ''
      badge.title = count ? 'พนักงานที่ควรติดตาม ' + count + ' คน' : ''
    }
  }

  function activeEmployee(employees) {
    return employees.find(item => item.person.id === selected.id) ?? employees.reduce((latest, item) =>
      (item.rows.at(-1)?.date ?? '') > (latest?.rows.at(-1)?.date ?? '') ? item : latest, null,
    ) ?? employees[0]
  }

  function personView(employees, person, date) {
    const activeId = person?.person.id ?? ''
    const firstHalf = selected.firstHalf ? person?.firstHalf : null
    selected.firstHalf = Boolean(firstHalf)
    const chartDate = firstHalf ? date.slice(0, 7) + '-15' : date
    const chartRows = person?.rows.filter(row => row.date <= chartDate) ?? []
    const hasDaily = chartRows.some(row => brands.some(({ key }) => row[key].daily != null))
    const needsOpening = chartRows.some(row => brands.some(({ key }) => row[key].hasAmount && row[key].daily == null))
    const figures = firstHalf ? [['ยอด H1', firstHalf.done], ['เป้า H1', firstHalf.target]] :
      person ? [['vivo เดือนนี้', person.vivo], ['OPPO เดือนนี้', person.oppo],
        ['ยอด ' + person.period, person.done], ['เป้า ' + person.period, person.target]] : []
    const follow = employees.filter(item => item.checkpoints.length)
    const followH1 = employees.filter(item => item.firstHalf?.shortfall > 0)
    const followCount = employees.filter(needsFollowUp).length
    return '<div class="dashboard-layout"><section id="dashboard-sales" class="dashboard-card" aria-labelledby="dashboard-sales-title">' +
      '<div class="dashboard-card-heading"><div><h2 id="dashboard-sales-title" tabindex="-1">' +
      (firstHalf ? 'ยอดขาย H1' : 'ยอดขายรายวัน') + '</h2>' +
      (person ? '<p>' + escaped(personReportLabel(person.person)) + ' · ถึง ' + shortReportDate(chartDate) + '</p>' : '') +
      '</div>' + (firstHalf ? '<button class="secondary" type="button" data-dashboard-month>ดูยอดเดือนนี้</button>' : '') + '</div>' +
      (firstHalf || chartRows.length || person?.target != null ? '<dl class="dashboard-kpis">' + figures.map(([label, value]) =>
        '<div><dt>' + label + '</dt><dd>' + formatMoney(value) + '</dd></div>',
      ).join('') + '</dl>' : '') +
      (!hasDaily && needsOpening ? '<p class="dashboard-note">กราฟยอดขายสะสมเดือนนี้</p>' : '') +
      (hasDaily || needsOpening ? '<div class="chart-legend"><span>vivo</span><span>OPPO</span></div>' +
        chart(chartRows, chartDate, hasDaily ? 'daily' : 'total') : '') +
      (needsOpening ? '<p class="dashboard-note">เติมยอดสะสมถึงเมื่อวานใน Excel ของวันที่ที่ยอดรายวันขึ้น —</p>' : '') +
      (chartRows.length ? (!hasDaily && !needsOpening ? '<p class="empty">บันทึกยอดเงินในเมนู Excel เพื่อแสดงกราฟ</p>' : '') +
        '<details class="dashboard-values"><summary>ดูตัวเลขรายวัน</summary><table><thead>' +
        '<tr><th scope="col">วันที่</th><th scope="col">vivo (บาท)</th><th scope="col">OPPO (บาท)</th></tr>' +
        '</thead><tbody>' + chartRows.map(row => '<tr><td>' + shortReportDate(row.date) + '</td>' +
          brands.map(({ key }) =>
            '<td>' + formatMoney(row[key].daily) + '</td>',
          ).join('') + '</tr>',
        ).join('') + '</tbody></table></details>' : '<p class="empty">' +
        (firstHalf ? 'ยังไม่มีรายงานรายวันใน H1' : 'ยังไม่มีรายงานถึงวันที่เลือก') +
        ' บันทึกยอดเงินในเมนู Excel เพื่อแสดงกราฟ</p>') +
      '</section><section class="dashboard-card"><div class="section-head"><h2>แจ้งเตือน</h2><span class="count">' +
      followCount + '</span></div>' + (follow.length ? followList(follow, item => item.checkpoints, activeId) : '') +
      (followCount ? '' : '<p class="empty">ยังไม่มีรายการที่ต้องติดตาม</p>') +
      (followH1.length ? '<div class="follow-history"><h3>ติดตามจาก H1</h3>' + followList(followH1, item =>
        [{
          topic: 'เป้าปิดรอบ H1',
          reference: item.firstHalf.reference,
          reason: 'ยอด H1 ต่ำกว่าเป้า ' + money.format(item.firstHalf.shortfall) + ' บาท',
          advice: 'ลงพื้นที่คุยกับ PC เรื่องรุ่นที่ลูกค้าสนใจ สต็อก และโปร แล้ว' +
            (item.average != null ? 'เช็กยอด H2 ที่ ' + money.format(item.average) + ' บาท/วัน' : 'ตั้งเป้าและนัดเช็กยอด H2'),
        }], activeId, true) + '</div>' : '') + '</section></div>'
  }

  function areaView(employees, date) {
    const employeesByArea = new Map(areas.map(area => [area.id, []]))
    const unassigned = []
    for (const item of employees) {
      const members = employeesByArea.get(item.person.areaId) ?? unassigned
      members.push(item)
    }
    const groups = areas.map(area => [area.name, employeesByArea.get(area.id)])
    if (unassigned.length) groups.push(['ยังไม่จัดพื้นที่', unassigned])
    return '<section class="dashboard-card" aria-labelledby="dashboard-area-title"><div class="dashboard-card-heading">' +
      '<div><h2 id="dashboard-area-title">ยอดขายรวมรายเขต</h2><p>' + shortReportDate(date) + '</p></div></div>' +
      '<dl class="dashboard-kpis area-kpis">' + dailyTotals(employees).map(({ label, amount, covered }) =>
        '<div><dt>' + label + ' รวม (บาท)</dt><dd>' + formatMoney(amount) + '</dd><small>มีข้อมูล ' +
        covered + '/' + employees.length + ' คน</small></div>',
      ).join('') + '</dl><div class="area-report-list">' + groups.map(([name, members]) =>
        '<details class="area-report"><summary><strong>' + escaped(name) + '</strong><span>' +
        dailyTotals(members).map(({ label, amount }) => label + ' ' + formatMoney(amount)).join(' · ') + '</span></summary>' +
        (members.length ? '<table><thead><tr><th scope="col">PC</th>' + brands.map(({ label }) =>
          '<th scope="col">' + label + ' (บาท)</th>',
        ).join('') + '</tr></thead><tbody>' + members.map(item =>
          '<tr><th scope="row"><button type="button" data-area-employee="' + escaped(item.person.id) + '">' +
          escaped(personReportLabel(item.person)) + '</button></th>' + brands.map(({ key }) =>
            '<td>' + formatMoney(item.daily[key]) + '</td>',
          ).join('') + '</tr>',
        ).join('') + '</tbody></table>' : '<p class="empty">ยังไม่มี PC ในเขตนี้</p>') + '</details>',
      ).join('') + '</div>' +
      (employees.some(item => brands.some(({ key }) => item.daily[key] == null)) ?
        '<p class="dashboard-note">— หมายถึงยังไม่มียอดรายวันที่คำนวณได้</p>' : '') + '</section>'
  }

  function show(animate = false) {
    const areaMode = selected.view === 'areas'
    const date = selected.date || (areaMode ? bangkokToday() : latestSavedDate(getWorkspace()))
    const employees = snapshot(date)
    const person = areaMode ? null : activeEmployee(employees)
    panel.innerHTML = '<nav class="dashboard-views" aria-label="มุมมองแดชบอร์ด">' +
      '<button class="secondary" type="button" data-dashboard-view="person" aria-pressed="' + !areaMode + '">รายบุคคล</button>' +
      '<button class="secondary" type="button" data-dashboard-view="areas" aria-pressed="' + areaMode + '">ยอดขายรายเขต</button></nav>' +
      '<div class="report-toolbar">' +
      (person ? field('พนักงาน', '<select id="dashboard-person">' + options(
        employees.map(item => [item.person.id, personReportLabel(item.person)]), person.person.id,
      ) + '</select>') : '') +
      field('ข้อมูลถึงวันที่', '<input type="date" id="dashboard-date" required value="' + escaped(date) + '">') +
      (areaMode ? '<button type="button" class="secondary" data-dashboard-today>วันนี้</button>' : '') +
      '<button type="button" class="secondary" data-dashboard-latest>วันที่ล่าสุด</button></div>' +
      (areaMode ? areaView(employees, date) : personView(employees, person, date))
    if (animate) panel.lastElementChild.classList.add('report-content-enter')
  }

  panel.addEventListener('change', event => {
    const { id, value, validity } = event.target
    if (id === 'dashboard-person') selected.id = value
    else if (id === 'dashboard-date' && value && validity.valid) selected.date = value
    else return
    selected.firstHalf = false
    show(true)
    panel.querySelector('#' + id)?.focus({ preventScroll: true })
  })
  panel.addEventListener('click', event => {
    const view = event.target.closest('[data-dashboard-view]')?.dataset.dashboardView
    if (view && view !== selected.view) {
      selected.view = view
      selected.firstHalf = false
      show(true)
      panel.querySelector('[data-dashboard-view="' + view + '"]').focus({ preventScroll: true })
      return
    }
    const today = event.target.closest('[data-dashboard-today]')
    const latest = event.target.closest('[data-dashboard-latest]')
    if (today || latest) {
      selected.date = today ? bangkokToday() : latestSavedDate(getWorkspace())
      selected.firstHalf = false
      show(true)
      panel.querySelector(today ? '[data-dashboard-today]' : '[data-dashboard-latest]').focus({ preventScroll: true })
      return
    }
    const employee = event.target.closest('[data-area-employee]')
    if (employee) {
      selected.id = employee.dataset.areaEmployee
      selected.date = panel.querySelector('#dashboard-date').value
      selected.view = 'person'
    }
    const button = event.target.closest('[data-follow]')
    if (button) selected.id = button.dataset.follow
    else if (!employee && !event.target.closest('[data-dashboard-month]')) return
    selected.firstHalf = button?.hasAttribute('data-first-half') ?? false
    show(true)
    panel.querySelector('#dashboard-sales-title').focus()
  })

  return { show, refreshBadge }
}
