(function (root) {
  'use strict';

  const CSWeb = (root.CSWeb = root.CSWeb || {});

  const BOT_NAMES_CT = ['BOT_Viper', 'BOT_Stone', 'BOT_Reed', 'BOT_Kestrel', 'BOT_Atlas'];
  const BOT_NAMES_T = ['BOT_Phoenix', 'BOT_Razor', 'BOT_Cobra', 'BOT_Ghost', 'BOT_Titan'];

  const DIFFICULTY_PRESETS = {
    easy:   { reactionTime: 0.55, aimSpread: 0.085, aimSpeed: 4.5, burstLen: 2, headshotChance: 0.08, fireDelay: 0.24 },
    normal: { reactionTime: 0.36, aimSpread: 0.052, aimSpeed: 7.0, burstLen: 3, headshotChance: 0.16, fireDelay: 0.16 },
    hard:   { reactionTime: 0.22, aimSpread: 0.030, aimSpeed: 10.5, burstLen: 4, headshotChance: 0.28, fireDelay: 0.11 },
    expert: { reactionTime: 0.14, aimSpread: 0.017, aimSpeed: 15.0, burstLen: 5, headshotChance: 0.42, fireDelay: 0.08 },
  };

  function findNearestWaypoint(waypoints, pos) {
    let bestId = null;
    let bestD = Infinity;
    for (const [id, wp] of Object.entries(waypoints)) {
      const d = Math.hypot(wp.x - pos.x, wp.z - pos.z);
      if (d < bestD) {
        bestD = d;
        bestId = id;
      }
    }
    return bestId;
  }

  function findPath(waypoints, startId, goalId) {
    if (!startId || !goalId) return [];
    if (startId === goalId) return [goalId];
    const queue = [startId];
    const parent = { [startId]: null };
    while (queue.length > 0) {
      const curr = queue.shift();
      if (curr === goalId) break;
      const node = waypoints[curr];
      if (!node) continue;
      for (const nxt of node.neighbors) {
        if (!(nxt in parent)) {
          parent[nxt] = curr;
          queue.push(nxt);
        }
      }
    }
    if (!(goalId in parent)) return [goalId];
    const path = [];
    let cur = goalId;
    while (cur !== null) {
      path.push(cur);
      cur = parent[cur];
    }
    path.reverse();
    return path;
  }

  class BotController {
    constructor(game) {
      this.game = game;
    }

    initBot(actor, difficulty = 'normal') {
      actor.ai = {
        difficulty,
        preset: DIFFICULTY_PRESETS[difficulty] || DIFFICULTY_PRESETS.normal,
        path: [],
        pathIdx: 0,
        goalWp: null,
        role: 'roam',
        targetId: null,
        seenTimer: 0,
        lastKnownEnemyPos: null,
        burstCount: 0,
        burstPause: 0,
        strafeDir: Math.random() < 0.5 ? 1 : -1,
        strafeTimer: 0.8 + Math.random() * 1.2,
        repathTimer: 0,
        stuckTimer: 0,
        lastPos: { ...actor.pos },
        utilityUsed: false,
      };
    }

    assignRoundRoles(bots, roundPlan) {
      const ctHoldWps = ['site_a', 'a_long_top', 'ct_mid', 'site_b', 'b_doors'];
      const tExecA = ['site_a', 'a_long_top', 'short_top', 'site_a_ramp', 'mid_north'];
      const tExecB = ['site_b', 'b_tun_exit', 'b_back', 'mid_b_conn', 'site_b'];

      let ctIdx = 0;
      let tIdx = 0;
      for (const b of bots) {
        if (!b.ai) this.initBot(b, this.game.config.difficulty);
        b.ai.targetId = null;
        b.ai.seenTimer = 0;
        b.ai.lastKnownEnemyPos = null;
        b.ai.utilityUsed = false;
        b.ai.path = [];
        b.ai.pathIdx = 0;
        if (b.team === 'CT') {
          b.ai.role = ctHoldWps[ctIdx % ctHoldWps.length];
          ctIdx++;
        } else {
          const list = roundPlan === 'A' ? tExecA : tExecB;
          b.ai.role = list[tIdx % list.length];
          tIdx++;
        }
        b.ai.goalWp = b.ai.role;
      }
    }

    buyForBot(actor) {
      if (this.game.config.mode === 'deathmatch') return;
      const money = actor.money;
      const isCT = actor.team === 'CT';

      if (money >= 1000 && actor.armor < 80) {
        this.game.purchaseItem(actor, 'helmet');
      } else if (money >= 650 && actor.armor < 50) {
        this.game.purchaseItem(actor, 'kevlar');
      }

      if (isCT && !actor.hasKit && actor.money >= 400 && Math.random() < 0.65) {
        this.game.purchaseItem(actor, 'kit');
      }

      const hasPrimary = !!actor.slots[1];
      if (!hasPrimary) {
        if (actor.money >= 4750 && Math.random() < 0.18) {
          this.game.purchaseItem(actor, 'awp');
        } else if (actor.money >= 2900) {
          this.game.purchaseItem(actor, isCT ? 'm4a1s' : 'ak47');
        } else if (!isCT && actor.money >= 2700) {
          this.game.purchaseItem(actor, 'ak47');
        } else if (actor.money >= 2350) {
          this.game.purchaseItem(actor, 'p90');
        } else if (actor.money >= 1250) {
          this.game.purchaseItem(actor, 'mp9');
        } else if (actor.money >= 700 && Math.random() < 0.45) {
          this.game.purchaseItem(actor, 'deagle');
        }
      }

      if (actor.money >= 300 && actor.grenades.he < 1 && Math.random() < 0.5) {
        this.game.purchaseItem(actor, 'he');
      }
      if (actor.money >= 300 && actor.grenades.smoke < 1 && Math.random() < 0.45) {
        this.game.purchaseItem(actor, 'smoke');
      }
    }

    updateBot(actor, dt) {
      if (!actor.alive || !actor.ai) return;
      if (this.game.roundState === 'freeze') {
        actor.moveInput = { f: 0, s: 0, jump: false, crouch: false, walk: false };
        return;
      }

      const ai = actor.ai;
      const preset = ai.preset;
      const map = this.game.map;
      const enemies = this.game.actors.filter((a) => a.alive && a.team !== actor.team);

      // 1. Acquire closest visible enemy (smoke & wall occluded)
      let visibleEnemy = null;
      let visibleDist = Infinity;
      const eye = this.game.getEyePos(actor);

      for (const e of enemies) {
        const eCenter = { x: e.pos.x, y: e.pos.y + (e.crouching ? 1.05 : 1.35), z: e.pos.z };
        const d = CSWeb.Math.Vec3.dist(eye, eCenter);
        if (d > 75) continue;
        if (this.game.hasLineOfSight(eye, eCenter, true)) {
          if (d < visibleDist) {
            visibleDist = d;
            visibleEnemy = e;
          }
        }
      }

      // 2. Strategic Goal Selection
      let wantDefuse = false;
      let wantPlant = false;

      if (this.game.config.mode === 'defusal') {
        const bomb = this.game.bomb;
        if (bomb.planted) {
          const siteWp = bomb.siteId === 'A' ? 'site_a' : 'site_b';
          if (actor.team === 'CT') {
            ai.goalWp = siteWp;
            const dBomb = CSWeb.Math.Vec3.distXZ(actor.pos, bomb.pos);
            if (dBomb < 2.2 && (!visibleEnemy || bomb.timer < 12)) {
              wantDefuse = true;
            }
          } else {
            ai.goalWp = siteWp;
          }
        } else if (actor.team === 'T') {
          if (actor.hasC4) {
            const targetSite = this.game.roundPlan === 'A' ? 'site_a' : 'site_b';
            ai.goalWp = targetSite;
            const zone = this.game.getBombsiteAt(actor.pos);
            if (zone && (!visibleEnemy || visibleDist > 16)) {
              wantPlant = true;
            }
          } else if (bomb.dropped) {
            ai.goalWp = findNearestWaypoint(map.waypoints, bomb.pos);
          } else {
            ai.goalWp = ai.role;
          }
        } else {
          // CT Defusal defense
          ai.goalWp = ai.role;
        }
      } else {
        // Deathmatch: hunt nearest enemy or roam central waypoints
        if (enemies.length > 0 && (!ai.goalWp || ai.repathTimer <= 0)) {
          const target = enemies[Math.floor(Math.random() * enemies.length)];
          ai.goalWp = findNearestWaypoint(map.waypoints, target.pos);
        }
      }

      // Handle planting / defusing actions
      if (wantPlant && actor.hasC4 && !this.game.bomb.planted) {
        actor.moveInput = { f: 0, s: 0, jump: false, crouch: true, walk: false };
        this.game.processPlantAction(actor, true, dt);
        return;
      }
      if (wantDefuse && this.game.bomb.planted && actor.team === 'CT') {
        actor.moveInput = { f: 0, s: 0, jump: false, crouch: true, walk: false };
        // Look down at bomb while defusing
        const dx = this.game.bomb.pos.x - actor.pos.x;
        const dz = this.game.bomb.pos.z - actor.pos.z;
        actor.yaw = Math.atan2(dx, -dz);
        actor.pitch = -0.55;
        this.game.processDefuseAction(actor, true, dt);
        return;
      }

      // Ensure active weapon is ready (switch to rifle/pistol if holding knife/c4)
      const active = actor.slots[actor.activeSlot];
      if (!active || active.def.category === 'c4' || active.def.category === 'grenade') {
        if (actor.slots[1] && actor.slots[1].ammo > 0) actor.activeSlot = 1;
        else if (actor.slots[2]) actor.activeSlot = 2;
      }
      if (active && active.def.magSize > 0 && active.ammo === 0 && active.reserve > 0 && actor.reloadTimer <= 0) {
        this.game.startReload(actor);
      }

      // 3. Combat Engagement vs Navigation
      if (visibleEnemy) {
        ai.targetId = visibleEnemy.id;
        ai.seenTimer += dt;
        const enemyHead = {
          x: visibleEnemy.pos.x,
          y: visibleEnemy.pos.y + (visibleEnemy.crouching ? 1.15 : 1.54),
          z: visibleEnemy.pos.z,
        };
        const enemyChest = {
          x: visibleEnemy.pos.x,
          y: visibleEnemy.pos.y + (visibleEnemy.crouching ? 0.85 : 1.18),
          z: visibleEnemy.pos.z,
        };
        ai.lastKnownEnemyPos = { ...enemyChest };

        const aimTarget = (ai.idHeadRoll === undefined ? Math.random() : ai.idHeadRoll) < preset.headshotChance
          ? enemyHead : enemyChest;
        if (ai.idHeadRoll === undefined) ai.idHeadRoll = Math.random();

        const dx = aimTarget.x - eye.x;
        const dy = aimTarget.y - eye.y;
        const dz = aimTarget.z - eye.z;
        const horiz = Math.hypot(dx, dz) || 1;
        const desiredYaw = Math.atan2(dx, -dz);
        const desiredPitch = CSWeb.Math.clamp(Math.atan2(dy, horiz), -1.3, 1.3);

        // Smooth angular tracking
        let yawDiff = desiredYaw - actor.yaw;
        while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
        while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
        actor.yaw += CSWeb.Math.clamp(yawDiff, -preset.aimSpeed * dt, preset.aimSpeed * dt);
        actor.pitch += CSWeb.Math.clamp(desiredPitch - actor.pitch, -preset.aimSpeed * dt, preset.aimSpeed * dt);

        // Strafe peek / stop-and-shoot
        ai.strafeTimer -= dt;
        if (ai.strafeTimer <= 0) {
          ai.strafeDir *= -1;
          ai.strafeTimer = 0.45 + Math.random() * 0.7;
        }

        const shouldStandStill = visibleDist > 12 && ai.seenTimer > preset.reactionTime;
        actor.moveInput = {
          f: visibleDist > 22 ? 0.65 : visibleDist < 5 ? -0.4 : 0,
          s: shouldStandStill ? 0 : ai.strafeDir * 0.65,
          jump: false,
          crouch: visibleDist > 16 && actor.ai.difficulty !== 'easy' && (Math.sin(this.game.time * 2 + actor.id) > 0.65),
          walk: false,
        };

        // Occasional smoke or HE utility throw at range
        if (!ai.utilityUsed && visibleDist > 14 && visibleDist < 32) {
          if (actor.grenades.he > 0) {
            ai.utilityUsed = true;
            this.game.throwGrenade(actor, 'he');
          } else if (actor.grenades.smoke > 0 && Math.random() < 0.4) {
            ai.utilityUsed = true;
            this.game.throwGrenade(actor, 'smoke');
          }
        }

        // Fire bursts after reaction delay
        if (ai.seenTimer >= preset.reactionTime && actor.reloadTimer <= 0) {
          if (ai.burstPause > 0) {
            ai.burstPause -= dt;
          } else if (Math.abs(yawDiff) < 0.28) {
            const shotFired = this.game.fireWeapon(actor, preset.aimSpread);
            if (shotFired) {
              ai.burstCount++;
              if (ai.burstCount >= preset.burstLen) {
                ai.burstCount = 0;
                ai.burstPause = preset.fireDelay + Math.random() * 0.14;
              }
            }
          }
        }
        return;
      }

      // No visible enemy: reset reaction & navigate waypoints
      ai.seenTimer = Math.max(0, ai.seenTimer - dt * 2);
      ai.burstCount = 0;
      ai.idHeadRoll = undefined;

      ai.repathTimer -= dt;
      if (ai.repathTimer <= 0 || ai.path.length === 0) {
        const startWp = findNearestWaypoint(map.waypoints, actor.pos);
        ai.path = findPath(map.waypoints, startWp, ai.goalWp || 'mid_north');
        ai.pathIdx = 0;
        ai.repathTimer = 1.6 + Math.random() * 0.8;
      }

      // Stuck check
      if (CSWeb.Math.Vec3.distXZ(actor.pos, ai.lastPos) < 0.3 * dt) {
        ai.stuckTimer += dt;
      } else {
        ai.stuckTimer = 0;
      }
      ai.lastPos.x = actor.pos.x;
      ai.lastPos.z = actor.pos.z;

      const curWpId = ai.path[Math.min(ai.pathIdx, ai.path.length - 1)];
      const wp = map.waypoints[curWpId];
      if (!wp) {
        actor.moveInput = { f: 0, s: 0, jump: false, crouch: false, walk: false };
        return;
      }

      const dWp = Math.hypot(wp.x - actor.pos.x, wp.z - actor.pos.z);
      if (dWp < 1.9 && ai.pathIdx < ai.path.length - 1) {
        ai.pathIdx++;
      }

      const nextWp = map.waypoints[ai.path[Math.min(ai.pathIdx, ai.path.length - 1)]] || wp;
      const dx = nextWp.x - actor.pos.x;
      const dz = nextWp.z - actor.pos.z;
      const distToNext = Math.hypot(dx, dz);

      if (distToNext > 0.8) {
        const desiredYaw = Math.atan2(dx, -dz);
        let yawDiff = desiredYaw - actor.yaw;
        while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
        while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
        actor.yaw += CSWeb.Math.clamp(yawDiff, -6.5 * dt, 6.5 * dt);
        actor.pitch += CSWeb.Math.clamp(0 - actor.pitch, -4.0 * dt, 4.0 * dt);

        const unstickStrafe = ai.stuckTimer > 0.45 ? ai.strafeDir : 0;
        const jumpNow = ai.stuckTimer > 0.75 || (nextWp.y > actor.pos.y + 0.15 && distToNext < 2.2);
        if (ai.stuckTimer > 1.4) {
          ai.strafeDir *= -1;
          ai.stuckTimer = 0;
        }

        actor.moveInput = {
          f: Math.abs(yawDiff) < 1.1 ? 1 : 0.25,
          s: unstickStrafe * 0.7,
          jump: jumpNow,
          crouch: false,
          walk: false,
        };
      } else {
        // Holding angle at destination waypoint
        actor.moveInput = { f: 0, s: 0, jump: false, crouch: false, walk: false };
        if (ai.lastKnownEnemyPos) {
          const lx = ai.lastKnownEnemyPos.x - actor.pos.x;
          const lz = ai.lastKnownEnemyPos.z - actor.pos.z;
          const lookYaw = Math.atan2(lx, -lz);
          let yd = lookYaw - actor.yaw;
          while (yd > Math.PI) yd -= Math.PI * 2;
          while (yd < -Math.PI) yd += Math.PI * 2;
          actor.yaw += CSWeb.Math.clamp(yd, -4.5 * dt, 4.5 * dt);
        } else {
          // Look toward center of map while guarding
          const cx = 0 - actor.pos.x;
          const cz = 0 - actor.pos.z;
          const guardYaw = Math.atan2(cx, -cz);
          let yd = guardYaw - actor.yaw;
          while (yd > Math.PI) yd -= Math.PI * 2;
          while (yd < -Math.PI) yd += Math.PI * 2;
          actor.yaw += CSWeb.Math.clamp(yd, -2.5 * dt, 2.5 * dt);
        }
      }
    }
  }

  CSWeb.AI = {
    BOT_NAMES_CT,
    BOT_NAMES_T,
    BotController,
  };
})(window);
