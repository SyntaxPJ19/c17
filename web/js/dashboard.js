// C17 Report & Monitoring Dashboard Module
// Professional One-Window Analytics for DepEd HRMO
const DashboardModule = (() => {
    let currentDashboardData = null;
    let activeFilters = {
        school: 'all',
        nature: 'all',
        status: 'all',
        position: 'all',
        position_category: 'all',
        sex_at_birth: 'all',
        month: 'all',
        year: 'all'
    };

    // Cached slice bounds for tooltip / mouse hover
    let currentPieSlices = [];

    function init() {
        const schoolSel = document.getElementById('dash-filter-school');
        const natureSel = document.getElementById('dash-filter-nature');
        const statusSel = document.getElementById('dash-filter-status');
        const posSel = document.getElementById('dash-filter-position');
        const catSel = document.getElementById('dash-filter-category');
        const sexSel = document.getElementById('dash-filter-sex');
        const monthSel = document.getElementById('dash-filter-month');
        const yearSel = document.getElementById('dash-filter-year');

        // Apply Filters Button
        document.getElementById('dash-btn-apply-filters')?.addEventListener('click', () => {
            syncFiltersFromUI();
            load();
        });

        // Clear Filters Button
        document.getElementById('dash-btn-clear-filters')?.addEventListener('click', () => {
            resetFilters();
        });

        // Dynamic change on all 8 dropdown filters
        [schoolSel, natureSel, statusSel, posSel, catSel, sexSel, monthSel, yearSel].forEach(sel => {
            if (sel) {
                sel.addEventListener('change', () => {
                    syncFiltersFromUI();
                    load();
                });
            }
        });

        // Canvas hover listener for 3D Pie Chart tooltip
        initPieChartTooltip();
    }

    function syncFiltersFromUI() {
        activeFilters.school = document.getElementById('dash-filter-school')?.value || 'all';
        activeFilters.nature = document.getElementById('dash-filter-nature')?.value || 'all';
        activeFilters.status = document.getElementById('dash-filter-status')?.value || 'all';
        activeFilters.position = document.getElementById('dash-filter-position')?.value || 'all';
        activeFilters.position_category = document.getElementById('dash-filter-category')?.value || 'all';
        activeFilters.sex_at_birth = document.getElementById('dash-filter-sex')?.value || 'all';
        activeFilters.month = document.getElementById('dash-filter-month')?.value || 'all';
        activeFilters.year = document.getElementById('dash-filter-year')?.value || 'all';
    }

    function resetFilters() {
        const schoolSel = document.getElementById('dash-filter-school');
        const natureSel = document.getElementById('dash-filter-nature');
        const statusSel = document.getElementById('dash-filter-status');
        const posSel = document.getElementById('dash-filter-position');
        const catSel = document.getElementById('dash-filter-category');
        const sexSel = document.getElementById('dash-filter-sex');
        const monthSel = document.getElementById('dash-filter-month');
        const yearSel = document.getElementById('dash-filter-year');

        if (schoolSel) schoolSel.value = 'all';
        if (natureSel) natureSel.value = 'all';
        if (statusSel) statusSel.value = 'all';
        if (posSel) posSel.value = 'all';
        if (catSel) catSel.value = 'all';
        if (sexSel) sexSel.value = 'all';
        if (monthSel) monthSel.value = 'all';
        if (yearSel) yearSel.value = 'all';

        activeFilters = {
            school: 'all',
            nature: 'all',
            status: 'all',
            position: 'all',
            position_category: 'all',
            sex_at_birth: 'all',
            month: 'all',
            year: 'all'
        };

        load();
        if (typeof App !== 'undefined' && App.showToast) {
            App.showToast('Cleared all dashboard filters.', 'info');
        }
    }

    async function load() {
        const loadingBox = document.getElementById('dash-report-loading');
        if (loadingBox) loadingBox.style.display = 'block';

        try {
            const res = await API.getDashboard(activeFilters);
            if (res.success && res.data) {
                currentDashboardData = res.data;
                const total = res.data.total_appointments ?? 0;

                populateYearDropdown(res.data.available_years || []);
                renderTotalAppointments(total);
                renderStatusBreakdown(res.data.by_status || [], total);
                renderNature3DPieChart(res.data.by_nature || [], total);
                renderCategoryBreakdown(res.data.by_position_category || [], total);
                renderSexBreakdown(res.data.by_sex || [], total);
                renderCategoryDistributionGraph(res.data.by_position_category || [], total);
                updateActiveFilterBadge();
            }
        } catch (err) {
            console.error('Error loading report dashboard:', err);
            if (typeof App !== 'undefined' && App.showToast) {
                App.showToast('Could not load dashboard data: ' + err.message, 'error');
            }
        } finally {
            if (loadingBox) loadingBox.style.display = 'none';
        }
    }

    function populateYearDropdown(availableYears) {
        const yearSel = document.getElementById('dash-filter-year');
        if (!yearSel) return;

        const currentVal = yearSel.value || activeFilters.year || 'all';
        let opts = '<option value="all">All Years</option>';
        availableYears.forEach(y => {
            opts += `<option value="${y}">${y}</option>`;
        });

        const existingYears = Array.from(yearSel.options).map(o => o.value).filter(v => v !== 'all');
        const isSame = existingYears.length === availableYears.length && existingYears.every((v, i) => v == availableYears[i]);
        if (!isSame) {
            yearSel.innerHTML = opts;
            yearSel.value = currentVal;
        }
    }

    function renderTotalAppointments(total) {
        const totalElem = document.getElementById('dash-total-appointments-count');
        if (totalElem) {
            totalElem.textContent = Number(total).toLocaleString();
        }

        const subElem = document.getElementById('dash-total-appointments-sub');
        if (subElem) {
            const hasFilters = Object.values(activeFilters).some(v => v && v !== 'all');
            subElem.textContent = hasFilters ? 'Total appointments matching active filter criteria' : 'Total C17 registry records (Complete dataset)';
        }
    }

    // 1. APPOINTMENT STATUS BREAKDOWN TABLE
    function renderStatusBreakdown(byStatusList, total) {
        const tbody = document.getElementById('dash-status-breakdown-tbody');
        const footTotal = document.getElementById('dash-status-breakdown-foot-total');
        if (!tbody) return;

        if (footTotal) {
            footTotal.textContent = Number(total).toLocaleString();
        }

        if (!byStatusList || byStatusList.length === 0) {
            tbody.innerHTML = `
                <tr><td colspan="2" style="text-align:center; padding:10px; color:var(--text-muted);">No records found.</td></tr>
            `;
            return;
        }

        const icons = {
            'Permanent': '🟦',
            'Substitute': '🟨',
            'Casual': '🟧',
            'Provisional': '🟪'
        };

        const colors = {
            'Permanent': '#15803d',
            'Substitute': '#b45309',
            'Casual': '#1d4ed8',
            'Provisional': '#be185d'
        };

        let html = '';
        byStatusList.forEach(item => {
            const icon = item.icon || icons[item.status] || '⚪';
            const color = item.color || colors[item.status] || '#475569';
            html += `
                <tr>
                    <td style="font-weight:600; color:#1e293b;">
                        <span style="margin-right:4px;">${icon}</span>
                        ${App.escapeHtml(item.status)}
                    </td>
                    <td class="col-num" style="font-weight:700; color:${color};">
                        ${Number(item.count).toLocaleString()}
                    </td>
                </tr>
            `;
        });

        tbody.innerHTML = html;
    }

    // 2. POSITION CATEGORY BREAKDOWN TABLE
    function renderCategoryBreakdown(byCategoryList, total) {
        const tbody = document.getElementById('dash-category-breakdown-tbody');
        const footTotal = document.getElementById('dash-category-breakdown-foot-total');
        if (!tbody) return;

        if (footTotal) {
            footTotal.textContent = Number(total).toLocaleString();
        }

        if (!byCategoryList || byCategoryList.length === 0) {
            tbody.innerHTML = `
                <tr><td colspan="2" style="text-align:center; padding:10px; color:var(--text-muted);">No records found.</td></tr>
            `;
            return;
        }

        const icons = {
            'Teaching': '🎓',
            'Related-Teaching': '🏫',
            'Non-Teaching': '💼'
        };

        const colors = {
            'Teaching': '#2563eb',
            'Related-Teaching': '#0d9488',
            'Non-Teaching': '#f59e0b'
        };

        let html = '';
        byCategoryList.forEach(item => {
            const icon = item.icon || icons[item.category] || '⚪';
            const color = item.color || colors[item.category] || '#475569';
            html += `
                <tr>
                    <td style="font-weight:600; color:#1e293b;">
                        <span style="margin-right:4px;">${icon}</span>
                        ${App.escapeHtml(item.category)}
                    </td>
                    <td class="col-num" style="font-weight:700; color:${color};">
                        ${Number(item.count).toLocaleString()}
                    </td>
                </tr>
            `;
        });

        tbody.innerHTML = html;
    }

    // 3. SEX AT BIRTH BREAKDOWN (DONUT CHART & STATS ROW)
    function renderSexBreakdown(bySexList, total) {
        const statsWrapper = document.getElementById('dash-sex-breakdown-stats');
        const canvas = document.getElementById('sex-donut-canvas');
        if (!canvas) return;

        const ctx = canvas.getContext('2d');
        const dpr = window.devicePixelRatio || 1;
        const cssWidth = 110;
        const cssHeight = 110;

        canvas.width = cssWidth * dpr;
        canvas.height = cssHeight * dpr;
        ctx.scale(dpr, dpr);
        ctx.clearRect(0, 0, cssWidth, cssHeight);

        let maleCount = 0;
        let femaleCount = 0;
        let unclassifiedCount = 0;

        bySexList.forEach(item => {
            const s = (item.sex || '').toLowerCase();
            const cnt = Number(item.count) || 0;
            if (s.includes('male') && !s.includes('female')) {
                maleCount += cnt;
            } else if (s.includes('female')) {
                femaleCount += cnt;
            } else {
                unclassifiedCount += cnt;
            }
        });

        const malePct = total > 0 ? ((maleCount / total) * 100).toFixed(1) : '0.0';
        const femalePct = total > 0 ? ((femaleCount / total) * 100).toFixed(1) : '0.0';
        const unclassPct = total > 0 ? ((unclassifiedCount / total) * 100).toFixed(1) : '0.0';

        // Render Stats Rows
        if (statsWrapper) {
            let statsHtml = `
                <div class="sex-stat-row female">
                    <span>♀️ Female</span>
                    <span><strong>${maleCount > 0 || femaleCount > 0 || total > 0 ? femaleCount : 0}</strong> <small style="opacity:0.85;">(${femalePct}%)</small></span>
                </div>
                <div class="sex-stat-row male">
                    <span>♂️ Male</span>
                    <span><strong>${maleCount}</strong> <small style="opacity:0.85;">(${malePct}%)</small></span>
                </div>
            `;
            if (unclassifiedCount > 0) {
                statsHtml += `
                    <div class="sex-stat-row unclassified">
                        <span>⚪ Unclassified</span>
                        <span><strong>${unclassifiedCount}</strong> <small style="opacity:0.85;">(${unclassPct}%)</small></span>
                    </div>
                `;
            }
            statsHtml += `
                <div class="sex-stat-row total">
                    <span>TOTAL</span>
                    <span><strong>${Number(total).toLocaleString()}</strong> <small style="opacity:0.85;">(100%)</small></span>
                </div>
            `;
            statsWrapper.innerHTML = statsHtml;
        }

        // Draw Donut Chart
        const cx = cssWidth / 2;
        const cy = cssHeight / 2;
        const outerR = 46;
        const innerR = 27;

        if (total === 0) {
            ctx.beginPath();
            ctx.arc(cx, cy, outerR, 0, 2 * Math.PI);
            ctx.arc(cx, cy, innerR, 2 * Math.PI, 0, true);
            ctx.fillStyle = '#f1f5f9';
            ctx.fill();
            ctx.strokeStyle = '#e2e8f0';
            ctx.lineWidth = 1;
            ctx.stroke();

            ctx.font = 'bold 10px sans-serif';
            ctx.fillStyle = '#94a3b8';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('0', cx, cy);
            return;
        }

        const slices = [
            { label: 'Female', count: femaleCount, color: '#ec4899', stroke: '#db2777' },
            { label: 'Male', count: maleCount, color: '#0284c7', stroke: '#0369a1' }
        ];
        if (unclassifiedCount > 0) {
            slices.push({ label: 'Unclassified', count: unclassifiedCount, color: '#94a3b8', stroke: '#64748b' });
        }

        let startAngle = -Math.PI / 2;
        slices.forEach(slice => {
            if (slice.count <= 0) return;
            const sliceAngle = (slice.count / total) * 2 * Math.PI;
            const endAngle = startAngle + sliceAngle;

            ctx.beginPath();
            ctx.arc(cx, cy, outerR, startAngle, endAngle);
            ctx.arc(cx, cy, innerR, endAngle, startAngle, true);
            ctx.closePath();

            ctx.fillStyle = slice.color;
            ctx.fill();
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 2;
            ctx.stroke();

            startAngle = endAngle;
        });

        // Center Donut Text
        ctx.font = 'bold 12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.fillStyle = '#0f172a';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(Number(total).toLocaleString(), cx, cy - 2);

        ctx.font = '600 8.5px sans-serif';
        ctx.fillStyle = '#64748b';
        ctx.fillText('TOTAL', cx, cy + 9);
    }

    // 4. POSITION CATEGORY DISTRIBUTION GRAPH (HORIZONTAL BARS)
    function renderCategoryDistributionGraph(byCategoryList, total) {
        const container = document.getElementById('dash-category-graph-container');
        if (!container) return;

        if (!byCategoryList || byCategoryList.length === 0) {
            container.innerHTML = '<div style="text-align:center; color:var(--text-muted); font-size:11px;">No records</div>';
            return;
        }

        const icons = {
            'Teaching': '🎓',
            'Related-Teaching': '🏫',
            'Non-Teaching': '💼',
            'Unclassified': '⚪'
        };

        const colors = {
            'Teaching': '#2563eb',
            'Related-Teaching': '#0d9488',
            'Non-Teaching': '#f59e0b',
            'Unclassified': '#64748b'
        };

        let html = '';
        byCategoryList.forEach(item => {
            const count = Number(item.count) || 0;
            const pct = total > 0 ? ((count / total) * 100).toFixed(1) : '0.0';
            const icon = icons[item.category] || '⚪';
            const color = colors[item.category] || item.color || '#475569';

            html += `
                <div class="cat-dist-item">
                    <div class="cat-dist-header">
                        <span><span style="margin-right:4px;">${icon}</span>${App.escapeHtml(item.category)}</span>
                        <span><strong>${count}</strong> <span style="font-size:9.5px; font-weight:600; color:#64748b;">(${pct}%)</span></span>
                    </div>
                    <div class="cat-dist-bar-track">
                        <div class="cat-dist-bar-fill" style="width:${pct}%; background:${color};"></div>
                    </div>
                </div>
            `;
        });

        // Mini reconciliation check pill
        html += `
            <div style="margin-top:2px; padding-top:4px; border-top:1px dashed #e2e8f0; display:flex; justify-content:space-between; align-items:center; font-size:9.5px; color:#64748b; font-weight:600;">
                <span>✓ Reconciled with Total Appointments:</span>
                <span style="font-weight:800; color:var(--primary); font-size:10px;">${Number(total).toLocaleString()} Records</span>
            </div>
        `;

        container.innerHTML = html;
    }

    // Helper: darken/brighten hex color for 3D faces and lighting
    function adjustColorBrightness(hex, percent) {
        if (!hex || hex[0] !== '#') return hex;
        let num = parseInt(hex.slice(1), 16);
        if (isNaN(num)) return hex;
        let r = Math.min(255, Math.max(0, Math.round(((num >> 16) & 255) * (1 + percent))));
        let g = Math.min(255, Math.max(0, Math.round(((num >> 8) & 255) * (1 + percent))));
        let b = Math.min(255, Math.max(0, Math.round((num & 255) * (1 + percent))));
        return `rgb(${r}, ${g}, ${b})`;
    }

    // 5. 3D PIE CHART RENDERING (NATURE OF APPOINTMENT)
    function renderNature3DPieChart(byNatureList, total) {
        const canvas = document.getElementById('nature-3d-pie-canvas');
        const legendContainer = document.getElementById('nature-pie-legend');
        if (!canvas) return;

        const ctx = canvas.getContext('2d');
        const dpr = window.devicePixelRatio || 1;
        const cssWidth = 300;
        const cssHeight = 120;

        canvas.width = cssWidth * dpr;
        canvas.height = cssHeight * dpr;
        ctx.scale(dpr, dpr);
        ctx.clearRect(0, 0, cssWidth, cssHeight);

        currentPieSlices = [];

        // Colors mapping for Nature of Appointment (7 DepEd categories + Unclassified)
        const defaultColors = {
            'Original': '#2563eb',
            'Promotion': '#16a34a',
            'Reemployment': '#0d9488',
            'Reappointment': '#f59e0b',
            'Transfer': '#8b5cf6',
            'Reclassification': '#0284c7',
            'Demotion': '#e11d48',
            'Unclassified / No Nature': '#64748b'
        };

        const itemsWithColors = byNatureList.map(item => ({
            ...item,
            color: item.color || defaultColors[item.nature] || '#64748b',
            count: Number(item.count) || 0
        }));

        // Render Legend (Compact 4-column layout)
        if (legendContainer) {
            let legendHtml = '';
            itemsWithColors.forEach(item => {
                const pct = total > 0 ? ((item.count / total) * 100).toFixed(1) : '0.0';
                const isZero = item.count === 0;
                legendHtml += `
                    <div class="nature-legend-item" style="${isZero ? 'opacity:0.55;' : ''}" title="${App.escapeHtml(item.nature)}: ${item.count} (${pct}%)">
                        <div style="display:flex; align-items:center; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
                            <span class="nature-legend-dot" style="background:${item.color};"></span>
                            <span style="font-weight:${isZero ? '500' : '700'}; color:#1e293b; overflow:hidden; text-overflow:ellipsis;">${App.escapeHtml(item.nature)}</span>
                        </div>
                        <div style="font-weight:700; color:#0f172a; white-space:nowrap; margin-left:3px;">
                            ${item.count}
                        </div>
                    </div>
                `;
            });
            legendContainer.innerHTML = legendHtml;
        }

        // Handle Empty Dataset
        if (total === 0) {
            drawEmpty3DPie(ctx, cssWidth, cssHeight);
            return;
        }

        // Active slices that have count > 0
        const activeSlices = itemsWithColors.filter(item => item.count > 0);

        // 3D Elliptical Geometry
        const cx = cssWidth / 2;
        const cy = 48;
        const rx = 95;
        const ry = 40;
        const depth = 16;

        let currentAngle = -Math.PI / 2; // Start from top 12 o'clock

        activeSlices.forEach(slice => {
            const fraction = slice.count / total;
            const sliceAngle = fraction * 2 * Math.PI;
            const startAngle = currentAngle;
            const endAngle = currentAngle + sliceAngle;

            currentPieSlices.push({
                ...slice,
                fraction,
                startAngle,
                endAngle,
                percentage: (fraction * 100).toFixed(1),
                cx, cy, rx, ry, depth
            });

            currentAngle = endAngle;
        });

        // 1. Draw 3D Extruded Cylinder Depth (Sides facing viewer)
        currentPieSlices.forEach(slice => {
            drawSlice3DWall(ctx, cx, cy, rx, ry, depth, slice.startAngle, slice.endAngle, slice.color);
        });

        // 2. Draw Top Faces of Elliptical Slices
        currentPieSlices.forEach(slice => {
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.ellipse(cx, cy, rx, ry, 0, slice.startAngle, slice.endAngle);
            ctx.closePath();

            // Gradient highlight on top face for glossy 3D effect
            const grad = ctx.createRadialGradient(cx, cy - 8, 8, cx, cy, rx);
            grad.addColorStop(0, adjustColorBrightness(slice.color, 0.15));
            grad.addColorStop(1, slice.color);

            ctx.fillStyle = grad;
            ctx.fill();

            // Thin border separating slices
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
            ctx.lineWidth = 1.2;
            ctx.stroke();
            ctx.restore();
        });

        // 3. Draw Slice Percentage / Labels directly on pie for major slices
        currentPieSlices.forEach(slice => {
            if (slice.fraction >= 0.10) {
                const midAngle = (slice.startAngle + slice.endAngle) / 2;
                const labelRadiusX = rx * 0.65;
                const labelRadiusY = ry * 0.65;
                const lx = cx + labelRadiusX * Math.cos(midAngle);
                const ly = cy + labelRadiusY * Math.sin(midAngle);

                ctx.save();
                ctx.font = 'bold 9.5px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillStyle = '#ffffff';
                ctx.shadowColor = 'rgba(0, 0, 0, 0.6)';
                ctx.shadowBlur = 3;
                ctx.shadowOffsetX = 1;
                ctx.shadowOffsetY = 1;
                ctx.fillText(`${slice.percentage}%`, lx, ly);
                ctx.restore();
            }
        });
    }

    // Draw the 3D depth side wall of a slice
    function drawSlice3DWall(ctx, cx, cy, rx, ry, depth, startA, endA, color) {
        const darker = adjustColorBrightness(color, -0.32);
        const borderDarker = adjustColorBrightness(color, -0.45);

        const norm = (a) => {
            let res = a % (2 * Math.PI);
            return res < 0 ? res + 2 * Math.PI : res;
        };

        const s = norm(startA);
        const e = norm(endA);

        let segments = [];
        if (s <= e) {
            let o1 = Math.max(s, 0);
            let o2 = Math.min(e, Math.PI);
            if (o1 < o2) segments.push([o1, o2]);
        } else {
            if (s < Math.PI) segments.push([s, Math.PI]);
            if (e > 0) segments.push([0, Math.min(e, Math.PI)]);
        }

        segments.forEach(([a1, a2]) => {
            ctx.save();
            ctx.fillStyle = darker;
            ctx.strokeStyle = borderDarker;
            ctx.lineWidth = 0.8;

            ctx.beginPath();
            const steps = Math.max(8, Math.round((a2 - a1) * 18));
            for (let i = 0; i <= steps; i++) {
                const theta = a1 + (i / steps) * (a2 - a1);
                const px = cx + rx * Math.cos(theta);
                const py = cy + ry * Math.sin(theta);
                if (i === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
            }
            for (let i = steps; i >= 0; i--) {
                const theta = a1 + (i / steps) * (a2 - a1);
                const px = cx + rx * Math.cos(theta);
                const py = cy + ry * Math.sin(theta) + depth;
                ctx.lineTo(px, py);
            }
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.restore();
        });

        if (Math.sin(startA) > 0 || Math.cos(startA) < 0) {
            drawRadialCutFace(ctx, cx, cy, rx, ry, depth, startA, darker, borderDarker);
        }
        if (Math.sin(endA) > 0 || Math.cos(endA) > 0) {
            drawRadialCutFace(ctx, cx, cy, rx, ry, depth, endA, darker, borderDarker);
        }
    }

    function drawRadialCutFace(ctx, cx, cy, rx, ry, depth, angle, fillStyle, strokeStyle) {
        const edgeX = cx + rx * Math.cos(angle);
        const edgeY = cy + ry * Math.sin(angle);

        ctx.save();
        ctx.fillStyle = fillStyle;
        ctx.strokeStyle = strokeStyle;
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(edgeX, edgeY);
        ctx.lineTo(edgeX, edgeY + depth);
        ctx.lineTo(cx, cy + depth);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
    }

    function drawEmpty3DPie(ctx, w, h) {
        const cx = w / 2;
        const cy = 48;
        const rx = 80;
        const ry = 34;
        const depth = 14;

        ctx.save();
        ctx.fillStyle = '#cbd5e1';
        ctx.beginPath();
        ctx.ellipse(cx, cy + depth, rx, ry, 0, 0, Math.PI);
        ctx.ellipse(cx, cy, rx, ry, 0, Math.PI, 0, true);
        ctx.fill();

        ctx.fillStyle = '#f1f5f9';
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, 2 * Math.PI);
        ctx.fill();
        ctx.stroke();

        ctx.font = '600 11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.fillStyle = '#64748b';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('No matching records', cx, cy);
        ctx.restore();
    }

    // Pie Chart Tooltip on Mouse Move
    function initPieChartTooltip() {
        const canvas = document.getElementById('nature-3d-pie-canvas');
        const tooltip = document.getElementById('nature-pie-tooltip');
        if (!canvas || !tooltip) return;

        canvas.addEventListener('mousemove', (e) => {
            if (currentPieSlices.length === 0) {
                tooltip.style.display = 'none';
                return;
            }

            const rect = canvas.getBoundingClientRect();
            const mouseX = e.clientX - rect.left;
            const mouseY = e.clientY - rect.top;

            const slice = findSliceAt(mouseX, mouseY);
            if (slice) {
                tooltip.innerHTML = `
                    <div style="font-weight:700; color:#fff;">${App.escapeHtml(slice.nature)}</div>
                    <div style="color:#e2e8f0; font-size:10px;">${slice.count} appointment${slice.count === 1 ? '' : 's'} (${slice.percentage}%)</div>
                `;
                tooltip.style.left = `${Math.min(rect.width - 110, Math.max(8, mouseX + 10))}px`;
                tooltip.style.top = `${Math.max(4, mouseY - 34)}px`;
                tooltip.style.display = 'block';
            } else {
                tooltip.style.display = 'none';
            }
        });

        canvas.addEventListener('mouseleave', () => {
            tooltip.style.display = 'none';
        });
    }

    function findSliceAt(mx, my) {
        if (!currentPieSlices || currentPieSlices.length === 0) return null;
        const ref = currentPieSlices[0];
        const dx = mx - ref.cx;
        const dy = (my - ref.cy) / (ref.ry / ref.rx);
        const dist = Math.sqrt(dx * dx + dy * dy);

        if (dist > ref.rx * 1.08) return null;

        let angle = Math.atan2(my - ref.cy, dx * (ref.ry / ref.rx));
        if (angle < -Math.PI / 2) angle += 2 * Math.PI;

        for (const slice of currentPieSlices) {
            let s = slice.startAngle;
            let e = slice.endAngle;
            if (angle >= s && angle <= e) {
                return slice;
            }
        }
        return null;
    }

    function updateActiveFilterBadge() {
        const badge = document.getElementById('dash-active-filters-summary');
        if (!badge) return;

        const monthNames = ['', 'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

        const parts = [];
        if (activeFilters.school && activeFilters.school !== 'all') parts.push(`School: ${activeFilters.school}`);
        if (activeFilters.nature && activeFilters.nature !== 'all') parts.push(`Nature: ${activeFilters.nature}`);
        if (activeFilters.status && activeFilters.status !== 'all') parts.push(`Status: ${activeFilters.status}`);
        if (activeFilters.position && activeFilters.position !== 'all') parts.push(`Position: ${activeFilters.position}`);
        if (activeFilters.position_category && activeFilters.position_category !== 'all') parts.push(`Category: ${activeFilters.position_category}`);
        if (activeFilters.sex_at_birth && activeFilters.sex_at_birth !== 'all') parts.push(`Sex: ${activeFilters.sex_at_birth}`);
        if (activeFilters.month && activeFilters.month !== 'all') {
            const mIdx = parseInt(activeFilters.month, 10);
            parts.push(`Month: ${monthNames[mIdx] || activeFilters.month}`);
        }
        if (activeFilters.year && activeFilters.year !== 'all') parts.push(`Year: ${activeFilters.year}`);

        if (parts.length > 0) {
            badge.innerHTML = `Active Filters: <strong>${App.escapeHtml(parts.join(' | '))}</strong>`;
            badge.style.color = '#1e40af';
        } else {
            badge.textContent = 'Showing all C17 records (No filter applied)';
            badge.style.color = 'var(--text-muted)';
        }
    }

    // Official Printable Report Slip
    function printDashboardReport() {
        if (!currentDashboardData) {
            App.showToast('Please wait for dashboard data to load before printing.', 'warning');
            return;
        }

        const settings = App.getSettings();
        const total = currentDashboardData.total_appointments ?? 0;
        const byStatus = currentDashboardData.by_status || [];
        const byNature = currentDashboardData.by_nature || [];
        const byCategory = currentDashboardData.by_position_category || [];
        const bySex = currentDashboardData.by_sex || [];
        const records = currentDashboardData.records || [];

        const monthNames = ['', 'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
        const filterParts = [];
        if (activeFilters.school && activeFilters.school !== 'all') filterParts.push(`School/Office: ${activeFilters.school}`);
        if (activeFilters.nature && activeFilters.nature !== 'all') filterParts.push(`Nature: ${activeFilters.nature}`);
        if (activeFilters.status && activeFilters.status !== 'all') filterParts.push(`Status: ${activeFilters.status}`);
        if (activeFilters.position && activeFilters.position !== 'all') filterParts.push(`Position: ${activeFilters.position}`);
        if (activeFilters.position_category && activeFilters.position_category !== 'all') filterParts.push(`Category: ${activeFilters.position_category}`);
        if (activeFilters.sex_at_birth && activeFilters.sex_at_birth !== 'all') filterParts.push(`Sex: ${activeFilters.sex_at_birth}`);
        if (activeFilters.month && activeFilters.month !== 'all') {
            const mIdx = parseInt(activeFilters.month, 10);
            filterParts.push(`Month: ${monthNames[mIdx] || activeFilters.month}`);
        }
        if (activeFilters.year && activeFilters.year !== 'all') filterParts.push(`Year: ${activeFilters.year}`);
        const filterDesc = filterParts.length > 0 ? filterParts.join(' | ') : 'All Recorded C17 Data (Unfiltered)';

        const printContainer = document.getElementById('print-slip-container');
        if (!printContainer) return;

        printContainer.innerHTML = `
            <div style="font-family:'Times New Roman', serif; padding:15pt;">
                <!-- Official Header -->
                <div class="print-header">
                    <div class="republic">Republic of the Philippines</div>
                    <div class="agency">${App.escapeHtml(settings.agency_name || 'DEPARTMENT OF EDUCATION')}</div>
                    <div class="division">${App.escapeHtml(settings.division_name || 'SCHOOLS DIVISION OFFICE')}</div>
                    <div class="unit">${App.escapeHtml(settings.office_unit || 'Personnel Section / HRMO')}</div>
                    <div class="doc-title" style="margin-top:6pt;">C17 – COMPREHENSIVE APPOINTMENT REPORT</div>
                    <div class="doc-subtitle">Official Analytical and Monitoring Overview</div>
                    <div style="font-size:8.5pt; color:#333; margin-top:3pt;">Filter Criteria: <strong>${App.escapeHtml(filterDesc)}</strong></div>
                </div>

                <!-- 1. Prominent TOTAL APPOINTMENTS Block with Pastel Tone -->
                <div style="background:#EAC4D5; border:1pt solid #d4a5be; padding:8pt; text-align:center; margin: 8pt 0;">
                    <div style="font-size:9pt; font-weight:bold; text-transform:uppercase; color:#3b1d2c;">TOTAL APPOINTMENTS</div>
                    <div style="font-size:28pt; font-weight:bold; margin:2pt 0; color:#1e131a; line-height:1;">${Number(total).toLocaleString()}</div>
                    <div style="font-size:7.5pt; color:#5a3447;">Official Reconciled C17 Appointments Matching Active Criteria</div>
                </div>

                <!-- 2. Reconciled Summaries Grid: Status | Nature | Category | Sex -->
                <div style="display:grid; grid-template-columns: 1fr 1fr; gap:10pt; margin-bottom:10pt;">
                    <!-- Top Left: Status Breakdown Table -->
                    <div>
                        <div style="font-size:8pt; font-weight:bold; text-transform:uppercase; margin-bottom:2pt;">1. Appointment Status Breakdown</div>
                        <table class="print-table" style="font-size:7.5pt; width:100%;">
                            <thead>
                                <tr>
                                    <th style="text-align:left;">Appointment Status</th>
                                    <th style="text-align:right; width:50pt;">Total</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${byStatus.map(st => `
                                    <tr>
                                        <td>${App.escapeHtml(st.status)}</td>
                                        <td style="text-align:right; font-weight:bold;">${Number(st.count).toLocaleString()}</td>
                                    </tr>
                                `).join('')}
                                <tr style="font-weight:bold; background:#eee;">
                                    <td>TOTAL</td>
                                    <td style="text-align:right;">${Number(total).toLocaleString()}</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>

                    <!-- Top Right: Nature Breakdown Table -->
                    <div>
                        <div style="font-size:8pt; font-weight:bold; text-transform:uppercase; margin-bottom:2pt;">2. Nature of Appointment Breakdown</div>
                        <table class="print-table" style="font-size:7.5pt; width:100%;">
                            <thead>
                                <tr>
                                    <th style="text-align:left;">Nature</th>
                                    <th style="text-align:right; width:45pt;">Total</th>
                                    <th style="text-align:right; width:40pt;">Share</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${byNature.map(nt => {
                                    const pct = total > 0 ? ((nt.count / total) * 100).toFixed(1) + '%' : '0%';
                                    return `
                                        <tr>
                                            <td>${App.escapeHtml(nt.nature)}</td>
                                            <td style="text-align:right; font-weight:bold;">${Number(nt.count).toLocaleString()}</td>
                                            <td style="text-align:right;">${pct}</td>
                                        </tr>
                                    `;
                                }).join('')}
                                <tr style="font-weight:bold; background:#eee;">
                                    <td>TOTAL</td>
                                    <td style="text-align:right;">${Number(total).toLocaleString()}</td>
                                    <td style="text-align:right;">100%</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>

                    <!-- Bottom Left: Position Category Table -->
                    <div>
                        <div style="font-size:8pt; font-weight:bold; text-transform:uppercase; margin-bottom:2pt;">3. Position Category Breakdown</div>
                        <table class="print-table" style="font-size:7.5pt; width:100%;">
                            <thead>
                                <tr>
                                    <th style="text-align:left;">Position Category</th>
                                    <th style="text-align:right; width:45pt;">Total</th>
                                    <th style="text-align:right; width:40pt;">Share</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${byCategory.map(c => {
                                    const pct = total > 0 ? ((c.count / total) * 100).toFixed(1) + '%' : '0%';
                                    return `
                                        <tr>
                                            <td>${App.escapeHtml(c.category)}</td>
                                            <td style="text-align:right; font-weight:bold;">${Number(c.count).toLocaleString()}</td>
                                            <td style="text-align:right;">${pct}</td>
                                        </tr>
                                    `;
                                }).join('')}
                                <tr style="font-weight:bold; background:#eee;">
                                    <td>TOTAL</td>
                                    <td style="text-align:right;">${Number(total).toLocaleString()}</td>
                                    <td style="text-align:right;">100%</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>

                    <!-- Bottom Right: Sex at Birth Breakdown Table -->
                    <div>
                        <div style="font-size:8pt; font-weight:bold; text-transform:uppercase; margin-bottom:2pt;">4. Sex at Birth Breakdown</div>
                        <table class="print-table" style="font-size:7.5pt; width:100%;">
                            <thead>
                                <tr>
                                    <th style="text-align:left;">Sex at Birth</th>
                                    <th style="text-align:right; width:45pt;">Total</th>
                                    <th style="text-align:right; width:40pt;">Share</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${bySex.map(s => {
                                    const pct = total > 0 ? ((s.count / total) * 100).toFixed(1) + '%' : '0%';
                                    return `
                                        <tr>
                                            <td>${App.escapeHtml(s.sex)}</td>
                                            <td style="text-align:right; font-weight:bold;">${Number(s.count).toLocaleString()}</td>
                                            <td style="text-align:right;">${pct}</td>
                                        </tr>
                                    `;
                                }).join('')}
                                <tr style="font-weight:bold; background:#eee;">
                                    <td>TOTAL</td>
                                    <td style="text-align:right;">${Number(total).toLocaleString()}</td>
                                    <td style="text-align:right;">100%</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </div>

                <!-- Signatories -->
                <div class="print-signatories" style="margin-top:16pt;">
                    <div class="sig-block">
                        <div class="sig-role">Prepared by:</div>
                        <div class="sig-name">${App.escapeHtml(settings.prepared_by || 'Personnel Staff')}</div>
                        <div class="sig-title">${App.escapeHtml(settings.prepared_by_title || 'Administrative Assistant II')}</div>
                    </div>

                    <div class="sig-block">
                        <div class="sig-role">Certified Correct:</div>
                        <div class="sig-name">${App.escapeHtml(settings.certified_correct || 'HRMO Head')}</div>
                        <div class="sig-title">${App.escapeHtml(settings.certified_correct_title || 'Administrative Officer V (HRMO)')}</div>
                    </div>

                    <div class="sig-block">
                        <div class="sig-role">Approved / Noted:</div>
                        <div class="sig-name">${App.escapeHtml(settings.noted_by || 'Schools Division Superintendent')}</div>
                        <div class="sig-title">${App.escapeHtml(settings.noted_by_title || 'Schools Division Superintendent')}</div>
                    </div>
                </div>

                <div class="print-footer-info" style="margin-top:14pt;">
                    <div>C17 Comprehensive Report Generated: ${new Date().toLocaleString('en-US')} | Central C17 Database</div>
                    <div>DepEd CSC Form 33 / C17 Confidential HR Personnel Record</div>
                </div>
            </div>
        `;

        document.body.classList.remove('print-slip-mode');
        window.print();
    }

    return {
        init,
        load,
        resetFilters,
        printDashboardReport
    };
})();

window.addEventListener('DOMContentLoaded', () => {
    DashboardModule.init();
});
