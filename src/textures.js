(function (root) {
  'use strict';

  const CSWeb = (root.CSWeb = root.CSWeb || {});

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return { canvas: c, ctx: c.getContext('2d') };
  }

  function addGrain(ctx, w, h, amount = 14) {
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = (Math.random() - 0.5) * amount;
      d[i] = Math.max(0, Math.min(255, d[i] + n));
      d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
      d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
    }
    ctx.putImageData(img, 0, 0);
  }

  function buildSandstoneTexture() {
    const { canvas, ctx } = makeCanvas(256, 256);
    ctx.fillStyle = '#c8af86';
    ctx.fillRect(0, 0, 256, 256);

    const rows = 4;
    const cols = 4;
    const bh = 256 / rows;
    const bw = 256 / cols;

    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * (bw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const x = c * bw + offset;
        const y = r * bh;
        const shade = 188 + Math.floor(Math.random() * 24);
        ctx.fillStyle = `rgb(${shade}, ${Math.floor(shade * 0.87)}, ${Math.floor(shade * 0.66)})`;
        ctx.fillRect(x + 2, y + 2, bw - 4, bh - 4);

        // Top highlight & bottom edge shadow
        ctx.fillStyle = 'rgba(255,244,218,0.16)';
        ctx.fillRect(x + 2, y + 2, bw - 4, 4);
        ctx.fillStyle = 'rgba(70,52,32,0.18)';
        ctx.fillRect(x + 2, y + bh - 6, bw - 4, 4);
      }
    }

    // Subtle mortar lines & weathering streaks
    ctx.strokeStyle = 'rgba(92, 74, 52, 0.45)';
    ctx.lineWidth = 2;
    for (let r = 0; r <= rows; r++) {
      ctx.beginPath();
      ctx.moveTo(0, r * bh);
      ctx.lineTo(256, r * bh);
      ctx.stroke();
    }
    addGrain(ctx, 256, 256, 18);
    return canvas;
  }

  function buildFloorTexture() {
    const { canvas, ctx } = makeCanvas(256, 256);
    ctx.fillStyle = '#cbb68e';
    ctx.fillRect(0, 0, 256, 256);

    // Desert stone flagstone tiles
    const size = 64;
    for (let y = 0; y < 256; y += size) {
      for (let x = 0; x < 256; x += size) {
        const v = Math.floor(Math.random() * 14) - 7;
        ctx.fillStyle = `rgb(${202 + v}, ${180 + v}, ${140 + v})`;
        ctx.fillRect(x + 1, y + 1, size - 2, size - 2);
      }
    }
    // Soft sand wind streaks
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(232,216,184,0.12)' : 'rgba(130,108,76,0.08)';
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 20 + Math.random() * 44, 2 + Math.random() * 4);
    }
    addGrain(ctx, 256, 256, 20);
    return canvas;
  }

  function buildTunnelTexture() {
    const { canvas, ctx } = makeCanvas(256, 256);
    ctx.fillStyle = '#6b675e';
    ctx.fillRect(0, 0, 256, 256);

    const rows = 6;
    const cols = 4;
    const bh = 256 / rows;
    const bw = 256 / cols;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * (bw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const x = c * bw + off;
        const y = r * bh;
        const v = 96 + Math.floor(Math.random() * 24);
        ctx.fillStyle = `rgb(${v + 4}, ${v + 1}, ${v - 5})`;
        ctx.fillRect(x + 2, y + 2, bw - 4, bh - 4);
      }
    }
    addGrain(ctx, 256, 256, 20);
    return canvas;
  }

  function buildCrateTexture() {
    const { canvas, ctx } = makeCanvas(256, 256);
    ctx.fillStyle = '#8b633c';
    ctx.fillRect(0, 0, 256, 256);

    // Horizontal wood planks
    for (let y = 0; y < 256; y += 32) {
      const v = Math.floor(Math.random() * 14) - 7;
      ctx.fillStyle = `rgb(${144 + v}, ${103 + v}, ${62 + v})`;
      ctx.fillRect(14, y + 1, 228, 30);
    }

    // Diagonal brace
    ctx.strokeStyle = '#73502e';
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.moveTo(20, 236);
    ctx.lineTo(236, 20);
    ctx.stroke();

    // Outer wooden frame
    ctx.strokeStyle = '#a4794d';
    ctx.lineWidth = 26;
    ctx.strokeRect(13, 13, 230, 230);
    ctx.strokeStyle = 'rgba(40,26,12,0.55)';
    ctx.lineWidth = 3;
    ctx.strokeRect(26, 26, 204, 204);

    // Cargo stencil marking
    ctx.fillStyle = 'rgba(35, 25, 16, 0.45)';
    ctx.font = 'bold 28px monospace';
    ctx.fillText('MIL-74', 76, 140);
    addGrain(ctx, 256, 256, 16);
    return canvas;
  }

  function buildMetalTexture() {
    const { canvas, ctx } = makeCanvas(256, 256);
    ctx.fillStyle = '#4e5b52';
    ctx.fillRect(0, 0, 256, 256);

    // Corrugated steel door panels
    for (let x = 0; x < 256; x += 32) {
      ctx.fillStyle = x % 64 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.08)';
      ctx.fillRect(x, 0, 16, 256);
    }
    ctx.strokeStyle = '#2d3530';
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, 248, 248);
    ctx.beginPath();
    ctx.moveTo(128, 0);
    ctx.lineTo(128, 256);
    ctx.stroke();

    // Rivets
    ctx.fillStyle = '#7a877d';
    for (let y = 16; y < 256; y += 48) {
      ctx.fillRect(14, y, 5, 5);
      ctx.fillRect(237, y, 5, 5);
    }
    addGrain(ctx, 256, 256, 14);
    return canvas;
  }

  function buildBombsiteTexture(letter) {
    const { canvas, ctx } = makeCanvas(256, 256);
    ctx.fillStyle = '#baa37a';
    ctx.fillRect(0, 0, 256, 256);

    // Hazard diagonal border
    ctx.save();
    ctx.strokeStyle = '#b83925';
    ctx.lineWidth = 14;
    ctx.strokeRect(10, 10, 236, 236);
    ctx.restore();

    // Spray-painted bombsite letter
    ctx.fillStyle = 'rgba(178, 42, 28, 0.85)';
    ctx.font = 'bold 165px Impact, Arial Black, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(letter, 128, 134);

    addGrain(ctx, 256, 256, 22);
    return canvas;
  }

  function buildWhiteTexture() {
    const { canvas, ctx } = makeCanvas(4, 4);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 4, 4);
    return canvas;
  }

  function buildSmokeTexture() {
    const { canvas, ctx } = makeCanvas(128, 128);
    const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
    g.addColorStop(0, 'rgba(225, 228, 232, 0.92)');
    g.addColorStop(0.55, 'rgba(195, 200, 206, 0.78)');
    g.addColorStop(1, 'rgba(170, 176, 184, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return canvas;
  }

  function createGLTexture(gl, sourceCanvas, repeat = true) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sourceCanvas);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      gl.LINEAR_MIPMAP_LINEAR
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    return tex;
  }

  CSWeb.Textures = {
    createTextureSet(gl) {
      return {
        sandstone: createGLTexture(gl, buildSandstoneTexture(), true),
        floor: createGLTexture(gl, buildFloorTexture(), true),
        tunnel: createGLTexture(gl, buildTunnelTexture(), true),
        crate: createGLTexture(gl, buildCrateTexture(), true),
        metal: createGLTexture(gl, buildMetalTexture(), true),
        bombsiteA: createGLTexture(gl, buildBombsiteTexture('A'), false),
        bombsiteB: createGLTexture(gl, buildBombsiteTexture('B'), false),
        white: createGLTexture(gl, buildWhiteTexture(), false),
        smoke: createGLTexture(gl, buildSmokeTexture(), false),
      };
    },
  };
})(window);
