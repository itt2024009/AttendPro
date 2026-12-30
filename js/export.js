/**
 * AttendPro Export Engine: Colour-Coded Excel (.xls), CSV, and Printable PDF Reports
 */
(function (global) {
  'use strict';

  function xmlEsc(val) {
    if (val === null || val === undefined) return '';
    return String(val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function downloadBlob(content, mimeType, filename) {
    var blob = new Blob([content], { type: mimeType });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 200);
  }

  /**
   * Generates Microsoft Excel 2003 SpreadsheetML (.xls) with real cell colours:
   * Present = Green, Late = Orange, Absent = Red, Leave = Blue
   */
  function exportExcelColorCoded(options) {
    var orgName = options.orgName || 'AttendPro Organization';
    var reportTitle = options.title || 'Attendance Report';
    var rows = options.rows || [];
    var filename = (options.filename || 'attendance_report') + '.xls';

    var styleMap = {
      Present: 'sPresent',
      Late: 'sLate',
      Absent: 'sAbsent',
      Leave: 'sLeave'
    };

    var xmlRows = '';
    // Title row
    xmlRows +=
      '<Row ss:Height="24"><Cell ss:MergeAcross="7" ss:StyleID="sTitle"><Data ss:Type="String">' +
      xmlEsc(orgName + ' — ' + reportTitle) +
      '</Data></Cell></Row>';

    // Header row
    var headers = [
      'Employee ID',
      'Employee Name',
      'Department',
      'Date',
      'In Time',
      'Out Time',
      'Hours',
      'Status'
    ];
    xmlRows += '<Row ss:Height="20">';
    headers.forEach(function (h) {
      xmlRows +=
        '<Cell ss:StyleID="sHeader"><Data ss:Type="String">' + xmlEsc(h) + '</Data></Cell>';
    });
    xmlRows += '</Row>';

    // Data rows
    rows.forEach(function (r) {
      var statusStyle = styleMap[r.status] || 'sCell';
      xmlRows += '<Row>';
      xmlRows += '<Cell ss:StyleID="sCell"><Data ss:Type="String">' + xmlEsc(r.empCode || '-') + '</Data></Cell>';
      xmlRows += '<Cell ss:StyleID="sCell"><Data ss:Type="String">' + xmlEsc(r.empName || '-') + '</Data></Cell>';
      xmlRows += '<Cell ss:StyleID="sCell"><Data ss:Type="String">' + xmlEsc(r.department || '-') + '</Data></Cell>';
      xmlRows += '<Cell ss:StyleID="sCell"><Data ss:Type="String">' + xmlEsc(r.date || '-') + '</Data></Cell>';
      xmlRows += '<Cell ss:StyleID="sCell"><Data ss:Type="String">' + xmlEsc(r.inTime || '-') + '</Data></Cell>';
      xmlRows += '<Cell ss:StyleID="sCell"><Data ss:Type="String">' + xmlEsc(r.outTime || '-') + '</Data></Cell>';
      xmlRows += '<Cell ss:StyleID="sCell"><Data ss:Type="String">' + xmlEsc(r.hours || '0 Hrs') + '</Data></Cell>';
      xmlRows += '<Cell ss:StyleID="' + statusStyle + '"><Data ss:Type="String">' + xmlEsc(r.status || '-') + '</Data></Cell>';
      xmlRows += '</Row>';
    });

    var xml =
      '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<?mso-application progid="Excel.Sheet"?>\n' +
      '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"\n' +
      ' xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">\n' +
      ' <Styles>\n' +
      '  <Style ss:ID="Default" ss:Name="Normal"><Font ss:FontName="Calibri" ss:Size="11"/></Style>\n' +
      '  <Style ss:ID="sTitle"><Font ss:FontName="Calibri" ss:Size="13" ss:Bold="1" ss:Color="#0F172A"/><Alignment ss:Vertical="Center"/></Style>\n' +
      '  <Style ss:ID="sHeader"><Font ss:FontName="Calibri" ss:Size="11" ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#1E293B" ss:Pattern="Solid"/><Alignment ss:Vertical="Center"/></Style>\n' +
      '  <Style ss:ID="sCell"><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/></Borders></Style>\n' +
      '  <Style ss:ID="sPresent"><Font ss:Bold="1" ss:Color="#166534"/><Interior ss:Color="#DCFCE7" ss:Pattern="Solid"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#BBF7D0"/></Borders></Style>\n' +
      '  <Style ss:ID="sLate"><Font ss:Bold="1" ss:Color="#9A3412"/><Interior ss:Color="#FFEDD5" ss:Pattern="Solid"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#FED7AA"/></Borders></Style>\n' +
      '  <Style ss:ID="sAbsent"><Font ss:Bold="1" ss:Color="#991B1B"/><Interior ss:Color="#FEE2E2" ss:Pattern="Solid"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#FECACA"/></Borders></Style>\n' +
      '  <Style ss:ID="sLeave"><Font ss:Bold="1" ss:Color="#1E40AF"/><Interior ss:Color="#DBEAFE" ss:Pattern="Solid"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#BFDBFE"/></Borders></Style>\n' +
      ' </Styles>\n' +
      ' <Worksheet ss:Name="Attendance">\n' +
      '  <Table>\n' +
      '   <Column ss:Width="85"/><Column ss:Width="150"/><Column ss:Width="120"/><Column ss:Width="90"/><Column ss:Width="90"/><Column ss:Width="90"/><Column ss:Width="80"/><Column ss:Width="90"/>\n' +
      xmlRows +
      '  </Table>\n' +
      ' </Worksheet>\n' +
      '</Workbook>';

    downloadBlob(xml, 'application/vnd.ms-excel;charset=utf-8;', filename);
  }

  function exportCSV(options) {
    var rows = options.rows || [];
    var filename = (options.filename || 'attendance_report') + '.csv';
    var csvEscape = function (v) {
      var s = String(v === undefined || v === null ? '' : v);
      if (s.indexOf(',') !== -1 || s.indexOf('"') !== -1 || s.indexOf('\n') !== -1) {
        return '"' + s.replace(/"/g, '""') + '"';
      }
      return s;
    };
    var lines = [
      ['Employee ID', 'Employee Name', 'Department', 'Date', 'In Time', 'Out Time', 'Hours', 'Status']
        .map(csvEscape)
        .join(',')
    ];
    rows.forEach(function (r) {
      lines.push(
        [r.empCode, r.empName, r.department, r.date, r.inTime, r.outTime, r.hours, r.status]
          .map(csvEscape)
          .join(',')
      );
    });
    downloadBlob('\uFEFF' + lines.join('\r\n'), 'text/csv;charset=utf-8;', filename);
  }

  function printPDFReport() {
    window.print();
  }

  global.AttendProExport = {
    exportExcelColorCoded: exportExcelColorCoded,
    exportCSV: exportCSV,
    printPDFReport: printPDFReport
  };
})(window);
