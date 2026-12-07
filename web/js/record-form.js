// C17 Dedicated Record Form Module - Add, Edit, Duplicate, Conflict & Duplicate Handlers
const RecordFormModule = (() => {
    let currentEditId = null;
    let currentRecordVersion = 1;
    let bypassDuplicateCheck = false;

    function init() {
        // Save Record Button
        const saveBtn = document.getElementById('btn-save-record');
        if (saveBtn) {
            saveBtn.onclick = (e) => {
                if (e) e.preventDefault();
                submitForm(false);
            };
        }

        // Save & New Button
        const saveNewBtn = document.getElementById('btn-save-new');
        if (saveNewBtn) {
            saveNewBtn.onclick = (e) => {
                if (e) e.preventDefault();
                submitForm(true);
            };
        }

        // Open Add Record
        document.getElementById('btn-add-record')?.addEventListener('click', openAdd);
        document.getElementById('dash-btn-add-record')?.addEventListener('click', openAdd);

        // Name proper-casing helper on blur
        document.getElementById('form-appointee-name')?.addEventListener('blur', (e) => {
            e.target.value = toProperCase(e.target.value);
        });

        // Auto-select position category based on position typed/selected
        document.getElementById('form-position')?.addEventListener('input', (e) => {
            const p = (e.target.value || '').toLowerCase();
            const catElem = document.getElementById('form-category');
            if (catElem) {
                if (p.includes('head teacher')) {
                    catElem.value = 'Related-Teaching';
                } else if (p.startsWith('teacher') || p.includes('master teacher') || p.includes('sped') || p.includes('special science') || p.includes('special education')) {
                    catElem.value = 'Teaching';
                } else if (p.includes('principal') || p.includes('supervisor') || p.includes('specialist') || p.includes('counselor') || p.includes('librarian') || p.includes('registrar') || p.includes('superintendent')) {
                    catElem.value = 'Related-Teaching';
                } else if (p.length >= 3) {
                    catElem.value = 'Non-Teaching';
                }
            }
        });
    }

    function resetForm() {
        currentEditId = null;
        currentRecordVersion = 1;
        bypassDuplicateCheck = false;

        document.getElementById('record-modal-title').textContent = '+ New C17 Appointment Record';
        document.getElementById('form-record-id').value = '';
        document.getElementById('form-call-up').value = '';
        document.getElementById('form-appointee-name').value = '';
        const sexElem = document.getElementById('form-sex');
        if (sexElem) sexElem.value = 'Female';
        document.getElementById('form-item-number').value = '';
        document.getElementById('form-school').value = '';
        document.getElementById('form-position').value = '';
        const catElem = document.getElementById('form-category');
        if (catElem) catElem.value = 'Teaching';
        document.getElementById('form-nature').value = 'Original Appointment';
        document.getElementById('form-status').value = 'Permanent';
        document.getElementById('form-effectivity').value = new Date().toISOString().substring(0, 10);
        document.getElementById('form-remarks').value = '';

        document.getElementById('form-error-box').style.display = 'none';
    }

    function openAdd() {
        resetForm();
        App.openModal('modal-record-form');
        document.getElementById('form-call-up').focus();
    }

    async function openEdit(id) {
        resetForm();
        currentEditId = id;

        try {
            const res = await API.getRecord(id);
            if (!res.success || !res.data) throw new Error('Record could not be loaded.');

            const r = res.data;
            currentRecordVersion = r.version || 1;

            document.getElementById('record-modal-title').textContent = `✏️ Edit C17 Record (${r.call_up_number})`;
            document.getElementById('form-record-id').value = r.id;
            document.getElementById('form-call-up').value = r.call_up_number || '';
            document.getElementById('form-appointee-name').value = r.appointee_name || '';
            const sexElem = document.getElementById('form-sex');
            if (sexElem) sexElem.value = r.sex_at_birth || 'Female';
            document.getElementById('form-item-number').value = r.unique_item_number || '';
            document.getElementById('form-school').value = r.school_office || '';
            document.getElementById('form-position').value = r.position || '';
            const catElem = document.getElementById('form-category');
            if (catElem) catElem.value = r.position_category || 'Teaching';
            document.getElementById('form-nature').value = r.nature_of_appointment || 'Original Appointment';
            document.getElementById('form-status').value = r.appointment_status || 'Permanent';
            document.getElementById('form-effectivity').value = r.effectivity_date || '';
            document.getElementById('form-remarks').value = r.remarks || '';

            App.openModal('modal-record-form');
        } catch (err) {
            App.showToast(err.message, 'error');
        }
    }

    async function openDuplicate(id) {
        try {
            const res = await API.getRecord(id);
            if (!res.success || !res.data) throw new Error('Record not found.');

            const r = res.data;
            resetForm();

            document.getElementById('record-modal-title').textContent = `📋 Copy / Duplicate Record (from ${r.call_up_number})`;
            document.getElementById('form-call-up').value = suggestNextCallUp(r.call_up_number);
            document.getElementById('form-appointee-name').value = r.appointee_name || '';
            const sexElem = document.getElementById('form-sex');
            if (sexElem) sexElem.value = r.sex_at_birth || 'Female';
            document.getElementById('form-item-number').value = r.unique_item_number || '';
            document.getElementById('form-school').value = r.school_office || '';
            document.getElementById('form-position').value = r.position || '';
            const catElem = document.getElementById('form-category');
            if (catElem) catElem.value = r.position_category || 'Teaching';
            document.getElementById('form-nature').value = r.nature_of_appointment || 'Original Appointment';
            document.getElementById('form-status').value = r.appointment_status || 'Permanent';
            document.getElementById('form-effectivity').value = r.effectivity_date || '';
            document.getElementById('form-remarks').value = r.remarks ? `Copied from ${r.call_up_number}: ${r.remarks}` : '';

            App.openModal('modal-record-form');
            App.showToast('Pre-filled new record from existing appointment.', 'info');
        } catch (err) {
            App.showToast(err.message, 'error');
        }
    }

    async function submitForm(saveAndNew = false) {
        const errorBox = document.getElementById('form-error-box');
        if (errorBox) errorBox.style.display = 'none';

        const editId = currentEditId || document.getElementById('form-record-id')?.value || null;

        const record = {
            id: editId,
            call_up_number: document.getElementById('form-call-up')?.value?.trim() || '',
            appointee_name: toProperCase(document.getElementById('form-appointee-name')?.value?.trim() || ''),
            sex_at_birth: document.getElementById('form-sex')?.value || 'Female',
            unique_item_number: document.getElementById('form-item-number')?.value?.trim() || '',
            school_office: document.getElementById('form-school')?.value?.trim() || '',
            position: document.getElementById('form-position')?.value?.trim() || '',
            position_category: document.getElementById('form-category')?.value || 'Teaching',
            nature_of_appointment: document.getElementById('form-nature')?.value || 'Original',
            appointment_status: document.getElementById('form-status')?.value || 'Permanent',
            effectivity_date: document.getElementById('form-effectivity')?.value || '',
            remarks: document.getElementById('form-remarks')?.value?.trim() || '',
            version: currentRecordVersion
        };

        // Form Validations
        if (!record.call_up_number) {
            showFormError('Call-Up Number is required.');
            return;
        }
        if (!record.appointee_name) {
            showFormError('Name of Proposed Appointee is required.');
            return;
        }
        if (!record.unique_item_number) {
            showFormError('Unique Item Number is required.');
            return;
        }
        if (!record.effectivity_date) {
            showFormError('Effectivity Date is required.');
            return;
        }

        // Duplicate Check Pre-Flight (if not already bypassed by user)
        if (!bypassDuplicateCheck) {
            try {
                const dupRes = await API.checkDuplicate({
                    id: editId,
                    call_up_number: record.call_up_number,
                    appointee_name: record.appointee_name,
                    unique_item_number: record.unique_item_number,
                    effectivity_date: record.effectivity_date
                });

                if (dupRes.success && dupRes.data?.is_duplicate && dupRes.data.matches.length > 0) {
                    showDuplicateWarningModal(dupRes.data.matches, record, saveAndNew);
                    return;
                }
            } catch (err) {
                console.warn('Duplicate check warning:', err);
            }
        }

        // Proceed to save
        await executeSave(record, saveAndNew);
    }

    async function executeSave(record, saveAndNew) {
        const saveBtn = document.getElementById('btn-save-record');
        const saveNewBtn = document.getElementById('btn-save-new');
        if (saveBtn) saveBtn.disabled = true;
        if (saveNewBtn) saveNewBtn.disabled = true;

        const editId = currentEditId || record.id || document.getElementById('form-record-id')?.value || null;

        try {
            let res;
            if (editId) {
                res = await API.updateRecord(editId, record);
            } else {
                res = await API.createRecord(record);
            }

            if (res.success) {
                App.showToast(`Saved C17 record ${record.call_up_number}.`, 'success');
                RecordsModule.load();
                DashboardModule.load();

                if (saveAndNew) {
                    const prevCallUp = record.call_up_number;
                    resetForm();
                    document.getElementById('form-call-up').value = suggestNextCallUp(prevCallUp);
                    document.getElementById('form-call-up').focus();
                    App.showToast('Record saved. Ready for next entry.', 'info');
                } else {
                    App.closeModal('modal-record-form');
                }
            }
        } catch (err) {
            if (err.status === 409) {
                // Concurrency Conflict
                showConflictModal(err.message, record);
            } else {
                showFormError(err.message || 'Error saving record.');
            }
        } finally {
            if (saveBtn) saveBtn.disabled = false;
            if (saveNewBtn) saveNewBtn.disabled = false;
            bypassDuplicateCheck = false;
        }
    }

    function showFormError(msg) {
        const box = document.getElementById('form-error-box');
        box.textContent = msg;
        box.style.display = 'block';
    }

    function showDuplicateWarningModal(matches, pendingRecord, saveAndNew) {
        const modal = document.getElementById('modal-duplicate-warning');
        const container = document.getElementById('duplicate-matches-list');

        let html = '';
        matches.forEach(m => {
            const r = m.existing_record;
            html += `
                <div style="background:#fff; border:1px solid #fde68a; border-left:4px solid var(--accent-gold); border-radius:4px; padding:10px; margin-bottom:10px;">
                    <div style="font-weight:700; color:#92400e; margin-bottom:4px;">⚠️ ${App.escapeHtml(m.matched_by)}</div>
                    <div style="font-size:12px; margin-bottom:6px;">${App.escapeHtml(m.description)}</div>
                    <div style="font-size:11px; color:#475569; display:grid; grid-template-columns:1fr 1fr; gap:4px; background:#fefce8; padding:6px; border-radius:4px;">
                        <div>Call-Up: <strong>${App.escapeHtml(r.call_up_number)}</strong></div>
                        <div>Appointee: <strong>${App.escapeHtml(r.appointee_name)}</strong></div>
                        <div>Item No: <strong>${App.escapeHtml(r.unique_item_number)}</strong></div>
                        <div>Position: <strong>${App.escapeHtml(r.position)}</strong></div>
                        <div>School: <strong>${App.escapeHtml(r.school_office)}</strong></div>
                        <div>Effective: <strong>${App.formatDate(r.effectivity_date)}</strong></div>
                    </div>
                </div>
            `;
        });
        container.innerHTML = html;

        // Proceed Anyway Button
        document.getElementById('btn-duplicate-proceed').onclick = () => {
            App.closeModal('modal-duplicate-warning');
            bypassDuplicateCheck = true;
            executeSave(pendingRecord, saveAndNew);
        };

        // Review Existing Record Button
        document.getElementById('btn-duplicate-review').onclick = () => {
            App.closeModal('modal-duplicate-warning');
            App.closeModal('modal-record-form');
            if (matches.length > 0) {
                RecordsModule.viewRecord(matches[0].existing_record.id);
            }
        };

        App.openModal('modal-duplicate-warning');
    }

    function showConflictModal(message, pendingRecord) {
        const modal = document.getElementById('modal-conflict-warning');
        document.getElementById('conflict-error-message').textContent = message;

        document.getElementById('btn-conflict-reload').onclick = () => {
            App.closeModal('modal-conflict-warning');
            openEdit(currentEditId);
        };

        App.openModal('modal-conflict-warning');
    }

    function suggestNextCallUp(currentCallUp) {
        if (!currentCallUp) return '';
        // Try incrementing trailing numbers (e.g., CU-2026-001 -> CU-2026-002)
        const match = currentCallUp.match(/^(.*?)(\d+)$/);
        if (match) {
            const prefix = match[1];
            const numStr = match[2];
            const nextNum = parseInt(numStr, 10) + 1;
            const padded = String(nextNum).padStart(numStr.length, '0');
            return `${prefix}${padded}`;
        }
        return `${currentCallUp}-NEW`;
    }

    function toProperCase(str) {
        if (!str) return '';
        return str.toLowerCase().replace(/\b\w/g, l => l.toUpperCase());
    }

    return {
        init,
        openAdd,
        openEdit,
        openDuplicate,
        submitForm
    };
})();

window.addEventListener('DOMContentLoaded', () => {
    RecordFormModule.init();
});
