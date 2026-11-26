(function (root) {
  'use strict';

  const CSWeb = (root.CSWeb = root.CSWeb || {});

  const VERT_SHADER = `#version 300 es
  precision highp float;

  layout(location = 0) in vec3 aPos;
  layout(location = 1) in vec3 aNormal;
  layout(location = 2) in vec2 aUV;
  layout(location = 3) in vec4 aColor;

  uniform mat4 uProj;
  uniform mat4 uView;
  uniform mat4 uModel;

  out vec3 vNormal;
  out vec2 vUV;
  out vec4 vColor;
  out vec3 vWorldPos;

  void main() {
    vec4 wp = uModel * vec4(aPos, 1.0);
    vWorldPos = wp.xyz;
    vNormal = normalize(mat3(uModel) * aNormal);
    vUV = aUV;
    vColor = aColor;
    gl_Position = uProj * uView * wp;
  }`;

  const FRAG_SHADER = `#version 300 es
  precision highp float;

  in vec3 vNormal;
  in vec2 vUV;
  in vec4 vColor;
  in vec3 vWorldPos;

  uniform sampler2D uTex;
  uniform vec4 uTint;
  uniform vec3 uCamPos;
  uniform vec3 uSunDir;
  uniform vec3 uFogColor;
  uniform float uFogStart;
  uniform float uFogEnd;
  uniform float uUnlit;
  uniform vec3 uFlashPos;
  uniform vec3 uFlashColor;
  uniform float uFlashIntensity;

  out vec4 fragColor;

  void main() {
    vec4 texCol = texture(uTex, vUV);
    vec4 base = texCol * vColor * uTint;
    if (base.a < 0.03) discard;

    vec3 color;
    if (uUnlit > 0.5) {
      color = base.rgb;
    } else {
      vec3 n = normalize(vNormal);
      float ndotl = max(dot(n, uSunDir), 0.0);
      // Warm sun + cool sky hemisphere ambient
      float hemi = n.y * 0.5 + 0.5;
      vec3 ambient = mix(vec3(0.32, 0.30, 0.34), vec3(0.56, 0.54, 0.52), hemi);
      vec3 sunLight = vec3(0.95, 0.88, 0.74) * ndotl * 0.68;

      // Dynamic point light (muzzle flash / C4 LED / explosion)
      vec3 dFlash = uFlashPos - vWorldPos;
      float dist2 = dot(dFlash, dFlash) + 0.8;
      float atten = uFlashIntensity / dist2;
      float fDot = max(dot(n, normalize(dFlash)), 0.15);
      vec3 dynamicLight = uFlashColor * atten * fDot;

      color = base.rgb * (ambient + sunLight + dynamicLight);
    }

    if (uFogEnd > 0.0) {
      float d = length(uCamPos - vWorldPos);
      float fogFactor = clamp((d - uFogStart) / (uFogEnd - uFogStart), 0.0, 1.0);
      color = mix(color, uFogColor, fogFactor * 0.78);
    }

    fragColor = vec4(color, base.a);
  }`;

  const SKY_VERT = `#version 300 es
  precision highp float;
  out vec2 vClip;
  void main() {
    vec2 verts[3] = vec2[](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
    vClip = verts[gl_VertexID];
    gl_Position = vec4(vClip, 0.9999, 1.0);
  }`;

  const SKY_FRAG = `#version 300 es
  precision highp float;
  in vec2 vClip;
  uniform mat4 uInvProjView;
  uniform vec3 uCamPos;
  uniform vec3 uSunDir;
  out vec4 fragColor;

  void main() {
    vec4 worldFar = uInvProjView * vec4(vClip, 1.0, 1.0);
    vec3 dir = normalize(worldFar.xyz / worldFar.w - uCamPos);
    float h = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 horizon = vec3(0.84, 0.76, 0.62);
    vec3 midSky = vec3(0.45, 0.66, 0.86);
    vec3 zenith = vec3(0.20, 0.42, 0.68);
    vec3 col = dir.y < 0.0
      ? mix(vec3(0.68, 0.60, 0.48), horizon, clamp(dir.y * 5.0 + 1.0, 0.0, 1.0))
      : mix(horizon, mix(midSky, zenith, smoothstep(0.08, 0.75, dir.y)), smoothstep(0.0, 0.25, dir.y));

    float sunDot = max(dot(dir, uSunDir), 0.0);
    col += vec3(1.0, 0.92, 0.74) * pow(sunDot, 48.0) * 0.65;
    col += vec3(1.0, 0.86, 0.62) * pow(sunDot, 6.0) * 0.16;
    fragColor = vec4(col, 1.0);
  }`;

  function compileShader(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      throw new Error('Shader error: ' + gl.getShaderInfoLog(s));
    }
    return s;
  }

  function createProgram(gl, vsSrc, fsSrc) {
    const p = gl.createProgram();
    gl.attachShader(p, compileShader(gl, gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(p, compileShader(gl, gl.FRAGMENT_SHADER, fsSrc));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error('Link error: ' + gl.getProgramInfoLog(p));
    }
    return p;
  }

  // Unit cube face data: 6 faces * 2 triangles * 3 verts = 36 verts
  // Format per vertex: px,py,pz, nx,ny,nz, u,v
  function createUnitCubeVertices() {
    const faces = [
      // +Z Front
      { n: [0, 0, 1], v: [[-0.5,-0.5,0.5], [0.5,-0.5,0.5], [0.5,0.5,0.5], [-0.5,0.5,0.5]] },
      // -Z Back
      { n: [0, 0, -1], v: [[0.5,-0.5,-0.5], [-0.5,-0.5,-0.5], [-0.5,0.5,-0.5], [0.5,0.5,-0.5]] },
      // +X Right
      { n: [1, 0, 0], v: [[0.5,-0.5,0.5], [0.5,-0.5,-0.5], [0.5,0.5,-0.5], [0.5,0.5,0.5]] },
      // -X Left
      { n: [-1, 0, 0], v: [[-0.5,-0.5,-0.5], [-0.5,-0.5,0.5], [-0.5,0.5,0.5], [-0.5,0.5,-0.5]] },
      // +Y Top
      { n: [0, 1, 0], v: [[-0.5,0.5,0.5], [0.5,0.5,0.5], [0.5,0.5,-0.5], [-0.5,0.5,-0.5]] },
      // -Y Bottom
      { n: [0, -1, 0], v: [[-0.5,-0.5,-0.5], [0.5,-0.5,-0.5], [0.5,-0.5,0.5], [-0.5,-0.5,0.5]] },
    ];
    const uvs = [[0, 1], [1, 1], [1, 0], [0, 0]];
    const idx = [0, 1, 2, 0, 2, 3];
    const arr = [];
    for (const f of faces) {
      for (const i of idx) {
        arr.push(
          f.v[i][0], f.v[i][1], f.v[i][2],
          f.n[0], f.n[1], f.n[2],
          uvs[i][0], uvs[i][1],
          1, 1, 1, 1
        );
      }
    }
    return new Float32Array(arr);
  }

  function appendBoxToBuffer(out, box) {
    const cx = (box.minX + box.maxX) * 0.5;
    const cy = (box.minY + box.maxY) * 0.5;
    const cz = (box.minZ + box.maxZ) * 0.5;
    const sx = box.maxX - box.minX;
    const sy = box.maxY - box.minY;
    const sz = box.maxZ - box.minZ;
    const col = box.color || [1, 1, 1, 1];
    const uvScale = box.uvScale !== undefined ? box.uvScale : 0.34;
    const stretchUV = !!box.stretchUV;

    const faces = [
      { n: [0, 0, 1], w: sx, h: sy, v: [[-0.5,-0.5,0.5], [0.5,-0.5,0.5], [0.5,0.5,0.5], [-0.5,0.5,0.5]] },
      { n: [0, 0, -1], w: sx, h: sy, v: [[0.5,-0.5,-0.5], [-0.5,-0.5,-0.5], [-0.5,0.5,-0.5], [0.5,0.5,-0.5]] },
      { n: [1, 0, 0], w: sz, h: sy, v: [[0.5,-0.5,0.5], [0.5,-0.5,-0.5], [0.5,0.5,-0.5], [0.5,0.5,0.5]] },
      { n: [-1, 0, 0], w: sz, h: sy, v: [[-0.5,-0.5,-0.5], [-0.5,-0.5,0.5], [-0.5,0.5,0.5], [-0.5,0.5,-0.5]] },
      { n: [0, 1, 0], w: sx, h: sz, v: [[-0.5,0.5,0.5], [0.5,0.5,0.5], [0.5,0.5,-0.5], [-0.5,0.5,-0.5]] },
      { n: [0, -1, 0], w: sx, h: sz, v: [[-0.5,-0.5,-0.5], [0.5,-0.5,-0.5], [0.5,-0.5,0.5], [-0.5,-0.5,0.5]] },
    ];
    const idx = [0, 1, 2, 0, 2, 3];

    for (const f of faces) {
      const uMax = stretchUV ? 1.0 : Math.max(0.5, f.w * uvScale);
      const vMax = stretchUV ? 1.0 : Math.max(0.5, f.h * uvScale);
      const uvs = [[0, vMax], [uMax, vMax], [uMax, 0], [0, 0]];
      for (const i of idx) {
        out.push(
          cx + f.v[i][0] * sx,
          cy + f.v[i][1] * sy,
          cz + f.v[i][2] * sz,
          f.n[0], f.n[1], f.n[2],
          uvs[i][0], uvs[i][1],
          col[0], col[1], col[2], col[3] !== undefined ? col[3] : 1
        );
      }
    }
  }

  function invertMat4(m) {
    const inv = new Float32Array(16);
    inv[0] = m[5]*m[10]*m[15] - m[5]*m[11]*m[14] - m[9]*m[6]*m[15] + m[9]*m[7]*m[14] + m[13]*m[6]*m[11] - m[13]*m[7]*m[10];
    inv[4] = -m[4]*m[10]*m[15] + m[4]*m[11]*m[14] + m[8]*m[6]*m[15] - m[8]*m[7]*m[14] - m[12]*m[6]*m[11] + m[12]*m[7]*m[10];
    inv[8] = m[4]*m[9]*m[15] - m[4]*m[11]*m[13] - m[8]*m[5]*m[15] + m[8]*m[7]*m[13] + m[12]*m[5]*m[11] - m[12]*m[7]*m[9];
    inv[12] = -m[4]*m[9]*m[14] + m[4]*m[10]*m[13] + m[8]*m[5]*m[14] - m[8]*m[6]*m[13] - m[12]*m[5]*m[10] + m[12]*m[6]*m[9];
    inv[1] = -m[1]*m[10]*m[15] + m[1]*m[11]*m[14] + m[9]*m[2]*m[15] - m[9]*m[3]*m[14] - m[13]*m[2]*m[11] + m[13]*m[3]*m[10];
    inv[5] = m[0]*m[10]*m[15] - m[0]*m[11]*m[14] - m[8]*m[2]*m[15] + m[8]*m[3]*m[14] + m[12]*m[2]*m[11] - m[12]*m[3]*m[10];
    inv[9] = -m[0]*m[9]*m[15] + m[0]*m[11]*m[13] + m[8]*m[1]*m[15] - m[8]*m[3]*m[13] - m[12]*m[1]*m[11] + m[12]*m[3]*m[9];
    inv[13] = m[0]*m[9]*m[14] - m[0]*m[10]*m[13] - m[8]*m[1]*m[14] + m[8]*m[2]*m[13] + m[12]*m[1]*m[10] - m[12]*m[2]*m[9];
    inv[2] = m[1]*m[6]*m[15] - m[1]*m[7]*m[14] - m[5]*m[2]*m[15] + m[5]*m[3]*m[14] + m[13]*m[2]*m[7] - m[13]*m[3]*m[6];
    inv[6] = -m[0]*m[6]*m[15] + m[0]*m[7]*m[14] + m[4]*m[2]*m[15] - m[4]*m[3]*m[14] - m[12]*m[2]*m[7] + m[12]*m[3]*m[6];
    inv[10] = m[0]*m[5]*m[15] - m[0]*m[7]*m[13] - m[4]*m[1]*m[15] + m[4]*m[3]*m[13] + m[12]*m[1]*m[7] - m[12]*m[3]*m[5];
    inv[14] = -m[0]*m[5]*m[14] + m[0]*m[6]*m[13] + m[4]*m[1]*m[14] - m[4]*m[2]*m[13] - m[12]*m[1]*m[6] + m[12]*m[2]*m[5];
    inv[3] = -m[1]*m[6]*m[11] + m[1]*m[7]*m[10] + m[5]*m[2]*m[11] - m[5]*m[3]*m[10] - m[9]*m[2]*m[7] + m[9]*m[3]*m[6];
    inv[7] = m[0]*m[6]*m[11] - m[0]*m[7]*m[10] - m[4]*m[2]*m[11] + m[4]*m[3]*m[10] + m[8]*m[2]*m[7] - m[8]*m[3]*m[6];
    inv[11] = -m[0]*m[5]*m[11] + m[0]*m[7]*m[9] + m[4]*m[1]*m[11] - m[4]*m[3]*m[9] - m[8]*m[1]*m[7] + m[8]*m[3]*m[5];
    inv[15] = m[0]*m[5]*m[10] - m[0]*m[6]*m[9] - m[4]*m[1]*m[10] + m[4]*m[2]*m[9] + m[8]*m[1]*m[6] - m[8]*m[2]*m[5];

    let det = m[0]*inv[0] + m[1]*inv[4] + m[2]*inv[8] + m[3]*inv[12];
    if (Math.abs(det) < 1e-10) return CSWeb.Math.Mat4.identity();
    det = 1.0 / det;
    for (let i = 0; i < 16; i++) inv[i] *= det;
    return inv;
  }

  class WebGLRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      const gl = canvas.getContext('webgl2', { antialias: true, alpha: false });
      if (!gl) {
        throw new Error('WebGL2 is required to run this game.');
      }
      this.gl = gl;
      this.textures = CSWeb.Textures.createTextureSet(gl);

      this.prog = createProgram(gl, VERT_SHADER, FRAG_SHADER);
      this.skyProg = createProgram(gl, SKY_VERT, SKY_FRAG);

      this.u = {
        proj: gl.getUniformLocation(this.prog, 'uProj'),
        view: gl.getUniformLocation(this.prog, 'uView'),
        model: gl.getUniformLocation(this.prog, 'uModel'),
        tex: gl.getUniformLocation(this.prog, 'uTex'),
        tint: gl.getUniformLocation(this.prog, 'uTint'),
        camPos: gl.getUniformLocation(this.prog, 'uCamPos'),
        sunDir: gl.getUniformLocation(this.prog, 'uSunDir'),
        fogColor: gl.getUniformLocation(this.prog, 'uFogColor'),
        fogStart: gl.getUniformLocation(this.prog, 'uFogStart'),
        fogEnd: gl.getUniformLocation(this.prog, 'uFogEnd'),
        unlit: gl.getUniformLocation(this.prog, 'uUnlit'),
        flashPos: gl.getUniformLocation(this.prog, 'uFlashPos'),
        flashColor: gl.getUniformLocation(this.prog, 'uFlashColor'),
        flashIntensity: gl.getUniformLocation(this.prog, 'uFlashIntensity'),
      };

      this.skyU = {
        invProjView: gl.getUniformLocation(this.skyProg, 'uInvProjView'),
        camPos: gl.getUniformLocation(this.skyProg, 'uCamPos'),
        sunDir: gl.getUniformLocation(this.skyProg, 'uSunDir'),
      };

      // Unit cube VAO
      this.cubeVAO = this._createVAO(createUnitCubeVertices());

      // Billboard quad VAO (facing +Z)
      const qVerts = new Float32Array([
        -0.5,-0.5,0,  0,0,1,  0,1,  1,1,1,1,
         0.5,-0.5,0,  0,0,1,  1,1,  1,1,1,1,
         0.5, 0.5,0,  0,0,1,  1,0,  1,1,1,1,
        -0.5,-0.5,0,  0,0,1,  0,1,  1,1,1,1,
         0.5, 0.5,0,  0,0,1,  1,0,  1,1,1,1,
        -0.5, 0.5,0,  0,0,1,  0,0,  1,1,1,1,
      ]);
      this.quadVAO = this._createVAO(qVerts);
      this.skyVAO = gl.createVertexArray();

      this.staticBatches = [];
      this.identityMat = CSWeb.Math.Mat4.identity();
      this.sunDir = CSWeb.Math.Vec3.normalize({ x: 0.55, y: 0.82, z: 0.42 });
      this.fogColor = [0.83, 0.75, 0.61];
    }

    _createVAO(floatData) {
      const gl = this.gl;
      const vao = gl.createVertexArray();
      const vbo = gl.createBuffer();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, floatData, gl.STATIC_DRAW);

      const stride = 12 * 4;
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 3 * 4);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 2, gl.FLOAT, false, stride, 6 * 4);
      gl.enableVertexAttribArray(3);
      gl.vertexAttribPointer(3, 4, gl.FLOAT, false, stride, 8 * 4);

      gl.bindVertexArray(null);
      return { vao, vbo, count: floatData.length / 12 };
    }

    buildStaticMap(blocks) {
      const gl = this.gl;
      for (const b of this.staticBatches) {
        gl.deleteVertexArray(b.mesh.vao);
        gl.deleteBuffer(b.mesh.vbo);
      }
      this.staticBatches = [];

      const byTex = {};
      for (const blk of blocks) {
        const key = blk.tex || 'sandstone';
        if (!byTex[key]) byTex[key] = [];
        appendBoxToBuffer(byTex[key], blk);
      }

      for (const [texKey, verts] of Object.entries(byTex)) {
        if (!verts.length) continue;
        const mesh = this._createVAO(new Float32Array(verts));
        this.staticBatches.push({
          tex: this.textures[texKey] || this.textures.sandstone,
          mesh,
        });
      }
    }

    resize() {
      const dpr = Math.min(root.devicePixelRatio || 1, 2);
      const w = Math.floor(this.canvas.clientWidth * dpr);
      const h = Math.floor(this.canvas.clientHeight * dpr);
      if (this.canvas.width !== w || this.canvas.height !== h) {
        this.canvas.width = w;
        this.canvas.height = h;
      }
      this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    }

    _drawCube(modelMat, tint, tex = this.textures.white, unlit = false) {
      const gl = this.gl;
      gl.uniformMatrix4fv(this.u.model, false, modelMat);
      gl.uniform4fv(this.u.tint, tint);
      gl.uniform1f(this.u.unlit, unlit ? 1.0 : 0.0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.drawArrays(gl.TRIANGLES, 0, this.cubeVAO.count);
    }

    render(scene) {
      this.resize();
      const gl = this.gl;
      const aspect = Math.max(0.1, this.canvas.width / Math.max(1, this.canvas.height));
      const fovRad = (scene.fovDeg * Math.PI) / 180;
      const proj = CSWeb.Math.Mat4.perspective(fovRad, aspect, 0.1, 240);

      const camPos = scene.camPos;
      const forward = CSWeb.Math.dirFromAngles(scene.camYaw, scene.camPitch);
      const target = {
        x: camPos.x + forward.x,
        y: camPos.y + forward.y,
        z: camPos.z + forward.z,
      };
      const view = CSWeb.Math.Mat4.lookAt(camPos, target, { x: 0, y: 1, z: 0 });
      const projView = CSWeb.Math.Mat4.multiply(proj, view);
      const invProjView = invertMat4(projView);

      gl.clearColor(0.5, 0.65, 0.82, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      // 1. Sky Dome
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.useProgram(this.skyProg);
      gl.bindVertexArray(this.skyVAO);
      gl.uniformMatrix4fv(this.skyU.invProjView, false, invProjView);
      gl.uniform3f(this.skyU.camPos, camPos.x, camPos.y, camPos.z);
      gl.uniform3f(this.skyU.sunDir, this.sunDir.x, this.sunDir.y, this.sunDir.z);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // 2. Main World Geometry
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.useProgram(this.prog);
      gl.uniformMatrix4fv(this.u.proj, false, proj);
      gl.uniformMatrix4fv(this.u.view, false, view);
      gl.uniform3f(this.u.camPos, camPos.x, camPos.y, camPos.z);
      gl.uniform3f(this.u.sunDir, this.sunDir.x, this.sunDir.y, this.sunDir.z);
      gl.uniform3fv(this.u.fogColor, this.fogColor);
      gl.uniform1f(this.u.fogStart, 42.0);
      gl.uniform1f(this.u.fogEnd, 130.0);
      gl.uniform1i(this.u.tex, 0);

      const fl = scene.flashLight || { pos: { x: 0, y: -50, z: 0 }, color: [1, 0.7, 0.3], intensity: 0 };
      gl.uniform3f(this.u.flashPos, fl.pos.x, fl.pos.y, fl.pos.z);
      gl.uniform3fv(this.u.flashColor, fl.color);
      gl.uniform1f(this.u.flashIntensity, fl.intensity);

      gl.activeTexture(gl.TEXTURE0);
      gl.uniformMatrix4fv(this.u.model, false, this.identityMat);
      gl.uniform4f(this.u.tint, 1, 1, 1, 1);
      gl.uniform1f(this.u.unlit, 0.0);

      for (const batch of this.staticBatches) {
        gl.bindTexture(gl.TEXTURE_2D, batch.tex);
        gl.bindVertexArray(batch.mesh.vao);
        gl.drawArrays(gl.TRIANGLES, 0, batch.mesh.count);
      }

      // Bind unit cube for dynamic entities
      gl.bindVertexArray(this.cubeVAO.vao);
      const trs = CSWeb.Math.Mat4.trs;

      // 3. Dropped Weapons & Planted C4
      for (const drop of scene.drops) {
        const bob = Math.sin(scene.time * 3.5 + drop.pos.x) * 0.04;
        const m = trs(drop.pos.x, drop.pos.y + 0.14 + bob, drop.pos.z, 0, scene.time * 1.4, 0, 0.52, 0.16, 0.14);
        const col = drop.weaponId === 'awp' ? [0.22, 0.36, 0.22, 1] : [0.25, 0.25, 0.28, 1];
        this._drawCube(m, col, this.textures.metal, false);
      }

      if (scene.bomb && (scene.bomb.planted || scene.bomb.dropped)) {
        const bp = scene.bomb.pos;
        const m = trs(bp.x, bp.y + 0.08, bp.z, 0, 0.35, 0, 0.32, 0.14, 0.24);
        this._drawCube(m, [0.36, 0.34, 0.28, 1], this.textures.metal, false);
        if (scene.bomb.planted) {
          const ledCol = scene.bomb.blinkOn ? [1.0, 0.12, 0.08, 1] : [0.28, 0.05, 0.05, 1];
          const led = trs(bp.x, bp.y + 0.16, bp.z, 0, 0.35, 0, 0.08, 0.04, 0.08);
          this._drawCube(led, ledCol, this.textures.white, scene.bomb.blinkOn);
        }
      }

      // 4. Characters (Bots + Dead Ragdolls)
      for (const actor of scene.actors) {
        if (actor.isLocal) continue;
        this._renderSoldier(actor, scene.time);
      }

      // 5. Grenades & Bullet Tracers & Debris
      for (const nade of scene.grenades) {
        const col =
          nade.type === 'he' ? [0.25, 0.34, 0.2, 1] :
          nade.type === 'flash' ? [0.75, 0.78, 0.82, 1] : [0.42, 0.48, 0.55, 1];
        const m = trs(nade.pos.x, nade.pos.y, nade.pos.z, nade.rot, nade.rot * 0.7, 0, 0.14, 0.18, 0.14);
        this._drawCube(m, col, this.textures.white, false);
      }

      for (const tr of scene.tracers) {
        const mid = CSWeb.Math.Vec3.lerp(tr.start, tr.end, 0.5);
        const dir = CSWeb.Math.Vec3.sub(tr.end, tr.start);
        const len = CSWeb.Math.Vec3.len(dir);
        if (len < 0.05) continue;
        const yaw = Math.atan2(dir.x, -dir.z);
        const pitch = Math.asin(CSWeb.Math.clamp(dir.y / len, -1, 1));
        const m = trs(mid.x, mid.y, mid.z, pitch, yaw, 0, 0.032, 0.032, len);
        this._drawCube(m, [tr.color[0], tr.color[1], tr.color[2], tr.alpha], this.textures.white, true);
      }

      for (const p of scene.particles) {
        const m = trs(p.pos.x, p.pos.y, p.pos.z, p.rx, p.ry, 0, p.size, p.size, p.size);
        this._drawCube(m, [p.color[0], p.color[1], p.color[2], p.alpha], this.textures.white, !!p.unlit);
      }

      // 6. Translucent Smoke Clouds (billboards)
      if (scene.smokes.length > 0) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        gl.bindVertexArray(this.quadVAO.vao);
        gl.bindTexture(gl.TEXTURE_2D, this.textures.smoke);
        gl.uniform1f(this.u.unlit, 0.0);

        for (const s of scene.smokes) {
          const puffs = s.puffs || [{ ox: 0, oy: 1.5, oz: 0, scale: 1.0 }];
          for (const puff of puffs) {
            const px = s.pos.x + puff.ox;
            const py = s.pos.y + puff.oy;
            const pz = s.pos.z + puff.oz;
            const yaw = Math.atan2(camPos.x - px, camPos.z - pz);
            const r = s.radius * puff.scale * 1.65;
            const m = trs(px, py, pz, 0, yaw, 0, r, r, 1);
            gl.uniformMatrix4fv(this.u.model, false, m);
            gl.uniform4f(this.u.tint, 0.85, 0.87, 0.90, s.alpha);
            gl.drawArrays(gl.TRIANGLES, 0, 6);
          }
        }
        gl.depthMask(true);
        gl.disable(gl.BLEND);
      }

      // 7. First-Person 3D Viewmodel (Depth-Cleared Camera-Space Pass)
      if (!scene.hideViewmodel && scene.viewmodel) {
        gl.clear(gl.DEPTH_BUFFER_BIT);
        const vmProj = CSWeb.Math.Mat4.perspective((58 * Math.PI) / 180, aspect, 0.03, 12);
        gl.uniformMatrix4fv(this.u.proj, false, vmProj);
        gl.uniformMatrix4fv(this.u.view, false, this.identityMat);
        gl.uniform3f(this.u.camPos, 0, 0, 0);
        gl.uniform1f(this.u.fogEnd, 0.0); // No distance fog on held gun
        gl.bindVertexArray(this.cubeVAO.vao);
        this._renderViewmodel(scene.viewmodel, scene.time);
      }
    }

    _renderSoldier(actor, time) {
      const trs = CSWeb.Math.Mat4.trs;
      const isCT = actor.team === 'CT';
      const uniformCol = isCT ? [0.22, 0.31, 0.44, 1] : [0.56, 0.46, 0.30, 1];
      const vestCol = isCT ? [0.16, 0.22, 0.32, 1] : [0.34, 0.31, 0.24, 1];
      const pantsCol = isCT ? [0.16, 0.20, 0.27, 1] : [0.32, 0.29, 0.25, 1];
      const skinCol = [0.78, 0.62, 0.50, 1];
      const headCol = isCT ? [0.20, 0.26, 0.35, 1] : [0.25, 0.22, 0.20, 1];

      const p = actor.pos;
      const yaw = actor.yaw;

      if (!actor.alive) {
        // Collapsed ragdoll pose on ground
        const deathT = Math.min(1, actor.deathAnim || 1);
        const fallPitch = deathT * (Math.PI * 0.48);
        const bodyM = trs(p.x, p.y + 0.18, p.z, fallPitch, yaw, 0.15, 0.48, 0.72, 0.28);
        this._drawCube(bodyM, uniformCol, this.textures.white, false);
        const fx = Math.sin(yaw) * 0.55;
        const fz = -Math.cos(yaw) * 0.55;
        const headM = trs(p.x + fx, p.y + 0.16, p.z + fz, fallPitch, yaw, 0, 0.26, 0.26, 0.26);
        this._drawCube(headM, headCol, this.textures.white, false);
        return;
      }

      const crouchScale = actor.crouching ? 0.72 : 1.0;
      const stride = actor.moveSpeed > 0.4 ? Math.sin(time * 11 + actor.id * 1.7) * 0.38 : 0;
      const legH = 0.72 * crouchScale;
      const torsoH = 0.62 * crouchScale;
      const torsoY = legH + torsoH * 0.5;
      const headY = legH + torsoH + 0.20;

      const sinY = Math.sin(yaw);
      const cosY = Math.cos(yaw);
      const rightX = cosY;
      const rightZ = sinY;

      // Legs (pivoted from hip joint so stride stays attached to waist)
      const legOff = 0.13;
      const hipY = p.y + legH;
      const lLegM = CSWeb.Math.Mat4.multiply(
        trs(p.x - rightX * legOff, hipY, p.z - rightZ * legOff, stride, yaw, 0, 1, 1, 1),
        trs(0, -legH * 0.5, 0, 0, 0, 0, 0.18, legH, 0.20)
      );
      const rLegM = CSWeb.Math.Mat4.multiply(
        trs(p.x + rightX * legOff, hipY, p.z + rightZ * legOff, -stride, yaw, 0, 1, 1, 1),
        trs(0, -legH * 0.5, 0, 0, 0, 0, 0.18, legH, 0.20)
      );
      this._drawCube(lLegM, pantsCol, this.textures.white, false);
      this._drawCube(rLegM, pantsCol, this.textures.white, false);

      // Torso & Tactical Vest
      const torsoM = trs(p.x, p.y + torsoY, p.z, 0, yaw, 0, 0.46, torsoH, 0.26);
      this._drawCube(torsoM, uniformCol, this.textures.white, false);
      const vestM = trs(p.x, p.y + torsoY + 0.03, p.z, 0, yaw, 0, 0.49, torsoH * 0.72, 0.29);
      this._drawCube(vestM, vestCol, this.textures.white, false);

      // C4 Backpack indicator on T bomb carrier
      if (actor.hasC4) {
        const bx = p.x - sinY * 0.19;
        const bz = p.z + cosY * 0.19;
        const packM = trs(bx, p.y + torsoY + 0.05, bz, 0, yaw, 0, 0.26, 0.34, 0.12);
        this._drawCube(packM, [0.68, 0.24, 0.14, 1], this.textures.white, false);
      }

      // Head + Helmet/Visor or Balaclava
      const headM = trs(p.x, p.y + headY, p.z, actor.pitch * 0.35, yaw, 0, 0.26, 0.28, 0.26);
      this._drawCube(headM, skinCol, this.textures.white, false);
      if (isCT) {
        const helmetM = trs(p.x, p.y + headY + 0.06, p.z, actor.pitch * 0.35, yaw, 0, 0.30, 0.21, 0.30);
        this._drawCube(helmetM, headCol, this.textures.white, false);
        // Visor
        const vx = p.x + sinY * 0.13;
        const vz = p.z - cosY * 0.13;
        const visorM = trs(vx, p.y + headY + 0.03, vz, 0, yaw, 0, 0.22, 0.09, 0.06);
        this._drawCube(visorM, [0.15, 0.35, 0.52, 1], this.textures.white, false);
      } else {
        // Balaclava / headband
        const maskM = trs(p.x, p.y + headY - 0.03, p.z, 0, yaw, 0, 0.275, 0.16, 0.275);
        this._drawCube(maskM, headCol, this.textures.white, false);
        const bandM = trs(p.x, p.y + headY + 0.08, p.z, 0, yaw, 0, 0.28, 0.06, 0.28);
        this._drawCube(bandM, [0.66, 0.26, 0.16, 1], this.textures.white, false);
      }

      // Arms + Held Weapon
      const gunX = p.x + rightX * 0.22 + sinY * 0.26;
      const gunZ = p.z + rightZ * 0.22 - cosY * 0.26;
      const gunY = p.y + torsoY + 0.14;
      const armM = trs(
        p.x + rightX * 0.26 + sinY * 0.12,
        gunY - 0.02,
        p.z + rightZ * 0.26 - cosY * 0.12,
        actor.pitch * 0.6, yaw, 0, 0.13, 0.13, 0.40
      );
      this._drawCube(armM, uniformCol, this.textures.white, false);

      const gunLen = actor.weaponId === 'awp' ? 0.92 : actor.weaponId === 'knife' ? 0.28 : 0.62;
      const gunM = trs(gunX, gunY, gunZ, actor.pitch * 0.8, yaw, 0, 0.09, 0.12, gunLen);
      this._drawCube(gunM, [0.18, 0.19, 0.21, 1], this.textures.white, false);

      // Muzzle Flash on Enemy Shot
      if (actor.muzzleFlash > 0) {
        const mx = gunX + sinY * (gunLen * 0.55);
        const mz = gunZ - cosY * (gunLen * 0.55);
        const mfM = trs(mx, gunY + 0.02, mz, 0, yaw, time * 14, 0.22, 0.22, 0.22);
        this._drawCube(mfM, [1.0, 0.82, 0.35, 1], this.textures.white, true);
      }
    }

    _renderViewmodel(vm, time) {
      const trs = CSWeb.Math.Mat4.trs;
      const isCT = vm.team === 'CT';
      const sleeveCol = isCT ? [0.18, 0.26, 0.38, 1] : [0.46, 0.38, 0.25, 1];
      const gloveCol = [0.14, 0.14, 0.16, 1];
      const gunMetal = [0.18, 0.19, 0.22, 1];
      const darkMetal = [0.10, 0.11, 0.13, 1];
      const woodCol = [0.45, 0.26, 0.14, 1];

      const bobX = Math.sin(vm.bobPhase) * 0.012 * vm.bobAmp;
      const bobY = Math.abs(Math.cos(vm.bobPhase)) * -0.014 * vm.bobAmp;
      const recoilZ = vm.recoilKick * 0.11;
      const recoilPitch = vm.recoilKick * 0.16;
      const reloadDrop = vm.reloadProgress > 0 ? Math.sin(vm.reloadProgress * Math.PI) * 0.18 : 0;
      const reloadRoll = vm.reloadProgress > 0 ? Math.sin(vm.reloadProgress * Math.PI) * 0.45 : 0;
      const inspectRot = vm.inspectProgress > 0 ? Math.sin(vm.inspectProgress * Math.PI) * 0.72 : 0;

      const bx = 0.24 + bobX + (vm.swayX || 0);
      const by = -0.22 + bobY - reloadDrop + (vm.swayY || 0);
      const bz = -0.44 + recoilZ;

      const place = (lx, ly, lz, sx, sy, sz, rx = 0, ry = 0, rz = 0) => {
        const base = trs(bx, by, bz, recoilPitch - reloadDrop * 1.4, inspectRot * 0.65, reloadRoll + inspectRot * 0.4, 1, 1, 1);
        const local = trs(lx, ly, lz, rx, ry, rz, sx, sy, sz);
        return CSWeb.Math.Mat4.multiply(base, local);
      };

      const style = vm.viewmodel || 'rifle_ak';

      // Right forearm & glove
      this._drawCube(place(0.06, -0.09, 0.22, 0.075, 0.075, 0.32, 0.15, -0.15, 0), sleeveCol, this.textures.white, false);
      this._drawCube(place(0.01, -0.04, 0.08, 0.068, 0.072, 0.09, 0, 0, 0), gloveCol, this.textures.white, false);

      if (style === 'rifle_ak') {
        // Receiver, wood handguard, curved mag, barrel, front sight
        this._drawCube(place(0, 0.02, -0.06, 0.055, 0.075, 0.32), darkMetal, this.textures.white, false);
        this._drawCube(place(0, 0.015, -0.28, 0.052, 0.062, 0.18), woodCol, this.textures.white, false);
        this._drawCube(place(0, 0.03, -0.48, 0.022, 0.022, 0.28), gunMetal, this.textures.white, false);
        this._drawCube(place(0, 0.058, -0.58, 0.012, 0.045, 0.02), gunMetal, this.textures.white, false);
        this._drawCube(place(0, -0.08, -0.11, 0.034, 0.16, 0.065, -0.24, 0, 0), [0.34, 0.22, 0.12, 1], this.textures.white, false);
        this._drawCube(place(0, -0.04, 0.04, 0.035, 0.09, 0.04, 0.28, 0, 0), woodCol, this.textures.white, false);
        // Support left hand
        this._drawCube(place(-0.07, -0.05, -0.22, 0.068, 0.065, 0.24, 0.15, 0.42, 0), sleeveCol, this.textures.white, false);
      } else if (style === 'rifle_m4') {
        this._drawCube(place(0, 0.02, -0.08, 0.054, 0.074, 0.34), darkMetal, this.textures.white, false);
        this._drawCube(place(0, 0.03, -0.34, 0.046, 0.046, 0.24), gunMetal, this.textures.white, false);
        // Suppressor
        this._drawCube(place(0, 0.03, -0.54, 0.038, 0.038, 0.22), [0.12, 0.13, 0.15, 1], this.textures.white, false);
        // Carry optic & straight mag
        this._drawCube(place(0, 0.075, -0.06, 0.032, 0.036, 0.14), darkMetal, this.textures.white, false);
        this._drawCube(place(0, -0.08, -0.10, 0.032, 0.14, 0.055, -0.10, 0, 0), gunMetal, this.textures.white, false);
        this._drawCube(place(-0.07, -0.05, -0.22, 0.068, 0.065, 0.24, 0.15, 0.42, 0), sleeveCol, this.textures.white, false);
      } else if (style === 'sniper_awp') {
        const awpGreen = [0.22, 0.35, 0.20, 1];
        this._drawCube(place(0, 0.01, -0.06, 0.056, 0.078, 0.40), awpGreen, this.textures.white, false);
        this._drawCube(place(0, 0.038, -0.46, 0.026, 0.026, 0.48), darkMetal, this.textures.white, false);
        // Scope tube + objective lens
        this._drawCube(place(0, 0.088, -0.10, 0.042, 0.042, 0.26), darkMetal, this.textures.white, false);
        this._drawCube(place(0, 0.088, -0.24, 0.054, 0.054, 0.06), gunMetal, this.textures.white, false);
        this._drawCube(place(0.035, 0.045, 0.02, 0.04, 0.016, 0.016), [0.7, 0.72, 0.75, 1], this.textures.white, false);
        this._drawCube(place(-0.07, -0.05, -0.22, 0.068, 0.065, 0.24, 0.15, 0.42, 0), sleeveCol, this.textures.white, false);
      } else if (style === 'smg_mp9' || style === 'smg_p90') {
        const bodyCol = style === 'smg_p90' ? [0.20, 0.22, 0.20, 1] : [0.26, 0.28, 0.30, 1];
        this._drawCube(place(0, 0.02, -0.06, 0.058, 0.082, 0.30), bodyCol, this.textures.white, false);
        this._drawCube(place(0, 0.03, -0.26, 0.028, 0.028, 0.14), darkMetal, this.textures.white, false);
        if (style === 'smg_p90') {
          this._drawCube(place(0, 0.068, -0.05, 0.048, 0.024, 0.22), [0.45, 0.42, 0.32, 0.9], this.textures.white, false);
        } else {
          this._drawCube(place(0, -0.08, 0.02, 0.03, 0.14, 0.045), darkMetal, this.textures.white, false);
        }
        this._drawCube(place(-0.06, -0.05, -0.16, 0.065, 0.065, 0.20, 0.15, 0.40, 0), sleeveCol, this.textures.white, false);
      } else if (style.startsWith('pistol_')) {
        const slideCol = style === 'pistol_deagle' ? [0.76, 0.78, 0.82, 1] : darkMetal;
        this._drawCube(place(0, 0.03, -0.06, 0.040, 0.046, 0.22), slideCol, this.textures.white, false);
        this._drawCube(place(0, -0.035, 0.02, 0.036, 0.095, 0.046, 0.22, 0, 0), [0.12, 0.12, 0.14, 1], this.textures.white, false);
        if (style === 'pistol_usps') {
          this._drawCube(place(0, 0.028, -0.24, 0.032, 0.032, 0.16), [0.14, 0.15, 0.17, 1], this.textures.white, false);
        }
      } else if (style === 'knife') {
        this._drawCube(place(-0.02, 0.01, -0.04, 0.026, 0.032, 0.12, 0.25, -0.2, 0.3), darkMetal, this.textures.white, false);
        this._drawCube(place(-0.04, 0.04, -0.18, 0.010, 0.042, 0.20, 0.25, -0.2, 0.3), [0.72, 0.76, 0.82, 1], this.textures.white, false);
      } else if (style.startsWith('nade_')) {
        const col =
          style === 'nade_he' ? [0.24, 0.36, 0.20, 1] :
          style === 'nade_flash' ? [0.78, 0.80, 0.84, 1] : [0.35, 0.45, 0.56, 1];
        this._drawCube(place(-0.02, 0.02, -0.06, 0.065, 0.088, 0.065, 0.1, 0.2, 0), col, this.textures.white, false);
        this._drawCube(place(-0.02, 0.075, -0.06, 0.028, 0.03, 0.028), darkMetal, this.textures.white, false);
      } else if (style === 'c4') {
        this._drawCube(place(-0.03, 0.01, -0.08, 0.14, 0.07, 0.10, -0.35, 0.1, 0), [0.42, 0.39, 0.31, 1], this.textures.white, false);
        const ledCol = Math.sin(time * 8) > 0 ? [1.0, 0.15, 0.1, 1] : [0.25, 0.04, 0.04, 1];
        this._drawCube(place(-0.03, 0.05, -0.08, 0.05, 0.015, 0.03, -0.35, 0.1, 0), ledCol, this.textures.white, true);
      }

      // First-person Muzzle Flash
      if (vm.muzzleFlash > 0) {
        const muzzleZ = style.startsWith('pistol_') ? -0.28 : style === 'sniper_awp' ? -0.74 : -0.66;
        const mScale = 0.09 + vm.muzzleFlash * 0.10;
        this._drawCube(
          place(0, 0.03, muzzleZ, mScale, mScale, mScale * 1.4, 0, 0, time * 25),
          [1.0, 0.84, 0.38, 1],
          this.textures.white,
          true
        );
      }
    }
  }

  CSWeb.Renderer = WebGLRenderer;
})(window);
