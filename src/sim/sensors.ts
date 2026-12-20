import {
  clamp,
  computeWaypointGuidance,
  degToRad,
  inverseDifferentialDrive,
  ROBOT_PARAMS,
} from './kinematics';
import type {
  ObstacleBox,
  RobotPose,
  SensorReading,
  WallFollowerConfig,
  WallFollowerPidState,
  Waypoint,
  WaypointAvoidanceState,
} from './types';

export const HCSR04_SPECS = {
  minRangeCm: 2,
  maxRangeCm: 250, // Display & practical arena cap (HC-SR04 supports up to 400cm)
  alertThresholdCm: 28,
} as const;

export interface SensorMount {
  id: 'left' | 'front' | 'right';
  label: string;
  localX: number; // forward offset from robot center (m)
  localY: number; // left(+)/right(-) offset from robot center (m)
  mountAngleDeg: number; // +45 deg = left diagonal, 0 = front, -45 = right diagonal
}

export const SENSOR_MOUNTS: readonly SensorMount[] = [
  { id: 'left', label: 'HC-SR04 Left (+45°)', localX: 0.072, localY: 0.056, mountAngleDeg: 45 },
  { id: 'front', label: 'HC-SR04 Front (0°)', localX: 0.098, localY: 0.0, mountAngleDeg: 0 },
  { id: 'right', label: 'HC-SR04 Right (-45°)', localX: 0.072, localY: -0.056, mountAngleDeg: -45 },
];

/**
 * Computes ray-AABB intersection distance t >= 0 along unit direction (dx, dy).
 */
function intersectRayAABB(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
): number | null {
  let tmin = -Infinity;
  let tmax = Infinity;

  if (Math.abs(dx) > 1e-8) {
    const tx1 = (minX - ox) / dx;
    const tx2 = (maxX - ox) / dx;
    tmin = Math.max(tmin, Math.min(tx1, tx2));
    tmax = Math.min(tmax, Math.max(tx1, tx2));
  } else if (ox < minX || ox > maxX) {
    return null;
  }

  if (Math.abs(dy) > 1e-8) {
    const ty1 = (minY - oy) / dy;
    const ty2 = (maxY - oy) / dy;
    tmin = Math.max(tmin, Math.min(ty1, ty2));
    tmax = Math.min(tmax, Math.max(ty1, ty2));
  } else if (oy < minY || oy > maxY) {
    return null;
  }

  if (tmax >= Math.max(0, tmin)) {
    return tmin >= 0 ? tmin : tmax;
  }
  return null;
}

/**
 * Raycasts all 3 HC-SR04 ultrasonic sensors against the arena walls and interior obstacles.
 */
export function computeUltrasonicSensors(
  pose: RobotPose,
  obstacles: ObstacleBox[],
  isFloating: boolean,
): { left: SensorReading; front: SensorReading; right: SensorReading } {
  const halfArena = ROBOT_PARAMS.arenaHalfSizeM;
  const maxRangeM = HCSR04_SPECS.maxRangeCm / 100;
  const cosT = Math.cos(pose.theta);
  const sinT = Math.sin(pose.theta);

  const readings = SENSOR_MOUNTS.map((mount): SensorReading => {
    // World sensor origin
    const ox = pose.x + mount.localX * cosT - mount.localY * sinT;
    const oy = pose.y + mount.localX * sinT + mount.localY * cosT;

    const rayTheta = pose.theta + degToRad(mount.mountAngleDeg);
    const dx = Math.cos(rayTheta);
    const dy = Math.sin(rayTheta);

    if (isFloating) {
      // In floating mode (bench test), no floor walls obstruct unless obstacle overlaps
      return {
        id: mount.id,
        label: mount.label,
        mountAngleDeg: mount.mountAngleDeg,
        distanceCm: HCSR04_SPECS.maxRangeCm,
        hitX: ox + dx * maxRangeM,
        hitY: oy + dy * maxRangeM,
        inAlert: false,
      };
    }

    let closestM = maxRangeM;

    // 1. Arena perimeter walls (-halfArena .. +halfArena)
    if (dx > 1e-8) closestM = Math.min(closestM, (halfArena - ox) / dx);
    else if (dx < -1e-8) closestM = Math.min(closestM, (-halfArena - ox) / dx);

    if (dy > 1e-8) closestM = Math.min(closestM, (halfArena - oy) / dy);
    else if (dy < -1e-8) closestM = Math.min(closestM, (-halfArena - oy) / dy);

    // 2. Obstacle boxes
    for (const box of obstacles) {
      const t = intersectRayAABB(
        ox,
        oy,
        dx,
        dy,
        box.x - box.width / 2,
        box.x + box.width / 2,
        box.y - box.depth / 2,
        box.y + box.depth / 2,
      );
      if (t !== null && t >= 0 && t < closestM) {
        closestM = t;
      }
    }

    const distCm = Math.round(clamp(closestM * 100, HCSR04_SPECS.minRangeCm, HCSR04_SPECS.maxRangeCm) * 10) / 10;
    const finalM = distCm / 100;

    return {
      id: mount.id,
      label: mount.label,
      mountAngleDeg: mount.mountAngleDeg,
      distanceCm: distCm,
      hitX: ox + dx * finalM,
      hitY: oy + dy * finalM,
      inAlert: distCm <= HCSR04_SPECS.alertThresholdCm,
    };
  });

  return {
    left: readings[0],
    front: readings[1],
    right: readings[2],
  };
}

