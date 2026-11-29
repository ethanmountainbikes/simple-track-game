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
