/**
 * C17 - Independent Units (IUs) Payroll Module
 * Manages the For IUs Payroll tab, filters, summary metrics, roster, and status workflows.
 */
const IUsModule = (() => {
    let currentRecords = [];
    let currentSummary = {};
    let activeFilterYear = 'all';
    let activeFilterMonth = 'all';
    let activeFilterSchool = 'all';
    let activeFilterSalary = 'all';
    let activeSearchQuery = '';

    function init() {
        // Search Input
        const searchInput = document.getElementById('ius-filter-search');
        if (searchInput) {
            let debounceTimer;
            searchInput.addEventListener('input', (e) => {
                clearTimeout(debounceTimer);
                debounceTimer = setTimeout(() => {
                    activeSearchQuery = e.target.value.trim();
                    load();
                }, 300);
            });
        }

        // School / Station Filter
        const schoolSelect = document.getElementById('ius-filter-school');
        if (schoolSelect) {
            schoolSelect.addEventListener('change', (e) => {
                activeFilterSchool = e.target.value;
                load();
            });
        }

        // Year Filter
        const yearSelect = document.getElementById('ius-filter-year');
        if (yearSelect) {
            yearSelect.addEventListener('change', (e) => {
                activeFilterYear = e.target.value;
                load();
            });
        }

        // Month Filter
        const monthSelect = document.getElementById('ius-filter-month');
        if (monthSelect) {
            monthSelect.addEventListener('change', (e) => {
                activeFilterMonth = e.target.value;
                load();
            });
        }

        // Salary Status Filter
        const salarySelect = document.getElementById('ius-filter-salary');
        if (salarySelect) {
            salarySelect.addEventListener('change', (e) => {
                activeFilterSalary = e.target.value;
                load();
            });
        }

        // Refresh Button
        const btnRefresh = document.getElementById('btn-refresh-ius');
        if (btnRefresh) {
            btnRefresh.addEventListener('click', () => load());
        }

        // Reset Filters Button
        const btnReset = document.getElementById('btn-reset-ius-filters');
        if (btnReset) {
            btnReset.addEventListener('click', () => {
                activeSearchQuery = '';
                activeFilterYear = 'all';
                activeFilterMonth = 'all';
                activeFilterSchool = 'all';
                activeFilterSalary = 'all';
                if (searchInput) searchInput.value = '';
                if (schoolSelect) schoolSelect.value = 'all';
                if (yearSelect) yearSelect.value = 'all';
                if (monthSelect) monthSelect.value = 'all';
                if (salarySelect) salarySelect.value = 'all';
                load();
            });
        }

        // Preload IUs records if user is already authenticated
        if (typeof App !== 'undefined' && typeof App.getCurrentUser === 'function' && App.getCurrentUser()) {
            load();
        }
    }

    async function load() {
        const tbody = document.getElementById('ius-roster-body');
        if (tbody) {
            tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:30px; color:var(--text-muted);">Loading Independent Units (IUs) appointees...</td></tr>`;
        }

        try {
            const res = await API.getIUsRecords(activeFilterYear, activeFilterMonth, activeFilterSchool, activeSearchQuery, activeFilterSalary);
            if (res.success && res.data) {
                currentRecords = res.data.records || [];
                currentSummary = res.data || {};

                updateSummaryCards(currentSummary);
                populateYearFilter(currentSummary.available_years || []);
                populateSchoolFilter(currentSummary.available_schools || []);
                renderRoster(currentRecords);
            } else {
                throw new Error(res.message || 'Could not load IUs payroll records.');
            }
        } catch (err) {
            console.error('Error loading IUs payroll records:', err);
            if (tbody) {
                tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:30px; color:var(--danger);">Error loading IUs records: ${App.escapeHtml(err.message)}</td></tr>`;
            }
        }
    }

    function populateYearFilter(years) {
        const yearSelect = document.getElementById('ius-filter-year');
        if (!yearSelect) return;

        const curVal = yearSelect.value || activeFilterYear || 'all';
        let html = '<option value="all">All Years</option>';
        (years || []).forEach(y => {
            html += `<option value="${y}">${y}</option>`;
        });
        yearSelect.innerHTML = html;
        yearSelect.value = curVal;
    }

    function populateSchoolFilter(schools) {
        const schoolSelect = document.getElementById('ius-filter-school');
        if (!schoolSelect) return;

        const curVal = schoolSelect.value || activeFilterSchool || 'all';
        let html = '<option value="all">All Schools / Stations</option>';
        (schools || []).forEach(s => {
            html += `<option value="${App.escapeHtml(s)}">${App.escapeHtml(s)}</option>`;
        });
        schoolSelect.innerHTML = html;
        schoolSelect.value = curVal;
    }

    function updateSummaryCards(summary) {
        const elTotal = document.getElementById('ius-stat-total');
        const elSalary = document.getElementById('ius-stat-salary');
        const elReqs = document.getElementById('ius-stat-reqs');
        const elScope = document.getElementById('ius-stat-scope');
        const elSub = document.getElementById('ius-stat-sub');

        const total = summary.total_ius || 0;
        const salary = summary.salary_released_count || 0;
        const reqs = summary.complete_requirements || 0;

        if (elTotal) elTotal.textContent = total;
        if (elSalary) elSalary.textContent = `${salary} / ${total}`;
        if (elReqs) elReqs.textContent = `${reqs} / ${total}`;

        if (elScope) {
            const parts = [];
            if (activeFilterSchool !== 'all') parts.push(activeFilterSchool);
            if (activeFilterMonth !== 'all') parts.push(activeFilterMonth);
            if (activeFilterYear !== 'all') parts.push(activeFilterYear);

            elScope.textContent = parts.length > 0 ? parts.join(' - ') : 'All IUs Records';
        }

        if (elSub) {
            if (activeFilterSalary !== 'all') {
                elSub.textContent = `Salary Status: ${activeFilterSalary}`;
            } else {
                elSub.textContent = 'Independent Units Monitoring Roster';
            }
        }
    }

    function formatToLastNameFirst(fullName) {
        if (!fullName) return '';
        const clean = fullName.trim();
        if (clean.includes(',')) return clean;

        const suffixes = ['jr.', 'jr', 'sr.', 'sr', 'ii', 'iii', 'iv', 'v'];
        const parts = clean.split(/\s+/);
        if (parts.length <= 1) return clean;

        let last = parts[parts.length - 1];
        let suffix = '';
        if (parts.length > 2 && suffixes.includes(last.toLowerCase())) {
            suffix = ' ' + last;
            last = parts[parts.length - 2];
            const firstParts = parts.slice(0, parts.length - 2);
            return `${last}${suffix}, ${firstParts.join(' ')}`;
        }

        const firstParts = parts.slice(0, parts.length - 1);
        return `${last}, ${firstParts.join(' ')}`;
    }

    function getSalaryBadge(salaryStatus) {
        const s = (salaryStatus || 'Not yet submitted').trim();
        if (s.toLowerCase() === 'salary released') {
            return `<span class="badge" style="background:#dcfce7; color:#15803d; border:1px solid #86efac; font-weight:700; font-size:11px; padding:3px 8px;">✓ Salary Released</span>`;
        }
        if (s.toLowerCase() === 'payroll for signature') {
            return `<span class="badge" style="background:#e0f2fe; color:#0369a1; border:1px solid #bae6fd; font-weight:700; font-size:11px; padding:3px 8px;">✍️ For Signature</span>`;
        }
        if (s.toLowerCase() === 'payroll submitted to sdo') {
            return `<span class="badge" style="background:#fef3c7; color:#b45309; border:1px solid #fde68a; font-weight:700; font-size:11px; padding:3px 8px;">📤 Submitted to SDO</span>`;
        }
        return `<span class="badge" style="background:#f1f5f9; color:#64748b; border:1px solid #cbd5e1; font-weight:600; font-size:11px; padding:3px 8px;">⏳ Not yet submitted</span>`;
    }

    function renderRoster(records) {
        const tbody = document.getElementById('ius-roster-body');
        if (!tbody) return;

        if (records.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="8" style="text-align:center; padding:50px 20px; color:var(--text-muted);">
                        <div style="font-size:36px; margin-bottom:8px;">🏫</div>
                        <div style="font-weight:700; font-size:15px; color:#334155; margin-bottom:4px;">No Independent Units Appointees Found</div>
                        <div style="font-size:13px; color:#64748b; max-width:520px; margin:0 auto 16px auto;">
                            Appointees are added here when tagged with <strong>Commit to IUs</strong> in C17 Records.
                        </div>
                        <button class="btn btn-outline btn-sm" onclick="App.switchTab('records')">View C17 Records →</button>
                    </td>
                </tr>
            `;
            return;
        }

        tbody.innerHTML = records.map(r => {
            const p = r.payroll || {};
            const chk = p.checklist || {};
            const formattedName = formatToLastNameFirst(r.appointee_name);

            // Count completed checklist items
            const reqKeys = ['daily_time_record', 'accomplishment_report', 'appointment', 'assumption_of_duty', 'panunumpa_sa_katungkulan', 'sal_n', 'pagibig_mdf', 'philhealth_mdr', 'lbp_deposit_slip_atm', 'clp'];
            let doneCount = 0;
            reqKeys.forEach(k => { if (chk[k] === true) doneCount++; });
            const allComplete = doneCount === 10;
            const salaryBadge = getSalaryBadge(p.status_of_salary);

            return `
                <tr style="border-bottom:1px solid #f1f5f9; transition:background 0.15s ease;">
                    <!-- 1. Appointee Name -->
                    <td style="vertical-align:top; padding:12px 10px;">
                        <div style="font-weight:700; font-size:13px; color:#0f172a;">${App.escapeHtml(formattedName)}</div>
                        <div style="font-size:11px; color:#64748b; display:flex; align-items:center; gap:6px; margin-top:2px;">
                            <span>${r.sex_at_birth === 'Female' ? '♀ Female' : '♂ Male'}</span>
                            <span>•</span>
                            <span style="font-family:monospace; color:#334155;">${App.escapeHtml(r.call_up_number)}</span>
                        </div>
                    </td>

                    <!-- 2. Position & Plantilla Item -->
                    <td style="vertical-align:top; padding:12px 10px;">
                        <div style="font-weight:600; font-size:13px; color:#1e293b;">${App.escapeHtml(r.position)}</div>
                        <div style="font-size:11px; font-family:monospace; color:#64748b; margin-top:2px;">
                            Item: ${App.escapeHtml(r.unique_item_number)}
                        </div>
                    </td>

                    <!-- 3. Place of Assignment -->
                    <td style="vertical-align:top; padding:12px 10px;">
                        <div style="font-weight:600; font-size:12px; color:#1e293b;">${App.escapeHtml(r.school_office)}</div>
                        <span class="badge" style="background:#e0f2fe; color:#0369a1; border:1px solid #bae6fd; font-size:10px; padding:2px 6px; font-weight:700; margin-top:3px; display:inline-block;">
                            Independent Unit
                        </span>
                    </td>

                    <!-- 4. Effectivity Date -->
                    <td style="vertical-align:top; padding:12px 10px; white-space:nowrap; font-size:12px; font-weight:600; color:#334155;">
                        ${App.formatDate(r.effectivity_date)}
                    </td>

                    <!-- 5. Status of Salary -->
                    <td style="vertical-align:top; padding:12px 10px; white-space:nowrap;">
                        ${salaryBadge}
                    </td>

                    <!-- 6. Requirements Status -->
                    <td style="vertical-align:top; padding:12px 10px; white-space:nowrap;">
                        ${allComplete
                            ? `<span class="badge" style="background:#dcfce7; color:#15803d; border:1px solid #86efac; font-weight:700; font-size:11px; padding:3px 8px;">✓ 10/10 Complete</span>`
                            : `<span class="badge" style="background:#fef3c7; color:#b45309; border:1px solid #fde68a; font-weight:700; font-size:11px; padding:3px 8px;">⏳ ${doneCount}/10 Pending</span>`
                        }
                    </td>

                    <!-- 7. Remarks -->
                    <td style="vertical-align:top; padding:12px 10px; font-size:12px; color:#475569; max-width:200px;">
                        ${App.escapeHtml(p.remarks || r.remarks || '—')}
                    </td>

                    <!-- 8. Actions -->
                    <td style="vertical-align:top; padding:12px 10px; text-align:center; white-space:nowrap;">
                        <div style="display:flex; gap:4px; justify-content:center; align-items:center;">
                            <button class="btn btn-outline btn-sm" onclick="RecordsModule.viewRecord('${r.id}')" title="View complete details">
                                👁️ Details
                            </button>
                            ${(r.documents && r.documents.length > 0) ? `
                                <button class="btn btn-outline btn-sm" style="border-color:#38bdf8; color:#0284c7;" onclick="DocumentModule.viewDocument('${r.id}', '${r.documents[0].id}')" title="View attached PDF">
                                    📄 PDF
                                </button>
                            ` : ''}
                            <button class="btn btn-outline btn-sm" onclick="RpsuModule.openEditStatusModal('${r.id}')" style="color:#0369a1; border-color:#0284c7; font-weight:600;" title="Edit Status (Integration & Salary)">
                                ✏️ Edit Status
                            </button>
                        </div>
                    </td>
                </tr>
            `;
        }).join('');
    }

    function openForRecord(recordId) {
        load();
    }

    const exports = {
        init,
        load,
        openForRecord,
        getCurrentRecords() { return currentRecords; }
    };

    window.IUsModule = exports;
    return exports;
})();

window.addEventListener('DOMContentLoaded', () => {
    IUsModule.init();
});
