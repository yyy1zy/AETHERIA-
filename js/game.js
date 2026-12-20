/* ============================================================
 *  AETHERIA — 游戏主程序 / UI / 流程
 * ============================================================ */
(function (global) {
  'use strict';
  const U = AE_Utils;
  const SAVE_KEY = 'aetheria.save.v1';

  const QUESTS = [
    { id: 'wood',    text: '徒手采集 12 份木材',  goal: 12, stat: 'wood' },
    { id: 'stone',   text: '用木镐挖 9 块石料',   goal: 9,  stat: 'stone' },
    { id: 'iron',    text: '用石镐挖 6 份铁矿',   goal: 6,  stat: 'iron' },
    { id: 'gold',    text: '发现 2 份金矿', goal: 2,  stat: 'gold' },
    { id: 'diamond', text: '发现 1 份钻石', goal: 1,  stat: 'diamond' },
    { id: 'place',   text: '放置 8 个建造方块',   goal: 8,  stat: 'placed' },
    { id: 'craft',   text: '在制作台合成 1 次',   goal: 1,  stat: 'crafted' },
    { id: 'kill',    text: '击败 3 只暗影兽',     goal: 3,  stat: 'kills' },
    { id: 'bowkill', text: '用弓箭击败 1 只生物', goal: 1,  stat: 'bowkills' }
  ];

  class Game {
    constructor() {
      this.$ = id => document.getElementById(id);
      this.quality = 'medium';
      this.seed = this._randomSeed();
      this.timeOfDay = 0.28;
      this.timeSpeed = 1;
      this.weather = 'clear';
      this.state = 'loading';
      this.dayCount = 1;
      this.stats = { wood: 0, stone: 0, iron: 0, gold: 0, diamond: 0, placed: 0, crafted: 0, flew: 0, kills: 0, bowkills: 0, sunset: 0 };
      this.completed = {};
      this.dimQuestDone = {};
      this.pendingDim = 0;
      this.portalTimer = null;
      this.frame = 0;
      this.acc = 0;
      this.lastTime = performance.now();
      this.fpsCount = 0;
      this.fpsTimer = 0;
      this.targetTimer = 0;
      this.minimapTimer = 0;
      this.saveTimer = 60;
      this.clock = 0;
    }

    /** 生成随机种子；相同种子必然生成相同地图 */
    _randomSeed() {
      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      let s = '';
      for (let i = 0; i < 6; i++) s += chars[Math.floor(Math.random() * chars.length)];
      return 'AE-' + s;
    }

    /* ---------------- 初始化 ---------------- */
    init() {
      const saved = this._readSave(false);
      if (saved && saved.seed) {
        this.seed = saved.seed;
        this.$('seed-input').value = saved.seed;
      } else {
        this.$('seed-input').value = this.seed;
      }

      const container = this.$('scene');
      this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
      this.renderer.setSize(innerWidth, innerHeight);
      this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.6));
      this.renderer.outputEncoding = THREE.sRGBEncoding;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 0.96;
      this.renderer.shadowMap.enabled = false;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      container.appendChild(this.renderer.domElement);

      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.1, 4000);
      this.scene.add(this.camera); // 手持武器模型挂在相机下
      this.audio = new AE_Utils.Audio();

      this._createSky();
      this._createPlayer();
      this._setupComposer();
      this._buildUI();
      this._bindEvents();

      this.$('loading-text').textContent = '正在生成地形区块…';
      this._preload();
    }

    _createSky() {
      this.sky = new AE_Sky(this.scene, this.camera);
      this.sky.setTime(this.timeOfDay);
      this.sky.setWeather(this.weather);
    }

    _createPlayer() {
      const spawnY = 12;
      this.world = new AE_World(this.scene, this.seed, this.quality);
      this.player = new AE_Player(this.camera, this.world, this.audio);
      this.player.pos.set(0, Math.max(spawnY, this.world.heightAt(0, 0) + 1), 0);
      this.player.applyCamera();
      this.player.onEvent = (type, a, b, c) => this._onPlayerEvent(type, a, b, c);
      this.world.onPlayerDamage = (amount, source) => this.player.damage(amount, source);
      this.world.onSound = name => this.audio.play(name);
    }

    _setupComposer() {
      if (!THREE.EffectComposer) return;
      this.composer = new THREE.EffectComposer(this.renderer);
      this.composer.addPass(new THREE.RenderPass(this.scene, this.camera));
      this.bloom = new THREE.UnrealBloomPass(
        new THREE.Vector2(innerWidth, innerHeight), 0.32, 0.55, 0.88
      );
      this.composer.addPass(this.bloom);
      this.composer.setSize(innerWidth, innerHeight);
      this.useComposer = true;
    }

    _preload() {
      const total = 25;
      const step = () => {
        // 每帧最多生成 2 个区块，保持加载动画流畅
        this.world.stream(this.player.pos, 2, true);
        const n = this.world.chunks.size;
        const p = Math.min(100, Math.round(n / total * 92) + 4);
        this.$('loading-fill').style.width = p + '%';
        if (n < total) {
          this.$('loading-text').textContent = '正在生成地形区块… ' + n + ' / ' + total;
          requestAnimationFrame(step);
        } else {
          this.$('loading-fill').style.width = '100%';
          this.$('loading-text').textContent = '世界已就绪';
          setTimeout(() => {
            this.$('loading').classList.add('hidden');
            this.$('menu').classList.remove('hidden');
            this.state = 'menu';
            this._renderHotbar();
            this._renderRecipes();
            this._renderQuests();
            this._drawMinimap();
          }, 420);
        }
      };
      requestAnimationFrame(step);
    }

    /* ---------------- UI ---------------- */
    _buildUI() {
      this._renderHotbar();
      this._renderRecipes();
      this._renderQuests();
      this._buildCompass();
      this._renderInventory();
    }

    _renderHotbar() {
      const hot = this.$('hotbar');
      hot.innerHTML = '';
      this.player.hotbar.forEach((key, i) => {
        const it = AE_ITEMS[key];
        const el = document.createElement('div');
        el.className = 'slot' + (i === this.player.selected ? ' active' : '');
        const label = i < 9 ? String(i + 1) : i === 9 ? '0' : i === 10 ? '-' : '=';
        el.innerHTML = it
          ? `<span class="num">${label}</span><span class="ico" style="color:${it.color}">${it.icon}</span>` +
            `<span class="nm">${it.name}</span><span class="cnt">${this.player.inv[key] || 0}</span>`
          : `<span class="num">${label}</span><span class="ico" style="opacity:.3">·</span>`;
        el.addEventListener('click', () => { this.player.select(i); });
        hot.appendChild(el);
      });
    }

    /** 背包：点击物品装备到当前选中的快捷栏槽 */
    _renderInventory() {
      const bar = this.$('inv-hotbar');
      bar.innerHTML = '';
      this.player.hotbar.forEach((key, i) => {
        const it = AE_ITEMS[key];
        const el = document.createElement('div');
        el.className = 'inv-slot' + (i === this.player.selected ? ' active' : '');
        const label = i < 9 ? String(i + 1) : i === 9 ? '0' : i === 10 ? '-' : '=';
        el.innerHTML = `<span class="n">${label}</span>` +
          (it ? `<span style="color:${it.color}">${it.icon}</span>` : '<span style="opacity:.3">·</span>');
        el.addEventListener('click', () => { this.player.select(i); this._renderInventory(); });
        bar.appendChild(el);
      });
      const grid = this.$('inv-grid');
      grid.innerHTML = '';
      let any = false;
      for (const key in AE_ITEMS) {
        const n = this.player.inv[key] || 0;
        if (n <= 0) continue;
        any = true;
        const it = AE_ITEMS[key];
        const el = document.createElement('div');
        el.className = 'inv-item';
        el.innerHTML = `<span class="i" style="color:${it.color}">${it.icon}</span><span>${it.name}</span><span class="c">×${n}</span>`;
        el.addEventListener('click', () => {
          this.player.hotbar[this.player.selected] = key;
          this.player.onEvent('hotbar');
          this._renderInventory();
          this.toast('已装备 ' + it.name + ' 到槽位 ' + (this.player.selected + 1));
        });
        grid.appendChild(el);
      }
      if (!any) grid.innerHTML = '<div class="inv-empty">背包空空如也 · 按 C 打开制作台，先徒手撸一棵树</div>';
    }

    _renderRecipes() {
      const grid = this.$('recipe-grid');
      grid.innerHTML = '';
      AE_RECIPES.forEach(r => {
        const it = AE_ITEMS[r.out];
        const cost = Object.keys(r.cost).map(k => `${AE_ITEMS[k].name}×${r.cost[k]}`).join(' + ');
        const el = document.createElement('div');
        el.className = 'recipe';
        el.innerHTML = `<span class="ricon" style="color:${it.color}">${it.icon}</span>` +
          `<span><span class="rname">${it.name} ×${r.amount}</span><span class="rcost">${cost}</span></span>` +
          `<span class="rbtn">制作</span>`;
        el.addEventListener('click', () => { if (this.player.craft(r)) this._renderAllInventory(); });
        grid.appendChild(el);
      });
      this._renderAllInventory();
    }

    _renderAllInventory() {
      const s = this.$('inv-summary');
      if (s) s.innerHTML = '背包：' + Object.keys(AE_ITEMS).map(k =>
        `${AE_ITEMS[k].icon} ${AE_ITEMS[k].name} <b>${this.player.inv[k] || 0}</b>`).join('　');
      this._renderHotbar();
      document.querySelectorAll('.recipe').forEach((el, i) => {
        const r = AE_RECIPES[i];
        let ok = true;
        for (const k in r.cost) if (!this.player.hasItem(k, r.cost[k])) ok = false;
        el.classList.toggle('locked', !ok);
      });
      if (this.state === 'inventory') this._renderInventory();
    }

    _renderQuests() {
      const box = this.$('quest-list');
      box.innerHTML = '';
      let doneCount = 0;
      QUESTS.forEach(q => {
        const val = Math.min(q.goal, this.stats[q.stat] || 0);
        const done = !!this.completed[q.id];
        if (done) doneCount++;
        const el = document.createElement('div');
        el.className = 'quest-item' + (done ? ' done' : (val > 0 ? ' active' : ''));
        el.innerHTML = `<span class="qbox"></span><span>${q.text}</span><span style="margin-left:auto;color:${done ? 'var(--green)' : 'var(--dim)'}">${val}/${q.goal}</span>`;
        box.appendChild(el);
      });
      this.$('quest-progress-fill').style.width = (doneCount / QUESTS.length * 100) + '%';
    }

    _buildCompass() {
      const names = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
      let html = '';
      for (let i = 0; i < 4; i++) for (const n of names) html += `<span style="display:inline-block;width:90px;text-align:center">${n}</span>`;
      this.$('compass-strip').innerHTML = html;
    }

    _updateCompass() {
      const deg = U.mod(-U.deg(this.player.yaw), 360);
      const idx = 8 + deg / 45;
      this.$('compass-strip').style.transform = `translateX(${180 - idx * 90}px)`;
    }

    toast(text, type) {
      const box = this.$('toasts');
      const el = document.createElement('div');
      el.className = 'toast ' + (type || '');
      el.textContent = text;
      box.appendChild(el);
      setTimeout(() => el.remove(), 3200);
    }

    /* ---------------- 事件 ---------------- */
    _bindEvents() {
      addEventListener('resize', () => {
        this.camera.aspect = innerWidth / innerHeight;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(innerWidth, innerHeight);
        if (this.composer) this.composer.setSize(innerWidth, innerHeight);
      });

      const canvas = this.renderer.domElement;
      canvas.addEventListener('contextmenu', e => e.preventDefault());
      canvas.addEventListener('mousedown', e => {
        this.audio.init(); this.audio.resume();
        if (this.state !== 'playing') return;
        if (!document.pointerLockElement) { this._requestLock(); return; }
        if (e.button === 0) {
          const hit = this.player.attack();
          this._flashCrosshair();
          if (hit) this._flashHit();
        } else if (e.button === 2) {
          this.player.interact();
        }
      });
      document.addEventListener('mousemove', e => {
        if (this.state === 'playing' && document.pointerLockElement === canvas) {
          this.player.onMouseMove(e.movementX || 0, e.movementY || 0);
        }
      });
      document.addEventListener('wheel', e => {
        if (this.state === 'playing' && document.pointerLockElement === canvas) {
          this.player.scroll(e.deltaY);
        }
      }, { passive: true });
      document.addEventListener('pointerlockchange', () => {
        if (!document.pointerLockElement && this.state === 'playing') this._pause();
      });

      addEventListener('keydown', e => {
        const code = e.code;
        if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].indexOf(code) >= 0) e.preventDefault();
        this.player.keys[code] = true;
        if (code === 'Tab') {
          e.preventDefault();
          if (this.state === 'playing' || this.state === 'inventory') this._toggleInventory();
          return;
        }
        if (code === 'Escape') {
          if (this.state === 'craft') this._toggleCraft();
          else if (this.state === 'inventory') this._toggleInventory();
          else if (this.state === 'paused') this._resume();
          else if (this.state === 'playing') this._pause();
          return;
        }
        if (code === 'KeyC' && (this.state === 'playing' || this.state === 'craft')) {
          this._toggleCraft(); return;
        }
        if (this.state !== 'playing') return;
        if (code === 'KeyG') { this._openPortal(); return; }
        if (code === 'KeyM') this._toggleMode();
        if (code === 'KeyF') {
          const on = this.player.toggleFly();
          if (on) this.toast('飞行模式已开启 · Space 上升 / Ctrl 下降');
        }
        if (code === 'KeyT') this._skipTime();
        if (code === 'KeyR') this._cycleWeather();
        if (code === 'KeyQ') {
          const p = document.querySelector('.quest-panel');
          p.style.display = p.style.display === 'none' ? '' : 'none';
        }
        if (code === 'KeyX') this.player.cycleWeapon();
        if (/^Digit[1-9]$/.test(code)) this.player.select(Number(code.slice(5)) - 1);
        else if (code === 'Digit0') this.player.select(9);
        else if (code === 'Minus') this.player.select(10);
        else if (code === 'Equal') this.player.select(11);
      });
      addEventListener('keyup', e => { this.player.keys[e.code] = false; });
      addEventListener('blur', () => { this.player.keys = {}; });

      this.$('btn-random-seed').addEventListener('click', () => {
        this.$('seed-input').value = this._randomSeed();
      });
      this.$('btn-play').addEventListener('click', () => {
        const newSeed = this.$('seed-input').value.trim() || this._randomSeed();
        this.$('seed-input').value = newSeed;
        this.quality = this.$('quality-select').value;
        if (newSeed !== this.world.seed) {
          this.world.dispose();
          this.world = new AE_World(this.scene, newSeed, this.quality);
          this.player.world = this.world;
          this.world.onPlayerDamage = (amount, source) => this.player.damage(amount, source);
          this.world.onSound = name => this.audio.play(name);
          this.player.pos.set(0, this.world.heightAt(0, 0) + 1, 0);
          this.player.applyCamera();
          this.world.stream(this.player.pos, 25, true);
          this.stats = { wood: 0, stone: 0, iron: 0, gold: 0, diamond: 0, placed: 0, crafted: 0, flew: 0, kills: 0, bowkills: 0, sunset: 0 };
          this.completed = {};
          this.dimQuestDone = {};
          this._renderQuests();
        }
        this.seed = newSeed;
        this._applyQuality();
        this._start();
      });
      this.$('btn-continue').addEventListener('click', () => {
        if (!this._readSave(true)) return;
        this._applyQuality();
        this._start();
      });
      this.$('btn-craft-close').addEventListener('click', () => this._toggleCraft());
      this.$('btn-inv-close').addEventListener('click', () => this._toggleInventory());
      this.$('btn-portal-enter').addEventListener('click', () => this._enterPortal());
      this.$('craft').addEventListener('mousedown', e => {
        if (e.target === this.$('craft')) this._toggleCraft();
      });
      this.$('btn-guide').addEventListener('click', () => this.$('guide').classList.remove('hidden'));
      this.$('btn-guide-close').addEventListener('click', () => this.$('guide').classList.add('hidden'));
      this.$('btn-resume').addEventListener('click', () => this._resume());
      this.$('btn-save').addEventListener('click', () => { this._save(); this.toast('世界已保存', 'green'); });
      this.$('btn-load').addEventListener('click', () => {
        if (this._readSave(true)) { this.toast('存档已读取', 'green'); this._resume(); }
      });
      this.$('btn-restart').addEventListener('click', () => location.reload());
    }

    _applyQuality() {
      const q = this.quality;
      this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, q === 'high' ? 2 : q === 'medium' ? 1.6 : 1));
      this.renderer.shadowMap.enabled = q === 'high';
      this.sky.setQuality(q);
      if (this.bloom) this.bloom.strength = q === 'high' ? 0.5 : q === 'medium' ? 0.3 : 0;
      this.useComposer = q !== 'low' && !!this.composer;
      this.scene.traverse(o => { if (o.isInstancedMesh) o.castShadow = q === 'high' && o.userData.kind !== 'grass'; });
    }

    _start() {
      this.state = 'playing';
      this.$('menu').classList.add('hidden');
      this.$('hud').classList.remove('hidden');
      this.audio.init(); this.audio.resume();
      const chip = this.$('mode-chip');
      chip.classList.toggle('creative', this.player.mode === 'creative');
      this.player._updateViewModel(0);
      this._requestLock();
      this.toast('按 G 开启传送门盲盒 · Tab 打开背包', 'gold');
      this._dimIdx = -1;
      this._updateDimensionTint();
      this._renderAllInventory();
    }

    _pause() {
      if (this.state !== 'playing') return;
      this.state = 'paused';
      this.player.keys = {};
      this.$('pause').classList.remove('hidden');
      if (document.pointerLockElement) document.exitPointerLock();
    }

    _resume() {
      this.$('pause').classList.add('hidden');
      this.$('craft').classList.add('hidden');
      this.state = 'playing';
      this._requestLock();
    }

    _requestLock() {
      try {
        const p = this.renderer.domElement.requestPointerLock();
        if (p && p.catch) p.catch(() => {});
      } catch (e) { /* 浏览器可能禁止自动锁定，点击画面即可 */ }
    }

    _toggleInventory() {
      const c = this.$('inventory');
      if (c.classList.contains('hidden')) {
        c.classList.remove('hidden');
        this.state = 'inventory';
        this.player.keys = {};
        this._renderInventory();
        if (document.pointerLockElement) document.exitPointerLock();
      } else {
        c.classList.add('hidden');
        this.state = 'playing';
        this._requestLock();
      }
    }

    _toggleCraft() {
      const c = this.$('craft');
      if (c.classList.contains('hidden')) {
        c.classList.remove('hidden');
        this.state = 'craft';
        this.player.keys = {};
        this._renderRecipes();
        if (document.pointerLockElement) document.exitPointerLock();
      } else {
        c.classList.add('hidden');
        this.state = 'playing';
        this._requestLock();
      }
    }

    _toggleMode() {
      const next = this.player.mode === 'survival' ? 'creative' : 'survival';
      this.player.setMode(next);
      const chip = this.$('mode-chip');
      chip.textContent = next === 'survival' ? '生存模式' : '创造模式';
      chip.insertAdjacentHTML('beforeend', ' <small>M 切换</small>');
      chip.classList.toggle('creative', next === 'creative');
      this.toast(next === 'survival'
        ? '已切换生存模式 · 禁止飞行，注意夜间怪物'
        : '已切换创造模式 · 按 F 可飞行', 'gold');
      this._renderQuests();
    }

    _skipTime() {
      const marks = [{ v: 0.25, n: '黎明' }, { v: 0.5, n: '正午' }, { v: 0.75, n: '黄昏' }, { v: 0.02, n: '深夜' }];
      let idx = marks.findIndex(m => Math.abs(this.timeOfDay - m.v) < 0.12);
      idx = (idx + 1) % marks.length;
      this.timeOfDay = marks[idx].v;
      this.toast('时间跳转至 ' + marks[idx].n, 'gold');
    }

    _cycleWeather() {
      const list = ['clear', 'cloudy', 'rain'];
      const names = { clear: '晴朗', cloudy: '多云', rain: '降雨' };
      this.weather = list[(list.indexOf(this.weather) + 1) % list.length];
      this.sky.setWeather(this.weather);
      this.$('weather-tag').textContent = names[this.weather];
      this.toast('天气：' + names[this.weather]);
    }

    _flashCrosshair() {
      const el = this.$('crosshair');
      el.classList.add('active');
      setTimeout(() => el.classList.remove('active'), 130);
    }

    _flashHit() {
      const el = this.$('hitmarker');
      el.classList.remove('show');
      void el.offsetWidth;
      el.classList.add('show');
    }

    /* ---------------- 传送门：盲盒抽选场景 ---------------- */
    _openPortal() {
      if (this.state !== 'playing') return;
      this.state = 'portal';
      this.player.keys = {};
      this.$('portal').classList.remove('hidden');
      this.$('portal-reveal').classList.add('hidden');
      const status = this.$('portal-status');
      status.textContent = '裂隙正在开启…';
      if (document.pointerLockElement) document.exitPointerLock();
      this.audio.play('portal');
      const hints = ['未知领域…', '翠绿？熔岩？', '冰霜的气息…', '黄金的召唤…', '时空正在折叠…', '命运之轮…'];
      let n = 0;
      clearInterval(this.portalTimer);
      this.portalTimer = setInterval(() => {
        status.textContent = hints[Math.floor(Math.random() * hints.length)];
        if (++n >= 12) { clearInterval(this.portalTimer); this._revealPortal(); }
      }, 170);
    }

    _revealPortal() {
      const idx = Math.floor(Math.random() * AE_DIMENSIONS.length);
      this.pendingDim = idx;
      const d = AE_DIMENSIONS[idx];
      this.$('portal-status').textContent = '命运已经决定';
      this.$('portal-name').textContent = d.name;
      this.$('portal-desc').textContent = d.desc;
      const done = !!this.dimQuestDone[d.name];
      this.$('portal-quest').textContent = (done ? '✓ 已完成 · ' : '专属任务 · ') + d.quest;
      this.$('portal-reveal').classList.remove('hidden');
      this.audio.play(done ? 'pickup' : 'complete');
    }

    _enterPortal() {
      const d = AE_DIMENSIONS[this.pendingDim];
      const p = this.player;
      p.pos.set(d.spawn[0], this.world.heightAt(d.spawn[0], d.spawn[1]) + 2.5, d.spawn[1]);
      p.velY = 0; p.fallPeak = null; p.applyCamera();
      this.world.stream(p.pos, 25, true);
      this.$('portal').classList.add('hidden');
      this.state = 'playing';
      this._requestLock();
      this.audio.play('complete');
      this._updateDimensionTint();
      this._renderDimInfo();
      this.toast('已进入 ' + d.name + ' · ' + d.quest, 'gold');
    }

    _currentDim() { return AE_DIMENSIONS[this.world.dimensionAt(this.player.pos.x, this.player.pos.z)]; }

    _renderDimInfo() {
      const d = this._currentDim();
      const done = !!this.dimQuestDone[d.name];
      const val = Math.min(d.goal, this.stats[d.stat] || 0);
      this.$('dim-info').textContent = (done ? '✓ ' : '◈ ') + d.name + ' · ' + d.quest + ' (' + val + '/' + d.goal + ')';
    }

    _checkDimQuest() {
      const d = this._currentDim();
      if (!this.dimQuestDone[d.name] && (this.stats[d.stat] || 0) >= d.goal) {
        this.dimQuestDone[d.name] = true;
        this.toast('场景任务完成：' + d.name + ' · ' + d.quest, 'gold');
        this.audio.play('complete');
      }
      this._renderDimInfo();
    }

    /** 随场景切换雾色，天空背景由 sky.update 自动跟随 */
    _updateDimensionTint() {
      const idx = this.world.dimensionAt(this.player.pos.x, this.player.pos.z);
      if (this._dimIdx === idx) return;
      this._dimIdx = idx;
      const d = AE_DIMENSIONS[idx];
      this.sky.fogDay.setHex(d.fog);
      this.sky.fogNight.setHex(d.fog).multiplyScalar(0.16);
      this._checkDimQuest();
    }

    /* ---------------- 事件回调 ---------------- */
    _onPlayerEvent(type, a, b, c) {
      switch (type) {
        case 'inventory': case 'hotbar': this._renderAllInventory(); break;
        case 'harvest': {
          const names = { wood: '木材', stone: '石料', fiber: '纤维', iron: '铁矿', goldOre: '金矿', diamondOre: '钻石矿' };
          for (const k in (b || {})) {
            const sk = { goldOre: 'gold', diamondOre: 'diamond' }[k] || k;
            if (this.stats[sk] !== undefined) this.stats[sk] += b[k];
          }
          this.toast('获得 ' + Object.keys(b || {}).map(k => `${names[k] || AE_ITEMS[k].name}×${b[k]}`).join('  '), 'green');
          this._checkQuests();
          break;
        }
        case 'break':
          if (a === 'wood' || a === 'plank') this.stats.wood += 1;
          if (a === 'stone' || a === 'platform') this.stats.stone += 1;
          this._checkQuests();
          break;
        case 'place': this.stats.placed++; this._checkQuests(); break;
        case 'craft': this.stats.crafted += b || 1; this._checkQuests(); break;
        case 'fly': if (a) this.stats.flew++; this._checkQuests(); break;
        case 'shoot': break;
        case 'eat': this.toast('食用 ' + AE_ITEMS[a].name + ' · 饱食度 +' + b, 'green'); break;
        case 'portal': this._openPortal(); break;
        case 'weapon': this.toast('切换武器：' + AE_ITEMS[a].name + ' · 伤害 ' + b, 'gold'); break;
        case 'bowkill': this.stats.bowkills++; this._checkQuests(); break;
        case 'attack': {
          const r = a || {};
          if (r.dead) {
            if (r.type === 'monster') this.stats.kills++;
            this.toast('击败 ' + r.name + (r.drops ? ' · 获得战利品' : ''), 'green');
          } else {
            this.toast('命中 ' + r.name + ' · 剩余 ' + r.hp + ' HP');
          }
          this._checkQuests();
          break;
        }
        case 'damage': {
          const flash = this.$('damage-flash');
          flash.classList.add('on');
          clearTimeout(this._damageTimer);
          this._damageTimer = setTimeout(() => flash.classList.remove('on'), 130);
          this.toast('受到 ' + Math.round(a) + ' 点伤害（' + (b || '未知') + '）');
          break;
        }
        case 'death':
          this.player.respawn(this.world);
          this.toast('你倒下了…已在出生点重生', 'gold');
          break;
        case 'mode': this.$('mode-chip').classList.toggle('creative', a === 'creative'); break;
        case 'toast': this.toast(a); break;
      }
    }

    _checkQuests() {
      let changed = false;
      for (const q of QUESTS) {
        if (this.completed[q.id]) continue;
        if ((this.stats[q.stat] || 0) >= q.goal) {
          this.completed[q.id] = true;
          changed = true;
          this.toast('目标完成：' + q.text + '  +50 经验', 'gold');
          this.audio.play('complete');
        }
      }
      this._renderQuests();
      this._checkDimQuest();
      if (changed && Object.keys(this.completed).length === QUESTS.length) {
        setTimeout(() => this.toast('全部目标达成！自由建造属于你的世界吧。', 'green'), 600);
      }
    }

    /* ---------------- 存档 ---------------- */
    _save() {
      const data = {
        v: 1, seed: this.seed, time: this.timeOfDay, weather: this.weather,
        day: this.dayCount, stats: this.stats, completed: this.completed,
        dimQuestDone: this.dimQuestDone,
        player: this.player.serialize(), blocks: this.world.serializeBlocks(),
        digs: this.world.serializeDigs()
      };
      try { localStorage.setItem(SAVE_KEY, JSON.stringify(data)); return true; }
      catch (e) { this.toast('存档失败：' + e.message); return false; }
    }

    _readSave(apply) {
      let data;
      try {
        const raw = localStorage.getItem(SAVE_KEY);
        if (!raw) { if (apply) this.toast('没有找到存档'); return false; }
        data = JSON.parse(raw);
      } catch (e) { if (apply) this.toast('存档已损坏'); return false; }
      if (!apply) return data;
      this.seed = data.seed || this.seed;
      this.timeOfDay = data.time || 0.28;
      this.weather = data.weather || 'clear';
      this.dayCount = data.day || 1;
      this.stats = Object.assign({ wood:0, stone:0, iron:0, gold:0, diamond:0, placed:0, crafted:0, flew:0, kills:0, bowkills:0, sunset:0 }, data.stats || {});
      this.completed = data.completed || {};
      this.dimQuestDone = data.dimQuestDone || {};
      this.sky.setTime(this.timeOfDay);
      this.sky.setWeather(this.weather);
      this.player.load(data.player);
      this.world.clearBlocks();
      if (data.blocks) {
        data.blocks.forEach(b => {
          const p = b.p;
          this.world.placeBlock(b.t, p[0], p[1], p[2]);
        });
      }
      this.world.loadDigs(data.digs);
      this.$('weather-tag').textContent = { clear: '晴朗', cloudy: '多云', rain: '降雨' }[this.weather];
      this._renderQuests();
      this._renderAllInventory();
      this._dimIdx = -1;
      this._updateDimensionTint();
      return true;
    }

    /* ---------------- 小地图 ---------------- */
    _drawMinimap() {
      const cv = this.$('minimap');
      const ctx = cv.getContext('2d');
      const S = cv.width, C = S / 2, scale = 0.52;
      ctx.clearRect(0, 0, S, S);
      ctx.save();
      ctx.beginPath(); ctx.arc(C, C, C - 2, 0, Math.PI * 2); ctx.clip();
      ctx.fillStyle = '#0b1620'; ctx.fillRect(0, 0, S, S);
      const px = this.player.pos.x, pz = this.player.pos.z;
      const step = 4;
      for (let y = 0; y < S; y += step) {
        for (let x = 0; x < S; x += step) {
          const wx = px + (x - C) / scale, wz = pz + (y - C) / scale;
          const h = this.world.heightAt(wx, wz);
          let col;
          if (h < 1.6) col = '#3d6573';
          else if (h < 11) col = h > 6 ? '#4d7b45' : '#5c8a4c';
          else if (h < 21) col = '#2f5b38';
          else if (h < 30) col = '#6b6d68';
          else col = '#c9d6da';
          ctx.fillStyle = col;
          ctx.fillRect(x, y, step + 1, step + 1);
        }
      }
      // 建筑
      ctx.fillStyle = '#ffd9a0';
      this.world.blocks.forEach(b => {
        const x = C + (b.position.x - px) * scale, y = C + (b.position.z - pz) * scale;
        if (x > 0 && x < S && y > 0 && y < S) ctx.fillRect(x - 2, y - 2, 4, 4);
      });
      // 矿脉
      const oreColors = { iron: '#c8d6df', gold: '#ffd35c', diamond: '#7ff0ff' };
      this.world.nodeMap.forEach(n => {
        if (!n.alive || !oreColors[n.kind]) return;
        ctx.fillStyle = oreColors[n.kind];
        const x = C + (n.x - px) * scale, y = C + (n.z - pz) * scale;
        if (x > 0 && x < S && y > 0 && y < S) { ctx.beginPath(); ctx.arc(x, y, 2.4, 0, 6.28); ctx.fill(); }
      });
      // 玩家箭头
      ctx.translate(C, C);
      ctx.rotate(-this.player.yaw + Math.PI);
      ctx.fillStyle = '#fff';
      ctx.shadowColor = '#57e6ff'; ctx.shadowBlur = 8;
      ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(6, 6); ctx.lineTo(0, 3); ctx.lineTo(-6, 6); ctx.closePath(); ctx.fill();
      ctx.restore();
      this.$('biome-label').textContent = this.world.biomeAt(px, pz);
    }

    /* ---------------- 主循环 ---------------- */
    loop() {
      requestAnimationFrame(() => this.loop());
      const now = performance.now();
      let dt = (now - this.lastTime) / 1000;
      this.lastTime = now;
      if (dt > 0.1) dt = 0.1;
      this.clock += dt;
      this.frame++;

      // 时间推进
      if (this.state === 'playing') {
        const prev = this.timeOfDay;
        this.timeOfDay = U.mod(this.timeOfDay + dt * this.timeSpeed / 720, 1);
        if (this.timeOfDay < prev) this.dayCount++;
      }
      this.sky.setTime(this.timeOfDay);

      if (this.state === 'playing') {
        this.player.update(dt);
        const tw = this.sky.twilight;
        if (tw > 0.9 && this.sky.dayAmount > 0.05 && this.sky.dayAmount < 0.95 && !this.completed.sunset) {
          this.completed.sunset = true;
          this.toast('你见证了一次壮丽的晨昏', 'gold');
        }
      } else if (this.state === 'menu') {
        // 菜单中缓慢环绕相机，作为动态背景
        this.camera.rotation.y += dt * 0.012;
        this.camera.position.x += Math.sin(this.clock * 0.1) * dt * 0.4;
      }

      this.world.active = this.state === 'playing';
      this.world.update(dt, this.player.pos, this.clock, this.sky.dayAmount);
      this.sky.update(dt, this.camera.position);
      this._updateDimensionTint();

      const day = this.sky.dayAmount;
      this.audio.tick(dt, day, this.weather === 'rain' ? 1 : 0.3);
      this.envTimer = (this.envTimer || 0) - dt;
      if (this.envTimer <= 0) {
        this.envTimer = 0.5;
        this.audio.setEnv(this.weather === 'rain' ? 0.9 : 0.35, this.weather === 'rain' ? 1 : 0, day < 0.25);
      }

      // UI 更新（限频）
      this.targetTimer -= dt;
      if (this.targetTimer <= 0 && this.state === 'playing') {
        this.targetTimer = 0.11;
        const t = this.player.updateTarget();
        const prompt = this.$('interact-prompt');
        const item = this.player.currentItem;
        const w = AE_WEAPONS[item];
        this.$('crosshair').classList.toggle('bow', !!w && w.kind === 'bow');
        if (t && (t.kind === 'resource' || t.kind === 'block' || t.kind === 'creature' || t.kind === 'terrain')) {
          prompt.classList.remove('hidden');
          const act = w ? (w.kind === 'bow' ? '左键射箭' : '左键挥砍')
            : (t.kind === 'resource' ? '左键采集' : t.kind === 'creature' ? '左键攻击' :
              t.kind === 'terrain' ? '左键挖掘' : '左键拆除');
          if (w && w.kind === 'bow') {
            this.$('interact-text').textContent = '左键射箭 · ' + w.name + ' ' + w.dmg + ' 伤害 · 箭矢 ' + (this.player.inv.arrow || 0);
          } else if (t.kind === 'block') {
            this.$('interact-text').textContent = act + ' ' + (AE_BLOCK_DEFS[t.object.userData.blockType] || {}).name;
          } else if (t.kind === 'creature') {
            const u = t.creature.userData;
            this.$('interact-text').textContent = act + ' ' + u.name + ' · ' + Math.max(0, u.hp) + ' HP' +
              (u.type !== 'monster' ? ' · 右键喂食' : '');
          } else if (t.kind === 'terrain') {
            this.$('interact-text').textContent = '左键挖掘地形 · 获得石料';
          } else {
            this.$('interact-text').textContent = act + ' ' +
              ({ trunk:'树木', pine:'松树', leaf:'树木', rock:'岩石', iron:'铁矿', gold:'金矿', diamond:'钻石矿', bush:'灌木' }[t.node.kind] || '资源');
          }
        } else prompt.classList.add('hidden');
        this._updateCompass();
      }

      this.minimapTimer -= dt;
      if (this.minimapTimer <= 0) { this.minimapTimer = 0.35; this._drawMinimap(); }

      // HUD 数值
      this.$('hp-fill').style.width = this.player.hp + '%';
      this.$('st-fill').style.width = this.player.stamina + '%';
      this.$('hunger-fill').style.width = this.player.hunger + '%';
      this.$('hunger-text').textContent = Math.round(this.player.hunger);
      this.$('hp-text').textContent = Math.round(this.player.hp);
      this.$('st-text').textContent = Math.round(this.player.stamina);
      const wet = !!this.player.underwater;
      this.$('oxygen-row').style.display = wet ? '' : 'none';
      this.$('oxygen-fill').style.width = this.player.oxygen + '%';
      this.$('oxygen-text').textContent = Math.round(this.player.oxygen);
      this.$('underwater-filter').style.opacity = wet ? '1' : '0';
      this.$('coords').textContent = `X ${Math.round(this.player.pos.x)} · Y ${Math.round(this.player.pos.y)} · Z ${Math.round(this.player.pos.z)}`;
      const hh = Math.floor(this.timeOfDay * 24), mm = Math.floor((this.timeOfDay * 24 - hh) * 60);
      this.$('clock-time').textContent = String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0');
      this.$('clock-day').textContent = '第 ' + this.dayCount + ' 天';
      this.$('clock-icon').textContent = day > 0.4 ? '☀' : (day > 0.12 ? '◐' : '☾');
      this.$('time-fill').style.width = (this.timeOfDay * 100) + '%';

      this.fpsCount++; this.fpsTimer += dt;
      if (this.fpsTimer > 0.5) {
        this.$('fps').textContent = Math.round(this.fpsCount / this.fpsTimer);
        this.$('drawcalls').textContent = this.renderer.info.render.calls;
        this.fpsCount = 0; this.fpsTimer = 0;
      }

      if (this.state === 'playing') {
        this.saveTimer -= dt;
        if (this.saveTimer <= 0) { this.saveTimer = 60; this._save(); }
      }

      if (this.useComposer && this.bloom && this.bloom.strength > 0) this.composer.render();
      else this.renderer.render(this.scene, this.camera);
    }
  }

  window.addEventListener('DOMContentLoaded', () => {
    const g = new Game();
    global.AE_Game = g;
    try { g.init(); g.loop(); }
    catch (err) {
      console.error(err);
      document.getElementById('loading-text').textContent = '初始化失败：' + err.message;
    }
  });
})(window);
