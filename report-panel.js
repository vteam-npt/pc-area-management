import { areas } from './model.js'
import {
  bangkokToday, brands, dailyBenchmark, dayKey, models, personReportLabel,
  reportDayBalances, reportPeriod, reportText, seriesKey, shortReportDate,
} from './report-data.js?v=20261204-23'

const money = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })

function animateReportFeedback(element, keyframes) {
  if (!element?.isConnected || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  element.getAnimations().find(animation => animation.id === 'report-feedback')?.cancel()
  element.animate(keyframes, { id: 'report-feedback', duration: 165, easing: 'ease-out' })
}

export function createReportPanel({ panel, history, getWorkspace, getReports, getTarget, commit, remove, notify, escaped, field, options, avatar }) {
  const selection = { id: '', date: bangkokToday() }
  const summarySelection = { area: '', id: '', date: '' }
  const checked = new Set()
  let writing = false

  const activePerson = () => getWorkspace().people.find(person => person.id === selection.id)

  function reportFields(person, date) {
    const targetPeriod = reportPeriod(date)
    return {
      id: person.id, date, label: personReportLabel(person),
      target: getTarget(person.id, date.slice(0, 7), targetPeriod), targetPeriod,
    }
  }

  function draftRecord() {
    const form = panel.querySelector('form')
    if (!form) return null
    const values = {}
    const totals = { seriesMonthTotals: {}, modelMonthTotals: {} }
    for (const input of form.querySelectorAll('[data-daily]')) {
      if (input.value === '' || !input.validity.valid) continue
      const fields = totals[input.dataset.monthlyTotal] ?? values
      fields[input.name] = input.valueAsNumber
    }
    for (const brand of brands) {
      if (values[brand.monthAmount] == null) delete values[brand.priorAmount]
    }
    return { ...reportFields(activePerson(), selection.date), values, ...totals }
  }

  function refreshFormBalances() {
    const record = draftRecord()
    if (!record) return
    const balances = reportDayBalances(getReports(), record)
    const format = value => value == null ? '—' : money.format(value) + ' บาท'
    for (const brand of brands) {
      const { daily, unitsTotal } = balances[brand.key]
      panel.querySelector('#' + brand.key + '-month-units').value = money.format(unitsTotal)
      panel.querySelector('#' + brand.key + '-today').textContent = daily == null
        ? (record.values[brand.monthAmount] == null ? '—' : 'รอยอดสะสมถึงเมื่อวาน')
        : format(daily)
    }
    panel.querySelector('#vivo-pace-today').textContent = format(dailyBenchmark(record.target))
    panel.querySelector('.report-period-note').hidden = record.targetPeriod !== 'H2' || balances.progress.done != null
  }

  function refreshSummary(animate = false) {
    const output = panel.querySelector('.report-output')
    if (!output) return
    const { area, id } = summarySelection
    const person = area ? getWorkspace().people.find(person => person.areaId === area && person.id === id) : activePerson()
    const reports = getReports()
    const personReports = area && person ? Object.values(reports).filter(entry => entry.id === person.id) : []
    const latest = personReports.reduce((latest, entry) => entry.date > latest ? entry.date : latest, '')
    const date = summarySelection.date || latest || selection.date
    const hasReport = personReports.some(entry => entry.date.startsWith(date.slice(0, 7)) && entry.date <= date)
    const text = person && (!area || hasReport) ? summaryText(person, date, reports) : ''
    const dateField = output.querySelector('.report-summary-date')
    dateField.hidden = !area || !person
    dateField.querySelector('input').value = date
    const status = output.querySelector('.report-summary-status')
    status.hidden = !area
    status.textContent = !person ? '' :
      (latest ? 'อัปเดตล่าสุด ' + shortReportDate(latest) : 'ยังไม่มีรายงานที่บันทึก') +
      (latest && !reports[dayKey(person.id, date)] ? ' · ยังไม่มีรายงานวันที่เลือก' : '')
    const preview = output.querySelector('.report-preview')
    preview.hidden = !text
    if (preview.textContent !== text) output.querySelector('.copy-fallback')?.remove()
    preview.textContent = text
    output.querySelector('[data-copy-report]').disabled = !text
    if (text && animate) animateReportFeedback(preview, [
      { opacity: .65, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' },
    ])
  }

  function summaryText(person, date, reports) {
    const saved = reports[dayKey(person.id, date)]
    return reportText(reports, { ...saved, ...reportFields(person, date), values: saved?.values ?? {} })
  }

  function show(formValues, animate = false) {
    const workspace = getWorkspace()
    if (!activePerson()) selection.id = workspace.people[0]?.id ?? ''
    panel.innerHTML = '<div class="report-toolbar">' +
      (activePerson() ? field('พนักงาน', '<select id="report-person">' + options(
        workspace.people.map(item => [item.id, personReportLabel(item)]), selection.id,
      ) + '</select>') : '') +
      field('วันที่', '<input type="date" id="report-date" required value="' + escaped(selection.date) + '">') +
      '<button class="secondary" type="button" data-history>รายงานรายคน</button></div>' +
      '<div class="report-content"></div>'
    renderEntry(formValues, animate)
  }

  function renderEntry(formValues, animate = false) {
    const person = activePerson()
    const content = panel.querySelector('.report-content')
    if (!person) {
      content.innerHTML = '<p class="empty">ลงทะเบียนพนักงานในเมนูพนักงานก่อนสร้างรายงาน</p>'
      return
    }
    const key = dayKey(selection.id, selection.date)
    const reports = getReports()
    const existing = reports[key]
    const { target, targetPeriod: period } = reportFields(person, selection.date)
    const openings = reportDayBalances(reports, { ...selection, values: {} })
    const savedBalances = existing ? reportDayBalances(reports, existing) : null
    const { seriesMonthTotals, modelMonthTotals } = savedBalances ?? openings
    const input = (name, step, value, inputId = '', monthlyTotal = '') => {
      return '<input type="number" min="0" max="999999999" name="' + name + '" step="' + step +
        '" value="' + escaped(formValues?.get(name) ?? value) + '" inputmode="' + (step === '1' ? 'numeric' : 'decimal') +
        '"' + (inputId ? ' id="' + inputId + '" placeholder="0"' : '') +
        (monthlyTotal ? ' data-monthly-total="' + monthlyTotal + '"' : '') + ' data-daily>'
    }
    function quantityField(name, label, buttonLabel, { value = existing?.values[name], monthlyTotal } = {}) {
      const id = 'report-' + name
      return '<div class="quantity-field"><label for="' + id + '">' + escaped(label) + '</label><div class="quantity-stepper">' +
        '<button type="button" data-quantity-step="-1" aria-label="ลด ' + escaped(buttonLabel) + '">−</button>' +
        input(name, '1', value, id, monthlyTotal) +
        '<button type="button" data-quantity-step="1" aria-label="เพิ่ม ' + escaped(buttonLabel) + '">+</button></div></div>'
    }
    function brandFields(brand) {
      const { key, label, units, amount, monthAmount, priorAmount } = brand
      const opening = openings[key].opening
      const savedDaily = existing?.values[amount]
      const savedBalance = savedDaily == null ? null : savedBalances[key].total
      const legacyOpening = savedBalance == null ? undefined : Math.round((savedBalance - savedDaily) * 100) / 100
      const startingAmount = selection.date.endsWith('-01') || existing?.values[units] > 0 ? undefined : opening
      return '<fieldset class="report-brand form-grid"><legend>' + label + ' วันนี้</legend>' +
        quantityField(units, 'จำนวนเครื่องวันนี้', 'จำนวนเครื่อง ' + label) +
        field('จำนวนเครื่องสะสมเดือนนี้', '<input type="text" readonly id="' + key + '-month-units">') +
        (opening == null ? field('ยอดสะสมถึงเมื่อวาน (ถ้าทราบ)', input(priorAmount, '.01',
          existing?.values[priorAmount] ?? legacyOpening), true) : field('ยอดสะสมถึงเมื่อวาน (บาท)',
          '<input type="text" readonly value="' + money.format(opening) + '">', true)) +
        field('ยอดเงินสะสมเดือนนี้ (บาท)', input(monthAmount, '.01',
          existing?.values[monthAmount] ?? savedBalance ?? startingAmount), true) +
        '<dl class="brand-calculated"><div><dt>ยอด ' + label + ' วันนี้</dt><dd id="' + key + '-today" aria-live="polite"></dd></div>' +
        (key === 'vivo' ? '<div><dt>Avg/D</dt><dd id="vivo-pace-today"></dd></div>' : '') +
        '</dl></fieldset>'
    }
    function seriesFields(brand) {
      return '<fieldset class="series-brand" aria-label="ซีรีส์ ' + brand.label + '"><legend>' + brand.label + '</legend><div class="quantity-list">' +
        brand.series.map((label, index) => {
          const key = seriesKey(brand, index)
          return quantityField(key, label, brand.label + ' ' + label, { value: seriesMonthTotals[key], monthlyTotal: 'seriesMonthTotals' })
        }).join('') + '</div></fieldset>'
    }
    content.innerHTML = '<div class="report-layout' + (animate ? ' report-content-enter' : '') + '"><form class="report-entry">' +
        '<dl class="report-target"><dt>เป้า ' + period + ' (บาท)</dt><dd>' +
        (target == null ? 'ยังไม่ได้ตั้งเป้า' : money.format(target)) + '</dd></dl>' +
        '<p class="report-period-note empty" hidden>เพิ่มยอดสะสมถึงวันที่ 15 ในรายงานวันที่ 15 หรือ 16 เพื่อคำนวณยอด H2</p>' +
        brands.map(brandFields).join('') +
        '<section class="report-counts" aria-labelledby="report-series-title"><h2 id="report-series-title">จำนวนเครื่องสะสมทั้งเดือนตามซีรีส์</h2>' +
        brands.map(seriesFields).join('') + '</section>' +
        '<section class="report-counts" aria-labelledby="report-models-title"><h2 id="report-models-title">จำนวนเครื่องสะสมทั้งเดือนตามรุ่น</h2>' +
        '<div class="quantity-list">' + models.map(({ key, label }) =>
          quantityField(key, label, label, { value: modelMonthTotals[key], monthlyTotal: 'modelMonthTotals' }),
        ).join('') + '</div></section>' +
        '<div class="form-actions">' +
        (existing ? '<button class="secondary danger" type="button" data-delete-report>ลบรายงานนี้</button>' : '') +
        '<button class="primary" type="submit">บันทึกรายงาน</button></div></form>' +
        '<section class="report-output" aria-labelledby="report-output-title"><div class="report-output-head"><h2 id="report-output-title">ข้อความสรุป</h2>' +
        '<button class="secondary" type="button" data-copy-report>คัดลอก</button></div>' +
        '<nav class="area-list report-summary-areas" aria-label="เลือกเขตสำหรับข้อความสรุป">' + areas.map(({ id, name, color }) =>
          '<button type="button" data-report-area="' + id + '" aria-pressed="' + (id === summarySelection.area) +
          '" style="--area-color:' + color + '"><span class="area-dot" aria-hidden="true"></span>' + name + '</button>',
        ).join('') + '</nav><div class="report-summary-people" role="group" aria-label="พนักงานในเขต" hidden></div>' +
        '<div class="report-summary-date" hidden>' + field('วันที่รายงาน', '<input id="report-summary-date" type="date" required>') + '</div>' +
        '<p class="report-summary-status" aria-live="polite" hidden></p>' +
        '<pre class="report-preview" tabindex="0"></pre></section></div>'
    refreshFormBalances()
    renderSummaryPeople()
    refreshSummary()
  }

  function renderSummaryPeople(animate = false) {
    const list = panel.querySelector('.report-summary-people')
    const { area, id } = summarySelection
    list.hidden = !area
    if (!area) {
      list.replaceChildren()
      return
    }
    const people = getWorkspace().people.filter(person => person.areaId === area)
      .sort((a, b) => personReportLabel(a).localeCompare(personReportLabel(b), 'th', { numeric: true }))
    list.innerHTML = people.map((person, index) => {
      const label = escaped(personReportLabel(person))
      return '<button type="button" class="report-summary-person' + (animate ? ' entering' : '') +
        '" data-report-portrait="' + escaped(person.id) + '" aria-pressed="' + (person.id === id) +
        '" aria-label="' + label + '" title="' + label + '" style="--delay:' + Math.min(index, 8) * 18 + 'ms">' +
        '<span class="portrait-ring">' + avatar(person) + '</span><span class="report-summary-name">' +
        escaped(person.nickname || person.name) + '</span></button>'
    }).join('') || '<p class="empty">ยังไม่มีพนักงานในเขตนี้</p>'
  }

  function latestReportEntries() {
    const latestByPerson = new Map()
    for (const [key, entry] of Object.entries(getReports())) {
      const latest = latestByPerson.get(entry.id)?.[1]
      const saveOrder = (entry.savedRevision ?? 0) - (latest?.savedRevision ?? 0)
      if (!latest || saveOrder > 0 || (saveOrder === 0 && entry.date > latest.date)) {
        latestByPerson.set(entry.id, [key, entry])
      }
    }
    return Array.from(latestByPerson.values()).sort(([, a], [, b]) => a.label.localeCompare(b.label, 'th'))
  }

  function savedReportText(entry) {
    const oldH2 = reportPeriod(entry.date) === 'H2' && entry.targetPeriod !== 'H2'
    const target = oldH2 ? getTarget(entry.id, entry.date.slice(0, 7), 'H2') : entry.target
    return reportText(getReports(), { ...entry, target })
  }

  function renderHistory(message = '') {
    checked.clear()
    const entries = latestReportEntries()
    history.innerHTML = '<div class="dialog-inner"><div class="dialog-top"><h2 id="report-history-title">รายงานรายคน</h2>' +
      '<button type="button" class="close" aria-label="ปิดรายงานรายคน">×</button></div>' +
      (entries.length ? '<ul class="report-history-list' + (message ? ' report-content-enter' : '') + '">' + entries.map(([key, entry]) =>
        '<li class="report-history-row"><input type="checkbox" value="' + escaped(key) +
        '" aria-label="' + escaped('เลือก ' + entry.label + ' ' + shortReportDate(entry.date)) + '">' +
        '<details><summary><span>' + escaped(entry.label) + '</span> <time datetime="' + escaped(entry.date) + '">' +
        shortReportDate(entry.date) + '</time></summary><pre tabindex="0">' +
        escaped(savedReportText(entry)) + '</pre></details></li>',
      ).join('') + '</ul>' : '<p class="empty">ยังไม่มีรายงานที่บันทึก</p>') +
      '<div class="form-actions"><p class="copy-feedback" role="status">' + escaped(message) + '</p>' +
      (entries.length ? '<button type="button" class="secondary danger" data-delete-selected disabled>ลบที่เลือก</button>' +
        '<button type="button" class="primary" data-copy-selected disabled>คัดลอกที่เลือก</button>' : '') + '</div></div>'
  }

  async function deleteReports(keys, button) {
    if (writing || !keys.size) return
    if (!confirm('ลบรายงานที่เลือก ' + keys.size + ' รายการหรือไม่?')) return
    const fromHistory = history.open
    writing = true
    button.disabled = true
    try {
      await remove(keys)
      const removesOpenReport = keys.has(dayKey(selection.id, selection.date))
      const form = panel.querySelector('form')
      const formValues = form && !removesOpenReport ? new FormData(form) : undefined
      if (removesOpenReport) {
        const latest = latestReportEntries().find(([, entry]) => entry.id === selection.id)?.[1]
        selection.date = latest?.date ?? selection.date
      }
      show(formValues, true)
      const message = 'ลบรายงานแล้ว ' + keys.size + ' รายการ'
      if (fromHistory) {
        renderHistory(message)
        history.querySelector('.close').focus()
      } else {
        notify(message)
        panel.querySelector('#report-date').focus({ preventScroll: true })
      }
    } catch (error) {
      if (fromHistory) history.querySelector('.copy-feedback').textContent = error.message
      else notify(error.message)
    } finally {
      writing = false
      button.disabled = fromHistory && !checked.size
    }
  }

  async function copy(text, container) {
    const feedback = container.querySelector('.copy-feedback')
    function announce(message) {
      if (feedback) feedback.textContent = message
      else notify(message)
    }
    try {
      await navigator.clipboard.writeText(text)
      announce('คัดลอกแล้ว')
      animateReportFeedback(feedback ?? container.querySelector('.report-preview'), [{ opacity: .68 }, { opacity: 1 }])
    } catch {
      let fallback = container.querySelector('.copy-fallback')
      if (!fallback) {
        fallback = document.createElement('textarea')
        fallback.className = 'copy-fallback'
        fallback.setAttribute('aria-label', 'ข้อความสำหรับคัดลอก')
        fallback.readOnly = true
        container.append(fallback)
      }
      fallback.value = text
      fallback.focus()
      fallback.select()
      announce('เลือกข้อความแล้ว กดคัดลอกได้เลย')
      animateReportFeedback(fallback, [{ opacity: .72 }, { opacity: 1 }])
    }
  }

  function updateReportDate(input) {
    if (input.id !== 'report-date' || !input.value || !input.validity.valid || input.value === selection.date) return
    selection.date = input.value
    renderEntry(undefined, true)
  }

  panel.addEventListener('change', ({ target }) => {
    if (target.id !== 'report-person') {
      updateReportDate(target)
      return
    }
    selection.id = target.value
    show(undefined, true)
    panel.querySelector('#report-person')?.focus({ preventScroll: true })
  })
  panel.addEventListener('input', ({ target }) => {
    if (target.id === 'report-summary-date' && target.validity.valid) {
      summarySelection.date = target.value
      refreshSummary(true)
    } else if (target.form) refreshFormBalances()
    else updateReportDate(target)
  })
  panel.addEventListener('click', event => {
    const stepper = event.target.closest('[data-quantity-step]')
    if (stepper) {
      const input = stepper.closest('.quantity-stepper').querySelector('input')
      const current = Math.trunc(input.valueAsNumber) || 0
      input.value = Math.min(Number(input.max), Math.max(0, current + Number(stepper.dataset.quantityStep)))
      refreshFormBalances()
      animateReportFeedback(input, [{ opacity: .65, transform: 'scale(.94)' }, { opacity: 1, transform: 'none' }])
      return
    }
    if (!writing && event.target.closest('[data-history]')) {
      renderHistory()
      history.showModal()
    }
    const areaButton = event.target.closest('[data-report-area]')
    if (areaButton) {
      summarySelection.area = areaButton.dataset.reportArea === summarySelection.area ? '' : areaButton.dataset.reportArea
      summarySelection.id = summarySelection.date = ''
      for (const button of panel.querySelectorAll('[data-report-area]')) {
        button.setAttribute('aria-pressed', String(button.dataset.reportArea === summarySelection.area))
      }
      renderSummaryPeople(true)
      refreshSummary(true)
    }
    const portrait = event.target.closest('[data-report-portrait]')
    if (portrait) {
      summarySelection.id = portrait.dataset.reportPortrait
      summarySelection.date = ''
      for (const button of panel.querySelectorAll('[data-report-portrait]')) {
        button.setAttribute('aria-pressed', String(button === portrait))
      }
      refreshSummary(true)
    }
    const deleteButton = event.target.closest('[data-delete-report]')
    if (deleteButton) void deleteReports(new Set([dayKey(selection.id, selection.date)]), deleteButton)
    if (event.target.closest('[data-copy-report]')) {
      void copy(panel.querySelector('.report-preview').textContent, panel.querySelector('.report-output'))
    }
  })
  panel.addEventListener('submit', async event => {
    event.preventDefault()
    if (writing) return
    if (!panel.querySelector('#report-date').reportValidity()) return
    const form = event.target
    const record = draftRecord()
    if (!record) return
    const submit = form.querySelector('button[type=submit]')
    writing = true
    submit.disabled = true
    try {
      await commit(record)
      refreshSummary(true)
      notify('บันทึกรายงานแล้ว')
    } catch (error) {
      notify(error.message)
    } finally {
      writing = false
      submit.disabled = false
    }
  })
  history.addEventListener('change', event => {
    const checkbox = event.target.closest('input[type=checkbox]')
    if (!checkbox) return
    if (checkbox.checked) checked.add(checkbox.value)
    else checked.delete(checkbox.value)
    const button = history.querySelector('[data-copy-selected]')
    button.disabled = !checked.size
    button.textContent = checked.size ? 'คัดลอกที่เลือก (' + checked.size + ')' : 'คัดลอกที่เลือก'
    const removeButton = history.querySelector('[data-delete-selected]')
    removeButton.disabled = writing || !checked.size
    removeButton.textContent = checked.size ? 'ลบที่เลือก (' + checked.size + ')' : 'ลบที่เลือก'
    animateReportFeedback(checkbox, [{ transform: 'scale(.88)' }, { transform: 'none' }])
  })
  history.addEventListener('cancel', event => { if (writing) event.preventDefault() })
  history.addEventListener('close', () => panel.querySelector('[data-history]')?.focus({ preventScroll: true }))
  history.addEventListener('click', event => {
    if (writing) return
    if (event.target === history || event.target.closest('.close')) {
      history.close()
      return
    }
    const removeButton = event.target.closest('[data-delete-selected]')
    if (removeButton) void deleteReports(new Set(checked), removeButton)
    if (event.target.closest('[data-copy-selected]')) {
      const text = latestReportEntries().filter(([key]) => checked.has(key))
        .map(([, entry]) => savedReportText(entry)).join('\n\n')
      if (text) void copy(text, history.querySelector('.dialog-inner'))
    }
  })
  return {
    selectPerson(id) {
      selection.id = id
      summarySelection.area = summarySelection.id = summarySelection.date = ''
    },
    show,
  }
}
