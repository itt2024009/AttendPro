/**
 * AttendPro Utilities: Time Rules, Haversine GPS, Theme Engine, Charts, Toasts
 */
(function (global) {
  'use strict';

  function esc(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function todayISO(dateObj) {
    var d = dateObj || new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function nowHHMM(dateObj) {
    var d = dateObj || new Date();
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function nowISO(dateObj) {
    var d = dateObj || new Date();
    return d.toISOString();
  }

  function formatDateDisplay(isoDate) {
    if (!isoDate) return '-';
    var parts = isoDate.split('-');
    if (parts.length !== 3) return isoDate;
    return parts[2] + '/' + parts[1] + '/' + parts[0];
  }

  function formatTime12(hhmmOrIso) {
    if (!hhmmOrIso) return 'Not Yet';
    var hh, mm;
    if (hhmmOrIso.indexOf('T') !== -1) {
      var d = new Date(hhmmOrIso);
      if (isNaN(d.getTime())) return hhmmOrIso;
      hh = d.getHours();
      mm = d.getMinutes();
    } else {
      var parts = hhmmOrIso.split(':');
      if (parts.length < 2) return hhmmOrIso;
      hh = parseInt(parts[0], 10);
      mm = parseInt(parts[1], 10);
    }
    var ampm = hh >= 12 ? 'PM' : 'AM';
    var h12 = hh % 12;
    if (h12 === 0) h12 = 12;
    return pad2(h12) + ':' + pad2(mm) + ' ' + ampm;
  }

  function minutesFromHHMM(hhmm) {
    if (!hhmm) return 0;
    var parts = hhmm.split(':');
    return parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10);
  }

  function minutesFromTimestamp(isoOrHHMM) {
    if (!isoOrHHMM) return null;
    if (isoOrHHMM.indexOf('T') !== -1) {
      var d = new Date(isoOrHHMM);
      return d.getHours() * 60 + d.getMinutes();
    }
    return minutesFromHHMM(isoOrHHMM);
  }

  function calcWorkingHours(checkInStr, checkOutStr, breakMinutes) {
    if (!checkInStr) return 0;
    var startMin = minutesFromTimestamp(checkInStr);
    var endMin = checkOutStr ? minutesFromTimestamp(checkOutStr) : minutesFromTimestamp(nowHHMM());
    if (startMin === null || endMin === null) return 0;
    var diff = Math.max(0, endMin - startMin - (breakMinutes || 0));
    return Math.round((diff / 60) * 100) / 100;
  }

  function formatHoursHM(decimalHours) {
    if (!decimalHours || decimalHours <= 0) return '00:00';
    var totalMins = Math.round(decimalHours * 60);
    var h = Math.floor(totalMins / 60);
    var m = totalMins % 60;
    return pad2(h) + ':' + pad2(m);
  }

  /**
   * Evaluates Present / Late / Absent based on Organization Attendance Settings
   */
  function evaluateCheckInStatus(checkInHHMM, rules) {
    var inMins = minutesFromHHMM(checkInHHMM);
    var graceMins = minutesFromHHMM((rules && rules.graceTime) || '08:15');
    var absentMins = minutesFromHHMM((rules && rules.absentAfter) || '09:00');

    if (inMins <= graceMins) return 'Present';
    if (inMins < absentMins) return 'Late';
    return 'Absent';
  }

  function isEarlyDeparture(checkOutStr, rules) {
    if (!checkOutStr) return false;
    var outMins = minutesFromTimestamp(checkOutStr);
    var endMins = minutesFromHHMM((rules && rules.officeEnd) || '17:00');
    return outMins !== null && outMins < endMins;
  }

  /**
   * Haversine distance in metres between two GPS coordinates
   */
  function haversineMetres(lat1, lon1, lat2, lon2) {
    var R = 6371000;
    var toRad = function (deg) {
      return (deg * Math.PI) / 180;
    };
    var dLat = toRad(lat2 - lat1);
    var dLon = toRad(lon2 - lon1);
    var a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    var c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return Math.round(R * c);
  }

  function hexToRgb(hex) {
    var clean = (hex || '#2563eb').replace('#', '');
    if (clean.length === 3) {
      clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
    }
    var num = parseInt(clean, 16);
    if (isNaN(num)) return { r: 37, g: 99, b: 235 };
    return {
      r: (num >> 16) & 255,
      g: (num >> 8) & 255,
      b: num & 255
    };
  }

  function darkenHex(hex, amount) {
    var rgb = hexToRgb(hex);
    var factor = 1 - (amount || 0.16);
    var r = Math.max(0, Math.round(rgb.r * factor));
    var g = Math.max(0, Math.round(rgb.g * factor));
    var b = Math.max(0, Math.round(rgb.b * factor));
    return '#' + pad2(r.toString(16)) + pad2(g.toString(16)) + pad2(b.toString(16));
  }

  function applyBrandTheme(hexColor) {
    var brand = hexColor || '#2563eb';
    var rgb = hexToRgb(brand);
    var root = document.documentElement;
    root.style.setProperty('--brand', brand);
    root.style.setProperty('--brand-dark', darkenHex(brand, 0.18));
    root.style.setProperty('--brand-soft', 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',0.11)');
    root.style.setProperty('--brand-border', 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',0.32)');
    var meta = document.getElementById('meta-theme-color');
    if (meta) meta.setAttribute('content', brand);
  }

  function toast(message, type) {
    var container = document.getElementById('toast-container');
    if (!container) return;
    var el = document.createElement('div');
    el.className = 'toast ' + (type || 'info');
    el.textContent = message;
    container.appendChild(el);
    setTimeout(function () {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 3600);
  }

  function statusBadge(status) {
    var map = {
      Present: '<span class="badge badge-present"><span class="status-dot dot-green"></span>Present</span>',
      Late: '<span class="badge badge-late"><span class="status-dot dot-orange"></span>Late</span>',
      Absent: '<span class="badge badge-absent"><span class="status-dot dot-red"></span>Absent</span>',
      Leave: '<span class="badge badge-leave"><span class="status-dot dot-blue"></span>On Leave</span>'
    };
    return map[status] || '<span class="badge badge-neutral">' + esc(status || '-') + '</span>';
  }

  function renderDonutSVG(segments) {
    var total = segments.reduce(function (acc, s) {
      return acc + s.value;
    }, 0);
    if (total === 0) {
      return '<div style="text-align:center;color:#64748b;padding:24px;">No attendance data yet</div>';
    }
    var r = 52;
    var cx = 70;
    var cy = 70;
    var circ = 2 * Math.PI * r;
    var offset = 0;
    var circles = segments
      .filter(function (s) {
        return s.value > 0;
      })
      .map(function (s) {
        var dash = (s.value / total) * circ;
        var svgCircle =
          '<circle cx="' +
          cx +
          '" cy="' +
          cy +
          '" r="' +
          r +
          '" fill="transparent" stroke="' +
          s.color +
          '" stroke-width="20" stroke-dasharray="' +
          dash.toFixed(2) +
          ' ' +
          circ.toFixed(2) +
          '" stroke-dashoffset="' +
          (-offset).toFixed(2) +
          '" transform="rotate(-90 ' +
          cx +
          ' ' +
          cy +
          ')"/>';
        offset += dash;
        return svgCircle;
      })
      .join('');

    var legend = segments
      .map(function (s) {
        return (
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:0.84rem;padding:4px 0;">' +
          '<span style="display:inline-flex;align-items:center;gap:7px;"><span style="width:10px;height:10px;border-radius:3px;background:' +
          s.color +
          ';display:inline-block;"></span>' +
          esc(s.label) +
          '</span><strong>' +
          s.value +
          '</strong></div>'
        );
      })
      .join('');

    return (
      '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:22px;">' +
      '<svg width="140" height="140" viewBox="0 0 140 140">' +
      '<circle cx="70" cy="70" r="52" fill="transparent" stroke="#e2e8f0" stroke-width="20"/>' +
      circles +
      '<text x="70" y="67" text-anchor="middle" font-size="18" font-weight="800" fill="#0f172a">' +
      total +
      '</text>' +
      '<text x="70" y="84" text-anchor="middle" font-size="10" fill="#64748b">TOTAL</text>' +
      '</svg>' +
      '<div style="min-width:150px;flex:1;">' +
      legend +
      '</div></div>'
    );
  }

  function renderBarChartSVG(bars) {
    var maxVal = Math.max.apply(
      null,
      bars.map(function (b) {
        return b.present + b.late + b.absent;
      }).concat([1])
    );
    var chartH = 120;
    var barW = 28;
    var gap = 22;
    var totalW = bars.length * (barW + gap) + 20;

    var cols = bars
      .map(function (b, idx) {
        var x = 14 + idx * (barW + gap);
        var pH = Math.round((b.present / maxVal) * chartH);
        var lH = Math.round((b.late / maxVal) * chartH);
        var aH = Math.round((b.absent / maxVal) * chartH);
        var yP = chartH - pH;
        var yL = yP - lH;
        var yA = yL - aH;

        return (
          '<g>' +
          '<rect x="' + x + '" y="' + yP + '" width="' + barW + '" height="' + pH + '" rx="3" fill="#16a34a"/>' +
          '<rect x="' + x + '" y="' + yL + '" width="' + barW + '" height="' + lH + '" rx="3" fill="#ea580c"/>' +
          '<rect x="' + x + '" y="' + yA + '" width="' + barW + '" height="' + aH + '" rx="3" fill="#dc2626"/>' +
          '<text x="' + (x + barW / 2) + '" y="' + (chartH + 16) + '" text-anchor="middle" font-size="10" fill="#64748b">' +
          esc(b.label) +
          '</text></g>'
        );
      })
      .join('');

    return (
      '<div style="overflow-x:auto;">' +
      '<svg width="' +
      Math.max(300, totalW) +
      '" height="' +
      (chartH + 28) +
      '" viewBox="0 0 ' +
      Math.max(300, totalW) +
      ' ' +
      (chartH + 28) +
      '">' +
      cols +
      '</svg>' +
      '<div style="display:flex;gap:14px;font-size:0.76rem;color:#64748b;margin-top:6px;">' +
      '<span><b style="color:#16a34a;">■</b> Present</span>' +
      '<span><b style="color:#ea580c;">■</b> Late</span>' +
      '<span><b style="color:#dc2626;">■</b> Absent</span>' +
      '</div></div>'
    );
  }

  global.AttendProUtils = {
    esc: esc,
    todayISO: todayISO,
    nowHHMM: nowHHMM,
    nowISO: nowISO,
    formatDateDisplay: formatDateDisplay,
    formatTime12: formatTime12,
    minutesFromHHMM: minutesFromHHMM,
    calcWorkingHours: calcWorkingHours,
    formatHoursHM: formatHoursHM,
    evaluateCheckInStatus: evaluateCheckInStatus,
    isEarlyDeparture: isEarlyDeparture,
    haversineMetres: haversineMetres,
    applyBrandTheme: applyBrandTheme,
    toast: toast,
    statusBadge: statusBadge,
    renderDonutSVG: renderDonutSVG,
    renderBarChartSVG: renderBarChartSVG
  };
})(window);
