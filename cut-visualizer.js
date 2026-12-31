/* ==========================================================================
   Woodshop 2D Plywood & Board Cut-Layout Visualizer
   Renders architectural to-scale SVG diagrams for sequenced Kreg ACS plans,
   rough transport cuts, and automatic guillotine-packed sheet layouts.
   ========================================================================== */

(function (global) {
  'use strict';

  const GROUP_COLORS = {
    fronts: { fill: '#E7C59B', stroke: '#8E531E', text: '#3F2107', label: 'Drawer Fronts (Grain-Matched)' },
    top: { fill: '#BDD4E7', stroke: '#2F5575', text: '#162D40', label: 'Top Sled (PRO-200)' },
    middle: { fill: '#BBDCC9', stroke: '#296348', text: '#123624', label: 'Middle Sled (Brother)' },
    bottom: { fill: '#ECC4B8', stroke: '#9B422B', text: '#4C1B0F', label: 'Bottom Paper Drawer' },
    cabinet: { fill: '#D8D0C4', stroke: '#6A6156', text: '#2D2924', label: 'Cabinet / Misc' },
    sides: { fill: '#E7C59B', stroke: '#8E531E', text: '#3F2107', label: 'Carcass Sides & Blocks' },
    decks: { fill: '#BDD4E7', stroke: '#2F5575', text: '#162D40', label: 'Top & Doubled Caster Base' },
    shelves: { fill: '#BBDCC9', stroke: '#296348', text: '#123624', label: 'Fixed & Adjustable Shelves' },
    header: { fill: '#ECC4B8', stroke: '#9B422B', text: '#4C1B0F', label: 'Header Pivot Cleat & Apron' },
    trim: { fill: '#D8D0C4', stroke: '#6A6156', text: '#2D2924', label: 'Solid Oak Frame & Stops' },
  };

  function getGroupStyle(groupKey) {
    return GROUP_COLORS[groupKey] || GROUP_COLORS.cabinet;
  }

  /**
   * Format decimal inches into clean woodworking fractions (nearest 1/16").
   */
  function formatInches(val) {
    if (typeof val !== 'number' || Number.isNaN(val)) return String(val || '');
    const whole = Math.floor(val + 1e-6);
    const frac = val - whole;
    const sixteenths = Math.round(frac * 16);
    if (sixteenths === 0) return `${whole}"`;
    if (sixteenths === 16) return `${whole + 1}"`;

    let num = sixteenths;
    let den = 16;
    while (num % 2 === 0 && den > 1) {
      num /= 2;
      den /= 2;
    }
    return whole > 0 ? `${whole}-${num}/${den}"` : `${num}/${den}"`;
  }

  /**
   * Fallback kerf-aware guillotine bin packer for future projects that do not
   * supply explicit manual slice placements.
   */
  function autoPackSheet(sheetW, sheetH, cutItems, kerf = 0.125) {
    const rects = [];
    cutItems.forEach((item) => {
      if (!item.w || !item.h) return;
      const qty = Math.max(1, item.qty || 1);
      for (let i = 0; i < qty; i++) {
        rects.push({
          placementId: `${item.id}#${i}`,
          cutId: item.id,
          instanceIndex: i,
          code: qty > 1 ? `${item.code}${String.fromCharCode(97 + i)}` : item.code,
          name: item.name,
          group: item.group || 'cabinet',
          w: item.w,
          h: item.h,
          grainAlongX: item.grain === 'horizontal',
        });
      }
    });

    rects.sort((a, b) => Math.max(b.w, b.h) - Math.max(a.w, a.h) || b.w * b.h - a.w * a.h);

    let freeRects = [{ x: 0, y: 0, w: sheetW, h: sheetH }];
    const placements = [];

    rects.forEach((part) => {
      let bestIdx = -1;
      let bestRotated = false;
      let bestScore = Infinity;

      freeRects.forEach((fr, idx) => {
        if (part.w <= fr.w + 1e-6 && part.h <= fr.h + 1e-6) {
          const score = Math.min(fr.w - part.w, fr.h - part.h);
          if (score < bestScore) {
            bestScore = score;
            bestIdx = idx;
            bestRotated = false;
          }
        }
        if (!part.grainAlongX && part.h <= fr.w + 1e-6 && part.w <= fr.h + 1e-6) {
          const score = Math.min(fr.w - part.h, fr.h - part.w);
          if (score < bestScore) {
            bestScore = score;
            bestIdx = idx;
            bestRotated = true;
          }
        }
      });

      if (bestIdx === -1) return;
      const fr = freeRects.splice(bestIdx, 1)[0];
      const pw = bestRotated ? part.h : part.w;
      const ph = bestRotated ? part.w : part.h;

      placements.push({
        ...part,
        x: fr.x,
        y: fr.y,
        w: pw,
        h: ph,
        slice: 1,
      });

      const rightW = fr.w - pw - kerf;
      const bottomH = fr.h - ph - kerf;
      if (rightW > 0.5) {
        freeRects.push({ x: fr.x + pw + kerf, y: fr.y, w: rightW, h: ph });
      }
      if (bottomH > 0.5) {
        freeRects.push({ x: fr.x, y: fr.y + ph + kerf, w: fr.w, h: bottomH });
      }
    });

    return placements;
  }

  /**
   * Build the interactive SVG element for a plywood/board sheet layout.
   */
  function renderSheetSVG(container, options) {
    const {
      sheet,
      mode = 'final',
      activeSlice = 'all',
      showKerf = true,
      showGrain = true,
      dimCut = true,
      selectedPlacementId = null,
      isPlacementCut = () => false,
      onSelectPiece = () => {},
    } = options;

    const W = sheet.width || 96;
    const H = sheet.height || 48;
    const kerf = sheet.kerf || 0.125;

    const padL = 7.5;
    const padT = mode === 'rough' ? 8.5 : 9.5;
    const padR = 4;
    const padB = 5.5;
    const vbW = W + padL + padR;
    const vbH = H + padT + padB;

    const ns = 'http://www.w3.org/2000/svg';
    const el = (tag, attrs = {}, text = null) => {
      const node = document.createElementNS(ns, tag);
      Object.entries(attrs).forEach(([k, v]) => {
        if (v !== undefined && v !== null) node.setAttribute(k, String(v));
      });
      if (text !== null) node.textContent = text;
      return node;
    };

    const svg = el('svg', {
      class: 'sheet-svg',
      viewBox: `${-padL} ${-padT} ${vbW} ${vbH}`,
      role: 'img',
      'aria-label': `${sheet.name} 2D cut layout diagram`,
    });

    // Defs: subtle wood hatch for offcuts + diagonal cut overlay hatch
    const defs = el('defs');

    const cutPattern = el('pattern', {
      id: 'cut-hatch',
      width: '2.2',
      height: '2.2',
      patternUnits: 'userSpaceOnUse',
      patternTransform: 'rotate(45)',
    });
    cutPattern.appendChild(el('line', {
      x1: 0, y1: 0, x2: 0, y2: 2.2,
      stroke: '#1F5A3D',
      'stroke-width': '0.55',
      'stroke-opacity': '0.35',
    }));
    defs.appendChild(cutPattern);

    const offcutPattern = el('pattern', {
      id: 'offcut-hatch',
      width: '2.6',
      height: '2.6',
      patternUnits: 'userSpaceOnUse',
      patternTransform: 'rotate(-45)',
    });
    offcutPattern.appendChild(el('line', {
      x1: 0, y1: 0, x2: 0, y2: 2.6,
      stroke: '#8D8070',
      'stroke-width': '0.32',
      'stroke-opacity': '0.28',
    }));
    defs.appendChild(offcutPattern);

    const trimPattern = el('pattern', {
      id: 'trim-margin-hatch',
      width: '1.8',
      height: '1.8',
      patternUnits: 'userSpaceOnUse',
      patternTransform: 'rotate(45)',
    });
    trimPattern.appendChild(el('line', {
      x1: 0, y1: 0, x2: 0, y2: 1.8,
      stroke: '#B8422B',
      'stroke-width': '0.4',
      'stroke-opacity': '0.42',
    }));
    defs.appendChild(trimPattern);

    svg.appendChild(defs);

    // Base Sheet Panel (48" x 96")
    svg.appendChild(el('rect', {
      x: 0,
      y: 0,
      width: W,
      height: H,
      fill: '#EFE6D8',
      stroke: '#7D7060',
      'stroke-width': '0.45',
      rx: '0.3',
    }));

    // Subtle horizontal sheet grain texture lines
    if (showGrain) {
      const grainGroup = el('g', { opacity: '0.18' });
      for (let gy = 3; gy < H; gy += 4) {
        grainGroup.appendChild(el('line', {
          x1: 0.3,
          y1: gy,
          x2: W - 0.3,
          y2: gy,
          stroke: '#8B6944',
          'stroke-width': '0.14',
          'stroke-dasharray': gy % 8 === 0 ? '8 2.5' : 'none',
        }));
      }
      svg.appendChild(grainGroup);
    }

    // Helper to clamp SVG font size so text never overflows available width
    function fitFontSize(text, maxWidth, maxSize, charRatio = 0.6) {
      if (!text) return maxSize;
      const needed = (maxWidth - 1.2) / Math.max(1, text.length * charRatio);
      return Math.max(0.85, Math.min(maxSize, needed));
    }

    // Top Ruler (X: 0" to 96") — uses CSS variables for crisp light & dark contrast
    const rulerColor = 'var(--ink-muted)';
    svg.appendChild(el('line', { x1: 0, y1: -1.6, x2: W, y2: -1.6, stroke: rulerColor, 'stroke-width': '0.2' }));
    for (let x = 0; x <= W; x += 6) {
      const major = x % 12 === 0;
      svg.appendChild(el('line', {
        x1: x,
        y1: -1.6,
        x2: x,
        y2: major ? -3.0 : -2.3,
        stroke: rulerColor,
        'stroke-width': major ? '0.24' : '0.16',
      }));
      if (major) {
        svg.appendChild(el('text', {
          x: x,
          y: -3.5,
          'text-anchor': 'middle',
          fill: rulerColor,
          'font-size': '1.85',
          'font-family': 'IBM Plex Mono, monospace',
        }, `${x}"`));
      }
    }

    // Left Ruler (Y: 0" to 48")
    svg.appendChild(el('line', { x1: -1.6, y1: 0, x2: -1.6, y2: H, stroke: rulerColor, 'stroke-width': '0.2' }));
    for (let y = 0; y <= H; y += 6) {
      const major = y % 12 === 0;
      svg.appendChild(el('line', {
        x1: -1.6,
        y1: y,
        x2: major ? -3.0 : -2.3,
        y2: y,
        stroke: rulerColor,
        'stroke-width': major ? '0.24' : '0.16',
      }));
      if (major) {
        svg.appendChild(el('text', {
          x: -3.5,
          y: y + 0.65,
          'text-anchor': 'end',
          fill: rulerColor,
          'font-size': '1.85',
          'font-family': 'IBM Plex Mono, monospace',
        }, `${y}"`));
      }
    }

    // Grain direction legend along bottom edge
    if (showGrain) {
      svg.appendChild(el('text', {
        x: W / 2,
        y: H + 3.4,
        'text-anchor': 'middle',
        fill: rulerColor,
        'font-size': '1.85',
        'font-family': 'IBM Plex Mono, monospace',
      }, `←  96" SHEET LENGTH · PRIMARY VENEER GRAIN DIRECTION  →`));
    }

    // ========================================================================
    // MODE A: ROUGH TRANSPORT CUTS VIEW (Home Depot / Lumber Yard Margin)
    // ========================================================================
    if (mode === 'rough' && Array.isArray(sheet.roughSlices) && sheet.roughSlices.length) {
      let cursorX = 0;
      const is2DRough = sheet.roughSlices.some((rs) => typeof rs.y === 'number' && typeof rs.h === 'number');
      sheet.roughSlices.forEach((rs, idx) => {
        const sx = typeof rs.x === 'number' ? rs.x : cursorX;
        const sy = typeof rs.y === 'number' ? rs.y : 0;
        const sw = typeof rs.w === 'number' ? rs.w : rs.width;
        const sh = typeof rs.h === 'number' ? rs.h : H;
        const isLast = idx === sheet.roughSlices.length - 1;
        const palette = [
          { fill: '#BDD4E7', stroke: '#2F5575', text: '#162D40' },
          { fill: '#BBDCC9', stroke: '#296348', text: '#123624' },
          { fill: '#E7C59B', stroke: '#8E531E', text: '#3F2107' },
          { fill: '#E3DCD0', stroke: '#6E6458', text: '#312C26' },
        ][idx % 4];

        svg.appendChild(el('rect', {
          x: sx,
          y: sy,
          width: sw,
          height: sh,
          fill: palette.fill,
          'fill-opacity': '0.9',
          stroke: palette.stroke,
          'stroke-width': '0.4',
        }));

        // Shade the 1" trim safety margin when specified (right edge or bottom edge)
        const trimW = rs.trimMargin || 0;
        const trimH = rs.trimMarginY || 0;
        if (trimW > 0) {
          svg.appendChild(el('rect', {
            x: sx + sw - trimW,
            y: sy + 0.2,
            width: trimW,
            height: sh - 0.4,
            fill: 'url(#trim-margin-hatch)',
          }));
          svg.appendChild(el('text', {
            x: sx + sw - trimW / 2,
            y: sy + sh - 2.0,
            'text-anchor': 'middle',
            fill: '#9C301B',
            'font-size': '0.9',
            'font-weight': '700',
            'font-family': 'IBM Plex Mono, monospace',
          }, '+1"'));
        }
        if (trimH > 0) {
          svg.appendChild(el('rect', {
            x: sx + 0.2,
            y: sy + sh - trimH,
            width: sw - 0.4,
            height: trimH,
            fill: 'url(#trim-margin-hatch)',
          }));
        }

        // Clamped Transport Cut Labels strictly inside usable rect
        const availW = sw - trimW - 1.4;
        const cx = sx + (sw - trimW) / 2;
        const cy = sy + (sh - trimH) / 2;
        const compact = sh < 22;

        svg.appendChild(el('text', {
          x: cx,
          y: cy - (compact ? 3.2 : 4.2),
          'text-anchor': 'middle',
          fill: palette.text,
          'font-size': fitFontSize(rs.label, availW, compact ? 1.85 : 2.0, 0.56).toFixed(2),
          'font-weight': '700',
          'font-family': 'DM Sans, sans-serif',
        }, rs.label));

        svg.appendChild(el('text', {
          x: cx,
          y: cy + (compact ? 0.5 : 0.2),
          'text-anchor': 'middle',
          fill: palette.text,
          'font-size': fitFontSize(rs.roughDim, availW, compact ? 2.25 : 2.55, 0.64).toFixed(2),
          'font-weight': '700',
          'font-family': 'IBM Plex Mono, monospace',
        }, rs.roughDim));

        svg.appendChild(el('text', {
          x: cx,
          y: cy + (compact ? 3.6 : 3.8),
          'text-anchor': 'middle',
          fill: palette.text,
          'font-size': fitFontSize(rs.finalNote, availW, compact ? 1.35 : 1.45, 0.54).toFixed(2),
          'font-family': 'DM Sans, sans-serif',
          opacity: '0.88',
        }, rs.finalNote));

        if (!is2DRough && !isLast) {
          const cutX = sx + sw;
          svg.appendChild(el('line', {
            x1: cutX,
            y1: -1.4,
            x2: cutX,
            y2: H + 1.2,
            stroke: '#B8422B',
            'stroke-width': '0.52',
            'stroke-dasharray': '1.5 0.9',
          }));
          svg.appendChild(el('text', {
            x: cutX,
            y: -6.0,
            'text-anchor': 'middle',
            fill: 'var(--clay)',
            'font-size': '1.75',
            'font-weight': '700',
            'font-family': 'IBM Plex Mono, monospace',
          }, `CUT ${idx + 1}`));
        }

        cursorX += sw;
      });

      // Explicit cut lines for 2D mixed rip+crosscut rough transport diagrams
      if (Array.isArray(sheet.roughCutLines)) {
        sheet.roughCutLines.forEach((cl) => {
          svg.appendChild(el('line', {
            x1: cl.x1,
            y1: cl.y1,
            x2: cl.x2,
            y2: cl.y2,
            stroke: '#B8422B',
            'stroke-width': '0.58',
            'stroke-dasharray': '1.6 0.9',
          }));
          if (cl.label) {
            svg.appendChild(el('text', {
              x: cl.lx ?? (cl.x1 + cl.x2) / 2,
              y: cl.ly ?? (cl.y1 + cl.y2) / 2 - 0.8,
              'text-anchor': cl.anchor || 'middle',
              fill: 'var(--clay)',
              'font-size': '1.65',
              'font-weight': '700',
              'font-family': 'IBM Plex Mono, monospace',
            }, cl.label));
          }
        });
      }

      container.innerHTML = '';
      container.appendChild(svg);
      return;
    }

    // ========================================================================
    // MODE B: FINAL KREG ACS / SEQUENCED SHEET BREAKDOWN
    // ========================================================================

    // Clean Offcuts / Backup Stock Regions
    if (Array.isArray(sheet.offcuts)) {
      sheet.offcuts.forEach((off) => {
        const dimmed = activeSlice !== 'all' && off.slice && String(off.slice) !== String(activeSlice);
        const og = el('g', { opacity: dimmed ? '0.25' : '0.92' });
        og.appendChild(el('rect', {
          x: off.x,
          y: off.y,
          width: off.w,
          height: off.h,
          fill: 'url(#offcut-hatch)',
          stroke: '#9B8F80',
          'stroke-width': '0.25',
          'stroke-dasharray': '0.9 0.7',
        }));

        const cx = off.x + off.w / 2;
        const cy = off.y + off.h / 2;
        const dimTxt = `${formatInches(off.w)} × ${formatInches(off.h)}`;
        const lbl = off.label || 'Backup Stock';

        if (off.h > off.w * 2 && off.w >= 5 && off.h >= 14) {
          // Tall vertical offcut strip — rotate text 90° so it never overflows
          const tg = el('g', { transform: `translate(${cx}, ${cy}) rotate(-90)` });
          tg.appendChild(el('text', {
            x: 0,
            y: -0.7,
            'text-anchor': 'middle',
            fill: '#645A4E',
            'font-size': '1.7',
            'font-weight': '600',
            'font-family': 'DM Sans, sans-serif',
          }, lbl));
          tg.appendChild(el('text', {
            x: 0,
            y: 1.5,
            'text-anchor': 'middle',
            fill: '#786E62',
            'font-size': '1.4',
            'font-family': 'IBM Plex Mono, monospace',
          }, dimTxt));
          og.appendChild(tg);
        } else if (off.w >= 8 && off.h >= 6) {
          og.appendChild(el('text', {
            x: cx,
            y: cy - 0.6,
            'text-anchor': 'middle',
            fill: '#645A4E',
            'font-size': fitFontSize(lbl, off.w, 1.65, 0.56).toFixed(2),
            'font-weight': '600',
            'font-family': 'DM Sans, sans-serif',
          }, lbl));
          og.appendChild(el('text', {
            x: cx,
            y: cy + 1.6,
            'text-anchor': 'middle',
            fill: '#786E62',
            'font-size': fitFontSize(dimTxt, off.w, 1.35, 0.62).toFixed(2),
            'font-family': 'IBM Plex Mono, monospace',
          }, dimTxt));
        }
        svg.appendChild(og);
      });
    }

    // Factory Skim Strip
    if (sheet.factorySkim) {
      svg.appendChild(el('rect', {
        x: 0,
        y: 0,
        width: sheet.factorySkim,
        height: H,
        fill: '#B8422B',
        'fill-opacity': '0.32',
      }));
    }

    // Slice Boundary Lines & Headers (Theme-aware contrast!)
    if (Array.isArray(sheet.slices)) {
      const has2DSlices = sheet.slices.some((sl) => typeof sl.y === 'number' && typeof sl.h === 'number');
      sheet.slices.forEach((sl, idx) => {
        const isSliceFocused = activeSlice === 'all' || String(sl.id) === String(activeSlice);
        if (has2DSlices && typeof sl.y === 'number' && typeof sl.h === 'number') {
          if (showKerf) {
            svg.appendChild(el('rect', {
              x: sl.x,
              y: sl.y,
              width: sl.w,
              height: sl.h,
              fill: 'none',
              stroke: isSliceFocused ? '#B8422B' : '#9B8F80',
              'stroke-width': isSliceFocused ? '0.36' : '0.22',
              'stroke-dasharray': '1.3 0.7',
              opacity: isSliceFocused ? '0.85' : '0.3',
              'pointer-events': 'none',
            }));
          }
          // Place slice pill cleanly inside top-right or bottom-right corner if focused
          if (String(sl.id) === String(activeSlice)) {
            const lbl = `SLICE ${sl.id} · ${sl.widthLabel}`;
            svg.appendChild(el('text', {
              x: sl.x + sl.w - 0.8,
              y: sl.y + sl.h - 0.9,
              'text-anchor': 'end',
              fill: 'var(--clay)',
              'font-size': '1.6',
              'font-weight': '700',
              'font-family': 'IBM Plex Mono, monospace',
              'pointer-events': 'none',
            }, lbl));
          }
        } else {
          const headerText = `S${sl.id} · ${sl.widthLabel}`;
          svg.appendChild(el('text', {
            x: sl.x + sl.w / 2,
            y: -6.1,
            'text-anchor': 'middle',
            fill: isSliceFocused ? 'var(--ink)' : 'var(--ink-muted)',
            'font-size': fitFontSize(headerText, sl.w, 1.75, 0.62).toFixed(2),
            'font-weight': '700',
            'font-family': 'IBM Plex Mono, monospace',
          }, headerText));

          if (showKerf && idx < sheet.slices.length - 1) {
            const cutX = sl.x + sl.w + kerf / 2;
            svg.appendChild(el('line', {
              x1: cutX,
              y1: -1.4,
              x2: cutX,
              y2: H + 0.9,
              stroke: '#B8422B',
              'stroke-width': '0.38',
              'stroke-dasharray': '1.2 0.7',
            }));
          }
        }
      });
    }

    // Individual Placed Cut Pieces
    const placements = sheet.placements || [];
    placements.forEach((p) => {
      const style = getGroupStyle(p.group);
      const cutDone = isPlacementCut(p);
      const isSelected = selectedPlacementId === p.placementId;
      const inFocusedSlice = activeSlice === 'all' || String(p.slice) === String(activeSlice);

      const g = el('g', {
        class: `sheet-piece${isSelected ? ' selected' : ''}${cutDone ? ' is-cut' : ''}`,
        opacity: inFocusedSlice ? '1' : '0.24',
        tabindex: '0',
        role: 'button',
        'aria-label': `${p.code} ${p.name}, ${formatInches(p.w)} by ${formatInches(p.h)}${cutDone ? ', cut' : ''}`,
      });

      g.appendChild(el('rect', {
        class: 'piece-rect',
        x: p.x,
        y: p.y,
        width: p.w,
        height: p.h,
        fill: style.fill,
        'fill-opacity': cutDone && dimCut ? '0.52' : '0.95',
        stroke: isSelected ? '#1D1A17' : style.stroke,
        'stroke-width': isSelected ? '0.68' : '0.28',
        rx: '0.18',
      }));

      // Continuous grain flow lines on grain-matched drawer fronts
      if (showGrain && p.grainMatch) {
        const step = Math.max(2.2, p.h / 4);
        for (let gy = p.y + step / 2; gy < p.y + p.h - 0.5; gy += step) {
          g.appendChild(el('line', {
            x1: p.x + 0.8,
            y1: gy,
            x2: p.x + p.w - 0.8,
            y2: gy,
            stroke: style.stroke,
            'stroke-width': '0.16',
            'stroke-opacity': '0.32',
          }));
        }
      }

      // Diagonal hatch overlay when piece is marked cut
      if (cutDone && dimCut) {
        g.appendChild(el('rect', {
          x: p.x,
          y: p.y,
          width: p.w,
          height: p.h,
          fill: 'url(#cut-hatch)',
          'pointer-events': 'none',
        }));
      }

      // Smart width-clamped labeling based on piece rectangle dimensions
      const cx = p.x + p.w / 2;
      const cy = p.y + p.h / 2;
      const titleTxt = `${p.code} · ${p.shortName || p.name}`;
      const dimTxt = p.dimLabel || `${formatInches(p.w)} × ${formatInches(p.h)}`;

      if (p.w >= 10 && p.h >= 4.2) {
        // Horizontal rectangle (decks, drawer fronts, horizontal walls)
        const titleSize = fitFontSize(titleTxt, p.w - 0.8, p.h >= 10 ? 1.95 : 1.55, 0.56);
        const dimSize = fitFontSize(dimTxt, p.w - 0.8, p.h >= 10 ? 1.65 : 1.35, 0.62);
        const yOff = p.h >= 8 ? -1.2 : -0.6;

        g.appendChild(el('text', {
          x: cx,
          y: cy + yOff,
          'text-anchor': 'middle',
          fill: style.text,
          'font-size': titleSize.toFixed(2),
          'font-weight': '700',
          'font-family': 'DM Sans, sans-serif',
          'pointer-events': 'none',
        }, titleTxt));

        g.appendChild(el('text', {
          x: cx,
          y: cy + (p.h >= 8 ? 1.4 : 1.25),
          'text-anchor': 'middle',
          fill: style.text,
          'font-size': dimSize.toFixed(2),
          'font-family': 'IBM Plex Mono, monospace',
          'pointer-events': 'none',
          opacity: '0.92',
        }, dimTxt));

        if (p.grainMatch && p.h >= 6) {
          g.appendChild(el('text', {
            x: cx,
            y: cy + (p.h >= 10 ? 3.7 : 2.55),
            'text-anchor': 'middle',
            fill: style.stroke,
            'font-size': '1.1',
            'font-weight': '600',
            'font-family': 'IBM Plex Mono, monospace',
            'pointer-events': 'none',
          }, '↔ GRAIN MATCH'));
        }
      } else if (p.h >= 12 && p.w >= 3.4) {
        // Tall vertical wall strip — rotate 90° and clamp to p.h
        const titleSize = fitFontSize(titleTxt, p.h - 1.0, 1.55, 0.56);
        const dimSize = fitFontSize(dimTxt, p.h - 1.0, 1.3, 0.62);
        const tg = el('g', {
          transform: `translate(${cx}, ${cy}) rotate(-90)`,
          'pointer-events': 'none',
        });
        tg.appendChild(el('text', {
          x: 0,
          y: -0.45,
          'text-anchor': 'middle',
          fill: style.text,
          'font-size': titleSize.toFixed(2),
          'font-weight': '700',
          'font-family': 'DM Sans, sans-serif',
        }, titleTxt));
        tg.appendChild(el('text', {
          x: 0,
          y: 1.25,
          'text-anchor': 'middle',
          fill: style.text,
          'font-size': dimSize.toFixed(2),
          'font-family': 'IBM Plex Mono, monospace',
        }, dimTxt));
        g.appendChild(tg);
      } else if (p.w >= 8 && p.h > 0.6) {
        g.appendChild(el('text', {
          x: p.x + 0.6,
          y: cy + 0.25,
          'text-anchor': 'start',
          fill: style.text,
          'font-size': '0.55',
          'font-weight': '700',
          'font-family': 'IBM Plex Mono, monospace',
          'pointer-events': 'none',
        }, `${p.code}`));
      } else if (Math.min(p.w, p.h) >= 2) {
        g.appendChild(el('text', {
          x: cx,
          y: cy + 0.5,
          'text-anchor': 'middle',
          fill: style.text,
          'font-size': '1.25',
          'font-weight': '700',
          'font-family': 'IBM Plex Mono, monospace',
          'pointer-events': 'none',
        }, p.code));
      }

      // Checkmark corner pill if marked cut
      if (cutDone && p.w >= 3.2 && p.h >= 3.2) {
        g.appendChild(el('circle', {
          cx: p.x + p.w - 1.5,
          cy: p.y + 1.5,
          r: 1.15,
          fill: '#246B47',
          'pointer-events': 'none',
        }));
        g.appendChild(el('path', {
          d: `M ${p.x + p.w - 2.05} ${p.y + 1.5} l 0.42 0.45 l 0.85 -0.9`,
          fill: 'none',
          stroke: '#FFFFFF',
          'stroke-width': '0.32',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
          'pointer-events': 'none',
        }));
      }

      g.addEventListener('click', () => onSelectPiece(p));
      g.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelectPiece(p);
        }
      });

      svg.appendChild(g);
    });

    // Clean summary annotation below whichever slice holds the thin 1/2" runner skirts
    const thinSkirts = placements.filter((p) => p.h <= 0.6);
    if (thinSkirts.length) {
      const skirtSliceId = thinSkirts[0].slice;
      const slObj = (sheet.slices || []).find((s) => String(s.id) === String(skirtSliceId));
      if (slObj && (activeSlice === 'all' || String(activeSlice) === String(skirtSliceId))) {
        const maxSkirtY = Math.max(...thinSkirts.map((p) => p.y + p.h));
        svg.appendChild(el('text', {
          x: slObj.x + slObj.w / 2,
          y: Math.min(H - 0.6, maxSkirtY + 1.7),
          'text-anchor': 'middle',
          fill: '#5E5346',
          'font-size': '0.95',
          'font-weight': '600',
          'font-family': 'IBM Plex Mono, monospace',
          'pointer-events': 'none',
        }, `${thinSkirts.length}× 1/2"×24" Skirts (${thinSkirts.map((p) => p.code).join(', ')})`));
      }
    }

    container.innerHTML = '';
    container.appendChild(svg);
  }

  global.WoodshopVisualizer = {
    GROUP_COLORS,
    getGroupStyle,
    formatInches,
    autoPackSheet,
    renderSheetSVG,
  };
})(window);
