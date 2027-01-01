/* ==========================================================================
   Woodshop Interactive 3D Isometric Labeled Drawer Blueprint Engine
   Renders exact real-inch 3D exploded / assembled woodworking blueprints
   with painter's-algorithm occlusion, leader-line piece labels, and click
   inspection synchronized with the Cut List & 2D Plywood Sheet Map.
   ========================================================================== */

(function (global) {
  'use strict';

  const PALETTES = {
    front:   { top: '#E8C69B', left: '#C8975E', right: '#D9AE79', stroke: '#7A4517', badgeBg: '#F3E5D5', badgeText: '#5F340F' },
    deck:    { top: '#E2D0B6', left: '#BCA584', right: '#D1BC9E', stroke: '#6E5A3E', badgeBg: '#EFE5D6', badgeText: '#493A26' },
    bridge:  { top: '#BDD4E7', left: '#82AACB', right: '#9EC0DC', stroke: '#244A6A', badgeBg: '#DCEAF6', badgeText: '#19354D' },
    wall:    { top: '#CBE2D3', left: '#8FB9A0', right: '#AED1BC', stroke: '#23563D', badgeBg: '#DFF0E7', badgeText: '#18402C' },
    post:    { top: '#ECC4B8', left: '#C98A78', right: '#DDA697', stroke: '#8A3722', badgeBg: '#F7E3DD', badgeText: '#6B2816' },
    skirt:   { top: '#D0C8BC', left: '#9D9384', right: '#B7AEA0', stroke: '#544C42', badgeBg: '#EAE4DA', badgeText: '#3A342D' },
    cleat:   { top: '#D7D2C9', left: '#AAA295', right: '#C2BAAF', stroke: '#5E574C', badgeBg: '#EAE6DF', badgeText: '#3E3932' },
    paper:   { top: '#FBF9F5', left: '#DED8CE', right: '#ECE7DF', stroke: '#8D8477', badgeBg: '#F5F2EC', badgeText: '#5C544B' },
    steel:   { top: '#CFD6DE', left: '#8B97A6', right: '#AEBAC7', stroke: '#324152', badgeBg: '#E4EAF0', badgeText: '#22303F' },
    bronze:  { top: '#DFBE8C', left: '#AE8244', right: '#C99E62', stroke: '#6E4A16', badgeBg: '#F2E5CF', badgeText: '#56390F' },
  };

  /**
   * Exact real-inch 3D woodworking assembly definitions matching printer-cabinet.json (v2.1+).
   * Coordinate convention (Front-Right 3/4 isometric view — open RIGHT side faces viewer!):
   *   x: Left (0) -> Right (24.625")
   *   y: Back (0) -> Front (25.5"+)
   *   z: Bottom -> Top (vertical elevation in inches)
   */
  const ASSEMBLIES = {
    'render-pixma-sled': {
      title: 'Top Sled — Canon PRO-200 + Hidden 13"×19" Photo Paper Stand',
      subtitle: 'Front-right 3/4 isometric view · Open right cubby (20-1/2" × 4-1/4") + 6-1/4" left cable/ink bay',
      viewBox: { w: 720, h: 480 },
      scale: 8.1,
      origin: { x: 356, y: 186 },
      parts: [
        {
          id: 'T2a', cutId: 'cut-top-skirts', code: 'T2a', name: 'Runner Skirt (Left)',
          dim: '1/2" × 3/4" × 24"', palette: 'skirt',
          box: [0, 1.5, -0.5, 0.75, 24.0, 0.5],
          explode: [-1.8, 0, -5.0],
          labelPos: [68, 418],
          joinery: 'Glue + 1" countersunk screws straight up into underside of T1 flush left. Keep screw heads flush for Salice slide.'
        },
        {
          id: 'T2b', cutId: 'cut-top-skirts', code: 'T2b', name: 'Runner Skirt (Right)',
          dim: '1/2" × 3/4" × 24"', palette: 'skirt',
          box: [23.875, 1.5, -0.5, 0.75, 24.0, 0.5],
          explode: [1.8, 0, -5.0],
          labelPos: [560, 454],
          joinery: 'Flush right under T1 (SKW = 23-1/8" exact clear between T2a & T2b). Drill Salice rear hook hole at back end.'
        },
        {
          id: 'T1', cutId: 'cut-top-deck', code: 'T1', name: 'Lower Sled Deck',
          dim: '24-1/2" W × 25-1/2" D', palette: 'deck',
          box: [0, 0, 0, 24.625, 25.5, 0.75],
          explode: [0, 0, -2.0],
          labelPos: [652, 382],
          joinery: 'Main base (24-5/8" W w/ 1/8" oak strip on right edge). Overhangs 1-1/2" behind 24" Salice slides.'
        },
        {
          id: 'T3', cutId: 'cut-top-left-wall', code: 'T3', name: 'Full-Height Left Wall',
          dim: '8-1/2" H × 25-1/2" D', palette: 'wall',
          box: [0, 0, 0.75, 0.75, 25.5, 8.5],
          explode: [-5.8, 0, 0.8],
          labelPos: [54, 174],
          joinery: 'Sits flush left on T1; glue + 1-1/2" countersunk screws up from underneath T1. Pocket-hole into T4, T5a & T5b.'
        },
        {
          id: 'T4', cutId: 'cut-top-back-wall', code: 'T4', name: 'Lower Cubby Back Wall',
          dim: '4-1/4" H × 23-3/4" W', palette: 'wall',
          box: [0.75, 0, 0.75, 23.75, 0.75, 4.25],
          explode: [0, -5.2, 0.6],
          labelPos: [478, 66],
          joinery: 'Flush rear on T1 between T3 & right edge. Cut 2"×2" power-cord notch at bottom-left corner.'
        },
        {
          id: 'T8', cutId: 'cut-top-divider', code: 'T8', name: 'Cubby Divider / Bridge Wall',
          dim: '4-1/4" H × 24" D', palette: 'wall',
          box: [7.0, 0.75, 0.75, 0.75, 24.0, 4.25],
          explode: [-1.4, 0, 0.8],
          labelPos: [248, 64],
          joinery: 'Set 6-1/4" inside T3 (between T5a & T4). Supports left edge of bridge T6 and separates paper cubby from left bay.'
        },
        {
          id: 'PAPER', cutId: null, code: '13×19', name: 'Photo Paper Boxes (Ref)',
          dim: '3–4× 13.5" × 19.5" × 1"', palette: 'paper', ghost: true,
          box: [9.8, 3.0, 0.85, 13.5, 19.5, 3.2],
          explode: [3.8, 0, 0.4],
          labelPos: [656, 248],
          joinery: 'Reference stack: 3–4 flat 13"×19" boxes slide effortlessly through the 20-1/2" × 4-1/4" right cubby opening.'
        },
        {
          id: 'T7b', cutId: 'cut-top-posts', code: 'T7b', name: 'Back-Right Corner Post',
          dim: '4-1/4" H × 1-3/4" W', palette: 'post',
          box: [23.75, 0.75, 0.75, 0.75, 1.75, 4.25],
          explode: [3.6, -2.4, 0.7],
          labelPos: [652, 180],
          joinery: 'Glue + pocket/face screw against T4 flush at back-right edge; bears back-right corner of bridge T6.'
        },
        {
          id: 'T7a', cutId: 'cut-top-posts', code: 'T7a', name: 'Front-Right Corner Post',
          dim: '4-1/4" H × 1-3/4" W', palette: 'post',
          box: [23.75, 23.0, 0.75, 0.75, 1.75, 4.25],
          explode: [3.6, 2.2, 0.7],
          labelPos: [652, 318],
          joinery: 'Glue + screw against T5a flush at front-right edge; leaves 20-1/2" clear side opening to T7b.'
        },
        {
          id: 'T5a', cutId: 'cut-top-front-sub', code: 'T5a', name: 'Lower Front Cubby Wall',
          dim: '4-1/4" H × 23-3/4" W', palette: 'wall',
          box: [0.75, 24.75, 0.75, 23.75, 0.75, 4.25],
          explode: [0, 4.0, 0.5],
          labelPos: [248, 454],
          joinery: 'Flush front on T1. Supports front of bridge T6 and takes 4× 1-1/4" pan-head screws into oak front F1.'
        },
        {
          id: 'T6', cutId: 'cut-top-bridge', code: 'T6', name: 'Upper Printer Bridge Shelf',
          dim: '17-1/2" W × 25-1/2" D', palette: 'bridge',
          box: [7.0, 0, 5.0, 17.625, 25.5, 0.75],
          explode: [1.2, 0, 7.6],
          labelPos: [612, 102],
          joinery: 'Rests DIRECTLY ON TOP of T4, T5a, T8 & T7a/b (glue + 1-1/2" countersunk screws straight down). 100% wood-to-wood bearing for 32 lb PRO-200.'
        },
        {
          id: 'T5b', cutId: 'cut-top-upper-sub', code: 'T5b', name: 'Upper-Left Front Sub-Panel',
          dim: '6" H × 6-1/4" W', palette: 'post',
          box: [0.75, 24.75, 5.0, 6.25, 0.75, 6.0],
          explode: [-2.0, 4.2, 6.6],
          labelPos: [104, 92],
          joinery: 'Stacks on top of T5a strictly inside the 6-1/4" left bay (never blocks 25.2" PRO-200!). Gives 2 high pan-head screw anchors into F1.'
        },
        {
          id: 'F1', cutId: 'cut-front-top', code: 'F1', name: 'Inset White Oak Front',
          dim: '18-1/2" H × 24-3/4" W (fin)', palette: 'front', translucent: true,
          box: [-0.0625, 25.5, -0.5, 24.75, 0.75, 18.5],
          explode: [0, 10.6, 0.6],
          labelPos: [54, 290],
          joinery: 'Attach from behind (no glue!) with 4× 1-1/4" pan-head screws via T5a + 2× high via T5b. Shown translucent so interior joints stay visible.'
        }
      ]
    },

    'render-brother-sled': {
      title: 'Bottom Sled — Brother HL-2280DW L-Tray',
      subtitle: 'Front-right 3/4 isometric view · 5-1/4" walls on 3 sides · Completely open right side for paper trays',
      viewBox: { w: 720, h: 460 },
      scale: 8.5,
      origin: { x: 356, y: 170 },
      parts: [
        {
          id: 'M2a', cutId: 'cut-mid-skirts', code: 'M2a', name: 'Runner Skirt (Left)',
          dim: '1/2" × 3/4" × 24"', palette: 'skirt',
          box: [0, 0, -0.5, 0.75, 24.0, 0.5],
          explode: [-2.0, 0, -4.8],
          labelPos: [74, 392],
          joinery: 'Glue + 1" countersunk screws straight up into underside of M1 flush left.'
        },
        {
          id: 'M2b', cutId: 'cut-mid-skirts', code: 'M2b', name: 'Runner Skirt (Right)',
          dim: '1/2" × 3/4" × 24"', palette: 'skirt',
          box: [23.875, 0, -0.5, 0.75, 24.0, 0.5],
          explode: [2.0, 0, -4.8],
          labelPos: [580, 428],
          joinery: 'Flush right under M1 (SKW = 23-1/8" exact between M2a & M2b). Drill Salice rear hook hole at rear.'
        },
        {
          id: 'M1', cutId: 'cut-mid-deck', code: 'M1', name: 'Brother Bottom Deck',
          dim: '24-1/2" W × 24" D', palette: 'deck',
          box: [0, 0, 0, 24.625, 24.0, 0.75],
          explode: [0, 0, -1.6],
          labelPos: [650, 342],
          joinery: '24-5/8" W after 1/8" solid oak strip on exposed right edge. Leaves ~8" behind printer for sideways letter paper.'
        },
        {
          id: 'M3', cutId: 'cut-mid-left-wall', code: 'M3', name: 'Brother Left Wall',
          dim: '5-1/4" H × 24" D', palette: 'wall',
          box: [0, 0, 0.75, 0.75, 24.0, 5.25],
          explode: [-5.2, 0, 2.0],
          labelPos: [70, 148],
          joinery: 'Sits on top of M1 flush left; glue + 1-1/2" countersunk screws straight up from underneath M1.'
        },
        {
          id: 'M4', cutId: 'cut-mid-back-wall', code: 'M4', name: 'Brother Back Wall',
          dim: '5-1/4" H × 23-1/8" W', palette: 'wall',
          box: [0.75, 0, 0.75, 23.125, 0.75, 5.25],
          explode: [0, -5.0, 2.0],
          labelPos: [534, 84],
          joinery: 'Pocket-hole vertical corner into M3 + screw up through M1. Cut 2"×2" cord notch at left corner.'
        },
        {
          id: 'LETTER', cutId: null, code: '8.5×11', name: 'Letter Paper Reams (Ref)',
          dim: '2–3× 11" × 8.5" flat sideways', palette: 'paper', ghost: true,
          box: [11.0, 1.6, 0.85, 11.0, 8.5, 4.0],
          explode: [2.8, -1.4, 2.0],
          labelPos: [650, 206],
          joinery: '2–3 reams of 8.5"×11" letter paper stack flat sideways in the ~8" open space behind the Brother laser.'
        },
        {
          id: 'M5', cutId: 'cut-mid-front-sub', code: 'M5', name: 'Brother Front Sub-Panel',
          dim: '5-1/4" H × 23-1/8" W', palette: 'bridge',
          box: [0.75, 23.25, 0.75, 23.125, 0.75, 5.25],
          explode: [0, 3.8, 2.0],
          labelPos: [256, 430],
          joinery: 'Pocket-hole vertical corner into M3 + screw up through M1. Takes 4–6× 1-1/4" pan-head screws into oak front F2.'
        },
        {
          id: 'F2', cutId: 'cut-front-mid', code: 'F2', name: 'Inset White Oak Front',
          dim: '15-1/2" H × 24-3/4" W (fin)', palette: 'front', translucent: true,
          box: [-0.0625, 24.0, -0.5, 24.75, 0.75, 15.5],
          explode: [0, 10.2, 1.0],
          labelPos: [64, 274],
          joinery: 'Shim 1/4" off bottom rail & 1/8" on sides with double-sided tape, then drive 4–6× 1-1/4" pan-head screws from behind.'
        }
      ]
    },

    'render-cabinet-closed': {
      title: 'Full 2-Drawer Cabinet Stack & Cleat Blocking',
      subtitle: 'Inside 26.0" cavity / 25.0" face-frame opening (34.75" H) · 4× 1/2" spacer cleats (C1) + 2 sled tiers',
      viewBox: { w: 720, h: 490 },
      scale: 6.8,
      origin: { x: 360, y: 248 },
      parts: [
        {
          id: 'C1-BL', cutId: 'cut-cleats', code: 'C1', name: 'Spacer Cleat (Bot-Left)',
          dim: '1/2" × 2-1/2" × 25-1/2"', palette: 'cleat',
          box: [-0.5, 0, 0, 0.5, 25.5, 2.5],
          explode: [-5.2, 0, 0],
          labelPos: [72, 340],
          joinery: 'Shim behind left face-frame stile so inner face is dead-flush with 25.0" opening front & back.'
        },
        {
          id: 'C1-BR', cutId: 'cut-cleats', code: 'C1', name: 'Spacer Cleat (Bot-Right)',
          dim: '1/2" × 2-1/2" × 25-1/2"', palette: 'cleat',
          box: [24.75, 0, 0, 0.5, 25.5, 2.5],
          explode: [5.2, 0, 0],
          labelPos: [642, 380],
          joinery: 'Verify exact 25.0" clear between opposite C1 cleats at both front and rear before mounting bottom slides.'
        },
        {
          id: 'M-SLED', cutId: 'cut-mid-deck', code: 'M1–M5', name: 'Bottom Brother Sled Box',
          dim: '24-5/8" W × 24" D × 6" H', palette: 'wall',
          box: [0.06, 1.0, 0.5, 24.625, 24.0, 6.0],
          explode: [0, 3.8, 0],
          labelPos: [630, 312],
          joinery: 'Mounts on bottom Salice slides (5.25" floor elevation). Holds Brother HL-2280DW + letter paper.'
        },
        {
          id: 'F2-CAB', cutId: 'cut-front-mid', code: 'F2', name: 'Bottom Oak Front (Brother)',
          dim: '15-1/2" H × 24-3/4" W', palette: 'front', translucent: true,
          box: [0, 25.0, 0.25, 24.75, 0.75, 15.5],
          explode: [0, 10.6, 0],
          labelPos: [104, 438],
          joinery: 'Bottom waterfall-grain panel: 1/4" reveal at bottom rail, 1/8" gaps at left & right face-frame stiles.'
        },
        {
          id: 'C1-TL', cutId: 'cut-cleats', code: 'C1', name: 'Spacer Cleat (Top-Left)',
          dim: '1/2" × 2-1/2" × 25-1/2"', palette: 'cleat',
          box: [-0.5, 0, 16.0, 0.5, 25.5, 2.5],
          explode: [-5.2, 0, 2.4],
          labelPos: [72, 194],
          joinery: 'Mount at top slide height (21.00" floor elevation) dead-flush behind left face-frame stile.'
        },
        {
          id: 'C1-TR', cutId: 'cut-cleats', code: 'C1', name: 'Spacer Cleat (Top-Right)',
          dim: '1/2" × 2-1/2" × 25-1/2"', palette: 'cleat',
          box: [24.75, 0, 16.0, 0.5, 25.5, 2.5],
          explode: [5.2, 0, 2.4],
          labelPos: [642, 224],
          joinery: 'Check 25.0" parallel width front & back before screwing top 170 lb Salice slides.'
        },
        {
          id: 'T-SLED', cutId: 'cut-top-deck', code: 'T1–T8', name: 'Top PRO-200 + Paper Stand',
          dim: '24-5/8" W × 25-1/2" D × 11" H', palette: 'bridge',
          box: [0.06, -0.5, 16.5, 24.625, 25.5, 5.75],
          explode: [0, 3.8, 2.6],
          labelPos: [620, 130],
          joinery: '2-level sled (4-1/4" paper cubby + 3/4" printer bridge T6). Rides on top Salice slides at 21.00" elevation.'
        },
        {
          id: 'F1-CAB', cutId: 'cut-front-top', code: 'F1', name: 'Top Oak Front (PRO-200)',
          dim: '18-1/2" H × 24-3/4" W', palette: 'front', translucent: true,
          box: [0, 25.0, 16.0, 24.75, 0.75, 18.5],
          explode: [0, 10.6, 2.6],
          labelPos: [104, 88],
          joinery: 'Top waterfall-grain panel: 1/4" reveal above F2 and 1/4" reveal below top cabinet rail (total 34.75").'
        }
      ]
    },

    'render-door-pivot': {
      title: 'Pivot-Roll Right Bookcase — 6-Tier Carcass & Floating Caster Base',
      subtitle: 'Front-right 3/4 isometric view · 30" W × 9" D × 78-7/8" H · 4× soft-PU casters recessed inside 3/8" floating oak skirt',
      viewHint: 'FRONT-RIGHT 3/4 VIEW · PIVOT-ROLL RIGHT AXIS →',
      viewBox: { w: 720, h: 560 },
      scale: 4.0,
      origin: { x: 336, y: 404 },
      parts: [
        {
          id: 'C1-4', cutId: null, code: 'C1–4', name: 'Soft-PU Plate Swivel Casters (Left Pair)',
          dim: '2" soft-PU · 2-1/2" H · 125 lb ea', palette: 'steel',
          box: [3.0, 2.25, 0.0, 3.0, 2.5, 2.5],
          explode: [-6.0, 0.0, -7.0],
          labelPos: [98, 514],
          joinery: 'Staggered front-left (3-1/4", 2-1/4") & back-left (8-1/4", 5-1/4") inside plinth bay. Bolted into 1-1/2" doubled deck B1+B2 — zero floor drilling!'
        },
        {
          id: 'C4', cutId: null, code: 'C3–4', name: 'Soft-PU Plate Swivel Casters (Pivot Pair)',
          dim: '2" soft-PU · 2-1/2" H · 125 lb ea', palette: 'steel',
          box: [24.0, 5.25, 0.0, 3.0, 2.5, 2.5],
          explode: [8.0, 0.0, -7.0],
          labelPos: [604, 516],
          joinery: 'Staggered front-right (20-1/4", 2-1/4") & back-right (25-1/4", 5-1/4") directly supporting the pivot-right weight. +0.30" clear of all skirt walls.'
        },
        {
          id: 'B3', cutId: 'cut-rear-apron', code: 'B3', name: 'Rear Floating Plinth Apron',
          dim: '28-1/2" W × 2-1/8" H', palette: 'skirt',
          box: [0.75, 0.25, 0.375, 28.5, 0.75, 2.125],
          explode: [0.0, -10.0, -4.5],
          labelPos: [592, 434],
          joinery: 'Fastens underneath B1 along the rear edge (flush with bottom of S1/S2) to conceal the casters from the hidden-room side.'
        },
        {
          id: 'B1', cutId: 'cut-caster-deck-low', code: 'B1', name: 'Lower Caster Mounting Deck',
          dim: '28-1/2" W × 8" D', palette: 'deck',
          box: [0.75, 0.25, 2.5, 28.5, 8.0, 0.75],
          explode: [0.0, 0.0, -4.0],
          labelPos: [614, 476],
          joinery: 'Underside sits 2-1/8" above bottom of S1/S2 (= 2-1/2" off floor for casters). Laminated to B2 for rock-solid 1-1/2" caster bolt grip.'
        },
        {
          id: 'B2', cutId: 'cut-caster-deck-high', code: 'B2', name: 'Upper Caster Deck / Base Floor',
          dim: '28-1/2" W × 8" D', palette: 'bridge',
          box: [0.75, 0.25, 3.25, 28.5, 8.0, 0.75],
          explode: [0.0, 0.0, -1.5],
          labelPos: [618, 392],
          joinery: 'Glued & screwed from below directly on top of B1. Top sits at z = 4.00", flush with top of floating solid oak base rail FF-B.'
        },
        {
          id: 'BK1', cutId: 'cut-back-panel', code: 'BK1', name: '1/4" Structural Shear Back',
          dim: '30" W × 78-7/8" H × 1/4"', palette: 'cleat',
          box: [0.0, 0.0, 0.375, 30.0, 0.25, 78.875],
          explode: [0.0, -16.0, 0.0],
          labelPos: [560, 74],
          joinery: 'Glue + brad nails & 3/4" pan-head screws every 6" across the rear of S1, S2, T1, SH0, B1/B2 & B3. Locks tall carcass dead square.'
        },
        {
          id: 'S1', cutId: 'cut-side-left', code: 'S1', name: 'Left Tall Carcass Side',
          dim: '8" D × 78-7/8" H', palette: 'wall',
          box: [0.0, 0.25, 0.375, 0.75, 8.0, 78.875],
          explode: [-15.0, 0.0, 0.0],
          labelPos: [78, 178],
          joinery: 'Strike-side tall wall (bottom sits 3/8" off floor). Drill 5mm shelf-pin columns before assembly; screw through exterior into T1, SH0 & B1/B2.'
        },
        {
          id: 'S2', cutId: 'cut-side-right', code: 'S2', name: 'Right Tall Carcass Side (Pivot)',
          dim: '8" D × 78-7/8" H', palette: 'wall',
          box: [29.25, 0.25, 0.375, 0.75, 8.0, 78.875],
          explode: [15.0, 0.0, 0.0],
          labelPos: [622, 232],
          joinery: 'Pivot-side tall wall. Bears top-right pin doubler T2 and top panel T1; pivot pin centerline sits exactly 1-1/2" inside outer face of S2.'
        },
        {
          id: 'SH0', cutId: 'cut-shelf-fixed', code: 'SH0', name: 'Fixed Middle Structural Shelf',
          dim: '28-1/2" W × 8" D', palette: 'post',
          box: [0.75, 0.25, 41.0, 28.5, 8.0, 0.75],
          explode: [0.0, 0.0, 0.0],
          labelPos: [618, 304],
          joinery: 'Glued + pocket-screwed underneath + exterior-screwed into S1/S2 at z = 41.0" to tie the tall sides against bow and racking.'
        },
        {
          id: 'SH1', cutId: 'cut-shelves-adj', code: 'SH1–2', name: 'Lower Adjustable Shelves',
          dim: '28-3/8" W × 7-3/4" D', palette: 'deck',
          box: [0.81, 0.35, 16.0, 28.38, 7.75, 0.75],
          explode: [0.0, 5.5, 0.0],
          labelPos: [618, 348],
          joinery: 'Rides on 5mm brass shelf pins; edged with 1/8" solid white oak front strip E1. Load heaviest books here to keep center of gravity low.'
        },
        {
          id: 'SH2', cutId: 'cut-shelves-adj', code: 'SH2', name: 'Adjustable Shelf #2',
          dim: '28-3/8" W × 7-3/4" D', palette: 'deck',
          box: [0.81, 0.35, 28.5, 28.38, 7.75, 0.75],
          explode: [0.0, 5.5, 0.0],
          labelPos: null,
          joinery: 'Adjustable book shelf on 5mm brass pins below fixed middle shelf SH0.'
        },
        {
          id: 'SH3', cutId: 'cut-shelves-adj', code: 'SH3–4', name: 'Upper Adjustable Shelves',
          dim: '28-3/8" W × 7-3/4" D', palette: 'deck',
          box: [0.81, 0.35, 53.5, 28.38, 7.75, 0.75],
          explode: [0.0, 5.5, 0.0],
          labelPos: [614, 152],
          joinery: 'Upper adjustable shelves above SH0 (1/8" narrower than interior so they slide past face frame stiles effortlessly).'
        },
        {
          id: 'SH4', cutId: 'cut-shelves-adj', code: 'SH4', name: 'Adjustable Shelf #4',
          dim: '28-3/8" W × 7-3/4" D', palette: 'deck',
          box: [0.81, 0.35, 66.0, 28.38, 7.75, 0.75],
          explode: [0.0, 5.5, 0.0],
          labelPos: null,
          joinery: 'Top adjustable book shelf on 5mm brass pins.'
        },
        {
          id: 'T2', cutId: 'cut-pin-doubler', code: 'T2', name: 'Top-Right Pin Doubler Block',
          dim: '8" × 8" × 3/4"', palette: 'post',
          box: [21.25, 0.25, 77.75, 8.0, 8.0, 0.75],
          explode: [5.5, -3.5, 5.5],
          labelPos: [562, 114],
          joinery: 'Glued & screwed flush underneath T1 tight against S2 & rear edge, providing 1-1/2" solid depth for the retractable top guide pin.'
        },
        {
          id: 'T1', cutId: 'cut-top-panel', code: 'T1', name: 'Top Structural Panel',
          dim: '28-1/2" W × 8" D', palette: 'bridge',
          box: [0.75, 0.25, 78.5, 28.5, 8.0, 0.75],
          explode: [0.0, 0.0, 8.5],
          labelPos: [348, 48],
          joinery: 'Flush at top of S1/S2 (z = 79-1/4", leaving 3/4" clearance below 80" doorway header). Retractable 1/2" pin mortises flush at back-right.'
        },
        {
          id: 'FF-B', cutId: 'cut-ff-base', code: 'FF-B', name: 'Floating Solid Oak Base Skirt',
          dim: '3-5/8" H × 26-1/2" W', palette: 'front',
          box: [1.75, 8.25, 0.375, 26.5, 0.75, 3.625],
          explode: [0.0, 15.0, -2.0],
          labelPos: [116, 456],
          joinery: 'Pocket-screwed between FF-L & FF-R; hovers 3/8" above the engineered hardwood floor, completely hiding all 4 soft-PU casters.'
        },
        {
          id: 'FF-L', cutId: 'cut-ff-stiles', code: 'FF-L', name: 'Solid Oak Face Frame Left Stile',
          dim: '1-3/4" W × 78-7/8" H', palette: 'front', translucent: true,
          box: [0.0, 8.25, 0.375, 1.75, 0.75, 78.875],
          explode: [-5.5, 15.0, 0.0],
          labelPos: [82, 294],
          joinery: 'Flush with outer left edge of S1; overhangs interior by 1" and overlaps room-side oak stop ST-L by 3/8" for zero light leak.'
        },
        {
          id: 'FF-R', cutId: 'cut-ff-stiles', code: 'FF-R', name: 'Solid Oak Face Frame Right Stile',
          dim: '1-3/4" W × 78-7/8" H', palette: 'front', translucent: true,
          box: [28.25, 8.25, 0.375, 1.75, 0.75, 78.875],
          explode: [5.5, 15.0, 0.0],
          labelPos: [158, 396],
          joinery: 'Flush with outer right edge of S2; stays behind room-side stop ST-R throughout the entire 0° → 160° swing arc (maxY = -0.086").'
        },
        {
          id: 'FF-T', cutId: 'cut-ff-top', code: 'FF-T', name: 'Solid Oak Face Frame Top Rail',
          dim: '2-1/4" H × 26-1/2" W', palette: 'front',
          box: [1.75, 8.25, 76.625, 26.5, 0.75, 2.25],
          explode: [0.0, 15.0, 3.5],
          labelPos: [104, 108],
          joinery: 'Pocket-screwed between FF-L & FF-R; conceals top panel T1 and top-right pin reinforcement block T2 from the front.'
        }
      ]
    },

    'render-top-guide': {
      title: 'Top-Right Retractable 1/2" Guide Pin & Laminated Header Cleat',
      subtitle: 'Close-up top-right corner cutaway · Pin centerline 1-1/2" from right, 2-1/4" from back · 3/8" vertical slip',
      viewHint: 'TOP-RIGHT CORNER CUTAWAY · NON-LOAD-BEARING ANTI-TIP GUIDE',
      viewBox: { w: 720, h: 480 },
      scale: 10.2,
      origin: { x: 182, y: 206 },
      parts: [
        {
          id: 'S2', cutId: 'cut-side-right', code: 'S2', name: 'Right Tall Carcass Side (Top)',
          dim: '8" D × 3/4" thick (cutaway)', palette: 'wall',
          box: [29.25, 2.0, 0.0, 0.75, 8.0, 4.75],
          explode: [2.2, 0.0, -1.8],
          labelPos: [622, 412],
          joinery: 'Outer right face of the bookcase. Measure exactly 1-1/2" inward from S2 outer face to locate the top pivot pin centerline.'
        },
        {
          id: 'BK1', cutId: 'cut-back-panel', code: 'BK1', name: '1/4" Structural Back (Top)',
          dim: '1/4" white oak ply (cutaway)', palette: 'cleat',
          box: [14.0, 1.75, 0.0, 16.0, 0.25, 4.75],
          explode: [0.0, -2.8, -1.8],
          labelPos: [612, 298],
          joinery: 'Flush across the rear face of the carcass. Measure exactly 2-1/4" forward from BK1 outer face (= 2" from rear of T1) to locate pin centerline.'
        },
        {
          id: 'T2', cutId: 'cut-pin-doubler', code: 'T2', name: 'Top-Right Pin Doubler Block',
          dim: '8" × 8" × 3/4"', palette: 'post',
          box: [21.25, 2.0, 3.25, 8.0, 8.0, 0.75],
          explode: [0.0, 0.0, -1.4],
          labelPos: [146, 424],
          joinery: 'Glued & screwed flush underneath T1 tight into the back-right corner, doubling wood depth to 1-1/2" for the pin housing & mounting screws.'
        },
        {
          id: 'T1', cutId: 'cut-top-panel', code: 'T1', name: 'Top Structural Panel',
          dim: '28-1/2" W × 8" D × 3/4"', palette: 'bridge',
          box: [14.0, 2.0, 4.0, 15.25, 8.0, 0.75],
          explode: [0.0, 0.0, 0.0],
          labelPos: [96, 336],
          joinery: 'Rout a shallow mortise flush with top of T1 for the stainless retractable pin plate; drill center bore straight into T2 underneath.'
        },
        {
          id: 'PIN', cutId: null, code: 'PIN', name: 'Retractable 1/2" Steel Pivot Pin Plate',
          dim: 'Flush-mortised stainless · 1/2" pin', palette: 'steel',
          box: [27.5, 2.5, 4.65, 2.0, 3.5, 0.25],
          explode: [0.0, 0.0, 1.9],
          labelPos: [614, 240],
          joinery: 'Keep pin retracted while rolling the 79-1/4" bookcase upright into the 80" opening, then snap the 1/2" pin ~5/8" upward into BUSH.'
        },
        {
          id: 'SHAFT', cutId: null, code: '1/2"', name: 'Retractable 1/2" Steel Guide Shaft',
          dim: '1/2" dia · ~3/8" vertical slip', palette: 'steel',
          box: [28.25, 3.75, 4.9, 0.5, 0.5, 1.4],
          explode: [0.0, 0.0, 2.3],
          labelPos: null,
          joinery: 'Zero vertical weight on this pin — it floats with 3/8" vertical slip inside the bronze bushing so concrete slab dips never bind.'
        },
        {
          id: 'BUSH', cutId: null, code: 'BUSH', name: 'Flush Bronze/Steel Receiver Bushing',
          dim: '1/2" ID · 1" deep slip bore', palette: 'bronze',
          box: [28.0, 3.5, 5.5, 1.0, 1.0, 1.1],
          explode: [0.0, 0.0, 3.8],
          labelPos: [612, 182],
          joinery: 'Press-fit flush into underside of H1b at exact world coord: 2-1/2" left of right jamb, 1-1/2" behind inside wall face.'
        },
        {
          id: 'H1b', cutId: 'cut-header-cleat', code: 'H1b', name: 'Header Pivot Cleat (Bottom Ply)',
          dim: '30" W × 4-1/2" D × 3/4"', palette: 'deck',
          box: [14.0, 1.5, 5.5, 16.0, 4.5, 0.75],
          explode: [0.0, 0.0, 4.6],
          labelPos: [110, 224],
          joinery: 'Bottom lamination of the 1-1/2" header pivot beam. Sits flush with the 80" doorway header (leaving 3/4" clearance over T1).'
        },
        {
          id: 'H1a', cutId: 'cut-header-cleat', code: 'H1a', name: 'Header Pivot Cleat (Top Ply)',
          dim: '30" W × 4-1/2" D × 3/4"', palette: 'front',
          box: [14.0, 1.5, 6.25, 16.0, 4.5, 0.75],
          explode: [0.0, 0.0, 6.1],
          labelPos: [114, 156],
          joinery: 'Glued & screwed face-to-face onto H1b and lagged up into the doorway header & ledger H2 for zero lateral deflection.'
        },
        {
          id: 'H2', cutId: 'cut-header-ledger', code: 'H2', name: 'Inside Wall Header Mounting Ledger',
          dim: '30" W × 3-1/2" H × 3/4"', palette: 'wall',
          box: [14.0, 5.25, 7.0, 16.0, 0.75, 3.5],
          explode: [0.0, 1.5, 7.2],
          labelPos: [234, 72],
          joinery: 'Lags directly into structural header studs on the hidden-room wall face with 3" structural screws — 100% invisible from the main room.'
        }
      ]
    },

    'render-door-closed': {
      title: 'Doorway Camouflage — Zero-Light-Leak Solid Oak Stop Frame',
      subtitle: '32" × 80" finished opening · Symmetrical 1-3/8" L/R stops + 1-1/2" top stop conceal all swing clearances',
      viewHint: 'FRONT-RIGHT 3/4 VIEW · ROOM-SIDE OAK STOP CAMOUFLAGE',
      viewBox: { w: 720, h: 540 },
      scale: 4.05,
      origin: { x: 346, y: 408 },
      parts: [
        {
          id: 'JAMB-L', cutId: null, code: 'JAMB-L', name: 'Left Doorway Jamb (Ref)',
          dim: '5-1/2" wall depth · x = 0"', palette: 'paper', ghost: true,
          box: [-0.75, 0.0, 0.0, 0.75, 5.5, 80.0],
          explode: [-9.0, 0.0, 0.0],
          labelPos: [74, 210],
          joinery: 'Existing left finished jamb (x = 0"). Bookcase maintains 1" closed margin and +0.21" minimum clearance through the entire swing arc.'
        },
        {
          id: 'JAMB-R', cutId: null, code: 'JAMB-R', name: 'Right Doorway Jamb (Ref)',
          dim: '5-1/2" wall depth · x = 32"', palette: 'paper', ghost: true,
          box: [32.0, 0.0, 0.0, 0.75, 5.5, 80.0],
          explode: [9.0, 0.0, 0.0],
          labelPos: [622, 226],
          joinery: 'Existing right finished jamb (x = 32"). Bookcase clears right jamb cleanly all the way to 160° wide open.'
        },
        {
          id: 'T3', cutId: 'cut-latch-block', code: 'T3', name: 'Magnetic Push-Latch Anchor Block',
          dim: '6" × 8" × 3/4" (trimmed inside jamb)', palette: 'post',
          box: [0.0, 1.5, 36.0, 1.0, 4.0, 6.0],
          explode: [-4.5, 0.0, 0.0],
          labelPos: [86, 336],
          joinery: 'Anchors the heavy-duty magnetic push-to-open latch inside the left jamb behind stop ST-L. Firm push on left stile pops door open ~1".'
        },
        {
          id: 'DOOR', cutId: 'cut-side-left', code: 'DOOR', name: '30" × 9" × 78-7/8" Bookcase Door',
          dim: 'Seated 1/4" behind oak stops', palette: 'bridge',
          box: [1.0, -3.75, 0.375, 30.0, 9.0, 78.875],
          explode: [0.0, -7.0, 0.0],
          labelPos: [566, 98],
          joinery: 'Rests 1/4" behind room-side oak stops on clear/felt damper pads; overlaps both left & right stops by 3/8" for zero light leak.'
        },
        {
          id: 'H1', cutId: 'cut-header-cleat', code: 'H1', name: 'Hidden-Room Header Pivot Cleat',
          dim: '30" × 4-1/2" × 1-1/2" lam', palette: 'wall',
          box: [1.0, -2.75, 80.0, 30.0, 4.5, 1.5],
          explode: [0.0, -5.0, 4.8],
          labelPos: [336, 48],
          joinery: 'Lagged on the hidden-room side of the doorway header, completely concealed behind top stop ST-T from the main room.'
        },
        {
          id: 'ST-L', cutId: 'cut-stop-sides', code: 'ST-L', name: 'Left Solid Oak Perimeter Stop',
          dim: '2-1/4" W × 80" H (1-3/8" overhang)', palette: 'front', translucent: true,
          box: [-0.875, 5.5, 0.0, 2.25, 0.75, 80.0],
          explode: [-4.5, 12.0, 0.0],
          labelPos: [96, 434],
          joinery: 'Mounts flush with existing solid oak paneling on the room side, overhanging opening by 1-3/8" to seal the left 1" swing gap cleanly.'
        },
        {
          id: 'ST-R', cutId: 'cut-stop-sides', code: 'ST-R', name: 'Right Solid Oak Perimeter Stop',
          dim: '2-1/4" W × 80" H (1-3/8" overhang)', palette: 'front', translucent: true,
          box: [30.625, 5.5, 0.0, 2.25, 0.75, 80.0],
          explode: [4.5, 12.0, 0.0],
          labelPos: [606, 376],
          joinery: 'Symmetrical 1-3/8" right overhang matches ST-L for a centered 29-1/4" visible bookcase bay. Zero contact during 0° → 160° swing.'
        },
        {
          id: 'ST-T', cutId: 'cut-stop-top', code: 'ST-T', name: 'Top Solid Oak Header Stop',
          dim: '2-1/4" H × 32" W (1-1/2" drop)', palette: 'front',
          box: [0.0, 5.5, 78.5, 32.0, 0.75, 2.25],
          explode: [0.0, 12.0, 4.8],
          labelPos: [124, 102],
          joinery: 'Drops 1-1/2" flush with room-side oak paneling, hiding the 3/4" top clearance gap and retractable steel pin with 3/4" light overlap.'
        }
      ]
    },

    'render-rack-unfurled': {
      title: 'Zero-Stain Hard Maple Twin Drying Rack — 3D Hinge-Verified & Ballast-Free',
      subtitle: 'Front-right 3/4 isometric view · 5/4 Hard Maple · 19-1/2" wings · 14× 17" rods · 25-1/4" stowed · 26.2 lbf tip force',
      viewHint: 'FRONT-RIGHT 3/4 VIEW · ZERO-STAIN MAPLE v3.3 (26.2 LBF)',
      viewBox: { w: 720, h: 560 },
      scale: 4.75,
      origin: { x: 408, y: 374 },
      parts: [
        {
          id: 'C1-2', cutId: 'cut-caster-shoes', code: 'C1–2', name: 'Left Total-Lock Soft-PU Casters',
          dim: '2× 1-1/2" total-lock @ 2-1/2" & 12-1/2"', palette: 'steel',
          box: [3.0, 4.5, 0.0, 1.5, 2.0, 2.0],
          explode: [-6.0, 0.0, -6.5],
          labelPos: [92, 522],
          joinery: 'Bolted under solid Hard Maple Caster Shoe CS1 at 2-1/2" & 12-1/2" (>= 4.92" spacing from W-R casters so brake pedals never collide!).'
        },
        {
          id: 'C3-4', cutId: 'cut-caster-shoes', code: 'C3–4', name: 'Right Total-Lock Soft-PU Casters',
          dim: '2× 1-1/2" total-lock @ 7-1/2" & 17"', palette: 'steel',
          box: [5.5, 19.0, 0.0, 1.5, 2.0, 2.0],
          explode: [6.0, 0.0, -6.5],
          labelPos: [586, 524],
          joinery: 'Bolted under solid Hard Maple Caster Shoe CS2 at 7-1/2" & 17" (2-1/2" front clearance for pedals). Step on all 4 brakes whenever deployed!'
        },
        {
          id: 'CS1-2', cutId: 'cut-caster-shoes', code: 'CS1–2', name: 'Solid Hard Maple Bottom Caster Shoes (2×)',
          dim: '2× 1" × 1-3/4" × 19-1/2" L (no ballast)', palette: 'deck',
          box: [2.75, 2.0, 2.0, 1.5, 19.5, 1.0],
          explode: [-6.0, 0.0, -3.2],
          labelPos: [92, 466],
          joinery: 'Solid 5/4 Hard Maple base shoes glued & screwed under W-L & W-R — full 1-3/4" plate width for total-lock casters (~35 lb empty rack).'
        },
        {
          id: 'OUT-R', cutId: 'cut-outriggers-rear', code: 'OUT-R', name: 'Rear Flip-Down Maple Outriggers (2×)',
          dim: '2× 1" × 1-3/4" × 13-1/2" (@ ±45°)', palette: 'front',
          box: [3.2, -10.0, 0.25, 3.6, 10.0, 1.75],
          explode: [0.0, -10.5, -3.0],
          labelPos: [596, 194],
          joinery: 'Fold straight UP behind SP1 (4.04" W × 1.95" D — clears wings through 0°→180°!); flip DOWN at ±45° onto 1/4" EPDM floor pads.'
        },
        {
          id: 'OUT-F', cutId: 'cut-outriggers-front', code: 'OUT-F', name: 'Front Flip-Down Maple Outriggers (2×)',
          dim: '2× 1" × 1-3/4" × 10-1/2" (to s = 30")', palette: 'front',
          box: [5.75, 21.5, 0.25, 1.5, 10.0, 1.75],
          explode: [6.0, 8.0, -2.5],
          labelPos: [256, 522],
          joinery: 'Hinged at z = 2.0" (100% above casters!). Fold UP 1-3/4" proud against front stiles (zero FP1 collision since FP1 hinges on H-L); flip DOWN to s = 30"!'
        },
        {
          id: 'SPR1', cutId: 'cut-spreader-bar', code: 'SPR1', name: 'Locking 90° V-Spreader Strut',
          dim: '3/4" × 1-1/2" × 22-1/2" (21-3/8" pin span)', palette: 'post',
          box: [3.5, 14.5, 4.25, 3.0, 1.5, 1.5],
          explode: [0.0, 5.0, -1.0],
          labelPos: [598, 466],
          joinery: 'Pivots on W-L inner rail at z = 4-1/4" (safely above 1-3/4" wide shoes CS1–2!) and pins across at s = 14" (21-3/8" span) to lock exact 90° V!'
        },
        {
          id: 'SP1', cutId: 'cut-spine-post', code: 'SP1', name: 'Rear Center Butterfly Spine Post (3" Flush)',
          dim: '3" W × 2" D × 31-1/2" H (Hard Maple)', palette: 'post',
          box: [3.5, 0.0, 2.0, 3.0, 2.0, 31.5],
          explode: [0.0, -9.5, 0.0],
          labelPos: [596, 250],
          joinery: 'Exact 3.0" solid laminated Hard Maple backbone sits dead-flush with W-L & W-R outer faces (x = ±1-1/2") so all 6 butterfly hinges clear cleanly 0°→180°.'
        },
        {
          id: 'W-L', cutId: 'cut-wing-stiles', code: 'W-L', name: 'Lower Left Butterfly Wing Frame',
          dim: '1" thick × 19-1/2" D × 31-1/2" H', palette: 'wall',
          box: [3.0, 2.0, 2.0, 1.0, 19.5, 31.5],
          explode: [-6.0, 0.0, 0.0],
          labelPos: [86, 344],
          joinery: 'Zero-tannin 5/4 Hard Maple frame (16" rails = 19-1/2" outer depth so true stowed length stays 25-1/4" inside Project #4!) carrying 4 lower rods + CS1 & OUT-F.'
        },
        {
          id: 'R-LO', cutId: 'cut-alum-rods', code: 'R1', name: 'Lower Aluminum Rod #1',
          dim: '1/2" OD × 17" clear-anodized aluminum', palette: 'steel',
          box: [3.25, 3.75, 9.5, 0.5, 16.0, 0.6],
          explode: [-6.0, 0.0, 0.0],
          labelPos: null,
          joinery: 'Seats 1/2" deep into sealed blind Forstner sockets on both 1" thick Hard Maple stiles.'
        },
        {
          id: 'R-LO2', cutId: 'cut-alum-rods', code: 'R2', name: 'Lower Aluminum Rod #2',
          dim: '1/2" OD × 17" clear-anodized aluminum', palette: 'steel',
          box: [3.25, 3.75, 16.0, 0.5, 16.0, 0.6],
          explode: [-6.0, 0.0, 0.0],
          labelPos: null,
          joinery: 'Clear-anodized 6061/6063 aluminum resists laundry moisture and never smudges damp white fabrics.'
        },
        {
          id: 'R-LO3', cutId: 'cut-alum-rods', code: 'R1–4', name: 'Lower Left Clear-Anodized Rods (4×)',
          dim: '4× 1/2" OD × 17" (16" clear)', palette: 'steel',
          box: [3.25, 3.75, 22.5, 0.5, 16.0, 0.6],
          explode: [-6.0, 0.0, 0.0],
          labelPos: [86, 404],
          joinery: '4 horizontal 1/2" OD brushed clear-anodized aluminum rods per lower wing (5-5/8" OC spacing), seated 1/2" deep with clear silicone.'
        },
        {
          id: 'W-R', cutId: 'cut-wing-stiles', code: 'W-R', name: 'Lower Right Butterfly Wing Frame',
          dim: '1" thick × 19-1/2" D × 31-1/2" H', palette: 'wall',
          box: [6.0, 2.0, 2.0, 1.0, 19.5, 31.5],
          explode: [6.0, 0.0, 0.0],
          labelPos: [610, 366],
          joinery: 'Mirror twin Hard Maple wing on right side of 3" SP1; locks rigidly at 90° to W-L via Spreader Bar SPR1 (21-3/8" pin span).'
        },
        {
          id: 'R-RO', cutId: 'cut-alum-rods', code: 'R5', name: 'Lower Right Rod',
          dim: '1/2" OD × 17" clear-anodized aluminum', palette: 'steel',
          box: [6.25, 3.75, 12.5, 0.5, 16.0, 0.6],
          explode: [6.0, 0.0, 0.0],
          labelPos: null,
          joinery: '1/2" OD clear-anodized aluminum drying rod.'
        },
        {
          id: 'R-RO2', cutId: 'cut-alum-rods', code: 'R5–8', name: 'Lower Right Clear-Anodized Rods (4×)',
          dim: '4× 1/2" OD × 17" (16" clear)', palette: 'steel',
          box: [6.25, 3.75, 21.5, 0.5, 16.0, 0.6],
          explode: [6.0, 0.0, 0.0],
          labelPos: [608, 418],
          joinery: '4 horizontal 1/2" OD clear-anodized aluminum rods on right wing — paired with W-L for ultra-stable 39.7° butterfly-only mode.'
        },
        {
          id: 'U-L', cutId: 'cut-upper-stiles', code: 'U-L', name: 'Upper Flip-Up Left Extension Frame',
          dim: '1" thick × 19-1/2" D × 24-1/2" H', palette: 'bridge',
          box: [3.0, 2.0, 33.5, 1.0, 19.5, 24.5],
          explode: [-6.0, 0.0, 5.5],
          labelPos: [92, 152],
          joinery: 'Folds 180° flat downward on OUTER left face of W-L (6" clear above shoes); flips up independently wood-to-wood to 58.0" tall!'
        },
        {
          id: 'R-UL', cutId: 'cut-alum-rods', code: 'R9', name: 'Upper Left Rod',
          dim: '1/2" OD × 17" clear-anodized aluminum', palette: 'steel',
          box: [3.25, 3.75, 41.0, 0.5, 16.0, 0.6],
          explode: [-6.0, 0.0, 5.5],
          labelPos: null,
          joinery: '1/2" OD clear-anodized aluminum rod for shirts & hoodies.'
        },
        {
          id: 'R-UL2', cutId: 'cut-alum-rods', code: 'R9–14', name: 'Upper Extension Clear-Anodized Rods (6×)',
          dim: '6× 1/2" OD × 17" (3 per upper wing)', palette: 'steel',
          box: [3.25, 3.75, 51.0, 0.5, 16.0, 0.6],
          explode: [-6.0, 0.0, 5.5],
          labelPos: [96, 86],
          joinery: 'Adds 8 extra linear feet at 40"–56" height (18.7 ft grand total) — remains stable to 26.2 lbf (22.0 lbf one-sided) even loaded with 20 lb heavy wet jeans on top!'
        },
        {
          id: 'U-R', cutId: 'cut-upper-stiles', code: 'U-R', name: 'Upper Flip-Up Right Extension Frame',
          dim: '1" thick × 19-1/2" D × 24-1/2" H', palette: 'bridge',
          box: [6.0, 2.0, 33.5, 1.0, 19.5, 24.5],
          explode: [6.0, 0.0, 5.5],
          labelPos: [604, 134],
          joinery: 'Folds 180° flat downward on OUTER right face of W-R; flips up independently (Half-Tower or Full 58") & locks dead rigid via two 304 SS barrel bolts.'
        },
        {
          id: 'R-UR', cutId: 'cut-alum-rods', code: 'R12', name: 'Upper Right Rod',
          dim: '1/2" OD × 17" clear-anodized aluminum', palette: 'steel',
          box: [6.25, 3.75, 45.0, 0.5, 16.0, 0.6],
          explode: [6.0, 0.0, 5.5],
          labelPos: null,
          joinery: '1/2" OD clear-anodized aluminum drying rod.'
        },
        {
          id: 'HNG', cutId: 'cut-upper-rails', code: 'HNG', name: '180° Stainless Hinges & Slide Lock-Bolts',
          dim: '4× 304 SS hinges + 4× barrel bolts', palette: 'bronze',
          box: [6.8, 10.5, 32.5, 0.5, 3.0, 2.8],
          explode: [8.5, 0.0, 2.6],
          labelPos: [608, 308],
          joinery: 'Mortised on outer faces across the horizontal seam (58.02" peak swing height); 304 stainless prevents rust stains & stays 100% unobstructed now that FP1 hinges on H-L!'
        }
      ]
    },

    'render-rack-hinge': {
      title: 'Flip-Up Joint, Rod Socket & Optional Ceiling Guide Cutaway',
      subtitle: 'Macro woodworking cutaway · 5/4 (1") Hard Maple stiles · 1/2" blind rod sockets · 180° 304 SS hinge + lock',
      viewHint: 'MACRO JOINT CUTAWAY · ZERO-STAIN HARD MAPLE & 304 SS',
      viewBox: { w: 720, h: 480 },
      scale: 16.0,
      origin: { x: 346, y: 268 },
      parts: [
        {
          id: 'WL-S', cutId: 'cut-wing-stiles', code: 'WL-S', name: 'Lower Wing Vertical Stile (Cutaway)',
          dim: '1" thick × 1-3/4" wide Hard Maple', palette: 'wall',
          box: [0.0, 0.0, 0.0, 1.0, 1.75, 6.0],
          explode: [0.0, 0.0, -1.6],
          labelPos: [104, 396],
          joinery: '5/4 (1" finished) Hard Maple (1,450 Janka, zero tannins!) leaves a rock-solid 1/4" cheek on both sides of every 1/2" blind aluminum rod hole.'
        },
        {
          id: 'WL-T', cutId: 'cut-wing-rails', code: 'WL-R', name: 'Lower Wing Top Rail',
          dim: '1" × 1-3/4" × 16" W', palette: 'deck',
          box: [0.0, 1.75, 4.25, 1.0, 9.5, 1.75],
          explode: [0.0, 0.0, -1.6],
          labelPos: [194, 434],
          joinery: 'Flat bearing surface at z = 33-1/2". Upper wing rests 100% wood-to-wood directly on top when unfolded.'
        },
        {
          id: 'ROD1', cutId: 'cut-alum-rods', code: 'ROD-L', name: 'Lower 1/2" Clear-Anodized Rod',
          dim: '1/2" OD × 0.065" wall × 17" L', palette: 'steel',
          box: [0.25, 1.25, 1.5, 0.5, 10.0, 0.5],
          explode: [0.0, 2.5, -1.6],
          labelPos: [586, 408],
          joinery: 'Seats 1/2" deep into sealed 1/2" Forstner blind socket with clear silicone — zero rattle and zero smudge on damp white fabrics.'
        },
        {
          id: 'UL-B', cutId: 'cut-upper-rails', code: 'UL-R', name: 'Upper Flip-Up Bottom Rail',
          dim: '1" × 1-3/4" × 16" W', palette: 'bridge',
          box: [0.0, 1.75, 6.0, 1.0, 9.5, 1.75],
          explode: [0.0, 0.0, 2.2],
          labelPos: [584, 178],
          joinery: 'Rotates 180° upward onto WL-R; transfers all upper garment load straight down through the lower frame into the solid Hard Maple base & outriggers.'
        },
        {
          id: 'UL-S', cutId: 'cut-upper-stiles', code: 'UL-S', name: 'Upper Flip-Up Vertical Stile',
          dim: '1" thick × 1-3/4" wide Hard Maple', palette: 'front',
          box: [0.0, 0.0, 6.0, 1.0, 1.75, 6.0],
          explode: [0.0, 0.0, 2.2],
          labelPos: [112, 134],
          joinery: 'Aligns dead-flush end-to-end with WL-S when flipped up and locked with the 304 stainless slide barrel bolt.'
        },
        {
          id: 'ROD2', cutId: 'cut-alum-rods', code: 'ROD-U', name: 'Upper 1/2" Clear-Anodized Rod',
          dim: '1/2" OD × 0.065" wall × 17" L', palette: 'steel',
          box: [0.25, 1.25, 9.75, 0.5, 10.0, 0.5],
          explode: [0.0, 2.5, 2.2],
          labelPos: [584, 114],
          joinery: 'Clear-anodized satin surface stays silky smooth for delicates and never leaves dark aluminum oxide marks on wet white cotton.'
        },
        {
          id: 'HNG-F', cutId: null, code: 'HNG-F', name: 'Mortised 180° Stainless Folding Hinge',
          dim: '304 stainless · outer face seam', palette: 'bronze',
          box: [1.0, 2.5, 4.6, 0.25, 2.5, 2.8],
          explode: [2.8, 0.0, 0.3],
          labelPos: [594, 314],
          joinery: 'Mounted on the OUTER face of each wing (2 per wing) so either upper frame swings 180° independently in any butterfly sequence!'
        },
        {
          id: 'LOCK', cutId: null, code: 'LOCK', name: 'Stainless Slide Barrel Lock-Bolt',
          dim: '2"–2-1/2" 304 stainless bolt', palette: 'steel',
          box: [0.25, -0.35, 4.4, 0.5, 0.35, 3.2],
          explode: [0.0, -2.8, 0.3],
          labelPos: [590, 246],
          joinery: 'Mounted on front & rear stile edges across the fold seam; locks the 58" upper wing dead rigid so toddlers cannot knock it down.'
        },
        {
          id: 'GLIDE', cutId: null, code: 'DOCK', name: 'Optional 250 lb Overhead Dock (Project #4)',
          dim: 'Quick-release clevis pin · 1" slip', palette: 'paper', ghost: true,
          box: [4.5, -2.5, 9.0, 2.0, 11.0, 0.75],
          explode: [3.5, -2.0, 3.0],
          labelPos: [338, 62],
          joinery: 'Optional docking point for Project #4 v2.2 (250 lb lock-out overhead slide): drop 1 stainless clevis pin to tether, or roll solo!'
        }
      ]
    },

    'render-rack-bay': {
      title: 'Zero-Stain 9" Pre-Finished UV Maple Bay — Hinged Overlay Door FP1 & 250 lb Slide',
      subtitle: 'Front-right 3/4 isometric view · 3/4" UV Maple ply · 9" W × 36"–37" Adj. H × 26-1/2" D · 110° door FP1 on H-L',
      viewHint: 'FRONT-RIGHT 3/4 VIEW · UV MAPLE v2.2 UNIVERSAL HOUSING',
      viewBox: { w: 720, h: 520 },
      scale: 6.0,
      origin: { x: 388, y: 344 },
      parts: [
        {
          id: 'H-BK', cutId: 'cut-housing-back', code: 'H-BK', name: 'Full-Height Rear Shear Panel',
          dim: '34-3/4" H × 7-1/2" W × 3/4" UV Maple', palette: 'wall',
          box: [0.75, 0.0, 0.0, 8.5, 0.75, 37.25],
          explode: [0.0, -9.0, 0.0],
          labelPos: [586, 108],
          joinery: 'Runs full height between H-L & H-R at the rear so the floor stays 100% open with zero threshold for Project #3\'s rolling casters.'
        },
        {
          id: 'H-CL', cutId: 'cut-wall-cleat', code: 'TETH×2', name: 'Dual Wall-Tether Anchor Cleat (0"–8" Standoff)',
          dim: '7-1/2" W × 4" H + 2× steel tether straps', palette: 'post',
          box: [0.75, 0.75, 33.25, 8.5, 0.75, 4.0],
          explode: [0.0, -5.5, 2.0],
          labelPos: [582, 162],
          joinery: 'Anchors TWO spaced left & right steel anti-tip wall tethers to rear studs — stops both forward tip AND lateral yaw at any 0"–8" standoff!'
        },
        {
          id: 'H-L', cutId: 'cut-housing-left', code: 'H-L', name: 'Left Housing Side (Hinges FP1 + Glides)',
          dim: '34-3/4" H × 26-1/2" D (UV Maple)', palette: 'deck',
          box: [0.0, 0.0, 0.0, 0.75, 29.0, 37.25],
          explode: [-11.0, 0.0, 0.0],
          labelPos: [86, 224],
          joinery: 'Carries 2× 110° full-overlay soft-close cup hinges for Door FP1 + 2× leveling glides (seal bottom cut edge with waterborne poly/epoxy against washer spills).'
        },
        {
          id: 'H-R', cutId: 'cut-housing-right', code: 'H-R', name: 'Right Housing Side + Leveling Glides',
          dim: '34-3/4" H × 26-1/2" D (UV Maple)', palette: 'deck',
          box: [9.25, 0.0, 0.0, 0.75, 29.0, 37.25],
          explode: [11.0, 0.0, 0.0],
          labelPos: [614, 336],
          joinery: 'Cut identically with H-L using locked ACS stop; keep 1/4" air gap beside machines so spin vibration never transfers.'
        },
        {
          id: 'G1', cutId: 'cut-guide-strips', code: 'G1', name: 'Left Bay Alignment Guide Strip',
          dim: '24" D × 1-1/2" H (w/ UHMW tape)', palette: 'skirt',
          box: [0.75, 1.5, 0.0, 0.75, 26.0, 1.5],
          explode: [-6.5, 0.0, -2.5],
          labelPos: [94, 412],
          joinery: 'Screwed flush inside bottom-left edge + lined with slick UHMW tape to gently center Project #3 v3.3\'s 5-1/4" folded stack.'
        },
        {
          id: 'G2', cutId: 'cut-guide-strips', code: 'G2', name: 'Right Bay Alignment Guide Strip',
          dim: '24" D × 1-1/2" H (w/ UHMW tape)', palette: 'skirt',
          box: [8.5, 1.5, 0.0, 0.75, 26.0, 1.5],
          explode: [6.5, 0.0, -2.5],
          labelPos: [604, 434],
          joinery: 'Matches G1 along inside bottom-right edge; keeps casters & folded upper wings centered with +1-1/8" side clearance.'
        },
        {
          id: 'CART', cutId: null, code: 'RACK', name: 'Project #3 v3.3: Hard Maple Drying Rack (Ref)',
          dim: '5-1/4" W × 25-1/4" D × 33-1/2" H', palette: 'paper', ghost: true,
          box: [2.375, 1.25, 0.0, 5.25, 26.0, 35.75],
          explode: [0.0, 6.0, 0.0],
          labelPos: [588, 250],
          joinery: 'Project #3 v3.3 (zero-stain Hard Maple, ~35 lb, 25-1/4" true folded depth!) glides cleanly inside with +9/16" clearance behind closed FP1!'
        },
        {
          id: 'H-TRK', cutId: 'cut-track-cleat', code: '250LB', name: 'Overhead 250 lb Lock-Out Slide & Cleat',
          dim: '25-1/2" D × 4" W (flat ceiling slide)', palette: 'steel',
          box: [3.0, 0.75, 36.0, 4.0, 28.0, 1.25],
          explode: [0.0, 0.0, 5.5],
          labelPos: [128, 114],
          joinery: 'Upgraded 250 lb lock-out slide resists 744+ in-lb toddler sideways torque cleanly + links to Spine SP1 via 1" vertical-slip quick pin.'
        },
        {
          id: 'H-TOP', cutId: 'cut-housing-top', code: 'H-TOP', name: 'Universal Countertop Deck (UV Maple)',
          dim: '9" W × 26-1/2" D × 3/4" (36"–37" H)', palette: 'bridge',
          box: [0.0, 0.0, 37.25, 10.0, 29.0, 0.75],
          explode: [0.0, 0.0, 10.0],
          labelPos: [336, 54],
          joinery: 'Factory UV clearcoat top + pre-finished 7/8" maple tape on 3 visible edges (omit H-TOP if tucking beneath a shared laundry counter).'
        },
        {
          id: 'FP1', cutId: 'cut-front-panel', code: 'FP1', name: 'Full-Overlay UV Maple Door (Hinged on H-L)',
          dim: '34-1/4" H × 8-3/4" W (110° cup hinges)', palette: 'front', translucent: true,
          box: [0.125, 29.0, 0.5, 9.75, 0.75, 36.75],
          explode: [0.0, 14.0, 0.0],
          labelPos: [178, 464],
          joinery: 'Hangs on Left Wall H-L via 2× 110° full-overlay soft-close concealed hinges (0.00" intrusion into 7-1/2" bay at 90°) — never blocks OUT-F outriggers!'
        }
      ]
    }
  };

  /**
   * Project 3D inches (x: left->right, y: back->front, z: bottom->top)
   * onto 2D SVG screen coordinates from a clean Front-Right 3/4 isometric angle.
   */
  function makeProjector(scale, origin) {
    const cos30 = 0.8660254;
    const sin30 = 0.5;
    return function project(x, y, z) {
      // Looking from front-right (+X, +Y, +Z):
      // +X goes down-right, +Y goes down-left, +Z goes straight up
      const sx = origin.x + (x - y) * cos30 * scale;
      const sy = origin.y + (x + y) * sin30 * scale - z * scale;
      return [sx, sy];
    };
  }

  function ptsStr(pts) {
    return pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  }

  /**
   * Render interactive 3D Isometric Labeled Assembly Blueprint into container.
   */
  function renderAssemblySVG(container, options) {
    const {
      assemblyId,
      explodeFactor = 0.65,
      showGhosts = true,
      selectedPartId = null,
      isCutDone = () => false,
      onSelectPart = () => {},
    } = options;

    const asm = ASSEMBLIES[assemblyId];
    if (!asm) {
      container.innerHTML = '<div class="empty-state">No labeled assembly blueprint available for this component yet.</div>';
      return null;
    }

    const { w: vbW, h: vbH } = asm.viewBox;
    const project = makeProjector(asm.scale, asm.origin);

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
      class: 'assembly-svg',
      viewBox: `0 0 ${vbW} ${vbH}`,
      role: 'img',
      'aria-label': `${asm.title} labeled 3D assembly blueprint`,
    });

    // Subtle orientation axes hint in top-left corner
    const hintG = el('g', { opacity: '0.78' });
    hintG.appendChild(el('text', {
      x: 16, y: 24,
      fill: 'var(--ink-muted)',
      'font-size': '11',
      'font-weight': '600',
      'font-family': 'IBM Plex Mono, monospace',
    }, asm.viewHint || 'FRONT-RIGHT 3/4 VIEW · OPEN RIGHT SIDE →'));
    svg.appendChild(hintG);

    // Compute exploded 3D coordinates & sort back-to-front using centroid depth (x + y + z*0.9)
    const activeParts = asm.parts
      .filter((p) => showGhosts || !p.ghost)
      .map((p) => {
        const [bx, by, bz, dx, dy, dz] = p.box;
        const [ex, ey, ez] = p.explode || [0, 0, 0];
        const x0 = bx + ex * explodeFactor;
        const y0 = by + ey * explodeFactor;
        const z0 = bz + ez * explodeFactor;
        const x1 = x0 + dx;
        const y1 = y0 + dy;
        const z1 = z0 + dz;
        const cx = (x0 + x1) / 2;
        const cy = (y0 + y1) / 2;
        const cz = (z0 + z1) / 2;
        // Painter's sort key for camera at (+X, +Y, +Z)
        const depth = (x0 + x1) * 0.5 + (y0 + y1) * 0.5 + z0 * 0.45 + z1 * 0.45;
        return { ...p, x0, y0, z0, x1, y1, z1, cx, cy, cz, depth };
      });

    // Sort back-to-front, keeping translucent oak fronts last so they overlay cleanly
    activeParts.sort((a, b) => {
      if (a.translucent !== b.translucent) return a.translucent ? 1 : -1;
      return a.depth - b.depth;
    });

    const partsLayer = el('g', { class: 'assembly-parts-layer' });
    const labelsLayer = el('g', { class: 'assembly-labels-layer' });

    activeParts.forEach((p) => {
      const pal = PALETTES[p.palette] || PALETTES.deck;
      const isSelected = selectedPartId === p.id;
      const cutDone = p.cutId ? isCutDone(p.cutId) : false;

      // 8 corners of the 3D box
      const p000 = project(p.x0, p.y0, p.z0);
      const p100 = project(p.x1, p.y0, p.z0);
      const p110 = project(p.x1, p.y1, p.z0);
      const p010 = project(p.x0, p.y1, p.z0);
      const p001 = project(p.x0, p.y0, p.z1);
      const p101 = project(p.x1, p.y0, p.z1);
      const p111 = project(p.x1, p.y1, p.z1);
      const p011 = project(p.x0, p.y1, p.z1);

      const g = el('g', {
        class: `asm-part${isSelected ? ' is-selected' : ''}`,
        tabindex: '0',
        role: 'button',
        'aria-label': `${p.code} ${p.name}, ${p.dim}`,
      });

      const fillOp = p.translucent ? (isSelected ? '0.42' : '0.26') : p.ghost ? '0.68' : '0.96';
      const strokeCol = isSelected ? 'var(--oak)' : pal.stroke;
      const strokeW = isSelected ? '2.2' : p.ghost ? '1.1' : '1.2';
      const dash = p.ghost ? '4 3' : p.translucent ? '5 3' : null;

      // Visible 3 faces from (+X, +Y, +Z) camera:
      // 1. Front-Left face (y = y1): p010, p110, p111, p011
      g.appendChild(el('polygon', {
        points: ptsStr([p010, p110, p111, p011]),
        fill: pal.left,
        'fill-opacity': fillOp,
        stroke: strokeCol,
        'stroke-width': strokeW,
        'stroke-dasharray': dash,
        'stroke-linejoin': 'round',
      }));

      // 2. Front-Right face (x = x1): p100, p110, p111, p101
      g.appendChild(el('polygon', {
        points: ptsStr([p100, p110, p111, p101]),
        fill: pal.right,
        'fill-opacity': fillOp,
        stroke: strokeCol,
        'stroke-width': strokeW,
        'stroke-dasharray': dash,
        'stroke-linejoin': 'round',
      }));

      // 3. Top face (z = z1): p001, p101, p111, p011
      g.appendChild(el('polygon', {
        points: ptsStr([p001, p101, p111, p011]),
        fill: pal.top,
        'fill-opacity': fillOp,
        stroke: strokeCol,
        'stroke-width': strokeW,
        'stroke-dasharray': dash,
        'stroke-linejoin': 'round',
      }));

      // Add subtle stacked box lines on reference photo paper stack
      if (p.id === 'PAPER') {
        [1, 2].forEach((layer) => {
          const lz = p.z0 + (p.z1 - p.z0) * (layer / 3);
          const a = project(p.x1, p.y0, lz);
          const b = project(p.x1, p.y1, lz);
          const c = project(p.x0, p.y1, lz);
          g.appendChild(el('polyline', {
            points: ptsStr([a, b, c]),
            fill: 'none',
            stroke: pal.stroke,
            'stroke-width': '0.9',
            'stroke-opacity': '0.6',
          }));
        });
      }

      g.addEventListener('click', () => onSelectPart(p));
      g.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelectPart(p);
        }
      });

      partsLayer.appendChild(g);

      if (!p.labelPos) return;

      // Compute anchor point on visible top/side surface for leader line
      const anchor = project(
        p.x0 + (p.x1 - p.x0) * (p.labelPos[0] > 360 ? 0.78 : 0.28),
        p.y0 + (p.y1 - p.y0) * (p.labelPos[1] > 280 ? 0.75 : 0.28),
        p.z0 + (p.z1 - p.z0) * 0.65
      );

      // Leader line + Crisp Piece Callout Badge
      const [lx, ly] = p.labelPos;
      const lg = el('g', {
        class: `asm-label${isSelected ? ' is-selected' : ''}`,
        tabindex: '0',
        role: 'button',
        'aria-label': `Select ${p.code} ${p.name}`,
      });

      // Leader line
      lg.appendChild(el('line', {
        x1: anchor[0].toFixed(1),
        y1: anchor[1].toFixed(1),
        x2: lx,
        y2: ly,
        stroke: isSelected ? 'var(--oak)' : 'var(--ink-muted)',
        'stroke-width': isSelected ? '1.8' : '1.1',
        'stroke-dasharray': isSelected ? 'none' : '3 2',
      }));

      // Anchor dot on piece
      lg.appendChild(el('circle', {
        cx: anchor[0].toFixed(1),
        cy: anchor[1].toFixed(1),
        r: isSelected ? '3.4' : '2.4',
        fill: isSelected ? 'var(--oak)' : pal.stroke,
      }));

      // Pill badge
      const badgeLabel = `${p.code}${cutDone ? ' ✓' : ''}`;
      const pillW = Math.max(46, badgeLabel.length * 8.4 + 16);
      const pillH = 22;

      lg.appendChild(el('rect', {
        x: (lx - pillW / 2).toFixed(1),
        y: (ly - pillH / 2).toFixed(1),
        width: pillW.toFixed(1),
        height: pillH,
        rx: '6',
        fill: isSelected ? 'var(--ink)' : pal.badgeBg,
        stroke: isSelected ? 'var(--oak)' : pal.stroke,
        'stroke-width': isSelected ? '1.8' : '1.15',
      }));

      lg.appendChild(el('text', {
        x: lx,
        y: ly + 4,
        'text-anchor': 'middle',
        fill: isSelected ? 'var(--surface)' : pal.badgeText,
        'font-size': '11.5',
        'font-weight': '700',
        'font-family': 'IBM Plex Mono, monospace',
      }, badgeLabel));

      lg.addEventListener('click', () => onSelectPart(p));
      lg.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelectPart(p);
        }
      });

      labelsLayer.appendChild(lg);
    });

    svg.appendChild(partsLayer);
    svg.appendChild(labelsLayer);

    container.innerHTML = '';
    container.appendChild(svg);
    return asm;
  }

  global.WoodshopBlueprints = {
    ASSEMBLIES,
    renderAssemblySVG,
  };
})(window);
