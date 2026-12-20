import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCollisionConstrainedStep,
  computeL298NState,
  computeThetaControl,
  computeWaypointGuidance,
  forwardDifferentialDrive,
  integrateOdometryFromTicks,
  integratePose,
  inverseDifferentialDrive,
  joystickToPwm,
  pwmToWheelOmega,
  ROBOT_PARAMS,
  wrapAngle,
} from './kinematics';
import {
  computeUltrasonicSensors,
  computeWallFollowerPwm,
  computeWaypointGuidanceWithAvoidance,
  createInitialWallFollowerPidState,
  createInitialWaypointAvoidanceState,
  DEFAULT_ARENA_OBSTACLES,
  DEFAULT_WALL_FOLLOWER_CONFIG,
} from './sensors';

test('forward kinematics produces straight motion when left and right wheel speeds match', () => {
  const omega = 6.0;
  const res = forwardDifferentialDrive(omega, omega);
  assert.ok(Math.abs(res.omega) < 1e-9);
  assert.ok(Math.abs(res.vLinear - omega * ROBOT_PARAMS.wheelRadiusM) < 1e-9);
});

test('forward kinematics produces pure in-place CCW rotation when wheels spin oppositely', () => {
  const omega = 5.0;
  const res = forwardDifferentialDrive(-omega, omega);
  assert.ok(Math.abs(res.vLinear) < 1e-9);
  const expectedOmega = (2 * omega * ROBOT_PARAMS.wheelRadiusM) / ROBOT_PARAMS.wheelBaseM;
  assert.ok(Math.abs(res.omega - expectedOmega) < 1e-9);
});

test('L298N state sets IN1/IN2 and IN3/IN4 direction pins accurately', () => {
  const state = computeL298NState(180, -140);
  assert.equal(state.enaPwm, 180);
  assert.equal(state.in1, true);
  assert.equal(state.in2, false);
  assert.equal(state.enbPwm, 140);
  assert.equal(state.in3, false);
  assert.equal(state.in4, true);
});

test('deadzone prevents wheel motion for tiny PWM values', () => {
  assert.equal(pwmToWheelOmega(10), 0);
  assert.equal(pwmToWheelOmega(-10), 0);
  assert.ok(pwmToWheelOmega(200) > 0);
  assert.ok(pwmToWheelOmega(-200) < 0);
});

test('encoder tick odometry accurately tracks straight travel distance', () => {
  const odo0 = { x: 0, y: 0, theta: 0 };
  const oneRevMeters = 2 * Math.PI * ROBOT_PARAMS.wheelRadiusM;
  const odo1 = integrateOdometryFromTicks(odo0, ROBOT_PARAMS.ticksPerRev, ROBOT_PARAMS.ticksPerRev);
  assert.ok(Math.abs(odo1.x - oneRevMeters) < 1e-6);
  assert.ok(Math.abs(odo1.y) < 1e-6);
  assert.ok(Math.abs(odo1.theta) < 1e-6);
});

test('joystick forward & right steer produces higher left PWM than right PWM', () => {
  const { pwmLeft, pwmRight } = joystickToPwm(0.6, 0.8, 220);
  assert.ok(pwmLeft > pwmRight);
  assert.ok(pwmLeft <= 220 && pwmRight >= -220);
});

test('theta controller commands positive angular turn when target theta is +45 deg from 0', () => {
  const { pwmLeft, pwmRight } = computeThetaControl(0, Math.PI / 4, 0, 220);
  assert.ok(pwmRight > pwmLeft);
});

test('waypoint guidance converges toward waypoint and marks arrived inside radius', () => {
  let pose = { x: 0, y: 0, theta: 0 };
  const wp = { id: 'wp-1', x: 0.4, y: 0.25, reached: false };
  let arrived = false;

  for (let i = 0; i < 400; i++) {
    const cmd = computeWaypointGuidance(pose, wp, 220);
    if (cmd.arrived) {
      arrived = true;
      break;
    }
    const wL = pwmToWheelOmega(cmd.pwmLeft);
    const wR = pwmToWheelOmega(cmd.pwmRight);
    const fk = forwardDifferentialDrive(wL, wR);
    pose = integratePose(pose, fk.vLinear, fk.omega, 0.02);
  }

  assert.equal(arrived, true);
  assert.ok(Math.hypot(wp.x - pose.x, wp.y - pose.y) <= 0.06);
});

