// Presentation only: the rules still own the blocked sector and its effects.
(() => {
  'use strict';
  const peao = '<g class="mv-pawn" aria-hidden="true">'+
    '<ellipse class="mv-pawn-shadow" cx="1" cy="0" rx="13" ry="4"/>'+
    '<path class="mv-pawn-body" d="M-8-3C-8-7-4-11-4-15V-17C-9-20-7-29 0-29S9-20 4-17V-15C4-11 8-7 8-3Z"/>'+
    '<path class="mv-pawn-base" d="M-9-5Q0-7 9-5L11-1Q0 3-11-1Z"/>'+
    '<path class="mv-pawn-light" d="M-2-25Q-5-23-3-21M-2-15Q-2-10-5-7M-7-2Q0 0 7-2"/>'+
    '</g>';
  window.OcupacaoReal = Object.freeze({desenhar: () => peao});
})();
