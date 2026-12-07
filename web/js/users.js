// C17 User Management Module (Administrator Only)
const UsersModule = (() => {
    let currentUsers = [];
    let editingUserId = null;

    function init() {
        document.getElementById('btn-add-user')?.addEventListener('click', openAddUser);
        document.getElementById('btn-save-user')?.addEventListener('click', submitUserForm);
    }

    async function load() {
        const tbody = document.getElementById('users-table-body');
        if (tbody) {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:20px; color:var(--text-muted);">Loading user accounts...</td></tr>';
        }

        try {
            const res = await API.getUsers();
            if (res.success && Array.isArray(res.data)) {
                currentUsers = res.data;
                renderUsers(currentUsers);
            }
        } catch (err) {
            console.error('Error fetching users:', err);
            if (tbody) {
                tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:20px; color:var(--danger);">${App.escapeHtml(err.message)}</td></tr>`;
            }
        }
    }

    function renderUsers(users) {
        const tbody = document.getElementById('users-table-body');
        if (!tbody) return;

        if (users.length === 0) {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:20px;">No users found.</td></tr>';
            return;
        }

        tbody.innerHTML = users.map(u => `
            <tr>
                <td style="font-weight:700; font-family:monospace; color:var(--primary);">${App.escapeHtml(u.username)}</td>
                <td style="font-weight:600;">${App.escapeHtml(u.full_name || '—')}</td>
                <td>
                    <span class="user-role-tag ${u.role === 'Administrator' ? 'admin' : ''}">${App.escapeHtml(u.role)}</span>
                </td>
                <td>
                    <span class="badge ${u.is_active ? 'badge-original' : 'badge-demotion'}">${u.is_active ? 'Active' : 'Disabled'}</span>
                </td>
                <td style="font-size:11px; color:var(--text-muted);">${App.formatTimestamp(u.created_at)}</td>
                <td style="text-align:right;">
                    <button class="btn btn-outline btn-sm" onclick="UsersModule.openEditUser('${u.id}')">✏️ Edit</button>
                </td>
            </tr>
        `).join('');
    }

    function openAddUser() {
        editingUserId = null;
        document.getElementById('user-modal-title').textContent = '+ Create New User Account';
        document.getElementById('form-user-username').value = '';
        document.getElementById('form-user-username').disabled = false;
        document.getElementById('form-user-fullname').value = '';
        document.getElementById('form-user-role').value = 'Encoder';
        document.getElementById('form-user-password').value = '';
        document.getElementById('form-user-password').placeholder = 'Required for new user';
        document.getElementById('form-user-active').checked = true;
        document.getElementById('user-error-box').style.display = 'none';

        App.openModal('modal-user-form');
    }

    function openEditUser(userId) {
        const user = currentUsers.find(u => u.id === userId);
        if (!user) return;

        editingUserId = userId;
        document.getElementById('user-modal-title').textContent = `✏️ Edit User (${user.username})`;
        document.getElementById('form-user-username').value = user.username;
        document.getElementById('form-user-username').disabled = true; // cannot change username
        document.getElementById('form-user-fullname').value = user.full_name || '';
        document.getElementById('form-user-role').value = user.role || 'Encoder';
        document.getElementById('form-user-password').value = '';
        document.getElementById('form-user-password').placeholder = 'Leave blank to keep current password';
        document.getElementById('form-user-active').checked = user.is_active !== false;
        document.getElementById('user-error-box').style.display = 'none';

        App.openModal('modal-user-form');
    }

    async function submitUserForm() {
        const errBox = document.getElementById('user-error-box');
        errBox.style.display = 'none';

        const username = document.getElementById('form-user-username').value.trim();
        const fullName = document.getElementById('form-user-fullname').value.trim();
        const role = document.getElementById('form-user-role').value;
        const password = document.getElementById('form-user-password').value;
        const isActive = document.getElementById('form-user-active').checked;

        if (!username) {
            errBox.textContent = 'Username is required.';
            errBox.style.display = 'block';
            return;
        }

        if (!editingUserId && !password) {
            errBox.textContent = 'Password is required for new accounts.';
            errBox.style.display = 'block';
            return;
        }

        const saveBtn = document.getElementById('btn-save-user');
        saveBtn.disabled = true;

        try {
            if (editingUserId) {
                const res = await API.updateUser(editingUserId, {
                    full_name: fullName,
                    role: role,
                    is_active: isActive,
                    password: password || undefined
                });
                if (res.success) {
                    App.showToast(`Updated user account ${username}.`, 'success');
                    App.closeModal('modal-user-form');
                    load();
                }
            } else {
                const res = await API.createUser({
                    username: username,
                    full_name: fullName,
                    role: role,
                    password: password
                });
                if (res.success) {
                    App.showToast(`Created user account ${username}.`, 'success');
                    App.closeModal('modal-user-form');
                    load();
                }
            }
        } catch (err) {
            errBox.textContent = err.message || 'Error saving user.';
            errBox.style.display = 'block';
        } finally {
            saveBtn.disabled = false;
        }
    }

    return {
        init,
        load,
        openAddUser,
        openEditUser
    };
})();

window.addEventListener('DOMContentLoaded', () => {
    UsersModule.init();
});
