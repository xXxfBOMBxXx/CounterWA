(function (root) {
  'use strict';

  const CSWeb = (root.CSWeb = root.CSWeb || {});

  const PLAYER_RADIUS = 0.36;
  const STAND_HEIGHT = 1.82;
  const CROUCH_HEIGHT = 1.30;
  const STAND_EYE = 1.60;
  const CROUCH_EYE = 1.10;
  const GRAVITY = 21.5;
  const JUMP_VEL = 7.4;

  class GameEngine {
    constructor(renderer, ui) {
      this.renderer = renderer;
      this.ui = ui;
      this.map = CSWeb.MapBuilder.createSandstormMap();
      this.renderer.buildStaticMap(this.map.blocks);
      this.botAI = new CSWeb.AI.BotController(this);

      this.config = {
        mode: 'defusal', // 'defusal' | 'deathmatch' | 'practice'
        playerTeam: 'CT',
        difficulty: 'normal',
        teamSize: 5,
        winRounds: 8,
        sensitivity: 0.0022,
        crosshair: { color: '#39ff7a', size: 7, gap: 4, thickness: 2, dot: false, dynamic: true },
      };

      this.running = false;
      this.paused = false;
      this.time = 0;

      // Match State
      this.scores = { CT: 0, T: 0 };
      this.roundNum = 1;
      this.lossStreak = { CT: 0, T: 0 };
      this.roundState = 'idle'; // 'freeze' | 'live' | 'planted' | 'round_end' | 'match_end'
      this.roundTimer = 0;
      this.buyTimer = 0;
      this.roundPlan = 'A';
      this.roundBanner = null;

      // Entities
      this.actors = [];
      this.localPlayer = null;
      this.spectateId = null;
      this.drops = [];
      this.grenades = [];
      this.smokes = [];
      this.tracers = [];
      this.particles = [];
      this.killfeed = [];

      // C4 State
      this.bomb = {
        planted: false,
        dropped: false,
        siteId: null,
        pos: { x: 0, y: 0, z: 0 },
        timer: 40,
        beepAccum: 0,
        blinkOn: false,
        plantProgress: 0,
        defuseProgress: 0,
        defuserId: null,
      };

      // Effects & Feedback
      this.flashLight = { pos: { x: 0, y: -50, z: 0 }, color: [1, 0.75, 0.3], intensity: 0 };
      this.playerFeedback = {
        hitmarkerTimer: 0,
        hitmarkerHeadshot: false,
        hurtTimer: 0,
        hurtDirAngle: 0,
        flashBlind: 0,
        scopeLevel: 0, // 0, 1, 2
        recoilPitch: 0,
        recoilYaw: 0,
        sprayCount: 0,
        bobPhase: 0,
        bobAmp: 0,
        recoilKick: 0,
        inspectTimer: 0,
        swayX: 0,
        swayY: 0,
      };

      // Input state
      this.keys = {};
      this.mouseDown = false;
      this.altMouseDown = false;
      this.lastFrameTime = 0;
      this._rafId = null;
    }

    startMatch(userConfig = {}) {
      Object.assign(this.config, userConfig);
      this.scores = { CT: 0, T: 0 };
      this.roundNum = 1;
      this.lossStreak = { CT: 0, T: 0 };
      this.killfeed = [];
      this.roundBanner = null;

      this._createMatchActors();
      this.startRound(true);

      this.running = true;
      this.paused = false;
      if (!this._rafId) {
        this.lastFrameTime = performance.now();
        const loop = (now) => {
          this._rafId = requestAnimationFrame(loop);
          const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
          this.lastFrameTime = now;
          if (this.running) this.update(dt);
        };
        this._rafId = requestAnimationFrame(loop);
      }
    }

    stopMatch() {
      this.running = false;
    }

    _createActor(id, name, team, isLocal) {
      const startPistol = team === 'CT' ? 'usps' : 'glock';
      return {
        id,
        name,
        team,
        isLocal,
        alive: true,
        pos: { x: 0, y: 0, z: 0 },
        vel: { x: 0, y: 0, z: 0 },
        yaw: 0,
        pitch: 0,
        grounded: true,
        crouching: false,
        eyeHeight: STAND_EYE,
        moveSpeed: 0,
        hp: 100,
        armor: 0,
        hasHelmet: false,
        hasKit: false,
        hasC4: false,
        money: this.config.mode === 'defusal' ? 800 : 16000,
        kills: 0,
        deaths: 0,
        assists: 0,
        damageDealt: 0,
        slots: {
          1: null,
          2: CSWeb.Weapons.createWeaponInstance(startPistol),
          3: CSWeb.Weapons.createWeaponInstance('knife'),
        },
        grenades: { he: 0, flash: 0, smoke: 0 },
        selectedGrenade: 'he',
        activeSlot: 2,
        fireCooldown: 0,
        reloadTimer: 0,
        reloadDuration: 0,
        muzzleFlash: 0,
        footstepAccum: 0,
        deathAnim: 0,
        spawnProtect: 0,
        respawnTimer: 0,
        moveInput: { f: 0, s: 0, jump: false, crouch: false, walk: false },
        ai: null,
      };
    }

    _createMatchActors() {
      this.actors = [];
      let nextId = 1;
      const pTeam = this.config.playerTeam;
      const eTeam = pTeam === 'CT' ? 'T' : 'CT';
      const teamSize = this.config.mode === 'practice' ? 5 : this.config.teamSize;

      // Local human player
      this.localPlayer = this._createActor(nextId++, 'YOU', pTeam, true);
      this.actors.push(this.localPlayer);

      // Teammate bots (skip teammates in Aim Practice unless teamSize > 1)
      const allyCount = this.config.mode === 'practice' ? 0 : teamSize - 1;
      const allyNames = pTeam === 'CT' ? CSWeb.AI.BOT_NAMES_CT : CSWeb.AI.BOT_NAMES_T;
      for (let i = 0; i < allyCount; i++) {
        const bot = this._createActor(nextId++, allyNames[i % allyNames.length], pTeam, false);
        this.botAI.initBot(bot, this.config.difficulty);
        this.actors.push(bot);
      }

      // Enemy bots
      const enemyNames = eTeam === 'CT' ? CSWeb.AI.BOT_NAMES_CT : CSWeb.AI.BOT_NAMES_T;
      for (let i = 0; i < teamSize; i++) {
        const bot = this._createActor(nextId++, enemyNames[i % enemyNames.length], eTeam, false);
        this.botAI.initBot(bot, this.config.difficulty);
        this.actors.push(bot);
      }

      // Give Practice/DM players starter rifle right away
      if (this.config.mode !== 'defusal') {
        for (const a of this.actors) {
          a.slots[1] = CSWeb.Weapons.createWeaponInstance(a.team === 'CT' ? 'm4a1s' : 'ak47');
          a.activeSlot = 1;
          a.armor = 100;
          a.hasHelmet = true;
        }
      }
    }

    startRound(isFirst = false) {
      this.drops = [];
      this.grenades = [];
      this.smokes = [];
      this.tracers = [];
      this.particles = [];
      this.roundPlan = Math.random() < 0.52 ? 'A' : 'B';

      this.bomb = {
        planted: false,
        dropped: false,
        siteId: null,
        pos: { x: 0, y: 0, z: 0 },
        timer: 40,
        beepAccum: 0,
        blinkOn: false,
        plantProgress: 0,
        defuseProgress: 0,
        defuserId: null,
      };

      this.playerFeedback.flashBlind = 0;
      this.playerFeedback.scopeLevel = 0;
      this.playerFeedback.recoilPitch = 0;
      this.playerFeedback.recoilYaw = 0;
      this.playerFeedback.sprayCount = 0;
      this.spectateId = null;

      let ctIdx = 0;
      let tIdx = 0;
      const tActors = [];

      for (const a of this.actors) {
        if (this.config.mode !== 'defusal') {
          const sp = this.map.spawns.DM[Math.floor(Math.random() * this.map.spawns.DM.length)];
          a.pos = { x: sp.x, y: sp.y, z: sp.z };
          a.yaw = sp.yaw;
        } else if (a.team === 'CT') {
          const sp = this.map.spawns.CT[ctIdx % this.map.spawns.CT.length];
          ctIdx++;
          a.pos = { x: sp.x, y: sp.y, z: sp.z };
          a.yaw = sp.yaw;
        } else {
          const sp = this.map.spawns.T[tIdx % this.map.spawns.T.length];
          tIdx++;
          a.pos = { x: sp.x, y: sp.y, z: sp.z };
          a.yaw = sp.yaw;
          tActors.push(a);
        }

        // Preserve weapons if survived previous round in Defusal, else reset starter pistol
        if (!a.alive || isFirst) {
          const pistol = a.team === 'CT' ? 'usps' : 'glock';
          a.slots[1] = this.config.mode !== 'defusal'
            ? CSWeb.Weapons.createWeaponInstance(a.team === 'CT' ? 'm4a1s' : 'ak47')
            : null;
          a.slots[2] = CSWeb.Weapons.createWeaponInstance(pistol);
          a.activeSlot = a.slots[1] ? 1 : 2;
          a.armor = this.config.mode !== 'defusal' ? 100 : 0;
          a.hasHelmet = this.config.mode !== 'defusal';
          a.hasKit = false;
          a.grenades = { he: 0, flash: 0, smoke: 0 };
        } else {
          // Refill ammo on survived weapons
          for (const slotId of [1, 2]) {
            const w = a.slots[slotId];
            if (w) {
              w.ammo = w.def.magSize;
              w.reserve = w.def.reserveMax;
            }
          }
        }

        a.alive = true;
        a.hp = 100;
        a.vel = { x: 0, y: 0, z: 0 };
        a.pitch = 0;
        a.crouching = false;
        a.eyeHeight = STAND_EYE;
        a.hasC4 = false;
        a.fireCooldown = 0;
        a.reloadTimer = 0;
        a.muzzleFlash = 0;
        a.deathAnim = 0;
        a.spawnProtect = this.config.mode === 'deathmatch' ? 1.5 : 0;
      }

      // Assign C4 in Defusal (favor local player if on T side 60% of the time, else a bot)
      if (this.config.mode === 'defusal' && tActors.length > 0) {
        const carrier = (this.localPlayer.team === 'T' && Math.random() < 0.7)
          ? this.localPlayer
          : tActors[Math.floor(Math.random() * tActors.length)];
        carrier.hasC4 = true;
      }

      // Bots shop and receive tactical assignments
      const bots = this.actors.filter((a) => !a.isLocal);
      for (const b of bots) {
        this.botAI.buyForBot(b);
      }
      this.botAI.assignRoundRoles(bots, this.roundPlan);

      if (this.config.mode === 'defusal') {
        this.roundState = 'freeze';
        this.roundTimer = 7.0;
        this.buyTimer = 25.0;
        this.roundBanner = {
          title: `ROUND ${this.roundNum}`,
          subtitle: `BUY PHASE — PRESS [B] TO BUY GEAR`,
          team: this.localPlayer.team,
          timer: 3.0,
        };
      } else {
        this.roundState = 'live';
        this.roundTimer = this.config.mode === 'deathmatch' ? 360 : 9999;
        this.buyTimer = 9999;
        this.roundBanner = {
          title: this.config.mode === 'deathmatch' ? 'TEAM DEATHMATCH' : 'AIM PRACTICE',
          subtitle: 'FIRST TO 30 KILLS WINS — PRESS [B] TO SWAP WEAPONS',
          team: this.localPlayer.team,
          timer: 3.0,
        };
      }
    }

    getEyePos(actor) {
      return {
        x: actor.pos.x,
        y: actor.pos.y + actor.eyeHeight,
        z: actor.pos.z,
      };
    }

    getActiveWeapon(actor) {
      if (actor.activeSlot === 4) {
        const gType = actor.selectedGrenade;
        if (actor.grenades[gType] > 0) {
          return { id: gType, def: CSWeb.Weapons.WEAPONS[gType], ammo: actor.grenades[gType], reserve: 0 };
        }
        return null;
      }
      if (actor.activeSlot === 5 && actor.hasC4) {
        return { id: 'c4', def: CSWeb.Weapons.WEAPONS.c4, ammo: 1, reserve: 0 };
      }
      return actor.slots[actor.activeSlot] || actor.slots[3];
    }

    canBuy(actor) {
      if (this.config.mode !== 'defusal') return true;
      if (this.roundState !== 'freeze' && this.buyTimer <= 0) return false;
      const spawns = this.map.spawns[actor.team];
      const sp = spawns[0];
      return CSWeb.Math.Vec3.distXZ(actor.pos, sp) < 16.0;
    }

    purchaseItem(actor, itemId) {
      if (!actor.alive) return { ok: false, msg: 'Wait until next round' };
      if (!this.canBuy(actor)) return { ok: false, msg: 'Outside buy zone or buy time expired' };

      const entry = CSWeb.Weapons.BUY_CATALOG.find(
        (c) => c.id === itemId && (c.team === 'BOTH' || c.team === actor.team || this.config.mode !== 'defusal')
      ) || CSWeb.Weapons.BUY_CATALOG.find((c) => c.id === itemId);

      if (!entry) return { ok: false, msg: 'Unavailable' };
      const price = this.config.mode === 'defusal' ? entry.price : 0;
      if (actor.money < price) {
        if (actor.isLocal) CSWeb.Sound.playBuy(false);
        return { ok: false, msg: 'Insufficient funds' };
      }

      if (itemId === 'kevlar') {
        if (actor.armor >= 100) return { ok: false, msg: 'Armor already full' };
        actor.money -= price;
        actor.armor = 100;
      } else if (itemId === 'helmet') {
        if (actor.armor >= 100 && actor.hasHelmet) return { ok: false, msg: 'Full Kevlar + Helmet equipped' };
        const cost = (actor.armor >= 100 && !actor.hasHelmet && this.config.mode === 'defusal') ? 350 : price;
        if (actor.money < cost) return { ok: false, msg: 'Insufficient funds' };
        actor.money -= cost;
        actor.armor = 100;
        actor.hasHelmet = true;
      } else if (itemId === 'kit') {
        if (actor.team !== 'CT' || actor.hasKit) return { ok: false, msg: 'Already owned' };
        actor.money -= price;
        actor.hasKit = true;
      } else if (itemId === 'he' || itemId === 'flash' || itemId === 'smoke') {
        const cap = itemId === 'flash' ? 2 : 1;
        if (actor.grenades[itemId] >= cap) return { ok: false, msg: 'Grenade capacity full' };
        actor.money -= price;
        actor.grenades[itemId]++;
        actor.selectedGrenade = itemId;
      } else {
        const wDef = CSWeb.Weapons.WEAPONS[itemId];
        if (!wDef) return { ok: false, msg: 'Unknown weapon' };
        actor.money -= price;
        if (actor.slots[wDef.slot] && this.config.mode === 'defusal') {
          this.dropWeaponInSlot(actor, wDef.slot, false);
        }
        actor.slots[wDef.slot] = CSWeb.Weapons.createWeaponInstance(itemId);
        actor.activeSlot = wDef.slot;
        actor.reloadTimer = 0;
        if (actor.isLocal) this.playerFeedback.scopeLevel = 0;
      }

      if (actor.isLocal) CSWeb.Sound.playBuy(true);
      return { ok: true, msg: `Purchased ${entry.label}` };
    }

    dropWeaponInSlot(actor, slot, switchNext = true) {
      const w = actor.slots[slot];
      if (!w || slot === 3) return;
      const forward = CSWeb.Math.dirFromAngles(actor.yaw, 0);
      this.drops.push({
        weaponId: w.id,
        ammo: w.ammo,
        reserve: w.reserve,
        pos: {
          x: actor.pos.x + forward.x * 1.1,
          y: actor.pos.y,
          z: actor.pos.z + forward.z * 1.1,
        },
        pickupDelay: 0.9,
      });
      actor.slots[slot] = null;
      if (switchNext && actor.activeSlot === slot) {
        actor.activeSlot = actor.slots[1] ? 1 : actor.slots[2] ? 2 : 3;
      }
    }

    switchSlot(actor, slot) {
      if (!actor.alive) return;
      if (slot === 4) {
        const order = ['he', 'flash', 'smoke'];
        const owned = order.filter((g) => actor.grenades[g] > 0);
        if (owned.length === 0) return;
        if (actor.activeSlot === 4) {
          const idx = (owned.indexOf(actor.selectedGrenade) + 1) % owned.length;
          actor.selectedGrenade = owned[idx];
        } else {
          actor.selectedGrenade = owned[0];
        }
        actor.activeSlot = 4;
      } else if (slot === 5) {
        if (!actor.hasC4) return;
        actor.activeSlot = 5;
      } else if (actor.slots[slot]) {
        if (actor.activeSlot === slot) return;
        actor.activeSlot = slot;
      } else {
        return;
      }
      actor.reloadTimer = 0;
      if (actor.isLocal) {
        this.playerFeedback.scopeLevel = 0;
        CSWeb.Sound.playSwitch();
      }
    }

    startReload(actor) {
      if (!actor.alive || actor.reloadTimer > 0) return;
      const w = this.getActiveWeapon(actor);
      if (!w || !w.def.magSize) return;
      if (w.ammo >= w.def.magSize || w.reserve <= 0) return;
      actor.reloadDuration = w.def.reloadTime;
      actor.reloadTimer = w.def.reloadTime;
      if (actor.isLocal) {
        this.playerFeedback.scopeLevel = 0;
        CSWeb.Sound.playReload(w.def.reloadTime);
      }
    }

    toggleScope(actor) {
      if (!actor.isLocal || !actor.alive) return;
      const w = this.getActiveWeapon(actor);
      if (!w || !w.def.hasScope) return;
      this.playerFeedback.scopeLevel = (this.playerFeedback.scopeLevel + 1) % 3;
      CSWeb.Sound.playScope();
    }

    throwGrenade(actor, explicitType = null) {
      const gType = explicitType || (actor.activeSlot === 4 ? actor.selectedGrenade : null);
      if (!gType || actor.grenades[gType] <= 0) return false;
      actor.grenades[gType]--;
      const eye = this.getEyePos(actor);
      const dir = CSWeb.Math.dirFromAngles(actor.yaw, actor.pitch + 0.14);
      const speed = 17.5;
      this.grenades.push({
        type: gType,
        ownerId: actor.id,
        ownerTeam: actor.team,
        pos: { x: eye.x + dir.x * 0.6, y: eye.y + dir.y * 0.6, z: eye.z + dir.z * 0.6 },
        vel: {
          x: dir.x * speed + actor.vel.x * 0.35,
          y: dir.y * speed + 2.2,
          z: dir.z * speed + actor.vel.z * 0.35,
        },
        fuse: gType === 'he' ? 1.45 : gType === 'flash' ? 1.35 : 1.25,
        rot: 0,
      });
      if (actor.isLocal) {
        CSWeb.Sound.playWeaponFire('knife', 0);
        if (actor.grenades[gType] <= 0) {
          const nextOwned = ['he', 'flash', 'smoke'].find((k) => actor.grenades[k] > 0);
          if (nextOwned) actor.selectedGrenade = nextOwned;
          else actor.activeSlot = actor.slots[1] ? 1 : actor.slots[2] ? 2 : 3;
        }
      }
      return true;
    }

    fireWeapon(actor, extraSpread = 0, isSecondary = false) {
      if (!actor.alive || this.roundState === 'freeze' || actor.reloadTimer > 0) return false;
      if (actor.fireCooldown > 0) return false;

      const w = this.getActiveWeapon(actor);
      if (!w) return false;

      // Grenade throw
      if (w.def.category === 'grenade') {
        actor.fireCooldown = 0.45;
        return this.throwGrenade(actor, w.id);
      }
      if (w.def.category === 'c4') return false;

      // Knife attack
      if (w.def.category === 'knife') {
        actor.fireCooldown = isSecondary ? 0.85 : 0.42;
        if (actor.isLocal) this.playerFeedback.recoilKick = 0.8;
        const eye = this.getEyePos(actor);
        const dir = CSWeb.Math.dirFromAngles(actor.yaw, actor.pitch);
        const d = CSWeb.Math.Vec3.dist(eye, this.getEyePos(this.localPlayer));
        CSWeb.Sound.playWeaponFire('knife', actor.isLocal ? 0 : d);

        let bestTarget = null;
        let bestDist = w.def.range;
        for (const t of this.actors) {
          if (!t.alive || t.team === actor.team || t.spawnProtect > 0) continue;
          const tCenter = { x: t.pos.x, y: t.pos.y + 1.15, z: t.pos.z };
          const dist = CSWeb.Math.Vec3.dist(eye, tCenter);
          if (dist <= bestDist) {
            const toT = CSWeb.Math.Vec3.normalize(CSWeb.Math.Vec3.sub(tCenter, eye));
            if (CSWeb.Math.Vec3.dot(dir, toT) > 0.65) {
              bestDist = dist;
              bestTarget = t;
            }
          }
        }
        if (bestTarget) {
          const targetFwd = CSWeb.Math.dirFromAngles(bestTarget.yaw, 0);
          const isBackstab = CSWeb.Math.Vec3.dot(dir, targetFwd) > 0.35;
          const dmg = isBackstab ? w.def.backstabDamage : isSecondary ? w.def.heavyDamage : w.def.damage;
          this.applyDamage(bestTarget, actor, dmg, w.def, false, false);
        }
        return true;
      }

      // Firearms
      if (w.ammo <= 0) {
        actor.fireCooldown = 0.2;
        if (actor.isLocal) CSWeb.Sound.playDryFire();
        if (w.reserve > 0) this.startReload(actor);
        return false;
      }

      w.ammo--;
      actor.fireCooldown = 60 / w.def.rpm;
      actor.muzzleFlash = 1.0;

      const eye = this.getEyePos(actor);
      const listenerPos = this.getEyePos(this.localPlayer);
      const soundDist = actor.isLocal ? 0 : CSWeb.Math.Vec3.dist(eye, listenerPos);
      CSWeb.Sound.playWeaponFire(w.id, soundDist);

      // Compute dynamic spread + spray offset
      const horizSpeed = Math.hypot(actor.vel.x, actor.vel.z);
      let spread = w.def.baseSpread + extraSpread;
      if (w.def.hasScope && actor.isLocal && this.playerFeedback.scopeLevel === 0) {
        spread += w.def.unscopedSpread;
      }
      if (horizSpeed > 0.6) {
        spread += w.def.moveSpread * Math.min(1, horizSpeed / 6.5);
      }
      if (!actor.grounded) {
        spread += w.def.jumpSpread;
      }
      if (actor.crouching) {
        spread *= 0.68;
      }

      let aimPitch = actor.pitch;
      let aimYaw = actor.yaw;

      if (actor.isLocal) {
        const fb = this.playerFeedback;
        const pat = w.def.sprayPattern || [[0, 1]];
        const step = pat[Math.min(fb.sprayCount, pat.length - 1)];
        fb.sprayCount++;
        fb.recoilPitch = Math.min(w.def.recoilMax, fb.recoilPitch + w.def.recoilPerShot * step[1]);
        fb.recoilYaw += w.def.recoilPerShot * step[0] * 0.75;
        fb.recoilKick = 1.0;
        aimPitch += fb.recoilPitch * 0.72;
        aimYaw += fb.recoilYaw * 0.65;
        if (w.def.id === 'awp') fb.scopeLevel = 0; // Unscope on AWP shot
      }

      const sx = (Math.random() - 0.5) * 2 * spread;
      const sy = (Math.random() - 0.5) * 2 * spread;
      const shotDir = CSWeb.Math.dirFromAngles(aimYaw + sx, aimPitch + sy);

      // Muzzle light
      this.flashLight = {
        pos: { x: eye.x + shotDir.x * 0.6, y: eye.y + shotDir.y * 0.6, z: eye.z + shotDir.z * 0.6 },
        color: [1.0, 0.78, 0.36],
        intensity: 6.5,
      };

      this._traceBullet(actor, eye, shotDir, w.def);
      return true;
    }

    _traceBullet(shooter, origin, dir, weaponDef) {
      let maxRange = weaponDef.range;
      let damageMult = 1.0;
      let wallbang = false;

      // 1. Check world AABB hits (supporting up to 1 wallbang penetration)
      let wallDist = maxRange;
      let wallHitNormal = null;
      let firstPenDist = null;
      let firstPenFactor = 1.0;

      const worldHits = [];
      for (const blk of this.map.blocks) {
        const hit = CSWeb.Math.rayAABB(origin, dir, blk, maxRange);
        if (hit) worldHits.push({ t: hit.t, normal: hit.normal, blk });
      }
      worldHits.sort((a, b) => a.t - b.t);

      for (const h of worldHits) {
        if (h.blk.penetrable && weaponDef.penetration > 0.25 && firstPenDist === null) {
          firstPenDist = h.t;
          firstPenFactor = h.blk.penFactor * weaponDef.penetration;
          // Spawn entry impact spark
          const hp = CSWeb.Math.Vec3.add(origin, CSWeb.Math.Vec3.scale(dir, h.t));
          this._spawnImpactParticles(hp, h.normal, [0.75, 0.62, 0.45]);
        } else {
          wallDist = h.t;
          wallHitNormal = h.normal;
          break;
        }
      }

      // 2. Find closest actor hit before wallDist
      let hitActor = null;
      let hitDist = wallDist;
      let isHeadshot = false;

      for (const target of this.actors) {
        if (!target.alive || target.id === shooter.id || target.team === shooter.team) continue;
        if (target.spawnProtect > 0) continue;

        const crouchScale = target.crouching ? 0.72 : 1.0;
        const headCenter = {
          x: target.pos.x,
          y: target.pos.y + (target.crouching ? 1.15 : 1.54),
          z: target.pos.z,
        };
        const headHit = CSWeb.Math.raySphere(origin, dir, headCenter, 0.22, hitDist);
        if (headHit) {
          hitDist = headHit.t;
          hitActor = target;
          isHeadshot = true;
          continue;
        }

        const bodyBox = {
          minX: target.pos.x - 0.30,
          maxX: target.pos.x + 0.30,
          minY: target.pos.y,
          maxY: target.pos.y + 1.38 * crouchScale,
          minZ: target.pos.z - 0.30,
          maxZ: target.pos.z + 0.30,
        };
        const bodyHit = CSWeb.Math.rayAABB(origin, dir, bodyBox, hitDist);
        if (bodyHit) {
          hitDist = bodyHit.t;
          hitActor = target;
          isHeadshot = false;
        }
      }

      const endPoint = CSWeb.Math.Vec3.add(origin, CSWeb.Math.Vec3.scale(dir, hitDist));
      const tracerStart = CSWeb.Math.Vec3.add(origin, CSWeb.Math.Vec3.scale(dir, 0.65));
      this.tracers.push({
        start: tracerStart,
        end: endPoint,
        color: weaponDef.tracerColor || [1, 0.85, 0.4],
        alpha: 0.88,
        life: 0.08,
      });

      if (hitActor) {
        if (firstPenDist !== null && hitDist > firstPenDist) {
          wallbang = true;
          damageMult = Math.max(0.25, firstPenFactor * 1.4);
        }
        const rawDmg = weaponDef.damage * (isHeadshot ? weaponDef.headMult : 1.0) * damageMult;
        this.applyDamage(hitActor, shooter, rawDmg, weaponDef, isHeadshot, wallbang, origin);
        this._spawnImpactParticles(endPoint, { x: -dir.x, y: 0.2, z: -dir.z }, [0.75, 0.1, 0.1]);
      } else if (wallHitNormal) {
        this._spawnImpactParticles(endPoint, wallHitNormal, [0.85, 0.78, 0.62]);
      }
    }

    _spawnImpactParticles(pos, normal, color) {
      for (let i = 0; i < 5; i++) {
        this.particles.push({
          pos: { ...pos },
          vel: {
            x: normal.x * 2.5 + (Math.random() - 0.5) * 3.2,
            y: normal.y * 2.5 + Math.random() * 2.8,
            z: normal.z * 2.5 + (Math.random() - 0.5) * 3.2,
          },
          color,
          size: 0.055 + Math.random() * 0.04,
          alpha: 0.9,
          life: 0.28 + Math.random() * 0.15,
          rx: Math.random() * 3,
          ry: Math.random() * 3,
          unlit: color[0] > 0.8 && color[1] > 0.7,
        });
      }
    }

    applyDamage(victim, attacker, rawDmg, weaponDef, isHeadshot, wallbang = false, hitFromPos = null) {
      if (!victim.alive || victim.spawnProtect > 0) return;

      let dmg = rawDmg;
      const armorEffective = isHeadshot ? victim.hasHelmet : victim.armor > 0;
      if (armorEffective && victim.armor > 0) {
        const pen = weaponDef ? weaponDef.armorPen : 0.75;
        const hpDmg = rawDmg * pen;
        const armorLost = Math.max(1, (rawDmg - hpDmg) * 0.5);
        victim.armor = Math.max(0, Math.round(victim.armor - armorLost));
        dmg = hpDmg;
      }

      const finalDmg = Math.max(1, Math.round(dmg));
      victim.hp -= finalDmg;
      if (attacker) attacker.damageDealt += finalDmg;

      if (attacker && attacker.isLocal) {
        this.playerFeedback.hitmarkerTimer = 0.18;
        this.playerFeedback.hitmarkerHeadshot = isHeadshot;
        CSWeb.Sound.playHitConfirm(isHeadshot, armorEffective);
      }
      if (victim.isLocal) {
        this.playerFeedback.hurtTimer = 0.45;
        CSWeb.Sound.playPlayerHurt(isHeadshot);
        if (hitFromPos) {
          const dx = hitFromPos.x - victim.pos.x;
          const dz = hitFromPos.z - victim.pos.z;
          const angleToSource = Math.atan2(dx, -dz);
          this.playerFeedback.hurtDirAngle = angleToSource - victim.yaw;
        }
      }

      if (victim.hp <= 0) {
        this._handleDeath(victim, attacker, weaponDef, isHeadshot, wallbang);
      }
    }

    _handleDeath(victim, attacker, weaponDef, isHeadshot, wallbang) {
      victim.hp = 0;
      victim.alive = false;
      victim.deaths++;
      victim.deathAnim = 0.05;
      victim.reloadTimer = 0;

      // Drop primary weapon & C4
      if (victim.slots[1] && this.config.mode === 'defusal') {
        this.dropWeaponInSlot(victim, 1, false);
      }
      if (victim.hasC4) {
        victim.hasC4 = false;
        this.bomb.dropped = true;
        this.bomb.pos = { x: victim.pos.x, y: victim.pos.y, z: victim.pos.z };
      }

      if (attacker && attacker.id !== victim.id) {
        attacker.kills++;
        if (this.config.mode === 'defusal') {
          const reward = weaponDef ? (weaponDef.killReward || 300) : 300;
          attacker.money = Math.min(16000, attacker.money + reward);
        }
      }

      this.killfeed.unshift({
        attacker: attacker ? attacker.name : 'C4',
        attackerTeam: attacker ? attacker.team : 'T',
        victim: victim.name,
        victimTeam: victim.team,
        weapon: weaponDef ? weaponDef.shortName : 'C4',
        headshot: isHeadshot,
        wallbang,
        timer: 6.0,
      });
      if (this.killfeed.length > 5) this.killfeed.pop();

      if (this.config.mode !== 'defusal') {
        victim.respawnTimer = 2.2;
        if (this.config.mode === 'deathmatch') {
          const ctKills = this.actors.filter((a) => a.team === 'CT').reduce((s, a) => s + a.kills, 0);
          const tKills = this.actors.filter((a) => a.team === 'T').reduce((s, a) => s + a.kills, 0);
          this.scores.CT = ctKills;
          this.scores.T = tKills;
          if (ctKills >= 30 || tKills >= 30) {
            this._endMatch(ctKills >= 30 ? 'CT' : 'T');
          }
        }
      }
    }

    getBombsiteAt(pos) {
      for (const site of this.map.bombsites) {
        if (pos.x >= site.minX && pos.x <= site.maxX && pos.z >= site.minZ && pos.z <= site.maxZ) {
          return site;
        }
      }
      return null;
    }

    processPlantAction(actor, holding, dt) {
      if (this.config.mode !== 'defusal' || this.roundState !== 'live' || this.bomb.planted) return;
      if (!actor.alive || actor.team !== 'T' || !actor.hasC4) return;
      const site = this.getBombsiteAt(actor.pos);
      if (!site || !holding) {
        if (actor.isLocal) this.bomb.plantProgress = 0;
        return;
      }
      this.bomb.plantProgress += dt / 3.2;
      if (this.bomb.plantProgress >= 1.0) {
        this.bomb.plantProgress = 0;
        this.bomb.planted = true;
        this.bomb.dropped = false;
        this.bomb.siteId = site.id;
        this.bomb.pos = { x: actor.pos.x, y: actor.pos.y, z: actor.pos.z };
        this.bomb.timer = 40.0;
        this.bomb.beepAccum = 0;
        actor.hasC4 = false;
        if (actor.activeSlot === 5) actor.activeSlot = actor.slots[1] ? 1 : 2;
        this.roundState = 'planted';
        CSWeb.Sound.playBombPlanted();
        this.roundBanner = {
          title: 'BOMB HAS BEEN PLANTED',
          subtitle: `EXPLOSION AT SITE ${site.id} IN 40 SECONDS`,
          team: 'T',
          timer: 3.2,
        };
      }
    }

    processDefuseAction(actor, holding, dt) {
      if (this.config.mode !== 'defusal' || this.roundState !== 'planted' || !this.bomb.planted) return;
      if (!actor.alive || actor.team !== 'CT') return;
      const d = CSWeb.Math.Vec3.dist(actor.pos, this.bomb.pos);
      if (d > 2.4 || !holding) {
        if (this.bomb.defuserId === actor.id) {
          this.bomb.defuseProgress = 0;
          this.bomb.defuserId = null;
        }
        return;
      }
      this.bomb.defuserId = actor.id;
      const duration = actor.hasKit ? 5.0 : 10.0;
      this.bomb.defuseProgress += dt / duration;
      if (this.bomb.defuseProgress >= 1.0) {
        this.bomb.defuseProgress = 0;
        this.bomb.planted = false;
        actor.money = Math.min(16000, actor.money + 300);
        CSWeb.Sound.playBombDefused();
        this._endRound('CT', 'BOMB HAS BEEN DEFUSED');
      }
    }

    hasLineOfSight(a, b, checkSmoke = true) {
      const dir = CSWeb.Math.Vec3.sub(b, a);
      const dist = CSWeb.Math.Vec3.len(dir);
      if (dist < 0.01) return true;
      const ndir = CSWeb.Math.Vec3.scale(dir, 1 / dist);

      for (const blk of this.map.blocks) {
        if (blk.isFloor) continue;
        const hit = CSWeb.Math.rayAABB(a, ndir, blk, dist);
        if (hit && hit.t < dist - 0.1) return false;
      }
      if (checkSmoke) {
        for (const s of this.smokes) {
          if (CSWeb.Math.segmentIntersectsSphere(a, b, { x: s.pos.x, y: s.pos.y + 1.3, z: s.pos.z }, s.radius * 0.92)) {
            return false;
          }
        }
      }
      return true;
    }

    _endRound(winner, reason) {
      if (this.roundState === 'round_end' || this.roundState === 'match_end') return;
      this.roundState = 'round_end';
      this.roundTimer = 4.2;
      this.scores[winner]++;

      const loser = winner === 'CT' ? 'T' : 'CT';
      this.lossStreak[winner] = 0;
      this.lossStreak[loser] = Math.min(4, this.lossStreak[loser] + 1);

      const winBonus = reason.includes('DETONATED') || reason.includes('DEFUSED') ? 3500 : 3250;
      const loseBonus = 1400 + this.lossStreak[loser] * 500;
      for (const a of this.actors) {
        const bonus = a.team === winner ? winBonus : loseBonus;
        a.money = Math.min(16000, a.money + bonus);
      }

      const playerWon = winner === this.localPlayer.team;
      CSWeb.Sound.playRoundCue(playerWon);
      this.roundBanner = {
        title: winner === 'CT' ? 'COUNTER-TERRORISTS WIN' : 'TERRORISTS WIN',
        subtitle: reason,
        team: winner,
        timer: 4.0,
      };

      if (this.scores[winner] >= this.config.winRounds) {
        this._endMatch(winner);
      }
    }

    _endMatch(winner) {
      this.roundState = 'match_end';
      this.roundTimer = 999;
      this.roundBanner = {
        title: `${winner === 'CT' ? 'COUNTER-TERRORISTS' : 'TERRORISTS'} VICTORY`,
        subtitle: `FINAL SCORE ${this.scores.CT} - ${this.scores.T}`,
        team: winner,
        timer: 999,
      };
    }

    update(dt) {
      this.time += dt;
      this.flashLight.intensity = Math.max(0, this.flashLight.intensity - dt * 42);

      // Decay feedback timers
      const fb = this.playerFeedback;
      fb.hitmarkerTimer = Math.max(0, fb.hitmarkerTimer - dt);
      fb.hurtTimer = Math.max(0, fb.hurtTimer - dt);
      fb.flashBlind = Math.max(0, fb.flashBlind - dt * 0.42);
      fb.recoilKick = Math.max(0, fb.recoilKick - dt * 6.5);
      fb.inspectTimer = Math.max(0, fb.inspectTimer - dt);
      fb.swayX = CSWeb.Math.lerp(fb.swayX, 0, Math.min(1, dt * 10));
      fb.swayY = CSWeb.Math.lerp(fb.swayY, 0, Math.min(1, dt * 10));

      if (this.roundBanner) {
        this.roundBanner.timer -= dt;
        if (this.roundBanner.timer <= 0) this.roundBanner = null;
      }

      for (let i = this.killfeed.length - 1; i >= 0; i--) {
        this.killfeed[i].timer -= dt;
        if (this.killfeed[i].timer <= 0) this.killfeed.splice(i, 1);
      }

      // 1. Update Round Timer & Defusal Rules
      this._updateRoundState(dt);

      // 2. Process Local Player Input
      this._updateLocalInput(dt);

      // 3. Update AI & Actor Physics
      for (const actor of this.actors) {
        if (!actor.alive) {
          actor.deathAnim = Math.min(1, actor.deathAnim + dt * 3.5);
          if (this.config.mode !== 'defusal') {
            actor.respawnTimer -= dt;
            if (actor.respawnTimer <= 0) {
              this._respawnDM(actor);
            }
          }
          continue;
        }

        if (actor.spawnProtect > 0) actor.spawnProtect = Math.max(0, actor.spawnProtect - dt);
        actor.fireCooldown = Math.max(0, actor.fireCooldown - dt);
        actor.muzzleFlash = Math.max(0, actor.muzzleFlash - dt * 14);

        if (actor.reloadTimer > 0) {
          actor.reloadTimer -= dt;
          if (actor.reloadTimer <= 0) {
            actor.reloadTimer = 0;
            const w = this.getActiveWeapon(actor);
            if (w && w.def.magSize > 0) {
              const need = w.def.magSize - w.ammo;
              const take = Math.min(need, w.reserve);
              w.ammo += take;
              w.reserve -= take;
            }
          }
        }

        if (!actor.isLocal) {
          this.botAI.updateBot(actor, dt);
        }

        if (this.roundState !== 'freeze') {
          this._updateActorPhysics(actor, dt);
        }
      }

      // 4. Dropped Weapons & C4 Pickups
      this._updateDrops(dt);

      // 5. Grenades, Smokes, Tracers, Particles
      this._updateProjectiles(dt);

      // 6. Render 3D Frame + Update HUD
      this._renderScene();
      if (this.ui) this.ui.updateHUD(this);
    }

    _respawnDM(actor) {
      const sp = this.map.spawns.DM[Math.floor(Math.random() * this.map.spawns.DM.length)];
      actor.pos = { x: sp.x, y: sp.y, z: sp.z };
      actor.vel = { x: 0, y: 0, z: 0 };
      actor.yaw = sp.yaw;
      actor.pitch = 0;
      actor.alive = true;
      actor.hp = 100;
      actor.armor = 100;
      actor.hasHelmet = true;
      actor.spawnProtect = 1.4;
      for (const s of [1, 2]) {
        if (actor.slots[s]) {
          actor.slots[s].ammo = actor.slots[s].def.magSize;
          actor.slots[s].reserve = actor.slots[s].def.reserveMax;
        }
      }
      if (!actor.isLocal && actor.ai) {
        actor.ai.seenTimer = 0;
        actor.ai.path = [];
      }
    }

    _updateRoundState(dt) {
      if (this.config.mode !== 'defusal') {
        if (this.config.mode === 'deathmatch' && this.roundState === 'live') {
          this.roundTimer -= dt;
          if (this.roundTimer <= 0) {
            this._endMatch(this.scores.CT >= this.scores.T ? 'CT' : 'T');
          }
        }
        return;
      }

      if (this.roundState === 'freeze') {
        this.roundTimer -= dt;
        if (this.roundTimer <= 0) {
          this.roundState = 'live';
          this.roundTimer = 115.0;
          CSWeb.Sound.playRoundCue(true);
        }
        return;
      }

      if (this.roundState === 'round_end') {
        this.roundTimer -= dt;
        if (this.roundTimer <= 0) {
          this.roundNum++;
          this.startRound(false);
        }
        return;
      }

      if (this.roundState === 'match_end') return;

      this.buyTimer = Math.max(0, this.buyTimer - dt);

      const ctAlive = this.actors.some((a) => a.team === 'CT' && a.alive);
      const tAlive = this.actors.some((a) => a.team === 'T' && a.alive);

      if (this.roundState === 'live') {
        this.roundTimer -= dt;
        if (!tAlive) {
          this._endRound('CT', 'ALL TERRORISTS ELIMINATED');
          return;
        }
        if (!ctAlive) {
          this._endRound('T', 'ALL COUNTER-TERRORISTS ELIMINATED');
          return;
        }
        if (this.roundTimer <= 0) {
          this._endRound('CT', 'TIME EXPIRED — BOMBSITES DEFENDED');
          return;
        }
      } else if (this.roundState === 'planted') {
        this.bomb.timer -= dt;
        const interval = this.bomb.timer < 5 ? 0.18 : this.bomb.timer < 12 ? 0.35 : 0.75;
        this.bomb.beepAccum += dt;
        this.bomb.blinkOn = (this.bomb.beepAccum % interval) < 0.1;
        if (this.bomb.beepAccum >= interval) {
          this.bomb.beepAccum = 0;
          CSWeb.Sound.playBombBeep(this.bomb.timer < 10);
        }
        if (this.bomb.timer <= 0) {
          this.bomb.planted = false;
          this._triggerExplosion(this.bomb.pos, 18.0, 420, null, 'C4');
          this._endRound('T', 'TARGET HAS BEEN DESTROYED');
          return;
        }
        if (!ctAlive) {
          this._endRound('T', 'ALL COUNTER-TERRORISTS ELIMINATED');
        }
      }
    }

    _updateLocalInput(dt) {
      const p = this.localPlayer;
      if (!p || !p.alive) {
        // Spectate surviving teammate if dead
        const mate = this.actors.find((a) => a.alive && a.team === p.team) || this.actors.find((a) => a.alive);
        this.spectateId = mate ? mate.id : null;
        return;
      }

      // Keyboard fallback look (Arrow keys)
      if (!this.paused) {
        const turnSpeed = 2.3;
        if (this.keys.ArrowLeft) p.yaw -= turnSpeed * dt;
        if (this.keys.ArrowRight) p.yaw += turnSpeed * dt;
        if (this.keys.ArrowUp) p.pitch = CSWeb.Math.clamp(p.pitch + turnSpeed * 0.7 * dt, -1.48, 1.48);
        if (this.keys.ArrowDown) p.pitch = CSWeb.Math.clamp(p.pitch - turnSpeed * 0.7 * dt, -1.48, 1.48);
      }

      if (this.paused) {
        p.moveInput = { f: 0, s: 0, jump: false, crouch: false, walk: false };
        return;
      }

      const f = (this.keys.KeyW ? 1 : 0) - (this.keys.KeyS ? 1 : 0);
      const s = (this.keys.KeyD ? 1 : 0) - (this.keys.KeyA ? 1 : 0);
      p.moveInput = {
        f,
        s,
        jump: !!this.keys.Space,
        crouch: !!(this.keys.ControlLeft || this.keys.ControlRight || this.keys.KeyC),
        walk: !!(this.keys.ShiftLeft || this.keys.ShiftRight),
      };

      // Recoil recovery when not actively shooting
      const activeW = this.getActiveWeapon(p);
      const fb = this.playerFeedback;
      if (!this.mouseDown || (activeW && !activeW.def.automatic)) {
        const rec = activeW && activeW.def.recoilRecovery ? activeW.def.recoilRecovery : 0.35;
        fb.recoilPitch = CSWeb.Math.approach(fb.recoilPitch, 0, rec * dt);
        fb.recoilYaw = CSWeb.Math.approach(fb.recoilYaw, 0, rec * dt);
        if (fb.recoilPitch < 0.005) fb.sprayCount = 0;
      }

      // Continuous firing for automatic weapons
      if (this.mouseDown && activeW && activeW.def.automatic) {
        this.fireWeapon(p, 0, false);
      }

      // Hold E to Plant / Defuse
      if (this.keys.KeyE) {
        if (p.team === 'T' && p.hasC4 && !this.bomb.planted && this.getBombsiteAt(p.pos)) {
          this.processPlantAction(p, true, dt);
        } else if (p.team === 'CT' && this.bomb.planted) {
          this.processDefuseAction(p, true, dt);
        }
      } else {
        this.processPlantAction(p, false, dt);
        if (this.bomb.defuserId === p.id) this.processDefuseAction(p, false, dt);
      }
    }

    _updateActorPhysics(actor, dt) {
      actor.crouching = !!actor.moveInput.crouch;
      const targetEye = actor.crouching ? CROUCH_EYE : STAND_EYE;
      actor.eyeHeight = CSWeb.Math.lerp(actor.eyeHeight, targetEye, Math.min(1, dt * 14));

      const w = this.getActiveWeapon(actor);
      let topSpeed = w && w.def.moveSpeed ? w.def.moveSpeed : 6.4;
      if (actor.isLocal && this.playerFeedback.scopeLevel > 0) topSpeed *= 0.62;
      if (actor.crouching) topSpeed *= 0.46;
      else if (actor.moveInput.walk) topSpeed *= 0.54;

      const sinY = Math.sin(actor.yaw);
      const cosY = Math.cos(actor.yaw);
      let moveX = sinY * actor.moveInput.f + cosY * actor.moveInput.s;
      let moveZ = -cosY * actor.moveInput.f + sinY * actor.moveInput.s;
      const mLen = Math.hypot(moveX, moveZ);
      if (mLen > 1e-4) {
        moveX /= mLen;
        moveZ /= mLen;
      }

      const accel = actor.grounded ? 52.0 : 14.0;
      const targetVX = moveX * topSpeed;
      const targetVZ = moveZ * topSpeed;
      actor.vel.x = CSWeb.Math.approach(actor.vel.x, targetVX, accel * dt);
      actor.vel.z = CSWeb.Math.approach(actor.vel.z, targetVZ, accel * dt);

      if (actor.grounded && actor.moveInput.jump) {
        actor.vel.y = JUMP_VEL;
        actor.grounded = false;
      }
      actor.vel.y -= GRAVITY * dt;

      // Move X/Z with sliding & step-up climbing
      const height = actor.crouching ? CROUCH_HEIGHT : STAND_HEIGHT;
      actor.pos.x += actor.vel.x * dt;
      this._resolveHorizontal(actor, height, 'x');
      actor.pos.z += actor.vel.z * dt;
      this._resolveHorizontal(actor, height, 'z');

      // Move Y and ground check
      actor.pos.y += actor.vel.y * dt;
      this._resolveVertical(actor, height);

      actor.moveSpeed = Math.hypot(actor.vel.x, actor.vel.z);

      // Footsteps & Viewmodel Bob
      if (actor.grounded && actor.moveSpeed > 3.6 && !actor.moveInput.walk && !actor.crouching) {
        actor.footstepAccum += actor.moveSpeed * dt;
        if (actor.footstepAccum >= 2.35) {
          actor.footstepAccum = 0;
          const d = actor.isLocal ? 0 : CSWeb.Math.Vec3.dist(actor.pos, this.localPlayer.pos);
          CSWeb.Sound.playFootstep(d);
        }
      }

      if (actor.isLocal) {
        const fb = this.playerFeedback;
        if (actor.grounded && actor.moveSpeed > 0.4) {
          fb.bobPhase += actor.moveSpeed * dt * 2.1;
          fb.bobAmp = CSWeb.Math.lerp(fb.bobAmp, Math.min(1, actor.moveSpeed / 6.2), dt * 10);
        } else {
          fb.bobAmp = CSWeb.Math.lerp(fb.bobAmp, 0, dt * 10);
        }
      }
    }

    _resolveHorizontal(actor, height, axis) {
      const r = PLAYER_RADIUS;
      for (const b of this.map.blocks) {
        if (actor.pos.x + r <= b.minX || actor.pos.x - r >= b.maxX) continue;
        if (actor.pos.z + r <= b.minZ || actor.pos.z - r >= b.maxZ) continue;
        if (actor.pos.y >= b.maxY - 0.001 || actor.pos.y + height <= b.minY + 0.001) continue;

        // Allow smooth step-up onto ramps/stairs <= 0.45m
        const stepDiff = b.maxY - actor.pos.y;
        if (actor.grounded && stepDiff > 0 && stepDiff <= 0.45) {
          actor.pos.y = b.maxY;
          continue;
        }

        if (axis === 'x') {
          if (actor.vel.x > 0) actor.pos.x = b.minX - r - 0.001;
          else if (actor.vel.x < 0) actor.pos.x = b.maxX + r + 0.001;
          actor.vel.x = 0;
        } else {
          if (actor.vel.z > 0) actor.pos.z = b.minZ - r - 0.001;
          else if (actor.vel.z < 0) actor.pos.z = b.maxZ + r + 0.001;
          actor.vel.z = 0;
        }
      }
    }

    _resolveVertical(actor, height) {
      const r = PLAYER_RADIUS;
      actor.grounded = false;
      for (const b of this.map.blocks) {
        if (actor.pos.x + r <= b.minX || actor.pos.x - r >= b.maxX) continue;
        if (actor.pos.z + r <= b.minZ || actor.pos.z - r >= b.maxZ) continue;
        if (actor.pos.y < b.maxY && actor.pos.y + height > b.minY) {
          if (actor.vel.y <= 0 && actor.pos.y >= b.maxY - 0.55) {
            actor.pos.y = b.maxY;
            actor.vel.y = 0;
            actor.grounded = true;
          } else if (actor.vel.y > 0 && actor.pos.y + height <= b.minY + 0.55) {
            actor.pos.y = b.minY - height - 0.001;
            actor.vel.y = 0;
          }
        }
      }
    }

    _updateDrops(dt) {
      for (let i = this.drops.length - 1; i >= 0; i--) {
        const d = this.drops[i];
        d.pickupDelay = Math.max(0, d.pickupDelay - dt);
        if (d.pickupDelay > 0) continue;

        for (const a of this.actors) {
          if (!a.alive) continue;
          if (CSWeb.Math.Vec3.distXZ(a.pos, d.pos) < 1.25 && Math.abs(a.pos.y - d.pos.y) < 1.2) {
            const def = CSWeb.Weapons.WEAPONS[d.weaponId];
            if (def && !a.slots[def.slot]) {
              a.slots[def.slot] = { id: def.id, def, ammo: d.ammo, reserve: d.reserve };
              if (def.slot === 1) a.activeSlot = 1;
              if (a.isLocal) CSWeb.Sound.playSwitch();
              this.drops.splice(i, 1);
              break;
            }
          }
        }
      }

      if (this.bomb.dropped && !this.bomb.planted) {
        for (const a of this.actors) {
          if (!a.alive || a.team !== 'T') continue;
          if (CSWeb.Math.Vec3.distXZ(a.pos, this.bomb.pos) < 1.4) {
            this.bomb.dropped = false;
            a.hasC4 = true;
            if (a.isLocal) CSWeb.Sound.playSwitch();
            break;
          }
        }
      }
    }

    _updateProjectiles(dt) {
      for (let i = this.grenades.length - 1; i >= 0; i--) {
        const g = this.grenades[i];
        g.fuse -= dt;
        g.rot += dt * 7;
        g.vel.y -= GRAVITY * 0.72 * dt;

        const nextPos = {
          x: g.pos.x + g.vel.x * dt,
          y: g.pos.y + g.vel.y * dt,
          z: g.pos.z + g.vel.z * dt,
        };

        // Bounce off blocks
        for (const b of this.map.blocks) {
          if (nextPos.x > b.minX - 0.1 && nextPos.x < b.maxX + 0.1 &&
              nextPos.y > b.minY - 0.1 && nextPos.y < b.maxY + 0.1 &&
              nextPos.z > b.minZ - 0.1 && nextPos.z < b.maxZ + 0.1) {
            if (g.pos.y >= b.maxY) {
              nextPos.y = b.maxY + 0.1;
              g.vel.y = Math.abs(g.vel.y) * 0.42;
              g.vel.x *= 0.72;
              g.vel.z *= 0.72;
            } else if (g.pos.x <= b.minX || g.pos.x >= b.maxX) {
              g.vel.x *= -0.5;
              nextPos.x = g.pos.x;
            } else {
              g.vel.z *= -0.5;
              nextPos.z = g.pos.z;
            }
          }
        }
        g.pos = nextPos;

        if (g.fuse <= 0) {
          const owner = this.actors.find((a) => a.id === g.ownerId) || null;
          if (g.type === 'he') {
            this._triggerExplosion(g.pos, 7.8, 96, owner, 'HE Grenade');
          } else if (g.type === 'flash') {
            this._triggerFlashbang(g.pos);
          } else if (g.type === 'smoke') {
            this._spawnSmoke(g.pos);
          }
          this.grenades.splice(i, 1);
        }
      }

      for (let i = this.smokes.length - 1; i >= 0; i--) {
        const s = this.smokes[i];
        s.life -= dt;
        s.radius = CSWeb.Math.lerp(s.radius, 4.3, dt * 3.5);
        s.alpha = s.life < 2.5 ? Math.max(0, s.life / 2.5) * 0.88 : 0.88;
        if (s.life <= 0) this.smokes.splice(i, 1);
      }

      for (let i = this.tracers.length - 1; i >= 0; i--) {
        this.tracers[i].life -= dt;
        this.tracers[i].alpha = Math.max(0, this.tracers[i].life / 0.08);
        if (this.tracers[i].life <= 0) this.tracers.splice(i, 1);
      }

      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life -= dt;
        p.vel.y -= 12 * dt;
        p.pos.x += p.vel.x * dt;
        p.pos.y = Math.max(0.02, p.pos.y + p.vel.y * dt);
        p.pos.z += p.vel.z * dt;
        p.alpha = Math.max(0, p.life * 2.5);
        if (p.life <= 0) this.particles.splice(i, 1);
      }
    }

    _triggerExplosion(pos, radius, maxDmg, owner, label) {
      const distPlayer = CSWeb.Math.Vec3.dist(pos, this.localPlayer.pos);
      CSWeb.Sound.playExplosion(distPlayer);
      this.flashLight = { pos: { ...pos, y: pos.y + 0.8 }, color: [1.0, 0.55, 0.15], intensity: 28 };

      for (let i = 0; i < 18; i++) {
        this.particles.push({
          pos: { ...pos, y: pos.y + 0.3 },
          vel: {
            x: (Math.random() - 0.5) * 14,
            y: 3 + Math.random() * 10,
            z: (Math.random() - 0.5) * 14,
          },
          color: i % 2 === 0 ? [1.0, 0.65, 0.15] : [0.35, 0.32, 0.30],
          size: 0.18 + Math.random() * 0.24,
          alpha: 1.0,
          life: 0.55 + Math.random() * 0.35,
          rx: Math.random() * 3,
          ry: Math.random() * 3,
          unlit: i % 2 === 0,
        });
      }

      const wFake = { shortName: label, armorPen: 0.65, killReward: 300 };
      for (const a of this.actors) {
        if (!a.alive) continue;
        const d = CSWeb.Math.Vec3.dist(pos, { x: a.pos.x, y: a.pos.y + 0.9, z: a.pos.z });
        if (d < radius && this.hasLineOfSight({ ...pos, y: pos.y + 0.35 }, { x: a.pos.x, y: a.pos.y + 1.0, z: a.pos.z }, false)) {
          const dmg = maxDmg * (1 - d / radius);
          this.applyDamage(a, owner, dmg, wFake, false, false, pos);
        }
      }
    }

    _triggerFlashbang(pos) {
      const lp = this.localPlayer;
      if (lp && lp.alive) {
        const eye = this.getEyePos(lp);
        const d = CSWeb.Math.Vec3.dist(pos, eye);
        if (d < 28 && this.hasLineOfSight(pos, eye, false)) {
          const look = CSWeb.Math.dirFromAngles(lp.yaw, lp.pitch);
          const toFlash = CSWeb.Math.Vec3.normalize(CSWeb.Math.Vec3.sub(pos, eye));
          const facing = Math.max(0.18, (CSWeb.Math.Vec3.dot(look, toFlash) + 1) * 0.5);
          const intensity = CSWeb.Math.clamp((1 - d / 28) * facing * 1.45, 0.15, 1.0);
          this.playerFeedback.flashBlind = Math.max(this.playerFeedback.flashBlind, intensity * 1.25);
          CSWeb.Sound.playFlashbang(intensity);
        } else {
          CSWeb.Sound.playFlashbang(0.15);
        }
      }
      // Blind bots briefly
      for (const a of this.actors) {
        if (!a.isLocal && a.alive && a.ai) {
          const d = CSWeb.Math.Vec3.dist(pos, this.getEyePos(a));
          if (d < 20 && this.hasLineOfSight(pos, this.getEyePos(a), false)) {
            a.ai.seenTimer = -1.6;
          }
        }
      }
    }

    _spawnSmoke(pos) {
      CSWeb.Sound.playSmokeHiss(CSWeb.Math.Vec3.dist(pos, this.localPlayer.pos));
      const puffs = [];
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2;
        const r = i === 0 ? 0 : 1.3;
        puffs.push({
          ox: Math.cos(ang) * r,
          oy: 1.1 + (i % 3) * 0.55,
          oz: Math.sin(ang) * r,
          scale: i === 0 ? 1.15 : 0.82,
        });
      }
      this.smokes.push({
        pos: { ...pos },
        radius: 1.2,
        alpha: 0.88,
        life: 16.0,
        puffs,
      });
    }

    _renderScene() {
      const camActor = this.localPlayer.alive
        ? this.localPlayer
        : (this.actors.find((a) => a.id === this.spectateId && a.alive) || this.localPlayer);

      const camPos = this.getEyePos(camActor);
      const fb = this.playerFeedback;
      const scoped = camActor.isLocal && fb.scopeLevel > 0;
      const fovDeg = scoped ? (fb.scopeLevel === 1 ? 38 : 16) : 78;

      const activeW = this.getActiveWeapon(camActor);
      const reloadProg = camActor.reloadTimer > 0 && camActor.reloadDuration > 0
        ? 1 - camActor.reloadTimer / camActor.reloadDuration
        : 0;

      this.renderer.render({
        time: this.time,
        fovDeg,
        camPos,
        camYaw: camActor.yaw + (camActor.isLocal ? fb.recoilYaw * 0.25 : 0),
        camPitch: CSWeb.Math.clamp(camActor.pitch + (camActor.isLocal ? fb.recoilPitch * 0.45 : 0), -1.49, 1.49),
        actors: this.actors.filter((a) => a.id !== camActor.id),
        drops: this.drops,
        bomb: this.bomb,
        grenades: this.grenades,
        smokes: this.smokes,
        tracers: this.tracers,
        particles: this.particles,
        flashLight: this.flashLight,
        hideViewmodel: scoped || !camActor.alive,
        viewmodel: activeW ? {
          team: camActor.team,
          viewmodel: activeW.def.viewmodel,
          bobPhase: fb.bobPhase,
          bobAmp: fb.bobAmp,
          recoilKick: fb.recoilKick,
          reloadProgress: reloadProg,
          inspectProgress: fb.inspectTimer > 0 ? 1 - fb.inspectTimer / 1.1 : 0,
          muzzleFlash: camActor.muzzleFlash,
          swayX: fb.swayX,
          swayY: fb.swayY,
        } : null,
      });
    }
  }

  CSWeb.GameEngine = GameEngine;
})(window);
