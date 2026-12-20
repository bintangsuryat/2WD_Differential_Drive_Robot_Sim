import type { L298NState, ObstacleBox, RobotPose, Waypoint } from './types';

export const ROBOT_PARAMS = {
  wheelRadiusM: 0.0325, // 65mm yellow TT wheel diameter -> 32.5mm radius
  wheelBaseM: 0.148,    // 14.8cm track width between left and right wheel centers
  chassisRadiusM: 0.105, // ~21cm acrylic chassis diameter
  maxWheelRpm: 160,     // Standard TT gearmotor 6V-9V ~160 RPM unloaded/loaded sim
  pwmDeadzone: 18,      // Minimum PWM to overcome TT gearbox static friction
  ticksPerRev: 40,      // 20-slot optical encoder disc * 2 edges = 40 ticks/rev
  arenaHalfSizeM: 1.5,  // 3.0m x 3.0m arena (-1.5m to +1.5m)
  worldScale: 10,       // 1m = 10 Three.js scene units
} as const;

export const MAX_WHEEL_OMEGA_RAD_S = (ROBOT_PARAMS.maxWheelRpm * 2 * Math.PI) / 60;
export const MAX_WHEEL_SPEED_M_S = MAX_WHEEL_OMEGA_RAD_S * ROBOT_PARAMS.wheelRadiusM;

export function wrapAngle(rad: number): number {
  let a = (rad + Math.PI) % (2 * Math.PI);
  if (a < 0) a += 2 * Math.PI;
  return a - Math.PI;
}

export function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function radToDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

/**
 * Maps signed PWM (-255..255) to L298N hardware pin states (ENA, IN1, IN2, ENB, IN3, IN4).
 */
export function computeL298NState(leftSignedPwm: number, rightSignedPwm: number): L298NState {
  const l = Math.round(clamp(leftSignedPwm, -255, 255));
  const r = Math.round(clamp(rightSignedPwm, -255, 255));

  const in1 = l > 0;
  const in2 = l < 0;
  const in3 = r > 0;
  const in4 = r < 0;

  return {
    enaPwm: Math.abs(l),
    enbPwm: Math.abs(r),
    in1,
    in2,
    in3,
    in4,
    leftSignedPwm: l,
    rightSignedPwm: r,
  };
}

/**
 * Converts a signed PWM (-255..255) to wheel angular velocity (rad/s) with deadzone.
 */
export function pwmToWheelOmega(signedPwm: number, maxRpm = ROBOT_PARAMS.maxWheelRpm): number {
  const absPwm = Math.abs(signedPwm);
  if (absPwm < ROBOT_PARAMS.pwmDeadzone) return 0;
  const effective = (absPwm - ROBOT_PARAMS.pwmDeadzone) / (255 - ROBOT_PARAMS.pwmDeadzone);
  const maxOmega = (maxRpm * 2 * Math.PI) / 60;
  return Math.sign(signedPwm) * clamp(effective, 0, 1) * maxOmega;
}

/**
 * Inverse mapping: converts desired wheel linear speed (m/s) to signed PWM (-255..255).
 */
export function wheelSpeedToPwm(speedMS: number, maxRpm = ROBOT_PARAMS.maxWheelRpm): number {
  const maxOmega = (maxRpm * 2 * Math.PI) / 60;
  const maxSpeed = maxOmega * ROBOT_PARAMS.wheelRadiusM;
  if (Math.abs(speedMS) < 0.002) return 0;
  const ratio = clamp(Math.abs(speedMS) / maxSpeed, 0, 1);
  const pwm = ROBOT_PARAMS.pwmDeadzone + ratio * (255 - ROBOT_PARAMS.pwmDeadzone);
  return Math.sign(speedMS) * Math.round(clamp(pwm, 0, 255));
}

/**
 * Inverse differential drive kinematics:
 * Given desired linear velocity v (m/s) and angular velocity omega (rad/s),
 * compute left & right wheel linear speeds and L298N signed PWM commands.
 */
