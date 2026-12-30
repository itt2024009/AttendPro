/**
 * AttendPro Multi-Tenant Data Store (localStorage + Optional Live LAN Server Sync)
 */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'attendpro_db_v1';
  var SESSION_KEY = 'attendpro_session_v1';
  var U = global.AttendProUtils;

  var serverMode = false;
  var detectedClientIp = '127.0.0.1';

  function buildSeedData() {
    var today = U.todayISO();
    var d1 = shiftDateISO(-1);
    var d2 = shiftDateISO(-2);
    var d3 = shiftDateISO(-3);
    var d4 = shiftDateISO(-4);

    return {
      version: 1,
      organizations: [
        {
          id: 'org-abc',
          name: 'ABC Technologies',
          type: 'Company',
          themeColor: '#2563eb',
          logoDataUrl: '',
          active: true,
          createdAt: d4
        },
        {
          id: 'org-xyz',
          name: 'XYZ University',
          type: 'University',
          themeColor: '#059669',
          logoDataUrl: '',
          active: true,
          createdAt: d4
        }
      ],
      departments: [
        { id: 'dept-eng', organizationId: 'org-abc', name: 'Software Engineering' },
        { id: 'dept-hr', organizationId: 'org-abc', name: 'Human Resources' },
        { id: 'dept-ops', organizationId: 'org-abc', name: 'Operations' },
        { id: 'dept-cs', organizationId: 'org-xyz', name: 'Computer Science' },
        { id: 'dept-adm', organizationId: 'org-xyz', name: 'Administration' }
      ],
      shifts: [
        { id: 'shift-abc-day', organizationId: 'org-abc', name: 'Regular Day Shift', startTime: '08:00', endTime: '17:00' },
        { id: 'shift-abc-flex', organizationId: 'org-abc', name: 'Afternoon Shift', startTime: '13:00', endTime: '21:00' },
        { id: 'shift-xyz-morn', organizationId: 'org-xyz', name: 'Academic Morning', startTime: '08:30', endTime: '16:30' }
      ],
      attendanceSettings: {
        'org-abc': {
          officeStart: '08:00',
          graceTime: '08:15',
          lateTime: '08:16',
          absentAfter: '09:00',
          officeEnd: '17:00',
          autoAbsentEnabled: true,
          breakMinutes: 0
        },
        'org-xyz': {
          officeStart: '08:30',
          graceTime: '08:45',
          lateTime: '08:46',
          absentAfter: '09:30',
          officeEnd: '16:30',
          autoAbsentEnabled: true,
          breakMinutes: 0
        }
      },
      securitySettings: {
        'org-abc': {
          ipEnabled: false,
          allowedIps: ['127.0.0.1', '::1', '123.45.67.89'],
          gpsEnabled: false,
          officeLat: 6.9271,
          officeLng: 79.8612,
          radiusMetres: 150,
          qrEnabled: false,
          qrIntervalSec: 30,
          selfieEnabled: false
        },
        'org-xyz': {
          ipEnabled: false,
          allowedIps: ['127.0.0.1', '::1'],
          gpsEnabled: false,
          officeLat: 6.9022,
          officeLng: 79.8611,
          radiusMetres: 200,
          qrEnabled: false,
          qrIntervalSec: 60,
          selfieEnabled: false
        }
      },
      users: [
        {
          id: 'usr-super',
          organizationId: null,
          role: 'super_admin',
          name: 'System Super Admin',
          email: 'superadmin@attendpro.com',
          password: 'admin123',
          empCode: 'SA-001',
          departmentId: null,
          shiftId: null,
          designation: 'Platform Owner',
          phone: '+94 77 000 0000',
          active: true
        },
        {
          id: 'usr-abc-admin',
          organizationId: 'org-abc',
          role: 'org_admin',
          name: 'Sarah Fernando',
          email: 'admin@abc.com',
          password: 'admin123',
          empCode: 'ADM-01',
          departmentId: 'dept-hr',
          shiftId: 'shift-abc-day',
          designation: 'HR & Operations Admin',
          phone: '+94 77 111 2233',
          active: true
        },
        {
          id: 'usr-abc-1',
          organizationId: 'org-abc',
          role: 'employee',
          name: 'Mohamed Ahsan',
          email: 'ahsan@abc.com',
          password: 'emp123',
          empCode: 'EMP-001',
          departmentId: 'dept-eng',
          shiftId: 'shift-abc-day',
          designation: 'Senior Software Engineer',
          phone: '+94 77 234 5678',
          active: true
        },
        {
          id: 'usr-abc-2',
          organizationId: 'org-abc',
          role: 'employee',
          name: 'Ashfak Ahmed',
          email: 'ashfak@abc.com',
          password: 'emp123',
          empCode: 'EMP-002',
          departmentId: 'dept-eng',
          shiftId: 'shift-abc-day',
          designation: 'UI/UX Designer',
          phone: '+94 77 345 6789',
          active: true
        },
        {
          id: 'usr-abc-3',
          organizationId: 'org-abc',
          role: 'employee',
          name: 'Hamna Riyaz',
          email: 'hamna@abc.com',
          password: 'emp123',
          empCode: 'EMP-003',
          departmentId: 'dept-ops',
          shiftId: 'shift-abc-day',
          designation: 'QA Analyst',
          phone: '+94 77 456 7890',
          active: true
        },
        {
          id: 'usr-abc-4',
          organizationId: 'org-abc',
          role: 'employee',
          name: 'Askiya Nazeer',
          email: 'askiya@abc.com',
          password: 'emp123',
          empCode: 'EMP-004',
          departmentId: 'dept-hr',
          shiftId: 'shift-abc-day',
          designation: 'People Coordinator',
          phone: '+94 77 567 8901',
          active: true
        },
        {
          id: 'usr-xyz-admin',
          organizationId: 'org-xyz',
          role: 'org_admin',
          name: 'Dr. Kamal Perera',
          email: 'admin@xyz.edu',
          password: 'admin123',
          empCode: 'UNI-ADM',
          departmentId: 'dept-adm',
          shiftId: 'shift-xyz-morn',
          designation: 'Registrar Admin',
          phone: '+94 71 222 3344',
          active: true
        },
        {
          id: 'usr-xyz-1',
          organizationId: 'org-xyz',
          role: 'employee',
          name: 'Nadia Silva',
          email: 'nadia@xyz.edu',
          password: 'emp123',
          empCode: 'FAC-101',
          departmentId: 'dept-cs',
          shiftId: 'shift-xyz-morn',
          designation: 'Lecturer',
          phone: '+94 71 987 6543',
          active: true
        }
      ],
      attendance: [
        {
          id: 'att-seed-1',
          organizationId: 'org-abc',
          userId: 'usr-abc-2',
          date: today,
          checkIn: '08:25',
          checkOut: null,
          workingHours: 0,
          status: 'Late',
          verificationMethod: 'Office Wi-Fi',
          earlyDeparture: false,
          checkInIp: '127.0.0.1'
        },
        {
          id: 'att-seed-2',
          organizationId: 'org-abc',
          userId: 'usr-abc-4',
          date: today,
          checkIn: '07:55',
          checkOut: null,
          workingHours: 0,
          status: 'Present',
          verificationMethod: 'Office Wi-Fi',
          earlyDeparture: false,
          checkInIp: '127.0.0.1'
        },
        {
          id: 'att-seed-3',
          organizationId: 'org-abc',
          userId: 'usr-abc-1',
          date: d1,
          checkIn: '08:05',
          checkOut: '17:05',
          workingHours: 9.0,
          status: 'Present',
          verificationMethod: 'Office Wi-Fi + GPS',
          earlyDeparture: false,
          checkInIp: '127.0.0.1'
        },
        {
          id: 'att-seed-4',
          organizationId: 'org-abc',
          userId: 'usr-abc-2',
          date: d1,
          checkIn: '08:22',
          checkOut: '17:00',
          workingHours: 8.63,
          status: 'Late',
          verificationMethod: 'Dynamic QR',
          earlyDeparture: false,
          checkInIp: '127.0.0.1'
        },
        {
          id: 'att-seed-5',
          organizationId: 'org-abc',
          userId: 'usr-abc-3',
          date: d1,
          checkIn: null,
          checkOut: null,
          workingHours: 0,
          status: 'Absent',
          verificationMethod: 'Auto-Absent',
          earlyDeparture: false,
          checkInIp: ''
        },
        {
          id: 'att-seed-6',
          organizationId: 'org-abc',
          userId: 'usr-abc-4',
          date: d1,
          checkIn: '07:58',
          checkOut: '17:10',
          workingHours: 9.2,
          status: 'Present',
          verificationMethod: 'Office Wi-Fi',
          earlyDeparture: false,
          checkInIp: '127.0.0.1'
        },
        {
          id: 'att-seed-7',
          organizationId: 'org-abc',
          userId: 'usr-abc-1',
          date: d2,
          checkIn: '08:14',
          checkOut: '17:00',
          workingHours: 8.77,
          status: 'Present',
          verificationMethod: 'Office Wi-Fi',
          earlyDeparture: false,
          checkInIp: '127.0.0.1'
        },
        {
          id: 'att-seed-8',
          organizationId: 'org-abc',
          userId: 'usr-abc-1',
          date: d3,
          checkIn: '08:27',
          checkOut: '17:15',
          workingHours: 8.8,
          status: 'Late',
          verificationMethod: 'GPS',
          earlyDeparture: false,
          checkInIp: '127.0.0.1'
        },
        {
          id: 'att-seed-9',
          organizationId: 'org-xyz',
          userId: 'usr-xyz-1',
          date: today,
          checkIn: '08:20',
          checkOut: null,
          workingHours: 0,
          status: 'Present',
          verificationMethod: 'Office Wi-Fi',
          earlyDeparture: false,
          checkInIp: '127.0.0.1'
        }
      ],
      leaves: [
        {
          id: 'lv-1',
          organizationId: 'org-abc',
          userId: 'usr-abc-3',
          fromDate: today,
          toDate: today,
          type: 'Sick Leave',
          reason: 'Medical appointment',
          status: 'Approved',
          createdAt: d1
        }
      ],
      holidays: [
        {
          id: 'hol-1',
          organizationId: 'org-abc',
          date: shiftDateISO(10),
          title: 'Company Annual Day'
        },
        {
          id: 'hol-2',
          organizationId: 'org-xyz',
          date: shiftDateISO(12),
          title: 'University Convocation'
        }
      ],
      notifications: [
        {
          id: 'notif-1',
          organizationId: 'org-abc',
          userId: 'usr-abc-1',
          message: 'Welcome to ABC Technologies AttendPro portal! Check-in before 08:15 AM to stay Present.',
          type: 'info',
          read: false,
          createdAt: today
        }
      ],
      auditLogs: [
        {
          id: 'log-1',
          organizationId: 'org-abc',
          actorName: 'System Super Admin',
          action: 'Initialized ABC Technologies multi-tenant workspace',
          timestamp: d4 + ' 09:00'
        }
      ]
    };
  }

  function shiftDateISO(daysDelta) {
    var d = new Date();
    d.setDate(d.getDate() + daysDelta);
    return U.todayISO(d);
  }

  var db = null;

  function loadLocal() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        db = JSON.parse(raw);
        return db;
      }
    } catch (e) {
      // Ignore parse errors and re-seed
    }
    db = buildSeedData();
    saveLocal();
    return db;
  }

  function saveLocal() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    } catch (e) {
      // Handle storage quota safely
    }
  }

  function syncToServer() {
    if (!serverMode || typeof fetch === 'undefined') return;
    fetch('/api/db', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(db)
    }).catch(function () {});
  }

  function save() {
    saveLocal();
    syncToServer();
  }

  function init(callback) {
    loadLocal();
    if (
      typeof window !== 'undefined' &&
      (window.location.protocol === 'http:' || window.location.protocol === 'https:') &&
      typeof fetch !== 'undefined'
    ) {
      Promise.all([
        fetch('/api/ip')
          .then(function (r) {
            return r.ok ? r.json() : null;
          })
          .catch(function () {
            return null;
          }),
        fetch('/api/db')
          .then(function (r) {
            return r.ok ? r.json() : null;
          })
          .catch(function () {
            return null;
          })
      ]).then(function (results) {
        var ipRes = results[0];
        var dbRes = results[1];
        if (ipRes && ipRes.ip) {
          serverMode = true;
          detectedClientIp = ipRes.ip;
        }
        if (dbRes && dbRes.organizations) {
          serverMode = true;
          db = dbRes;
          saveLocal();
        } else if (serverMode) {
          syncToServer();
        }
        if (callback) callback();
      });
    } else {
      if (callback) callback();
    }
  }

  function getDB() {
    if (!db) loadLocal();
    return db;
  }

  function resetDemoData() {
    db = buildSeedData();
    save();
  }

  function importDBJson(jsonObj) {
    if (!jsonObj || !Array.isArray(jsonObj.organizations) || !Array.isArray(jsonObj.users)) {
      throw new Error('Invalid AttendPro backup JSON file.');
    }
    db = jsonObj;
    save();
  }

  function getSession() {
    try {
      var raw = localStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function setSession(userId) {
    try {
      if (userId) localStorage.setItem(SESSION_KEY, JSON.stringify({ userId: userId }));
      else localStorage.removeItem(SESSION_KEY);
    } catch (e) {}
  }

  function uid(prefix) {
    return (prefix || 'id') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
  }

  function addAudit(orgId, actorName, action) {
    getDB().auditLogs.unshift({
      id: uid('log'),
      organizationId: orgId || null,
      actorName: actorName,
      action: action,
      timestamp: U.todayISO() + ' ' + U.nowHHMM()
    });
    if (getDB().auditLogs.length > 200) {
      getDB().auditLogs.length = 200;
    }
  }

  function addNotification(orgId, userId, message, type) {
    getDB().notifications.unshift({
      id: uid('notif'),
      organizationId: orgId,
      userId: userId,
      message: message,
      type: type || 'info',
      read: false,
      createdAt: U.todayISO() + ' ' + U.nowHHMM()
    });
  }

  /**
   * Automatically marks employees as Absent if:
   * - Current date is today
   * - Current time > Absent Cut-off Time
   * - Not a company holiday
   * - Employee has no attendance record today and is not on Approved Leave
   */
  function runAutoAbsent(orgId) {
    var data = getDB();
    var rules = data.attendanceSettings[orgId];
    if (!rules || !rules.autoAbsentEnabled) return 0;

    var today = U.todayISO();
    var isHoliday = data.holidays.some(function (h) {
      return h.organizationId === orgId && h.date === today;
    });
    if (isHoliday) return 0;

    var nowMin = U.minutesFromHHMM(U.nowHHMM());
    var cutoffMin = U.minutesFromHHMM(rules.absentAfter || '09:00');
    if (nowMin < cutoffMin) return 0;

    var employees = data.users.filter(function (u) {
      return u.organizationId === orgId && u.role === 'employee' && u.active;
    });

    var count = 0;
    employees.forEach(function (emp) {
      var hasRecord = data.attendance.some(function (a) {
        return a.organizationId === orgId && a.userId === emp.id && a.date === today;
      });
      if (hasRecord) return;

      var onLeave = data.leaves.some(function (l) {
        return (
          l.organizationId === orgId &&
          l.userId === emp.id &&
          l.status === 'Approved' &&
          l.fromDate <= today &&
          l.toDate >= today
        );
      });

      if (onLeave) {
        data.attendance.push({
          id: uid('att'),
          organizationId: orgId,
          userId: emp.id,
          date: today,
          checkIn: null,
          checkOut: null,
          workingHours: 0,
          status: 'Leave',
          verificationMethod: 'Approved Leave',
          earlyDeparture: false,
          checkInIp: ''
        });
      } else {
        data.attendance.push({
          id: uid('att'),
          organizationId: orgId,
          userId: emp.id,
          date: today,
          checkIn: null,
          checkOut: null,
          workingHours: 0,
          status: 'Absent',
          verificationMethod: 'Auto-Absent',
          earlyDeparture: false,
          checkInIp: ''
        });
        addNotification(orgId, emp.id, 'Marked Absent for ' + U.formatDateDisplay(today) + ' (missed cut-off ' + U.formatTime12(rules.absentAfter) + ').', 'danger');
        count++;
      }
    });

    if (count > 0) save();
    return count;
  }

  function isServerMode() {
    return serverMode;
  }

  function getDetectedIp() {
    return detectedClientIp;
  }

  global.AttendProStore = {
    init: init,
    getDB: getDB,
    save: save,
    resetDemoData: resetDemoData,
    importDBJson: importDBJson,
    getSession: getSession,
    setSession: setSession,
    uid: uid,
    addAudit: addAudit,
    addNotification: addNotification,
    runAutoAbsent: runAutoAbsent,
    isServerMode: isServerMode,
    getDetectedIp: getDetectedIp
  };
})(window);