export const DEFAULT_WALL_FOLLOWER_CONFIG: WallFollowerConfig = {
  side: 'right',
  wallSetpointCm: 34,
  frontThresholdCm: 38,
  kp: 0.022,
  ki: 0.004,
  kd: 0.009,
};

export function createInitialWallFollowerPidState(): WallFollowerPidState {
  return {
    integral: 0,
    prevError: 0,
    filteredDerivative: 0,
    prevSideDist: 250,
    cornerClearTimer: 0,
    frontAvoidActive: false,
  };
}

/**
 * Configurable Left/Right PID Wall Follower controller using the 3 HC-SR04 sensors.
 * - Uses anti-windup PID (Kp, Ki, Kd) with low-pass derivative filtering.
 * - Smooth convex-corner wrapping prevents clipping middle-arena obstacle corners.
 * - Right wall follow + front obstacle -> turns LEFT (pwmLeft < pwmRight)
 * - Left wall follow + front obstacle -> turns RIGHT (pwmLeft > pwmRight)
 */
export function computeWallFollowerPwm(
  sensors: { left: SensorReading; front: SensorReading; right: SensorReading },
  maxPwm: number,
  config: WallFollowerConfig = DEFAULT_WALL_FOLLOWER_CONFIG,
  pidState?: WallFollowerPidState,
  dt = 1 / 60,
): { pwmLeft: number; pwmRight: number; pidError: number; steer: number } {
  const f = sensors.front.distanceCm;
  const r = sensors.right.distanceCm;
  const l = sensors.left.distanceCm;
  const sideDist = config.side === 'right' ? r : l;
  const oppDist = config.side === 'right' ? l : r;
  const state = pidState ?? createInitialWallFollowerPidState();

  // Hysteresis prevents rapid oscillation right at the front threshold
  const exitThreshold = config.frontThresholdCm + 7;
  if (f <= config.frontThresholdCm) {
    state.frontAvoidActive = true;
  } else if (f >= exitThreshold) {
    state.frontAvoidActive = false;
  }

  const turnPwm = Math.round(maxPwm * 0.62);
  if (state.frontAvoidActive) {
    state.integral *= 0.8;
    state.filteredDerivative *= 0.5;
    state.prevSideDist = sideDist;

    // Very close obstacle -> firm in-place/tight pivot; moderate -> smooth forward arc away
    const veryClose = f <= config.frontThresholdCm * 0.65;
    const innerPwm = veryClose ? -Math.round(turnPwm * 0.65) : -Math.round(turnPwm * 0.22);
    const outerPwm = veryClose ? Math.round(turnPwm * 0.88) : Math.round(turnPwm * 0.94);

    if (config.side === 'right') {
      // Susur Kanan + obstacle depan -> belok KIRI
      return { pwmLeft: innerPwm, pwmRight: outerPwm, pidError: 0, steer: -1 };
    }
    // Susur Kiri + obstacle depan -> belok KANAN
    return { pwmLeft: outerPwm, pwmRight: innerPwm, pidError: 0, steer: 1 };
  }

  const rawErr = sideDist - config.wallSetpointCm;

  // Detect sudden wall drop-off when passing a convex middle-arena obstacle corner
  if (sideDist - state.prevSideDist > 16 && sideDist > config.wallSetpointCm + 14) {
    state.cornerClearTimer = 0.24;
  }
  if (state.cornerClearTimer > 0) {
    state.cornerClearTimer = Math.max(0, state.cornerClearTimer - dt);
  }
  state.prevSideDist = sideDist;

  // Convex-corner wrap: cap positive far-wall error & freeze integral in open space
  // so robot sweeps a smooth wide arc around middle obstacles instead of hooking into corners
  const isOpenCorner = sideDist > config.wallSetpointCm + 24;
  const effErr = isOpenCorner ? clamp(rawErr, -28, 15) : clamp(rawErr, -28, 22);

  const safeDt = Math.max(1e-3, Math.min(0.1, dt));
  const rawDeriv = isOpenCorner ? 0 : (effErr - state.prevError) / safeDt;
  const alphaD = safeDt / (0.08 + safeDt);
  state.filteredDerivative += alphaD * (rawDeriv - state.filteredDerivative);
  state.prevError = effErr;

  if (!isOpenCorner && state.cornerClearTimer <= 0) {
    state.integral = clamp(state.integral + effErr * safeDt, -25, 25);
  } else {
    state.integral *= 0.92;
  }

  let steer =
    config.kp * effErr +
    config.ki * state.integral +
    config.kd * state.filteredDerivative;

  if (state.cornerClearTimer > 0) {
    // Let chassis tail pass obstacle corner cleanly before turning inward
    steer = clamp(steer, -0.45, 0.16);
  } else if (isOpenCorner) {
    steer = clamp(steer, -0.45, 0.36);
  }

  // Side clearance guard: nudge away if chassis diagonal gets close to obstacle corner
  if (sideDist < 19) {
    steer = Math.min(steer, -0.42);
  }
  if (oppDist < 16) {
    steer = Math.max(steer, 0.32);
  }

  steer = clamp(steer, -0.62, 0.62);

  // Smooth adaptive cruising speed (slows gently in tight turns or near front obstacles)
  const turnSlow = clamp(1 - Math.abs(steer) * 0.42, 0.56, 1);
  const frontSlow = clamp((f - config.frontThresholdCm * 0.55) / 38, 0.58, 1);
  const base = Math.round(maxPwm * 0.68 * Math.min(turnSlow, frontSlow));

  if (config.side === 'right') {
    return {
      pwmLeft: Math.round(clamp(base * (1 + steer), -maxPwm, maxPwm)),
      pwmRight: Math.round(clamp(base * (1 - steer), -maxPwm, maxPwm)),
      pidError: rawErr,
      steer,
    };
  }

  return {
    pwmLeft: Math.round(clamp(base * (1 - steer), -maxPwm, maxPwm)),
    pwmRight: Math.round(clamp(base * (1 + steer), -maxPwm, maxPwm)),
    pidError: rawErr,
    steer,
  };
}

