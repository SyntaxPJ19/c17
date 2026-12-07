// C17 Records Module - Search, Filtering, Table Display, CRUD Actions
const RecordsModule = (() => {
    let currentRecords = [];
    let searchDebounceTimer = null;

    function init() {
        // Search Input
        const searchInput = document.getElementById('filter-search');
        if (searchInput) {
            searchInput.addEventListener('input', () => {
                clearTimeout(searchDebounceTimer);
                searchDebounceTimer = setTimeout(load, 200);
            });
        }

        // Period Dropdown
        const periodSelect = document.getElementById('filter-period');
        const customDateGroup = document.getElementById('filter-custom-date-group');
        if (periodSelect) {
            periodSelect.addEventListener('change', () => {
                if (customDateGroup) {
                    customDateGroup.style.display = periodSelect.value === 'custom' ? 'flex' : 'none';
                }
                load();
            });
        }

        // Date pickers
        document.getElementById('filter-date-from')?.addEventListener('change', load);
        document.getElementById('filter-date-to')?.addEventListener('change', load);

        // Filter dropdowns
        document.getElementById('filter-nature')?.addEventListener('change', load);
        document.getElementById('filter-status')?.addEventListener('change', load);
        document.getElementById('filter-school')?.addEventListener('change', load);
        document.getElementById('filter-position')?.addEventListener('change', load);

        // Reset Filters Button
        document.getElementById('btn-reset-filters')?.addEventListener('click', () => {
            if (searchInput) searchInput.value = '';
            if (periodSelect) periodSelect.value = 'all';
            if (customDateGroup) customDateGroup.style.display = 'none';
            document.getElementById('filter-date-from').value = '';
            document.getElementById('filter-date-to').value = '';
            document.getElementById('filter-nature').value = 'all';
            document.getElementById('filter-status').value = 'all';
            document.getElementById('filter-school').value = 'all';
            document.getElementById('filter-position').value = 'all';
            load();
        });

        // Refresh Button
        document.getElementById('btn-refresh-records')?.addEventListener('click', () => {
            load();
            App.showToast('Records refreshed from central database.', 'info');
        });

        // Export Buttons
        document.getElementById('btn-export-csv')?.addEventListener('click', () => exportData('csv'));
        document.getElementById('btn-export-json')?.addEventListener('click', () => exportData('json'));

        // Print Filtered Records
        document.getElementById('btn-print-records')?.addEventListener('click', () => {
            ReportsModule.generateFilteredReport(currentRecords);
        });
    }

    async function load() {
        const tbody = document.getElementById('records-table-body');
        const countIndicator = document.getElementById('records-count-indicator');
        if (tbody) {
            tbody.innerHTML = '<tr><td colspan="9" style="text-align:center; padding:30px; color:var(--text-muted);">Fetching records from central server...</td></tr>';
        }

        const params = {
            search: document.getElementById('filter-search')?.value.trim() || '',
            period: document.getElementById('filter-period')?.value || 'all',
            date_from: document.getElementById('filter-date-from')?.value || '',
            date_to: document.getElementById('filter-date-to')?.value || '',
            nature: document.getElementById('filter-nature')?.value || 'all',
            status: document.getElementById('filter-status')?.value || 'all',
            school: document.getElementById('filter-school')?.value || 'all',
            position: document.getElementById('filter-position')?.value || 'all'
        };

        try {
            const res = await API.getRecords(params);
            if (res.success && Array.isArray(res.data)) {
                currentRecords = res.data;
                updateSummary(currentRecords);
                renderTable(currentRecords);
                if (countIndicator) {
                    countIndicator.textContent = `Showing ${currentRecords.length} record${currentRecords.length === 1 ? '' : 's'}`;
                }
            }
        } catch (err) {
            console.error('Error fetching records:', err);
            updateSummary([]);
            if (tbody) {
                tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; padding:30px; color:var(--danger);">Error loading records: ${App.escapeHtml(err.message)}</td></tr>`;
            }
        }
    }

    function updateSummary(records) {
        records = records || [];
        const total = records.length;
        let committedCount = 0;
        let iusCount = 0;
        let pendingCount = 0;

        for (let i = 0; i < records.length; i++) {
            const r = records[i];
            const isIUs = Boolean(r.payroll && (r.payroll.is_ius_committed || r.payroll.payroll_pathway === 'IUs' || r.payroll.commitment_status === 'Committed to IUs'));
            const isCommitted = Boolean(r.payroll && (r.payroll.is_committed || r.payroll.commitment_status === 'Committed to Payroll'));

            if (isIUs) {
                iusCount++;
            } else if (isCommitted) {
                committedCount++;
            } else {
                pendingCount++;
            }
        }

        // Card 1: Total Records Found
        const elTotal = document.getElementById('records-summary-total-count');
        const elTotalSub = document.getElementById('records-summary-total-sub');
        if (elTotal) elTotal.textContent = total;
        if (elTotalSub) {
            elTotalSub.textContent = total === 1 ? '1 appointment record found' : `${total} appointment records found`;
        }

        // Card 2: Total Records Committed to Payroll
        const elCommitted = document.getElementById('records-summary-committed-count');
        const elCommittedSub = document.getElementById('records-summary-committed-sub');
        if (elCommitted) elCommitted.textContent = committedCount;
        if (elCommittedSub) {
            const pct = total > 0 ? Math.round((committedCount / total) * 100) : 0;
            elCommittedSub.textContent = `${pct}% of filtered records enrolled`;
        }

        // Card 3: Total Records Committed to IUs
        const elIus = document.getElementById('records-summary-ius-count');
        const elIusSub = document.getElementById('records-summary-ius-sub');
        if (elIus) elIus.textContent = iusCount;
        if (elIusSub) {
            const pctIus = total > 0 ? Math.round((iusCount / total) * 100) : 0;
            elIusSub.textContent = `${pctIus}% assigned to Independent Units`;
        }

        // Card 4: Total Records Not Yet Committed to Payroll
        const elPending = document.getElementById('records-summary-pending-count');
        const elPendingSub = document.getElementById('records-summary-pending-sub');
        const elPendingLabel = document.getElementById('records-summary-pending-label');
        const elPendingIcon = document.getElementById('records-summary-pending-icon');
        const cardPending = document.getElementById('card-records-summary-pending');

        if (elPending) elPending.textContent = pendingCount;

        if (pendingCount > 0) {
            // Visual Warning for pending action
            if (cardPending) {
                cardPending.style.borderLeft = '4px solid #ef4444';
                cardPending.style.background = '#fef2f2';
                cardPending.style.borderColor = '#fca5a5';
            }
            if (elPending) elPending.style.color = '#dc2626';
            if (elPendingLabel) elPendingLabel.style.color = '#991b1b';
            if (elPendingSub) {
                elPendingSub.style.color = '#991b1b';
                elPendingSub.textContent = `⚠️ Action required: ${pendingCount} record${pendingCount === 1 ? '' : 's'} uncommitted`;
            }
            if (elPendingIcon) elPendingIcon.textContent = '⚠️';
        } else {
            // Clear indication that all currently filtered records are committed
            if (cardPending) {
                cardPending.style.borderLeft = '4px solid #10b981';
                cardPending.style.background = '#f0fdf4';
                cardPending.style.borderColor = '#86efac';
            }
            if (elPending) elPending.style.color = '#15803d';
            if (elPendingLabel) elPendingLabel.style.color = '#166534';
            if (elPendingSub) {
                elPendingSub.style.color = '#15803d';
                elPendingSub.textContent = total > 0 ? '✓ All filtered records committed' : 'No pending records';
            }
            if (elPendingIcon) elPendingIcon.textContent = '✅';
        }
    }

    function renderTable(records) {
        const tbody = document.getElementById('records-table-body');
        if (!tbody) return;

        if (records.length === 0) {
            tbody.innerHTML = '<tr><td colspan="9" style="text-align:center; padding:40px; color:var(--text-muted);">No C17 appointment records match your criteria.</td></tr>';
            return;
        }

        tbody.innerHTML = records.map(r => {
            const isIUs = Boolean(r.payroll && (r.payroll.is_ius_committed || r.payroll.payroll_pathway === 'IUs' || r.payroll.commitment_status === 'Committed to IUs'));
            const isCommitted = Boolean(r.payroll && (r.payroll.is_committed || r.payroll.commitment_status === 'Committed to Payroll'));

            let btnClass = 'btn-view-details-pending';
            let btnTooltip = 'Not Yet Committed to Payroll - Click to view complete details';

            if (isIUs) {
                btnClass = 'btn-view-details-ius';
                btnTooltip = 'Committed to IUs - Click to view complete details';
            } else if (isCommitted) {
                btnClass = 'btn-view-details-committed';
                btnTooltip = 'Committed to Payroll - Click to view complete details';
            }

            return `
            <tr>
                <td style="font-weight:700; color:var(--primary); font-family:monospace; white-space:nowrap;">${App.escapeHtml(r.call_up_number)}</td>
                <td style="font-weight:700; color:#0f172a;">${App.escapeHtml(r.appointee_name)}</td>
                <td style="font-family:monospace; color:#334155;">${App.escapeHtml(r.unique_item_number)}</td>
                <td>${App.escapeHtml(r.school_office)}</td>
                <td><span class="badge ${App.getNatureBadgeClass(r.nature_of_appointment)}">${App.escapeHtml(r.nature_of_appointment)}</span></td>
                <td><span class="badge ${App.getStatusBadgeClass(r.appointment_status)}">${App.escapeHtml(r.appointment_status || 'Permanent')}</span></td>
                <td style="font-weight:600;">${App.escapeHtml(r.position)}</td>
                <td style="white-space:nowrap;">${App.formatDate(r.effectivity_date)}</td>
                <td style="white-space:nowrap; text-align:right;">
                    <div style="display:inline-flex; gap:4px; align-items:center; justify-content:flex-end;">
                        <button class="${btnClass}" onclick="RecordsModule.viewRecord('${r.id}')" title="${btnTooltip}">👁️ View Details</button>
                    </div>
                </td>
            </tr>
            `;
        }).join('');
    }

    function renderDocumentsSection(recordId, docs) {
        docs = docs || [];
        const isMaxReached = docs.length >= 3;

        let headerActions = '';
        if (isMaxReached) {
            headerActions = `<span class="badge" style="background:#fee2e2; color:#dc2626; border:1px solid #fca5a5; font-size:11px; padding:3px 8px; font-weight:700;">⚠️ Maximum of 3 PDF files reached (3/3)</span>`;
        } else {
            headerActions = `
                <div style="display:flex; align-items:center; gap:6px;">
                    <span style="font-size:11px; color:#64748b;">${docs.length} of 3 uploaded</span>
                    <button class="btn btn-outline btn-sm" onclick="DocumentModule.openUploadModal('${recordId}')" style="font-weight:600; color:var(--primary); border-color:var(--primary); padding:3px 10px; font-size:11px;" title="Attach PDF to this record">
                        📎 Upload PDF (${docs.length}/3)
                    </button>
                </div>
            `;
        }

        let docItemsHtml = '';
        if (docs.length === 0) {
            docItemsHtml = `
                <div style="text-align:center; padding:18px 12px; background:#f8fafc; border:1px dashed #cbd5e1; border-radius:6px;">
                    <div style="font-size:20px; margin-bottom:4px;">📎</div>
                    <div style="font-size:13px; font-weight:600; color:#475569;">No PDF documents attached yet</div>
                    <div style="font-size:11px; color:#94a3b8; margin-top:2px; margin-bottom:10px;">You can attach up to 3 PDF documents (Appointment, Assumption of Duty, Panunumpa, etc.)</div>
                    <button class="btn btn-primary btn-sm" onclick="DocumentModule.openUploadModal('${recordId}')" style="padding:4px 12px; font-size:12px;">
                        + Upload First PDF (1/3)
                    </button>
                </div>
            `;
        } else {
            docItemsHtml = `
                <div style="display:flex; flex-direction:column; gap:8px;">
                    ${docs.map(d => `
                        <div style="display:flex; justify-content:space-between; align-items:center; background:#f8fafc; border:1px solid #e2e8f0; border-radius:6px; padding:8px 12px;">
                            <div style="display:flex; align-items:center; gap:10px; min-width:0;">
                                <div style="width:28px; height:28px; border-radius:4px; background:#fee2e2; color:#dc2626; display:flex; align-items:center; justify-content:center; font-weight:800; font-size:11px; flex-shrink:0;">
                                    PDF
                                </div>
                                <div style="min-width:0;">
                                    <div style="font-weight:700; font-size:13px; color:#1e293b; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:280px;" title="${App.escapeHtml(d.original_file_name || d.document_name)}">
                                        ${App.escapeHtml(d.original_file_name || d.document_name)}
                                    </div>
                                    <div style="display:flex; align-items:center; gap:6px; font-size:11px; color:#64748b; margin-top:2px;">
                                        <span class="badge badge-info" style="font-size:10px; padding:1px 5px;">${App.escapeHtml(d.document_category)}</span>
                                        <span>${d.file_size_formatted || ''}</span>
                                        <span style="color:#0284c7;" title="${App.escapeHtml(d.onedrive_folder_path || '')}">☁️ OneDrive</span>
                                        <span>&bull; ${App.formatTimestamp(d.uploaded_at)}</span>
                                    </div>
                                </div>
                            </div>
                            <div style="display:flex; align-items:center; gap:6px; flex-shrink:0;">
                                <button class="btn btn-primary btn-sm" style="padding:4px 10px; font-size:11px; font-weight:600;" onclick="DocumentModule.viewDocument('${recordId}', '${d.id}')" title="View/Open attached PDF">
                                    👁️ View / Open
                                </button>
                                ${d.onedrive_document_link && d.onedrive_document_link.startsWith('http') ? `
                                    <a href="${App.escapeHtml(d.onedrive_document_link)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm" style="padding:4px 8px; font-size:11px;" title="Open in OneDrive / SharePoint Web">
                                        🔗 Cloud
                                    </a>
                                ` : ''}
                                <button class="btn btn-outline btn-sm" style="padding:4px 8px; font-size:11px; color:#ef4444; border-color:#fca5a5;" onclick="DocumentModule.confirmDeleteDocument('${recordId}', '${d.id}', '${App.escapeHtml(d.original_file_name)}')" title="Remove this document">
                                    🗑️
                                </button>
                            </div>
                        </div>
                    `).join('')}
                </div>
            `;
        }

        return `
            <div style="margin-bottom:16px; border:1px solid #e2e8f0; border-radius:6px; background:#fff; padding:12px 14px;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; border-bottom:1px solid #f1f5f9; padding-bottom:8px;">
                    <div style="font-weight:700; color:var(--primary); font-size:13px; display:flex; align-items:center; gap:8px;">
                        <span>📁 Attached Documents</span>
                        <span class="badge ${isMaxReached ? 'badge-warning' : 'badge-info'}" style="font-size:11px;">${docs.length} / 3 max</span>
                    </div>
                    <div>
                        ${headerActions}
                    </div>
                </div>
                ${docItemsHtml}
            </div>
        `;
    }

    async function viewRecord(id) {
        try {
            const res = await API.getRecord(id);
            if (!res.success || !res.data) throw new Error('Record not found.');

            const r = res.data;
            const content = document.getElementById('view-modal-content');
            if (!content) return;

            content.innerHTML = `
                <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:2px solid var(--accent-gold); padding-bottom:8px; margin-bottom:14px;">
                    <div>
                        <span style="font-size:18px; font-weight:800; color:var(--primary); font-family:monospace;">${App.escapeHtml(r.call_up_number)}</span>
                        <span class="badge ${App.getNatureBadgeClass(r.nature_of_appointment)}" style="margin-left:8px;">${App.escapeHtml(r.nature_of_appointment)}</span>
                        <span class="badge ${App.getStatusBadgeClass(r.appointment_status)}" style="margin-left:4px;">${App.escapeHtml(r.appointment_status || 'Permanent')}</span>
                    </div>
                    <span style="font-size:11px; color:var(--text-muted);">Version: <strong>v${r.version}</strong></span>
                </div>

                <div class="form-row" style="margin-bottom:14px;">
                    <div>
                        <div class="form-label">Proposed Appointee</div>
                        <div style="font-size:15px; font-weight:700; color:var(--primary);">${App.escapeHtml(r.appointee_name)}</div>
                    </div>
                    <div>
                        <div class="form-label">Sex at Birth</div>
                        <div style="font-size:14px; font-weight:600; color:#1e293b;">${r.sex_at_birth === 'Male' ? '♂️ Male' : '♀️ Female'}</div>
                    </div>
                    <div>
                        <div class="form-label">Position</div>
                        <div style="font-size:14px; font-weight:600;">${App.escapeHtml(r.position)}</div>
                    </div>
                    <div>
                        <div class="form-label">Position Category</div>
                        <div style="font-size:13px; font-weight:600; color:var(--primary);">${App.escapeHtml(r.position_category || 'Teaching')}</div>
                    </div>
                </div>

                <div class="form-row" style="margin-bottom:14px;">
                    <div>
                        <div class="form-label">Unique Item Number</div>
                        <div style="font-family:monospace; font-size:13px; font-weight:600;">${App.escapeHtml(r.unique_item_number)}</div>
                    </div>
                    <div>
                        <div class="form-label">School / Office Assignment</div>
                        <div style="font-size:13px;">${App.escapeHtml(r.school_office)}</div>
                    </div>
                </div>

                <div class="form-row" style="margin-bottom:14px;">
                    <div>
                        <div class="form-label">Effectivity Date</div>
                        <div style="font-size:14px; font-weight:600; color:var(--primary);">${App.formatDate(r.effectivity_date)}</div>
                    </div>
                    <div>
                        <div class="form-label">Nature of Appointment</div>
                        <div>${App.escapeHtml(r.nature_of_appointment)}</div>
                    </div>
                </div>

                <div style="margin-bottom:16px;">
                    <div class="form-label" style="font-weight:700; color:var(--primary); margin-bottom:4px;">Remarks &amp; Special Notes</div>
                    <div style="background:#f8fafc; padding:10px 14px; border-radius:4px; border:1px solid #e2e8f0; font-size:13px; min-height:48px; color:#1e293b; line-height:1.5;">
                        ${App.escapeHtml(r.remarks || 'No remarks recorded for this appointment.')}
                    </div>
                </div>

                <!-- Payroll & Integration Status Panel -->
                <div style="background:#f0f9ff; border:1px solid #bae6fd; border-radius:6px; padding:12px 14px; margin-bottom:16px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                        <div style="font-size:12px; font-weight:800; color:#0369a1; text-transform:uppercase; letter-spacing:0.5px;">
                            🏛️ Payroll &amp; RPSU Monitoring Status
                        </div>
                        <button class="btn btn-outline btn-sm" onclick="RpsuModule.openEditStatusModal('${r.id}')" style="background:#fff; color:#0369a1; border-color:#0284c7; font-weight:700; padding:2px 8px; font-size:11px;">
                            ✏️ Edit Status
                        </button>
                    </div>
                    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(200px, 1fr)); gap:10px; font-size:12px;">
                        <div>
                            <span style="color:#64748b; font-weight:600;">Status of Integration:</span>
                            <div style="margin-top:2px;">
                                ${r.payroll && (r.payroll.is_rpsu_integrated || (r.payroll.status_of_integration && r.payroll.status_of_integration.includes('Integrated')))
                                    ? `<span class="badge" style="background:#e0f2fe; color:#0369a1; border:1px solid #bae6fd; font-weight:700; font-size:11px; padding:3px 8px;">🏛️ Integrated in RPSU (${App.escapeHtml(r.payroll.rpsu_period_label || (r.payroll.rpsu_month + ' ' + r.payroll.rpsu_year))})</span>`
                                    : `<span class="badge" style="background:#f1f5f9; color:#475569; border:1px solid #cbd5e1; font-weight:600; font-size:11px; padding:3px 8px;">${App.escapeHtml(r.payroll?.status_of_integration || 'Not yet submitted')}</span>`
                                }
                            </div>
                        </div>
                        <div>
                            <span style="color:#64748b; font-weight:600;">Status of Salary:</span>
                            <div style="margin-top:2px;">
                                ${r.payroll && r.payroll.status_of_salary === 'Salary Released'
                                    ? `<span class="badge" style="background:#dcfce7; color:#15803d; border:1px solid #86efac; font-weight:700; font-size:11px; padding:3px 8px;">✓ Salary Released</span>`
                                    : `<span class="badge" style="background:#fef3c7; color:#b45309; border:1px solid #fde68a; font-weight:600; font-size:11px; padding:3px 8px;">${App.escapeHtml(r.payroll?.status_of_salary || 'Not yet submitted')}</span>`
                                }
                            </div>
                        </div>
                    </div>
                </div>

                <!-- Attached Documents Section (Max 3 PDFs) -->
                ${renderDocumentsSection(r.id, r.documents || [])}

                <div style="background:#f1f5f9; padding:10px; border-radius:4px; font-size:11px; color:var(--text-muted); display:flex; justify-content:space-between;">
                    <div>Created by <strong>${App.escapeHtml(r.created_by)}</strong> on ${App.formatTimestamp(r.created_at)}</div>
                    <div>Last updated by <strong>${App.escapeHtml(r.updated_by)}</strong> on ${App.formatTimestamp(r.updated_at)}</div>
                </div>
            `;

            // Setup modal footer buttons (Commit to Payroll & Commit to IUs)
            const footerContainer = document.querySelector('#modal-view-record .modal-footer');
            if (footerContainer) {
                const isIUs = Boolean(r.payroll && (r.payroll.is_ius_committed || r.payroll.payroll_pathway === 'IUs' || r.payroll.commitment_status === 'Committed to IUs'));
                const isCommitted = Boolean(r.payroll && (r.payroll.is_committed || r.payroll.commitment_status === 'Committed to Payroll'));
                const isRpsu = Boolean(r.payroll && (r.payroll.is_rpsu_integrated || (r.payroll.status_of_integration && r.payroll.status_of_integration.includes('Integrated'))));

                let leftActionsHtml = '';
                if (isIUs) {
                    leftActionsHtml = `
                        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                            <span class="badge" style="background:#e0f2fe; color:#0369a1; border:1px solid #7dd3fc; font-weight:700; padding:6px 12px; font-size:12px;">
                                🏫 Committed to IUs
                            </span>
                            <button class="btn btn-outline btn-sm" style="color:#0369a1; border-color:#0284c7; font-weight:600;" onclick="App.closeModal('modal-view-record'); App.switchTab('ius');">
                                View in For IUs Payroll →
                            </button>
                            <button class="btn btn-outline btn-sm" id="btn-switch-to-payroll" style="color:#15803d; border-color:#86efac; font-size:11px;" title="Transfer appointee back to regular For Payroll">
                                Switch to Regular Payroll
                            </button>
                        </div>
                    `;
                } else if (isRpsu) {
                    leftActionsHtml = `
                        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                            <span class="badge" style="background:#e0f2fe; color:#0369a1; border:1px solid #bae6fd; font-weight:700; padding:6px 12px; font-size:12px;">
                                🏛️ Integrated in RPSU (${App.escapeHtml(r.payroll.rpsu_period_label || '')})
                            </span>
                            <button class="btn btn-outline btn-sm" style="color:#0369a1; border-color:#0284c7;" onclick="App.closeModal('modal-view-record'); App.switchTab('rpsu');">
                                View in RPSU Integration →
                            </button>
                            <button class="btn btn-outline btn-sm" id="btn-view-commit-ius" style="color:#0369a1; border-color:#7dd3fc; font-size:11px;" title="Transfer appointee to Independent Units">
                                Transfer to IUs
                            </button>
                        </div>
                    `;
                } else if (isCommitted) {
                    leftActionsHtml = `
                        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                            <span class="badge" style="background:#dcfce7; color:#15803d; border:1px solid #86efac; font-weight:700; padding:6px 12px; font-size:12px;">
                                💼 Committed to Payroll (${App.escapeHtml(r.payroll.payroll_period_label || '')})
                            </span>
                            <button class="btn btn-outline btn-sm" style="color:var(--primary); border-color:var(--primary);" onclick="App.closeModal('modal-view-record'); App.switchTab('payroll'); PayrollModule.openForRecord('${r.id}');">
                                View in For Payroll →
                            </button>
                            <button class="btn btn-outline btn-sm" id="btn-view-commit-ius" style="color:#0369a1; border-color:#7dd3fc; font-weight:600; font-size:11px;" title="Switch appointee to Independent Units (IUs) Payroll">
                                🏫 Commit to IUs
                            </button>
                        </div>
                    `;
                } else {
                    // Not Yet Committed: Commit to Payroll followed immediately by Commit to IUs
                    leftActionsHtml = `
                        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                            <button class="btn btn-success" id="btn-view-commit-payroll" style="background:#16a34a; border-color:#15803d; color:#fff; font-weight:700; display:flex; align-items:center; gap:6px;">
                                💼 Commit to Payroll
                            </button>
                            <button class="btn" id="btn-view-commit-ius" style="background:#0284c7; border-color:#0369a1; color:#fff; font-weight:700; display:flex; align-items:center; gap:6px;">
                                🏫 Commit to IUs
                            </button>
                        </div>
                    `;
                }

                footerContainer.innerHTML = `
                    <div style="display:flex; justify-content:space-between; align-items:center; width:100%; flex-wrap:wrap; gap:10px;">
                        <div>
                            ${leftActionsHtml}
                        </div>
                        <div style="display:flex; gap:8px; align-items:center;">
                            <button class="btn btn-outline" data-modal-close onclick="App.closeModal('modal-view-record')">Close</button>
                            <button class="btn btn-primary" id="btn-view-edit">✏️ Edit Record</button>
                        </div>
                    </div>
                `;

                // Wire Commit to Payroll button
                const commitBtn = document.getElementById('btn-view-commit-payroll');
                if (commitBtn) {
                    commitBtn.onclick = async () => {
                        commitBtn.disabled = true;
                        commitBtn.textContent = 'Committing...';
                        try {
                            await PayrollModule.commitRecord(r.id);
                        } catch (e) {
                            commitBtn.disabled = false;
                            commitBtn.innerHTML = '💼 Commit to Payroll';
                        }
                    };
                }

                // Wire Commit to IUs button
                const commitIusBtn = document.getElementById('btn-view-commit-ius');
                if (commitIusBtn) {
                    commitIusBtn.onclick = () => {
                        openConfirmIUsModal(r);
                    };
                }

                // Wire Switch to Regular Payroll button
                const switchPayrollBtn = document.getElementById('btn-switch-to-payroll');
                if (switchPayrollBtn) {
                    switchPayrollBtn.onclick = async () => {
                        if (confirm(`Switch ${r.appointee_name} back to regular For Payroll monitoring?\n\nThis will remove them from For IUs Payroll and return them to the regular payroll monitoring workflow.`)) {
                            switchPayrollBtn.disabled = true;
                            switchPayrollBtn.textContent = 'Switching...';
                            try {
                                await PayrollModule.commitRecord(r.id);
                                if (typeof IUsModule !== 'undefined' && typeof IUsModule.load === 'function') {
                                    IUsModule.load();
                                } else if (window.IUsModule && typeof window.IUsModule.load === 'function') {
                                    window.IUsModule.load();
                                }
                            } catch (e) {
                                switchPayrollBtn.disabled = false;
                                switchPayrollBtn.textContent = 'Switch to Regular Payroll';
                            }
                        }
                    };
                }

                const editBtn = document.getElementById('btn-view-edit');
                if (editBtn) {
                    editBtn.onclick = () => {
                        App.closeModal('modal-view-record');
                        RecordFormModule.openEdit(r.id);
                    };
                }
            }

            App.openModal('modal-view-record');
        } catch (err) {
            App.showToast(err.message, 'error');
        }
    }

    function openConfirmIUsModal(r) {
        const infoEl = document.getElementById('confirm-ius-appointee-info');
        if (infoEl) {
            infoEl.innerHTML = `
                <div style="font-weight:700; font-size:14px; color:#0f172a; margin-bottom:4px;">${App.escapeHtml(r.appointee_name)}</div>
                <div style="font-size:12px; color:#475569; line-height:1.6;">
                    <div><strong>Call-Up:</strong> ${App.escapeHtml(r.call_up_number)} | <strong>Item:</strong> ${App.escapeHtml(r.unique_item_number)}</div>
                    <div><strong>Position:</strong> ${App.escapeHtml(r.position)}</div>
                    <div><strong>School / Station:</strong> ${App.escapeHtml(r.school_office)}</div>
                    <div><strong>Effectivity:</strong> ${App.formatDate(r.effectivity_date)}</div>
                </div>
            `;
        }

        const confirmBtn = document.getElementById('btn-confirm-commit-ius');
        if (confirmBtn) {
            confirmBtn.onclick = async () => {
                confirmBtn.disabled = true;
                confirmBtn.textContent = 'Committing...';
                try {
                    const res = await API.commitToIUs(r.id);
                    if (res.success && res.data) {
                        App.showToast(`✓ Committed ${res.data.appointee_name} to Independent Units (IUs) payroll!`, 'success');
                        App.closeModal('modal-confirm-ius');
                        load();
                        viewRecord(r.id);
                        if (typeof PayrollModule !== 'undefined' && typeof PayrollModule.load === 'function') {
                            PayrollModule.load();
                        }
                        if (typeof IUsModule !== 'undefined' && typeof IUsModule.load === 'function') {
                            IUsModule.load();
                        } else if (window.IUsModule && typeof window.IUsModule.load === 'function') {
                            window.IUsModule.load();
                        }
                    } else {
                        throw new Error(res.message || 'Could not commit to IUs.');
                    }
                } catch (err) {
                    App.showToast(err.message, 'error');
                } finally {
                    confirmBtn.disabled = false;
                    confirmBtn.textContent = 'Confirm Commit to IUs';
                }
            };
        }

        App.openModal('modal-confirm-ius');
    }

    async function confirmDelete(id, callUp, name) {
        if (!confirm(`Are you sure you want to permanently delete appointment record:\n\nCall-Up No: ${callUp}\nAppointee: ${name}\n\nThis action will be recorded in the audit log.`)) {
            return;
        }

        try {
            const res = await API.deleteRecord(id);
            if (res.success) {
                App.showToast(`Deleted C17 record ${callUp}.`, 'success');
                load();
                if (typeof DashboardModule !== 'undefined') DashboardModule.load();
            }
        } catch (err) {
            App.showToast(`Failed to delete record: ${err.message}`, 'error');
        }
    }

    function exportData(format) {
        const token = API.getToken();
        const exportUrl = `${API.getBaseUrl()}/api/records/export?format=${format}&token=${token}`;
        window.open(exportUrl, '_blank');
    }

    return {
        init,
        load,
        viewRecord,
        confirmDelete,
        openConfirmIUsModal,
        getCurrentRecords() { return currentRecords; }
    };
})();

window.addEventListener('DOMContentLoaded', () => {
    RecordsModule.init();
});
