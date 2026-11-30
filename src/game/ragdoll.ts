import Matter from 'matter-js'
import { localPoint, m } from './math.ts'
import { limb } from './tune.ts'

const GROUP = -1

type Pin = Matter.Constraint & { angleA: number; angleB: number }

export type Anchor = {
  constraint: Pin
  ax: number
  ay: number
  bx: number
  by: number
}

export type Ragdoll = {
  head: Matter.Body
  torso: Matter.Body
  armL: Matter.Body
  armR: Matter.Body
  thighL: Matter.Body
  thighR: Matter.Body
  shinL: Matter.Body
  shinR: Matter.Body
  bodies: Matter.Body[]
  anchors: Anchor[]
}

export function createRagdoll(x: number, groundY: number): Ragdoll {
  const ragdoll = assemble(x, groundY)
  standRagdoll(ragdoll, x, groundY)
  return ragdoll
}

export function standRagdoll(ragdoll: Ragdoll, x: number, groundY: number) {
  const pose = poseAt(x, groundY)
  const parts: Array<[Matter.Body, { x: number; y: number }]> = [
    [ragdoll.head, pose.head],
    [ragdoll.torso, pose.torso],
    [ragdoll.armL, pose.armL],
    [ragdoll.armR, pose.armR],
    [ragdoll.thighL, pose.thighL],
    [ragdoll.thighR, pose.thighR],
    [ragdoll.shinL, pose.shinL],
    [ragdoll.shinR, pose.shinR],
  ]
  for (const [body, position] of parts) {
    Matter.Body.setAngle(body, 0)
    Matter.Body.setPosition(body, position)
    Matter.Body.setVelocity(body, { x: 0, y: 0 })
    Matter.Body.setAngularVelocity(body, 0)
  }
  for (const anchor of ragdoll.anchors) {
    anchor.constraint.pointA.x = anchor.ax
    anchor.constraint.pointA.y = anchor.ay
    anchor.constraint.pointB.x = anchor.bx
    anchor.constraint.pointB.y = anchor.by
    anchor.constraint.angleA = 0
    anchor.constraint.angleB = 0
  }
}

/** Crouch used for "on your marks" and "set". Feet sit back on the pedals, hands on the track. */
export function placeInBlocks(ragdoll: Ragdoll, x: number, groundY: number, tucked: boolean) {
  const lean = tucked ? 0.78 : 0.46
  const hipX = x - m(tucked ? 0.42 : 0.28)
  const hipY = groundY - m(tucked ? 0.5 : 0.64)
  const torsoH = m(limb.torsoH)
  const torsoX = hipX + Math.sin(lean) * (torsoH * 0.42)
  const torsoY = hipY - Math.cos(lean) * (torsoH * 0.42)
  setBody(ragdoll.torso, torsoX, torsoY, lean)

  const headDist = torsoH * 0.5 + m(limb.neck) + m(limb.headR) * 0.65
  setBody(
    ragdoll.head,
    hipX + Math.sin(lean) * (torsoH * 0.42 + headDist),
    hipY - Math.cos(lean) * (torsoH * 0.42 + headDist),
    lean * 0.45,
  )

  const shoulderX = torsoX + Math.sin(lean) * (torsoH * 0.46)
  const shoulderY = torsoY - Math.cos(lean) * (torsoH * 0.46)
  placeArm(ragdoll.armL, shoulderX - m(0.08), shoulderY, x - m(0.06), groundY - m(0.02))
  placeArm(ragdoll.armR, shoulderX + m(0.05), shoulderY, x + m(0.01), groundY - m(0.02))
  placeLeg(ragdoll.thighL, ragdoll.shinL, hipX - m(0.04), hipY, hipX - m(0.62), groundY - m(0.07))
  placeLeg(ragdoll.thighR, ragdoll.shinR, hipX + m(0.04), hipY, hipX - m(0.16), groundY - m(0.11))
}

function placeArm(arm: Matter.Body, shoulderX: number, shoulderY: number, handX: number, handY: number) {
  const length = m(limb.armH)
  const ang = Math.atan2(-(handX - shoulderX), handY - shoulderY)
  setBody(arm, shoulderX - Math.sin(ang) * (length / 2), shoulderY + Math.cos(ang) * (length / 2), ang)
}

function placeLeg(
  thigh: Matter.Body,
  shin: Matter.Body,
  hipX: number,
  hipY: number,
  footX: number,
  footY: number,
) {
  const L1 = m(limb.thighH)
  const L2 = m(limb.shinH)
  const dx = footX - hipX
  const dy = footY - hipY
  const reach = Math.max(8, Math.min(Math.hypot(dx, dy), L1 + L2 - 4))
  const footAng = Math.atan2(-dx, dy)
  const cosA = clampUnit((L1 * L1 + reach * reach - L2 * L2) / (2 * L1 * reach))
  const bend = Math.acos(cosA)
  const thighAng = footAng - bend
  const kneeX = hipX - Math.sin(thighAng) * L1
  const kneeY = hipY + Math.cos(thighAng) * L1
  const shinAng = Math.atan2(-(footX - kneeX), footY - kneeY)
  setBody(thigh, hipX - Math.sin(thighAng) * (L1 / 2), hipY + Math.cos(thighAng) * (L1 / 2), thighAng)
  setBody(shin, kneeX - Math.sin(shinAng) * (L2 / 2), kneeY + Math.cos(shinAng) * (L2 / 2), shinAng)
}

