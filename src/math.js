(function (root) {
  'use strict';

  const CSWeb = (root.CSWeb = root.CSWeb || {});

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function approach(current, target, maxDelta) {
    if (Math.abs(target - current) <= maxDelta) return target;
    return current + Math.sign(target - current) * maxDelta;
  }

  const Vec3 = {
    create(x = 0, y = 0, z = 0) {
      return { x, y, z };
    },
    clone(v) {
      return { x: v.x, y: v.y, z: v.z };
    },
    add(a, b) {
      return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
    },
    sub(a, b) {
      return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
    },
    scale(v, s) {
      return { x: v.x * s, y: v.y * s, z: v.z * s };
    },
    dot(a, b) {
      return a.x * b.x + a.y * b.y + a.z * b.z;
    },
    cross(a, b) {
      return {
        x: a.y * b.z - a.z * b.y,
        y: a.z * b.x - a.x * b.z,
        z: a.x * b.y - a.y * b.x,
      };
    },
    lenSq(v) {
      return v.x * v.x + v.y * v.y + v.z * v.z;
    },
    len(v) {
      return Math.hypot(v.x, v.y, v.z);
    },
    dist(a, b) {
      return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
    },
    distXZ(a, b) {
      return Math.hypot(a.x - b.x, a.z - b.z);
    },
    normalize(v) {
      const l = Math.hypot(v.x, v.y, v.z);
      if (l < 1e-8) return { x: 0, y: 0, z: 0 };
      return { x: v.x / l, y: v.y / l, z: v.z / l };
    },
    lerp(a, b, t) {
      return {
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        z: a.z + (b.z - a.z) * t,
      };
    },
  };

  /**
   * Column-major 4x4 matrix utilities for WebGL2.
   */
  const Mat4 = {
    identity() {
      const m = new Float32Array(16);
      m[0] = 1; m[5] = 1; m[10] = 1; m[15] = 1;
      return m;
    },
    perspective(fovRad, aspect, near, far) {
      const f = 1.0 / Math.tan(fovRad * 0.5);
      const nf = 1.0 / (near - far);
      const out = new Float32Array(16);
      out[0] = f / aspect;
      out[5] = f;
      out[10] = (far + near) * nf;
      out[11] = -1;
      out[14] = 2 * far * near * nf;
      return out;
    },
    multiply(a, b) {
      const out = new Float32Array(16);
      for (let col = 0; col < 4; col++) {
        const b0 = b[col * 4];
        const b1 = b[col * 4 + 1];
        const b2 = b[col * 4 + 2];
        const b3 = b[col * 4 + 3];
        out[col * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
        out[col * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
        out[col * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
        out[col * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
      }
      return out;
    },
    lookAt(eye, target, up) {
      const zx = eye.x - target.x;
      const zy = eye.y - target.y;
      const zz = eye.z - target.z;
      let len = Math.hypot(zx, zy, zz) || 1;
      const z0 = zx / len, z1 = zy / len, z2 = zz / len;

      let x0 = up.y * z2 - up.z * z1;
      let x1 = up.z * z0 - up.x * z2;
      let x2 = up.x * z1 - up.y * z0;
      len = Math.hypot(x0, x1, x2) || 1;
      x0 /= len; x1 /= len; x2 /= len;

      const y0 = z1 * x2 - z2 * x1;
      const y1 = z2 * x0 - z0 * x2;
      const y2 = z0 * x1 - z1 * x0;

      const out = new Float32Array(16);
      out[0] = x0; out[1] = y0; out[2] = z0; out[3] = 0;
      out[4] = x1; out[5] = y1; out[6] = z1; out[7] = 0;
      out[8] = x2; out[9] = y2; out[10] = z2; out[11] = 0;
      out[12] = -(x0 * eye.x + x1 * eye.y + x2 * eye.z);
      out[13] = -(y0 * eye.x + y1 * eye.y + y2 * eye.z);
      out[14] = -(z0 * eye.x + z1 * eye.y + z2 * eye.z);
      out[15] = 1;
      return out;
    },
    trs(tx, ty, tz, rx, ry, rz, sx, sy, sz) {
      const cx = Math.cos(rx), sxr = Math.sin(rx);
      const cy = Math.cos(ry), syr = Math.sin(ry);
      const cz = Math.cos(rz), szr = Math.sin(rz);

      // Rotation order: Y * X * Z
      const m00 = cy * cz + syr * sxr * szr;
      const m10 = cx * szr;
      const m20 = -syr * cz + cy * sxr * szr;

      const m01 = -cy * szr + syr * sxr * cz;
      const m11 = cx * cz;
      const m21 = syr * szr + cy * sxr * cz;

      const m02 = syr * cx;
      const m12 = -sxr;
      const m22 = cy * cx;

      const out = new Float32Array(16);
      out[0] = m00 * sx; out[1] = m10 * sx; out[2] = m20 * sx; out[3] = 0;
      out[4] = m01 * sy; out[5] = m11 * sy; out[6] = m21 * sy; out[7] = 0;
      out[8] = m02 * sz; out[9] = m12 * sz; out[10] = m22 * sz; out[11] = 0;
      out[12] = tx; out[13] = ty; out[14] = tz; out[15] = 1;
      return out;
    },
  };

  /**
   * Forward unit vector from yaw (radians, 0 = -Z) and pitch (radians).
   */
  function dirFromAngles(yaw, pitch) {
    const cp = Math.cos(pitch);
    return {
      x: Math.sin(yaw) * cp,
      y: Math.sin(pitch),
      z: -Math.cos(yaw) * cp,
    };
  }

  /**
   * Ray vs Axis-Aligned Bounding Box slab intersection.
   * Returns distance t >= 0 or null if no hit within maxDist.
   */
  function rayAABB(origin, dir, box, maxDist = Infinity) {
    let tmin = 0;
    let tmax = maxDist;
    let hitNormal = { x: 0, y: 1, z: 0 };

    const axes = ['x', 'y', 'z'];
    const mins = [box.minX, box.minY, box.minZ];
    const maxs = [box.maxX, box.maxY, box.maxZ];

    for (let i = 0; i < 3; i++) {
      const o = origin[axes[i]];
      const d = dir[axes[i]];
      const bMin = mins[i];
      const bMax = maxs[i];

      if (Math.abs(d) < 1e-8) {
        if (o < bMin || o > bMax) return null;
      } else {
        const inv = 1.0 / d;
        let t1 = (bMin - o) * inv;
        let t2 = (bMax - o) * inv;
        let sign = -1;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
          sign = 1;
        }
        if (t1 > tmin) {
          tmin = t1;
          hitNormal = {
            x: i === 0 ? sign : 0,
            y: i === 1 ? sign : 0,
            z: i === 2 ? sign : 0,
          };
        }
        if (t2 < tmax) tmax = t2;
        if (tmin > tmax) return null;
      }
    }

    if (tmin < 0 || tmin > maxDist) return null;
    return { t: tmin, normal: hitNormal };
  }

  /**
   * Ray vs Sphere intersection (used for smoke occlusion and head hitboxes).
   */
  function raySphere(origin, dir, center, radius, maxDist = Infinity) {
    const ocx = origin.x - center.x;
    const ocy = origin.y - center.y;
    const ocz = origin.z - center.z;
    const b = ocx * dir.x + ocy * dir.y + ocz * dir.z;
    const c = ocx * ocx + ocy * ocy + ocz * ocz - radius * radius;
    if (c > 0 && b > 0) return null;
    const disc = b * b - c;
    if (disc < 0) return null;
    let t = -b - Math.sqrt(disc);
    if (t < 0) t = 0;
    if (t > maxDist) return null;
    return { t };
  }

  /**
   * Check whether segment A->B intersects a sphere (smoke cloud check).
   */
  function segmentIntersectsSphere(a, b, center, radius) {
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const abz = b.z - a.z;
    const lenSq = abx * abx + aby * aby + abz * abz;
    if (lenSq < 1e-8) {
      return Vec3.dist(a, center) <= radius;
    }
    const t = clamp(
      ((center.x - a.x) * abx + (center.y - a.y) * aby + (center.z - a.z) * abz) / lenSq,
      0,
      1
    );
    const cx = a.x + abx * t;
    const cy = a.y + aby * t;
    const cz = a.z + abz * t;
    const dx = cx - center.x;
    const dy = cy - center.y;
    const dz = cz - center.z;
    return dx * dx + dy * dy + dz * dz <= radius * radius;
  }

  CSWeb.Math = {
    clamp,
    lerp,
    approach,
    Vec3,
    Mat4,
    dirFromAngles,
    rayAABB,
    raySphere,
    segmentIntersectsSphere,
  };
})(window);
