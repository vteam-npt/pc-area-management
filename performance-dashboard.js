import { saleKey } from './model.js'
import {
  bangkokToday, dailyBenchmark, elapsedPeriodDays, periodProgress, personReportLabel, remainingPeriodDays,
  reportPeriod, salesBalances, shortReportDate,
} from './report-data.js'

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
  return Object.values(data.dailyReports).reduce((latest, row) => row.date > latest ? row.date : latest, '') || bangkokToday()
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
  const days = elapsedPeriodDays(date)
  const checkpoints = []
  const expected = target == null ? null : target * days / (days + remainingPeriodDays(date))
  if (expected != null && recorded && expected > done) {
    checkpoints.push('ยอดสะสมต่ำกว่าเป้าตามวัน ' + money.format(expected - done) + ' บาท')
  }
  if (today?.vivo.daily != null) {
    const average = dailyBenchmark(target)
    if (average != null && today.vivo.daily < average) {
      checkpoints.push('ยอดวันนี้ต่ำกว่า Avg/D ' + money.format(average - today.vivo.daily) + ' บาท')
    }
  }
  if (oppo > vivo && rows.some(row => row.oppo.hasAmount) && rows.some(row => row.vivo.hasAmount)) {
    checkpoints.push('ยอดสะสมเดือนนี้ตามหลัง OPPO ' + money.format(oppo - vivo) + ' บาท')
  }
  const firstHalf = period === 'H2' && firstHalfTarget != null ? periodProgress(rows, date.slice(0, 7) + '-15') : null
  return {
    person, rows, done, target, period, checkpoints,
    firstHalfShortfall: firstHalf?.recorded ? Math.max(0, firstHalfTarget - firstHalf.done) : 0,
    vivo, oppo,
  }
}

export function createPerformanceDashboard({ panel, badges, getWorkspace, field, options, escaped }) {
  const selected = { id: '', date: '' }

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

  function followList(items, notes) {
    return '<ul class="follow-list">' + items.map(item => '<li><button type="button" data-follow="' +
      escaped(item.person.id) + '"' + (item.person.id === selected.id ? ' aria-current="true"' : '') + '><strong>' +
      escaped(personReportLabel(item.person)) + '</strong>' + notes(item).map(note =>
        '<span>' + escaped(note) + '</span>',
      ).join('') + '</button></li>').join('') + '</ul>'
  }

  function refreshBadge() {
    const count = snapshot(latestSavedDate(getWorkspace())).filter(item => item.checkpoints.length).length
    for (const badge of badges) {
      badge.hidden = !count
      badge.textContent = count ? String(count) : ''
      badge.title = count ? 'พนักงานที่ควรติดตาม ' + count + ' คน' : ''
    }
  }

  function show() {
    const date = selected.date || latestSavedDate(getWorkspace())
    const employees = snapshot(date)
    const person = employees.find(item => item.person.id === selected.id) ?? employees[0]
    if (person) selected.id = person.person.id
    const follow = employees.filter(item => item.checkpoints.length)
    const followH1 = employees.filter(item => item.firstHalfShortfall > 0)
    panel.innerHTML = '<div class="report-toolbar">' +
      (person ? field('พนักงาน', '<select id="dashboard-person">' + options(
        employees.map(item => [item.person.id, personReportLabel(item.person)]), selected.id,
      ) + '</select>') : '') +
      field('ข้อมูลถึงวันที่', '<input type="date" id="dashboard-date" required value="' + escaped(date) + '">') +
      '</div><div class="dashboard-layout"><section class="dashboard-card"><h2>ยอดขายรายวัน</h2>' +
      (person?.rows.length ? '<dl class="dashboard-kpis">' +
        [['vivo เดือนนี้', person.vivo], ['OPPO เดือนนี้', person.oppo], ['ยอด ' + person.period, person.done], ['เป้า ' + person.period, person.target]]
          .filter(([,value]) => value != null).map(([label, value]) =>
            '<div><dt>' + label + '</dt><dd>' + money.format(value) + '</dd></div>',
          ).join('') + '</dl>' +
        '<div class="chart-legend"><span>vivo</span><span>OPPO</span></div>' + chart(person.rows, date) +
        '<details class="dashboard-values"><summary>ดูตัวเลขรายวัน</summary><table><thead>' +
        '<tr><th scope="col">วันที่</th><th scope="col">vivo (บาท)</th><th scope="col">OPPO (บาท)</th></tr>' +
        '</thead><tbody>' + person.rows.map(row => '<tr><td>' + shortReportDate(row.date) + '</td>' +
          ['vivo','oppo'].map(brand =>
            '<td>' + (row[brand].daily != null ? money.format(row[brand].daily) : '—') + '</td>',
          ).join('') + '</tr>',
        ).join('') + '</tbody></table></details>' : '<p class="empty">ยังไม่มีรายงานถึงวันที่เลือก</p>') +
      '</section><section class="dashboard-card"><div class="section-head"><h2>แจ้งเตือน</h2><span class="count">' +
      follow.length + '</span></div>' + (follow.length ? followList(follow, item => item.checkpoints) :
        '<p class="empty">ยังไม่มีรายการที่ต้องติดตาม</p>') +
      (followH1.length ? '<div class="follow-history"><h3>ติดตามจาก H1</h3>' + followList(followH1, item =>
        ['ยอด H1 ต่ำกว่าเป้า ' + money.format(item.firstHalfShortfall) + ' บาท']) + '</div>' : '') + '</section></div>'
  }

  panel.addEventListener('change', event => {
    const { id, value, validity } = event.target
    if (id === 'dashboard-person') selected.id = value
    else if (id === 'dashboard-date' && value && validity.valid) selected.date = value
    else return
    show()
    panel.querySelector('#' + id)?.focus()
  })
  panel.addEventListener('click', event => {
    const button = event.target.closest('[data-follow]')
    if (!button) return
    selected.id = button.dataset.follow
    show()
    panel.querySelector('#dashboard-person')?.focus()
  })

  return { show, refreshBadge }
}
