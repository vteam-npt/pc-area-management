export const brands = [
  { key: 'vivo', label: 'vivo', units: 'vivoUnits', amount: 'vivoAmount', monthAmount: 'vivoMonthAmount', priorAmount: 'vivoPriorAmount', series: ['V', 'Y', 'X', 'iQOO'] },
  { key: 'oppo', label: 'OPPO', units: 'oppoUnits', amount: 'oppoAmount', monthAmount: 'oppoMonthAmount', priorAmount: 'oppoPriorAmount', series: ['Reno', 'A', 'X'] },
]

export const models = [
  { key: 'model-0', label: 'V80lite 6+128' },
  { key: 'model-1', label: 'V80lite 6+256' },
  { key: 'model-v80-8-128', label: 'V80 8+128' },
  { key: 'model-v80-8-256', label: 'V80 8+256' },
  { key: 'model-v80-8-512', label: 'V80 8+512' },
  { key: 'model-v80-fe-6-256', label: 'V80 FE 6+256' },
  { key: 'model-2', label: 'Reno16F' },
  { key: 'model-3', label: 'Reno16 g' },
  { key: 'model-4', label: 'Reno16Pro' },
  { key: 'model-5', label: 'Find x10' },
  { key: 'model-6', label: 'Find x10 pro (512)' },
  { key: 'model-7', label: 'Find X10 Pro max (512)' },
]

export const seriesKey = (brand, index) => brand.key + '-series-' + index
export const dayKey = (id, date) => JSON.stringify([id, date])
const money = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })
const signedMoney = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0, signDisplay: 'exceptZero' })
const baht = number => Math.round(number * 100) / 100
const signed = number => number == null ? '—' : signedMoney.format(number)
const count = (day, key) => day.values[key] ?? 0
const dayNumber = date => Number(date.slice(-2))

export const reportPeriod = date => dayNumber(date) <= 15 ? 'H1' : 'H2'

export const elapsedPeriodDays = date => dayNumber(date) - (reportPeriod(date) === 'H2' ? 15 : 0)

export function bangkokToday() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format()
}

export function shortReportDate(date) {
  const [year, month, day] = date.split('-')
  return Number(day) + '/' + Number(month) + '/' + year
}

export function personReportLabel(person) {
  const store = (person.store ?? '').trim()
  const code = (person.code ?? '').trim()
  const shop = store.split(/\s+/).at(-1) === code ? store : [store, code].filter(Boolean).join(' ')
  return [shop, person.nickname || person.name].filter(Boolean).join(' | ')
}

function employeeMonth(records, id, month) {
  return Object.values(records).filter(record => record.id === id && record.date.slice(0, 7) === month)
}

function brandBalance(state, brand, row, day) {
  const monthAmount = row.values[brand.monthAmount]
  const opening = day === 1 ? 0 : state.lastDay === day - 1 ? state.total : row.values[brand.priorAmount] ?? null
  const daily = monthAmount == null ? row.values[brand.amount] ?? null :
    opening == null ? null : baht(monthAmount - opening)
  const hasAmount = monthAmount != null || daily != null
  if (hasAmount) {
    state.total = monthAmount ?? baht((state.total ?? 0) + daily)
    state.lastDay = day
  }
  state.unitsTotal += count(row, brand.units)
  return { opening, daily, total: state.total, unitsTotal: state.unitsTotal, hasAmount }
}

export function salesBalances(rows) {
  const balances = brands.map(brand => [brand, { total: null, lastDay: 0, unitsTotal: 0 }])
  return [...rows].sort((a, b) => a.date.localeCompare(b.date)).map(row => {
    const day = dayNumber(row.date)
    return { ...row, ...Object.fromEntries(balances.map(([brand, state]) => [brand.key, brandBalance(state, brand, row, day)])) }
  })
}

function reportTimeline(records, input) {
  const earlier = employeeMonth(records, input.id, input.date.slice(0, 7)).filter(record => record.date < input.date)
  return salesBalances([...earlier, input])
}

function monthlyCount(timeline, key, totalsField) {
  return timeline.reduce((total, row) => {
    const monthly = row[totalsField]?.[key]
    const daily = row.values[key]
    if (monthly != null) return monthly
    return daily == null ? total : (total ?? 0) + daily
  }, null)
}

export function reportDayBalances(records, input) {
  const timeline = reportTimeline(records, input)
  const seriesMonthTotals = Object.fromEntries(brands.flatMap(brand => brand.series.map((_, index) => {
    const key = seriesKey(brand, index)
    return [key, monthlyCount(timeline, key, 'seriesMonthTotals')]
  })))
  const modelMonthTotals = Object.fromEntries(models.map(({ key }) => [
    key, monthlyCount(timeline, key, 'modelMonthTotals'),
  ]))
  return { ...timeline.at(-1), seriesMonthTotals, modelMonthTotals, progress: periodProgress(timeline, input.date) }
}

