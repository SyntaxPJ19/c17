// C17 Dedicated PDF Document Management Module (OneDrive / SharePoint)
const DocumentModule = (() => {
    let currentRecordId = null;
    let selectedFile = null;

    function init() {
        // File input change handler
        const fileInput = document.getElementById('doc-file-input');
        if (fileInput) {
            fileInput.addEventListener('change', handleFileSelected);
        }

        // Drag and drop zone
        const dropZone = document.getElementById('doc-drop-zone');
        if (dropZone) {
            ['dragenter', 'dragover'].forEach(eventName => {
                dropZone.addEventListener(eventName, (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    dropZone.classList.add('drag-active');
                });
            });

            ['dragleave', 'drop'].forEach(eventName => {
                dropZone.addEventListener(eventName, (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    dropZone.classList.remove('drag-active');
                });
            });

            dropZone.addEventListener('drop', (e) => {
                const files = e.dataTransfer.files;
                if (files && files.length > 0) {
                    processFile(files[0]);
                }
            });
        }

        // Upload button
        const btnUpload = document.getElementById('btn-submit-upload-doc');
        if (btnUpload) {
            btnUpload.onclick = submitUpload;
        }
    }

    function handleFileSelected(e) {
        const files = e.target.files;
        if (files && files.length > 0) {
            processFile(files[0]);
        }
    }

    function processFile(file) {
        selectedFile = null;
        const errBox = document.getElementById('doc-upload-error-box');
        const fileInfo = document.getElementById('doc-selected-file-info');
        const btnUpload = document.getElementById('btn-submit-upload-doc');
        if (errBox) errBox.style.display = 'none';

        if (!file) {
            if (fileInfo) fileInfo.style.display = 'none';
            if (btnUpload) btnUpload.disabled = true;
            return;
        }

        // 1. Validation: Accept PDF only
        const fileName = file.name.toLowerCase();
        if (!fileName.endsWith('.pdf')) {
            showError('Invalid file type: "' + file.name + '". Only PDF documents (*.pdf) are allowed.');
            if (fileInfo) fileInfo.style.display = 'none';
            if (btnUpload) btnUpload.disabled = true;
            return;
        }

        // 2. Validation: File size limit (25 MB max)
        const maxBytes = 25 * 1024 * 1024;
        if (file.size > maxBytes) {
            const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
            showError(`The selected PDF is too large (${sizeMb} MB). Maximum allowed size is 25 MB.`);
            if (fileInfo) fileInfo.style.display = 'none';
            if (btnUpload) btnUpload.disabled = true;
            return;
        }

        selectedFile = file;

        // Display selected file preview
        if (fileInfo) {
            document.getElementById('doc-file-name-preview').textContent = file.name;
            document.getElementById('doc-file-size-preview').textContent = App.formatFileSize ? App.formatFileSize(file.size) : formatBytes(file.size);
            fileInfo.style.display = 'flex';
        }

        if (btnUpload) btnUpload.disabled = false;
    }

    function formatBytes(bytes) {
        if (bytes < 1024) return bytes + ' B';
        if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
        return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
    }

    function showError(msg) {
        const errBox = document.getElementById('doc-upload-error-box');
        if (errBox) {
            errBox.textContent = msg;
            errBox.style.display = 'block';
        }
    }

    async function openUploadModal(recordId) {
        currentRecordId = recordId;
        selectedFile = null;

        const errBox = document.getElementById('doc-upload-error-box');
        if (errBox) errBox.style.display = 'none';

        const fileInfo = document.getElementById('doc-selected-file-info');
        if (fileInfo) fileInfo.style.display = 'none';

        const fileInput = document.getElementById('doc-file-input');
        if (fileInput) fileInput.value = '';

        const remarksInput = document.getElementById('doc-upload-remarks');
        if (remarksInput) remarksInput.value = '';

        const catSelect = document.getElementById('doc-category-select');
        if (catSelect) catSelect.value = 'Appointment Letter';

        const progressBox = document.getElementById('doc-upload-progress');
        if (progressBox) progressBox.style.display = 'none';

        const btnUpload = document.getElementById('btn-submit-upload-doc');
        if (btnUpload) {
            btnUpload.disabled = true;
            btnUpload.innerHTML = '<span>☁️ Upload to OneDrive</span>';
        }

        // Set banner details & verify 3-document limit
        try {
            const res = await API.getRecord(recordId);
            if (res.success && res.data) {
                const r = res.data;
                if (r.documents && r.documents.length >= 3) {
                    App.showToast('Maximum limit of 3 PDF documents reached for this appointment record.', 'warning');
                    return;
                }
                const banner = document.getElementById('doc-upload-target-record');
                if (banner) {
                    banner.innerHTML = `
                        <div>Call-Up No: <strong style="color:var(--primary); font-family:monospace;">${App.escapeHtml(r.call_up_number)}</strong></div>
                        <div>Appointee: <strong>${App.escapeHtml(r.appointee_name)}</strong></div>
                        <div style="font-size:11px; color:#64748b;">${App.escapeHtml(r.position)} &bull; ${App.escapeHtml(r.school_office)}</div>
                        <div style="font-size:11px; color:#0284c7; margin-top:2px;">Currently attached: <strong>${r.documents ? r.documents.length : 0} of 3</strong> allowed PDFs</div>
                    `;
                }
            }
        } catch (err) {
            console.warn('Could not pre-fetch record info:', err);
        }

        App.openModal('modal-upload-document');
    }

    async function submitUpload() {
        if (!currentRecordId) {
            showError('No target appointment record selected.');
            return;
        }

        if (!selectedFile) {
            showError('Please choose or drag a PDF document first.');
            return;
        }

        const btnUpload = document.getElementById('btn-submit-upload-doc');
        const progressBox = document.getElementById('doc-upload-progress');
        const errBox = document.getElementById('doc-upload-error-box');

        if (errBox) errBox.style.display = 'none';
        if (btnUpload) btnUpload.disabled = true;
        if (progressBox) {
            progressBox.style.display = 'block';
            document.getElementById('doc-progress-text').textContent = 'Uploading PDF to OneDrive/SharePoint...';
        }

        try {
            // Read file as Base64 Data URL
            const base64Data = await readFileAsBase64(selectedFile);

            const category = document.getElementById('doc-category-select')?.value || 'Appointment Letter';
            const remarks = document.getElementById('doc-upload-remarks')?.value || '';

            const payload = {
                file_name: selectedFile.name,
                document_category: category,
                remarks: remarks,
                file_base64: base64Data
            };

            const res = await API.uploadDocument(currentRecordId, payload);

            if (res.success) {
                App.showToast(`Uploaded "${selectedFile.name}" to OneDrive/SharePoint!`, 'success');
                App.closeModal('modal-upload-document');

                // Refresh Roster table
                RecordsModule.load();

                // If View Record modal is currently open for this record, re-render it
                const viewModal = document.getElementById('modal-view-record');
                if (viewModal && viewModal.classList.contains('active')) {
                    RecordsModule.viewRecord(currentRecordId);
                }

                // If Record Documents modal is currently open for this record, re-render it
                const docsModal = document.getElementById('modal-record-documents');
                if (docsModal && docsModal.classList.contains('active')) {
                    openDocumentsModal(currentRecordId);
                }
            } else {
                throw new Error(res.message || 'Upload failed.');
            }
        } catch (err) {
            showError(err.message || 'Failed to upload document. Please check OneDrive connection.');
        } finally {
            if (btnUpload) btnUpload.disabled = false;
            if (progressBox) progressBox.style.display = 'none';
        }
    }

    function readFileAsBase64(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = (error) => reject(error);
            reader.readAsDataURL(file);
        });
    }

    function viewDocument(recordId, docId) {
        // Authenticated direct PDF viewing
        const url = API.getDocumentViewUrl(recordId, docId);
        window.open(url, '_blank', 'noopener,noreferrer');
    }

    async function openDocumentsModal(recordId) {
        currentRecordId = recordId;

        try {
            const res = await API.getRecord(recordId);
            if (!res.success || !res.data) throw new Error('Record not found.');

            const r = res.data;
            const titleElem = document.getElementById('record-docs-modal-title');
            if (titleElem) {
                titleElem.innerHTML = `📁 Documents for <strong>${App.escapeHtml(r.appointee_name)}</strong> <span style="font-size:12px; font-weight:normal; color:#64748b;">(${App.escapeHtml(r.call_up_number)})</span>`;
            }

            const container = document.getElementById('record-docs-list-container');
            const docs = r.documents || [];

            if (docs.length === 0) {
                container.innerHTML = `
                    <div style="text-align:center; padding:30px 10px; color:var(--text-muted);">
                        <div style="font-size:32px; margin-bottom:8px;">📄</div>
                        <div style="font-weight:600; font-size:14px; margin-bottom:4px;">No PDF documents attached yet</div>
                        <div style="font-size:12px; margin-bottom:14px;">Upload appointment letters, oaths of office, or supporting personnel papers to OneDrive/SharePoint.</div>
                        <button class="btn btn-primary btn-sm" onclick="DocumentModule.openUploadModal('${r.id}')">📎 Upload PDF Now</button>
                    </div>
                `;
            } else {
                container.innerHTML = `
                    <div style="margin-bottom:12px; display:flex; justify-content:space-between; align-items:center;">
                        <span style="font-size:12px; color:#475569;">Attached files: <strong>${docs.length}</strong></span>
                        <button class="btn btn-outline btn-sm" onclick="DocumentModule.openUploadModal('${r.id}')">+ Upload Another PDF</button>
                    </div>
                    <div style="display:flex; flex-direction:column; gap:8px;">
                        ${docs.map(d => renderDocumentItem(r.id, d)).join('')}
                    </div>
                `;
            }

            App.openModal('modal-record-documents');
        } catch (err) {
            App.showToast(err.message, 'error');
        }
    }

    function renderDocumentItem(recordId, doc) {
        return `
            <div style="background:#fff; border:1px solid #e2e8f0; border-radius:6px; padding:10px 14px; display:flex; justify-content:space-between; align-items:center; transition:box-shadow 0.15s ease;">
                <div style="display:flex; align-items:center; gap:12px; min-width:0;">
                    <div style="font-size:26px; line-height:1;">📄</div>
                    <div style="min-width:0;">
                        <div style="font-weight:700; font-size:13px; color:#0f172a; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                            ${App.escapeHtml(doc.original_file_name || doc.document_name)}
                        </div>
                        <div style="display:flex; align-items:center; gap:6px; font-size:11px; color:#64748b; margin-top:2px;">
                            <span class="badge badge-info" style="font-size:10px; padding:2px 6px;">${App.escapeHtml(doc.document_category)}</span>
                            <span>&bull;</span>
                            <span>${doc.file_size_formatted || formatBytes(doc.file_size_bytes)}</span>
                            <span>&bull;</span>
                            <span>Uploaded by <strong>${App.escapeHtml(doc.uploaded_by)}</strong> on ${App.formatTimestamp ? App.formatTimestamp(doc.uploaded_at) : doc.uploaded_at}</span>
                        </div>
                        ${doc.remarks ? `<div style="font-size:11px; color:#475569; margin-top:4px; font-style:italic;">"${App.escapeHtml(doc.remarks)}"</div>` : ''}
                        <div style="font-size:10px; color:#0284c7; margin-top:3px; display:flex; align-items:center; gap:4px;">
                            <span>☁️ Stored in OneDrive / SharePoint:</span>
                            <span style="font-family:monospace; color:#64748b;">${App.escapeHtml(doc.onedrive_folder_path || 'C17 Documents')}</span>
                        </div>
                    </div>
                </div>
                <div style="display:flex; align-items:center; gap:6px; margin-left:12px; flex-shrink:0;">
                    <button class="btn btn-primary btn-sm" onclick="DocumentModule.viewDocument('${recordId}', '${doc.id}')" title="View PDF in browser">
                        👁️ View PDF
                    </button>
                    ${doc.onedrive_document_link && doc.onedrive_document_link.startsWith('http') ? `
                        <a href="${App.escapeHtml(doc.onedrive_document_link)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm" title="Open directly in OneDrive / SharePoint Web">
                            🔗 Cloud Link
                        </a>
                    ` : ''}
                    <button class="btn btn-outline btn-sm" style="color:#ef4444;" onclick="DocumentModule.confirmDeleteDocument('${recordId}', '${doc.id}', '${App.escapeHtml(doc.original_file_name)}')" title="Remove document reference">
                        🗑️
                    </button>
                </div>
            </div>
        `;
    }

    async function confirmDeleteDocument(recordId, docId, docName) {
        if (!confirm(`Are you sure you want to remove the document reference for:\n\n"${docName}"?\n\nThe file will remain securely in your OneDrive archive.`)) {
            return;
        }

        try {
            const res = await API.deleteDocument(recordId, docId);
            if (res.success) {
                App.showToast('Document reference removed from C17 record.', 'info');
                RecordsModule.load();
                openDocumentsModal(recordId);

                const viewModal = document.getElementById('modal-view-record');
                if (viewModal && viewModal.classList.contains('active')) {
                    RecordsModule.viewRecord(recordId);
                }
            } else {
                throw new Error(res.message || 'Could not delete document.');
            }
        } catch (err) {
            App.showToast(err.message, 'error');
        }
    }

    return {
        init,
        openUploadModal,
        openDocumentsModal,
        viewDocument,
        confirmDeleteDocument,
        renderDocumentItem
    };
})();

window.addEventListener('DOMContentLoaded', () => {
    DocumentModule.init();
});
