// Main Application Controller & Utilities
const App = (() => {
    let currentUser = null;
    let references = { schools_offices: [], positions: [], nature_of_appointments: [] };
    let settings = {};
    let pingInterval = null;

    // UI Navigation
    function initNavigation() {
        const navItems = document.querySelectorAll('.nav-item');
        navItems.forEach(item => {
            item.addEventListener('click', () => {
                const targetTab = item.getAttribute('data-tab');
                switchTab(targetTab);
            });
        });
    }

    function switchTab(tabId) {
        // Enforce role-based access
        if (tabId === 'users' && currentUser?.role !== 'Administrator') {
            showToast('Access denied: Administrator permissions required.', 'error');
            return;
        }

        document.querySelectorAll('.nav-item').forEach(item => {
            item.classList.toggle('active', item.getAttribute('data-tab') === tabId);
        });

        document.querySelectorAll('.tab-pane').forEach(pane => {
            pane.classList.toggle('active', pane.id === `tab-${tabId}`);
        });

        // Trigger tab-specific refresh
        if (tabId === 'dashboard' && typeof DashboardModule !== 'undefined') DashboardModule.load();
        else if (tabId === 'records' && typeof RecordsModule !== 'undefined') RecordsModule.load();
        else if (tabId === 'payroll' && typeof PayrollModule !== 'undefined') PayrollModule.load();
        else if (tabId === 'rpsu') {
            if (typeof RpsuModule !== 'undefined' && typeof RpsuModule.load === 'function') RpsuModule.load();
            else if (window.RpsuModule && typeof window.RpsuModule.load === 'function') window.RpsuModule.load();
        }
        else if (tabId === 'ius') {
            if (typeof IUsModule !== 'undefined' && typeof IUsModule.load === 'function') IUsModule.load();
            else if (window.IUsModule && typeof window.IUsModule.load === 'function') window.IUsModule.load();
        }
        else if (tabId === 'reports' && typeof ReportsModule !== 'undefined') ReportsModule.load();
        else if (tabId === 'audit' && typeof AuditModule !== 'undefined') AuditModule.load();
        else if (tabId === 'users' && typeof UsersModule !== 'undefined') UsersModule.load();
        else if (tabId === 'settings' && typeof SettingsModule !== 'undefined') SettingsModule.load();
    }

    // Modal Helpers
    function openModal(modalId) {
        const el = document.getElementById(modalId);
        if (el) el.classList.add('active');
    }

    function closeModal(modalId) {
        const el = document.getElementById(modalId);
        if (el) el.classList.remove('active');
    }

    function initModals() {
        document.querySelectorAll('.modal-overlay').forEach(overlay => {
            overlay.addEventListener('click', (e) => {
                if (e.target === overlay) {
                    overlay.classList.remove('active');
                }
            });
        });

        document.querySelectorAll('.modal-close, [data-modal-close]').forEach(btn => {
            btn.addEventListener('click', () => {
                const modal = btn.closest('.modal-overlay');
                if (modal) modal.classList.remove('active');
            });
        });
    }

    // Toast Notifications
    function showToast(message, type = 'info') {
        const container = document.getElementById('toast-container');
        if (!container) return;

        const toast = document.createElement('div');
        toast.className = `toast toast-${type}`;

        let icon = 'ℹ️';
        if (type === 'success') icon = '✅';
        else if (type === 'error') icon = '❌';
        else if (type === 'warning') icon = '⚠️';

        toast.innerHTML = `<span>${icon}</span><div style="flex:1;">${escapeHtml(message)}</div>`;
        container.appendChild(toast);

        setTimeout(() => {
            toast.style.opacity = '0';
            toast.style.transform = 'translateY(10px)';
            toast.style.transition = 'all 0.3s ease';
            setTimeout(() => toast.remove(), 300);
        }, 4000);
    }

    // Network Status Monitor
    async function checkServerConnection() {
        const indicator = document.getElementById('net-status-pill');
        const textEl = document.getElementById('net-status-text');
        const dotEl = document.getElementById('net-status-dot');

        try {
            const res = await API.checkStatus();
            if (res.success && res.data?.status === 'online') {
                dotEl.className = 'status-dot online';
                const hostIps = res.data.local_ips || [];
                const ipDisplay = hostIps.length > 0 ? hostIps[0] : 'localhost';
                textEl.textContent = `Connected: ${ipDisplay}:${res.data.port}`;
                indicator.title = `C17 Central Database Connected\nIP: ${hostIps.join(', ')}\nTotal records: ${res.data.total_records}`;
                return true;
            }
        } catch {
            dotEl.className = 'status-dot offline';
            textEl.textContent = 'Server Unavailable';
            indicator.title = 'Cannot connect to C17 Central Server. Check LAN connection or verify server IP.';
            return false;
        }
        return false;
    }

    function startConnectionMonitor() {
        checkServerConnection();
        if (pingInterval) clearInterval(pingInterval);
        pingInterval = setInterval(checkServerConnection, 8000);
    }

    // Formatters
    function formatDate(dateStr) {
        if (!dateStr) return '—';
        try {
            const parts = dateStr.split('-');
            if (parts.length === 3) {
                const year = parseInt(parts[0], 10);
                const month = parseInt(parts[1], 10) - 1;
                const day = parseInt(parts[2], 10);
                const d = new Date(year, month, day);
                return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
            }
            return dateStr;
        } catch {
            return dateStr;
        }
    }

    function formatTimestamp(isoStr) {
        if (!isoStr) return '—';
        try {
            const d = new Date(isoStr);
            return d.toLocaleString('en-US', {
                year: 'numeric',
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
            });
        } catch {
            return isoStr;
        }
    }

    function escapeHtml(str) {
        if (str === null || str === undefined) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function getNatureBadgeClass(nature) {
        if (!nature) return 'badge-other';
        const n = String(nature).toLowerCase();
        if (n.includes('original')) return 'badge-original';
        if (n.includes('promotion')) return 'badge-promotion';
        if (n.includes('reappointment')) return 'badge-reappointment';
        if (n.includes('transfer')) return 'badge-transfer';
        if (n.includes('reclassification')) return 'badge-reclassification';
        if (n.includes('renewal')) return 'badge-renewal';
        if (n.includes('demotion')) return 'badge-demotion';
        return 'badge-other';
    }

    function getStatusBadgeClass(status) {
        if (!status) return 'badge-other';
        const s = String(status).toLowerCase();
        if (s.includes('permanent')) return 'badge-permanent';
        if (s.includes('substitute')) return 'badge-substitute';
        if (s.includes('casual')) return 'badge-casual';
        if (s.includes('provisional')) return 'badge-provisional';
        return 'badge-other';
    }

    // User Session Setup
    async function checkAuthAndInit() {
        const token = API.getToken();
        const loginOverlay = document.getElementById('login-overlay');

        if (!token) {
            loginOverlay.style.display = 'flex';
            return;
        }

        try {
            const meRes = await API.getMe();
            if (meRes.success && meRes.data) {
                currentUser = meRes.data;
                loginOverlay.style.display = 'none';
                updateUserUI();
                await loadGlobalData();
                startConnectionMonitor();
                switchTab('dashboard');
            } else {
                loginOverlay.style.display = 'flex';
            }
        } catch (err) {
            console.warn('Auth verification failed:', err);
            loginOverlay.style.display = 'flex';
        }
    }

    function updateUserUI() {
        if (!currentUser) return;
        const nameEl = document.getElementById('current-user-name');
        const roleEl = document.getElementById('current-user-role');
        const userNavTab = document.querySelector('[data-tab="users"]');

        if (nameEl) nameEl.textContent = currentUser.full_name || currentUser.username;
        if (roleEl) {
            roleEl.textContent = currentUser.role;
            roleEl.className = `user-role-tag ${currentUser.role === 'Administrator' ? 'admin' : ''}`;
        }

        // Hide user management tab for non-admins
        if (userNavTab) {
            userNavTab.style.display = currentUser.role === 'Administrator' ? 'flex' : 'none';
        }
    }

    async function loadGlobalData() {
        try {
            const [refRes, setRes] = await Promise.all([
                API.getReferences(),
                API.getSettings()
            ]);
            if (refRes.success) references = refRes.data;
            if (setRes.success) settings = setRes.data;

            // Populate datalists and select dropdowns across the app
            populateReferenceDropdowns();
        } catch (err) {
            console.error('Error loading references:', err);
        }
    }

    function populateReferenceDropdowns() {
        // Datalist for Schools
        const schoolList = document.getElementById('school-datalist');
        if (schoolList) {
            schoolList.innerHTML = references.schools_offices.map(s => `<option value="${escapeHtml(s)}">`).join('');
        }

        // Datalist for Positions
        const posList = document.getElementById('position-datalist');
        if (posList) {
            posList.innerHTML = references.positions.map(p => `<option value="${escapeHtml(p)}">`).join('');
        }

        // Dropdown for Nature of Appointment
        const natureSelects = document.querySelectorAll('.nature-select-input');
        natureSelects.forEach(sel => {
            const currentVal = sel.value;
            const hasAll = sel.querySelector('option[value="all"]');
            let opts = hasAll ? '<option value="all">All Natures of Appointment</option>' : '<option value="">-- Select Nature of Appointment --</option>';
            references.nature_of_appointments.forEach(n => {
                opts += `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`;
            });
            sel.innerHTML = opts;
            if (currentVal) sel.value = currentVal;
        });

        // Dropdown for Appointment Status
        const statusSelects = document.querySelectorAll('.status-select-input');
        statusSelects.forEach(sel => {
            const currentVal = sel.value;
            const hasAll = sel.querySelector('option[value="all"]');
            let opts = hasAll ? '<option value="all">All Appointment Statuses</option>' : '<option value="">-- Select Status --</option>';
            const list = references.appointment_statuses && references.appointment_statuses.length > 0 
                ? references.appointment_statuses 
                : ['Permanent', 'Substitute', 'Casual', 'Provisional'];
            list.forEach(st => {
                opts += `<option value="${escapeHtml(st)}">${escapeHtml(st)}</option>`;
            });
            sel.innerHTML = opts;
            if (currentVal) sel.value = currentVal;
        });

        // Filter dropdown for Schools in Records and Dashboard
        const filterSchools = document.querySelectorAll('.school-select-input, #filter-school');
        filterSchools.forEach(filterSchool => {
            let opts = '<option value="all">All Schools / Offices</option>';
            references.schools_offices.forEach(s => {
                opts += `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`;
            });
            const curVal = filterSchool.value;
            filterSchool.innerHTML = opts;
            if (curVal) filterSchool.value = curVal;
        });

        // Filter dropdown for Positions in Records and Dashboard
        const filterPositions = document.querySelectorAll('.position-select-input, #filter-position');
        filterPositions.forEach(filterPos => {
            let opts = '<option value="all">All Positions</option>';
            references.positions.forEach(p => {
                opts += `<option value="${escapeHtml(p)}">${escapeHtml(p)}</option>`;
            });
            const curVal = filterPos.value;
            filterPos.innerHTML = opts;
            if (curVal) filterPos.value = curVal;
        });
    }

    // Login Form Handler
    function initLogin() {
        const form = document.getElementById('login-form');
        const loginError = document.getElementById('login-error');

        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            const username = document.getElementById('login-username').value.trim();
            const password = document.getElementById('login-password').value;

            loginError.style.display = 'none';
            const btn = document.getElementById('btn-login-submit');
            btn.disabled = true;
            btn.textContent = 'Authenticating...';

            try {
                const res = await API.login(username, password);
                if (res.success) {
                    document.getElementById('login-overlay').style.display = 'none';
                    currentUser = res.data.user;
                    updateUserUI();
                    await loadGlobalData();
                    startConnectionMonitor();
                    switchTab('dashboard');
                    showToast(`Welcome, ${currentUser.full_name || currentUser.username}!`, 'success');
                }
            } catch (err) {
                loginError.textContent = err.message || 'Login failed. Please verify credentials.';
                loginError.style.display = 'block';
            } finally {
                btn.disabled = false;
                btn.textContent = 'Sign In to C17';
            }
        });

        // Quick login fill buttons for testing/demo
        document.querySelectorAll('.demo-login-fill').forEach(btn => {
            btn.addEventListener('click', () => {
                const u = btn.getAttribute('data-user');
                const p = btn.getAttribute('data-pass');
                document.getElementById('login-username').value = u;
                document.getElementById('login-password').value = p;
            });
        });

        // Logout
        document.getElementById('btn-logout').addEventListener('click', async () => {
            if (confirm('Are you sure you want to sign out of C17?')) {
                await API.logout();
                window.location.reload();
            }
        });
    }

    return {
        init() {
            initNavigation();
            initModals();
            initLogin();
            checkAuthAndInit();
        },
        getCurrentUser() { return currentUser; },
        getReferences() { return references; },
        getSettings() { return settings; },
        setReferences(r) { references = r; populateReferenceDropdowns(); },
        setSettings(s) { settings = s; },
        switchTab,
        openModal,
        closeModal,
        showToast,
        checkServerConnection,
        formatDate,
        formatTimestamp,
        escapeHtml,
        getNatureBadgeClass,
        getStatusBadgeClass
    };
})();

window.addEventListener('DOMContentLoaded', () => {
    App.init();
});