export function createInitialWaypointAvoidanceState(): WaypointAvoidanceState {
  return {
    active: false,
    avoidDir: 1,
    holdTimer: 0,
  };
}

/**
 * Combines encoder-odometry waypoint guidance with reactive 3x HC-SR04 obstacle avoidance.
 * Latches a detour direction when an obstacle blocks the forward path so the robot
 * glides smoothly around the obstacle instead of oscillating at corners.
 */
export function computeWaypointGuidanceWithAvoidance(
  odoPose: RobotPose,
  target: Waypoint,
  sensors: { left: SensorReading; front: SensorReading; right: SensorReading },
  maxPwm: number,
  avoidState?: WaypointAvoidanceState,
  dt = 1 / 60,
  arrivalRadiusM = 0.055,
): {
  arrived: boolean;
  distanceM: number;
  headingErrorRad: number;
  pwmLeft: number;
  pwmRight: number;
  avoiding: boolean;
} {
  const baseGuidance = computeWaypointGuidance(odoPose, target, maxPwm, arrivalRadiusM);
  if (baseGuidance.arrived) {
    if (avoidState) {
      avoidState.active = false;
      avoidState.holdTimer = 0;
    }
    return { ...baseGuidance, avoiding: false };
  }

  const state = avoidState ?? createInitialWaypointAvoidanceState();
  const safeDt = Math.max(1e-3, Math.min(0.1, dt));
  const f = sensors.front.distanceCm;
  const l = sensors.left.distanceCm;
  const r = sensors.right.distanceCm;

  // Ignore obstacles located well behind a very close waypoint
  const distCm = baseGuidance.distanceM * 100;
  const frontTriggerCm = Math.min(36, Math.max(18, distCm - 2));
  const sidePinchCm = Math.min(20, Math.max(14, distCm - 2));

  const frontBlocked = f <= frontTriggerCm;
  const leftPinched = l <= sidePinchCm && r > l + 3;
  const rightPinched = r <= sidePinchCm && l > r + 3;

  if (frontBlocked || leftPinched || rightPinched) {
    if (!state.active) {
      // Pick the clearer side; break ties toward waypoint heading direction
      if (Math.abs(l - r) > 8) {
        state.avoidDir = l > r ? 1 : -1;
      } else {
        state.avoidDir = baseGuidance.headingErrorRad >= 0 ? 1 : -1;
      }
      state.active = true;
    }
    state.holdTimer = 0.55;
  } else if (state.active) {
    const obsSideDist = state.avoidDir === 1 ? r : l;
    const goalTowardObs =
      (state.avoidDir === 1 && baseGuidance.headingErrorRad < degToRad(-12)) ||
      (state.avoidDir === -1 && baseGuidance.headingErrorRad > degToRad(12));

    // Keep holding tangent pass while obstacle flanks the robot and goal lies behind it
    if (obsSideDist < 34 && goalTowardObs) {
      state.holdTimer = Math.max(state.holdTimer, 0.28);
    } else {
      state.holdTimer = Math.max(0, state.holdTimer - safeDt);
    }

    if (state.holdTimer <= 0 && f > frontTriggerCm + 8 && obsSideDist > 34) {
      state.active = false;
    }
  }

  if (state.active) {
    const obsSideDist = state.avoidDir === 1 ? r : l;
    const maxSpeed = ((ROBOT_PARAMS.maxWheelRpm * 2 * Math.PI) / 60) * ROBOT_PARAMS.wheelRadiusM * (maxPwm / 255);

    let vCmd: number;
    let omegaCmd: number;

    if (f <= frontTriggerCm) {
      // Turn decisively away in latched direction while creeping slowly if not critically close
      const veryClose = f <= frontTriggerCm * 0.62;
      vCmd = veryClose ? 0 : maxSpeed * 0.22;
      omegaCmd = state.avoidDir * 3.6;
    } else {
      // Tangent glide around the obstacle edge before resuming waypoint heading
      const sideErr = clamp(obsSideDist - 28, -16, 16);
      // For avoidDir=+1 (obstacle on right): if too close (sideErr<0) turn left (+omega); if clearing turn right gently
      const tangentOmega =
        state.avoidDir === 1 ? clamp(-sideErr * 0.085, -1.6, 2.4) : clamp(sideErr * 0.085, -2.4, 1.6);
      const goalNudge = clamp(baseGuidance.headingErrorRad * 0.65, -0.9, 0.9);
      vCmd = maxSpeed * 0.62;
      omegaCmd = clamp(tangentOmega + goalNudge * 0.4, -3.2, 3.2);
    }

    const { pwmLeft, pwmRight } = inverseDifferentialDrive(vCmd, omegaCmd, maxPwm);
    return {
      arrived: false,
      distanceM: baseGuidance.distanceM,
      headingErrorRad: baseGuidance.headingErrorRad,
      pwmLeft,
      pwmRight,
      avoiding: true,
    };
  }

  // Soft side-clearance bias during normal waypoint cruise so corners aren't clipped
  let steerBias = 0;
  if (l < 26) steerBias -= (26 - l) * 2.2;
  if (r < 26) steerBias += (26 - r) * 2.2;
  if (steerBias !== 0) {
    return {
      ...baseGuidance,
      pwmLeft: Math.round(clamp(baseGuidance.pwmLeft - steerBias, -maxPwm, maxPwm)),
      pwmRight: Math.round(clamp(baseGuidance.pwmRight + steerBias, -maxPwm, maxPwm)),
      avoiding: false,
    };
  }

  return { ...baseGuidance, avoiding: false };
}

export const DEFAULT_ARENA_OBSTACLES: ObstacleBox[] = [
  { id: 'obs-1', label: 'North Corridor Block', x: 0.45, y: 0.55, width: 0.42, depth: 0.16, height: 0.18 },
  { id: 'obs-2', label: 'West Chicane Pillar', x: -0.62, y: 0.25, width: 0.22, depth: 0.52, height: 0.18 },
  { id: 'obs-3', label: 'South-East Wall', x: 0.58, y: -0.58, width: 0.5, depth: 0.18, height: 0.18 },
  { id: 'obs-4', label: 'South-West Crate', x: -0.48, y: -0.65, width: 0.24, depth: 0.24, height: 0.18 },
];