export function inverseDifferentialDrive(
  vTarget: number,
  omegaTarget: number,
  maxPwmLimit = 255,
  maxRpm = ROBOT_PARAMS.maxWheelRpm,
): { vLeft: number; vRight: number; pwmLeft: number; pwmRight: number } {
  const halfL = ROBOT_PARAMS.wheelBaseM / 2;
  let vLeft = vTarget - omegaTarget * halfL;
  let vRight = vTarget + omegaTarget * halfL;

  const maxSpeed = ((maxRpm * 2 * Math.PI) / 60) * ROBOT_PARAMS.wheelRadiusM * (maxPwmLimit / 255);
  const peak = Math.max(Math.abs(vLeft), Math.abs(vRight));
  if (peak > maxSpeed && peak > 1e-6) {
    const scale = maxSpeed / peak;
    vLeft *= scale;
    vRight *= scale;
  }

  return {
    vLeft,
    vRight,
    pwmLeft: clamp(wheelSpeedToPwm(vLeft, maxRpm), -maxPwmLimit, maxPwmLimit),
    pwmRight: clamp(wheelSpeedToPwm(vRight, maxRpm), -maxPwmLimit, maxPwmLimit),
  };
}

/**
 * Forward differential drive kinematics:
 * Computes robot chassis linear (v) and angular (omega) velocities from wheel angular speeds.
 */
export function forwardDifferentialDrive(omegaLeft: number, omegaRight: number): {
  vLeft: number;
  vRight: number;
  vLinear: number;
  omega: number;
} {
  const vLeft = omegaLeft * ROBOT_PARAMS.wheelRadiusM;
  const vRight = omegaRight * ROBOT_PARAMS.wheelRadiusM;
  const vLinear = (vRight + vLeft) / 2;
  const omega = (vRight - vLeft) / ROBOT_PARAMS.wheelBaseM;
  return { vLeft, vRight, vLinear, omega };
}

/**
 * Integrates robot pose using midpoint Runge-Kutta (RK2) differential drive equations.
 */
export function integratePose(
  pose: RobotPose,
  vLinear: number,
  omega: number,
  dt: number,
): RobotPose {
  const thetaMid = pose.theta + 0.5 * omega * dt;
  return {
    x: pose.x + vLinear * Math.cos(thetaMid) * dt,
    y: pose.y + vLinear * Math.sin(thetaMid) * dt,
    theta: wrapAngle(pose.theta + omega * dt),
  };
}

/**
 * Integrates dead-reckoning odometry strictly from discrete encoder tick deltas.
 */
export function integrateOdometryFromTicks(
  odo: RobotPose,
  deltaTicksLeft: number,
  deltaTicksRight: number,
): RobotPose {
  if (deltaTicksLeft === 0 && deltaTicksRight === 0) return odo;
  const metersPerTick = (2 * Math.PI * ROBOT_PARAMS.wheelRadiusM) / ROBOT_PARAMS.ticksPerRev;
  const dsL = deltaTicksLeft * metersPerTick;
  const dsR = deltaTicksRight * metersPerTick;
  const ds = (dsR + dsL) / 2;
  const dTheta = (dsR - dsL) / ROBOT_PARAMS.wheelBaseM;
  const thetaMid = odo.theta + 0.5 * dTheta;

  return {
    x: odo.x + ds * Math.cos(thetaMid),
    y: odo.y + ds * Math.sin(thetaMid),
    theta: wrapAngle(odo.theta + dTheta),
  };
}

/**
 * Joystick (x: turn right/left -1..1, y: forward/backward -1..1) -> PWM commands.
 * Note: joystickX > 0 turns right (clockwise -> negative omega -> left wheel faster).
 */