function halfBoundary(timeline, key) {
  const closing = timeline.find(row => row.date.endsWith('-15') && row[key].hasAmount)
  if (closing) return { amount: closing[key].total, date: closing.date }
  const opening = timeline.find(row => row.date.endsWith('-16') && row[key].opening != null)
  return opening && { amount: opening[key].opening, date: opening.date }
}

function sum(records, key) {
  return records.reduce((total, record) => total + count(record, key), 0)
}

function periodBalance(timeline, key, period) {
  if (period === 'Monthly') return { amount: timeline.at(-1)?.[key].total }
  const boundary = halfBoundary(timeline, key)
  if (period === 'H1') {
    if (boundary) return boundary
    const closing = timeline.findLast(row => reportPeriod(row.date) === 'H1')
    const latest = timeline.findLast(row => reportPeriod(row.date) === 'H1' && row[key].hasAmount)
    return { amount: closing?.[key].total, date: latest?.date }
  }
  const entries = timeline.filter(row => reportPeriod(row.date) === 'H2' && row[key].hasAmount)
  const latest = entries.at(-1)
  if (!latest) return {}
  if (boundary) return { amount: baht(latest[key].total - boundary.amount), date: latest.date }
  const brand = brands.find(item => item.key === key)
  if (entries.some(row => row.values[brand.monthAmount] != null)) return {}
  return { amount: baht(entries.reduce((total, row) => total + row[key].daily, 0)), date: latest.date }
}

export function periodProgress(timeline, date) {
  const period = reportPeriod(date)
  const rows = timeline.filter(row => reportPeriod(row.date) === period)
  const hasVivoAmount = rows.some(row => row.vivo.hasAmount)
  const balance = periodBalance(timeline, 'vivo', period)
  const latestReport = rows.findLast(row => Object.keys(row.values).length > 0)
  return {
    period,
    done: balance.amount ?? (hasVivoAmount ? null : 0),
    recorded: balance.amount != null || (!hasVivoAmount && Boolean(latestReport)),
    sourceDate: balance.date ?? (!hasVivoAmount ? latestReport?.date : undefined),
  }
}

export function reportSales(records, id, month, period) {
  const timeline = salesBalances(employeeMonth(records, id, month))
  const entries = timeline.filter(record => period === 'Monthly' || reportPeriod(record.date) === period)
  const figures = Object.fromEntries(brands.flatMap(({ key, amount, units }) => [
    [amount, periodBalance(timeline, key, period).amount], [units, entries.length ? sum(entries, units) : undefined],
  ]))
  return entries.length || Object.values(figures).some(value => value != null) ? figures : null
}

export function dailyBenchmark(target) {
  return target == null ? null : baht(target / 15)
}

export function periodPaceDifference(average, date, done) {
  return average == null || done == null ? null : baht(done - average * elapsedPeriodDays(date))
}

export function dayTargetDifference(average, row) {
  if (average == null || !row) return null
  const amount = row.vivo.daily ?? (count(row, 'vivoUnits') === 0 ? 0 : null)
  return amount == null ? null : baht(amount - average)
}

export function reportText(records, input) {
  const month = reportTimeline(records, input)
  const earlier = month.slice(0, -1)
  const { done, recorded } = periodProgress(month, input.date)
  const average = dailyBenchmark(input.target)
  const paceDifference = periodPaceDifference(average, input.date, recorded ? done : null)
  const dayDifference = dayTargetDifference(average, month.at(-1))
  const dailyDifference = paceDifference > 0 ? dayDifference :
    paceDifference == null || dayDifference == null ? paceDifference : Math.min(paceDifference, dayDifference)
  const targetDifference = input.target == null || done == null ? null : baht(done - input.target)

  const outputs = [
    'Target : ' + (input.target == null ? '—' : money.format(input.target)),
    'Avg/D : ' + (average == null ? '—' : money.format(average)),
    'Done : ' + (done == null ? '—' : money.format(done)),
    'Daily Diff : ' + signed(dailyDifference),
    'Target Diff : ' + signed(targetDifference),
    ...brands.map(({ key, label, units }) => {
      const { unitsTotal, total } = month.at(-1)[key]
      return label + ' : ' + count(input, units) + '/' + unitsTotal + '/' + money.format(total ?? 0)
    }),
    ...brands.map(brand => brand.series.join('/') + ' : ' +
      brand.series.map((_, index) => monthlyCount(month, seriesKey(brand, index), 'seriesMonthTotals') ?? 0).join('/'),
    ),
    ...models.map(({ key, label }) => {
      const prior = monthlyCount(earlier, key, 'modelMonthTotals') ?? 0
      const monthly = input.modelMonthTotals?.[key]
      const daily = monthly == null ? count(input, key) : Math.max(0, monthly - prior)
      return label + ' = ' + daily + '/' + (monthly ?? prior + daily)
    }),
  ]
  return [input.label, ...outputs].join('\n')
}
