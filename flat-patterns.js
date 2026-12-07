// The drawing is drafted at 10 units per centimetre on the reference M.
// X=0 is centre front/back. The shoulder, underarms and hem register the
// artwork in body measurements, independently of sleeves and hood.
(() => {
  'use strict';

  const path = (d, style) => '<path class="flat-' + style + '" d="' + d + '"/>';
  const seam = d => path(d, 'seam');
  const stitch = d => path(d, 'stitch');
  const fold = d => path(d, 'fold');
  const pair = art => art + '<g transform="scale(-1 1)">' + art + '</g>';

  // Each segment ends at the last point. Preceding points are its Bézier
  // controls. Mirroring the reverse curves keeps a single unbroken silhouette.
  function symmetric(startY, half) {
    const commands = {2: 'L', 4: 'Q', 6: 'C'};
    let side = '', reverse = '', previous = [0, startY];
    for (const segment of half) {
      const command = commands[segment.length];
      side += command + segment.join(' ');
      const reversed = [];
      for (let i = segment.length - 4; i >= 0; i -= 2) {
        reversed.push(-segment[i], segment[i + 1]);
      }
      reversed.push(-previous[0], previous[1]);
      reverse = command + reversed.join(' ') + reverse;
      previous = segment.slice(-2);
    }
    return 'M0 ' + startY + side + reverse + 'Z';
  }

  const teeShoulder = [124, 51, 170, 64, 217, 82];
  const teeNape = [[36, 57, 62, 48, 79, 40], [94, 43]];
  const teeSide = [
    [259, 335, 249, 421, 251, 508],
    [252, 607, 256, 694, 256, 755],
    [197, 760, 89, 760, 0, 760]
  ];
  const teeCrown = [229, 86, 237, 93, 247, 103];
  const shortSleeve = [
    [235, 88, 248, 99, 263, 109], [319, 144, 374, 175, 426, 201],
    [381, 258, 326, 319], [325, 321, 323, 320],
    [298, 304, 277, 283, 260, 269]
  ];
  const longSleeve = [
    teeCrown, [282, 134, 336, 203, 366, 244],
    [394, 283, 417, 352, 437, 418],
    [458, 490, 475, 573, 484, 624],
    [487, 639, 485, 646, 484, 653], [496, 696],
    [459, 708, 416, 716], [402, 674],
    [392, 658, 385, 628, 378, 608],
    [340, 485, 293, 343, 260, 269]
  ];

  const teeArmhole = back => back
    ? [216, 145, 230, 225, 260, 269]
    : [197, 151, 207, 224, 260, 269];
  const teeNeckEdge = back => back
    ? [44, 74, 76, 62, 94, 43]
    : [57, 123, 85, 87, 94, 43];

  function collar(back) {
    if (back) {
      return path(symmetric(57, [...teeNape, [76, 62, 44, 74, 0, 74]]), 'band') +
        pair(path('M0 66 C44 66 75 53 86 41', 'collar-ribs') +
          stitch('M0 78 C44 78 79 64 96 45'));
    }
    return path(symmetric(57, [[37, 57, 64, 48, 79, 40],
      [74, 79, 42, 108, 0, 108]]), 'inner') +
      pair(seam('M0 68 C36 68 62 62 77 52')) +
      path(symmetric(108, [[47, 107, 73, 77, 79, 40], [94, 43],
        [85, 87, 57, 123, 0, 123]]), 'band') +
      pair(path('M0 115 C51 115 80 83 86 42', 'collar-ribs') +
        stitch('M0 127 C56 127 91 90 97 45'));
  }

  function sleeveCuff(long) {
    if (!long) {
      return stitch('M412 194 Q365 252 310 311') + stitch('M416 196 Q369 256 314 314');
    }
    return path('M402 674 Q446 666 484 653 L496 696 Q459 708 416 716Z', 'band') +
      path('M487 677 Q449 689 410 695', 'cuff-ribs') +
      stitch('M401 670 Q446 662 484 649') +
      fold('M481 646 Q467 624 462 601 Q464 624 477 645Z');
  }

  function tee(type, back) {
    const long = type === 'long';
    const cut = long ? longSleeve : shortSleeve;
    const arm = teeArmhole(back);
    const outline = symmetric(57, [...teeNape, teeShoulder, ...cut, ...teeSide]);
    const printable = symmetric(back ? 74 : 123, [teeNeckEdge(back), teeShoulder, arm, ...teeSide]);
    const armhole = seam('M217 82 C' + arm.join(' '));
    // Short tapered drag lines sit at the free ends of the seams, leaving
    // the central panel quiet for layout and legible ink colours.
    const folds = long
      ? fold('M260 270 Q252 255 242 248 Q252 254 260 263Z')
      : fold('M260 269 Q250 258 230 250 Q247 254 259 263Z') +
        fold('M317 312 Q295 292 287 273 Q290 294 317 312Z');
    const shoulderTape = stitch('M98 48 Q160 64 215 86');
    const art = collar(back) + pair(armhole + shoulderTape + sleeveCuff(long) + folds +
      stitch('M256 740 C196 745 91 745 0 745') +
      stitch('M256 744 C196 749 91 749 0 749'));
    return {outline, printable, art, left:-260, right:260, shoulder:40, hem:760,
      bounds:{halfWidth:long ? 496 : 426, top:40, bottom:760}};
  }

  const hoodShoulder = [132, 201, 183, 220, 229, 241];
  const sweatSleeve = [
    [256, 251, 283, 281, 310, 320],
    [344, 369, 371, 412, 391, 464],
    [417, 531, 440, 618, 463, 704],
    [475, 746, 491, 791, 492, 815], [504, 860],
    [477, 871, 450, 878, 425, 883], [408, 836],
    [395, 821, 387, 800, 380, 777],
    [343, 670, 301, 531, 260, 444]
  ];
  const sweatSide = [
    [258, 526, 259, 681, 261, 772],
    [261, 812, 263, 832, 253, 855], [247, 909],
    [171, 916, 89, 916, 0, 916]
  ];
  const hoodEdge = [[51, 31, 91, 51, 112, 83],
    [137, 120, 144, 166, 132, 190], [122, 198, 112, 196]];

  function hood(back) {
    if (back) {
      return path(symmetric(30, [...hoodEdge,
        [130, 219, 131, 248, 116, 272],
        [94, 308, 42, 337, 0, 349]]), 'hood') +
        seam('M0 31 C-5 100 -7 173 -3 230 C-1 275 4 311 0 348') +
        stitch('M5 32 C0 102 -2 176 2 230 Q7 303 5 342') +
        pair(fold('M112 198 Q94 218 66 225 Q89 223 106 213Z'));
    }
    const outer = path(symmetric(30, [...hoodEdge,
      [78, 220, 35, 246, 0, 262]]), 'hood');
    const lining = path(symmetric(92, [[42, 86, 91, 101, 110, 126],
      [129, 151, 126, 177, 113, 193],
      [83, 219, 40, 234, 0, 251]]), 'inner');
    return outer + lining +
      seam('M0 31 Q-2 61 -1 91 M0 93 Q-3 154 1 214 M-85 205 Q0 222 85 205') +
      stitch('M-77 211 Q0 226 76 211') +
      pair(fold('M110 147 C109 172 94 191 71 210 C96 191 111 174 110 147Z')) +
      path('M-119 181 Q-74 202 17 249 L2 260 Q-70 230 -119 181Z', 'band') +
      path('M121 178 Q105 207 28 252 L0 262 L-15 255 Q75 211 121 178Z', 'band') +
      stitch('M-122 170 C-120 119 -79 85 -20 82 M20 82 C81 83 123 121 122 169');
  }

  function hoodie(back) {
    const arm = back ? [223, 317, 238, 406, 260, 444] : [209, 323, 215, 395, 260, 444];
    const outline = symmetric(30, [...hoodEdge, hoodShoulder, ...sweatSleeve, ...sweatSide]);
    const hoodBottom = back
      ? [[48, 335, 100, 302, 116, 272], [133, 246, 129, 217, 112, 196]]
      : [[45, 242, 87, 218, 112, 196]];
    const printable = symmetric(back ? 349 : 262, [...hoodBottom, hoodShoulder, arm, ...sweatSide]);
    const pocket = back ? '' : path(symmetric(623, [[62, 623, 100, 624, 112, 626],
      [119, 656, 138, 697, 167, 722], [153, 835],
      [94, 841, 49, 842, 0, 842]]), 'pocket') +
      pair(seam('M106 629 C116 672 130 699 156 731') +
        stitch('M101 630 C111 675 127 706 153 736 M150 831 Q79 838 0 838 M0 628 Q87 628 104 631'));
    const cuff = path('M408 836 Q454 828 492 815 L504 860 Q466 876 425 883Z', 'band') +
      path('M494 840 Q461 852 418 859', 'sweat-cuff-ribs') +
      stitch('M406 832 Q453 824 491 811') +
      fold('M488 810 Q475 797 464 775 Q472 801 484 811Z M414 834 Q413 819 409 806 Q418 821 418 833Z');
    const hem = path(symmetric(865, [[103, 864, 188, 863, 253, 855], [247, 909],
      [171, 916, 89, 916, 0, 916]]), 'band') +
      pair(path('M0 891 Q158 891 247 883', 'hem-ribs') +
        stitch('M0 860 Q163 860 255 850') +
        fold('M208 859 Q215 847 215 829 Q218 848 213 858Z'));
    return {outline, printable, art:pair(seam('M229 241 C' + arm.join(' ')) + cuff) +
      hem + pocket + hood(back), left:-260, right:260, shoulder:196, hem:916,
      bounds:{halfWidth:504, top:30, bottom:916}};
  }

  // Outside of one sleeve laid flat, with the centre of the sleeve head as
  // the shoulder datum. The long cuff and its ribbing belong to the same ruler.
  function sleeve(type) {
    const short = type === 'short', length = short ? 200 : 600, cuff = short ? 80 : 54;
    const band = type === 'jacket' ? 39 : short ? 8 : 16;
    const edge = length - band;
    const outline = symmetric(0, [[42,0,70,23,90,54],
      [87,length*.52,cuff+3,edge,cuff,length], [cuff*.45,length,0,length]]);
    const art = pair(stitch('M0 '+(edge-3)+' H'+(cuff+1))) +
      (short ? '' : path('M-'+(cuff+2)+' '+edge+' H'+(cuff+2)+' L'+cuff+' '+length+
        ' H-'+cuff+'Z','band'));
    return {outline, printable:outline, art, left:-90, right:90, shoulder:0, hem:length,
      bounds:{halfWidth:90,top:0,bottom:length}};
  }

  function get(type, side) {
    if (side === 'leftSleeve' || side === 'rightSleeve') return sleeve(type);
    return type === 'jacket' ? hoodie(side === 'back') : tee(type, side === 'back');
  }
  window.SBFlatPatterns = {get};
})();