test('inverse kinematics respects max PWM speed budget', () => {
  const res = inverseDifferentialDrive(0.8, 3.0, 200);
  assert.ok(Math.abs(res.pwmLeft) <= 200);
  assert.ok(Math.abs(res.pwmRight) <= 200);
});

test('HC-SR04 sensors detect front obstacle and arena walls accurately', () => {
  const sensors = computeUltrasonicSensors({ x: 0, y: 0, theta: 0 }, DEFAULT_ARENA_OBSTACLES, false);
  // Front wall is at +1.5m, sensor origin is ~0.098m -> ~140.2cm
  assert.ok(sensors.front.distanceCm > 135 && sensors.front.distanceCm < 145);
  assert.ok(sensors.left.distanceCm > 10 && sensors.left.distanceCm < 250);
  assert.ok(sensors.right.distanceCm > 10 && sensors.right.distanceCm < 250);
  assert.equal(wrapAngle(Math.PI * 1.5), -Math.PI / 2);
});

test('odometry stops at arena wall and never penetrates through when robot collides', () => {
  const limit = ROBOT_PARAMS.arenaHalfSizeM - ROBOT_PARAMS.chassisRadiusM - 0.02;
  let pose = { x: limit - 0.01, y: 0, theta: 0 };
  let odo = { ...pose };
  let wL = 0;
  let wR = 0;
  let tL = 0;
  let tR = 0;

  for (let i = 0; i < 60; i++) {
    const step = computeCollisionConstrainedStep(pose, odo, 10, 10, wL, wR, tL, tR, [], 0.02);
    pose = step.pose;
    odo = step.odometryPose;
    wL = step.wheelAngleLeft;
    wR = step.wheelAngleRight;
    tL = step.ticksLeft;
    tR = step.ticksRight;
  }

  assert.ok(pose.x <= limit + 1e-6);
  assert.ok(odo.x <= limit + 1e-6);
});

test('odometry never exits arena bounds during repeated angled wall collisions with turning', () => {
  const limit = ROBOT_PARAMS.arenaHalfSizeM - ROBOT_PARAMS.chassisRadiusM - 0.02;
  let pose = { x: limit - 0.05, y: 0.2, theta: 0.35 };
  let odo = { x: limit - 0.01, y: 0.2, theta: 0.0 };
  let wL = 0;
  let wR = 0;
  let tL = 0;
  let tR = 0;

  for (let i = 0; i < 300; i++) {
    const step = computeCollisionConstrainedStep(pose, odo, 11, 7, wL, wR, tL, tR, [], 0.02);
    pose = step.pose;
    odo = step.odometryPose;
    wL = step.wheelAngleLeft;
    wR = step.wheelAngleRight;
    tL = step.ticksLeft;
    tR = step.ticksRight;
    assert.ok(Math.abs(pose.x) <= limit + 1e-6 && Math.abs(pose.y) <= limit + 1e-6);
    assert.ok(Math.abs(odo.x) <= limit + 1e-6 && Math.abs(odo.y) <= limit + 1e-6);
  }
});

