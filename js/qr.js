/**
 * AttendPro Pure-JS QR Code SVG Generator (Model 2, Version 2-L, 25x25)
 * Generates standard scannable QR codes completely offline with zero external dependencies.
 */
(function (global) {
  'use strict';

  var GF_EXP = new Uint8Array(512);
  var GF_LOG = new Uint8Array(256);
  (function initGalois() {
    var x = 1;
    for (var i = 0; i < 255; i++) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (var j = 255; j < 512; j++) {
      GF_EXP[j] = GF_EXP[j - 255];
    }
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  function rsGeneratorPoly(ecLen) {
    var poly = [1];
    for (var i = 0; i < ecLen; i++) {
      var next = new Array(poly.length + 1).fill(0);
      var factor = GF_EXP[i];
      for (var j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsEncode(dataBytes, ecLen) {
    var gen = rsGeneratorPoly(ecLen);
    var res = new Array(dataBytes.length + ecLen).fill(0);
    for (var i = 0; i < dataBytes.length; i++) res[i] = dataBytes[i];

    for (var k = 0; k < dataBytes.length; k++) {
      var coef = res[k];
      if (coef !== 0) {
        for (var j = 0; j < gen.length; j++) {
          res[k + j] ^= gfMul(gen[j], coef);
        }
      }
    }
    return res.slice(dataBytes.length);
  }

  function encodeDataV2L(text) {
    var bytes = [];
    for (var i = 0; i < text.length; i++) {
      var code = text.charCodeAt(i);
      bytes.push(code & 0xff);
    }
    if (bytes.length > 32) {
      bytes = bytes.slice(0, 32);
    }

    var bits = [];
    function pushBits(val, len) {
      for (var b = len - 1; b >= 0; b--) {
        bits.push((val >> b) & 1);
      }
    }

    // Mode: Byte (0100), Count: 8 bits
    pushBits(4, 4);
    pushBits(bytes.length, 8);
    for (var j = 0; j < bytes.length; j++) {
      pushBits(bytes[j], 8);
    }

    var maxDataBits = 34 * 8; // 272 bits for Version 2-L
    var termLen = Math.min(4, maxDataBits - bits.length);
    pushBits(0, termLen);
    while (bits.length % 8 !== 0) bits.push(0);

    var padBytes = [0xec, 0x11];
    var p = 0;
    while (bits.length < maxDataBits) {
      pushBits(padBytes[p % 2], 8);
      p++;
    }

    var dataCodewords = [];
    for (var k = 0; k < bits.length; k += 8) {
      var byteVal = 0;
      for (var bit = 0; bit < 8; bit++) {
        byteVal = (byteVal << 1) | bits[k + bit];
      }
      dataCodewords.push(byteVal);
    }

    var ecc = rsEncode(dataCodewords, 10);
    return dataCodewords.concat(ecc); // 44 total codewords
  }

  function buildMatrix(codewords) {
    var size = 25; // Version 2
    var modules = Array.from({ length: size }, function () {
      return new Array(size).fill(null);
    });
    var isFunc = Array.from({ length: size }, function () {
      return new Array(size).fill(false);
    });

    function setFunc(r, c, val) {
      if (r >= 0 && r < size && c >= 0 && c < size) {
        modules[r][c] = val;
        isFunc[r][c] = true;
      }
    }

    function drawFinder(top, left) {
      for (var r = -1; r <= 7; r++) {
        for (var c = -1; c <= 7; c++) {
          var rr = top + r;
          var cc = left + c;
          if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
          var inside = r >= 0 && r <= 6 && c >= 0 && c <= 6;
          var dark =
            inside &&
            (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
          setFunc(rr, cc, dark ? 1 : 0);
        }
      }
    }

    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    // Alignment pattern at (18, 18) for Version 2
    for (var ar = -2; ar <= 2; ar++) {
      for (var ac = -2; ac <= 2; ac++) {
        var darkA = Math.max(Math.abs(ar), Math.abs(ac)) !== 1;
        setFunc(18 + ar, 18 + ac, darkA ? 1 : 0);
      }
    }

    // Timing patterns
    for (var i = 8; i < size - 8; i++) {
      var val = i % 2 === 0 ? 1 : 0;
      if (!isFunc[6][i]) setFunc(6, i, val);
      if (!isFunc[i][6]) setFunc(i, 6, val);
    }

    // Dark module & reserve format info areas
    setFunc(size - 8, 8, 1);
    for (var f = 0; f < 9; f++) {
      if (!isFunc[8][f]) setFunc(8, f, 0);
      if (!isFunc[f][8]) setFunc(f, 8, 0);
    }
    for (var f2 = 0; f2 < 8; f2++) {
      if (!isFunc[8][size - 1 - f2]) setFunc(8, size - 1 - f2, 0);
      if (f2 < 7 && !isFunc[size - 1 - f2][8]) setFunc(size - 1 - f2, 8, 0);
    }

    // Convert codewords to bit stream (+7 remainder bits for V2)
    var bitStream = [];
    for (var w = 0; w < codewords.length; w++) {
      for (var b = 7; b >= 0; b--) {
        bitStream.push((codewords[w] >> b) & 1);
      }
    }
    for (var rem = 0; rem < 7; rem++) bitStream.push(0);

    // Place data bits in zig-zag
    var bitIdx = 0;
    var upward = true;
    for (var right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var step = 0; step < size; step++) {
        var row = upward ? size - 1 - step : step;
        for (var dx = 0; dx < 2; dx++) {
          var col = right - dx;
          if (!isFunc[row][col]) {
            var bit = bitIdx < bitStream.length ? bitStream[bitIdx++] : 0;
            modules[row][col] = bit;
          }
        }
      }
      upward = !upward;
    }

    // Mask pattern 0: (row + col) % 2 === 0 (best balance with quick evaluation)
    var bestMask = 0;
    var bestScore = Infinity;
    var bestGrid = null;

    for (var mask = 0; mask < 8; mask++) {
      var grid = modules.map(function (r) {
        return r.slice();
      });

      for (var r = 0; r < size; r++) {
        for (var c = 0; c < size; c++) {
          if (!isFunc[r][c]) {
            var invert = false;
            if (mask === 0) invert = (r + c) % 2 === 0;
            else if (mask === 1) invert = r % 2 === 0;
            else if (mask === 2) invert = c % 3 === 0;
            else if (mask === 3) invert = (r + c) % 3 === 0;
            else if (mask === 4) invert = (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
            else if (mask === 5) invert = ((r * c) % 2) + ((r * c) % 3) === 0;
            else if (mask === 6) invert = (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
            else if (mask === 7) invert = (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
            if (invert) grid[r][c] ^= 1;
          }
        }
      }

      // Apply format bits for EC Level L (01) + mask
      var data5 = (1 << 3) | mask;
      var remBits = data5 << 10;
      for (var bitPos = 14; bitPos >= 10; bitPos--) {
        if ((remBits >> bitPos) & 1) {
          remBits ^= 0x537 << (bitPos - 10);
        }
      }
      var formatBits = ((data5 << 10) | remBits) ^ 0x5412;

      for (var fi = 0; fi < 15; fi++) {
        var fBit = (formatBits >> fi) & 1;
        // Vertical copy
        if (fi < 6) grid[fi][8] = fBit;
        else if (fi < 8) grid[fi + 1][8] = fBit;
        else grid[size - 15 + fi][8] = fBit;

        // Horizontal copy
        if (fi < 8) grid[8][size - 1 - fi] = fBit;
        else if (fi < 9) grid[8][15 - fi] = fBit;
        else grid[8][14 - fi] = fBit;
      }

      // Simple penalty score (dark balance + adjacent runs)
      var darkCount = 0;
      var runs = 0;
      for (var pr = 0; pr < size; pr++) {
        var runLen = 1;
        for (var pc = 0; pc < size; pc++) {
          if (grid[pr][pc] === 1) darkCount++;
          if (pc > 0) {
            if (grid[pr][pc] === grid[pr][pc - 1]) runLen++;
            else {
              if (runLen >= 5) runs += runLen - 2;
              runLen = 1;
            }
          }
        }
      }
      var balancePenalty = Math.abs((darkCount * 100) / (size * size) - 50) * 2;
      var score = runs + balancePenalty;
      if (score < bestScore) {
        bestScore = score;
        bestMask = mask;
        bestGrid = grid;
      }
    }

    return bestGrid;
  }

  function renderQRCodeSVG(text, pxSize) {
    var sizePx = pxSize || 200;
    var codewords = encodeDataV2L(text);
    var grid = buildMatrix(codewords);
    var n = grid.length;
    var quiet = 2;
    var total = n + quiet * 2;
    var paths = [];

    for (var r = 0; r < n; r++) {
      for (var c = 0; c < n; c++) {
        if (grid[r][c] === 1) {
          paths.push('M' + (c + quiet) + ',' + (r + quiet) + 'h1v1h-1z');
        }
      }
    }

    return (
      '<svg xmlns="http://www.w3.org/2000/svg" width="' +
      sizePx +
      '" height="' +
      sizePx +
      '" viewBox="0 0 ' +
      total +
      ' ' +
      total +
      '" shape-rendering="crispEdges">' +
      '<rect width="' +
      total +
      '" height="' +
      total +
      '" fill="#ffffff"/>' +
      '<path d="' +
      paths.join('') +
      '" fill="#0f172a"/>' +
      '</svg>'
    );
  }

  global.AttendProQR = {
    renderSVG: renderQRCodeSVG
  };
})(window);
