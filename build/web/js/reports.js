// C17 Official Printable Reports Module
const ReportsModule = (() => {
    let reportData = [];

    function init() {
        document.getElementById('report-scope')?.addEventListener('change', (e) => {
            const customGroup = document.getElementById('report-custom-date-group');
            if (customGroup) customGroup.style.display = e.target.value === 'custom' ? 'flex' : 'none';
            load();
        });

        document.getElementById('report-date-from')?.addEventListener('change', load);
        document.getElementById('report-date-to')?.addEventListener('change', load);
        document.getElementById('report-filter-nature')?.addEventListener('change', load);
        document.getElementById('report-filter-school')?.addEventListener('change', load);

        document.getElementById('btn-print-official-report')?.addEventListener('click', () => {
            document.body.classList.remove('print-slip-mode');
            window.print();
        });
    }

    async function load() {
        const scope = document.getElementById('report-scope')?.value || 'all';
        const dateFrom = document.getElementById('report-date-from')?.value || '';
        const dateTo = document.getElementById('report-date-to')?.value || '';
        const nature = document.getElementById('report-filter-nature')?.value || 'all';
        const school = document.getElementById('report-filter-school')?.value || 'all';

        const params = {
            period: scope,
            date_from: dateFrom,
            date_to: dateTo,
            nature: nature,
            school: school
        };

        try {
            const res = await API.getRecords(params);
            if (res.success && Array.isArray(res.data)) {
                reportData = res.data;
                renderReportPreview(reportData);
            }
        } catch (err) {
            console.error('Error loading report data:', err);
            App.showToast('Could not load report records.', 'error');
        }
    }

    function renderReportPreview(records) {
        const settings = App.getSettings();

        // Update Header Titles
        document.getElementById('rep-agency-name').textContent = settings.agency_name || 'DEPARTMENT OF EDUCATION';
        document.getElementById('rep-division-name').textContent = settings.division_name || 'SCHOOLS DIVISION OFFICE';
        document.getElementById('rep-office-unit').textContent = settings.office_unit || 'Personnel Selection Board / HRMO Section';

        // Update Period Description
        const scope = document.getElementById('report-scope')?.value || 'all';
        let periodText = 'All Encoded Records to Date';
        if (scope === 'month') {
            const now = new Date();
            periodText = `For the Month of ${now.toLocaleString('en-US', { month: 'long', year: 'numeric' })}`;
        } else if (scope === 'year') {
            periodText = `Calendar Year ${new Date().getFullYear()}`;
        } else if (scope === 'custom') {
            const from = document.getElementById('report-date-from')?.value || 'Beginning';
            const to = document.getElementById('report-date-to')?.value || 'Present';
            periodText = `Period: ${from} to ${to}`;
        }
        document.getElementById('rep-period-subtitle').textContent = periodText;
        document.getElementById('rep-total-count').textContent = `Total Appointments: ${records.length}`;

        // Populate Table Body
        const tbody = document.getElementById('report-preview-tbody');
        if (!tbody) return;

        if (records.length === 0) {
            tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; padding:30px; font-style:italic;">No appointment records found for this period and criteria.</td></tr>';
        } else {
            tbody.innerHTML = records.map((r, idx) => `
                <tr>
                    <td class="col-center">${idx + 1}</td>
                    <td class="col-center" style="font-weight:bold; font-family:monospace;">${App.escapeHtml(r.call_up_number)}</td>
                    <td style="font-weight:bold;">${App.escapeHtml(r.appointee_name)}</td>
                    <td class="col-center" style="font-family:monospace;">${App.escapeHtml(r.unique_item_number)}</td>
                    <td>${App.escapeHtml(r.position)}</td>
                    <td>${App.escapeHtml(r.school_office)}</td>
                    <td>${App.escapeHtml(r.nature_of_appointment)}</td>
                    <td class="col-center" style="font-weight:bold;">${App.escapeHtml(r.appointment_status || 'Permanent')}</td>
                    <td class="col-center">${App.formatDate(r.effectivity_date)}</td>
                    <td style="font-size:8pt;">${App.escapeHtml(r.remarks || '—')}</td>
                </tr>
            `).join('');
        }

        // Update Signatories
        document.getElementById('rep-sig-prep-name').textContent = settings.prepared_by || 'Personnel Staff';
        document.getElementById('rep-sig-prep-title').textContent = settings.prepared_by_title || 'Administrative Assistant II';

        document.getElementById('rep-sig-cert-name').textContent = settings.certified_correct || 'HRMO Head';
        document.getElementById('rep-sig-cert-title').textContent = settings.certified_correct_title || 'Administrative Officer V (HRMO)';

        document.getElementById('rep-sig-note-name').textContent = settings.noted_by || 'Schools Division Superintendent';
        document.getElementById('rep-sig-note-title').textContent = settings.noted_by_title || 'Schools Division Superintendent';

        document.getElementById('rep-timestamp').textContent = `Generated on: ${new Date().toLocaleString('en-US')} | Central C17 System`;
    }

    function generateFilteredReport(records) {
        App.switchTab('reports');
        reportData = records;
        renderReportPreview(records);
        App.showToast(`Loaded ${records.length} filtered records into official report preview.`, 'info');
    }

    async function printSingleSlip(recordId) {
        try {
            const res = await API.getRecord(recordId);
            if (!res.success || !res.data) throw new Error('Record not found.');

            const r = res.data;
            const settings = App.getSettings();

            const slipContainer = document.getElementById('print-slip-container');
            slipContainer.innerHTML = `
                <div class="appointment-slip">
                    <div class="print-header" style="border-bottom:1px solid #000; margin-bottom:15pt;">
                        <div class="republic">Republic of the Philippines</div>
                        <div class="agency">${App.escapeHtml(settings.agency_name || 'DEPARTMENT OF EDUCATION')}</div>
                        <div class="division">${App.escapeHtml(settings.division_name || 'SCHOOLS DIVISION OFFICE')}</div>
                        <div class="unit">${App.escapeHtml(settings.office_unit || 'Personnel Section / HRMO')}</div>
                        <div class="doc-title" style="font-size:12pt; margin-top:10pt;">REPORT ON APPOINTMENT ISSUED (C17)</div>
                        <div class="doc-subtitle">Official Appointment Verification Slip</div>
                    </div>

                    <div style="margin: 15pt 0;">
                        <div class="slip-row">
                            <div class="slip-label">Call-Up Number:</div>
                            <div class="slip-value" style="font-weight:bold; font-family:monospace; font-size:12pt;">${App.escapeHtml(r.call_up_number)}</div>
                        </div>
                        <div class="slip-row">
                            <div class="slip-label">Name of Appointee:</div>
                            <div class="slip-value" style="font-weight:bold; font-size:12pt;">${App.escapeHtml(r.appointee_name)}</div>
                        </div>
                        <div class="slip-row">
                            <div class="slip-label">Unique Item Number:</div>
                            <div class="slip-value" style="font-family:monospace;">${App.escapeHtml(r.unique_item_number)}</div>
                        </div>
                        <div class="slip-row">
                            <div class="slip-label">Position:</div>
                            <div class="slip-value" style="font-weight:bold;">${App.escapeHtml(r.position)}</div>
                        </div>
                        <div class="slip-row">
                            <div class="slip-label">School / Office:</div>
                            <div class="slip-value">${App.escapeHtml(r.school_office)}</div>
                        </div>
                        <div class="slip-row">
                            <div class="slip-label">Nature of Appointment:</div>
                            <div class="slip-value" style="font-weight:bold;">${App.escapeHtml(r.nature_of_appointment)}</div>
                        </div>
                        <div class="slip-row">
                            <div class="slip-label">Appointment Status:</div>
                            <div class="slip-value" style="font-weight:bold;">${App.escapeHtml(r.appointment_status || 'Permanent')}</div>
                        </div>
                        <div class="slip-row">
                            <div class="slip-label">Effectivity Date:</div>
                            <div class="slip-value" style="font-weight:bold;">${App.formatDate(r.effectivity_date)}</div>
                        </div>
                        <div class="slip-row">
                            <div class="slip-label">Remarks:</div>
                            <div class="slip-value">${App.escapeHtml(r.remarks || 'No remarks recorded.')}</div>
                        </div>
                    </div>

                    <div class="print-signatories" style="margin-top:40pt;">
                        <div class="sig-block" style="width:45%;">
                            <div class="sig-role">Prepared by:</div>
                            <div class="sig-name">${App.escapeHtml(settings.prepared_by || 'Personnel Staff')}</div>
                            <div class="sig-title">${App.escapeHtml(settings.prepared_by_title || 'Administrative Assistant II')}</div>
                        </div>
                        <div class="sig-block" style="width:45%;">
                            <div class="sig-role">Certified Correct:</div>
                            <div class="sig-name">${App.escapeHtml(settings.certified_correct || 'HRMO Head')}</div>
                            <div class="sig-title">${App.escapeHtml(settings.certified_correct_title || 'Administrative Officer V (HRMO)')}</div>
                        </div>
                    </div>

                    <div class="print-footer-info" style="margin-top:30pt;">
                        <div>System Record ID: ${r.id} | v${r.version}</div>
                        <div>Printed: ${new Date().toLocaleString('en-US')}</div>
                    </div>
                </div>
            `;

            document.body.classList.add('print-slip-mode');
            window.print();
        } catch (err) {
            App.showToast(`Could not print appointment slip: ${err.message}`, 'error');
        }
    }

    return {
        init,
        load,
        generateFilteredReport,
        printSingleSlip
    };
})();

window.addEventListener('DOMContentLoaded', () => {
    ReportsModule.init();
});