test('wall follower turns left on front obstacle when following right wall, and turns right when following left wall', () => {
  const makeSensors = (frontCm: number, leftCm: number, rightCm: number) => ({
    left: { id: 'left' as const, label: 'L', mountAngleDeg: 45, distanceCm: leftCm, hitX: null, hitY: null, inAlert: leftCm < 28 },
    front: { id: 'front' as const, label: 'F', mountAngleDeg: 0, distanceCm: frontCm, hitX: null, hitY: null, inAlert: frontCm < 28 },
    right: { id: 'right' as const, label: 'R', mountAngleDeg: -45, distanceCm: rightCm, hitX: null, hitY: null, inAlert: rightCm < 28 },
  });

  const frontBlocked = makeSensors(22, 120, 30);

  const rightFollowTurn = computeWallFollowerPwm(frontBlocked, 200, {
    ...DEFAULT_WALL_FOLLOWER_CONFIG,
    side: 'right',
    wallSetpointCm: 30,
    frontThresholdCm: 35,
  });
  assert.ok(rightFollowTurn.pwmLeft < rightFollowTurn.pwmRight); // Turns LEFT

  const leftFollowTurn = computeWallFollowerPwm(frontBlocked, 200, {
    ...DEFAULT_WALL_FOLLOWER_CONFIG,
    side: 'left',
    wallSetpointCm: 30,
    frontThresholdCm: 35,
  });
  assert.ok(leftFollowTurn.pwmLeft > leftFollowTurn.pwmRight); // Turns RIGHT
});

test('PID wall follower smoothly wraps around middle-arena obstacle without stalling or leaving arena', () => {
  const limit = ROBOT_PARAMS.arenaHalfSizeM - ROBOT_PARAMS.chassisRadiusM - 0.02;
  let pose = { x: 0.25, y: 0.22, theta: 0.0 };
  let odo = { ...pose };
  let wL = 0;
  let wR = 0;
  let tL = 0;
  let tR = 0;
  const pidState = createInitialWallFollowerPidState();
  let totalTravel = 0;

  for (let i = 0; i < 250; i++) {
    const sensors = computeUltrasonicSensors(pose, DEFAULT_ARENA_OBSTACLES, false);
    const cmd = computeWallFollowerPwm(sensors, 200, DEFAULT_WALL_FOLLOWER_CONFIG, pidState, 0.02);
    const step = computeCollisionConstrainedStep(
      pose,
      odo,
      pwmToWheelOmega(cmd.pwmLeft),
      pwmToWheelOmega(cmd.pwmRight),
      wL,
      wR,
      tL,
      tR,
      DEFAULT_ARENA_OBSTACLES,
      0.02,
    );
    totalTravel += Math.hypot(step.pose.x - pose.x, step.pose.y - pose.y);
    pose = step.pose;
    odo = step.odometryPose;
    wL = step.wheelAngleLeft;
    wR = step.wheelAngleRight;
    tL = step.ticksLeft;
    tR = step.ticksRight;
    assert.ok(Math.abs(odo.x) <= limit + 1e-6 && Math.abs(odo.y) <= limit + 1e-6);
  }

  // Robot makes continuous forward progress around obstacles rather than stalling
  assert.ok(totalTravel > 0.75);
});

test('waypoint guidance detours around blocking obstacle ahead and reaches target waypoint', () => {
  const obstacles = [
    { id: 'block', label: 'Center Blocker', x: 0.48, y: 0.0, width: 0.24, depth: 0.34, height: 0.18 },
  ];
  let pose = { x: 0, y: 0, theta: 0 };
  let odo = { ...pose };
  let wL = 0;
  let wR = 0;
  let tL = 0;
  let tR = 0;
  const wp = { id: 'wp-goal', x: 0.95, y: 0.0, reached: false };
  const avoidState = createInitialWaypointAvoidanceState();
  let arrived = false;

  for (let i = 0; i < 600; i++) {
    const sensors = computeUltrasonicSensors(pose, obstacles, false);
    const cmd = computeWaypointGuidanceWithAvoidance(odo, wp, sensors, 210, avoidState, 0.02);
    if (cmd.arrived) {
      arrived = true;
      break;
    }
    const step = computeCollisionConstrainedStep(
      pose,
      odo,
      pwmToWheelOmega(cmd.pwmLeft),
      pwmToWheelOmega(cmd.pwmRight),
      wL,
      wR,
      tL,
      tR,
      obstacles,
      0.02,
    );
    pose = step.pose;
    odo = step.odometryPose;
    wL = step.wheelAngleLeft;
    wR = step.wheelAngleRight;
    tL = step.ticksLeft;
    tR = step.ticksRight;
  }

  assert.equal(arrived, true);
  assert.ok(Math.hypot(wp.x - pose.x, wp.y - pose.y) <= 0.15);
});
