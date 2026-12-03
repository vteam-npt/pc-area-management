import { saleKey } from './model.js'
import {
  bangkokToday, dailyBenchmark, periodPaceDifference, periodProgress, personReportLabel,
  reportPeriod, salesBalances, shortReportDate,
} from './report-data.js?v=20261203-13'

const money = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })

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

function chart(rows, date) {
  const days = Number(date.slice(-2))
  const amounts = rows.flatMap(row => [row.vivo.daily ?? 0, row.oppo.daily ?? 0])
  const maximum = Math.max(1, ...amounts)
  const upper = Math.ceil(maximum / Math.pow(10, Math.floor(Math.log10(maximum)))) *
    Math.pow(10, Math.floor(Math.log10(maximum)))
  const lower = Math.min(0, ...amounts)
  const x = day => 58 + (day - 1) * 606 / Math.max(1, days - 1)
  const y = amount => 206 - (amount - lower) * 182 / (upper - lower)
  const dayOf = row => Number(row.date.slice(-2))
  const axes = (lower ? [lower, 0, upper] : [0, upper / 2, upper]).map(value => '<path d="M58 ' + y(value) + 'H664"></path>' +
    '<text x="48" y="' + (y(value) + 4) + '" text-anchor="end">' + money.format(value) + '</text>').join('')
  const tickCount = Math.min(7, days)
  const ticks = Array.from({ length: tickCount }, (_, index) => 1 + Math.round(index * (days - 1) / Math.max(1, tickCount - 1)))
  const dates = ticks.map(day =>
    '<text x="' + x(day) + '" y="228" text-anchor="middle">' + day + '</text>',
  ).join('')
  const series = ['vivo', 'oppo'].map(brand => {
    const points = rows.filter(row => row[brand].daily != null)
      .map(row => [x(dayOf(row)), y(row[brand].daily)])
    return '<g class="chart-series ' + brand + '"><polyline points="' +
      points.map(point => point.join(',')).join(' ') + '"></polyline>' +
      points.map(([cx, cy]) => '<circle cx="' + cx + '" cy="' + cy + '" r="3.5"></circle>').join('') + '</g>'
  }).join('')
  return '<div class="chart-scroll"><svg class="sales-chart" viewBox="0 0 682 244" role="img" ' +
    'aria-label="กราฟยอดขายรายวัน vivo และ OPPO หน่วยบาท"><g class="chart-axes">' +
    axes + dates + '</g>' + series + '</svg></div>'
}

function summarizePerson(person, records, date, target, firstHalfTarget) {
  const rows = salesBalances(records)
  const today = rows.find(row => row.date === date)
  const { period, done, recorded } = periodProgress(rows, date)
  const vivo = rows.at(-1)?.vivo.total ?? 0
  const oppo = rows.at(-1)?.oppo.total ?? 0
  const checkpoints = []
  const average = dailyBenchmark(target)
  const paceDifference = periodPaceDifference(average, date, recorded ? done : null)
  if (paceDifference != null && paceDifference < 0) {
    checkpoints.push('ยอดสะสมต่ำกว่าเป้าตามวัน ' + money.format(-paceDifference) + ' บาท')
  }
  if (today?.vivo.daily != null) {
    if (average != null && today.vivo.daily < average) {
      checkpoints.push('ยอดวันนี้ต่ำกว่า Avg/D ' + money.format(average - today.vivo.daily) + ' บาท')
    }
  }
  if (oppo > vivo && rows.some(row => row.oppo.hasAmount)) {
    checkpoints.push('ยอดสะสมเดือนนี้ตามหลัง OPPO ' + money.format(oppo - vivo) + ' บาท')
  }
  const firstHalf = period === 'H2' && firstHalfTarget != null ? periodProgress(rows, date.slice(0, 7) + '-15') : null
  return {
    person, rows, done, target, period, checkpoints,
    firstHalf: firstHalf?.recorded ? {
      done: firstHalf.done, target: firstHalfTarget, shortfall: Math.max(0, firstHalfTarget - firstHalf.done),
    } : null,
    vivo, oppo,
  }
}

const needsFollowUp = item => item.checkpoints.length > 0 || item.firstHalf?.shortfall > 0

