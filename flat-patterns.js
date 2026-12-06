// Technical flats use a common pattern board. Registration is at the high
// shoulder, underarms and hem, so a hoodie hood never counts as body length.
(() => {
  'use strict';
  const tee = 'M365 19 Q443 47 522 19 C572 34 616 50 665 72 C716 95 789 185 836 229 L743 329 Q719 314 704 291 C695 411 692 482 694 563 C695 683 704 797 706 859 Q447 873 181 859 C184 791 192 682 194 563 C196 472 188 369 184 291 Q167 313 145 329 L51 229 C101 179 165 100 223 72 Q294 43 365 19Z';
  const long = 'M365 23 Q444 49 527 22 C586 42 660 66 694 103 C748 179 799 304 826 435 Q863 619 847 768 L836 837 L756 838 L749 768 Q710 595 687 449 Q691 653 699 859 Q449 866 185 859 Q191 641 201 448 Q171 551 138 770 L127 838 L47 838 L38 771 Q19 623 55 438 C79 334 151 157 191 104 Q246 66 365 23Z';
  const hoodie = 'M311 213 Q306 194 284 180 Q272 148 311 91 Q373 14 444 10 Q521 21 574 93 Q610 150 602 183 L576 215 Q642 239 693 297 C754 377 797 501 833 638 Q864 752 860 779 L862 838 L786 857 L755 797 Q707 720 685 672 L686 801 L676 860 Q444 869 210 860 L200 805 L198 673 Q161 765 124 807 L105 857 L23 837 L23 780 Q51 584 105 466 Q142 363 194 298 Q230 252 311 213Z';
  const reg={
    short:{outline:tee,left:184,right:704,shoulder:22,hem:863},
    long:{outline:long,left:200,right:687,shoulder:25,hem:860},
    jacket:{outline:hoodie,left:198,right:686,shoulder:218,hem:861}
  };
  const path=(d,attrs='')=>'<path d="'+d+'" '+attrs+'/>';
  const stitch=d=>path(d,'class="flat-stitch"');
  const seam=d=>path(d,'class="flat-seam"');
  const mirror=markup=>markup+'<g transform="translate(888 0) scale(-1 1)">'+markup+'</g>';

  function details(type,back) {
    if(type==='jacket') {
      const hood = back
        ? path('M311 213 Q286 186 284 166 Q287 119 328 70 Q388 15 444 10 Q520 20 573 91 Q601 135 602 173 Q599 192 577 216 Q553 246 444 252 Q341 248 311 213Z','class="flat-band"')+
          seam('M444 12 C438 73 442 180 444 247')+stitch('M450 16 C445 83 449 185 450 245')
        : path('M311 214 Q286 190 283 165 Q306 123 354 125 Q448 112 534 124 Q578 124 603 165 Q595 197 576 215 Q527 240 446 283 Q383 261 311 214Z','class="flat-inner"')+
          path('M285 163 Q306 116 346 92 Q402 52 443 12 Q503 47 554 93 Q591 122 602 163 Q565 129 523 133 Q439 126 365 133 Q315 131 285 163Z','class="flat-band"')+
          seam('M444 15 Q439 72 444 128 M292 170 Q346 245 446 281 Q503 245 595 169')+
          stitch('M301 181 Q354 245 441 272 M458 270 Q532 228 585 184')+
          path('M322 580 Q444 574 566 580 Q575 627 620 680 L601 791 Q444 803 284 791 L270 681 Q307 631 322 580Z','class="flat-pocket"')+
          stitch('M327 587 Q444 582 561 587 M279 681 Q310 641 325 595 M613 681 Q580 642 565 595 M290 783 Q443 796 596 783');
      return hood+mirror(seam('M194 298 Q223 346 214 447 Q204 566 198 673')+
        stitch('M200 299 Q228 355 220 443')+
        path('M24 778 Q74 782 127 802 L104 856 L24 836Z','class="flat-rib"'))+
        path('M199 801 Q441 816 686 801 L675 859 Q443 866 210 859Z','class="flat-rib"')+
        stitch('M207 810 Q443 825 679 810');
    }
    const isLong=type==='long';
    const neck= back
      ? path('M340 32 L365 20 Q445 47 523 20 L548 32 Q505 64 444 65 Q378 64 340 32Z','class="flat-rib"')+
        stitch('M345 38 Q442 102 542 38')
      : path('M343 32 L365 20 Q444 48 523 20 L548 31 C546 91 506 140 444 143 C385 140 346 94 343 32Z','class="flat-rib"')+
        path('M365 24 Q443 52 522 24 C520 72 496 112 445 119 C397 116 370 81 365 24Z','class="flat-inner"')+
        stitch('M339 38 C346 105 392 145 444 148 C504 145 543 103 551 38')+
        seam('M370 44 Q444 71 519 43');
    const shoulder= isLong
      ? seam('M191 105 C225 141 233 220 208 305 Q196 353 201 449')+
        stitch('M197 106 C231 148 238 221 214 305')+
        path('M38 768 Q86 764 139 769 L127 837 L48 837Z','class="flat-rib"')
      : seam('M223 72 C245 119 241 190 209 250 Q196 272 184 291')+
        stitch('M228 73 C250 125 246 193 214 253 Q202 274 190 290')+
        seam('M60 221 L152 321')+stitch('M64 218 L156 318');
    return neck+mirror(shoulder)+seam('M180 841 Q442 853 708 841')+stitch('M180 847 Q442 859 708 847');
  }

  function get(type,side) {
    const r=reg[type], back=side==='back';
    const neck=type==='jacket' ? (back?'Q444 291 576 218':'Q371 261 445 284 Q511 246 576 218') :
      (back?'Q444 98 548 32':'C347 99 390 143 444 146 C508 142 544 96 548 32');
    const leftNeck=type==='jacket'?'311 218':'341 32', rightNeck=type==='jacket'?'576 218':'548 32';
    const outerTorso = type==='short'?'L665 72 C638 139 655 228 704 291 C692 437 691 496 694 563 Q698 758 706 859 Q447 873 181 859 Q194 660 194 563 C196 472 188 369 184 291 Q258 182 223 72Z':
      type==='long'?'L694 104 Q705 206 687 449 L699 859 Q444 866 185 859 L201 449 Q177 232 191 104Z':
      'L693 297 Q697 447 685 672 L686 801 L676 860 Q444 869 210 860 L200 805 L198 673 Q192 450 194 298Z';
    const printable='M'+leftNeck+' '+neck+' L'+rightNeck+' '+outerTorso;
    return {...r,printable,art:details(type,back)};
  }
  window.SBFlatPatterns={get};
})();
