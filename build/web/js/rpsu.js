/**
 * C17 - RPSU Integration Module
 * Manages the RPSU Integration tab, filters, statistics, roster, and status workflows.
 */
const RpsuModule = (() => {
    let currentRecords = [];
    let currentSummary = {};
    let activeFilterYear = 'all';
    let activeFilterMonth = 'all';
    let activeFilterSalary = 'all';
    let activeSearchQuery = '';

    function init() {
        // Search Input
        const searchInput = document.getElementById('rpsu-filter-search');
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

        // Year Filter
        const yearSelect = document.getElementById('rpsu-filter-year');
        if (yearSelect) {
            yearSelect.addEventListener('change', (e) => {
                activeFilterYear = e.target.value;
                load();
            });
        }

        // Month Filter
        const monthSelect = document.getElementById('rpsu-filter-month');
        if (monthSelect) {
            monthSelect.addEventListener('change', (e) => {
                activeFilterMonth = e.target.value;
                load();
            });
        }

        // Salary Status Filter
        const salarySelect = document.getElementById('rpsu-filter-salary');
        if (salarySelect) {
            salarySelect.addEventListener('change', (e) => {
                activeFilterSalary = e.target.value;
                load();
            });
        }

        // Refresh Button
        const btnRefresh = document.getElementById('btn-refresh-rpsu');
        if (btnRefresh) {
            btnRefresh.addEventListener('click', () => load());
        }

        // Reset Filters Button
        const btnReset = document.getElementById('btn-reset-rpsu-filters');
        if (btnReset) {
            btnReset.addEventListener('click', () => {
                activeSearchQuery = '';
                activeFilterYear = 'all';
                activeFilterMonth = 'all';
                activeFilterSalary = 'all';
                if (searchInput) searchInput.value = '';
                if (yearSelect) yearSelect.value = 'all';
                if (monthSelect) monthSelect.value = 'all';
                if (salarySelect) salarySelect.value = 'all';
                load();
            });
        }
    }

    async function load() {
        const tbody = document.getElementById('rpsu-roster-body');
        if (tbody) {
            tbody.innerHTML = `<tr><td colspan="10" style="text-align:center; padding:30px; color:var(--text-muted);">Loading RPSU integrated appointees...</td></tr>`;
        }

        try {
            const res = await API.getRpsuRecords(activeFilterYear, activeFilterMonth, activeSearchQuery, activeFilterSalary);
            if (res.success && res.data) {
                currentRecords = res.data.records || [];
                currentSummary = res.data || {};

                updateSummaryCards(currentSummary);
                populateYearFilter(currentSummary.available_years || []);
                renderRoster(currentRecords);
            } else {
                throw new Error(res.message || 'Could not load RPSU records.');
            }
        } catch (err) {
            console.error('Error loading RPSU records:', err);
            if (tbody) {
                tbody.innerHTML = `<tr><td colspan="10" style="text-align:center; padding:30px; color:var(--danger);">Error loading RPSU records: ${App.escapeHtml(err.message)}</td></tr>`;
            }
        }
    }

    function populateYearFilter(years) {
        const yearSelect = document.getElementById('rpsu-filter-year');
        if (!yearSelect) return;

        const curVal = yearSelect.value || activeFilterYear || 'all';
        let html = '<option value="all">All Years</option>';
        (years || []).forEach(y => {
            html += `<option value="${y}">${y}</option>`;
        });
        yearSelect.innerHTML = html;
        yearSelect.value = curVal;
    }

    function updateSummaryCards(summary) {
        const elTotal = document.getElementById('rpsu-stat-total');
        const elSalary = document.getElementById('rpsu-stat-salary');
        const elReqs = document.getElementById('rpsu-stat-reqs');
        const elScope = document.getElementById('rpsu-stat-scope');
        const elSub = document.getElementById('rpsu-stat-sub');

        const total = summary.total_integrated || 0;
        const salary = summary.salary_released_count || 0;
        const reqs = summary.complete_requirements || 0;

        if (elTotal) elTotal.textContent = total;
        if (elSalary) elSalary.textContent = `${salary} / ${total}`;
        if (elReqs) elReqs.textContent = `${reqs} / ${total}`;

        if (elScope) {
            if (activeFilterYear === 'all' && activeFilterMonth === 'all') {
                elScope.textContent = 'All Records';
            } else if (activeFilterYear !== 'all' && activeFilterMonth === 'all') {
                elScope.textContent = `Year ${activeFilterYear}`;
            } else if (activeFilterYear === 'all' && activeFilterMonth !== 'all') {
                elScope.textContent = `${activeFilterMonth}`;
            } else {
                elScope.textContent = `${activeFilterMonth} ${activeFilterYear}`;
            }
        }

        if (elSub) {
            if (activeFilterSalary !== 'all') {
                elSub.textContent = `Filter: ${activeFilterSalary}`;
            } else {
                elSub.textContent = 'RPSU Registry Masterlist';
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
        const tbody = document.getElementById('rpsu-roster-body');
        if (!tbody) return;

        if (records.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="10" style="text-align:center; padding:50px 20px; color:var(--text-muted);">
                        <div style="font-size:36px; margin-bottom:8px;">🏛️</div>
                        <div style="font-weight:700; font-size:15px; color:#334155; margin-bottom:4px;">No Integrated Appointees Found</div>
                        <div style="font-size:13px; color:#64748b; max-width:520px; margin:0 auto 16px auto;">
                            Appointees are added here automatically once their status is changed to <strong>Integrated in RPSU</strong>.
                        </div>
                        <button class="btn btn-outline btn-sm" onclick="App.switchTab('payroll')">View For Payroll →</button>
                    </td>
                </tr>
            `;
            return;
        }

        tbody.innerHTML = records.map(r => {
            const p = r.payroll || {};
            const chk = p.checklist || {};
            const formattedName = formatToLastNameFirst(r.appointee_name);

            // Count completed items
            const reqKeys = ['daily_time_record', 'accomplishment_report', 'appointment', 'assumption_of_duty', 'panunumpa_sa_katungkulan', 'sal_n', 'pagibig_mdf', 'philhealth_mdr', 'lbp_deposit_slip_atm', 'clp'];
            let doneCount = 0;
            reqKeys.forEach(k => { if (chk[k] === true) doneCount++; });
            const allComplete = doneCount === 10;

            const intPeriod = p.rpsu_period_label || (p.rpsu_month && p.rpsu_year ? `${p.rpsu_month} ${p.rpsu_year}` : 'Integrated in RPSU');
            const salaryBadge = getSalaryBadge(p.status_of_salary);

            return `
                <tr style="border-bottom:1px solid #e2e8f0;">
                    <!-- 1. Name -->
                    <td style="vertical-align:top; padding:12px 10px;">
                        <div style="font-weight:800; font-size:14px; color:#0f172a; margin-bottom:3px;">
                            ${App.escapeHtml(formattedName)}
                        </div>
                        <div style="display:flex; flex-wrap:wrap; align-items:center; gap:4px; font-size:11px;">
                            <span class="badge" style="background:#e0f2fe; color:#0369a1; font-family:monospace; padding:1px 6px;">${App.escapeHtml(r.call_up_number)}</span>
                            <span class="badge ${App.getStatusBadgeClass(r.appointment_status)}">${App.escapeHtml(r.appointment_status || 'Permanent')}</span>
                        </div>
                    </td>

                    <!-- 2. Position -->
                    <td style="vertical-align:top; padding:12px 10px;">
                        <div style="font-weight:600; font-size:13px; color:#1e293b;">${App.escapeHtml(r.position)}</div>
                        <div style="font-size:11px; color:#94a3b8; font-family:monospace; margin-top:2px;">Item: ${App.escapeHtml(r.unique_item_number)}</div>
                    </td>

                    <!-- 3. Place of Assignment -->
                    <td style="vertical-align:top; padding:12px 10px;">
                        <div style="font-size:13px; color:#334155; font-weight:500;">${App.escapeHtml(r.school_office)}</div>
                    </td>

                    <!-- 4. Effectivity Date -->
                    <td style="vertical-align:top; padding:12px 10px; white-space:nowrap;">
                        <div style="font-size:13px; font-weight:600; color:var(--primary);">${App.formatDate(r.effectivity_date)}</div>
                    </td>

                    <!-- 5. Integration Period -->
                    <td style="vertical-align:top; padding:12px 10px; white-space:nowrap;">
                        <div style="font-size:13px; font-weight:700; color:#0369a1;">
                            🏛️ ${App.escapeHtml(intPeriod)}
                        </div>
                        ${p.rpsu_tagged_at ? `<div style="font-size:10px; color:#64748b; margin-top:2px;">Tagged: ${App.formatDate(p.rpsu_tagged_at)}</div>` : ''}
                    </td>

                    <!-- 6. Status of Integration -->
                    <td style="vertical-align:top; padding:12px 10px;">
                        <span class="badge" style="background:#e0f2fe; color:#0369a1; border:1px solid #bae6fd; font-weight:700; font-size:11px; padding:3px 8px;">
                            🏛️ Integrated in RPSU
                        </span>
                    </td>

                    <!-- 7. Status of Salary -->
                    <td style="vertical-align:top; padding:12px 10px;">
                        ${salaryBadge}
                    </td>

                    <!-- 8. Requirements Status -->
                    <td style="vertical-align:top; padding:12px 10px; white-space:nowrap;">
                        ${allComplete
                            ? `<span class="badge" style="background:#dcfce7; color:#15803d; border:1px solid #86efac; font-weight:700; font-size:11px; padding:3px 8px;">✓ 10/10 Complete</span>`
                            : `<span class="badge" style="background:#fef3c7; color:#b45309; border:1px solid #fde68a; font-weight:700; font-size:11px; padding:3px 8px;">⏳ ${doneCount}/10 Pending</span>`
                        }
                    </td>

                    <!-- 9. Remarks -->
                    <td style="vertical-align:top; padding:12px 10px; font-size:12px; color:#475569; max-width:200px;">
                        ${App.escapeHtml(p.remarks || r.remarks || '—')}
                    </td>

                    <!-- 10. Actions -->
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

    // Modal Edit Status workflow
    async function openEditStatusModal(recordId) {
        try {
            const res = await API.getRecord(recordId);
            if (!res.success || !res.data) throw new Error('Could not retrieve record details.');
            const r = res.data;
            const p = r.payroll || {};

            document.getElementById('edit-status-target-record-id').value = r.id;
            const bannerName = document.getElementById('edit-status-banner-name');
            const bannerCallup = document.getElementById('edit-status-banner-callup');
            const bannerPosition = document.getElementById('edit-status-banner-position');
            const bannerStation = document.getElementById('edit-status-banner-station');
            const bannerEffectivity = document.getElementById('edit-status-banner-effectivity');

            if (bannerName) bannerName.textContent = r.appointee_name;
            if (bannerCallup) bannerCallup.textContent = r.call_up_number;
            if (bannerPosition) bannerPosition.textContent = r.position;
            if (bannerStation) bannerStation.textContent = r.school_office;
            if (bannerEffectivity) bannerEffectivity.textContent = App.formatDate(r.effectivity_date);

            // Populate Year Dropdown for Integration
            const yearSelect = document.getElementById('edit-status-year');
            if (yearSelect) {
                const curYear = new Date().getFullYear();
                let yHtml = '';
                for (let y = curYear + 1; y >= 2024; y--) {
                    yHtml += `<option value="${y}">${y}</option>`;
                }
                yearSelect.innerHTML = yHtml;
                yearSelect.value = p.rpsu_year || curYear.toString();
            }

            // Populate Month Dropdown
            const monthSelect = document.getElementById('edit-status-month');
            if (monthSelect) {
                const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
                const curMonthName = monthNames[new Date().getMonth()];
                monthSelect.value = p.rpsu_month || curMonthName;
            }

            // Populate Status of Integration
            const intSelect = document.getElementById('edit-status-integration');
            if (intSelect) {
                if (p.is_rpsu_integrated || (p.status_of_integration && p.status_of_integration.toLowerCase().includes('integrated'))) {
                    intSelect.value = 'Integrated in RPSU';
                } else if (p.status_of_integration) {
                    intSelect.value = p.status_of_integration;
                } else {
                    intSelect.value = 'Not yet submitted';
                }
            }

            // Populate Status of Salary
            const salSelect = document.getElementById('edit-status-salary');
            if (salSelect) {
                salSelect.value = p.status_of_salary || 'Not yet submitted';
            }

            // Populate Remarks
            const remInput = document.getElementById('edit-status-remarks');
            if (remInput) {
                remInput.value = p.remarks || '';
            }

            onIntegrationStatusChange();
            App.openModal('modal-edit-status');
        } catch (err) {
            console.error('Error opening edit status modal:', err);
            App.showToast(err.message, 'error');
        }
    }

    function onIntegrationStatusChange() {
        const intSelect = document.getElementById('edit-status-integration');
        const dateBox = document.getElementById('edit-status-integration-date-box');
        if (!intSelect || !dateBox) return;

        if (intSelect.value === 'Integrated in RPSU') {
            dateBox.style.display = 'block';
        } else {
            dateBox.style.display = 'none';
        }
    }

    async function saveStatus() {
        const recordId = document.getElementById('edit-status-target-record-id').value;
        if (!recordId) return;

        const intSelect = document.getElementById('edit-status-integration');
        const monthSelect = document.getElementById('edit-status-month');
        const yearSelect = document.getElementById('edit-status-year');
        const salSelect = document.getElementById('edit-status-salary');
        const remInput = document.getElementById('edit-status-remarks');

        const status_of_integration = intSelect ? intSelect.value : 'Not yet submitted';
        const month = monthSelect ? monthSelect.value : '';
        const year = yearSelect ? yearSelect.value : '';
        const status_of_salary = salSelect ? salSelect.value : 'Not yet submitted';
        const remarks = remInput ? remInput.value.trim() : '';

        if (status_of_integration === 'Integrated in RPSU' && (!month || !year)) {
            App.showToast('Please specify the Month and Year for RPSU Integration.', 'warning');
            return;
        }

        try {
            const btn = document.getElementById('btn-save-edit-status');
            if (btn) btn.disabled = true;

            const res = await API.updatePayrollStatus(recordId, {
                status_of_integration,
                month,
                year,
                status_of_salary,
                remarks
            });

            if (res.success && res.data) {
                const name = res.data.appointee_name;
                if (status_of_integration === 'Integrated in RPSU') {
                    App.showToast(`✓ ${name} successfully tagged as Integrated in RPSU (${month} ${year}). Transferred to RPSU Integration tab.`, 'success');
                } else {
                    App.showToast(`✓ Status updated for ${name}. Returned to active For Payroll roster.`, 'success');
                }

                App.closeModal('modal-edit-status');

                // Refresh rosters
                load();
                if (typeof PayrollModule !== 'undefined' && typeof PayrollModule.load === 'function') {
                    PayrollModule.load();
                }
                if (typeof IUsModule !== 'undefined' && typeof IUsModule.load === 'function') {
                    IUsModule.load();
                } else if (window.IUsModule && typeof window.IUsModule.load === 'function') {
                    window.IUsModule.load();
                }

                // If record view modal is open, refresh it
                const detailsModal = document.getElementById('modal-view-record');
                if (detailsModal && detailsModal.classList.contains('active')) {
                    RecordsModule.viewRecord(recordId);
                }
            } else {
                throw new Error(res.message || 'Could not save status.');
            }
        } catch (err) {
            console.error('Error saving status:', err);
            App.showToast(err.message, 'error');
        } finally {
            const btn = document.getElementById('btn-save-edit-status');
            if (btn) btn.disabled = false;
        }
    }

    const exports = {
        init,
        load,
        openEditStatusModal,
        onIntegrationStatusChange,
        saveStatus
    };

    window.RpsuModule = exports;
    return exports;
})();

// Initialize on DOM load
window.addEventListener('DOMContentLoaded', () => {
    RpsuModule.init();
});
