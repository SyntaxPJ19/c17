// C17 Dedicated For Payroll Module - Continuing Payroll Monitoring, RPSU & Salary Released Tracking
const PayrollModule = (() => {
    let currentCommittedRecords = [];
    let saveDebounceTimers = {};
    let activeRpsuRecordId = null;

    const MONTHS = [
        'January', 'February', 'March', 'April', 'May', 'June',
        'July', 'August', 'September', 'October', 'November', 'December'
    ];

    const REQUIREMENTS = [
        { key: 'daily_time_record', label: 'Daily Time Record' },
        { key: 'accomplishment_report', label: 'Accomplishment Report' },
        { key: 'appointment', label: 'Appointment' },
        { key: 'assumption_of_duty', label: 'Assumption of Duty' },
        { key: 'panunumpa_sa_katungkulan', label: 'Panunumpa sa Katungkulan' },
        { key: 'sal_n', label: 'SAL-N' },
        { key: 'pagibig_mdf', label: 'Pag-Ibig MDF' },
        { key: 'philhealth_mdr', label: 'PhilHealth MDR' },
        { key: 'lbp_deposit_slip_atm', label: 'LBP Deposit Slip / ATM Photocopy' },
        { key: 'clp', label: 'CLP' }
    ];

    function init() {
        populateFilterDropdowns();

        // Attach filter change listeners
        document.getElementById('payroll-filter-year')?.addEventListener('change', load);
        document.getElementById('payroll-filter-month')?.addEventListener('change', load);
        document.getElementById('payroll-filter-duration')?.addEventListener('change', load);
    }

    function populateFilterDropdowns() {
        const yearSelect = document.getElementById('payroll-filter-year');
        const monthSelect = document.getElementById('payroll-filter-month');
        const durationSelect = document.getElementById('payroll-filter-duration');

        const now = new Date();
        const curYear = now.getFullYear();
        const curMonthIdx = now.getMonth();
        const curDay = now.getDate();

        // Populate Years
        if (yearSelect && yearSelect.options.length <= 1) {
            yearSelect.innerHTML = '';
            for (let y = curYear + 1; y >= curYear - 3; y--) {
                const opt = document.createElement('option');
                opt.value = y.toString();
                opt.textContent = y.toString();
                if (y === curYear) opt.selected = true;
                yearSelect.appendChild(opt);
            }
        }

        // Populate Months
        if (monthSelect && monthSelect.options.length <= 1) {
            monthSelect.innerHTML = '';
            MONTHS.forEach((m, idx) => {
                const opt = document.createElement('option');
                opt.value = m;
                opt.textContent = m;
                if (idx === curMonthIdx) opt.selected = true;
                monthSelect.appendChild(opt);
            });
        }

        // Default Duration based on current day of month
        if (durationSelect && !durationSelect.value) {
            durationSelect.value = curDay <= 15 ? '1st Half' : '2nd Half';
        }
    }

    function getActivePeriodParams() {
        const yearSelect = document.getElementById('payroll-filter-year');
        const monthSelect = document.getElementById('payroll-filter-month');
        const durationSelect = document.getElementById('payroll-filter-duration');

        return {
            year: yearSelect ? yearSelect.value : new Date().getFullYear().toString(),
            month: monthSelect ? monthSelect.value : MONTHS[new Date().getMonth()],
            duration: durationSelect ? durationSelect.value : (new Date().getDate() <= 15 ? '1st Half' : '2nd Half')
        };
    }

    async function load() {
        const params = getActivePeriodParams();

        try {
            const res = await API.getPayroll(params.year, params.month, params.duration);
            if (res.success && res.data) {
                currentCommittedRecords = res.data.records || [];
                updateSummary(res.data);
                renderRoster(currentCommittedRecords);

                // Update available years if returned
                const yearSelect = document.getElementById('payroll-filter-year');
                if (res.data.available_years && res.data.available_years.length > 0 && yearSelect) {
                    const currentVal = yearSelect.value;
                    const years = res.data.available_years;
                    let optsHtml = '';
                    years.forEach(y => {
                        optsHtml += `<option value="${y}" ${String(y) === String(currentVal) ? 'selected' : ''}>${y}</option>`;
                    });
                    yearSelect.innerHTML = optsHtml;
                }
            }
        } catch (err) {
            console.error('Error loading payroll data:', err);
            App.showToast('Could not load payroll records.', 'error');
        }
    }

    function updateSummary(data) {
        const totalEl = document.getElementById('payroll-summary-total');
        const completeEl = document.getElementById('payroll-summary-complete');
        const pctEl = document.getElementById('payroll-summary-percentage');
        const barEl = document.getElementById('payroll-summary-progress-bar');

        const salaryPctEl = document.getElementById('payroll-summary-salary-percentage');
        const salaryBarEl = document.getElementById('payroll-summary-salary-progress-bar');
        const salaryCountEl = document.getElementById('payroll-summary-salary-count');

        const labelEl = document.getElementById('payroll-period-display-label');

        const total = data.total_appointees || 0;
        const complete = data.complete_requirements || 0;
        const pct = data.submission_percentage || 0;
        const salaryCount = data.salary_released_count || 0;
        const salaryPct = data.salary_released_percentage || 0;

        if (totalEl) totalEl.textContent = total;
        if (completeEl) completeEl.textContent = complete;
        if (pctEl) pctEl.textContent = `${pct}%`;
        if (barEl) barEl.style.width = `${Math.min(100, Math.max(0, pct))}%`;

        if (salaryPctEl) salaryPctEl.textContent = `${salaryPct}%`;
        if (salaryBarEl) salaryBarEl.style.width = `${Math.min(100, Math.max(0, salaryPct))}%`;
        if (salaryCountEl) salaryCountEl.textContent = `${salaryCount} of ${total} Released`;

        if (labelEl) {
            const m = data.selected_month || '';
            const y = data.selected_year || '';
            const d = data.selected_duration || '';
            labelEl.textContent = `Payroll Period: ${m} ${y} — ${d}`;
        }
    }

    function renderRoster(records) {
        const tbody = document.getElementById('payroll-roster-body');
        if (!tbody) return;

        if (records.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="6" style="text-align:center; padding:50px 20px; color:var(--text-muted);">
                        <div style="font-size:36px; margin-bottom:8px;">💼</div>
                        <div style="font-weight:700; font-size:15px; color:#334155; margin-bottom:4px;">No Appointees Monitored for this Payroll Period</div>
                        <div style="font-size:13px; color:#64748b; max-width:520px; margin:0 auto 16px auto;">
                            Appointees automatically enter the <strong>For Payroll</strong> monitoring roster once an appointment has an <strong>Effectivity Date</strong>, and continue in subsequent periods until integrated in RPSU.
                        </div>
                        <button class="btn btn-outline btn-sm" onclick="App.switchTab('records')">View C17 Records →</button>
                    </td>
                </tr>
            `;
            return;
        }

        tbody.innerHTML = records.map((r, idx) => {
            const p = r.payroll || {};
            const curPeriod = p.current_period || {};
            const chk = curPeriod.checklist || p.checklist || {};
            const formattedName = formatToLastNameFirst(r.appointee_name);
            const isAllDone = isChecklistAllDone(chk);
            const doneCount = countDoneChecklist(chk);
            const isSalaryReleased = curPeriod.salary_released === true;
            const isRpsuIntegrated = p.is_rpsu_integrated === true;

            return `
                <tr id="payroll-row-${r.id}" data-salary-released="${isSalaryReleased ? '1' : '0'}" style="border-bottom:1px solid #e2e8f0;">
                    <!-- Col 1: Standardized Name & Identification -->
                    <td style="vertical-align:top; padding:12px 10px;">
                        <div style="font-weight:800; font-size:14px; color:#0f172a; margin-bottom:3px;">
                            ${App.escapeHtml(formattedName)}
                        </div>
                        <div style="display:flex; flex-wrap:wrap; align-items:center; gap:4px; font-size:11px;">
                            <span class="badge" style="background:#e0f2fe; color:#0369a1; font-family:monospace; padding:1px 6px;">${App.escapeHtml(r.call_up_number)}</span>
                            <span class="badge ${App.getStatusBadgeClass(r.appointment_status)}">${App.escapeHtml(r.appointment_status || 'Permanent')}</span>
                            <span class="badge ${App.getNatureBadgeClass(r.nature_of_appointment)}">${App.escapeHtml(r.nature_of_appointment)}</span>
                        </div>
                    </td>

                    <!-- Col 2: Position & Station -->
                    <td style="vertical-align:top; padding:12px 10px;">
                        <div style="font-weight:600; font-size:13px; color:#1e293b;">${App.escapeHtml(r.position)}</div>
                        <div style="font-size:12px; color:#64748b; margin-top:2px;">${App.escapeHtml(r.school_office)}</div>
                        <div style="font-size:11px; color:#94a3b8; font-family:monospace;">Item: ${App.escapeHtml(r.unique_item_number)}</div>
                    </td>

                    <!-- Col 3: Effectivity Date & Payroll Period -->
                    <td style="vertical-align:top; padding:12px 10px; white-space:nowrap;">
                        <div style="font-size:12px; color:#475569;">Effective: <strong style="color:var(--primary);">${App.formatDate(r.effectivity_date)}</strong></div>
                        <div style="font-size:12px; font-weight:700; color:#047857; margin-top:3px;">
                            📅 Initial: ${App.escapeHtml(p.payroll_period_label || '')}
                        </div>
                        <div style="font-size:11px; color:#64748b;">${App.escapeHtml(p.payroll_duration || '')}</div>
                    </td>

                    <!-- Col 4: 10 Payroll Requirements Checklist -->
                    <td style="vertical-align:top; padding:12px 10px; min-width:320px;">
                        <div style="display:grid; grid-template-columns:repeat(2, 1fr); gap:4px 8px; font-size:11px;">
                            ${REQUIREMENTS.map(req => {
                                const checked = chk[req.key] === true;
                                return `
                                    <label style="display:flex; align-items:center; gap:6px; cursor:pointer; margin:0; padding:2px 4px; border-radius:3px; background:${checked ? '#f0fdf4' : 'transparent'};">
                                        <input type="checkbox"
                                               class="payroll-chk"
                                               data-record-id="${r.id}"
                                               data-key="${req.key}"
                                               ${checked ? 'checked' : ''}
                                               onchange="PayrollModule.onChecklistChanged('${r.id}')"
                                               style="cursor:pointer; accent-color:#16a34a; width:14px; height:14px;">
                                        <span style="color:${checked ? '#15803d; font-weight:600;' : '#475569;'}">${req.label}</span>
                                    </label>
                                `;
                            }).join('')}
                        </div>
                    </td>

                    <!-- Col 5: Status & Remarks (Requirement, Salary Release, RPSU Status) -->
                    <td style="vertical-align:top; padding:12px 10px; min-width:220px;">
                        <!-- Section A: Requirement Status & Remarks -->
                        <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:4px;">
                            <span style="font-size:11px; font-weight:700; color:#475569;">Requirements:</span>
                            <div id="payroll-status-badge-${r.id}">
                                ${isAllDone
                                    ? `<span class="badge" style="background:#dcfce7; color:#15803d; border:1px solid #86efac; font-weight:700; padding:2px 6px; font-size:10px;">✓ Complete (10/10)</span>`
                                    : `<span class="badge" style="background:#fef3c7; color:#b45309; border:1px solid #fde68a; font-weight:700; padding:2px 6px; font-size:10px;">⏳ Pending (${doneCount}/10)</span>`
                                }
                            </div>
                        </div>
                        <div style="margin-bottom:8px;">
                            <textarea id="payroll-remarks-${r.id}"
                                      class="form-control"
                                      rows="1"
                                      placeholder="Remarks / pending notes..."
                                      style="font-size:11px; resize:vertical; width:100%; min-height:36px; padding:4px 8px; ${isAllDone ? 'background:#f0fdf4; border-color:#86efac; color:#15803d; font-weight:600;' : ''}"
                                      ${isAllDone ? 'readonly' : ''}
                                      onblur="PayrollModule.onRemarksChanged('${r.id}')">${App.escapeHtml(isAllDone ? 'Complete' : (curPeriod.remarks || p.remarks || ''))}</textarea>
                        </div>

                        <!-- Section B: Salary Release Status (Per Period) -->
                        <div style="display:flex; align-items:center; justify-content:space-between; padding-top:6px; border-top:1px dashed #e2e8f0; margin-bottom:6px;">
                            <span style="font-size:11px; font-weight:700; color:#475569;">Salary Status:</span>
                            <div id="payroll-salary-badge-${r.id}" style="display:flex; align-items:center; gap:4px;">
                                ${isSalaryReleased
                                    ? `
                                        <span class="badge" style="background:#dcfce7; color:#15803d; border:1px solid #86efac; font-weight:700; font-size:11px; padding:3px 8px;" title="Salary released for this cutoff period">
                                            ✓ Salary Released
                                        </span>
                                        <button class="btn btn-outline btn-sm" onclick="PayrollModule.toggleSalaryRelease('${r.id}', false)" style="padding:1px 5px; font-size:10px; color:#64748b;" title="Undo release status">Undo</button>
                                      `
                                    : `
                                        <button class="btn btn-sm" onclick="PayrollModule.toggleSalaryRelease('${r.id}', true)" style="background:#0284c7; color:#fff; font-weight:600; padding:2px 8px; font-size:11px; border:none; border-radius:4px; cursor:pointer;" title="Mark salary as released for this payroll cutoff">
                                            💵 Mark Salary Released
                                        </button>
                                      `
                                }
                            </div>
                        </div>

                        <!-- Section C: Status of Integration -->
                        <div style="display:flex; align-items:center; justify-content:space-between; padding-top:6px; border-top:1px dashed #e2e8f0;">
                            <span style="font-size:11px; font-weight:700; color:#475569;">Integration:</span>
                            <div>
                                <span class="badge" style="background:#f1f5f9; color:#475569; border:1px solid #cbd5e1; font-weight:600; font-size:10px; padding:2px 6px;">
                                    ${App.escapeHtml(p.status_of_integration || 'Not yet submitted')}
                                </span>
                            </div>
                        </div>
                    </td>

                    <!-- Col 6: Actions -->
                    <td style="vertical-align:top; padding:12px 10px; text-align:right; white-space:nowrap;">
                        <div style="display:flex; flex-direction:column; gap:6px; align-items:flex-end;">
                            <button class="btn btn-outline btn-sm" onclick="RecordsModule.viewRecord('${r.id}')" title="View complete appointment record">👁️ Details</button>
                            ${(r.documents && r.documents.length > 0) ? `
                                <button class="btn btn-outline btn-sm" style="border-color:#38bdf8; color:#0284c7;" onclick="DocumentModule.viewDocument('${r.id}', '${r.documents[0].id}')" title="View attached PDF">📄 View PDF</button>
                            ` : ''}
                            <button class="btn btn-outline btn-sm" onclick="RpsuModule.openEditStatusModal('${r.id}')" style="color:#0369a1; border-color:#0284c7; font-weight:600; padding:3px 8px; font-size:11px;" title="Edit Status (Integration & Salary)">
                                ✏️ Edit Status
                            </button>
                        </div>
                    </td>
                </tr>
            `;
        }).join('');
    }

    function formatToLastNameFirst(fullName) {
        if (!fullName) return '';
        const clean = fullName.trim();
        if (clean.includes(',')) return clean;

        const suffixes = ['jr.', 'jr', 'sr.', 'sr', 'ii', 'iii', 'iv', 'v'];
        const parts = clean.split(/\s+/);
        if (parts.length === 1) return clean;

        let suffix = '';
        if (suffixes.includes(parts[parts.length - 1].toLowerCase())) {
            suffix = ' ' + parts.pop();
        }

        const multiWordPrefixes = ['de', 'del', 'dela', 'de la', 'de los', 'san', 'santa', 'van', 'von'];
        let lastName = parts.pop();
        if (parts.length > 0 && multiWordPrefixes.includes(parts[parts.length - 1].toLowerCase())) {
            lastName = parts.pop() + ' ' + lastName;
        }

        const firstMiddle = parts.join(' ');
        return `${lastName}${suffix}, ${firstMiddle}`;
    }

    function isChecklistAllDone(chk) {
        if (!chk) return false;
        return REQUIREMENTS.every(r => chk[r.key] === true);
    }

    function countDoneChecklist(chk) {
        if (!chk) return 0;
        let count = 0;
        REQUIREMENTS.forEach(r => {
            if (chk[r.key] === true) count++;
        });
        return count;
    }

    function onChecklistChanged(recordId) {
        const row = document.getElementById(`payroll-row-${recordId}`);
        if (!row) return;

        // Collect checkbox states
        const checklist = {};
        const checkboxes = row.querySelectorAll('.payroll-chk');
        checkboxes.forEach(cb => {
            const key = cb.getAttribute('data-key');
            checklist[key] = cb.checked;
        });

        const isAllDone = isChecklistAllDone(checklist);
        const doneCount = countDoneChecklist(checklist);

        // Update row status badge
        const badgeEl = document.getElementById(`payroll-status-badge-${recordId}`);
        const remarksEl = document.getElementById(`payroll-remarks-${recordId}`);

        if (badgeEl) {
            badgeEl.innerHTML = isAllDone
                ? `<span class="badge" style="background:#dcfce7; color:#15803d; border:1px solid #86efac; font-weight:700; padding:2px 6px; font-size:10px;">✓ Complete (10/10)</span>`
                : `<span class="badge" style="background:#fef3c7; color:#b45309; border:1px solid #fde68a; font-weight:700; padding:2px 6px; font-size:10px;">⏳ Pending (${doneCount}/10)</span>`;
        }

        if (remarksEl) {
            if (isAllDone) {
                remarksEl.value = 'Complete';
                remarksEl.readOnly = true;
                remarksEl.style.background = '#f0fdf4';
                remarksEl.style.borderColor = '#86efac';
                remarksEl.style.color = '#15803d';
                remarksEl.style.fontWeight = '600';
            } else {
                if (remarksEl.value === 'Complete') {
                    remarksEl.value = '';
                }
                remarksEl.readOnly = false;
                remarksEl.style.background = '#ffffff';
                remarksEl.style.borderColor = '#cbd5e1';
                remarksEl.style.color = '#1e293b';
                remarksEl.style.fontWeight = 'normal';
            }
        }

        // Recalculate summary metrics dynamically in memory
        recalcSummaryLive();

        // Debounce save to server with period params
        const params = getActivePeriodParams();
        clearTimeout(saveDebounceTimers[recordId]);
        saveDebounceTimers[recordId] = setTimeout(() => {
            persistPayrollChecklist(recordId, checklist, remarksEl?.value || '', params);
        }, 300);
    }

    function onRemarksChanged(recordId) {
        const row = document.getElementById(`payroll-row-${recordId}`);
        if (!row) return;

        const checklist = {};
        const checkboxes = row.querySelectorAll('.payroll-chk');
        checkboxes.forEach(cb => {
            const key = cb.getAttribute('data-key');
            checklist[key] = cb.checked;
        });

        const remarksEl = document.getElementById(`payroll-remarks-${recordId}`);
        const remarksVal = remarksEl ? remarksEl.value.trim() : '';

        const params = getActivePeriodParams();
        persistPayrollChecklist(recordId, checklist, remarksVal, params);
    }

    async function persistPayrollChecklist(recordId, checklist, remarks, periodParams) {
        try {
            const res = await API.updatePayrollChecklist(recordId, checklist, remarks, periodParams);
            if (res.success && res.data) {
                // Update local memory record
                const idx = currentCommittedRecords.findIndex(r => r.id === recordId);
                if (idx >= 0) {
                    currentCommittedRecords[idx] = res.data;
                }
                recalcSummaryLive();
            }
        } catch (err) {
            console.error('Error saving checklist:', err);
            App.showToast(`Error saving payroll checklist: ${err.message}`, 'error');
        }
    }

    async function toggleSalaryRelease(recordId, released) {
        const params = getActivePeriodParams();

        try {
            const res = await API.updateSalaryRelease(recordId, params, released);
            if (res.success && res.data) {
                App.showToast(released
                    ? `Marked salary for ${res.data.appointee_name} as Released for ${params.month} ${params.year} (${params.duration}).`
                    : `Reverted salary status for ${res.data.appointee_name} to Pending.`, 'success');

                // Update memory record
                const idx = currentCommittedRecords.findIndex(r => r.id === recordId);
                if (idx >= 0) {
                    currentCommittedRecords[idx] = res.data;
                }

                // Update row DOM
                const row = document.getElementById(`payroll-row-${recordId}`);
                if (row) {
                    row.setAttribute('data-salary-released', released ? '1' : '0');
                }

                const badgeContainer = document.getElementById(`payroll-salary-badge-${recordId}`);
                if (badgeContainer) {
                    badgeContainer.innerHTML = released
                        ? `
                            <span class="badge" style="background:#dcfce7; color:#15803d; border:1px solid #86efac; font-weight:700; font-size:11px; padding:3px 8px;">
                                ✓ Salary Released
                            </span>
                            <button class="btn btn-outline btn-sm" onclick="PayrollModule.toggleSalaryRelease('${recordId}', false)" style="padding:1px 5px; font-size:10px; color:#64748b;" title="Undo release status">Undo</button>
                          `
                        : `
                            <button class="btn btn-sm" onclick="PayrollModule.toggleSalaryRelease('${recordId}', true)" style="background:#0284c7; color:#fff; font-weight:600; padding:2px 8px; font-size:11px; border:none; border-radius:4px; cursor:pointer;" title="Mark salary as released for this payroll cutoff">
                                💵 Mark Salary Released
                            </button>
                          `;
                }

                recalcSummaryLive();
            } else {
                throw new Error(res.message || 'Could not update salary release status.');
            }
        } catch (err) {
            console.error('Error updating salary release:', err);
            App.showToast(err.message, 'error');
        }
    }

    function openRpsuModal(recordId) {
        if (window.RpsuModule && typeof RpsuModule.openEditStatusModal === 'function') {
            RpsuModule.openEditStatusModal(recordId);
            return;
        }

        activeRpsuRecordId = recordId;
        const targetRec = currentCommittedRecords.find(r => r.id === recordId);
        if (!targetRec) return;

        const p = targetRec.payroll || {};
        const isIntegrated = p.is_rpsu_integrated === true;

        document.getElementById('rpsu-target-record-id').value = recordId;
        document.getElementById('rpsu-banner-name').textContent = targetRec.appointee_name;
        document.getElementById('rpsu-banner-callup').textContent = targetRec.call_up_number;
        document.getElementById('rpsu-banner-position').textContent = `${targetRec.position} (${targetRec.school_office})`;
        document.getElementById('rpsu-banner-effectivity').textContent = App.formatDate(targetRec.effectivity_date);

        const statusBadge = document.getElementById('rpsu-banner-status');
        if (statusBadge) {
            if (isIntegrated) {
                statusBadge.className = 'badge badge-success';
                statusBadge.textContent = `Integrated: ${p.rpsu_period_label || ''} (${p.rpsu_duration || ''})`;
            } else {
                statusBadge.className = 'badge';
                statusBadge.style.background = '#fef3c7';
                statusBadge.style.color = '#b45309';
                statusBadge.textContent = 'Pending RPSU Integration';
            }
        }

        // Populate Years dropdown for RPSU modal
        const yearSelect = document.getElementById('rpsu-modal-year');
        const activeParams = getActivePeriodParams();
        const curYear = parseInt(activeParams.year, 10) || new Date().getFullYear();
        if (yearSelect) {
            yearSelect.innerHTML = '';
            for (let y = curYear + 1; y >= curYear - 2; y--) {
                const opt = document.createElement('option');
                opt.value = y.toString();
                opt.textContent = y.toString();
                if (p.rpsu_year ? y.toString() === p.rpsu_year : y === curYear) opt.selected = true;
                yearSelect.appendChild(opt);
            }
        }

        // Set Month
        const monthSelect = document.getElementById('rpsu-modal-month');
        if (monthSelect) {
            monthSelect.value = p.rpsu_month || activeParams.month;
        }

        // Set Duration
        const durationSelect = document.getElementById('rpsu-modal-duration');
        if (durationSelect) {
            durationSelect.value = p.rpsu_duration || '1st Half';
        }

        // Show/Hide Untag Button
        const btnUntag = document.getElementById('btn-rpsu-untag');
        if (btnUntag) {
            btnUntag.style.display = isIntegrated ? 'block' : 'none';
        }

        App.openModal('modal-rpsu-integration');
    }

    async function confirmRpsuIntegration() {
        if (!activeRpsuRecordId) return;

        const monthSelect = document.getElementById('rpsu-modal-month');
        const yearSelect = document.getElementById('rpsu-modal-year');
        const durationSelect = document.getElementById('rpsu-modal-duration');

        const month = monthSelect ? monthSelect.value : '';
        const year = yearSelect ? yearSelect.value : '';
        const duration = durationSelect ? durationSelect.value : '1st Half';

        if (!month || !year) {
            App.showToast('Please select the month and year of RPSU integration.', 'warning');
            return;
        }

        try {
            const payload = { month, year, duration };
            const res = await API.tagRpsuIntegration(activeRpsuRecordId, payload);
            if (res.success && res.data) {
                App.showToast(`Successfully tagged ${res.data.appointee_name} as Integrated in RPSU (${month} ${year}).`, 'success');
                App.closeModal('modal-rpsu-integration');

                // Reload current period roster
                load();

                // If record details modal is open, refresh it as well
                const detailsModal = document.getElementById('modal-view-record');
                if (detailsModal && detailsModal.classList.contains('active')) {
                    RecordsModule.viewRecord(activeRpsuRecordId);
                }
            } else {
                throw new Error(res.message || 'Could not save RPSU integration.');
            }
        } catch (err) {
            console.error('Error saving RPSU integration:', err);
            App.showToast(err.message, 'error');
        }
    }

    async function confirmUntagRpsu() {
        if (!activeRpsuRecordId) return;

        if (!confirm('Are you sure you want to remove the RPSU Integration status for this appointee? They will continue appearing in succeeding payroll monitoring periods.')) {
            return;
        }

        try {
            const res = await API.tagRpsuIntegration(activeRpsuRecordId, { untag: true });
            if (res.success && res.data) {
                App.showToast(`Removed RPSU integration tag for ${res.data.appointee_name}.`, 'info');
                App.closeModal('modal-rpsu-integration');
                load();
            } else {
                throw new Error(res.message || 'Could not remove RPSU status.');
            }
        } catch (err) {
            console.error('Error removing RPSU tag:', err);
            App.showToast(err.message, 'error');
        }
    }

    function recalcSummaryLive() {
        const rows = document.querySelectorAll('#payroll-roster-body tr[id^="payroll-row-"]');
        const total = rows.length;
        let complete = 0;
        let salaryReleasedCount = 0;

        rows.forEach(row => {
            const checkboxes = row.querySelectorAll('.payroll-chk');
            let rowAllDone = true;
            checkboxes.forEach(cb => {
                if (!cb.checked) rowAllDone = false;
            });
            if (checkboxes.length === 10 && rowAllDone) {
                complete++;
            }

            if (row.getAttribute('data-salary-released') === '1') {
                salaryReleasedCount++;
            }
        });

        const pctSubmission = total > 0 ? Math.round((complete / total) * 100) : 0;
        const pctSalary = total > 0 ? Math.round((salaryReleasedCount / total) * 100) : 0;

        const totalEl = document.getElementById('payroll-summary-total');
        const completeEl = document.getElementById('payroll-summary-complete');
        const pctEl = document.getElementById('payroll-summary-percentage');
        const barEl = document.getElementById('payroll-summary-progress-bar');

        const salaryPctEl = document.getElementById('payroll-summary-salary-percentage');
        const salaryBarEl = document.getElementById('payroll-summary-salary-progress-bar');
        const salaryCountEl = document.getElementById('payroll-summary-salary-count');

        if (totalEl) totalEl.textContent = total;
        if (completeEl) completeEl.textContent = complete;
        if (pctEl) pctEl.textContent = `${pctSubmission}%`;
        if (barEl) barEl.style.width = `${pctSubmission}%`;

        if (salaryPctEl) salaryPctEl.textContent = `${pctSalary}%`;
        if (salaryBarEl) salaryBarEl.style.width = `${pctSalary}%`;
        if (salaryCountEl) salaryCountEl.textContent = `${salaryReleasedCount} of ${total} Released`;
    }

    async function commitRecord(recordId) {
        try {
            const res = await API.commitToPayroll(recordId);
            if (res.success && res.data) {
                App.showToast(`Committed ${res.data.appointee_name} to payroll (${res.data.payroll?.payroll_period_label || ''})!`, 'success');

                // Reload records module and details modal
                RecordsModule.load();
                RecordsModule.viewRecord(recordId);

                return res.data;
            } else {
                throw new Error(res.message || 'Could not commit to payroll.');
            }
        } catch (err) {
            App.showToast(err.message, 'error');
            throw err;
        }
    }

    function openForRecord(recordId) {
        // Find record to auto-select its period in the filters
        API.getRecord(recordId).then(res => {
            if (res.success && res.data?.payroll) {
                const p = res.data.payroll;
                const yearSelect = document.getElementById('payroll-filter-year');
                const monthSelect = document.getElementById('payroll-filter-month');
                const durationSelect = document.getElementById('payroll-filter-duration');

                if (p.payroll_year && yearSelect) yearSelect.value = p.payroll_year;
                if (p.payroll_month && monthSelect) monthSelect.value = p.payroll_month;
                if (p.payroll_duration && durationSelect) durationSelect.value = p.payroll_duration;

                load();
            }
        }).catch(() => {
            load();
        });
    }

    return {
        init,
        load,
        formatToLastNameFirst,
        onChecklistChanged,
        onRemarksChanged,
        toggleSalaryRelease,
        openRpsuModal,
        confirmRpsuIntegration,
        confirmUntagRpsu,
        commitRecord,
        openForRecord
    };
})();

window.addEventListener('DOMContentLoaded', () => {
    PayrollModule.init();
});
