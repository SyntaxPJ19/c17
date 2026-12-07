// C17 Settings & Local Network Configuration Module
const SettingsModule = (() => {
    function init() {
        // LAN Connection Test
        document.getElementById('btn-test-server')?.addEventListener('click', testLanConnection);
        document.getElementById('btn-save-server-url')?.addEventListener('click', saveServerUrl);

        // Save Reference Lists
        document.getElementById('btn-save-references')?.addEventListener('click', saveReferences);

        // Save System Settings
        document.getElementById('btn-save-settings')?.addEventListener('click', saveSettings);
        document.getElementById('btn-save-onedrive-settings')?.addEventListener('click', saveSettings);
        document.getElementById('btn-test-onedrive')?.addEventListener('click', testOneDriveSettings);
        document.getElementById('set-onedrive-mode')?.addEventListener('change', toggleOneDriveModeFields);

        // Backup Actions
        document.getElementById('btn-create-backup')?.addEventListener('click', createBackup);
        document.getElementById('dash-btn-backup')?.addEventListener('click', () => {
            App.switchTab('settings');
            createBackup();
        });
    }

    async function load() {
        const user = App.getCurrentUser();
        const isAdmin = user?.role === 'Administrator';

        // Load Network info
        const serverInput = document.getElementById('settings-server-url');
        if (serverInput) {
            serverInput.value = API.getBaseUrl();
        }

        // Disable admin-only tabs if encoder
        const adminSections = document.querySelectorAll('.admin-only-settings');
        adminSections.forEach(s => s.style.display = isAdmin ? 'block' : 'none');

        try {
            const [refRes, setRes, backupRes] = await Promise.all([
                API.getReferences(),
                API.getSettings(),
                isAdmin ? API.listBackups() : Promise.resolve({ success: true, data: [] })
            ]);

            if (refRes.success && refRes.data) {
                App.setReferences(refRes.data);
                populateReferenceEditors(refRes.data);
            }

            if (setRes.success && setRes.data) {
                App.setSettings(setRes.data);
                populateSettingsForm(setRes.data);
            }

            if (backupRes.success && Array.isArray(backupRes.data)) {
                renderBackupsList(backupRes.data);
            }
        } catch (err) {
            console.error('Error loading settings:', err);
            App.showToast('Could not load system settings.', 'error');
        }
    }

    function populateReferenceEditors(refs) {
        document.getElementById('settings-schools-list').value = (refs.schools_offices || []).join('\n');
        document.getElementById('settings-positions-list').value = (refs.positions || []).join('\n');
        document.getElementById('settings-natures-list').value = (refs.nature_of_appointments || []).join('\n');
        const statusEl = document.getElementById('settings-statuses-list');
        if (statusEl) {
            statusEl.value = (refs.appointment_statuses || ['Permanent', 'Substitute', 'Casual', 'Provisional']).join('\n');
        }
    }

    function populateSettingsForm(s) {
        document.getElementById('set-agency-name').value = s.agency_name || '';
        document.getElementById('set-division-name').value = s.division_name || '';
        document.getElementById('set-office-unit').value = s.office_unit || '';

        document.getElementById('set-prepared-by').value = s.prepared_by || '';
        document.getElementById('set-prepared-by-title').value = s.prepared_by_title || '';

        document.getElementById('set-certified-correct').value = s.certified_correct || '';
        document.getElementById('set-certified-correct-title').value = s.certified_correct_title || '';

        document.getElementById('set-noted-by').value = s.noted_by || '';
        document.getElementById('set-noted-by-title').value = s.noted_by_title || '';

        const lastBackupEl = document.getElementById('settings-last-backup');
        if (lastBackupEl) {
            lastBackupEl.textContent = s.last_backup_at ? App.formatTimestamp(s.last_backup_at) : 'No backups recorded yet';
        }

        // Populate OneDrive / SharePoint settings
        const modeEl = document.getElementById('set-onedrive-mode');
        if (modeEl) modeEl.value = s.onedrive_storage_mode || 'LocalSync';

        const pathEl = document.getElementById('set-onedrive-path');
        if (pathEl) pathEl.value = s.onedrive_local_sync_path || '';

        const baseFolderEl = document.getElementById('set-onedrive-base-folder');
        if (baseFolderEl) baseFolderEl.value = s.onedrive_base_folder || 'C17 Documents';

        const spUrlEl = document.getElementById('set-onedrive-sharepoint-url');
        if (spUrlEl) spUrlEl.value = s.onedrive_sharepoint_site_url || '';

        const tenantEl = document.getElementById('set-onedrive-tenant-id');
        if (tenantEl) tenantEl.value = s.onedrive_tenant_id || '';

        const clientEl = document.getElementById('set-onedrive-client-id');
        if (clientEl) clientEl.value = s.onedrive_client_id || '';

        const secretEl = document.getElementById('set-onedrive-client-secret');
        if (secretEl) secretEl.value = s.onedrive_client_secret || '';

        const driveEl = document.getElementById('set-onedrive-drive-id');
        if (driveEl) driveEl.value = s.onedrive_drive_id || '';

        const maxMbEl = document.getElementById('set-onedrive-max-size');
        if (maxMbEl) maxMbEl.value = s.max_pdf_size_mb || 25;

        toggleOneDriveModeFields();
    }

    function toggleOneDriveModeFields() {
        const mode = document.getElementById('set-onedrive-mode')?.value || 'LocalSync';
        const graphGroup = document.getElementById('group-onedrive-graph');
        const syncGroup = document.getElementById('group-onedrive-sync');
        if (graphGroup) graphGroup.style.display = mode === 'GraphApi' ? 'block' : 'none';
        if (syncGroup) syncGroup.style.display = mode === 'LocalSync' ? 'block' : 'none';
    }

    async function testLanConnection() {
        const input = document.getElementById('settings-server-url');
        const resultBox = document.getElementById('server-test-result');
        const url = (input.value || '').trim();

        if (!url) {
            resultBox.innerHTML = '<span style="color:var(--danger);">Please enter a valid server address.</span>';
            resultBox.style.display = 'block';
            return;
        }

        resultBox.innerHTML = '<span style="color:var(--secondary);">Pinging C17 Central Server...</span>';
        resultBox.style.display = 'block';

        const startTime = Date.now();
        try {
            const data = await API.testConnection(url);
            const latency = Date.now() - startTime;

            if (data.success && data.data?.status === 'online') {
                const info = data.data;
                const ips = info.local_ips || [];
                resultBox.innerHTML = `
                    <div style="color:var(--success); font-weight:700;">
                        ● Connected to C17 Central Server (${latency}ms latency)
                    </div>
                    <div style="font-size:11px; color:var(--text-muted); margin-top:2px;">
                        App: ${App.escapeHtml(info.app_name)} | Host IPs: ${ips.join(', ')} | Port: ${info.port} | Records: ${info.total_records}
                    </div>
                `;
            } else {
                resultBox.innerHTML = `<span style="color:var(--danger);">Server responded but returned unexpected payload.</span>`;
            }
        } catch (err) {
            resultBox.innerHTML = `
                <div style="color:var(--danger); font-weight:700;">
                    ● Connection Failed (${Date.now() - startTime}ms)
                </div>
                <div style="font-size:11px; color:var(--text-muted); margin-top:2px;">
                    ${App.escapeHtml(err.message)}
                </div>
                <div style="font-size:11px; color:#475569; margin-top:4px;">
                    Troubleshooting tips:<br>
                    1. Ensure Computer 1 (Server) is running C17.exe in Host mode.<br>
                    2. Check that both computers are on the same local network / WiFi.<br>
                    3. Verify Windows Firewall on Computer 1 allows port ${url.includes(':') ? url.split(':').pop().replace('/', '') : '7170'}.
                </div>
            `;
        }
    }

    function saveServerUrl() {
        const input = document.getElementById('settings-server-url');
        const url = (input.value || '').trim();
        if (!url) return;

        API.setBaseUrl(url);
        App.showToast(`Saved server address: ${API.getBaseUrl()}`, 'success');
        App.checkServerConnection();
    }

    async function saveReferences() {
        const schools = document.getElementById('settings-schools-list').value
            .split('\n')
            .map(s => s.trim())
            .filter(Boolean);

        const positions = document.getElementById('settings-positions-list').value
            .split('\n')
            .map(s => s.trim())
            .filter(Boolean);

        const natures = document.getElementById('settings-natures-list').value
            .split('\n')
            .map(s => s.trim())
            .filter(Boolean);

        const statuses = document.getElementById('settings-statuses-list')?.value
            .split('\n')
            .map(s => s.trim())
            .filter(Boolean) || ['Permanent', 'Substitute', 'Casual', 'Provisional'];

        try {
            const res = await API.updateReferences({
                schools_offices: schools,
                positions: positions,
                nature_of_appointments: natures,
                appointment_statuses: statuses
            });

            if (res.success) {
                App.setReferences(res.data);
                App.showToast('Reference dropdown lists updated successfully.', 'success');
            }
        } catch (err) {
            App.showToast(`Error saving reference data: ${err.message}`, 'error');
        }
    }

    async function saveSettings() {
        const settings = {
            agency_name: document.getElementById('set-agency-name')?.value?.trim() || '',
            division_name: document.getElementById('set-division-name')?.value?.trim() || '',
            office_unit: document.getElementById('set-office-unit')?.value?.trim() || '',
            prepared_by: document.getElementById('set-prepared-by')?.value?.trim() || '',
            prepared_by_title: document.getElementById('set-prepared-by-title')?.value?.trim() || '',
            certified_correct: document.getElementById('set-certified-correct')?.value?.trim() || '',
            certified_correct_title: document.getElementById('set-certified-correct-title')?.value?.trim() || '',
            noted_by: document.getElementById('set-noted-by')?.value?.trim() || '',
            noted_by_title: document.getElementById('set-noted-by-title')?.value?.trim() || '',

            // OneDrive / SharePoint Configuration
            onedrive_storage_mode: document.getElementById('set-onedrive-mode')?.value || 'LocalSync',
            onedrive_base_folder: document.getElementById('set-onedrive-base-folder')?.value?.trim() || 'C17 Documents',
            onedrive_local_sync_path: document.getElementById('set-onedrive-path')?.value?.trim() || '',
            onedrive_sharepoint_site_url: document.getElementById('set-onedrive-sharepoint-url')?.value?.trim() || '',
            onedrive_tenant_id: document.getElementById('set-onedrive-tenant-id')?.value?.trim() || '',
            onedrive_client_id: document.getElementById('set-onedrive-client-id')?.value?.trim() || '',
            onedrive_client_secret: document.getElementById('set-onedrive-client-secret')?.value?.trim() || '',
            onedrive_drive_id: document.getElementById('set-onedrive-drive-id')?.value?.trim() || '',
            max_pdf_size_mb: parseInt(document.getElementById('set-onedrive-max-size')?.value || '25', 10)
        };

        try {
            const res = await API.updateSettings(settings);
            if (res.success) {
                App.setSettings(res.data);
                App.showToast('System headings and OneDrive storage settings saved.', 'success');
            }
        } catch (err) {
            App.showToast(`Error saving settings: ${err.message}`, 'error');
        }
    }

    async function testOneDriveSettings() {
        const resultBox = document.getElementById('onedrive-test-result');
        const btnTest = document.getElementById('btn-test-onedrive');
        if (resultBox) {
            resultBox.innerHTML = '<span style="color:var(--secondary);">Testing OneDrive / SharePoint connection...</span>';
            resultBox.style.display = 'block';
        }
        if (btnTest) btnTest.disabled = true;

        const payload = {
            onedrive_storage_mode: document.getElementById('set-onedrive-mode')?.value || 'LocalSync',
            onedrive_base_folder: document.getElementById('set-onedrive-base-folder')?.value?.trim() || 'C17 Documents',
            onedrive_local_sync_path: document.getElementById('set-onedrive-path')?.value?.trim() || '',
            onedrive_sharepoint_site_url: document.getElementById('set-onedrive-sharepoint-url')?.value?.trim() || '',
            onedrive_tenant_id: document.getElementById('set-onedrive-tenant-id')?.value?.trim() || '',
            onedrive_client_id: document.getElementById('set-onedrive-client-id')?.value?.trim() || '',
            onedrive_client_secret: document.getElementById('set-onedrive-client-secret')?.value?.trim() || '',
            onedrive_drive_id: document.getElementById('set-onedrive-drive-id')?.value?.trim() || ''
        };

        try {
            const res = await API.testOneDrive(payload);
            if (res.success && res.data?.success) {
                resultBox.innerHTML = `<div style="color:var(--success); font-weight:700;">● ${App.escapeHtml(res.data.message)}</div>`;
            } else {
                resultBox.innerHTML = `<div style="color:var(--danger); font-weight:600;">⚠️ ${App.escapeHtml(res.data?.message || res.message || 'Connection test failed.')}</div>`;
            }
        } catch (err) {
            resultBox.innerHTML = `<div style="color:var(--danger); font-weight:600;">⚠️ ${App.escapeHtml(err.message)}</div>`;
        } finally {
            if (btnTest) btnTest.disabled = false;
        }
    }

    async function createBackup() {
        const btn = document.getElementById('btn-create-backup');
        if (btn) btn.disabled = true;

        try {
            const res = await API.createBackup();
            if (res.success) {
                App.showToast(`Backup created: ${res.data?.filename}`, 'success');
                load();
            }
        } catch (err) {
            App.showToast(`Failed to create backup: ${err.message}`, 'error');
        } finally {
            if (btn) btn.disabled = false;
        }
    }

    function renderBackupsList(backups) {
        const tbody = document.getElementById('backups-table-body');
        if (!tbody) return;

        if (backups.length === 0) {
            tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; padding:15px; color:var(--text-muted);">No backups found. Click "Create Database Backup Now" above.</td></tr>';
            return;
        }

        tbody.innerHTML = backups.map(b => {
            const sizeKb = Math.round((b.size_bytes || 0) / 1024);
            return `
                <tr>
                    <td style="font-weight:700; font-family:monospace; color:var(--primary);">${App.escapeHtml(b.filename)}</td>
                    <td style="font-size:11px;">${b.created_at}</td>
                    <td style="font-size:11px; color:var(--text-muted);">${sizeKb} KB</td>
                    <td style="text-align:right;">
                        <button class="btn btn-outline btn-sm" onclick="SettingsModule.confirmRestore('${App.escapeHtml(b.filename)}')">♻️ Restore</button>
                    </td>
                </tr>
            `;
        }).join('');
    }

    async function confirmRestore(filename) {
        if (!confirm(`⚠️ RESTORE DATABASE WARNING\n\nAre you sure you want to restore database snapshot:\n${filename}\n\nRestoring will replace the active appointment records with this snapshot.\nA safety snapshot of the current state will be created automatically before restoring.`)) {
            return;
        }

        try {
            const res = await API.restoreBackup(filename);
            if (res.success) {
                App.showToast('Database snapshot restored successfully.', 'success');
                RecordsModule.load();
                DashboardModule.load();
                load();
            }
        } catch (err) {
            App.showToast(`Failed to restore backup: ${err.message}`, 'error');
        }
    }

    return {
        init,
        load,
        confirmRestore
    };
})();

window.addEventListener('DOMContentLoaded', () => {
    SettingsModule.init();
});
