/**
 * Strict 2D Oriented Bounding Box (OBB) collision detection using the
 * Separating Axis Theorem (SAT) so rotated cars NEVER clip or ghost through
 * each other or solid city walls.
 */
export interface OBB2D {
  x: number;
  z: number;
  halfW: number;
  halfL: number;
  cos: number; // cos(yaw) where forward local -Z maps to (-sin, -cos)
  sin: number; // sin(yaw)
}

export interface SATResult {
  collided: boolean;
  nx: number;       // push direction from B toward A (normalized)
  nz: number;
  depth: number;    // minimum penetration depth in meters
}

export function makeOBB(x: number, z: number, halfW: number, halfL: number, yaw: number): OBB2D {
  return {
    x,
    z,
    halfW,
    halfL,
    cos: Math.cos(yaw),
    sin: Math.sin(yaw),
  };
}

function projectOBB(obb: OBB2D, ax: number, az: number): number {
  // Local X (right) = (cos, -sin), Local Z (rear) = (sin, cos)
  const rx = obb.cos;
  const rz = -obb.sin;
  const fx = obb.sin;
  const fz = obb.cos;
  return (
    Math.abs(ax * rx + az * rz) * obb.halfW +
    Math.abs(ax * fx + az * fz) * obb.halfL
  );
}

/**
 * Tests overlap between two OBBs using SAT across all 4 face normals.
 * Returns push normal pointing from B -> A and penetration depth.
 */
export function testOBBOverlap(a: OBB2D, b: OBB2D): SATResult {
  const dx = a.x - b.x;
  const dz = a.z - b.z;

  // Quick bounding circle rejection for high FPS
  const maxR = Math.hypot(a.halfW, a.halfL) + Math.hypot(b.halfW, b.halfL);
  if (dx * dx + dz * dz > maxR * maxR) {
    return { collided: false, nx: 0, nz: 0, depth: 0 };
  }

  const axes: Array<[number, number]> = [
    [a.cos, -a.sin], // A right
    [a.sin, a.cos],  // A rear
    [b.cos, -b.sin], // B right
    [b.sin, b.cos],  // B rear
  ];

  let minOverlap = Infinity;
  let bestNx = 0;
  let bestNz = 0;

  for (let i = 0; i < 4; i++) {
    const ax = axes[i][0];
    const az = axes[i][1];
    const dist = Math.abs(dx * ax + dz * az);
    const ra = projectOBB(a, ax, az);
    const rb = projectOBB(b, ax, az);
    const overlap = ra + rb - dist;
    if (overlap <= 0) {
      return { collided: false, nx: 0, nz: 0, depth: 0 };
    }
    if (overlap < minOverlap) {
      minOverlap = overlap;
      const sign = dx * ax + dz * az >= 0 ? 1 : -1;
      bestNx = ax * sign;
      bestNz = az * sign;
    }
  }

  return {
    collided: true,
    nx: bestNx,
    nz: bestNz,
    depth: minOverlap,
  };
}

/**
 * Tests overlap between an oriented car box (OBB) and an axis-aligned city building/block (AABB).
 */
export function testOBBvsAABB(
  car: OBB2D,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
): SATResult {
  const bx = (minX + maxX) * 0.5;
  const bz = (minZ + maxZ) * 0.5;
  const bHalfW = (maxX - minX) * 0.5;
  const bHalfL = (maxZ - minZ) * 0.5;
  return testOBBOverlap(car, {
    x: bx,
    z: bz,
    halfW: bHalfW,
    halfL: bHalfL,
    cos: 1,
    sin: 0,
  });
}