export function createPerformanceDashboard({ panel, badges, getWorkspace, field, options, escaped }) {
  const selected = { id: '', date: '', firstHalf: false }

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
      escaped(personReportLabel(item.person)) + '</strong>' + notes(item).map(note =>
        '<span>' + escaped(note) + '</span>',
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

  function show() {
    const date = selected.date || latestSavedDate(getWorkspace())
    const employees = snapshot(date)
    const person = employees.find(item => item.person.id === selected.id) ?? employees.reduce((latest, item) =>
      (item.rows.at(-1)?.date ?? '') > (latest?.rows.at(-1)?.date ?? '') ? item : latest, null,
    ) ?? employees[0]
    const activeId = person?.person.id ?? ''
    const firstHalf = selected.firstHalf ? person?.firstHalf : null
    selected.firstHalf = Boolean(firstHalf)
    const chartDate = firstHalf ? date.slice(0, 7) + '-15' : date
    const chartRows = person?.rows.filter(row => row.date <= chartDate) ?? []
    const figures = firstHalf ? [['ยอด H1', firstHalf.done], ['เป้า H1', firstHalf.target]] :
      person ? [['vivo เดือนนี้', person.vivo], ['OPPO เดือนนี้', person.oppo],
        ['ยอด ' + person.period, person.done], ['เป้า ' + person.period, person.target]] : []
    const follow = employees.filter(item => item.checkpoints.length)
    const followH1 = employees.filter(item => item.firstHalf?.shortfall > 0)
    const followCount = employees.filter(needsFollowUp).length
    panel.innerHTML = '<div class="report-toolbar">' +
      (person ? field('พนักงาน', '<select id="dashboard-person">' + options(
        employees.map(item => [item.person.id, personReportLabel(item.person)]), activeId,
      ) + '</select>') : '') +
      field('ข้อมูลถึงวันที่', '<input type="date" id="dashboard-date" required value="' + escaped(date) + '">') +
      '<button type="button" class="secondary" data-dashboard-latest>วันที่ล่าสุด</button></div>' +
      '<div class="dashboard-layout"><section id="dashboard-sales" class="dashboard-card" aria-labelledby="dashboard-sales-title">' +
      '<div class="dashboard-card-heading"><div><h2 id="dashboard-sales-title" tabindex="-1">' +
      (firstHalf ? 'ยอดขาย H1' : 'ยอดขายรายวัน') + '</h2>' +
      (person ? '<p>' + escaped(personReportLabel(person.person)) + ' · ถึง ' + shortReportDate(chartDate) + '</p>' : '') +
      '</div>' + (firstHalf ? '<button class="secondary" type="button" data-dashboard-month>ดูยอดเดือนนี้</button>' : '') + '</div>' +
      (firstHalf || chartRows.length ? '<dl class="dashboard-kpis">' + figures.filter(([, value]) => value != null).map(([label, value]) =>
        '<div><dt>' + label + '</dt><dd>' + money.format(value) + '</dd></div>',
      ).join('') + '</dl>' : '') +
      (chartRows.length ? '<div class="chart-legend"><span>vivo</span><span>OPPO</span></div>' + chart(chartRows, chartDate) +
        '<details class="dashboard-values"><summary>ดูตัวเลขรายวัน</summary><table><thead>' +
        '<tr><th scope="col">วันที่</th><th scope="col">vivo (บาท)</th><th scope="col">OPPO (บาท)</th></tr>' +
        '</thead><tbody>' + chartRows.map(row => '<tr><td>' + shortReportDate(row.date) + '</td>' +
          ['vivo','oppo'].map(brand =>
            '<td>' + (row[brand].daily != null ? money.format(row[brand].daily) : '—') + '</td>',
          ).join('') + '</tr>',
        ).join('') + '</tbody></table></details>' : '<p class="empty">' +
        (firstHalf ? 'ยังไม่มีรายงานรายวันใน H1' : 'ยังไม่มีรายงานถึงวันที่เลือก') + '</p>') +
      '</section><section class="dashboard-card"><div class="section-head"><h2>แจ้งเตือน</h2><span class="count">' +
      followCount + '</span></div>' + (follow.length ? followList(follow, item => item.checkpoints, activeId) : '') +
      (followCount ? '' : '<p class="empty">ยังไม่มีรายการที่ต้องติดตาม</p>') +
      (followH1.length ? '<div class="follow-history"><h3>ติดตามจาก H1</h3>' + followList(followH1, item =>
        ['ยอด H1 ต่ำกว่าเป้า ' + money.format(item.firstHalf.shortfall) + ' บาท'], activeId, true) + '</div>' : '') + '</section></div>'
  }

  panel.addEventListener('change', event => {
    const { id, value, validity } = event.target
    if (id === 'dashboard-person') selected.id = value
    else if (id === 'dashboard-date' && value && validity.valid) selected.date = value
    else return
    selected.firstHalf = false
    show()
    panel.querySelector('#' + id)?.focus()
  })
  panel.addEventListener('click', event => {
    if (event.target.closest('[data-dashboard-latest]')) {
      selected.date = ''
      selected.firstHalf = false
      show()
      panel.querySelector('[data-dashboard-latest]').focus()
      return
    }
    const button = event.target.closest('[data-follow]')
    if (button) selected.id = button.dataset.follow
    else if (!event.target.closest('[data-dashboard-month]')) return
    selected.firstHalf = button?.hasAttribute('data-first-half') ?? false
    show()
    panel.querySelector('#dashboard-sales-title').focus()
  })

  return { show, refreshBadge }
}
