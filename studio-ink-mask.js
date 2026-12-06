(() => {
  'use strict';

  // Lower seams of collars and front hoods, traced on a 360 x 240 photograph.
  // The torso can continue behind them. Printing the submerged part of that
  // surface would put ink on a second piece of fabric.
  const front = {
    male: {
      tee:'M154 26 C151 37 165 43.2 180 43 C193 43.1 205 37.8 204 29 L199 17 H158 Z',
      jacket:'M135 35 C143 33 156 37.3 166 40.5 Q174 42.2 180 41.5 C196 43 209 34.5 224 36.4 L217 7 H140 Z'
    },
    'male-left': {
      tee:'M157 31 C154 36.2 152.5 42.2 157 43.1 C166 45 183 35.9 196 25.5 L188 17 H157 Z',
      jacket:'M144 37.3 Q141 42.5 150.8 42.3 Q152 45.4 159 44 C175 43.7 192 31.5 205 32.4 Q214 31.6 218 35.9 L211 7 H147 Z'
    },
    female: {
      tee:'M161.4 88 C157 96 166 100.6 177 99.4 C187 98.7 193 94.2 199.5 88 L197 79 H165 Z',
      jacket:'M161 85.8 C158.3 91.9 162.6 97 175.7 99.7 C185.7 98.8 193.5 94.7 200 89.1 L198 72 H164 Z',
      zip:'M176.8 97 Q176.1 104.1 174.8 110 C173 119.3 171.2 130.7 171.35 138.7 C171.4 149 172.35 161 172.95 168.8 Q174.35 188.4 174.86 199.5 Q175.5 215.5 174.5 224'
    },
    'female-right': {
      tee:'M161 70.9 C161.5 77.2 168.4 83.9 179.7 84.2 C188.6 84.1 196.1 79.2 199.6 72 L196 62 H162 Z',
      jacket:'M154.7 76.9 C162 74.2 168.5 79 176.9 84.5 Q180 86 184.2 83 C190.4 83.9 198.6 78.2 206.4 78.2 L198 60 H160 Z',
      zip:'M177.8 84.2 Q177.3 109.2 176.4 126 C175.9 149 174.4 176 173.2 202.6'
    },
    'photo-one': {
      tee:'M166 65.9 C172.8 72.2 186.4 78.8 197 72.1 L195 58 H167 Z',
      jacket:'M165 69.8 Q172.2 74.7 181.8 74.5 Q188.7 73.8 198.4 69.5 L196 58 H165 Z'
    },
    'photo-two': {
      tee:'M168.7 72.2 Q181 85.6 194.8 82 Q198.3 81.1 200 78.8 L198 66 H170 Z',
      jacket:'M151.9 80 Q159.1 76.6 170.7 79.4 Q179.8 80.2 184.7 81.9 Q192.8 83.4 201.6 78.5 L200 58 H157 Z'
    }
  };
  // The rear print masks already exclude hoods and overlying curls.
  const nape = {
    male:'M155.3 26.4 Q159.2 32 179.8 32.2 Q196.7 32.6 203.4 29.9 L198 21 H159 Z',
    'male-left':'M160 24.4 Q177.7 28.4 200.9 29.8 L207 34.2 Q183.6 32.5 161 28.4 L156 29.2 Z',
    female:'M166.6 84.6 Q183.1 85 198.7 83 L202 86.5 Q185 89.2 164 88.1 Z',
    'female-right':'M163.7 71.2 Q181.6 72.6 196.4 70.9 L200 73.7 Q181.5 77 161.6 75.1 Z'
  };

  function apply(shirt, model, face, garment) {
    const record = front[model], jacket = garment === 'jacket';
    const collar = face === 'front' ? record?.[jacket ? 'jacket' : 'tee'] :
      !jacket || model === 'female' ? nape[model] : null;
    if (!collar) return shirt.printMask;
    const zipper = face === 'front' && jacket && record.zip;
    const sx = shirt.width / 360, sy = shirt.height / 240;
    const left = Math.floor(128*sx), top = Math.floor(4*sy);
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(102*sx); canvas.height = Math.ceil((zipper ? 224 : 104)*sy);
    const ctx = canvas.getContext('2d', {willReadFrequently:true});
    ctx.setTransform(sx, 0, 0, sy, -left, -top);
    ctx.fill(new Path2D(collar));
    if (zipper) {
      ctx.lineCap = 'round';
      ctx.lineWidth = 2.1;
      ctx.stroke(new Path2D(zipper));
    }
    const w = canvas.width, h = canvas.height, cut = ctx.getImageData(0,0,w,h).data;
    const coverage = shirt.printMask.slice();
    for (let y=0;y<h;y++) {
      let i=(top+y)*shirt.width+left;
      for (let x=0, a=(y*w)*4+3; x<w; x++,i++,a+=4) {
        if (cut[a]) coverage[i] = Math.round(coverage[i]*(255-cut[a])/255);
      }
    }
    canvas.width = 1;
    return coverage;
  }
  window.SBStudioInkMask = Object.freeze({apply});
})();
