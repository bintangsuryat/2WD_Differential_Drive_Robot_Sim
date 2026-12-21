export type ControlMode = 'joystick' | 'theta' | 'waypoint' | 'wall_follower' | 'rnd';

export type ViewPreset = 'iso' | 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom';

export type WallFollowSide = 'right' | 'left';

export interface WallFollowerConfig {
  side: WallFollowSide;
  wallSetpointCm: number;
  frontThresholdCm: number;
  kp: number;
  ki: number;
  kd: number;
}

export interface WallFollowerPidState {
  integral: number;
  prevError: number;
  filteredDerivative: number;
  prevSideDist: number;
  cornerClearTimer: number;
  frontAvoidActive: boolean;
}

export interface WaypointAvoidanceState {
  active: boolean;
  /** +1 = detour turning LEFT (obstacle on right), -1 = detour turning RIGHT (obstacle on left) */
  avoidDir: 1 | -1;
  holdTimer: number;
}

export interface ObstacleBox {
  id: string;
  label: string;
  /** Center X in meters */
  x: number;
  /** Center Y (2D plane, mapped to -Z or +Z in 3D) in meters */
  y: number;
  /** Width along X in meters */
  width: number;
  /** Depth along Y in meters */
  depth: number;
  /** Height in meters */
  height: number;
}

export interface Waypoint {
  id: string;
  x: number;
  y: number;
  reached: boolean;
}

export interface SensorReading {
  id: 'left' | 'front' | 'right';
  label: string;
  mountAngleDeg: number;
  /** Distance in centimeters (2 - 400 cm) */
  distanceCm: number;
  hitX: number | null;
  hitY: number | null;
  inAlert: boolean;
}

export interface L298NState {
  enaPwm: number; // 0..255
  enbPwm: number; // 0..255
  in1: boolean;
  in2: boolean;
  in3: boolean;
  in4: boolean;
  leftSignedPwm: number;  // -255..255
  rightSignedPwm: number; // -255..255
}

export interface RobotPose {
  x: number;     // meters
  y: number;     // meters
  theta: number; // radians (-PI..PI), 0 = +X
}

export interface RobotTelemetry {
  pose: RobotPose;
  odometryPose: RobotPose;
  vLinear: number;      // m/s
  omega: number;        // rad/s
  vLeft: number;        // m/s
  vRight: number;       // m/s
  omegaLeft: number;    // rad/s
  omegaRight: number;   // rad/s
  wheelAngleLeft: number;  // radians
  wheelAngleRight: number; // radians
  ticksLeft: number;
  ticksRight: number;
  l298n: L298NState;
  sensors: {
    left: SensorReading;
    front: SensorReading;
    right: SensorReading;
  };
  waypointIndex: number;
  totalWaypoints: number;
  waypointStatus: 'idle' | 'navigating' | 'completed';
  timestamp: number;
}

export interface TelemetrySample {
  t: number;
  vLinear: number;
  omega: number;
  pwmLeft: number;
  pwmRight: number;
  frontCm: number;
  leftCm: number;
  rightCm: number;
}