function clampUnit(value: number) {
  return Math.max(-1, Math.min(1, value))
}

function setBody(body: Matter.Body, x: number, y: number, angle: number) {
  Matter.Body.setPosition(body, { x, y })
  Matter.Body.setAngle(body, angle)
  Matter.Body.setVelocity(body, { x: 0, y: 0 })
  Matter.Body.setAngularVelocity(body, 0)
}

export function footPoint(shin: Matter.Body) {
  return localPoint(shin.position, shin.angle, 0, m(limb.shinH) / 2)
}

export function toePoint(shin: Matter.Body) {
  return localPoint(shin.position, shin.angle, m(limb.shoe) * 0.45, m(limb.shinH) / 2)
}

function assemble(x: number, groundY: number): Ragdoll {
  const pose = poseAt(x, groundY)
  const head = capsuleCircle(pose.head.x, pose.head.y, m(limb.headR), 'head', 0.004, 0.45)
  const torso = box(pose.torso.x, pose.torso.y, m(limb.torsoW), m(limb.torsoH), 'torso', 0.0035, 0.35, 8)
  const armL = box(pose.armL.x, pose.armL.y, m(limb.armW), m(limb.armH), 'arm', 0.004, 0.05, 6)
  const armR = box(pose.armR.x, pose.armR.y, m(limb.armW), m(limb.armH), 'arm', 0.004, 0.05, 6)
  const thighL = box(pose.thighL.x, pose.thighL.y, m(limb.thighW), m(limb.thighH), 'thigh', 0.004, 0.05, 6)
  const thighR = box(pose.thighR.x, pose.thighR.y, m(limb.thighW), m(limb.thighH), 'thigh', 0.004, 0.05, 6)
  const shinL = box(pose.shinL.x, pose.shinL.y, m(limb.shinW), m(limb.shinH), 'shin', 0.004, 0.02, 5)
  const shinR = box(pose.shinR.x, pose.shinR.y, m(limb.shinW), m(limb.shinH), 'shin', 0.004, 0.02, 5)

  const spread = m(limb.hipSpread)
  const anchors: Anchor[] = []
  const pin = (
    a: Matter.Body,
    b: Matter.Body,
    ax: number,
    ay: number,
    bx: number,
    by: number,
  ) => {
    const constraint = Matter.Constraint.create({
      bodyA: a,
      bodyB: b,
      pointA: { x: ax, y: ay },
      pointB: { x: bx, y: by },
      length: 0,
      stiffness: 0.72,
      damping: 0.25,
    }) as Pin
    anchors.push({ constraint, ax, ay, bx, by })
  }

  pin(torso, head, 0, -m(limb.torsoH) / 2, 0, m(limb.headR) * 0.2)
  pin(torso, armL, -m(limb.torsoW) * 0.42, -m(limb.torsoH) / 2 + m(0.04), 0, -m(limb.armH) / 2)
  pin(torso, armR, m(limb.torsoW) * 0.42, -m(limb.torsoH) / 2 + m(0.04), 0, -m(limb.armH) / 2)
  pin(torso, thighL, -spread, m(limb.torsoH) / 2, 0, -m(limb.thighH) / 2)
  pin(torso, thighR, spread, m(limb.torsoH) / 2, 0, -m(limb.thighH) / 2)
  pin(thighL, shinL, 0, m(limb.thighH) / 2, 0, -m(limb.shinH) / 2)
  pin(thighR, shinR, 0, m(limb.thighH) / 2, 0, -m(limb.shinH) / 2)

  return {
    head,
    torso,
    armL,
    armR,
    thighL,
    thighR,
    shinL,
    shinR,
    bodies: [head, torso, armL, armR, thighL, thighR, shinL, shinR],
    anchors,
  }
}

function poseAt(x: number, groundY: number) {
  const spread = m(limb.hipSpread)
  const hipY = groundY - m(limb.shinH) - m(limb.thighH)
  const torsoY = hipY - m(limb.torsoH) / 2
  const headY = torsoY - m(limb.torsoH) / 2 - m(limb.neck) - m(limb.headR)
  const armY = torsoY - m(limb.torsoH) / 2 + m(0.04) + m(limb.armH) / 2
  const thighY = hipY + m(limb.thighH) / 2
  const shinY = hipY + m(limb.thighH) + m(limb.shinH) / 2
  const armX = m(limb.torsoW) * 0.42
  return {
    head: { x, y: headY },
    torso: { x, y: torsoY },
    armL: { x: x - armX, y: armY },
    armR: { x: x + armX, y: armY },
    thighL: { x: x - spread, y: thighY },
    thighR: { x: x + spread, y: thighY },
    shinL: { x: x - spread, y: shinY },
    shinR: { x: x + spread, y: shinY },
  }
}

function box(
  x: number,
  y: number,
  width: number,
  height: number,
  label: string,
  frictionAir: number,
  friction: number,
  chamfer: number,
) {
  return Matter.Bodies.rectangle(x, y, width, height, {
    label,
    friction,
    frictionAir,
    restitution: 0,
    chamfer: { radius: chamfer },
    collisionFilter: { group: GROUP },
  })
}

function capsuleCircle(
  x: number,
  y: number,
  radius: number,
  label: string,
  frictionAir: number,
  friction: number,
) {
  return Matter.Bodies.circle(x, y, radius, {
    label,
    friction,
    frictionAir,
    restitution: 0,
    collisionFilter: { group: GROUP },
  })
}