export function joystickToPwm(
  joyX: number,
  joyY: number,
  maxPwm: number,
  turnGain = 0.85,
): { pwmLeft: number; pwmRight: number } {
  const dead = 0.05;
  const x = Math.abs(joyX) < dead ? 0 : clamp(joyX, -1, 1);
  const y = Math.abs(joyY) < dead ? 0 : clamp(joyY, -1, 1);

  if (x === 0 && y === 0) return { pwmLeft: 0, pwmRight: 0 };

  const rawLeft = y + x * turnGain;
  const rawRight = y - x * turnGain;
  const maxMag = Math.max(1, Math.abs(rawLeft), Math.abs(rawRight));

  const pwmLeft = Math.round((rawLeft / maxMag) * maxPwm);
  const pwmRight = Math.round((rawRight / maxMag) * maxPwm);
  return { pwmLeft, pwmRight };
}

/**
 * Speed + Target Angle (theta) proportional heading controller.
 */
export function computeThetaControl(
  currentThetaRad: number,
  targetThetaRad: number,
  speedFraction: number, // -1..1
  maxPwm: number,
): { pwmLeft: number; pwmRight: number } {
  const err = wrapAngle(targetThetaRad - currentThetaRad);
  const maxSpeed = MAX_WHEEL_SPEED_M_S * (maxPwm / 255);
  const vTarget = clamp(speedFraction, -1, 1) * maxSpeed;
  // Proportional yaw rate with smooth saturation
  const kp = 3.2;
  const omegaTarget = clamp(kp * err, -4.5, 4.5);
  const { pwmLeft, pwmRight } = inverseDifferentialDrive(vTarget, omegaTarget, maxPwm);
  return { pwmLeft, pwmRight };
}

/**
 * Waypoint guidance using encoder odometry pose (x, y, theta).
 */
export function computeWaypointGuidance(
  odoPose: RobotPose,
  target: Waypoint,
  maxPwm: number,
  arrivalRadiusM = 0.055,
): {
  arrived: boolean;
  distanceM: number;
  headingErrorRad: number;
  pwmLeft: number;
  pwmRight: number;
} {
  const dx = target.x - odoPose.x;
  const dy = target.y - odoPose.y;
  const distanceM = Math.hypot(dx, dy);

  if (distanceM <= arrivalRadiusM) {
    return {
      arrived: true,
      distanceM,
      headingErrorRad: 0,
      pwmLeft: 0,
      pwmRight: 0,
    };
  }

  const desiredTheta = Math.atan2(dy, dx);
  const headingErrorRad = wrapAngle(desiredTheta - odoPose.theta);
  const maxSpeed = MAX_WHEEL_SPEED_M_S * (maxPwm / 255);

  // Slow linear speed smoothly when turning sharply or approaching waypoint
  const alignmentFactor = Math.max(0, Math.cos(headingErrorRad));
  const turnOnlyThreshold = degToRad(42);
  let vTarget = 0;
  if (Math.abs(headingErrorRad) < turnOnlyThreshold) {
    const distScale = clamp(distanceM / 0.25, 0.35, 1.0);
    vTarget = maxSpeed * alignmentFactor * distScale * 0.85;
  }

  const kpOmega = 3.8;
  const omegaTarget = clamp(kpOmega * headingErrorRad, -4.8, 4.8);
  const { pwmLeft, pwmRight } = inverseDifferentialDrive(vTarget, omegaTarget, maxPwm);

  return {
    arrived: false,
    distanceM,
    headingErrorRad,
    pwmLeft,
    pwmRight,
  };
}

/**
 * Resolves 2D circle-vs-arena-boundary and circle-vs-obstacle-box collisions on ground mode.
 */
