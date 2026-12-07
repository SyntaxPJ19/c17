// C17 Central API Client
const API = (() => {
    let baseUrl = window.location.origin;
    if (!baseUrl || baseUrl === 'null' || baseUrl.startsWith('file:')) {
        baseUrl = 'http://localhost:7170';
    }

    // Load saved server address if customized by client
    const savedServer = localStorage.getItem('c17_server_url');
    if (savedServer) {
        baseUrl = savedServer.replace(/\/+$/, '');
    }

    function getBaseUrl() {
        return baseUrl;
    }

    function setBaseUrl(url) {
        baseUrl = url.replace(/\/+$/, '');
        localStorage.setItem('c17_server_url', baseUrl);
    }

    function getToken() {
        return sessionStorage.getItem('c17_token') || '';
    }

    function setToken(token) {
        if (token) sessionStorage.setItem('c17_token', token);
        else sessionStorage.removeItem('c17_token');
    }

    function getCurrentUser() {
        try {
            const raw = sessionStorage.getItem('c17_user');
            return raw ? JSON.parse(raw) : null;
        } catch {
            return null;
        }
    }

    function setCurrentUser(user) {
        if (user) sessionStorage.setItem('c17_user', JSON.stringify(user));
        else sessionStorage.removeItem('c17_user');
    }

    async function request(endpoint, options = {}) {
        const url = `${baseUrl}${endpoint}`;
        const headers = options.headers || {};
        headers['Content-Type'] = 'application/json';

        const token = getToken();
        if (token) {
            headers['Authorization'] = `Bearer ${token}`;
        }

        const config = {
            method: options.method || 'GET',
            headers: headers
        };

        if (options.body) {
            config.body = typeof options.body === 'string' ? options.body : JSON.stringify(options.body);
        }

        try {
            const response = await fetch(url, config);
            const data = await response.json().catch(() => null);

            if (!response.ok) {
                const err = new Error(data?.message || data?.error || `HTTP error ${response.status}`);
                err.status = response.status;
                err.data = data;
                throw err;
            }

            return data;
        } catch (err) {
            if (err.name === 'TypeError' && err.message.includes('fetch')) {
                const netErr = new Error('Cannot connect to C17 Central Server. Check network connection or server address.');
                netErr.status = 0;
                throw netErr;
            }
            throw err;
        }
    }

    return {
        getBaseUrl,
        setBaseUrl,
        getToken,
        getCurrentUser,

        // Status & Auth
        async checkStatus() {
            return request('/api/status');
        },

        async testConnection(targetUrl) {
            const cleanUrl = targetUrl.replace(/\/+$/, '');
            const response = await fetch(`${cleanUrl}/api/status`, { method: 'GET' });
            if (!response.ok) throw new Error(`Status ${response.status}`);
            return response.json();
        },

        async login(username, password) {
            const res = await request('/api/auth/login', {
                method: 'POST',
                body: { username, password }
            });
            if (res.success && res.data?.token) {
                setToken(res.data.token);
                setCurrentUser(res.data.user);
            }
            return res;
        },

        async logout() {
            try {
                await request('/api/auth/logout', { method: 'POST' });
            } catch { }
            setToken(null);
            setCurrentUser(null);
        },

        async getMe() {
            return request('/api/auth/me');
        },

        // Dashboard
        async getDashboard(params = {}) {
            const query = new URLSearchParams();
            if (params.search) query.append('search', params.search);
            if (params.name) query.append('name', params.name);
            if (params.call_up) query.append('call_up', params.call_up);
            if (params.item_no) query.append('item_no', params.item_no);
            if (params.nature && params.nature !== 'all') query.append('nature', params.nature);
            if (params.status && params.status !== 'all') query.append('status', params.status);
            if (params.school && params.school !== 'all') query.append('school', params.school);
            if (params.position && params.position !== 'all') query.append('position', params.position);
            if (params.position_category && params.position_category !== 'all') query.append('position_category', params.position_category);
            if (params.sex_at_birth && params.sex_at_birth !== 'all') query.append('sex_at_birth', params.sex_at_birth);
            if (params.month && params.month !== 'all') query.append('month', params.month);
            if (params.year && params.year !== 'all') query.append('year', params.year);
            if (params.period && params.period !== 'all') query.append('period', params.period);
            if (params.date_from) query.append('date_from', params.date_from);
            if (params.date_to) query.append('date_to', params.date_to);

            const qs = query.toString();
            return request(`/api/dashboard${qs ? '?' + qs : ''}`);
        },

        // Appointments CRUD
        async getRecords(params = {}) {
            const query = new URLSearchParams();
            if (params.search) query.append('search', params.search);
            if (params.name) query.append('name', params.name);
            if (params.call_up) query.append('call_up', params.call_up);
            if (params.item_no) query.append('item_no', params.item_no);
            if (params.nature && params.nature !== 'all') query.append('nature', params.nature);
            if (params.status && params.status !== 'all') query.append('status', params.status);
            if (params.school && params.school !== 'all') query.append('school', params.school);
            if (params.position && params.position !== 'all') query.append('position', params.position);
            if (params.position_category && params.position_category !== 'all') query.append('position_category', params.position_category);
            if (params.sex_at_birth && params.sex_at_birth !== 'all') query.append('sex_at_birth', params.sex_at_birth);
            if (params.month && params.month !== 'all') query.append('month', params.month);
            if (params.year && params.year !== 'all') query.append('year', params.year);
            if (params.period && params.period !== 'all') query.append('period', params.period);
            if (params.date_from) query.append('date_from', params.date_from);
            if (params.date_to) query.append('date_to', params.date_to);

            const qs = query.toString();
            return request(`/api/records${qs ? '?' + qs : ''}`);
        },

        async getRecord(id) {
            return request(`/api/records/${id}`);
        },

        async checkDuplicate(recordData) {
            return request('/api/records/check-duplicate', {
                method: 'POST',
                body: recordData
            });
        },

        async createRecord(recordData) {
            return request('/api/records', {
                method: 'POST',
                body: recordData
            });
        },

        async updateRecord(id, recordData) {
            return request(`/api/records/${id}`, {
                method: 'PUT',
                body: recordData
            });
        },

        async deleteRecord(id) {
            return request(`/api/records/${id}`, {
                method: 'DELETE'
            });
        },

        // Documents (OneDrive / SharePoint)
        async uploadDocument(recordId, payload) {
            return request(`/api/records/${recordId}/documents/upload`, {
                method: 'POST',
                body: payload
            });
        },

        async getDocuments(recordId) {
            return request(`/api/records/${recordId}/documents`);
        },

        async deleteDocument(recordId, docId) {
            return request(`/api/records/${recordId}/documents/${docId}`, {
                method: 'DELETE'
            });
        },

        getDocumentViewUrl(recordId, docId) {
            const token = getToken();
            const tokenParam = token ? `?token=${encodeURIComponent(token)}` : '';
            return `${baseUrl}/api/records/${recordId}/documents/${docId}/view${tokenParam}`;
        },

        async testOneDrive(data) {
            return request('/api/settings/onedrive/test', {
                method: 'POST',
                body: data
            });
        },

        // Payroll
        async commitToPayroll(recordId) {
            return request(`/api/records/${recordId}/payroll/commit`, {
                method: 'POST'
            });
        },

        async commitToIUs(recordId) {
            return request(`/api/records/${recordId}/payroll/commit-ius`, {
                method: 'POST'
            });
        },

        async updatePayrollChecklist(recordId, checklist, remarks, periodParams = {}) {
            return request(`/api/records/${recordId}/payroll/checklist`, {
                method: 'PUT',
                body: {
                    checklist,
                    remarks,
                    year: periodParams.year,
                    month: periodParams.month,
                    duration: periodParams.duration
                }
            });
        },

        async updateSalaryRelease(recordId, periodParams, released) {
            return request(`/api/records/${recordId}/payroll/salary`, {
                method: 'PUT',
                body: {
                    year: periodParams.year,
                    month: periodParams.month,
                    duration: periodParams.duration,
                    released: released
                }
            });
        },

        async tagRpsuIntegration(recordId, payload) {
            return request(`/api/records/${recordId}/payroll/rpsu`, {
                method: 'POST',
                body: payload
            });
        },

        async updatePayrollStatus(recordId, statusData) {
            return request(`/api/records/${recordId}/payroll/status`, {
                method: 'PUT',
                body: statusData
            });
        },

        async getRpsuRecords(year, month, search, salaryStatus) {
            const params = [];
            if (year && year !== 'all') params.push(`year=${encodeURIComponent(year)}`);
            if (month && month !== 'all') params.push(`month=${encodeURIComponent(month)}`);
            if (search) params.push(`search=${encodeURIComponent(search)}`);
            if (salaryStatus && salaryStatus !== 'all') params.push(`salary_status=${encodeURIComponent(salaryStatus)}`);
            const query = params.length > 0 ? `?${params.join('&')}` : '';
            return request(`/api/rpsu${query}`);
        },

        async getIUsRecords(year, month, school, search, salaryStatus) {
            const params = [];
            if (year && year !== 'all') params.push(`year=${encodeURIComponent(year)}`);
            if (month && month !== 'all') params.push(`month=${encodeURIComponent(month)}`);
            if (school && school !== 'all') params.push(`school=${encodeURIComponent(school)}`);
            if (search) params.push(`search=${encodeURIComponent(search)}`);
            if (salaryStatus && salaryStatus !== 'all') params.push(`salary_status=${encodeURIComponent(salaryStatus)}`);
            const query = params.length > 0 ? `?${params.join('&')}` : '';
            return request(`/api/ius${query}`);
        },

        async getPayroll(year, month, duration) {
            const params = [];
            if (year && year !== 'all') params.push(`year=${encodeURIComponent(year)}`);
            if (month && month !== 'all') params.push(`month=${encodeURIComponent(month)}`);
            if (duration && duration !== 'all') params.push(`duration=${encodeURIComponent(duration)}`);
            const query = params.length > 0 ? `?${params.join('&')}` : '';
            return request(`/api/payroll${query}`);
        },

        // References & Settings
        async getReferences() {
            return request('/api/references');
        },

        async updateReferences(data) {
            return request('/api/references', {
                method: 'PUT',
                body: data
            });
        },

        async getSettings() {
            return request('/api/settings');
        },

        async updateSettings(data) {
            return request('/api/settings', {
                method: 'PUT',
                body: data
            });
        },

        // Audit Logs
        async getAuditLogs(limit = 200) {
            return request(`/api/audit-logs?limit=${limit}`);
        },

        // Users (Admin only)
        async getUsers() {
            return request('/api/users');
        },

        async createUser(userData) {
            return request('/api/users', {
                method: 'POST',
                body: userData
            });
        },

        async updateUser(id, userData) {
            return request(`/api/users/${id}`, {
                method: 'PUT',
                body: userData
            });
        },

        // Backup & Restore
        async createBackup() {
            return request('/api/backup/create', { method: 'POST' });
        },

        async listBackups() {
            return request('/api/backup/list');
        },

        async restoreBackup(filename) {
            return request('/api/backup/restore', {
                method: 'POST',
                body: { filename }
            });
        }
    };
})();
