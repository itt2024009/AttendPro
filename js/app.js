/**
 * AttendPro — Multi-Organization Smart Attendance Management System
 * Main Application Controller & Views (Desktop + Mobile Responsive)
 */
(function (global) {
  'use strict';

  var U = global.AttendProUtils;
  var S = global.AttendProStore;
  var E = global.AttendProExport;
  var QR = global.AttendProQR;

  var state = {
    currentUserId: null,
    activeView: 'dashboard',
    sidebarOpen: false,
    qrTimerId: null,
    clockTimerId: null,
    attFilterDate: U.todayISO(),
    attFilterStatus: 'ALL',
    attSearch: '',
    reportType: 'daily',
    reportDate: U.todayISO(),
    reportMonth: U.todayISO().slice(0, 7),
    reportYear: U.todayISO().slice(0, 4),
    reportEmpId: '',
    reportDeptId: ''
  };

  /* -------------------- Helper Lookups (Multi-Tenant Isolated) -------------------- */

  function getCurrentUser() {
    if (!state.currentUserId) return null;
    var db = S.getDB();
    return db.users.find(function (u) { return u.id === state.currentUserId; }) || null;
  }

  function getOrg(orgId) {
    if (!orgId) return null;
    return S.getDB().organizations.find(function (o) { return o.id === orgId; }) || null;
  }

  function getOrgEmployees(orgId) {
    return S.getDB().users.filter(function (u) {
      return u.organizationId === orgId && u.role === 'employee';
    });
  }

  function getDeptName(deptId) {
    if (!deptId) return '-';
    var d = S.getDB().departments.find(function (x) { return x.id === deptId; });
    return d ? d.name : '-';
  }

  function getShiftName(shiftId) {
    if (!shiftId) return '-';
    var sh = S.getDB().shifts.find(function (x) { return x.id === shiftId; });
    return sh ? sh.name + ' (' + U.formatTime12(sh.startTime) + ' - ' + U.formatTime12(sh.endTime) + ')' : '-';
  }

  /**
   * Deterministic time-window QR token so Admin Kiosk & Employee Mobile match automatically
   */
  function generateDynamicQRToken(orgId, intervalSec, offsetStep) {
    var sec = intervalSec || 30;
    var step = Math.floor(Date.now() / (sec * 1000)) + (offsetStep || 0);
    var seedStr = orgId + ':' + step + ':ATTENDPRO';
    var hash = 5381;
    for (var i = 0; i < seedStr.length; i++) {
      hash = ((hash << 5) + hash + seedStr.charCodeAt(i)) >>> 0;
    }
    var code = String(hash % 1000000).padStart(6, '0');
    var orgTag = orgId.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6);
    return 'AP-' + orgTag + '-' + code;
  }

  function getQRSecondsRemaining(intervalSec) {
    var sec = intervalSec || 30;
    var elapsed = Math.floor(Date.now() / 1000) % sec;
    return sec - elapsed;
  }

  function validateDynamicQRToken(orgId, inputToken, intervalSec) {
    var clean = (inputToken || '').trim().toUpperCase();
    if (!clean) return false;
    var current = generateDynamicQRToken(orgId, intervalSec, 0);
    var prev = generateDynamicQRToken(orgId, intervalSec, -1); // 1-window grace for clock skew
    return clean === current || clean === prev;
  }

  /* -------------------- Modal & Theme Helpers -------------------- */

  function openModal(title, bodyHtml) {
    var root = document.getElementById('modal-root');
    root.innerHTML =
      '<div class="modal-backdrop" id="modal-backdrop">' +
      '<div class="modal-dialog" role="dialog" aria-modal="true">' +
      '<div class="modal-header">' +
      '<h3>' + U.esc(title) + '</h3>' +
      '<button class="modal-close" id="modal-close-btn" aria-label="Close">&times;</button>' +
      '</div>' +
      '<div class="modal-body">' + bodyHtml + '</div>' +
      '</div></div>';

    document.getElementById('modal-close-btn').onclick = closeModal;
    document.getElementById('modal-backdrop').onclick = function (e) {
      if (e.target.id === 'modal-backdrop') closeModal();
    };
  }

  function closeModal() {
    var root = document.getElementById('modal-root');
    if (root) root.innerHTML = '';
  }

  function clearTimers() {
    if (state.qrTimerId) {
      clearInterval(state.qrTimerId);
      state.qrTimerId = null;
    }
    if (state.clockTimerId) {
      clearInterval(state.clockTimerId);
      state.clockTimerId = null;
    }
  }

  function applyActiveUserTheme(user) {
    if (!user || !user.organizationId) {
      U.applyBrandTheme('#2563eb');
      return;
    }
    var org = getOrg(user.organizationId);
    U.applyBrandTheme(org ? org.themeColor : '#2563eb');
  }

  function renderOrgLogo(org, sizePx) {
    var sz = sizePx || 38;
    if (!org) {
      return '<div class="org-logo-badge" style="width:' + sz + 'px;height:' + sz + 'px;">AP</div>';
    }
    if (org.logoDataUrl) {
      return (
        '<div class="org-logo-badge" style="width:' + sz + 'px;height:' + sz + 'px;background:#fff;border:1px solid var(--border);">' +
        '<img src="' + U.esc(org.logoDataUrl) + '" alt="' + U.esc(org.name) + '" /></div>'
      );
    }
    var initials = org.name
      .split(/\s+/)
      .slice(0, 2)
      .map(function (w) { return w[0] || ''; })
      .join('')
      .toUpperCase();
    return (
      '<div class="org-logo-badge" style="width:' + sz + 'px;height:' + sz + 'px;background:' + U.esc(org.themeColor || '#2563eb') + ';">' +
      U.esc(initials || 'ORG') +
      '</div>'
    );
  }

  function readAndResizeLogoFile(file, callback) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function (e) {
      var img = new Image();
      img.onload = function () {
        var canvas = document.createElement('canvas');
        var max = 160;
        var scale = Math.min(max / img.width, max / img.height, 1);
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        var ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        callback(canvas.toDataURL('image/png'));
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  }

  /* -------------------- Auth & Routing -------------------- */

  function loginWithCredentials(email, password) {
    var db = S.getDB();
    var user = db.users.find(function (u) {
      return u.email.toLowerCase() === (email || '').trim().toLowerCase() && u.password === password;
    });

    if (!user) {
      U.toast('Invalid email or password.', 'error');
      return;
    }
    if (!user.active) {
      U.toast('Your account is currently deactivated. Contact your administrator.', 'error');
      return;
    }
    if (user.organizationId) {
      var org = getOrg(user.organizationId);
      if (!org || !org.active) {
        U.toast('This organization is currently deactivated by Super Admin.', 'error');
        return;
      }
      S.runAutoAbsent(user.organizationId);
    }

    state.currentUserId = user.id;
    state.activeView = 'dashboard';
    state.sidebarOpen = false;
    S.setSession(user.id);
    U.toast('Welcome, ' + user.name + '!', 'success');
    render();
  }

  function logout() {
    clearTimers();
    state.currentUserId = null;
    state.activeView = 'dashboard';
    S.setSession(null);
    U.applyBrandTheme('#2563eb');
    render();
  }

  function getNavItems(user) {
    if (user.role === 'super_admin') {
      return [
        { id: 'dashboard', label: 'Dashboard', icon: '📊', mobile: true },
        { id: 'organizations', label: 'Organizations', icon: '🏢', mobile: true },
        { id: 'admins', label: 'Org Admins', icon: '🛡️', mobile: true },
        { id: 'platform', label: 'Backup & Audit', icon: '⚙️', mobile: true }
      ];
    }
    if (user.role === 'org_admin') {
      var pendingLeaves = S.getDB().leaves.filter(function (l) {
        return l.organizationId === user.organizationId && l.status === 'Pending';
      }).length;
      return [
        { id: 'dashboard', label: 'Dashboard', icon: '📊', mobile: true },
        { id: 'attendance', label: 'Attendance', icon: '🕒', mobile: true },
        { id: 'qr_kiosk', label: 'QR Kiosk', icon: '📱', mobile: false },
        { id: 'employees', label: 'Employees', icon: '👥', mobile: true },
        { id: 'reports', label: 'Excel & PDF', icon: '📑', mobile: true },
        { id: 'leaves', label: 'Leaves & Holidays', icon: '🌴', badge: pendingLeaves, mobile: false },
        { id: 'structure', label: 'Depts & Shifts', icon: '🗂️', mobile: false },
        { id: 'att_settings', label: 'Time Rules', icon: '⏱️', mobile: false },
        { id: 'sec_settings', label: 'Wi-Fi / GPS / QR', icon: '🔒', mobile: false },
        { id: 'org_settings', label: 'Org & Profile', icon: '🎨', mobile: false }
      ];
    }
    // Employee
    var unread = S.getDB().notifications.filter(function (n) {
      return n.userId === user.id && !n.read;
    }).length;
    return [
      { id: 'dashboard', label: 'Dashboard', icon: '🏠', mobile: true },
      { id: 'my_attendance', label: 'My Attendance', icon: '📅', mobile: true },
      { id: 'leave_request', label: 'Leave Request', icon: '🌴', mobile: true },
      { id: 'notifications', label: 'Notifications', icon: '🔔', badge: unread, mobile: true },
      { id: 'profile', label: 'My Profile', icon: '👤', mobile: false }
    ];
  }

  /* -------------------- Login View -------------------- */

  function renderLogin() {
    U.applyBrandTheme('#2563eb');
    var syncInfo = S.isServerMode()
      ? '<span class="sync-pill"><span class="sync-dot"></span>Live Server Connected (Mobile & Desktop Sync)</span>'
      : '<span class="sync-pill"><span class="sync-dot" style="background:#f59e0b;"></span>Offline Browser Mode (LocalStorage)</span>';

    return (
      '<div class="auth-wrapper">' +
      '<div class="auth-card">' +
      '<div class="auth-hero">' +
      '<div>' +
      '<div class="auth-brand">' +
      '<div class="auth-brand-icon">AP</div>' +
      '<div><strong style="font-size:1.1rem;display:block;">AttendPro</strong><span style="font-size:0.78rem;opacity:0.8;">Smart Attendance System</span></div>' +
      '</div>' +
      '<h1 style="margin-top:26px;">Multi-Organization Smart Attendance Platform</h1>' +
      '<p>Built for Companies, Universities, Schools, and Offices. Custom branding, multi-layer Wi-Fi / GPS / Dynamic QR check-in, and colour-coded Excel reports.</p>' +
      '<ul class="auth-feature-list">' +
      '<li><span class="auth-feature-dot">✓</span>Multi-Tenant Isolation (Super Admin, Org Admin, Employee)</li>' +
      '<li><span class="auth-feature-dot">✓</span>Office IP, GPS Geofence & 30s Rotating QR Security</li>' +
      '<li><span class="auth-feature-dot">✓</span>Automated Late / Absent Rules & Colour-Coded Excel</li>' +
      '<li><span class="auth-feature-dot">✓</span>Responsive Mobile & Desktop Experience</li>' +
      '</ul>' +
      '</div>' +
      '<div>' + syncInfo + '</div>' +
      '</div>' +
      '<div class="auth-form-pane">' +
      '<h2>Sign in to AttendPro</h2>' +
      '<p class="auth-subtitle">Enter your organization credentials or use a quick demo role below.</p>' +
      '<form id="login-form">' +
      '<div class="form-group"><label class="form-label">Email Address</label>' +
      '<input type="email" id="login-email" class="form-control" placeholder="e.g. ahsan@abc.com" required /></div>' +
      '<div class="form-group"><label class="form-label">Password</label>' +
      '<input type="password" id="login-pass" class="form-control" placeholder="Enter password" required /></div>' +
      '<button type="submit" class="btn btn-primary btn-lg" style="width:100%;margin-top:6px;">Sign In</button>' +
      '</form>' +
      '<div class="demo-accounts-box">' +
      '<div class="demo-accounts-title">Quick 1-Click Demo Login</div>' +
      '<div class="demo-grid">' +
      '<button type="button" class="demo-btn" data-email="superadmin@attendpro.com" data-pass="admin123">' +
      '<strong>🛡️ Super Admin</strong><span>Full Platform Control</span></button>' +
      '<button type="button" class="demo-btn" data-email="admin@abc.com" data-pass="admin123">' +
      '<strong>🏢 ABC Tech Admin</strong><span>Blue Theme • Company</span></button>' +
      '<button type="button" class="demo-btn" data-email="admin@xyz.edu" data-pass="admin123">' +
      '<strong>🎓 XYZ Univ Admin</strong><span>Green Theme • University</span></button>' +
      '<button type="button" class="demo-btn" data-email="ahsan@abc.com" data-pass="emp123">' +
      '<strong>👤 Mohamed Ahsan</strong><span>Employee • Check-In/Out</span></button>' +
      '</div></div></div></div></div>'
    );
  }

  /* ==================== SUPER ADMIN VIEWS ==================== */

  function renderSuperAdminView(user) {
    var db = S.getDB();
    var view = state.activeView;

    if (view === 'dashboard') {
      var totalOrgs = db.organizations.length;
      var activeOrgs = db.organizations.filter(function (o) { return o.active; }).length;
      var totalEmps = db.users.filter(function (u) { return u.role === 'employee'; }).length;
      var totalAdmins = db.users.filter(function (u) { return u.role === 'org_admin'; }).length;
      var today = U.todayISO();
      var presentToday = db.attendance.filter(function (a) {
        return a.date === today && (a.status === 'Present' || a.status === 'Late');
      }).length;

      var orgRows = db.organizations.map(function (org) {
        var empCount = db.users.filter(function (u) {
          return u.organizationId === org.id && u.role === 'employee';
        }).length;
        var orgPresent = db.attendance.filter(function (a) {
          return a.organizationId === org.id && a.date === today && (a.status === 'Present' || a.status === 'Late');
        }).length;
        return (
          '<tr>' +
          '<td><div style="display:flex;align-items:center;gap:10px;">' + renderOrgLogo(org, 32) +
          '<div><strong>' + U.esc(org.name) + '</strong><div style="font-size:0.75rem;color:var(--text-muted);">' + U.esc(org.type) + '</div></div></div></td>' +
          '<td><span style="display:inline-flex;align-items:center;gap:6px;"><span style="width:14px;height:14px;border-radius:4px;background:' + U.esc(org.themeColor) + ';display:inline-block;"></span>' + U.esc(org.themeColor) + '</span></td>' +
          '<td><strong>' + empCount + '</strong></td>' +
          '<td>' + orgPresent + '</td>' +
          '<td>' + (org.active ? '<span class="badge badge-present">Active</span>' : '<span class="badge badge-absent">Inactive</span>') + '</td>' +
          '</tr>'
        );
      }).join('');

      return (
        '<div class="stats-grid">' +
        '<div class="stat-card"><span class="stat-label">Total Organizations</span><span class="stat-value">' + totalOrgs + '</span><span class="stat-foot">' + activeOrgs + ' active tenants</span></div>' +
        '<div class="stat-card"><span class="stat-label">Total Employees</span><span class="stat-value">' + totalEmps + '</span><span class="stat-foot">Across all organizations</span></div>' +
        '<div class="stat-card"><span class="stat-label">Organization Admins</span><span class="stat-value">' + totalAdmins + '</span><span class="stat-foot">Tenant managers</span></div>' +
        '<div class="stat-card"><span class="stat-label">Checked-In Today</span><span class="stat-value" style="color:var(--green);">' + presentToday + '</span><span class="stat-foot">Platform-wide (' + U.formatDateDisplay(today) + ')</span></div>' +
        '</div>' +
        '<div class="card">' +
        '<div class="card-header"><div><h3 class="card-title">Registered Organizations Overview</h3><p class="card-subtitle">Each organization runs with isolated data, custom logo, and custom theme color.</p></div>' +
        '<button class="btn btn-primary btn-sm" id="sa-goto-orgs">+ Add Organization</button></div>' +
        '<div class="table-wrap"><table><thead><tr><th>Organization</th><th>Theme</th><th>Employees</th><th>Present Today</th><th>Status</th></tr></thead>' +
        '<tbody>' + orgRows + '</tbody></table></div></div>'
      );
    }

    if (view === 'organizations') {
      var cards = db.organizations.map(function (org) {
        var empCount = db.users.filter(function (u) { return u.organizationId === org.id && u.role === 'employee'; }).length;
        return (
          '<div class="card" style="border-top:4px solid ' + U.esc(org.themeColor) + ';">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px;">' +
          '<div style="display:flex;align-items:center;gap:12px;">' + renderOrgLogo(org, 44) +
          '<div><h3 style="margin:0;font-size:1.05rem;">' + U.esc(org.name) + '</h3>' +
          '<span style="font-size:0.8rem;color:var(--text-muted);">' + U.esc(org.type) + ' • ' + empCount + ' employees</span></div></div>' +
          (org.active ? '<span class="badge badge-present">Active</span>' : '<span class="badge badge-absent">Deactivated</span>') +
          '</div>' +
          '<div style="display:flex;flex-wrap:wrap;gap:8px;">' +
          '<button class="btn btn-outline btn-sm js-edit-org" data-id="' + org.id + '">✏️ Edit Name / Logo / Theme</button>' +
          '<button class="btn ' + (org.active ? 'btn-danger' : 'btn-success') + ' btn-sm js-toggle-org" data-id="' + org.id + '">' +
          (org.active ? 'Deactivate' : 'Activate') + '</button>' +
          '</div></div>'
        );
      }).join('');

      return (
        '<div class="card-header" style="margin-bottom:16px;">' +
        '<div><h2 style="margin:0;font-size:1.15rem;">Organizations Management</h2><p class="card-subtitle">Create companies, universities, schools, or offices with custom branding.</p></div>' +
        '<button class="btn btn-primary" id="sa-add-org-btn">+ Create New Organization</button></div>' +
        '<div class="grid-2">' + cards + '</div>'
      );
    }

    if (view === 'admins') {
      var admins = db.users.filter(function (u) { return u.role === 'org_admin'; });
      var rows = admins.map(function (adm) {
        var org = getOrg(adm.organizationId);
        return (
          '<tr>' +
          '<td><strong>' + U.esc(adm.name) + '</strong><div style="font-size:0.76rem;color:var(--text-muted);">' + U.esc(adm.email) + '</div></td>' +
          '<td>' + U.esc(org ? org.name : 'Unassigned') + '</td>' +
          '<td>' + (adm.active ? '<span class="badge badge-present">Active</span>' : '<span class="badge badge-absent">Disabled</span>') + '</td>' +
          '<td><div style="display:flex;gap:6px;">' +
          '<button class="btn btn-outline btn-sm js-reset-admin-pw" data-id="' + adm.id + '">Reset Password</button>' +
          '<button class="btn btn-outline btn-sm js-toggle-user" data-id="' + adm.id + '">' + (adm.active ? 'Disable' : 'Enable') + '</button>' +
          '</div></td></tr>'
        );
      }).join('');

      return (
        '<div class="card">' +
        '<div class="card-header"><div><h3 class="card-title">Organization Admins</h3><p class="card-subtitle">Assign and manage administrators for each organization.</p></div>' +
        '<button class="btn btn-primary btn-sm" id="sa-add-admin-btn">+ Add Org Admin</button></div>' +
        '<div class="table-wrap"><table><thead><tr><th>Admin</th><th>Organization</th><th>Status</th><th>Actions</th></tr></thead>' +
        '<tbody>' + rows + '</tbody></table></div></div>'
      );
    }

    // platform backup & audit
    var logs = db.auditLogs.slice(0, 30).map(function (l) {
      var org = l.organizationId ? getOrg(l.organizationId) : null;
      return (
        '<tr><td>' + U.esc(l.timestamp) + '</td><td><strong>' + U.esc(l.actorName) + '</strong></td>' +
        '<td>' + U.esc(org ? org.name : 'Global') + '</td><td>' + U.esc(l.action) + '</td></tr>'
      );
    }).join('');

    return (
      '<div class="card">' +
      '<div class="card-header"><div><h3 class="card-title">Data Backup, Transfer & Demo Reset</h3><p class="card-subtitle">Export all multi-tenant data as JSON to move between devices or restore anytime.</p></div></div>' +
      '<div style="display:flex;flex-wrap:wrap;gap:10px;">' +
      '<button class="btn btn-primary" id="btn-export-json">⬇️ Export Full Backup (JSON)</button>' +
      '<label class="btn btn-outline" style="margin:0;">⬆️ Import Backup (JSON)<input type="file" id="input-import-json" accept="application/json" style="display:none;"/></label>' +
      '<button class="btn btn-danger" id="btn-reset-demo">↺ Reset to Default Demo Data</button>' +
      '</div></div>' +
      '<div class="card"><div class="card-header"><h3 class="card-title">System Audit Logs</h3></div>' +
      '<div class="table-wrap"><table><thead><tr><th>Time</th><th>Actor</th><th>Organization</th><th>Action</th></tr></thead><tbody>' +
      (logs || '<tr><td colspan="4">No audit events recorded yet.</td></tr>') +
      '</tbody></table></div></div>'
    );
  }

  /* ==================== ORGANIZATION ADMIN VIEWS ==================== */

  function renderOrgAdminView(user) {
    var db = S.getDB();
    var orgId = user.organizationId;
    var org = getOrg(orgId);
    var employees = getOrgEmployees(orgId).filter(function (e) { return e.active; });
    var rules = db.attendanceSettings[orgId] || {};
    var sec = db.securitySettings[orgId] || {};
    var view = state.activeView;
    var today = U.todayISO();

    if (view === 'dashboard') {
      var todayRecs = db.attendance.filter(function (a) { return a.organizationId === orgId && a.date === today; });
      var presentCount = todayRecs.filter(function (a) { return a.status === 'Present'; }).length;
      var lateCount = todayRecs.filter(function (a) { return a.status === 'Late'; }).length;
      var absentCount = todayRecs.filter(function (a) { return a.status === 'Absent'; }).length;
      var leaveCount = todayRecs.filter(function (a) { return a.status === 'Leave'; }).length;
      var earlyDepCount = todayRecs.filter(function (a) { return a.earlyDeparture; }).length;
      var workingNow = todayRecs.filter(function (a) { return a.checkIn && !a.checkOut; }).length;
      var pendingCount = Math.max(0, employees.length - (presentCount + lateCount + absentCount + leaveCount));

      // Build 5-day chart data
      var bars = [];
      for (var d = 4; d >= 0; d--) {
        var dt = new Date();
        dt.setDate(dt.getDate() - d);
        var iso = U.todayISO(dt);
        var recs = db.attendance.filter(function (a) { return a.organizationId === orgId && a.date === iso; });
        bars.push({
          label: iso.slice(5),
          present: recs.filter(function (a) { return a.status === 'Present'; }).length,
          late: recs.filter(function (a) { return a.status === 'Late'; }).length,
          absent: recs.filter(function (a) { return a.status === 'Absent'; }).length
        });
      }

      var donutHtml = U.renderDonutSVG([
        { label: 'Present', value: presentCount, color: '#16a34a' },
        { label: 'Late', value: lateCount, color: '#ea580c' },
        { label: 'Absent', value: absentCount, color: '#dc2626' },
        { label: 'On Leave', value: leaveCount, color: '#2563eb' },
        { label: 'Not Checked In', value: pendingCount, color: '#94a3b8' }
      ]);

      var empTodayRows = employees.map(function (emp) {
        var rec = todayRecs.find(function (a) { return a.userId === emp.id; });
        var st = rec ? rec.status : 'Not Marked';
        var hrs = rec && rec.checkIn ? U.formatHoursHM(rec.checkOut ? rec.workingHours : U.calcWorkingHours(rec.checkIn, null, rules.breakMinutes)) : '-';
        return (
          '<tr>' +
          '<td><strong>' + U.esc(emp.name) + '</strong><div style="font-size:0.75rem;color:var(--text-muted);">' + U.esc(emp.empCode) + ' • ' + U.esc(getDeptName(emp.departmentId)) + '</div></td>' +
          '<td>' + (rec && rec.checkIn ? U.formatTime12(rec.checkIn) : '-') + '</td>' +
          '<td>' + (rec && rec.checkOut ? U.formatTime12(rec.checkOut) : (rec && rec.checkIn ? '<span style="color:var(--green);font-weight:600;">Working</span>' : '-')) + '</td>' +
          '<td>' + hrs + '</td>' +
          '<td>' + (rec ? U.statusBadge(st) : '<span class="badge badge-neutral">Pending</span>') + '</td>' +
          '</tr>'
        );
      }).join('');

      return (
        '<div class="stats-grid">' +
        '<div class="stat-card"><span class="stat-label">Total Employees</span><span class="stat-value">' + employees.length + '</span><span class="stat-foot">' + U.esc(org.name) + '</span></div>' +
        '<div class="stat-card"><span class="stat-label">Present Today</span><span class="stat-value" style="color:var(--green);">' + (presentCount + lateCount) + '</span><span class="stat-foot">' + presentCount + ' on time • ' + lateCount + ' late</span></div>' +
        '<div class="stat-card"><span class="stat-label">Absent Today</span><span class="stat-value" style="color:var(--red);">' + absentCount + '</span><span class="stat-foot">' + pendingCount + ' awaiting cut-off</span></div>' +
        '<div class="stat-card"><span class="stat-label">Currently Working</span><span class="stat-value" style="color:var(--brand);">' + workingNow + '</span><span class="stat-foot">Checked in, not out</span></div>' +
        '<div class="stat-card"><span class="stat-label">On Leave</span><span class="stat-value" style="color:var(--blue);">' + leaveCount + '</span><span class="stat-foot">Approved leaves</span></div>' +
        '<div class="stat-card"><span class="stat-label">Early Departures</span><span class="stat-value" style="color:var(--orange);">' + earlyDepCount + '</span><span class="stat-foot">Left before ' + U.formatTime12(rules.officeEnd) + '</span></div>' +
        '</div>' +
        '<div class="grid-2">' +
        '<div class="card"><div class="card-header"><h3 class="card-title">Today\'s Breakdown</h3></div>' + donutHtml + '</div>' +
        '<div class="card"><div class="card-header"><h3 class="card-title">5-Day Attendance Trend</h3></div>' + U.renderBarChartSVG(bars) + '</div>' +
        '</div>' +
        '<div class="card">' +
        '<div class="card-header"><div><h3 class="card-title">Today\'s Live Roster (' + U.formatDateDisplay(today) + ')</h3>' +
        '<p class="card-subtitle">Cut-off time: ' + U.formatTime12(rules.absentAfter) + ' • Auto-Absent: ' + (rules.autoAbsentEnabled ? 'Enabled' : 'Disabled') + '</p></div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
        '<button class="btn btn-outline btn-sm" id="btn-run-auto-absent">⚡ Run Auto-Absent Check</button>' +
        '<button class="btn btn-primary btn-sm" id="btn-open-kiosk">📱 Open QR Kiosk</button>' +
        '</div></div>' +
        '<div class="table-wrap"><table><thead><tr><th>Employee</th><th>In Time</th><th>Out Time</th><th>Hours</th><th>Status</th></tr></thead>' +
        '<tbody>' + (empTodayRows || '<tr><td colspan="5">No active employees yet.</td></tr>') + '</tbody></table></div></div>'
      );
    }

    if (view === 'qr_kiosk') {
      var interval = sec.qrIntervalSec || 30;
      var token = generateDynamicQRToken(orgId, interval, 0);
      var rem = getQRSecondsRemaining(interval);
      return (
        '<div class="card" style="max-width:560px;margin:0 auto;">' +
        '<div class="qr-kiosk-box">' +
        renderOrgLogo(org, 48) +
        '<h2 style="margin:10px 0 4px;">' + U.esc(org.name) + ' — Office QR Kiosk</h2>' +
        '<p style="margin:0;color:var(--text-muted);font-size:0.88rem;">Employees scan or enter this dynamic code to mark attendance. Rotates every ' + interval + ' seconds.</p>' +
        '<div class="qr-svg-wrap" id="kiosk-qr-svg">' + QR.renderSVG(token, 220) + '</div>' +
        '<div class="qr-token-pill" id="kiosk-qr-token">' + U.esc(token) + '</div>' +
        '<p style="margin:12px 0 0;font-size:0.86rem;color:var(--text-secondary);">Refreshing in <strong id="kiosk-qr-countdown">' + rem + '</strong>s</p>' +
        (!sec.qrEnabled ? '<div class="alert-box alert-warn" style="margin-top:14px;width:100%;">Note: Dynamic QR verification is currently OFF in Security Settings. Employees can still scan if you enable it!</div>' : '') +
        '</div></div>'
      );
    }

    if (view === 'employees') {
      var allEmps = getOrgEmployees(orgId);
      var rows = allEmps.map(function (emp) {
        return (
          '<tr>' +
          '<td><strong>' + U.esc(emp.empCode) + '</strong></td>' +
          '<td><strong>' + U.esc(emp.name) + '</strong><div style="font-size:0.75rem;color:var(--text-muted);">' + U.esc(emp.email) + '</div></td>' +
          '<td>' + U.esc(getDeptName(emp.departmentId)) + '</td>' +
          '<td>' + U.esc(getShiftName(emp.shiftId)) + '</td>' +
          '<td>' + U.esc(emp.designation || '-') + '</td>' +
          '<td><div style="display:flex;gap:6px;">' +
          '<button class="btn btn-outline btn-sm js-view-emp-att" data-id="' + emp.id + '">History</button>' +
          '<button class="btn btn-outline btn-sm js-edit-emp" data-id="' + emp.id + '">Edit</button>' +
          '<button class="btn btn-danger btn-sm js-del-emp" data-id="' + emp.id + '">Delete</button>' +
          '</div></td></tr>'
        );
      }).join('');

      return (
        '<div class="card">' +
        '<div class="card-header"><div><h3 class="card-title">Employee Directory (' + allEmps.length + ')</h3><p class="card-subtitle">Manage staff, students, departments, and shifts for ' + U.esc(org.name) + '.</p></div>' +
        '<button class="btn btn-primary btn-sm" id="btn-add-emp">+ Add New Employee</button></div>' +
        '<div class="table-wrap"><table><thead><tr><th>ID</th><th>Employee</th><th>Department</th><th>Shift</th><th>Designation</th><th>Actions</th></tr></thead>' +
        '<tbody>' + (rows || '<tr><td colspan="6">No employees found.</td></tr>') + '</tbody></table></div></div>'
      );
    }

    if (view === 'attendance') {
      var filterDate = state.attFilterDate;
      var filterStatus = state.attFilterStatus;
      var q = state.attSearch.toLowerCase();

      var filtered = db.attendance.filter(function (a) {
        if (a.organizationId !== orgId) return false;
        if (filterDate && a.date !== filterDate) return false;
        if (filterStatus !== 'ALL' && a.status !== filterStatus) return false;
        var emp = db.users.find(function (u) { return u.id === a.userId; });
        if (q && emp && emp.name.toLowerCase().indexOf(q) === -1 && emp.empCode.toLowerCase().indexOf(q) === -1) {
          return false;
        }
        return true;
      });

      var attRows = filtered.map(function (a) {
        var emp = db.users.find(function (u) { return u.id === a.userId; }) || { name: 'Unknown', empCode: '-' };
        return (
          '<tr>' +
          '<td>' + U.formatDateDisplay(a.date) + '</td>' +
          '<td><strong>' + U.esc(emp.name) + '</strong><div style="font-size:0.75rem;color:var(--text-muted);">' + U.esc(emp.empCode) + '</div></td>' +
          '<td>' + (a.checkIn ? U.formatTime12(a.checkIn) : '-') + '</td>' +
          '<td>' + (a.checkOut ? U.formatTime12(a.checkOut) : '-') + '</td>' +
          '<td>' + (a.workingHours ? U.formatHoursHM(a.workingHours) : '00:00') + '</td>' +
          '<td>' + U.statusBadge(a.status) + (a.earlyDeparture ? ' <span class="badge badge-late">Early Out</span>' : '') + '</td>' +
          '<td><span style="font-size:0.78rem;color:var(--text-muted);">' + U.esc(a.verificationMethod || '-') + '</span></td>' +
          '<td><button class="btn btn-outline btn-sm js-edit-att" data-id="' + a.id + '">Edit</button></td>' +
          '</tr>'
        );
      }).join('');

      return (
        '<div class="card">' +
        '<div class="card-header"><div><h3 class="card-title">Attendance Management</h3><p class="card-subtitle">View, filter, and adjust daily or historical attendance logs.</p></div>' +
        '<button class="btn btn-primary btn-sm" id="btn-manual-att">+ Mark Manual Attendance</button></div>' +
        '<div class="form-grid" style="margin-bottom:14px;">' +
        '<div class="form-group"><label class="form-label">Filter Date (clear for all dates)</label><input type="date" id="att-filter-date" class="form-control" value="' + U.esc(filterDate) + '"/></div>' +
        '<div class="form-group"><label class="form-label">Status</label><select id="att-filter-status" class="form-control">' +
        '<option value="ALL"' + (filterStatus === 'ALL' ? ' selected' : '') + '>All Statuses</option>' +
        '<option value="Present"' + (filterStatus === 'Present' ? ' selected' : '') + '>Present</option>' +
        '<option value="Late"' + (filterStatus === 'Late' ? ' selected' : '') + '>Late</option>' +
        '<option value="Absent"' + (filterStatus === 'Absent' ? ' selected' : '') + '>Absent</option>' +
        '<option value="Leave"' + (filterStatus === 'Leave' ? ' selected' : '') + '>On Leave</option>' +
        '</select></div>' +
        '<div class="form-group"><label class="form-label">Search Employee</label><input type="text" id="att-filter-search" class="form-control" placeholder="Name or ID..." value="' + U.esc(state.attSearch) + '"/></div>' +
        '</div>' +
        '<div class="table-wrap"><table><thead><tr><th>Date</th><th>Employee</th><th>In Time</th><th>Out Time</th><th>Hours</th><th>Status</th><th>Verification</th><th>Action</th></tr></thead>' +
        '<tbody>' + (attRows || '<tr><td colspan="8">No records match these filters.</td></tr>') + '</tbody></table></div></div>'
      );
    }

    if (view === 'reports') {
      var allEmpsList = getOrgEmployees(orgId);
      var deptsList = db.departments.filter(function (d) { return d.organizationId === orgId; });
      var repRows = buildAdminReportRows(orgId);

      var tableHtml = repRows.map(function (r) {
        return (
          '<tr>' +
          '<td>' + U.esc(r.empCode) + '</td>' +
          '<td><strong>' + U.esc(r.empName) + '</strong></td>' +
          '<td>' + U.esc(r.department) + '</td>' +
          '<td>' + U.esc(r.date) + '</td>' +
          '<td>' + U.esc(r.inTime) + '</td>' +
          '<td>' + U.esc(r.outTime) + '</td>' +
          '<td>' + U.esc(r.hours) + '</td>' +
          '<td>' + U.statusBadge(r.status) + '</td>' +
          '</tr>'
        );
      }).join('');

      var extraPicker = '';
      if (state.reportType === 'daily' || state.reportType === 'weekly') {
        extraPicker = '<div class="form-group"><label class="form-label">' + (state.reportType === 'weekly' ? 'Week Containing Date' : 'Select Date') + '</label><input type="date" id="rep-date" class="form-control" value="' + U.esc(state.reportDate) + '"/></div>';
      } else if (state.reportType === 'monthly') {
        extraPicker = '<div class="form-group"><label class="form-label">Select Month</label><input type="month" id="rep-month" class="form-control" value="' + U.esc(state.reportMonth) + '"/></div>';
      } else if (state.reportType === 'yearly') {
        extraPicker = '<div class="form-group"><label class="form-label">Select Year</label><input type="number" id="rep-year" class="form-control" value="' + U.esc(state.reportYear) + '" min="2020" max="2035"/></div>';
      } else if (state.reportType === 'individual') {
        extraPicker = '<div class="form-group"><label class="form-label">Select Employee</label><select id="rep-emp" class="form-control">' +
          allEmpsList.map(function (e) { return '<option value="' + e.id + '"' + (state.reportEmpId === e.id ? ' selected' : '') + '>' + U.esc(e.name) + ' (' + U.esc(e.empCode) + ')</option>'; }).join('') +
          '</select></div>';
      } else if (state.reportType === 'department') {
        extraPicker = '<div class="form-group"><label class="form-label">Select Department</label><select id="rep-dept" class="form-control">' +
          deptsList.map(function (d) { return '<option value="' + d.id + '"' + (state.reportDeptId === d.id ? ' selected' : '') + '>' + U.esc(d.name) + '</option>'; }).join('') +
          '</select></div>';
      }

      return (
        '<div class="card no-print">' +
        '<div class="card-header"><div><h3 class="card-title">Excel & PDF Attendance Reports</h3>' +
        '<p class="card-subtitle">Excel exports include automatic colour coding: Present (Green), Late (Orange), Absent (Red), Leave (Blue).</p></div></div>' +
        '<div class="form-grid">' +
        '<div class="form-group"><label class="form-label">Report Scope</label><select id="rep-type" class="form-control">' +
        '<option value="daily"' + (state.reportType === 'daily' ? ' selected' : '') + '>Daily Report</option>' +
        '<option value="weekly"' + (state.reportType === 'weekly' ? ' selected' : '') + '>Weekly Report</option>' +
        '<option value="monthly"' + (state.reportType === 'monthly' ? ' selected' : '') + '>Monthly Report</option>' +
        '<option value="yearly"' + (state.reportType === 'yearly' ? ' selected' : '') + '>Yearly Report</option>' +
        '<option value="individual"' + (state.reportType === 'individual' ? ' selected' : '') + '>Individual Employee Report</option>' +
        '<option value="department"' + (state.reportType === 'department' ? ' selected' : '') + '>Department Report</option>' +
        '</select></div>' +
        extraPicker +
        '</div>' +
        '<div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:8px;">' +
        '<button class="btn btn-success" id="btn-dl-excel">📊 Download Colour-Coded Excel (.xls)</button>' +
        '<button class="btn btn-outline" id="btn-dl-csv">📄 Download CSV</button>' +
        '<button class="btn btn-primary" id="btn-print-pdf">🖨️ Print / Save as PDF</button>' +
        '</div></div>' +
        '<div class="card">' +
        '<div class="card-header"><div><h3 class="card-title">' + U.esc(org.name) + ' — ' + U.esc(state.reportType.toUpperCase()) + ' Report (' + repRows.length + ' rows)</h3></div></div>' +
        '<div class="table-wrap"><table><thead><tr><th>ID</th><th>Employee Name</th><th>Department</th><th>Date</th><th>In Time</th><th>Out Time</th><th>Hours</th><th>Status</th></tr></thead>' +
        '<tbody>' + (tableHtml || '<tr><td colspan="8">No attendance records found for this selection.</td></tr>') + '</tbody></table></div></div>'
      );
    }

    if (view === 'leaves') {
      var orgLeaves = db.leaves.filter(function (l) { return l.organizationId === orgId; });
      var orgHolidays = db.holidays.filter(function (h) { return h.organizationId === orgId; });

      var leaveRows = orgLeaves.map(function (l) {
        var emp = db.users.find(function (u) { return u.id === l.userId; }) || { name: 'Unknown' };
        var badgeCls = l.status === 'Approved' ? 'badge-present' : (l.status === 'Rejected' ? 'badge-absent' : 'badge-late');
        return (
          '<tr>' +
          '<td><strong>' + U.esc(emp.name) + '</strong></td>' +
          '<td>' + U.esc(l.type) + '</td>' +
          '<td>' + U.formatDateDisplay(l.fromDate) + ' → ' + U.formatDateDisplay(l.toDate) + '</td>' +
          '<td>' + U.esc(l.reason) + '</td>' +
          '<td><span class="badge ' + badgeCls + '">' + U.esc(l.status) + '</span></td>' +
          '<td>' +
          (l.status === 'Pending'
            ? '<div style="display:flex;gap:6px;"><button class="btn btn-success btn-sm js-approve-leave" data-id="' + l.id + '">Approve</button>' +
              '<button class="btn btn-danger btn-sm js-reject-leave" data-id="' + l.id + '">Reject</button></div>'
            : '-') +
          '</td></tr>'
        );
      }).join('');

      var holRows = orgHolidays.map(function (h) {
        return (
          '<tr><td>' + U.formatDateDisplay(h.date) + '</td><td><strong>' + U.esc(h.title) + '</strong></td>' +
          '<td><button class="btn btn-danger btn-sm js-del-holiday" data-id="' + h.id + '">Remove</button></td></tr>'
        );
      }).join('');

      return (
        '<div class="card"><div class="card-header"><h3 class="card-title">Employee Leave Requests</h3></div>' +
        '<div class="table-wrap"><table><thead><tr><th>Employee</th><th>Type</th><th>Dates</th><th>Reason</th><th>Status</th><th>Action</th></tr></thead>' +
        '<tbody>' + (leaveRows || '<tr><td colspan="6">No leave requests yet.</td></tr>') + '</tbody></table></div></div>' +
        '<div class="card"><div class="card-header"><div><h3 class="card-title">Company / University Holidays</h3><p class="card-subtitle">Auto-Absent is skipped on listed holiday dates.</p></div></div>' +
        '<form id="add-holiday-form" class="form-grid" style="align-items:end;margin-bottom:14px;">' +
        '<div class="form-group" style="margin:0;"><label class="form-label">Holiday Date</label><input type="date" id="hol-date" class="form-control" required/></div>' +
        '<div class="form-group" style="margin:0;"><label class="form-label">Holiday Name</label><input type="text" id="hol-title" class="form-control" placeholder="e.g. Independence Day" required/></div>' +
        '<button type="submit" class="btn btn-primary">+ Add Holiday</button></form>' +
        '<div class="table-wrap"><table><thead><tr><th>Date</th><th>Title</th><th>Action</th></tr></thead>' +
        '<tbody>' + (holRows || '<tr><td colspan="3">No holidays configured.</td></tr>') + '</tbody></table></div></div>'
      );
    }

    if (view === 'structure') {
      var depts = db.departments.filter(function (d) { return d.organizationId === orgId; });
      var shifts = db.shifts.filter(function (s) { return s.organizationId === orgId; });
      return (
        '<div class="grid-2">' +
        '<div class="card"><div class="card-header"><h3 class="card-title">Departments</h3></div>' +
        '<form id="add-dept-form" style="display:flex;gap:8px;margin-bottom:14px;">' +
        '<input type="text" id="new-dept-name" class="form-control" placeholder="New Department Name" required/>' +
        '<button type="submit" class="btn btn-primary">Add</button></form>' +
        '<div class="table-wrap"><table><thead><tr><th>Department</th><th>Action</th></tr></thead><tbody>' +
        depts.map(function (d) {
          return '<tr><td><strong>' + U.esc(d.name) + '</strong></td><td><button class="btn btn-danger btn-sm js-del-dept" data-id="' + d.id + '">Delete</button></td></tr>';
        }).join('') +
        '</tbody></table></div></div>' +
        '<div class="card"><div class="card-header"><h3 class="card-title">Work Shifts</h3></div>' +
        '<form id="add-shift-form" class="form-grid" style="margin-bottom:14px;">' +
        '<div class="form-group"><label class="form-label">Shift Name</label><input type="text" id="shift-name" class="form-control" placeholder="Morning Shift" required/></div>' +
        '<div class="form-group"><label class="form-label">Start Time</label><input type="time" id="shift-start" class="form-control" value="08:00" required/></div>' +
        '<div class="form-group"><label class="form-label">End Time</label><input type="time" id="shift-end" class="form-control" value="17:00" required/></div>' +
        '<div style="display:flex;align-items:end;"><button type="submit" class="btn btn-primary" style="width:100%;">+ Add Shift</button></div>' +
        '</form>' +
        '<div class="table-wrap"><table><thead><tr><th>Shift</th><th>Timing</th><th>Action</th></tr></thead><tbody>' +
        shifts.map(function (sh) {
          return '<tr><td><strong>' + U.esc(sh.name) + '</strong></td><td>' + U.formatTime12(sh.startTime) + ' - ' + U.formatTime12(sh.endTime) + '</td>' +
            '<td><button class="btn btn-danger btn-sm js-del-shift" data-id="' + sh.id + '">Delete</button></td></tr>';
        }).join('') +
        '</tbody></table></div></div></div>'
      );
    }

    if (view === 'att_settings') {
      return (
        '<div class="card" style="max-width:720px;">' +
        '<div class="card-header"><div><h3 class="card-title">Attendance Time Rules</h3>' +
        '<p class="card-subtitle">Customize check-in grace period, late cut-off, absent cut-off, and office end time.</p></div></div>' +
        '<form id="att-settings-form">' +
        '<div class="form-grid">' +
        '<div class="form-group"><label class="form-label">Office Start Time</label><input type="time" id="set-start" class="form-control" value="' + U.esc(rules.officeStart || '08:00') + '" required/></div>' +
        '<div class="form-group"><label class="form-label">Grace Period Until (Present)</label><input type="time" id="set-grace" class="form-control" value="' + U.esc(rules.graceTime || '08:15') + '" required/></div>' +
        '<div class="form-group"><label class="form-label">Late Starts At</label><input type="time" id="set-late" class="form-control" value="' + U.esc(rules.lateTime || '08:16') + '" required/></div>' +
        '<div class="form-group"><label class="form-label">Absent Cut-off Time</label><input type="time" id="set-absent" class="form-control" value="' + U.esc(rules.absentAfter || '09:00') + '" required/></div>' +
        '<div class="form-group"><label class="form-label">Office End Time</label><input type="time" id="set-end" class="form-control" value="' + U.esc(rules.officeEnd || '17:00') + '" required/></div>' +
        '<div class="form-group"><label class="form-label">Break Deduction (Minutes)</label><input type="number" id="set-break" class="form-control" min="0" max="180" value="' + (rules.breakMinutes || 0) + '"/></div>' +
        '</div>' +
        '<div class="switch-row"><div><strong>Auto-Absent After Cut-off Time</strong><small>Automatically marks employees Absent if they have not checked in after ' + U.formatTime12(rules.absentAfter || '09:00') + '.</small></div>' +
        '<label class="switch"><input type="checkbox" id="set-auto-absent"' + (rules.autoAbsentEnabled ? ' checked' : '') + '/><span class="slider"></span></label></div>' +
        '<div class="alert-box alert-info"><strong>Preview:</strong> Check-ins ≤ ' + U.formatTime12(rules.graceTime || '08:15') + ' = <b style="color:var(--green);">Present</b> • Between grace & ' + U.formatTime12(rules.absentAfter || '09:00') + ' = <b style="color:var(--orange);">Late</b> • ≥ ' + U.formatTime12(rules.absentAfter || '09:00') + ' = <b style="color:var(--red);">Absent</b>.</div>' +
        '<button type="submit" class="btn btn-primary">Save Attendance Rules</button>' +
        '</form></div>'
      );
    }

    if (view === 'sec_settings') {
      var myIp = S.getDetectedIp();
      return (
        '<div class="card" style="max-width:760px;">' +
        '<div class="card-header"><div><h3 class="card-title">Multi-Layer Office Verification Security</h3>' +
        '<p class="card-subtitle">Prevent employees from marking attendance at home. Enable any combination of IP, GPS, Dynamic QR, and Selfie checks.</p></div></div>' +
        '<form id="sec-settings-form">' +
        '<div class="switch-row"><div><strong>1. Office Wi-Fi / Public IP Verification</strong><small>Allow check-in only from approved Office IP addresses. Detected IP: <b>' + U.esc(myIp) + '</b></small></div>' +
        '<label class="switch"><input type="checkbox" id="sec-ip-en"' + (sec.ipEnabled ? ' checked' : '') + '/><span class="slider"></span></label></div>' +
        '<div class="form-group"><label class="form-label">Allowed Office IPs (comma-separated)</label>' +
        '<div style="display:flex;gap:8px;">' +
        '<input type="text" id="sec-ips" class="form-control" value="' + U.esc((sec.allowedIps || []).join(', ')) + '" placeholder="e.g. 123.45.67.89, 192.168.1.1"/>' +
        '<button type="button" class="btn btn-outline btn-sm" id="btn-add-my-ip">+ Add My IP</button>' +
        '</div></div>' +

        '<div class="switch-row"><div><strong>2. GPS Geofence Verification</strong><small>Require employee device GPS to be within allowed radius of the office.</small></div>' +
        '<label class="switch"><input type="checkbox" id="sec-gps-en"' + (sec.gpsEnabled ? ' checked' : '') + '/><span class="slider"></span></label></div>' +
        '<div class="form-grid">' +
        '<div class="form-group"><label class="form-label">Office Latitude</label><input type="number" step="any" id="sec-lat" class="form-control" value="' + U.esc(sec.officeLat || 6.9271) + '"/></div>' +
        '<div class="form-group"><label class="form-label">Office Longitude</label><input type="number" step="any" id="sec-lng" class="form-control" value="' + U.esc(sec.officeLng || 79.8612) + '"/></div>' +
        '<div class="form-group"><label class="form-label">Allowed Radius (Metres)</label><input type="number" id="sec-rad" class="form-control" min="20" max="5000" value="' + (sec.radiusMetres || 100) + '"/></div>' +
        '</div>' +
        '<button type="button" class="btn btn-outline btn-sm" id="btn-use-curr-gps" style="margin-bottom:14px;">📍 Set Office GPS to My Current Location</button>' +

        '<div class="switch-row"><div><strong>3. Dynamic Rotating QR Code Verification</strong><small>Employees must enter/scan the live QR token displayed on the Office Kiosk.</small></div>' +
        '<label class="switch"><input type="checkbox" id="sec-qr-en"' + (sec.qrEnabled ? ' checked' : '') + '/><span class="slider"></span></label></div>' +
        '<div class="form-group"><label class="form-label">QR Rotation Interval</label>' +
        '<select id="sec-qr-int" class="form-control">' +
        '<option value="30"' + ((sec.qrIntervalSec || 30) === 30 ? ' selected' : '') + '>Every 30 Seconds (Recommended)</option>' +
        '<option value="60"' + (sec.qrIntervalSec === 60 ? ' selected' : '') + '>Every 60 Seconds</option>' +
        '</select></div>' +

        '<div class="switch-row"><div><strong>4. Selfie Photo Capture on Check-In</strong><small>Prompts employee to attach a live selfie photo when checking in.</small></div>' +
        '<label class="switch"><input type="checkbox" id="sec-selfie-en"' + (sec.selfieEnabled ? ' checked' : '') + '/><span class="slider"></span></label></div>' +

        '<button type="submit" class="btn btn-primary" style="margin-top:8px;">Save Security Settings</button>' +
        '</form></div>'
      );
    }

    // org_settings
    return (
      '<div class="grid-2">' +
      '<div class="card"><div class="card-header"><h3 class="card-title">Organization Branding & Theme</h3></div>' +
      '<form id="org-brand-form">' +
      '<div class="form-group"><label class="form-label">Organization Name</label><input type="text" id="brand-org-name" class="form-control" value="' + U.esc(org.name) + '" required/></div>' +
      '<div class="form-group"><label class="form-label">Organization Type</label><select id="brand-org-type" class="form-control">' +
      ['Company', 'University', 'School', 'Office'].map(function (t) {
        return '<option value="' + t + '"' + (org.type === t ? ' selected' : '') + '>' + t + '</option>';
      }).join('') +
      '</select></div>' +
      '<div class="form-group"><label class="form-label">Application Theme Color</label>' +
      '<div class="swatch-row">' +
      ['#2563eb', '#059669', '#7c3aed', '#dc2626', '#ea580c', '#0d9488'].map(function (c) {
        return '<button type="button" class="swatch-btn js-pick-color' + (org.themeColor === c ? ' active' : '') + '" data-color="' + c + '" style="background:' + c + ';"></button>';
      }).join('') +
      '<input type="color" id="brand-color" value="' + U.esc(org.themeColor) + '" style="height:32px;width:44px;border:none;background:none;cursor:pointer;"/>' +
      '</div></div>' +
      '<div class="form-group"><label class="form-label">Upload Organization Logo</label>' +
      '<div style="display:flex;align-items:center;gap:12px;">' + renderOrgLogo(org, 48) +
      '<input type="file" id="brand-logo-file" accept="image/*" class="form-control"/></div></div>' +
      '<button type="submit" class="btn btn-primary">Save Branding</button>' +
      '</form></div>' +
      '<div class="card"><div class="card-header"><h3 class="card-title">Admin Account & Password</h3></div>' +
      '<form id="change-pw-form">' +
      '<div class="form-group"><label class="form-label">Admin Name</label><input type="text" class="form-control" value="' + U.esc(user.name) + '" disabled/></div>' +
      '<div class="form-group"><label class="form-label">Email</label><input type="text" class="form-control" value="' + U.esc(user.email) + '" disabled/></div>' +
      '<div class="form-group"><label class="form-label">New Password</label><input type="password" id="new-pw-1" class="form-control" minlength="4" required/></div>' +
      '<div class="form-group"><label class="form-label">Confirm Password</label><input type="password" id="new-pw-2" class="form-control" minlength="4" required/></div>' +
      '<button type="submit" class="btn btn-primary">Update Password</button>' +
      '</form></div></div>'
    );
  }

  function buildAdminReportRows(orgId) {
    var db = S.getDB();
    var type = state.reportType;
    var recs = db.attendance.filter(function (a) {
      if (a.organizationId !== orgId) return false;
      if (type === 'daily') return a.date === state.reportDate;
      if (type === 'weekly') {
        var target = new Date(state.reportDate);
        var dt = new Date(a.date);
        var diffDays = Math.abs((target - dt) / 86400000);
        return diffDays <= 6;
      }
      if (type === 'monthly') return a.date.slice(0, 7) === state.reportMonth;
      if (type === 'yearly') return a.date.slice(0, 4) === state.reportYear;
      if (type === 'individual') {
        var empId = state.reportEmpId || (getOrgEmployees(orgId)[0] && getOrgEmployees(orgId)[0].id);
        return a.userId === empId;
      }
      if (type === 'department') {
        var deptId = state.reportDeptId || (db.departments.find(function (d) { return d.organizationId === orgId; }) || {}).id;
        var emp = db.users.find(function (u) { return u.id === a.userId; });
        return emp && emp.departmentId === deptId;
      }
      return true;
    });

    recs.sort(function (a, b) { return b.date.localeCompare(a.date); });

    return recs.map(function (a) {
      var emp = db.users.find(function (u) { return u.id === a.userId; }) || { empCode: '-', name: 'Unknown', departmentId: null };
      return {
        empCode: emp.empCode,
        empName: emp.name,
        department: getDeptName(emp.departmentId),
        date: U.formatDateDisplay(a.date),
        inTime: a.checkIn ? U.formatTime12(a.checkIn) : '-',
        outTime: a.checkOut ? U.formatTime12(a.checkOut) : '-',
        hours: a.workingHours ? a.workingHours + ' Hrs' : '0 Hrs',
        status: a.status
      };
    });
  }

  /* ==================== EMPLOYEE VIEWS ==================== */

  function renderEmployeeView(user) {
    var db = S.getDB();
    var org = getOrg(user.organizationId);
    var rules = db.attendanceSettings[user.organizationId] || {};
    var sec = db.securitySettings[user.organizationId] || {};
    var today = U.todayISO();
    var todayRec = db.attendance.find(function (a) {
      return a.organizationId === user.organizationId && a.userId === user.id && a.date === today;
    });
    var view = state.activeView;

    if (view === 'dashboard') {
      var inText = todayRec && todayRec.checkIn ? U.formatTime12(todayRec.checkIn) : 'Not Yet';
      var outText = todayRec && todayRec.checkOut ? U.formatTime12(todayRec.checkOut) : 'Not Yet';
      var hrsVal = todayRec && todayRec.checkIn
        ? (todayRec.checkOut ? todayRec.workingHours : U.calcWorkingHours(todayRec.checkIn, null, rules.breakMinutes))
        : 0;
      var statusHtml = todayRec ? U.statusBadge(todayRec.status) : '<span class="badge badge-neutral">Not Checked In</span>';

      var canCheckIn = !todayRec || (!todayRec.checkIn && todayRec.status !== 'Leave');
      var canCheckOut = todayRec && todayRec.checkIn && !todayRec.checkOut;

      var secBadges = [];
      if (sec.ipEnabled) secBadges.push('<span class="glass-pill">🔒 Office Wi-Fi Required</span>');
      if (sec.gpsEnabled) secBadges.push('<span class="glass-pill">📍 GPS ≤ ' + sec.radiusMetres + 'm</span>');
      if (sec.qrEnabled) secBadges.push('<span class="glass-pill">📱 Dynamic QR Required</span>');
      if (sec.selfieEnabled) secBadges.push('<span class="glass-pill">🤳 Selfie Required</span>');
      if (secBadges.length === 0) secBadges.push('<span class="glass-pill">⚡ Instant Check-In Active</span>');

      var myRecent = db.attendance
        .filter(function (a) { return a.userId === user.id && a.organizationId === user.organizationId; })
        .sort(function (a, b) { return b.date.localeCompare(a.date); })
        .slice(0, 5);

      return (
        '<div class="checkin-hero">' +
        '<div>' +
        '<div style="font-size:0.85rem;opacity:0.9;">' + U.esc(org.name) + ' • ' + U.esc(user.empCode) + '</div>' +
        '<h2>Welcome, ' + U.esc(user.name) + '!</h2>' +
        '<div class="checkin-clock" id="emp-live-clock">' + U.formatTime12(U.nowHHMM()) + '</div>' +
        '<div style="font-size:0.88rem;opacity:0.9;">' + U.formatDateDisplay(today) + ' • Shift: ' + U.formatTime12(rules.officeStart) + ' – ' + U.formatTime12(rules.officeEnd) + '</div>' +
        '<div class="checkin-meta-pills">' + secBadges.join('') + '</div>' +
        '</div>' +
        '<div class="checkin-actions-box">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;">' +
        '<span style="font-weight:700;font-size:0.92rem;">Today\'s Attendance</span>' + statusHtml +
        '</div>' +
        '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;text-align:center;background:rgba(15,23,42,0.22);padding:10px;border-radius:10px;">' +
        '<div><div style="font-size:0.72rem;opacity:0.8;">In Time</div><strong>' + inText + '</strong></div>' +
        '<div><div style="font-size:0.72rem;opacity:0.8;">Out Time</div><strong>' + outText + '</strong></div>' +
        '<div><div style="font-size:0.72rem;opacity:0.8;">Hours</div><strong>' + U.formatHoursHM(hrsVal) + '</strong></div>' +
        '</div>' +
        '<div class="checkin-buttons">' +
        '<button class="btn btn-lg btn-checkin" id="btn-emp-checkin"' + (canCheckIn ? '' : ' disabled') + '>✓ CHECK IN</button>' +
        '<button class="btn btn-lg btn-checkout" id="btn-emp-checkout"' + (canCheckOut ? '' : ' disabled') + '>✕ CHECK OUT</button>' +
        '</div>' +
        '</div></div>' +

        '<div class="stats-grid">' +
        '<div class="stat-card"><span class="stat-label">This Month Present</span><span class="stat-value" style="color:var(--green);">' +
        db.attendance.filter(function (a) { return a.userId === user.id && a.date.slice(0, 7) === today.slice(0, 7) && a.status === 'Present'; }).length +
        '</span><span class="stat-foot">On-time days</span></div>' +
        '<div class="stat-card"><span class="stat-label">Late Arrivals</span><span class="stat-value" style="color:var(--orange);">' +
        db.attendance.filter(function (a) { return a.userId === user.id && a.date.slice(0, 7) === today.slice(0, 7) && a.status === 'Late'; }).length +
        '</span><span class="stat-foot">This month</span></div>' +
        '<div class="stat-card"><span class="stat-label">Absent Days</span><span class="stat-value" style="color:var(--red);">' +
        db.attendance.filter(function (a) { return a.userId === user.id && a.date.slice(0, 7) === today.slice(0, 7) && a.status === 'Absent'; }).length +
        '</span><span class="stat-foot">This month</span></div>' +
        '<div class="stat-card"><span class="stat-label">Department</span><span class="stat-value" style="font-size:1.1rem;padding-top:6px;">' + U.esc(getDeptName(user.departmentId)) + '</span><span class="stat-foot">' + U.esc(user.designation || '') + '</span></div>' +
        '</div>' +

        '<div class="card">' +
        '<div class="card-header"><div><h3 class="card-title">My Recent Attendance</h3><p class="card-subtitle">Private view — only your personal attendance records are shown.</p></div>' +
        '<button class="btn btn-outline btn-sm" id="btn-emp-dl-excel">📊 Download My Excel</button></div>' +
        '<div class="table-wrap"><table><thead><tr><th>Date</th><th>In Time</th><th>Out Time</th><th>Working Hours</th><th>Status</th><th>Method</th></tr></thead>' +
        '<tbody>' +
        (myRecent.map(function (a) {
          return '<tr><td>' + U.formatDateDisplay(a.date) + '</td><td>' + (a.checkIn ? U.formatTime12(a.checkIn) : '-') + '</td><td>' + (a.checkOut ? U.formatTime12(a.checkOut) : '-') + '</td><td>' + U.formatHoursHM(a.workingHours) + '</td><td>' + U.statusBadge(a.status) + '</td><td>' + U.esc(a.verificationMethod || '-') + '</td></tr>';
        }).join('') || '<tr><td colspan="6">No records yet.</td></tr>') +
        '</tbody></table></div></div>'
      );
    }

    if (view === 'my_attendance') {
      var myAll = db.attendance
        .filter(function (a) { return a.userId === user.id && a.organizationId === user.organizationId; })
        .sort(function (a, b) { return b.date.localeCompare(a.date); });
      var lateOnly = myAll.filter(function (a) { return a.status === 'Late'; });
      var totalHrs = myAll.reduce(function (s, a) { return s + (a.workingHours || 0); }, 0);

      return (
        '<div class="stats-grid">' +
        '<div class="stat-card"><span class="stat-label">Total Logged Days</span><span class="stat-value">' + myAll.length + '</span></div>' +
        '<div class="stat-card"><span class="stat-label">Total Working Hours</span><span class="stat-value" style="color:var(--brand);">' + totalHrs.toFixed(1) + 'h</span></div>' +
        '<div class="stat-card"><span class="stat-label">Late History Count</span><span class="stat-value" style="color:var(--orange);">' + lateOnly.length + '</span></div>' +
        '</div>' +
        '<div class="card">' +
        '<div class="card-header"><div><h3 class="card-title">Complete Attendance & Late History</h3></div>' +
        '<div style="display:flex;gap:8px;">' +
        '<button class="btn btn-success btn-sm" id="btn-emp-dl-excel">📊 Download Excel</button>' +
        '<button class="btn btn-primary btn-sm" id="btn-emp-print">🖨️ Print PDF</button>' +
        '</div></div>' +
        '<div class="table-wrap"><table><thead><tr><th>Date</th><th>In Time</th><th>Out Time</th><th>Hours</th><th>Status</th><th>Method</th></tr></thead>' +
        '<tbody>' +
        (myAll.map(function (a) {
          return '<tr><td>' + U.formatDateDisplay(a.date) + '</td><td>' + (a.checkIn ? U.formatTime12(a.checkIn) : '-') + '</td><td>' + (a.checkOut ? U.formatTime12(a.checkOut) : '-') + '</td><td>' + U.formatHoursHM(a.workingHours) + '</td><td>' + U.statusBadge(a.status) + '</td><td>' + U.esc(a.verificationMethod || '-') + '</td></tr>';
        }).join('') || '<tr><td colspan="6">No records yet.</td></tr>') +
        '</tbody></table></div></div>'
      );
    }

    if (view === 'leave_request') {
      var myLeaves = db.leaves.filter(function (l) { return l.userId === user.id; });
      return (
        '<div class="grid-2">' +
        '<div class="card"><div class="card-header"><h3 class="card-title">Apply for Leave</h3></div>' +
        '<form id="emp-leave-form">' +
        '<div class="form-group"><label class="form-label">Leave Type</label><select id="lv-type" class="form-control">' +
        '<option>Annual Leave</option><option>Sick Leave</option><option>Casual Leave</option><option>Half Day</option></select></div>' +
        '<div class="form-grid">' +
        '<div class="form-group"><label class="form-label">From Date</label><input type="date" id="lv-from" class="form-control" value="' + today + '" required/></div>' +
        '<div class="form-group"><label class="form-label">To Date</label><input type="date" id="lv-to" class="form-control" value="' + today + '" required/></div>' +
        '</div>' +
        '<div class="form-group"><label class="form-label">Reason</label><textarea id="lv-reason" rows="3" class="form-control" placeholder="Brief reason..." required></textarea></div>' +
        '<button type="submit" class="btn btn-primary">Submit Leave Request</button>' +
        '</form></div>' +
        '<div class="card"><div class="card-header"><h3 class="card-title">My Leave History</h3></div>' +
        '<div class="table-wrap"><table><thead><tr><th>Type</th><th>Dates</th><th>Status</th></tr></thead><tbody>' +
        (myLeaves.map(function (l) {
          var badgeCls = l.status === 'Approved' ? 'badge-present' : (l.status === 'Rejected' ? 'badge-absent' : 'badge-late');
          return '<tr><td><strong>' + U.esc(l.type) + '</strong><div style="font-size:0.75rem;color:var(--text-muted);">' + U.esc(l.reason) + '</div></td>' +
            '<td>' + U.formatDateDisplay(l.fromDate) + ' → ' + U.formatDateDisplay(l.toDate) + '</td>' +
            '<td><span class="badge ' + badgeCls + '">' + U.esc(l.status) + '</span></td></tr>';
        }).join('') || '<tr><td colspan="3">No leave requests submitted.</td></tr>') +
        '</tbody></table></div></div></div>'
      );
    }

    if (view === 'notifications') {
      var myNotifs = db.notifications.filter(function (n) { return n.userId === user.id; });
      return (
        '<div class="card">' +
        '<div class="card-header"><h3 class="card-title">Notifications</h3>' +
        '<button class="btn btn-outline btn-sm" id="btn-mark-notifs-read">Mark All Read</button></div>' +
        (myNotifs.length
          ? myNotifs.map(function (n) {
              var cls = n.type === 'danger' ? 'alert-danger' : (n.type === 'success' ? 'alert-success' : 'alert-info');
              return '<div class="alert-box ' + cls + '" style="display:flex;justify-content:space-between;gap:12px;">' +
                '<div>' + (!n.read ? '<strong>[NEW] </strong>' : '') + U.esc(n.message) + '</div>' +
                '<span style="font-size:0.76rem;opacity:0.75;white-space:nowrap;">' + U.esc(n.createdAt) + '</span></div>';
            }).join('')
          : '<p style="color:var(--text-muted);">No notifications yet.</p>') +
        '</div>'
      );
    }

    // profile
    return (
      '<div class="grid-2">' +
      '<div class="card"><div class="card-header"><h3 class="card-title">My Profile</h3></div>' +
      '<div style="display:grid;gap:10px;font-size:0.92rem;">' +
      '<div><span style="color:var(--text-muted);">Name:</span> <strong>' + U.esc(user.name) + '</strong></div>' +
      '<div><span style="color:var(--text-muted);">Employee ID:</span> <strong>' + U.esc(user.empCode) + '</strong></div>' +
      '<div><span style="color:var(--text-muted);">Organization:</span> <strong>' + U.esc(org.name) + '</strong></div>' +
      '<div><span style="color:var(--text-muted);">Department:</span> <strong>' + U.esc(getDeptName(user.departmentId)) + '</strong></div>' +
      '<div><span style="color:var(--text-muted);">Shift:</span> <strong>' + U.esc(getShiftName(user.shiftId)) + '</strong></div>' +
      '<div><span style="color:var(--text-muted);">Email:</span> <strong>' + U.esc(user.email) + '</strong></div>' +
      '<div><span style="color:var(--text-muted);">Phone:</span> <strong>' + U.esc(user.phone || '-') + '</strong></div>' +
      '</div></div>' +
      '<div class="card"><div class="card-header"><h3 class="card-title">Change Password</h3></div>' +
      '<form id="change-pw-form">' +
      '<div class="form-group"><label class="form-label">New Password</label><input type="password" id="new-pw-1" class="form-control" minlength="4" required/></div>' +
      '<div class="form-group"><label class="form-label">Confirm Password</label><input type="password" id="new-pw-2" class="form-control" minlength="4" required/></div>' +
      '<button type="submit" class="btn btn-primary">Update Password</button>' +
      '</form></div></div>'
    );
  }

  /* -------------------- Employee Check-In Multi-Layer Security Flow -------------------- */

  function handleEmployeeCheckIn(user) {
    var db = S.getDB();
    var orgId = user.organizationId;
    var sec = db.securitySettings[orgId] || {};
    var rules = db.attendanceSettings[orgId] || {};
    var methodsUsed = [];

    // 1. Office IP Check
    var clientIp = S.getDetectedIp();
    if (sec.ipEnabled) {
      var allowed = (sec.allowedIps || []).map(function (ip) { return ip.trim(); });
      if (allowed.indexOf(clientIp) === -1) {
        U.toast('Check-in blocked: Your IP (' + clientIp + ') does not match the Office Wi-Fi IP list.', 'error');
        return;
      }
      methodsUsed.push('Office Wi-Fi');
    }

    function proceedAfterGPS(gpsDistanceInfo) {
      if (gpsDistanceInfo) methodsUsed.push(gpsDistanceInfo);

      // 3. Dynamic QR or Selfie modal if enabled
      if (sec.qrEnabled || sec.selfieEnabled) {
        var qrBlock = sec.qrEnabled
          ? '<div class="form-group"><label class="form-label">Office Dynamic QR Code Token</label>' +
            '<input type="text" id="checkin-qr-input" class="form-control" placeholder="e.g. AP-ORGABC-123456" required/>' +
            '<small style="color:var(--text-muted);">Enter the live code shown on your Office QR Kiosk.</small></div>'
          : '';
        var selfieBlock = sec.selfieEnabled
          ? '<div class="form-group"><label class="form-label">Capture / Upload Check-In Selfie</label>' +
            '<input type="file" id="checkin-selfie-input" accept="image/*" capture="user" class="form-control" required/></div>'
          : '';

        openModal(
          'Security Verification Required',
          '<form id="verify-checkin-form">' +
          '<div class="alert-box alert-info">Complete the verification step(s) below to finalize your Check-In.</div>' +
          qrBlock + selfieBlock +
          '<button type="submit" class="btn btn-primary" style="width:100%;">Verify & Complete Check-In</button>' +
          '</form>'
        );

        document.getElementById('verify-checkin-form').onsubmit = function (e) {
          e.preventDefault();
          if (sec.qrEnabled) {
            var codeVal = document.getElementById('checkin-qr-input').value;
            if (!validateDynamicQRToken(orgId, codeVal, sec.qrIntervalSec)) {
              U.toast('Invalid or expired QR token. Please check the live Office QR Kiosk.', 'error');
              return;
            }
            methodsUsed.push('Dynamic QR');
          }
          if (sec.selfieEnabled) {
            var fileInput = document.getElementById('checkin-selfie-input');
            if (!fileInput.files || !fileInput.files.length) {
              U.toast('Please take or select a selfie photo.', 'error');
              return;
            }
            methodsUsed.push('Selfie');
          }
          closeModal();
          finalizeCheckIn(user, rules, methodsUsed, clientIp);
        };
      } else {
        if (methodsUsed.length === 0) methodsUsed.push('Web/Mobile');
        finalizeCheckIn(user, rules, methodsUsed, clientIp);
      }
    }

    // 2. GPS Geofence Check
    if (sec.gpsEnabled) {
      if (!navigator.geolocation) {
        U.toast('Check-in blocked: GPS geolocation is not supported on this browser.', 'error');
        return;
      }
      U.toast('Verifying GPS location...', 'info');
      navigator.geolocation.getCurrentPosition(
        function (pos) {
          var dist = U.haversineMetres(
            pos.coords.latitude,
            pos.coords.longitude,
            parseFloat(sec.officeLat),
            parseFloat(sec.officeLng)
          );
          if (dist > (sec.radiusMetres || 100)) {
            U.toast('Check-in blocked: You are ' + dist + 'm away from office (allowed: ' + sec.radiusMetres + 'm).', 'error');
            return;
          }
          proceedAfterGPS('GPS (' + dist + 'm)');
        },
        function (err) {
          U.toast('GPS verification failed (' + err.message + '). Allow location permission to check in.', 'error');
        },
        { enableHighAccuracy: true, timeout: 10000 }
      );
    } else {
      proceedAfterGPS(null);
    }
  }

  function finalizeCheckIn(user, rules, methodsUsed, clientIp) {
    var db = S.getDB();
    var today = U.todayISO();
    var hhmm = U.nowHHMM();
    var status = U.evaluateCheckInStatus(hhmm, rules);

    var existing = db.attendance.find(function (a) {
      return a.organizationId === user.organizationId && a.userId === user.id && a.date === today;
    });

    if (existing) {
      existing.checkIn = hhmm;
      existing.status = status;
      existing.verificationMethod = methodsUsed.join(' + ');
      existing.checkInIp = clientIp;
    } else {
      db.attendance.push({
        id: S.uid('att'),
        organizationId: user.organizationId,
        userId: user.id,
        date: today,
        checkIn: hhmm,
        checkOut: null,
        workingHours: 0,
        status: status,
        verificationMethod: methodsUsed.join(' + '),
        earlyDeparture: false,
        checkInIp: clientIp
      });
    }

    if (status === 'Late') {
      S.addNotification(
        user.organizationId,
        user.id,
        'Late Check-In recorded at ' + U.formatTime12(hhmm) + ' on ' + U.formatDateDisplay(today) + '.',
        'danger'
      );
    }

    S.save();
    U.toast('Checked in at ' + U.formatTime12(hhmm) + ' — Status: ' + status, status === 'Present' ? 'success' : 'info');
    render();
  }

  function handleEmployeeCheckOut(user) {
    var db = S.getDB();
    var today = U.todayISO();
    var rules = db.attendanceSettings[user.organizationId] || {};
    var rec = db.attendance.find(function (a) {
      return a.organizationId === user.organizationId && a.userId === user.id && a.date === today;
    });
    if (!rec || !rec.checkIn) return;

    var hhmm = U.nowHHMM();
    rec.checkOut = hhmm;
    rec.workingHours = U.calcWorkingHours(rec.checkIn, hhmm, rules.breakMinutes || 0);
    rec.earlyDeparture = U.isEarlyDeparture(hhmm, rules);
    S.save();
    U.toast('Checked out at ' + U.formatTime12(hhmm) + ' (' + U.formatHoursHM(rec.workingHours) + ' worked).', 'success');
    render();
  }

  /* -------------------- Main App Shell & Event Wiring -------------------- */

  function render() {
    clearTimers();
    var appEl = document.getElementById('app');
    var user = getCurrentUser();

    if (!user) {
      appEl.innerHTML = renderLogin();
      wireLoginEvents();
      return;
    }

    applyActiveUserTheme(user);
    var org = user.organizationId ? getOrg(user.organizationId) : null;
    var navItems = getNavItems(user);
    var activeItem = navItems.find(function (n) { return n.id === state.activeView; }) || navItems[0];
    state.activeView = activeItem.id;

    var roleLabel = user.role === 'super_admin' ? 'Super Admin' : (user.role === 'org_admin' ? 'Organization Admin' : 'Employee');
    var orgTitle = org ? org.name : 'AttendPro Global';

    var sidebarLinks = navItems.map(function (item) {
      return (
        '<button class="nav-item' + (state.activeView === item.id ? ' active' : '') + '" data-nav="' + item.id + '">' +
        '<span>' + item.icon + '</span><span>' + U.esc(item.label) + '</span>' +
        (item.badge ? '<span class="nav-badge">' + item.badge + '</span>' : '') +
        '</button>'
      );
    }).join('');

    var mobileBottomLinks = navItems.filter(function (n) { return n.mobile; }).slice(0, 4).map(function (item) {
      return (
        '<button class="bottom-nav-btn' + (state.activeView === item.id ? ' active' : '') + '" data-nav="' + item.id + '">' +
        '<span class="ico">' + item.icon + '</span><span>' + U.esc(item.label) + '</span>' +
        '</button>'
      );
    }).join('');

    var mainContent = '';
    if (user.role === 'super_admin') mainContent = renderSuperAdminView(user);
    else if (user.role === 'org_admin') mainContent = renderOrgAdminView(user);
    else mainContent = renderEmployeeView(user);

    appEl.innerHTML =
      '<div class="app-shell">' +
      '<div class="sidebar-backdrop' + (state.sidebarOpen ? ' open' : '') + '" id="sidebar-backdrop"></div>' +
      '<aside class="sidebar' + (state.sidebarOpen ? ' open' : '') + '">' +
      '<div class="sidebar-header">' +
      renderOrgLogo(org, 38) +
      '<div class="sidebar-org-meta">' +
      '<div class="sidebar-org-name">' + U.esc(orgTitle) + '</div>' +
      '<div class="sidebar-role-tag">' + U.esc(roleLabel) + '</div>' +
      '</div></div>' +
      '<nav class="sidebar-nav">' +
      '<div class="nav-section-label">Navigation</div>' +
      sidebarLinks +
      '</nav>' +
      '<div class="sidebar-footer">' +
      '<div class="user-avatar">' + U.esc(user.name[0].toUpperCase()) + '</div>' +
      '<div class="user-meta"><strong>' + U.esc(user.name) + '</strong><span>' + U.esc(user.email) + '</span></div>' +
      '<button class="btn btn-outline btn-sm" id="btn-logout" title="Logout">🚪</button>' +
      '</div></aside>' +

      '<div class="main-area">' +
      '<header class="topbar">' +
      '<div class="topbar-left">' +
      '<button class="mobile-menu-btn" id="btn-mobile-menu" aria-label="Menu">☰</button>' +
      '<h1 class="page-title">' + U.esc(activeItem.label) + '</h1>' +
      '</div>' +
      '<div class="topbar-right">' +
      '<span class="sync-pill">' +
      (S.isServerMode() ? '<span class="sync-dot"></span>LAN Sync' : '<span class="sync-dot" style="background:#f59e0b;"></span>Local') +
      '</span>' +
      '<button class="btn btn-outline btn-sm" id="btn-topbar-logout">Logout</button>' +
      '</div></header>' +
      '<main class="content-body">' + mainContent + '</main>' +
      '</div>' +

      '<nav class="bottom-nav">' + mobileBottomLinks +
      '<button class="bottom-nav-btn" id="btn-bottom-more"><span class="ico">☰</span><span>More</span></button>' +
      '</nav></div>';

    wireAppEvents(user);
  }

  function wireLoginEvents() {
    var form = document.getElementById('login-form');
    if (form) {
      form.onsubmit = function (e) {
        e.preventDefault();
        loginWithCredentials(
          document.getElementById('login-email').value,
          document.getElementById('login-pass').value
        );
      };
    }
    document.querySelectorAll('.demo-btn').forEach(function (btn) {
      btn.onclick = function () {
        loginWithCredentials(btn.getAttribute('data-email'), btn.getAttribute('data-pass'));
      };
    });
  }

  function wireAppEvents(user) {
    // Navigation
    document.querySelectorAll('[data-nav]').forEach(function (el) {
      el.onclick = function () {
        state.activeView = el.getAttribute('data-nav');
        state.sidebarOpen = false;
        render();
      };
    });

    var menuBtn = document.getElementById('btn-mobile-menu');
    var moreBtn = document.getElementById('btn-bottom-more');
    var backdrop = document.getElementById('sidebar-backdrop');
    if (menuBtn) menuBtn.onclick = function () { state.sidebarOpen = !state.sidebarOpen; render(); };
    if (moreBtn) moreBtn.onclick = function () { state.sidebarOpen = true; render(); };
    if (backdrop) backdrop.onclick = function () { state.sidebarOpen = false; render(); };

    var lo1 = document.getElementById('btn-logout');
    var lo2 = document.getElementById('btn-topbar-logout');
    if (lo1) lo1.onclick = logout;
    if (lo2) lo2.onclick = logout;

    // Live clock for Employee Dashboard
    var clockEl = document.getElementById('emp-live-clock');
    if (clockEl) {
      state.clockTimerId = setInterval(function () {
        var el = document.getElementById('emp-live-clock');
        if (el) el.textContent = U.formatTime12(U.nowHHMM());
      }, 15000);
    }

    // Live QR Kiosk refresher
    if (state.activeView === 'qr_kiosk' && user.organizationId) {
      var sec = S.getDB().securitySettings[user.organizationId] || {};
      var interval = sec.qrIntervalSec || 30;
      var lastToken = generateDynamicQRToken(user.organizationId, interval, 0);
      state.qrTimerId = setInterval(function () {
        var tok = generateDynamicQRToken(user.organizationId, interval, 0);
        var rem = getQRSecondsRemaining(interval);
        var cdEl = document.getElementById('kiosk-qr-countdown');
        if (cdEl) cdEl.textContent = String(rem);
        if (tok !== lastToken) {
          lastToken = tok;
          var svgWrap = document.getElementById('kiosk-qr-svg');
          var tokEl = document.getElementById('kiosk-qr-token');
          if (svgWrap) svgWrap.innerHTML = QR.renderSVG(tok, 220);
          if (tokEl) tokEl.textContent = tok;
        }
      }, 1000);
    }

    // Super Admin Events
    wireSuperAdminEvents(user);
    // Org Admin Events
    wireOrgAdminEvents(user);
    // Employee Events
    wireEmployeeEvents(user);
    // Shared Change Password
    var pwForm = document.getElementById('change-pw-form');
    if (pwForm) {
      pwForm.onsubmit = function (e) {
        e.preventDefault();
        var p1 = document.getElementById('new-pw-1').value;
        var p2 = document.getElementById('new-pw-2').value;
        if (p1 !== p2) {
          U.toast('Passwords do not match.', 'error');
          return;
        }
        var u = S.getDB().users.find(function (x) { return x.id === user.id; });
        if (u) {
          u.password = p1;
          S.save();
          U.toast('Password updated successfully.', 'success');
          pwForm.reset();
        }
      };
    }
  }

  function wireSuperAdminEvents(user) {
    if (user.role !== 'super_admin') return;
    var db = S.getDB();

    var gotoOrgs = document.getElementById('sa-goto-orgs');
    if (gotoOrgs) gotoOrgs.onclick = function () { state.activeView = 'organizations'; render(); };

    var addOrgBtn = document.getElementById('sa-add-org-btn');
    if (addOrgBtn) {
      addOrgBtn.onclick = function () {
        var uploadedLogo = '';
        openModal(
          'Create New Organization',
          '<form id="modal-create-org">' +
          '<div class="form-group"><label class="form-label">Organization Name</label><input type="text" id="m-org-name" class="form-control" placeholder="e.g. Horizon College" required/></div>' +
          '<div class="form-grid">' +
          '<div class="form-group"><label class="form-label">Type</label><select id="m-org-type" class="form-control"><option>Company</option><option>University</option><option>School</option><option>Office</option></select></div>' +
          '<div class="form-group"><label class="form-label">Theme Color</label><input type="color" id="m-org-color" class="form-control" value="#7c3aed" style="height:42px;"/></div>' +
          '</div>' +
          '<div class="form-group"><label class="form-label">Logo (Optional)</label><input type="file" id="m-org-logo" accept="image/*" class="form-control"/></div>' +
          '<hr style="border:none;border-top:1px solid var(--border);margin:14px 0;"/>' +
          '<div class="form-grid">' +
          '<div class="form-group"><label class="form-label">Initial Admin Name</label><input type="text" id="m-adm-name" class="form-control" placeholder="Admin Name" required/></div>' +
          '<div class="form-group"><label class="form-label">Admin Email</label><input type="email" id="m-adm-email" class="form-control" placeholder="admin@org.com" required/></div>' +
          '</div>' +
          '<div class="form-group"><label class="form-label">Admin Password</label><input type="password" id="m-adm-pass" class="form-control" value="admin123" required/></div>' +
          '<button type="submit" class="btn btn-primary" style="width:100%;">Create Organization & Admin</button>' +
          '</form>'
        );
        document.getElementById('m-org-logo').onchange = function (ev) {
          readAndResizeLogoFile(ev.target.files[0], function (dataUrl) { uploadedLogo = dataUrl; });
        };
        document.getElementById('modal-create-org').onsubmit = function (e) {
          e.preventDefault();
          var email = document.getElementById('m-adm-email').value.trim();
          if (db.users.some(function (u) { return u.email.toLowerCase() === email.toLowerCase(); })) {
            U.toast('An account with that email already exists.', 'error');
            return;
          }
          var newOrgId = S.uid('org');
          var newOrgName = document.getElementById('m-org-name').value.trim();
          db.organizations.push({
            id: newOrgId,
            name: newOrgName,
            type: document.getElementById('m-org-type').value,
            themeColor: document.getElementById('m-org-color').value,
            logoDataUrl: uploadedLogo,
            active: true,
            createdAt: U.todayISO()
          });
          var deptId = S.uid('dept');
          var shiftId = S.uid('shift');
          db.departments.push({ id: deptId, organizationId: newOrgId, name: 'General' });
          db.shifts.push({ id: shiftId, organizationId: newOrgId, name: 'Standard Shift', startTime: '08:00', endTime: '17:00' });
          db.attendanceSettings[newOrgId] = { officeStart: '08:00', graceTime: '08:15', lateTime: '08:16', absentAfter: '09:00', officeEnd: '17:00', autoAbsentEnabled: true, breakMinutes: 0 };
          db.securitySettings[newOrgId] = { ipEnabled: false, allowedIps: ['127.0.0.1'], gpsEnabled: false, officeLat: 6.9271, officeLng: 79.8612, radiusMetres: 150, qrEnabled: false, qrIntervalSec: 30, selfieEnabled: false };
          db.users.push({
            id: S.uid('usr'),
            organizationId: newOrgId,
            role: 'org_admin',
            name: document.getElementById('m-adm-name').value.trim(),
            email: email,
            password: document.getElementById('m-adm-pass').value,
            empCode: 'ADM-01',
            departmentId: deptId,
            shiftId: shiftId,
            designation: 'Organization Admin',
            phone: '',
            active: true
          });
          S.addAudit(newOrgId, user.name, 'Created organization ' + newOrgName);
          S.save();
          closeModal();
          U.toast('Organization "' + newOrgName + '" created!', 'success');
          render();
        };
      };
    }

    document.querySelectorAll('.js-edit-org').forEach(function (btn) {
      btn.onclick = function () {
        var org = getOrg(btn.getAttribute('data-id'));
        if (!org) return;
        var tempLogo = org.logoDataUrl || '';
        openModal(
          'Edit Organization',
          '<form id="modal-edit-org">' +
          '<div class="form-group"><label class="form-label">Organization Name</label><input type="text" id="e-org-name" class="form-control" value="' + U.esc(org.name) + '" required/></div>' +
          '<div class="form-grid">' +
          '<div class="form-group"><label class="form-label">Type</label><select id="e-org-type" class="form-control">' +
          ['Company', 'University', 'School', 'Office'].map(function (t) { return '<option' + (org.type === t ? ' selected' : '') + '>' + t + '</option>'; }).join('') +
          '</select></div>' +
          '<div class="form-group"><label class="form-label">Theme Color</label><input type="color" id="e-org-color" class="form-control" value="' + U.esc(org.themeColor) + '" style="height:42px;"/></div>' +
          '</div>' +
          '<div class="form-group"><label class="form-label">Upload New Logo</label><input type="file" id="e-org-logo" accept="image/*" class="form-control"/></div>' +
          '<button type="submit" class="btn btn-primary" style="width:100%;">Save Changes</button>' +
          '</form>'
        );
        document.getElementById('e-org-logo').onchange = function (ev) {
          readAndResizeLogoFile(ev.target.files[0], function (d) { tempLogo = d; });
        };
        document.getElementById('modal-edit-org').onsubmit = function (e) {
          e.preventDefault();
          org.name = document.getElementById('e-org-name').value.trim();
          org.type = document.getElementById('e-org-type').value;
          org.themeColor = document.getElementById('e-org-color').value;
          org.logoDataUrl = tempLogo;
          S.addAudit(org.id, user.name, 'Updated branding for ' + org.name);
          S.save();
          closeModal();
          U.toast('Organization updated.', 'success');
          render();
        };
      };
    });

    document.querySelectorAll('.js-toggle-org').forEach(function (btn) {
      btn.onclick = function () {
        var org = getOrg(btn.getAttribute('data-id'));
        if (!org) return;
        org.active = !org.active;
        S.addAudit(org.id, user.name, (org.active ? 'Activated ' : 'Deactivated ') + org.name);
        S.save();
        U.toast(org.name + ' is now ' + (org.active ? 'Active' : 'Inactive'), 'info');
        render();
      };
    });

    var addAdminBtn = document.getElementById('sa-add-admin-btn');
    if (addAdminBtn) {
      addAdminBtn.onclick = function () {
        var orgOpts = db.organizations.map(function (o) {
          return '<option value="' + o.id + '">' + U.esc(o.name) + '</option>';
        }).join('');
        openModal(
          'Add Organization Admin',
          '<form id="modal-add-admin">' +
          '<div class="form-group"><label class="form-label">Organization</label><select id="adm-org" class="form-control">' + orgOpts + '</select></div>' +
          '<div class="form-group"><label class="form-label">Full Name</label><input type="text" id="adm-name" class="form-control" required/></div>' +
          '<div class="form-group"><label class="form-label">Email</label><input type="email" id="adm-email" class="form-control" required/></div>' +
          '<div class="form-group"><label class="form-label">Password</label><input type="password" id="adm-pass" class="form-control" value="admin123" required/></div>' +
          '<button type="submit" class="btn btn-primary" style="width:100%;">Create Admin</button></form>'
        );
        document.getElementById('modal-add-admin').onsubmit = function (e) {
          e.preventDefault();
          var email = document.getElementById('adm-email').value.trim();
          if (db.users.some(function (u) { return u.email.toLowerCase() === email.toLowerCase(); })) {
            U.toast('Email already exists.', 'error');
            return;
          }
          var oid = document.getElementById('adm-org').value;
          db.users.push({
            id: S.uid('usr'),
            organizationId: oid,
            role: 'org_admin',
            name: document.getElementById('adm-name').value.trim(),
            email: email,
            password: document.getElementById('adm-pass').value,
            empCode: 'ADM-' + Math.floor(10 + Math.random() * 90),
            departmentId: null,
            shiftId: null,
            designation: 'Organization Admin',
            phone: '',
            active: true
          });
          S.addAudit(oid, user.name, 'Added org admin ' + email);
          S.save();
          closeModal();
          U.toast('Organization Admin added.', 'success');
          render();
        };
      };
    }

    document.querySelectorAll('.js-reset-admin-pw').forEach(function (btn) {
      btn.onclick = function () {
        var target = db.users.find(function (u) { return u.id === btn.getAttribute('data-id'); });
        if (!target) return;
        target.password = 'admin123';
        S.save();
        U.toast('Password for ' + target.email + ' reset to: admin123', 'info');
      };
    });

    document.querySelectorAll('.js-toggle-user').forEach(function (btn) {
      btn.onclick = function () {
        var target = db.users.find(function (u) { return u.id === btn.getAttribute('data-id'); });
        if (!target) return;
        target.active = !target.active;
        S.save();
        render();
      };
    });

    var exportJsonBtn = document.getElementById('btn-export-json');
    if (exportJsonBtn) {
      exportJsonBtn.onclick = function () {
        var blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = 'attendpro_backup_' + U.todayISO() + '.json';
        a.click();
        URL.revokeObjectURL(url);
      };
    }

    var importJsonInput = document.getElementById('input-import-json');
    if (importJsonInput) {
      importJsonInput.onchange = function (ev) {
        var file = ev.target.files[0];
        if (!file) return;
        var reader = new FileReader();
        reader.onload = function (e) {
          try {
            S.importDBJson(JSON.parse(e.target.result));
            U.toast('Backup imported successfully!', 'success');
            render();
          } catch (err) {
            U.toast('Invalid JSON backup file.', 'error');
          }
        };
        reader.readAsText(file);
      };
    }

    var resetBtn = document.getElementById('btn-reset-demo');
    if (resetBtn) {
      resetBtn.onclick = function () {
        if (confirm('Reset all organizations, employees, and attendance to initial demo data?')) {
          S.resetDemoData();
          U.toast('Demo data restored.', 'info');
          render();
        }
      };
    }
  }

  function wireOrgAdminEvents(user) {
    if (user.role !== 'org_admin') return;
    var db = S.getDB();
    var orgId = user.organizationId;
    var org = getOrg(orgId);

    var autoBtn = document.getElementById('btn-run-auto-absent');
    if (autoBtn) {
      autoBtn.onclick = function () {
        var marked = S.runAutoAbsent(orgId);
        U.toast(marked > 0 ? marked + ' employee(s) marked Absent past cut-off.' : 'No new absences to mark right now (before cut-off, holiday, or all marked).', 'info');
        render();
      };
    }

    var kioskBtn = document.getElementById('btn-open-kiosk');
    if (kioskBtn) kioskBtn.onclick = function () { state.activeView = 'qr_kiosk'; render(); };

    // Add / Edit / Delete Employee
    var addEmpBtn = document.getElementById('btn-add-emp');
    if (addEmpBtn) addEmpBtn.onclick = function () { openEmployeeModal(orgId, null); };

    document.querySelectorAll('.js-edit-emp').forEach(function (btn) {
      btn.onclick = function () { openEmployeeModal(orgId, btn.getAttribute('data-id')); };
    });

    document.querySelectorAll('.js-del-emp').forEach(function (btn) {
      btn.onclick = function () {
        var eid = btn.getAttribute('data-id');
        if (!confirm('Delete this employee and their login access?')) return;
        db.users = db.users.filter(function (u) { return u.id !== eid; });
        S.addAudit(orgId, user.name, 'Deleted employee ' + eid);
        S.save();
        U.toast('Employee deleted.', 'info');
        render();
      };
    });

    document.querySelectorAll('.js-view-emp-att').forEach(function (btn) {
      btn.onclick = function () {
        state.reportType = 'individual';
        state.reportEmpId = btn.getAttribute('data-id');
        state.activeView = 'reports';
        render();
      };
    });

    // Attendance Filters & Manual Entry
    var fDate = document.getElementById('att-filter-date');
    var fStatus = document.getElementById('att-filter-status');
    var fSearch = document.getElementById('att-filter-search');
    if (fDate) fDate.onchange = function () { state.attFilterDate = fDate.value; render(); };
    if (fStatus) fStatus.onchange = function () { state.attFilterStatus = fStatus.value; render(); };
    if (fSearch) fSearch.oninput = function () { state.attSearch = fSearch.value; render(); };

    var manualAttBtn = document.getElementById('btn-manual-att');
    if (manualAttBtn) {
      manualAttBtn.onclick = function () {
        var empOpts = getOrgEmployees(orgId).map(function (e) {
          return '<option value="' + e.id + '">' + U.esc(e.name) + ' (' + U.esc(e.empCode) + ')</option>';
        }).join('');
        openModal(
          'Mark Manual Attendance',
          '<form id="manual-att-form">' +
          '<div class="form-group"><label class="form-label">Employee</label><select id="ma-emp" class="form-control">' + empOpts + '</select></div>' +
          '<div class="form-grid">' +
          '<div class="form-group"><label class="form-label">Date</label><input type="date" id="ma-date" class="form-control" value="' + U.todayISO() + '" required/></div>' +
          '<div class="form-group"><label class="form-label">In Time</label><input type="time" id="ma-in" class="form-control" value="08:00"/></div>' +
          '<div class="form-group"><label class="form-label">Out Time</label><input type="time" id="ma-out" class="form-control" value="17:00"/></div>' +
          '<div class="form-group"><label class="form-label">Status</label><select id="ma-status" class="form-control"><option>Present</option><option>Late</option><option>Absent</option><option>Leave</option></select></div>' +
          '</div>' +
          '<button type="submit" class="btn btn-primary" style="width:100%;">Save Record</button></form>'
        );
        document.getElementById('manual-att-form').onsubmit = function (e) {
          e.preventDefault();
          var inT = document.getElementById('ma-in').value || null;
          var outT = document.getElementById('ma-out').value || null;
          var st = document.getElementById('ma-status').value;
          db.attendance.push({
            id: S.uid('att'),
            organizationId: orgId,
            userId: document.getElementById('ma-emp').value,
            date: document.getElementById('ma-date').value,
            checkIn: st === 'Absent' || st === 'Leave' ? null : inT,
            checkOut: st === 'Absent' || st === 'Leave' ? null : outT,
            workingHours: inT && outT && st !== 'Absent' && st !== 'Leave' ? U.calcWorkingHours(inT, outT, 0) : 0,
            status: st,
            verificationMethod: 'Admin Manual',
            earlyDeparture: false,
            checkInIp: ''
          });
          S.save();
          closeModal();
          U.toast('Attendance record saved.', 'success');
          render();
        };
      };
    }

    document.querySelectorAll('.js-edit-att').forEach(function (btn) {
      btn.onclick = function () {
        var rec = db.attendance.find(function (a) { return a.id === btn.getAttribute('data-id'); });
        if (!rec) return;
        openModal(
          'Edit Attendance Record',
          '<form id="edit-att-form">' +
          '<div class="form-grid">' +
          '<div class="form-group"><label class="form-label">In Time</label><input type="time" id="ea-in" class="form-control" value="' + U.esc(rec.checkIn || '') + '"/></div>' +
          '<div class="form-group"><label class="form-label">Out Time</label><input type="time" id="ea-out" class="form-control" value="' + U.esc(rec.checkOut || '') + '"/></div>' +
          '<div class="form-group"><label class="form-label">Status</label><select id="ea-status" class="form-control">' +
          ['Present', 'Late', 'Absent', 'Leave'].map(function (s) { return '<option' + (rec.status === s ? ' selected' : '') + '>' + s + '</option>'; }).join('') +
          '</select></div></div>' +
          '<button type="submit" class="btn btn-primary" style="width:100%;">Update Attendance</button></form>'
        );
        document.getElementById('edit-att-form').onsubmit = function (e) {
          e.preventDefault();
          rec.checkIn = document.getElementById('ea-in').value || null;
          rec.checkOut = document.getElementById('ea-out').value || null;
          rec.status = document.getElementById('ea-status').value;
          rec.workingHours = rec.checkIn && rec.checkOut ? U.calcWorkingHours(rec.checkIn, rec.checkOut, 0) : 0;
          S.save();
          closeModal();
          U.toast('Attendance updated.', 'success');
          render();
        };
      };
    });

    // Reports
    var repType = document.getElementById('rep-type');
    if (repType) repType.onchange = function () { state.reportType = repType.value; render(); };
    var repDate = document.getElementById('rep-date');
    if (repDate) repDate.onchange = function () { state.reportDate = repDate.value; render(); };
    var repMonth = document.getElementById('rep-month');
    if (repMonth) repMonth.onchange = function () { state.reportMonth = repMonth.value; render(); };
    var repYear = document.getElementById('rep-year');
    if (repYear) repYear.onchange = function () { state.reportYear = repYear.value; render(); };
    var repEmp = document.getElementById('rep-emp');
    if (repEmp) repEmp.onchange = function () { state.reportEmpId = repEmp.value; render(); };
    var repDept = document.getElementById('rep-dept');
    if (repDept) repDept.onchange = function () { state.reportDeptId = repDept.value; render(); };

    var dlExcel = document.getElementById('btn-dl-excel');
    if (dlExcel) {
      dlExcel.onclick = function () {
        E.exportExcelColorCoded({
          orgName: org.name,
          title: state.reportType.toUpperCase() + ' Attendance Report',
          rows: buildAdminReportRows(orgId),
          filename: org.name.toLowerCase().replace(/\s+/g, '_') + '_' + state.reportType + '_report'
        });
        U.toast('Colour-coded Excel report downloaded!', 'success');
      };
    }

    var dlCsv = document.getElementById('btn-dl-csv');
    if (dlCsv) {
      dlCsv.onclick = function () {
        E.exportCSV({
          rows: buildAdminReportRows(orgId),
          filename: org.name.toLowerCase().replace(/\s+/g, '_') + '_' + state.reportType + '_report'
        });
      };
    }

    var printBtn = document.getElementById('btn-print-pdf');
    if (printBtn) printBtn.onclick = E.printPDFReport;

    // Leaves & Holidays
    document.querySelectorAll('.js-approve-leave').forEach(function (btn) {
      btn.onclick = function () { handleLeaveDecision(btn.getAttribute('data-id'), 'Approved', user); };
    });
    document.querySelectorAll('.js-reject-leave').forEach(function (btn) {
      btn.onclick = function () { handleLeaveDecision(btn.getAttribute('data-id'), 'Rejected', user); };
    });

    var holForm = document.getElementById('add-holiday-form');
    if (holForm) {
      holForm.onsubmit = function (e) {
        e.preventDefault();
        db.holidays.push({
          id: S.uid('hol'),
          organizationId: orgId,
          date: document.getElementById('hol-date').value,
          title: document.getElementById('hol-title').value.trim()
        });
        S.save();
        U.toast('Holiday added.', 'success');
        render();
      };
    }
    document.querySelectorAll('.js-del-holiday').forEach(function (btn) {
      btn.onclick = function () {
        var hid = btn.getAttribute('data-id');
        db.holidays = db.holidays.filter(function (h) { return h.id !== hid; });
        S.save();
        render();
      };
    });

    // Departments & Shifts
    var deptForm = document.getElementById('add-dept-form');
    if (deptForm) {
      deptForm.onsubmit = function (e) {
        e.preventDefault();
        db.departments.push({ id: S.uid('dept'), organizationId: orgId, name: document.getElementById('new-dept-name').value.trim() });
        S.save();
        U.toast('Department added.', 'success');
        render();
      };
    }
    document.querySelectorAll('.js-del-dept').forEach(function (btn) {
      btn.onclick = function () {
        var did = btn.getAttribute('data-id');
        db.departments = db.departments.filter(function (d) { return d.id !== did; });
        S.save();
        render();
      };
    });

    var shiftForm = document.getElementById('add-shift-form');
    if (shiftForm) {
      shiftForm.onsubmit = function (e) {
        e.preventDefault();
        db.shifts.push({
          id: S.uid('shift'),
          organizationId: orgId,
          name: document.getElementById('shift-name').value.trim(),
          startTime: document.getElementById('shift-start').value,
          endTime: document.getElementById('shift-end').value
        });
        S.save();
        U.toast('Shift added.', 'success');
        render();
      };
    }
    document.querySelectorAll('.js-del-shift').forEach(function (btn) {
      btn.onclick = function () {
        var sid = btn.getAttribute('data-id');
        db.shifts = db.shifts.filter(function (s) { return s.id !== sid; });
        S.save();
        render();
      };
    });

    // Attendance Settings
    var attSetForm = document.getElementById('att-settings-form');
    if (attSetForm) {
      attSetForm.onsubmit = function (e) {
        e.preventDefault();
        db.attendanceSettings[orgId] = {
          officeStart: document.getElementById('set-start').value,
          graceTime: document.getElementById('set-grace').value,
          lateTime: document.getElementById('set-late').value,
          absentAfter: document.getElementById('set-absent').value,
          officeEnd: document.getElementById('set-end').value,
          breakMinutes: parseInt(document.getElementById('set-break').value, 10) || 0,
          autoAbsentEnabled: document.getElementById('set-auto-absent').checked
        };
        S.addAudit(orgId, user.name, 'Updated attendance time rules');
        S.save();
        U.toast('Attendance time rules saved!', 'success');
        render();
      };
    }

    // Security Settings
    var addIpBtn = document.getElementById('btn-add-my-ip');
    if (addIpBtn) {
      addIpBtn.onclick = function () {
        var ipInput = document.getElementById('sec-ips');
        var myIp = S.getDetectedIp();
        var list = ipInput.value.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
        if (list.indexOf(myIp) === -1) list.push(myIp);
        ipInput.value = list.join(', ');
        U.toast('Added current IP: ' + myIp, 'info');
      };
    }

    var gpsSetBtn = document.getElementById('btn-use-curr-gps');
    if (gpsSetBtn) {
      gpsSetBtn.onclick = function () {
        if (!navigator.geolocation) {
          U.toast('Geolocation not supported.', 'error');
          return;
        }
        navigator.geolocation.getCurrentPosition(
          function (pos) {
            document.getElementById('sec-lat').value = pos.coords.latitude.toFixed(6);
            document.getElementById('sec-lng').value = pos.coords.longitude.toFixed(6);
            U.toast('Office GPS updated to your current coordinates!', 'success');
          },
          function (err) { U.toast('GPS error: ' + err.message, 'error'); }
        );
      };
    }

    var secForm = document.getElementById('sec-settings-form');
    if (secForm) {
      secForm.onsubmit = function (e) {
        e.preventDefault();
        db.securitySettings[orgId] = {
          ipEnabled: document.getElementById('sec-ip-en').checked,
          allowedIps: document.getElementById('sec-ips').value.split(',').map(function (s) { return s.trim(); }).filter(Boolean),
          gpsEnabled: document.getElementById('sec-gps-en').checked,
          officeLat: parseFloat(document.getElementById('sec-lat').value) || 0,
          officeLng: parseFloat(document.getElementById('sec-lng').value) || 0,
          radiusMetres: parseInt(document.getElementById('sec-rad').value, 10) || 100,
          qrEnabled: document.getElementById('sec-qr-en').checked,
          qrIntervalSec: parseInt(document.getElementById('sec-qr-int').value, 10) || 30,
          selfieEnabled: document.getElementById('sec-selfie-en').checked
        };
        S.addAudit(orgId, user.name, 'Updated office verification security settings');
        S.save();
        U.toast('Security settings saved!', 'success');
        render();
      };
    }

    // Org Branding Form
    document.querySelectorAll('.js-pick-color').forEach(function (sw) {
      sw.onclick = function () {
        document.getElementById('brand-color').value = sw.getAttribute('data-color');
      };
    });
    var pendingLogoData = org.logoDataUrl || '';
    var brandLogoInput = document.getElementById('brand-logo-file');
    if (brandLogoInput) {
      brandLogoInput.onchange = function (ev) {
        readAndResizeLogoFile(ev.target.files[0], function (d) { pendingLogoData = d; });
      };
    }
    var brandForm = document.getElementById('org-brand-form');
    if (brandForm) {
      brandForm.onsubmit = function (e) {
        e.preventDefault();
        org.name = document.getElementById('brand-org-name').value.trim();
        org.type = document.getElementById('brand-org-type').value;
        org.themeColor = document.getElementById('brand-color').value;
        org.logoDataUrl = pendingLogoData;
        S.save();
        U.toast('Organization branding updated!', 'success');
        render();
      };
    }
  }

  function openEmployeeModal(orgId, empId) {
    var db = S.getDB();
    var existing = empId ? db.users.find(function (u) { return u.id === empId; }) : null;
    var depts = db.departments.filter(function (d) { return d.organizationId === orgId; });
    var shifts = db.shifts.filter(function (s) { return s.organizationId === orgId; });

    openModal(
      existing ? 'Edit Employee' : 'Add New Employee',
      '<form id="modal-emp-form">' +
      '<div class="form-grid">' +
      '<div class="form-group"><label class="form-label">Employee Code</label><input type="text" id="me-code" class="form-control" value="' + U.esc(existing ? existing.empCode : 'EMP-00' + (getOrgEmployees(orgId).length + 1)) + '" required/></div>' +
      '<div class="form-group"><label class="form-label">Full Name</label><input type="text" id="me-name" class="form-control" value="' + U.esc(existing ? existing.name : '') + '" required/></div>' +
      '</div>' +
      '<div class="form-grid">' +
      '<div class="form-group"><label class="form-label">Email</label><input type="email" id="me-email" class="form-control" value="' + U.esc(existing ? existing.email : '') + '" required/></div>' +
      '<div class="form-group"><label class="form-label">Password</label><input type="text" id="me-pass" class="form-control" value="' + U.esc(existing ? existing.password : 'emp123') + '" required/></div>' +
      '</div>' +
      '<div class="form-grid">' +
      '<div class="form-group"><label class="form-label">Department</label><select id="me-dept" class="form-control">' +
      depts.map(function (d) { return '<option value="' + d.id + '"' + (existing && existing.departmentId === d.id ? ' selected' : '') + '>' + U.esc(d.name) + '</option>'; }).join('') +
      '</select></div>' +
      '<div class="form-group"><label class="form-label">Shift</label><select id="me-shift" class="form-control">' +
      shifts.map(function (s) { return '<option value="' + s.id + '"' + (existing && existing.shiftId === s.id ? ' selected' : '') + '>' + U.esc(s.name) + '</option>'; }).join('') +
      '</select></div>' +
      '</div>' +
      '<div class="form-grid">' +
      '<div class="form-group"><label class="form-label">Designation / Role Title</label><input type="text" id="me-desig" class="form-control" value="' + U.esc(existing ? existing.designation : '') + '"/></div>' +
      '<div class="form-group"><label class="form-label">Phone</label><input type="text" id="me-phone" class="form-control" value="' + U.esc(existing ? existing.phone : '') + '"/></div>' +
      '</div>' +
      '<button type="submit" class="btn btn-primary" style="width:100%;">' + (existing ? 'Update Employee' : 'Create Employee') + '</button></form>'
    );

    document.getElementById('modal-emp-form').onsubmit = function (e) {
      e.preventDefault();
      var email = document.getElementById('me-email').value.trim();
      var dup = db.users.find(function (u) {
        return u.email.toLowerCase() === email.toLowerCase() && (!existing || u.id !== existing.id);
      });
      if (dup) {
        U.toast('Email already in use.', 'error');
        return;
      }
      if (existing) {
        existing.empCode = document.getElementById('me-code').value.trim();
        existing.name = document.getElementById('me-name').value.trim();
        existing.email = email;
        existing.password = document.getElementById('me-pass').value;
        existing.departmentId = document.getElementById('me-dept').value;
        existing.shiftId = document.getElementById('me-shift').value;
        existing.designation = document.getElementById('me-desig').value.trim();
        existing.phone = document.getElementById('me-phone').value.trim();
        U.toast('Employee updated!', 'success');
      } else {
        db.users.push({
          id: S.uid('usr'),
          organizationId: orgId,
          role: 'employee',
          empCode: document.getElementById('me-code').value.trim(),
          name: document.getElementById('me-name').value.trim(),
          email: email,
          password: document.getElementById('me-pass').value,
          departmentId: document.getElementById('me-dept').value,
          shiftId: document.getElementById('me-shift').value,
          designation: document.getElementById('me-desig').value.trim(),
          phone: document.getElementById('me-phone').value.trim(),
          active: true
        });
        U.toast('New employee added!', 'success');
      }
      S.save();
      closeModal();
      render();
    };
  }

  function handleLeaveDecision(leaveId, decision, adminUser) {
    var db = S.getDB();
    var lv = db.leaves.find(function (l) { return l.id === leaveId; });
    if (!lv) return;
    lv.status = decision;

    if (decision === 'Approved') {
      // Mark today as Leave if within range
      var today = U.todayISO();
      if (lv.fromDate <= today && lv.toDate >= today) {
        var existing = db.attendance.find(function (a) {
          return a.organizationId === lv.organizationId && a.userId === lv.userId && a.date === today;
        });
        if (existing) {
          existing.status = 'Leave';
          existing.verificationMethod = 'Approved Leave';
        } else {
          db.attendance.push({
            id: S.uid('att'),
            organizationId: lv.organizationId,
            userId: lv.userId,
            date: today,
            checkIn: null,
            checkOut: null,
            workingHours: 0,
            status: 'Leave',
            verificationMethod: 'Approved Leave',
            earlyDeparture: false,
            checkInIp: ''
          });
        }
      }
    }

    S.addNotification(
      lv.organizationId,
      lv.userId,
      'Your ' + lv.type + ' (' + U.formatDateDisplay(lv.fromDate) + ') was ' + decision + '.',
      decision === 'Approved' ? 'success' : 'danger'
    );
    S.addAudit(lv.organizationId, adminUser.name, decision + ' leave request ' + leaveId);
    S.save();
    U.toast('Leave request ' + decision.toLowerCase() + '.', 'info');
    render();
  }

  function wireEmployeeEvents(user) {
    if (user.role !== 'employee') return;
    var db = S.getDB();
    var org = getOrg(user.organizationId);

    var ciBtn = document.getElementById('btn-emp-checkin');
    if (ciBtn) ciBtn.onclick = function () { handleEmployeeCheckIn(user); };

    var coBtn = document.getElementById('btn-emp-checkout');
    if (coBtn) coBtn.onclick = function () { handleEmployeeCheckOut(user); };

    var dlPersonal = document.getElementById('btn-emp-dl-excel');
    if (dlPersonal) {
      dlPersonal.onclick = function () {
        var rows = db.attendance
          .filter(function (a) { return a.userId === user.id && a.organizationId === user.organizationId; })
          .sort(function (a, b) { return b.date.localeCompare(a.date); })
          .map(function (a) {
            return {
              empCode: user.empCode,
              empName: user.name,
              department: getDeptName(user.departmentId),
              date: U.formatDateDisplay(a.date),
              inTime: a.checkIn ? U.formatTime12(a.checkIn) : '-',
              outTime: a.checkOut ? U.formatTime12(a.checkOut) : '-',
              hours: a.workingHours ? a.workingHours + ' Hrs' : '0 Hrs',
              status: a.status
            };
          });
        E.exportExcelColorCoded({
          orgName: org.name,
          title: user.name + ' Personal Attendance Report',
          rows: rows,
          filename: user.name.toLowerCase().replace(/\s+/g, '_') + '_attendance'
        });
        U.toast('Personal Excel report downloaded!', 'success');
      };
    }

    var empPrint = document.getElementById('btn-emp-print');
    if (empPrint) empPrint.onclick = E.printPDFReport;

    var lvForm = document.getElementById('emp-leave-form');
    if (lvForm) {
      lvForm.onsubmit = function (e) {
        e.preventDefault();
        db.leaves.unshift({
          id: S.uid('lv'),
          organizationId: user.organizationId,
          userId: user.id,
          type: document.getElementById('lv-type').value,
          fromDate: document.getElementById('lv-from').value,
          toDate: document.getElementById('lv-to').value,
          reason: document.getElementById('lv-reason').value.trim(),
          status: 'Pending',
          createdAt: U.todayISO()
        });
        S.save();
        U.toast('Leave request submitted for approval!', 'success');
        render();
      };
    }

    var markReadBtn = document.getElementById('btn-mark-notifs-read');
    if (markReadBtn) {
      markReadBtn.onclick = function () {
        db.notifications.forEach(function (n) {
          if (n.userId === user.id) n.read = true;
        });
        S.save();
        render();
      };
    }
  }

  /* -------------------- Bootstrap -------------------- */

  document.addEventListener('DOMContentLoaded', function () {
    S.init(function () {
      var session = S.getSession();
      if (session && session.userId) {
        var found = S.getDB().users.find(function (u) { return u.id === session.userId && u.active; });
        if (found) {
          state.currentUserId = found.id;
          if (found.organizationId) S.runAutoAbsent(found.organizationId);
        }
      }
      render();
    });
  });
})(window);