export function resolveArenaCollisions(
  pose: RobotPose,
  obstacles: ObstacleBox[],
): RobotPose {
  const r = ROBOT_PARAMS.chassisRadiusM;
  const limit = ROBOT_PARAMS.arenaHalfSizeM - r - 0.02;

  let x = clamp(pose.x, -limit, limit);
  let y = clamp(pose.y, -limit, limit);

  for (const box of obstacles) {
    const halfW = box.width / 2;
    const halfD = box.depth / 2;
    const closestX = clamp(x, box.x - halfW, box.x + halfW);
    const closestY = clamp(y, box.y - halfD, box.y + halfD);
    const dx = x - closestX;
    const dy = y - closestY;
    const distSq = dx * dx + dy * dy;

    if (distSq < r * r) {
      const dist = Math.sqrt(distSq);
      if (dist > 1e-6) {
        const push = r - dist;
        x += (dx / dist) * push;
        y += (dy / dist) * push;
      } else {
        // Inside box center fallback: push out along nearest axis
        const penX = halfW + r - Math.abs(x - box.x);
        const penY = halfD + r - Math.abs(y - box.y);
        if (penX < penY) {
          x += x >= box.x ? penX : -penX;
        } else {
          y += y >= box.y ? penY : -penY;
        }
      }
    }
  }

  return {
    x: clamp(x, -limit, limit),
    y: clamp(y, -limit, limit),
    theta: pose.theta,
  };
}

/**
 * Advances robot pose and wheel encoder angles while respecting wall/obstacle collisions.
 * When a wall blocks forward translation, wheel encoder displacement matches the actual
 * collision-constrained motion so dead-reckoning odometry never penetrates walls.
 */
export function computeCollisionConstrainedStep(
  prevPose: RobotPose,
  prevOdoPose: RobotPose,
  omegaLeft: number,
  omegaRight: number,
  wheelAngleLeft: number,
  wheelAngleRight: number,
  prevTicksLeft: number,
  prevTicksRight: number,
  obstacles: ObstacleBox[],
  dt: number,
): {
  pose: RobotPose;
  odometryPose: RobotPose;
  wheelAngleLeft: number;
  wheelAngleRight: number;
  ticksLeft: number;
  ticksRight: number;
} {
  const fk = forwardDifferentialDrive(omegaLeft, omegaRight);
  const unconstrained = integratePose(prevPose, fk.vLinear, fk.omega, dt);
  const resolved = resolveArenaCollisions(unconstrained, obstacles);

  const collisionOccurred =
    Math.hypot(resolved.x - unconstrained.x, resolved.y - unconstrained.y) > 1e-6;

  let dPhiLeft = omegaLeft * dt;
  let dPhiRight = omegaRight * dt;

  if (collisionOccurred) {
    // Project actual physical displacement onto robot forward axis
    const dx = resolved.x - prevPose.x;
    const dy = resolved.y - prevPose.y;
    const thetaMid = prevPose.theta + 0.5 * wrapAngle(resolved.theta - prevPose.theta);
    const actualDs = dx * Math.cos(thetaMid) + dy * Math.sin(thetaMid);
    const actualDTheta = wrapAngle(resolved.theta - prevPose.theta);

    const halfL = ROBOT_PARAMS.wheelBaseM / 2;
    dPhiLeft = (actualDs - halfL * actualDTheta) / ROBOT_PARAMS.wheelRadiusM;
    dPhiRight = (actualDs + halfL * actualDTheta) / ROBOT_PARAMS.wheelRadiusM;
  }

  const nextWheelAngleLeft = wheelAngleLeft + dPhiLeft;
  const nextWheelAngleRight = wheelAngleRight + dPhiRight;
  const ticksLeft = Math.round((nextWheelAngleLeft / (2 * Math.PI)) * ROBOT_PARAMS.ticksPerRev);
  const ticksRight = Math.round((nextWheelAngleRight / (2 * Math.PI)) * ROBOT_PARAMS.ticksPerRev);

  const dTicksL = ticksLeft - prevTicksLeft;
  const dTicksR = ticksRight - prevTicksRight;
  const rawOdo = integrateOdometryFromTicks(prevOdoPose, dTicksL, dTicksR);
  // Always keep odometry bounded within physical arena walls and obstacles
  const odometryPose = resolveArenaCollisions(rawOdo, obstacles);

  return {
    pose: resolved,
    odometryPose,
    wheelAngleLeft: nextWheelAngleLeft,
    wheelAngleRight: nextWheelAngleRight,
    ticksLeft,
    ticksRight,
  };
}

