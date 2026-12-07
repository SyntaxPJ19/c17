// C17 Audit Log Module
const AuditModule = (() => {
    let allLogs = [];

    function init() {
        document.getElementById('audit-filter-action')?.addEventListener('change', renderFilteredLogs);
        document.getElementById('audit-search')?.addEventListener('input', renderFilteredLogs);
        document.getElementById('btn-refresh-audit')?.addEventListener('click', load);
    }

    async function load() {
        const tbody = document.getElementById('audit-table-body');
        if (tbody) {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:30px; color:var(--text-muted);">Loading audit trails from central database...</td></tr>';
        }

        try {
            const res = await API.getAuditLogs(300);
            if (res.success && Array.isArray(res.data)) {
                allLogs = res.data;
                renderFilteredLogs();
            }
        } catch (err) {
            console.error('Error loading audit logs:', err);
            if (tbody) {
                tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:20px; color:var(--danger);">${App.escapeHtml(err.message)}</td></tr>`;
            }
        }
    }

    function renderFilteredLogs() {
        const actionFilter = document.getElementById('audit-filter-action')?.value || 'all';
        const search = (document.getElementById('audit-search')?.value || '').toLowerCase().trim();

        const filtered = allLogs.filter(log => {
            if (actionFilter !== 'all' && log.action !== actionFilter) return false;
            if (search) {
                const combo = `${log.username} ${log.action} ${log.record_affected} ${log.details}`.toLowerCase();
                if (!combo.includes(search)) return false;
            }
            return true;
        });

        const tbody = document.getElementById('audit-table-body');
        if (!tbody) return;

        if (filtered.length === 0) {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:30px; color:var(--text-muted);">No audit log entries match your criteria.</td></tr>';
            return;
        }

        tbody.innerHTML = filtered.map(log => {
            let actionBadge = `<span class="badge" style="background:#f1f5f9; color:#334155;">${App.escapeHtml(log.action)}</span>`;
            if (log.action === 'CREATE') actionBadge = '<span class="badge" style="background:#dcfce7; color:#15803d;">CREATE</span>';
            else if (log.action === 'UPDATE') actionBadge = '<span class="badge" style="background:#dbeafe; color:#1e40af;">UPDATE</span>';
            else if (log.action === 'DELETE') actionBadge = '<span class="badge" style="background:#fee2e2; color:#b91c1c;">DELETE</span>';
            else if (log.action.includes('BACKUP')) actionBadge = '<span class="badge" style="background:#fef3c7; color:#b45309;">BACKUP</span>';
            else if (log.action === 'LOGIN') actionBadge = '<span class="badge" style="background:#e0e7ff; color:#4338ca;">LOGIN</span>';

            const hasDiff = Boolean(log.previous_value || log.new_value);

            return `
                <tr>
                    <td style="white-space:nowrap; font-size:11px; color:var(--secondary);">${App.formatTimestamp(log.timestamp)}</td>
                    <td style="font-weight:700;">👤 ${App.escapeHtml(log.username)}</td>
                    <td>${actionBadge}</td>
                    <td style="font-weight:600; color:var(--primary); font-family:monospace;">${App.escapeHtml(log.record_affected || '—')}</td>
                    <td style="color:var(--text-main); font-size:12px;">${App.escapeHtml(log.details)}</td>
                    <td style="text-align:right;">
                        ${hasDiff ? `<button class="btn btn-outline btn-sm" onclick="AuditModule.viewDiff('${log.id}')" title="Inspect record before/after snapshot">🔍 Diff</button>` : '—'}
                    </td>
                </tr>
            `;
        }).join('');
    }

    function viewDiff(logId) {
        const log = allLogs.find(l => l.id === logId);
        if (!log) return;

        const container = document.getElementById('audit-diff-content');
        if (!container) return;

        let prevObj = null;
        let newObj = null;

        try { if (log.previous_value) prevObj = JSON.parse(log.previous_value); } catch { }
        try { if (log.new_value) newObj = JSON.parse(log.new_value); } catch { }

        let html = `
            <div style="margin-bottom:12px; padding:8px 12px; background:#f8fafc; border-radius:4px; border:1px solid #e2e8f0;">
                <div><strong>Action:</strong> ${App.escapeHtml(log.action)} | <strong>User:</strong> ${App.escapeHtml(log.username)}</div>
                <div style="font-size:11px; color:var(--text-muted); margin-top:2px;">${App.formatTimestamp(log.timestamp)} — Record: ${App.escapeHtml(log.record_affected)}</div>
                <div style="margin-top:4px;">${App.escapeHtml(log.details)}</div>
            </div>
        `;

        if (prevObj && newObj) {
            // Field-by-field diff
            const allKeys = Array.from(new Set([...Object.keys(prevObj), ...Object.keys(newObj)]));
            html += `
                <table class="data-table" style="font-size:11px;">
                    <thead>
                        <tr>
                            <th style="width:25%;">Field</th>
                            <th style="width:37%; background:#fee2e2; color:#991b1b;">Previous Value</th>
                            <th style="width:38%; background:#dcfce7; color:#166534;">New Value</th>
                        </tr>
                    </thead>
                    <tbody>
            `;
            allKeys.forEach(k => {
                if (k === 'updated_at' || k === 'updated_by') return;
                const v1 = prevObj[k];
                const v2 = newObj[k];
                const changed = JSON.stringify(v1) !== JSON.stringify(v2);

                html += `
                    <tr style="${changed ? 'background:#fefce8; font-weight:600;' : ''}">
                        <td style="color:var(--secondary); text-transform:uppercase; font-size:10px;">${App.escapeHtml(k)}</td>
                        <td style="color:#991b1b;">${App.escapeHtml(v1 !== undefined ? String(v1) : '—')}</td>
                        <td style="color:#166534;">${App.escapeHtml(v2 !== undefined ? String(v2) : '—')}</td>
                    </tr>
                `;
            });
            html += '</tbody></table>';
        } else if (newObj) {
            html += `
                <div style="font-size:12px; font-weight:700; color:#166534; margin-bottom:4px;">Created Record Data:</div>
                <pre style="background:#f1f5f9; padding:10px; border-radius:4px; font-size:11px; overflow-x:auto;">${App.escapeHtml(JSON.stringify(newObj, null, 2))}</pre>
            `;
        } else if (prevObj) {
            html += `
                <div style="font-size:12px; font-weight:700; color:#991b1b; margin-bottom:4px;">Deleted Record Data:</div>
                <pre style="background:#f1f5f9; padding:10px; border-radius:4px; font-size:11px; overflow-x:auto;">${App.escapeHtml(JSON.stringify(prevObj, null, 2))}</pre>
            `;
        } else {
            html += '<div style="color:var(--text-muted); padding:10px;">No snapshot data recorded for this entry.</div>';
        }

        container.innerHTML = html;
        App.openModal('modal-audit-diff');
    }

    return {
        init,
        load,
        viewDiff
    };
})();

window.addEventListener('DOMContentLoaded', () => {
    AuditModule.init();
});
