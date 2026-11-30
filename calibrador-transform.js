(() => {
  'use strict';
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  function envelope(boxes) {
    if (!boxes.length) return null;
    const x = Math.min(...boxes.map(b => b.x)), y = Math.min(...boxes.map(b => b.y));
    const w = Math.max(...boxes.map(b => b.x + b.w)) - x;
    const h = Math.max(...boxes.map(b => b.y + b.h)) - y;
    return {x, y, w, h, cx:x+w/2, cy:y+h/2};
  }

  function transform(items, box, target) {
    const xs = items.map(p => p.x), ys = items.map(p => p.y);
    const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys);
    const maxScale = Math.min(2 / Math.max(...items.map(p => p.w)), 1 / (right-left), 1 / (bottom-top));
    const requested = target.w == null ? 1 : target.w / box.w;
    const scale = clamp(requested, Math.min(1, .001/Math.min(...items.map(p=>p.w))), maxScale);
    const cx = clamp(target.x ?? box.cx, (box.cx-left)*scale, 1-(right-box.cx)*scale);
    const cy = clamp(target.y ?? box.cy, (box.cy-top)*scale, 1-(bottom-box.cy)*scale);
    return items.map(p => ({
      id:p.id,
      x:clamp(cx + (p.x-box.cx)*scale, 0, 1),
      y:clamp(cy + (p.y-box.cy)*scale, 0, 1),
      w:Math.min(2, p.w*scale)
    }));
  }

  window.SBCalibrationTransform = Object.freeze({envelope, transform});
})();
