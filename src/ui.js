(function (root) {
  'use strict';

  const CSWeb = (root.CSWeb = root.CSWeb || {});

  function safeLockPointer(canvas) {
    try {
      const res = canvas && canvas.requestPointerLock && canvas.requestPointerLock();
      if (res && typeof res.catch === 'function') {
        res.catch(() => {});
      }
    } catch (_) {}
  }

  class UIController {
    constructor() {
      this.els = {
        hud: document.getElementById('hud'),
        minimap: document.getElementById('minimap-canvas'),
        zoneCallout: document.getElementById('zone-callout'),
        buyZoneBadge: document.getElementById('buy-zone-badge'),
        ctStrip: document.getElementById('ct-strip'),
        tStrip: document.getElementById('t-strip'),
        scoreCt: document.getElementById('score-ct'),
        scoreT: document.getElementById('score-t'),
        roundClock: document.getElementById('round-clock'),
        roundSub: document.getElementById('round-sublabel'),
        bombBadge: document.getElementById('bomb-hud-badge'),
        killfeed: document.getElementById('killfeed'),
        crosshair: document.getElementById('crosshair'),
        hitmarker: document.getElementById('hitmarker'),
        spectateBanner: document.getElementById('spectate-banner'),
        spectateName: document.getElementById('spectate-name'),
        actionHint: document.getElementById('action-hint'),
        progressBox: document.getElementById('progress-box'),
        progressLabel: document.getElementById('progress-label'),
        progressFill: document.getElementById('progress-fill'),
        roundBanner: document.getElementById('round-banner'),
        bannerTitle: document.getElementById('banner-title'),
        bannerSub: document.getElementById('banner-sub'),
        hudMoney: document.getElementById('hud-money'),
        hudGearIcons: document.getElementById('hud-gear-icons'),
        hudHp: document.getElementById('hud-hp'),
        hudArmor: document.getElementById('hud-armor'),
        hudArmorIcon: document.getElementById('hud-armor-icon'),
        slotList: document.getElementById('slot-list'),
        hudWeaponName: document.getElementById('hud-weapon-name'),
        hudAmmo: document.getElementById('hud-ammo'),
        hudReserve: document.getElementById('hud-reserve'),
        lockHint: document.getElementById('lock-hint'),
        flashOverlay: document.getElementById('flash-overlay'),
        hurtOverlay: document.getElementById('hurt-overlay'),
        scopeOverlay: document.getElementById('scope-overlay'),
        buyMenu: document.getElementById('buy-menu'),
        buyGrid: document.getElementById('buy-grid'),
        buyCash: document.getElementById('buy-cash'),
        buyStatus: document.getElementById('buy-status-msg'),
        scoreboard: document.getElementById('scoreboard'),
        sbScore: document.getElementById('sb-score'),
        sbCtBody: document.getElementById('sb-ct-body'),
        sbTBody: document.getElementById('sb-t-body'),
        mainMenu: document.getElementById('main-menu'),
        pauseMenu: document.getElementById('pause-menu'),
      };
      this.mapCtx = this.els.minimap.getContext('2d');
      this.buyOpen = false;
      this.scoreboardOpen = false;
      this.pauseOpen = false;
      this.game = null;
    }

    bindLobby(game, onStart) {
      this.game = game;
      const modeBtns = document.querySelectorAll('#opt-mode button');
      const teamBtns = document.querySelectorAll('#opt-team button');
      let selectedMode = 'defusal';
      let selectedTeam = 'CT';

      modeBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          modeBtns.forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          selectedMode = btn.dataset.val;
        });
      });

      teamBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          teamBtns.forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          selectedTeam = btn.dataset.val;
        });
      });

      const sensSlider = document.getElementById('opt-sens');
      const sensVal = document.getElementById('sens-val');
      sensSlider.addEventListener('input', () => {
        sensVal.textContent = Number(sensSlider.value).toFixed(1);
      });

      const volSlider = document.getElementById('opt-vol');
      const volVal = document.getElementById('vol-val');
      volSlider.addEventListener('input', () => {
        volVal.textContent = `${volSlider.value}%`;
        CSWeb.Sound.setVolume(Number(volSlider.value) / 100);
      });

      document.getElementById('btn-play').addEventListener('click', () => {
        CSWeb.Sound.init();
        const cfg = {
          mode: selectedMode,
          playerTeam: selectedTeam,
          difficulty: document.getElementById('opt-diff').value,
          teamSize: Number(document.getElementById('opt-size').value),
          winRounds: Number(document.getElementById('opt-rounds').value),
          sensitivity: Number(sensSlider.value) * 0.001,
          crosshair: {
            ...game.config.crosshair,
            color: document.getElementById('opt-ch-color').value,
          },
        };
        CSWeb.Sound.setVolume(Number(volSlider.value) / 100);
        this.els.mainMenu.classList.add('hidden');
        this.els.hud.classList.remove('hidden');
        onStart(cfg);
      });

      // Pause menu controls
      const pSens = document.getElementById('pause-sens');
      const pSensVal = document.getElementById('pause-sens-val');
      pSens.addEventListener('input', () => {
        pSensVal.textContent = Number(pSens.value).toFixed(1);
        game.config.sensitivity = Number(pSens.value) * 0.001;
      });

      const pVol = document.getElementById('pause-vol');
      const pVolVal = document.getElementById('pause-vol-val');
      pVol.addEventListener('input', () => {
        pVolVal.textContent = `${pVol.value}%`;
        CSWeb.Sound.setVolume(Number(pVol.value) / 100);
      });

      document.getElementById('btn-resume').addEventListener('click', () => {
        this.setPauseOpen(false);
        safeLockPointer(game.renderer.canvas);
      });

      document.getElementById('btn-switch-team').addEventListener('click', () => {
        const nextTeam = game.config.playerTeam === 'CT' ? 'T' : 'CT';
        this.setPauseOpen(false);
        game.startMatch({ ...game.config, playerTeam: nextTeam });
        safeLockPointer(game.renderer.canvas);
      });

      document.getElementById('btn-restart').addEventListener('click', () => {
        this.setPauseOpen(false);
        game.startMatch(game.config);
        safeLockPointer(game.renderer.canvas);
      });

      document.getElementById('btn-main-menu').addEventListener('click', () => {
        this.setPauseOpen(false);
        this.setBuyOpen(false);
        game.stopMatch();
        this.els.hud.classList.add('hidden');
        this.els.mainMenu.classList.remove('hidden');
      });

      document.getElementById('btn-close-buy').addEventListener('click', () => {
        this.setBuyOpen(false);
        safeLockPointer(game.renderer.canvas);
      });

      document.getElementById('btn-autobuy').addEventListener('click', () => {
        this.autoBuy(game);
      });
    }

    autoBuy(game) {
      const p = game.localPlayer;
      if (!p) return;
      if (p.money >= 1000) {
        game.purchaseItem(p, 'helmet');
      } else if (p.money >= 650 && p.armor < 100) {
        game.purchaseItem(p, 'kevlar');
      }
      if (!p.slots[1]) {
        game.purchaseItem(p, p.team === 'CT' ? 'm4a1s' : 'ak47');
        if (!p.slots[1]) game.purchaseItem(p, 'mp9');
      }
      if (p.team === 'CT') game.purchaseItem(p, 'kit');
      game.purchaseItem(p, 'he');
      game.purchaseItem(p, 'smoke');
      this.renderBuyMenu(game);
    }

    setBuyOpen(open) {
      this.buyOpen = open;
      this.els.buyMenu.classList.toggle('hidden', !open);
      if (open && this.game) {
        document.exitPointerLock?.();
        this.renderBuyMenu(this.game);
      }
    }

    setScoreboardOpen(open) {
      this.scoreboardOpen = open;
      this.els.scoreboard.classList.toggle('hidden', !open);
      if (open && this.game) this.renderScoreboard(this.game);
    }

    setPauseOpen(open) {
      this.pauseOpen = open;
      this.els.pauseMenu.classList.toggle('hidden', !open);
      if (this.game) {
        this.game.paused = open || this.buyOpen;
        if (open) {
          document.exitPointerLock?.();
          const s = (this.game.config.sensitivity * 1000).toFixed(1);
          document.getElementById('pause-sens').value = s;
          document.getElementById('pause-sens-val').textContent = s;
        }
      }
    }

    renderBuyMenu(game) {
      const p = game.localPlayer;
      if (!p) return;
      this.els.buyCash.textContent = `$${p.money.toLocaleString()}`;
      const canBuy = game.canBuy(p);
      this.els.buyStatus.textContent = canBuy
        ? 'Select equipment or press [1]-[9] / [F1] Auto-Buy'
        : 'Cannot buy right now (return to spawn during Buy Phase)';

      const items = CSWeb.Weapons.BUY_CATALOG.filter(
        (it) => it.team === 'BOTH' || it.team === p.team || game.config.mode !== 'defusal'
      );

      this.els.buyGrid.innerHTML = '';
      items.forEach((it, idx) => {
        const price = game.config.mode === 'defusal' ? it.price : 0;
        const canAfford = canBuy && p.money >= price && p.alive;
        const btn = document.createElement('button');
        btn.className = `buy-card${canAfford ? '' : ' disabled'}`;
        btn.innerHTML = `
          <div class="buy-card-top">
            <span class="buy-key">${idx < 9 ? idx + 1 : it.key}</span>
            <span class="buy-cat">${it.cat}</span>
          </div>
          <div class="buy-name">${it.label}</div>
          <div class="buy-desc">${it.desc}</div>
          <div class="buy-price">${price === 0 ? 'FREE' : '$' + price}</div>
        `;
        btn.addEventListener('click', () => {
          const res = game.purchaseItem(p, it.id);
          this.els.buyStatus.textContent = res.msg;
          this.renderBuyMenu(game);
        });
        this.els.buyGrid.appendChild(btn);
      });
    }

    handleBuyHotkey(game, digit) {
      if (!this.buyOpen) return false;
      const p = game.localPlayer;
      const items = CSWeb.Weapons.BUY_CATALOG.filter(
        (it) => it.team === 'BOTH' || it.team === p.team || game.config.mode !== 'defusal'
      );
      const item = items[digit - 1];
      if (!item) return false;
      const res = game.purchaseItem(p, item.id);
      this.els.buyStatus.textContent = res.msg;
      this.renderBuyMenu(game);
      return true;
    }

    renderScoreboard(game) {
      this.els.sbScore.textContent = `CT ${game.scores.CT} : ${game.scores.T} T`;
      const fillBody = (tbody, team) => {
        const list = game.actors
          .filter((a) => a.team === team)
          .sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
        tbody.innerHTML = '';
        for (const a of list) {
          const tr = document.createElement('tr');
          if (!a.alive) tr.classList.add('sb-row-dead');
          if (a.isLocal) tr.classList.add('sb-row-you');
          tr.innerHTML = `
            <td>${a.name}${a.alive ? '' : ' (DEAD)'}</td>
            <td>${a.kills}</td>
            <td>${a.deaths}</td>
            <td>${a.assists}</td>
            <td>${a.damageDealt}</td>
            <td>$${a.money}</td>
          `;
          tbody.appendChild(tr);
        }
      };
      fillBody(this.els.sbCtBody, 'CT');
      fillBody(this.els.sbTBody, 'T');
    }

    updateHUD(game) {
      const p = game.localPlayer;
      if (!p) return;
      const viewActor = p.alive ? p : (game.actors.find((a) => a.id === game.spectateId && a.alive) || p);

      // Clock & Scores
      this.els.scoreCt.textContent = game.scores.CT;
      this.els.scoreT.textContent = game.scores.T;
      const secs = Math.max(0, Math.ceil(game.bomb.planted ? game.bomb.timer : game.roundTimer));
      const mm = Math.floor(secs / 60);
      const ss = String(secs % 60).padStart(2, '0');
      this.els.roundClock.textContent = `${mm}:${ss}`;
      this.els.roundSub.textContent = game.config.mode === 'defusal'
        ? (game.roundState === 'freeze' ? `ROUND ${game.roundNum} • BUY` : `ROUND ${game.roundNum}`)
        : game.config.mode.toUpperCase();
      this.els.bombBadge.classList.toggle('hidden', !game.bomb.planted);

      // Team Alive Strips
      const renderStrip = (el, team) => {
        const mates = game.actors.filter((a) => a.team === team);
        el.innerHTML = mates.map((a) =>
          `<div class="avatar-pip${a.alive ? '' : ' dead'}${a.isLocal ? ' you' : ''}">
             <div class="avatar-pip-hp" style="height:${a.alive ? Math.max(12, a.hp * 0.28) : 0}px"></div>
           </div>`
        ).join('');
      };
      renderStrip(this.els.ctStrip, 'CT');
      renderStrip(this.els.tStrip, 'T');

      // Killfeed
      this.els.killfeed.innerHTML = game.killfeed.map((k) => {
        const mine = k.attacker === 'YOU' || k.victim === 'YOU';
        return `<div class="kf-item${mine ? ' mine' : ''}">
          <span class="kf-${k.attackerTeam.toLowerCase()}">${k.attacker}</span>
          <span class="kf-weapon">${k.weapon}${k.wallbang ? ' [WB]' : ''}</span>
          ${k.headshot ? '<span class="kf-hs">[HS]</span>' : ''}
          <span class="kf-${k.victimTeam.toLowerCase()}">${k.victim}</span>
        </div>`;
      }).join('');

      // Zone Callout & Buy Zone Badge
      let closestCallout = 'MID';
      let minDist = Infinity;
      for (const c of game.map.callouts) {
        const d = Math.hypot(viewActor.pos.x - c.x, viewActor.pos.z - c.z);
        if (d < minDist) {
          minDist = d;
          closestCallout = c.label;
        }
      }
      this.els.zoneCallout.textContent = closestCallout;
      this.els.buyZoneBadge.classList.toggle('hidden', !(p.alive && game.canBuy(p) && game.config.mode === 'defusal'));

      // Vitals & Cash
      this.els.hudMoney.textContent = `$${p.money.toLocaleString()}`;
      const gearTags = [];
      if (p.hasHelmet) gearTags.push('HELMET');
      if (p.hasKit) gearTags.push('KIT');
      if (p.hasC4) gearTags.push('C4');
      this.els.hudGearIcons.textContent = gearTags.join(' • ');
      this.els.hudHp.textContent = Math.max(0, Math.ceil(viewActor.hp));
      this.els.hudArmor.textContent = viewActor.armor;
      this.els.hudArmorIcon.style.opacity = viewActor.hasHelmet ? '1' : '0.55';

      // Weapon & Slots
      const activeW = game.getActiveWeapon(viewActor);
      this.els.hudWeaponName.textContent = activeW ? activeW.def.name.toUpperCase() : 'UNARMED';
      if (activeW && activeW.def.magSize > 0) {
        this.els.hudAmmo.textContent = activeW.ammo;
        this.els.hudReserve.textContent = activeW.reserve;
      } else if (activeW && activeW.def.category === 'grenade') {
        this.els.hudAmmo.textContent = viewActor.grenades[activeW.id] || 0;
        this.els.hudReserve.textContent = '-';
      } else {
        this.els.hudAmmo.textContent = '--';
        this.els.hudReserve.textContent = '--';
      }

      const slots = [];
      if (viewActor.slots[1]) slots.push({ n: 1, label: viewActor.slots[1].def.shortName });
      if (viewActor.slots[2]) slots.push({ n: 2, label: viewActor.slots[2].def.shortName });
      slots.push({ n: 3, label: 'Knife' });
      const totalNades = viewActor.grenades.he + viewActor.grenades.flash + viewActor.grenades.smoke;
      if (totalNades > 0) slots.push({ n: 4, label: `Nades (${totalNades})` });
      if (viewActor.hasC4) slots.push({ n: 5, label: 'C4' });
      this.els.slotList.innerHTML = slots.map((s) =>
        `<span class="slot-pill${viewActor.activeSlot === s.n ? ' active' : ''}">[${s.n}] ${s.label}</span>`
      ).join('');

      // Screen Overlays & Crosshair
      const fb = game.playerFeedback;
      this.els.flashOverlay.style.opacity = Math.min(1, fb.flashBlind).toFixed(3);
      this.els.hurtOverlay.style.opacity = Math.min(0.85, fb.hurtTimer * 1.9).toFixed(3);
      const scoped = p.alive && fb.scopeLevel > 0;
      this.els.scopeOverlay.classList.toggle('hidden', !scoped);
      this.els.crosshair.classList.toggle('hidden', scoped || !p.alive);

      this._updateCrosshair(game, viewActor, activeW);

      this.els.hitmarker.classList.toggle('hidden', fb.hitmarkerTimer <= 0);
      this.els.hitmarker.classList.toggle('hs', fb.hitmarkerHeadshot);

      // Spectate & Plant/Defuse Prompts
      this.els.spectateBanner.classList.toggle('hidden', p.alive);
      if (!p.alive && viewActor) this.els.spectateName.textContent = viewActor.name;

      let hint = '';
      if (p.alive && game.config.mode === 'defusal') {
        if (p.team === 'T' && p.hasC4 && !game.bomb.planted && game.getBombsiteAt(p.pos)) {
          hint = 'HOLD [E] TO PLANT C4';
        } else if (p.team === 'CT' && game.bomb.planted && CSWeb.Math.Vec3.dist(p.pos, game.bomb.pos) < 2.4) {
          hint = p.hasKit ? 'HOLD [E] TO DEFUSE C4 (5.0s KIT)' : 'HOLD [E] TO DEFUSE C4 (10.0s)';
        }
      }
      this.els.actionHint.textContent = hint;
      this.els.actionHint.classList.toggle('hidden', !hint);

      // Progress Bar (Reload / Plant / Defuse)
      let progLabel = '';
      let progVal = 0;
      if (game.bomb.plantProgress > 0 && p.team === 'T') {
        progLabel = 'PLANTING C4...';
        progVal = game.bomb.plantProgress;
      } else if (game.bomb.defuseProgress > 0 && game.bomb.defuserId === p.id) {
        progLabel = p.hasKit ? 'DEFUSING C4 (KIT)...' : 'DEFUSING C4...';
        progVal = game.bomb.defuseProgress;
      } else if (p.alive && p.reloadTimer > 0 && p.reloadDuration > 0) {
        progLabel = 'RELOADING...';
        progVal = 1 - p.reloadTimer / p.reloadDuration;
      }
      this.els.progressBox.classList.toggle('hidden', progVal <= 0);
      if (progVal > 0) {
        this.els.progressLabel.textContent = progLabel;
        this.els.progressFill.style.width = `${Math.min(100, progVal * 100).toFixed(1)}%`;
      }

      // Round Banner
      if (game.roundBanner) {
        this.els.roundBanner.classList.remove('hidden');
        this.els.roundBanner.classList.toggle('t-win', game.roundBanner.team === 'T');
        this.els.bannerTitle.textContent = game.roundBanner.title;
        this.els.bannerSub.textContent = game.roundBanner.subtitle;
      } else {
        this.els.roundBanner.classList.add('hidden');
      }

      // Pointer Lock Hint
      const locked = document.pointerLockElement === game.renderer.canvas;
      this.els.lockHint.classList.toggle('hidden', locked || this.buyOpen || this.pauseOpen);

      if (this.scoreboardOpen) this.renderScoreboard(game);
      this._renderMinimap(game, viewActor);
    }

    _updateCrosshair(game, actor, activeW) {
      const ch = game.config.crosshair;
      const spreadPx = ch.dynamic && activeW
        ? Math.round(ch.gap + Math.min(28, actor.moveSpeed * 2.1 + game.playerFeedback.recoilPitch * 140 + (!actor.grounded ? 14 : 0)))
        : ch.gap;

      const arms = this.els.crosshair.querySelectorAll('.ch-arm');
      const len = ch.size;
      const th = ch.thickness;
      const halfTh = -th * 0.5;
      arms.forEach((el) => { el.style.background = ch.color; });

      // Top, Bottom, Left, Right
      arms[0].style.cssText = `background:${ch.color}; width:${th}px; height:${len}px; left:${halfTh}px; top:${-spreadPx - len}px;`;
      arms[1].style.cssText = `background:${ch.color}; width:${th}px; height:${len}px; left:${halfTh}px; top:${spreadPx}px;`;
      arms[2].style.cssText = `background:${ch.color}; width:${len}px; height:${th}px; left:${-spreadPx - len}px; top:${halfTh}px;`;
      arms[3].style.cssText = `background:${ch.color}; width:${len}px; height:${th}px; left:${spreadPx}px; top:${halfTh}px;`;
    }

    _renderMinimap(game, viewActor) {
      const ctx = this.mapCtx;
      const w = this.els.minimap.width;
      const h = this.els.minimap.height;
      const toMini = (x, z) => ({
        x: ((x + 48) / 96) * w,
        y: ((z + 48) / 96) * h,
      });

      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#121720';
      ctx.fillRect(0, 0, w, h);

      // Draw Map Architecture
      for (const b of game.map.blocks) {
        if (b.isFloor && b.minX <= -48 && b.maxX >= 48) continue;
        const p1 = toMini(b.minX, b.minZ);
        const p2 = toMini(b.maxX, b.maxZ);
        if (b.isFloor) {
          ctx.fillStyle = b.tex === 'bombsiteA' || b.tex === 'bombsiteB'
            ? 'rgba(220, 72, 62, 0.55)'
            : 'rgba(130, 145, 165, 0.25)';
        } else if (b.tex === 'crate') {
          ctx.fillStyle = '#735436';
        } else {
          ctx.fillStyle = '#333d4d';
        }
        ctx.fillRect(p1.x, p1.y, Math.max(1.5, p2.x - p1.x), Math.max(1.5, p2.y - p1.y));
      }

      // Bombsite A/B Labels
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const s of game.map.bombsites) {
        const m = toMini(s.center.x, s.center.z);
        ctx.fillStyle = 'rgba(255, 84, 72, 0.85)';
        ctx.fillText(s.id, m.x, m.y);
      }

      // Active Smokes
      for (const sm of game.smokes) {
        const m = toMini(sm.pos.x, sm.pos.z);
        ctx.fillStyle = 'rgba(210, 218, 228, 0.45)';
        ctx.beginPath();
        ctx.arc(m.x, m.y, (sm.radius / 96) * w, 0, Math.PI * 2);
        ctx.fill();
      }

      // Bomb Icon (Planted or Dropped)
      if (game.bomb.planted || (game.bomb.dropped && viewActor.team === 'T')) {
        const bp = toMini(game.bomb.pos.x, game.bomb.pos.z);
        ctx.fillStyle = game.bomb.planted && game.bomb.blinkOn ? '#ff3038' : '#f2a93b';
        ctx.beginPath();
        ctx.arc(bp.x, bp.y, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Actors (Allies + Visible/Firing Enemies)
      const eye = game.getEyePos(viewActor);
      for (const a of game.actors) {
        if (!a.alive) continue;
        const isAlly = a.team === viewActor.team;
        if (!isAlly) {
          const spotted = a.muzzleFlash > 0.1 || game.hasLineOfSight(eye, game.getEyePos(a), true);
          if (!spotted) continue;
        }
        const m = toMini(a.pos.x, a.pos.z);
        ctx.fillStyle = a.id === viewActor.id ? '#ffffff' : isAlly ? '#5ca8ff' : '#ff4757';
        ctx.beginPath();
        ctx.arc(m.x, m.y, a.id === viewActor.id ? 4 : 3.2, 0, Math.PI * 2);
        ctx.fill();

        if (a.id === viewActor.id) {
          // FOV Cone
          const ang = a.yaw - Math.PI * 0.5;
          ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
          ctx.beginPath();
          ctx.moveTo(m.x, m.y);
          ctx.arc(m.x, m.y, 24, ang - 0.52, ang + 0.52);
          ctx.closePath();
          ctx.fill();
        }
      }
    }
  }

  CSWeb.UI = UIController;
})(window);
