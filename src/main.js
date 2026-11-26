(function (root) {
  'use strict';

  const CSWeb = (root.CSWeb = root.CSWeb || {});

  root.addEventListener('DOMContentLoaded', () => {
    const canvas = document.getElementById('game-canvas');
    let renderer;
    try {
      renderer = new CSWeb.Renderer(canvas);
    } catch (err) {
      document.body.innerHTML = `<div style="padding:40px;color:#fff;font-family:sans-serif;">
        <h2>WebGL2 Initialization Error</h2><p>${err.message}</p></div>`;
      return;
    }

    const ui = new CSWeb.UI();
    const game = new CSWeb.GameEngine(renderer, ui);
    let lastSlot = 2;

    function safeLockPointer() {
      try {
        const res = canvas.requestPointerLock && canvas.requestPointerLock();
        if (res && typeof res.catch === 'function') res.catch(() => {});
      } catch (_) {}
    }

    ui.bindLobby(game, (cfg) => {
      game.startMatch(cfg);
      safeLockPointer();
    });

    // Expose hook for automated browser inspection & testing
    root.__STRIKE_OPS__ = { game, ui, renderer };

    // Mouse Look (Pointer Lock + Fallback Drag Look)
    let dragLooking = false;
    canvas.addEventListener('mousedown', (e) => {
      if (!game.running) return;
      CSWeb.Sound.init();

      if (ui.buyOpen || ui.pauseOpen) return;
      if (document.pointerLockElement !== canvas) {
        safeLockPointer();
        dragLooking = true;
      }

      if (e.button === 0) {
        game.mouseDown = true;
        const p = game.localPlayer;
        if (p) {
          const w = game.getActiveWeapon(p);
          if (w && !w.def.automatic) {
            game.fireWeapon(p, 0, false);
          }
        }
      } else if (e.button === 2) {
        game.altMouseDown = true;
        const p = game.localPlayer;
        if (p) {
          const w = game.getActiveWeapon(p);
          if (w && w.def.hasScope) {
            game.toggleScope(p);
          } else if (w && w.def.category === 'knife') {
            game.fireWeapon(p, 0, true);
          }
        }
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) game.mouseDown = false;
      if (e.button === 2) game.altMouseDown = false;
      dragLooking = false;
    });

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('mousemove', (e) => {
      if (!game.running || game.paused || ui.buyOpen || ui.pauseOpen) return;
      const locked = document.pointerLockElement === canvas;
      if (!locked && !dragLooking) return;

      const p = game.localPlayer;
      if (!p || !p.alive) return;
      const scopeFactor = game.playerFeedback.scopeLevel === 2 ? 0.35 : game.playerFeedback.scopeLevel === 1 ? 0.6 : 1.0;
      const sens = game.config.sensitivity * scopeFactor;
      p.yaw += e.movementX * sens;
      p.pitch = CSWeb.Math.clamp(p.pitch - e.movementY * sens, -1.48, 1.48);

      game.playerFeedback.swayX = CSWeb.Math.clamp(-e.movementX * 0.0005, -0.025, 0.025);
      game.playerFeedback.swayY = CSWeb.Math.clamp(e.movementY * 0.0005, -0.025, 0.025);
    });

    // Keyboard Input
    window.addEventListener('keydown', (e) => {
      if (!game.running) return;
      game.keys[e.code] = true;

      if (e.code === 'Tab') {
        e.preventDefault();
        ui.setScoreboardOpen(true);
        return;
      }

      if (e.code === 'KeyP') {
        ui.setPauseOpen(!ui.pauseOpen);
        return;
      }

      if (e.code === 'Escape') {
        if (ui.buyOpen) {
          ui.setBuyOpen(false);
          game.paused = false;
        } else if (ui.pauseOpen) {
          ui.setPauseOpen(false);
          safeLockPointer();
        } else {
          ui.setPauseOpen(true);
        }
        return;
      }

      if (e.code === 'KeyB') {
        if (ui.pauseOpen) return;
        const nextOpen = !ui.buyOpen;
        ui.setBuyOpen(nextOpen);
        game.paused = nextOpen;
        if (!nextOpen) safeLockPointer();
        return;
      }

      if (e.code === 'F1') {
        e.preventDefault();
        ui.autoBuy(game);
        return;
      }

      // Buy menu digit hotkeys
      if (ui.buyOpen && e.code.startsWith('Digit')) {
        const d = Number(e.code.replace('Digit', ''));
        if (d >= 1 && d <= 9) {
          ui.handleBuyHotkey(game, d);
        }
        return;
      }

      if (game.paused) return;

      const p = game.localPlayer;
      if (!p || !p.alive) return;

      if (e.code >= 'Digit1' && e.code <= 'Digit5') {
        const nextSlot = Number(e.code.replace('Digit', ''));
        if (p.activeSlot !== nextSlot) {
          const prev = p.activeSlot;
          game.switchSlot(p, nextSlot);
          if (p.activeSlot === nextSlot) lastSlot = prev;
        }
      } else if (e.code === 'KeyQ') {
        const target = lastSlot !== p.activeSlot ? lastSlot : (p.activeSlot === 1 ? 2 : 1);
        const prev = p.activeSlot;
        game.switchSlot(p, target);
        if (p.activeSlot === target) lastSlot = prev;
      } else if (e.code === 'KeyR') {
        game.startReload(p);
      } else if (e.code === 'KeyF') {
        game.playerFeedback.inspectTimer = 1.1;
      } else if (e.code === 'KeyG') {
        if (p.activeSlot === 1 || p.activeSlot === 2) {
          game.dropWeaponInSlot(p, p.activeSlot, true);
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      game.keys[e.code] = false;
      if (e.code === 'Tab') {
        ui.setScoreboardOpen(false);
      }
    });
  });
})(window);
