/* ============================================================
 *  AETHERIA — 玩家控制 / 交互 / 背包
 * ============================================================ */
(function (global) {
  'use strict';
  const U = AE_Utils;

  const ITEMS = {
    wood:      { name: '原木',     icon: '▤', color: '#b17b45' },
    stone:     { name: '石块',     icon: '◆', color: '#a9b3bb' },
    fiber:     { name: '植物纤维', icon: '≋', color: '#9fd986' },
    plank:     { name: '木板',     icon: '▥', color: '#dcae74' },
    glass:     { name: '玻璃',     icon: '◇', color: '#b9ecff' },
    torch:     { name: '火把',     icon: '✧', color: '#ffc27a' },
    platform:  { name: '平台',     icon: '▬', color: '#c5ced4' },
    hide:      { name: '兽皮',     icon: '▨', color: '#d8b48c' },
    iron:      { name: '铁矿',     icon: '◈', color: '#b9c9d2' },
    goldOre:   { name: '金矿',     icon: '◈', color: '#ffd35c' },
    diamondOre:{ name: '钻石矿',   icon: '◈', color: '#7ff0ff' },
    woodPick:    { name: '木镐',   icon: '⛏', color: '#c08d55' },
    stonePick:   { name: '石镐',   icon: '⛏', color: '#aebcc7' },
    ironPick:    { name: '铁镐',   icon: '⛏', color: '#d5e0e8' },
    goldPick:    { name: '金镐',   icon: '⛏', color: '#ffd35c' },
    diamondPick: { name: '钻石镐', icon: '⛏', color: '#7ff0ff' },
    sword:       { name: '石剑',   icon: '⚔', color: '#aebcc7' },
    ironSword:   { name: '铁剑',   icon: '⚔', color: '#d5e0e8' },
    goldSword:   { name: '金剑',   icon: '⚔', color: '#ffd35c' },
    diamondSword:{ name: '钻石剑', icon: '⚔', color: '#7ff0ff' },
    bow:         { name: '猎弓',   icon: '弓', color: '#c9965c' },
    ironBow:     { name: '铁弓',   icon: '弓', color: '#cfdbe3' },
    diamondBow:  { name: '钻石弓', icon: '弓', color: '#7ff0ff' },
    arrow:       { name: '箭矢',   icon: '➤', color: '#e9d6a4' },
    portal:      { name: '传送门', icon: '◎', color: '#d9a6ff' },
    meatBird:    { name: '飞鸟肉', icon: '肉', color: '#e8b07a' },
    meatDeer:    { name: '鹿肉',   icon: '肉', color: '#d07a5c' },
    meatMonster: { name: '暗影肉', icon: '肉', color: '#b06ab0' }
  };

  // 越难遇到的生物，肉恢复的饱食度越高
  const FOOD = { meatBird: 14, meatDeer: 34, meatMonster: 58 };

  // 武器数据表：材质等级决定伤害与外观（钻石剑最高）
  const WEAPONS = {
    sword:        { kind: 'sword', tier: 'stone',   dmg: 7,  name: '石剑' },
    ironSword:    { kind: 'sword', tier: 'iron',    dmg: 13, name: '铁剑' },
    goldSword:    { kind: 'sword', tier: 'gold',    dmg: 17, name: '金剑' },
    diamondSword: { kind: 'sword', tier: 'diamond', dmg: 32, name: '钻石剑' },
    bow:          { kind: 'bow',   tier: 'stone',   dmg: 8,  name: '猎弓' },
    ironBow:      { kind: 'bow',   tier: 'iron',    dmg: 14, name: '铁弓' },
    diamondBow:   { kind: 'bow',   tier: 'diamond', dmg: 26, name: '钻石弓' }
  };
  const WEAPON_ORDER = ['sword', 'ironSword', 'goldSword', 'diamondSword', 'bow', 'ironBow', 'diamondBow'];

  // 镐等级：徒手 0，木 1，石 2，铁/金 3，钻石 4
  const TOOLS = {
    woodPick: { tier: 1, name: '木镐' }, stonePick: { tier: 2, name: '石镐' },
    ironPick: { tier: 3, name: '铁镐' }, goldPick: { tier: 3, name: '金镐' },
    diamondPick: { tier: 4, name: '钻石镐' }
  };

  const RECIPES = [
    { out: 'plank',      amount: 4, cost: { wood: 2 } },
    { out: 'glass',      amount: 2, cost: { stone: 2, iron: 1 } },
    { out: 'torch',      amount: 3, cost: { wood: 1, stone: 1 } },
    { out: 'platform',   amount: 2, cost: { plank: 3, stone: 1 } },
    { out: 'torch',      amount: 3, cost: { hide: 1, wood: 1 } },
    { out: 'arrow',      amount: 6, cost: { stone: 1, wood: 1, fiber: 1 } },
    { out: 'woodPick',   amount: 1, cost: { wood: 3 } },
    { out: 'stonePick',  amount: 1, cost: { stone: 3, wood: 2 } },
    { out: 'ironPick',   amount: 1, cost: { iron: 3, wood: 2 } },
    { out: 'goldPick',   amount: 1, cost: { goldOre: 3, wood: 2 } },
    { out: 'diamondPick',amount: 1, cost: { diamondOre: 3, wood: 2 } },
    { out: 'sword',      amount: 1, cost: { stone: 3, wood: 2 } },
    { out: 'ironSword',  amount: 1, cost: { iron: 3, wood: 2 } },
    { out: 'goldSword',  amount: 1, cost: { goldOre: 3, wood: 2 } },
    { out: 'diamondSword',amount:1, cost: { diamondOre: 3, wood: 2 } },
    { out: 'bow',        amount: 1, cost: { wood: 3, fiber: 4 } },
    { out: 'ironBow',    amount: 1, cost: { iron: 2, wood: 2, fiber: 5 } },
    { out: 'diamondBow', amount: 1, cost: { diamondOre: 2, wood: 2, fiber: 6 } },
    { out: 'portal',     amount: 1, cost: { diamondOre: 2, goldOre: 2, iron: 2 } }
  ];
  const HOTBAR_DEFAULT = new Array(12).fill(null);

  class Player {
    constructor(camera, world, audio) {
      this.camera = camera;
      this.world = world;
      this.audio = audio;
      this.pos = new THREE.Vector3(0, 12, 0);
      this.velY = 0;
      this.yaw = 0.6;
      this.pitch = -0.06;
      this.eyeHeight = 1.72;
      this.radius = 0.45;
      this.flying = false;
      this.mode = 'survival';
      this.onGround = false;
      this.keys = {};
      this.hp = 100;
      this.maxHp = 100;
      this.stamina = 100;
      this.hunger = 100;
      this.oxygen = 100;
      this.lastDamage = -99;
      this.fallStart = null;
      this.fallPeak = null;
      this.dead = false;
      this.bob = 0;
      this.stepTimer = 0;
      this.raycaster = new THREE.Raycaster();
      this.raycaster.far = 8;
      this.center = new THREE.Vector2(0, 0);
      this.target = null;
      // 开局背包为空，一切从徒手撸木头开始
      this.inv = {};
      for (const k in ITEMS) this.inv[k] = 0;
      this.hotbar = HOTBAR_DEFAULT.slice();
      this.selected = 0;
      this.attackCooldown = 0;
      this.swingT = 0;
      this.shootT = 0;
      this.onEvent = () => {};
      this._tmp = new THREE.Vector3();
      this._buildViewModel();
      this.applyCamera();
    }

    applyCamera() {
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.set(this.pitch, this.yaw, 0);
      this.camera.position.set(this.pos.x, this.pos.y + this.eyeHeight + this.bob, this.pos.z);
    }

    /* ---------------- 第一人称手持武器 ---------------- */
    _buildViewModel() {
      const view = new THREE.Group();
      view.position.set(0.6, -0.55, -1.05);
      view.scale.setScalar(0.86);
      this.camera.add(view);
      this.viewRoot = view;

      const fill = new THREE.PointLight(0xffe9c8, 0.6, 5);
      fill.position.set(0.4, 0.5, 0.7);
      this.camera.add(fill);

      // 木 / 石 / 铁 / 金 / 钻石材质：颜色、金属度、发光逐级变化
      const std = (color, metalness, roughness, emissive, intensity) =>
        new THREE.MeshStandardMaterial({ color, metalness, roughness, emissive, emissiveIntensity: intensity, fog: false });
      this.weaponMats = {
        wood: {
          blade: std(0x8b6238, 0.03, 0.92, 0x1a0e04, 0.18),
          trim:  std(0x6f4d2c, 0.05, 0.9, 0x140b04, 0.2),
          bow:   std(0x96663a, 0.05, 0.85, 0x2a1608, 0.5),
          string: 0xf1ead8
        },
        stone: {
          blade: std(0x929ea6, 0.14, 0.8, 0x0b1014, 0.18),
          trim:  std(0x8b7357, 0.3, 0.65, 0x181008, 0.3),
          bow:   std(0x96663a, 0.05, 0.85, 0x2a1608, 0.5),
          string: 0xf1ead8
        },
        iron: {
          blade: std(0xc6d3dc, 0.74, 0.34, 0x101820, 0.22),
          trim:  std(0xd2dce4, 0.8, 0.3, 0x182028, 0.25),
          bow:   std(0xb4c2cc, 0.66, 0.4, 0x121a20, 0.25),
          string: 0xd9e8f2
        },
        gold: {
          blade: std(0xffd35c, 0.68, 0.33, 0x5a3000, 0.35),
          trim:  std(0xffe08a, 0.72, 0.3, 0x4a2800, 0.4),
          bow:   std(0xf0c260, 0.6, 0.36, 0x4a2800, 0.35),
          string: 0xffedbb
        },
        diamond: {
          blade: std(0x7ff0ff, 0.55, 0.16, 0x1490b8, 0.9),
          trim:  std(0xbdf8ff, 0.58, 0.18, 0x1490b8, 0.6),
          bow:   std(0x6fe4ff, 0.5, 0.2, 0x1080a8, 0.75),
          string: 0xd6fbff
        }
      };
      const steel = this.weaponMats.stone.blade;
      const gold = this.weaponMats.stone.trim;
      const wood = this.weaponMats.stone.bow;
      const grip = new THREE.MeshStandardMaterial({
        color: 0x5a3823, roughness: 0.95, emissive: 0x180d06, emissiveIntensity: 0.5, fog: false
      });
      const stringMat = new THREE.MeshBasicMaterial({ color: 0xf1ead8, fog: false });
      this.bowStringMat = stringMat;

      // —— 石剑 ——
      const sword = new THREE.Group();
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.045, 0.3, 7), grip);
      handle.position.y = -0.22;
      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.045, 0.075), gold);
      guard.position.y = -0.055;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.68, 0.028), steel);
      blade.position.y = 0.3;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.047, 0.16, 4), steel);
      tip.position.y = 0.71;
      tip.rotation.y = Math.PI / 4;
      const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.6, 0.032), gold);
      ridge.position.set(0, 0.3, 0.004);
      const gemGeo = new THREE.OctahedronGeometry(0.055, 0);
      const swordGem = new THREE.Mesh(gemGeo, this.weaponMats.diamond.blade);
      swordGem.position.set(0, -0.02, 0.065);
      swordGem.visible = false;
      sword.add(handle, guard, blade, tip, ridge, swordGem);
      sword.rotation.set(-0.16, -0.1, -0.52);
      view.add(sword);
      this.viewSword = sword;
      this.swordBladeParts = [blade, tip];
      this.swordTrimParts = [guard, ridge];
      this.swordGem = swordGem;

      // —— 猎弓 ——
      const bow = new THREE.Group();
      const arc = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.026, 6, 30, Math.PI * 1.22), wood);
      arc.rotation.z = Math.PI * 0.39;
      bow.add(arc);
      const tipGeo = new THREE.SphereGeometry(0.038, 6, 5);
      const caps = [];
      for (const s of [-1, 1]) {
        const cap = new THREE.Mesh(tipGeo, gold);
        cap.position.set(0.02, s * 0.435, 0);
        bow.add(cap); caps.push(cap);
      }
      // 弓弦：两段细杆在中间汇合，射击时向后拉伸
      const strGeo = new THREE.CylinderGeometry(0.006, 0.006, 0.44, 4);
      const strTop = new THREE.Mesh(strGeo, stringMat);
      const strBottom = new THREE.Mesh(strGeo, stringMat);
      const stringGroup = new THREE.Group();
      stringGroup.add(strTop, strBottom);
      bow.add(stringGroup);
      const drawArrow = new THREE.Group();
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.72, 5), wood);
      shaft.rotation.x = Math.PI / 2;
      shaft.position.z = -0.34;
      const head = new THREE.Mesh(new THREE.ConeGeometry(0.031, 0.11, 5), steel);
      head.rotation.x = -Math.PI / 2;
      head.position.z = -0.74;
      const feather = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.006, 0.12), stringMat);
      feather.position.z = 0.02;
      drawArrow.add(shaft, head, feather);
      drawArrow.position.set(0.1, 0, 0);
      bow.add(drawArrow);
      const bowGem = new THREE.Mesh(gemGeo, this.weaponMats.diamond.bow);
      bowGem.position.set(0.02, 0, 0.075);
      bowGem.visible = false;
      bow.add(bowGem);
      bow.rotation.set(0.05, -0.12, 0.1);
      bow.position.set(-0.05, 0.02, 0);
      view.add(bow);
      this.viewBow = bow;
      this.bowString = stringGroup;
      this.bowStringParts = [strTop, strBottom];
      this.bowArrow = drawArrow;
      this.bowArcParts = [arc].concat(caps);
      this.bowArrowHead = head;
      this.bowGem = bowGem;

      // —— 镐子：弯柄 + 双端镐头 + 金属箍 + 皮绳 ——
      const pick = new THREE.Group();
      const leather = new THREE.MeshStandardMaterial({
        color: 0x4a3324, roughness: 1, emissive: 0x150c05, emissiveIntensity: 0.5, fog: false
      });
      const handleCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.08, -0.46, 0.015),
        new THREE.Vector3(-0.03, -0.18, 0),
        new THREE.Vector3(0.03, 0.12, 0),
        new THREE.Vector3(0.07, 0.36, 0)
      ]);
      const pickShaft = new THREE.Mesh(new THREE.TubeGeometry(handleCurve, 12, 0.03, 6, false), grip);
      const pickBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.62, 7), this.weaponMats.stone.blade);
      pickBeam.rotation.set(0.12, 0, Math.PI / 2);
      pickBeam.position.set(0.07, 0.36, 0);
      const pickTipL = new THREE.Mesh(new THREE.ConeGeometry(0.058, 0.24, 6), this.weaponMats.stone.blade);
      pickTipL.rotation.set(-0.12, 0, Math.PI / 2);
      pickTipL.position.set(-0.27, 0.33, 0);
      const pickTipR = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.085, 0.045), this.weaponMats.stone.blade);
      pickTipR.position.set(0.38, 0.39, 0);
      pickTipR.rotation.z = -0.16;
      const ferrule = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.016, 5, 12), this.weaponMats.stone.trim);
      ferrule.rotation.x = Math.PI / 2;
      ferrule.position.set(0.055, 0.28, 0);
      pick.add(pickShaft, pickBeam, pickTipL, pickTipR, ferrule);
      for (let i = 0; i < 3; i++) {
        const wrap = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.008, 4, 10), leather);
        wrap.rotation.x = Math.PI / 2;
        wrap.position.set(-0.02 + i * 0.018, 0.02 + i * 0.055, 0);
        pick.add(wrap);
      }
      pick.rotation.set(-0.24, -0.12, -0.48);
      pick.position.set(0.02, 0, -0.05);
      view.add(pick);
      this.viewPick = pick;
      this.pickHeadParts = [pickBeam, pickTipL, pickTipR];
      this.pickTrimParts = [ferrule];

      this.viewSword.visible = false;
      this.viewBow.visible = false;
      this.viewPick.visible = false;
    }

    /** 按材质档位切换手持模型外观 */
    _applyWeaponTier(tier) {
      if (this._weaponTier === tier) return;
      this._weaponTier = tier;
      const m = this.weaponMats[tier];
      this.swordBladeParts.forEach(o => { o.material = m.blade; });
      this.swordTrimParts.forEach(o => { o.material = m.trim; });
      this.bowArcParts.forEach(o => { o.material = m.bow; });
      this.bowArrowHead.material = m.blade;
      this.pickHeadParts.forEach(o => { o.material = m.blade; });
      this.pickTrimParts.forEach(o => { o.material = m.trim; });
      this.bowStringMat.color.setHex(m.string);
      this.swordGem.visible = tier === 'diamond';
      this.bowGem.visible = tier === 'diamond';
    }

    _updateViewModel(dt) {
      const item = this.currentItem;
      const weapon = WEAPONS[item];
      const tool = TOOLS[item];
      const PICK_TIER = { woodPick: 'wood', stonePick: 'stone', ironPick: 'iron', goldPick: 'gold', diamondPick: 'diamond' };
      this._applyWeaponTier(weapon ? weapon.tier : (tool ? PICK_TIER[item] : 'stone'));
      const showSword = !!weapon && weapon.kind === 'sword';
      const showBow = !!weapon && weapon.kind === 'bow';
      this.viewSword.visible = showSword;
      this.viewBow.visible = showBow;
      this.viewPick.visible = !!tool;
      const k = Math.min(1, dt * 14);
      this.viewRoot.position.y = -0.55 + this.bob * 1.15;
      this.viewRoot.position.x = 0.6 + Math.abs(this.bob) * 0.12;

      if (this.swingT > 0) this.swingT = Math.max(0, this.swingT - dt);
      const sw = this.swingT > 0 ? Math.sin((1 - this.swingT / 0.3) * Math.PI) : 0;
      this.viewSword.rotation.z += (-0.52 - sw * 1.75 - this.viewSword.rotation.z) * k;
      this.viewSword.rotation.x += (-0.16 - sw * 0.62 - this.viewSword.rotation.x) * k;
      this.viewSword.position.x += (sw * 0.14 - this.viewSword.position.x) * k;
      this.viewPick.rotation.z += (-0.48 - sw * 1.5 - this.viewPick.rotation.z) * k;
      this.viewPick.rotation.x += (-0.24 - sw * 0.55 - this.viewPick.rotation.x) * k;

      if (this.shootT > 0) this.shootT = Math.max(0, this.shootT - dt);
      const sh = this.shootT > 0 ? Math.sin((1 - this.shootT / 0.24) * Math.PI) : 0;
      this.viewBow.position.z += (-sh * 0.2 - this.viewBow.position.z) * k;
      this.bowArrow.visible = sh < 0.55;
      this.bowArrow.position.z = -sh * 0.34;
      this.bowStringParts[0].position.set(0.05 + sh * 0.12, 0.22, 0);
      this.bowStringParts[1].position.set(0.05 + sh * 0.12, -0.22, 0);
      this.bowStringParts[0].rotation.z = -0.12 - sh * 0.25;
      this.bowStringParts[1].rotation.z = 0.12 + sh * 0.25;
    }

    onMouseMove(dx, dy) {
      const s = 0.0022;
      this.yaw -= dx * s;
      this.pitch = U.clamp(this.pitch - dy * s, -1.45, 1.45);
      this.applyCamera();
    }

    scroll(delta) {
      this.selected = U.mod(this.selected + (delta > 0 ? 1 : -1), this.hotbar.length);
      this.audio.play('pickup');
      this.onEvent('hotbar');
    }

    select(i) {
      this.selected = U.clamp(i, 0, this.hotbar.length - 1);
      this.onEvent('hotbar');
    }

    /** X 键：在六把武器之间循环切换 */
    cycleWeapon() {
      const i = WEAPON_ORDER.indexOf(this.currentItem);
      for (let n = 1; n <= WEAPON_ORDER.length; n++) {
        const key = WEAPON_ORDER[(i + n + WEAPON_ORDER.length) % WEAPON_ORDER.length];
        const slot = this.hotbar.indexOf(key);
        if (slot >= 0) {
          this.select(slot);
          this.audio.play('mode');
          this.onEvent('weapon', key, WEAPONS[key].dmg);
          return key;
        }
      }
      return null;
    }

    get currentItem() { return this.hotbar[this.selected]; }

    addItem(key, n) {
      if (!ITEMS[key]) return;
      this.inv[key] = (this.inv[key] || 0) + n;
      this.onEvent('inventory', key, n);
    }

    hasItem(key, n) { return (this.inv[key] || 0) >= n; }

    consume(key, n) {
      if (!this.hasItem(key, n)) return false;
      this.inv[key] -= n;
      this.onEvent('inventory');
      return true;
    }

    craft(recipe) {
      if (!this.hasItem(recipe.out, 0) && !ITEMS[recipe.out]) return false;
      for (const k in recipe.cost) {
        if (!this.hasItem(k, recipe.cost[k])) { this.audio.play('error'); return false; }
      }
      for (const k in recipe.cost) this.inv[k] -= recipe.cost[k];
      this.inv[recipe.out] = (this.inv[recipe.out] || 0) + recipe.amount;
      this.audio.play('craft');
      this.onEvent('craft', recipe.out, recipe.amount);
      return true;
    }

    /* ---------------- 移动 ---------------- */
    update(dt) {
      const k = this.keys;
      let fx = 0, fz = 0;
      if (k['KeyW'] || k['ArrowUp']) fz += 1;
      if (k['KeyS'] || k['ArrowDown']) fz -= 1;
      if (k['KeyD'] || k['ArrowRight']) fx += 1;
      if (k['KeyA'] || k['ArrowLeft']) fx -= 1;
      const len = Math.hypot(fx, fz);
      if (len > 0) { fx /= len; fz /= len; }

      const sprinting = (k['ShiftLeft'] || k['ShiftRight']) && !this.flying && len > 0 && this.stamina > 2;
      let speed = this.flying ? 20 : (sprinting ? 12.5 : 7.2);
      if (sprinting) this.stamina = Math.max(0, this.stamina - 22 * dt);
      else this.stamina = Math.min(100, this.stamina + (this.flying ? 8 : 15) * dt);

      const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
      const dx = (fx * cos - fz * sin) * speed * dt;
      const dz = (-fx * sin - fz * cos) * speed * dt;

      // 方块碰撞（逐轴）
      const tryAxis = (axis, delta) => {
        const nx = this.pos.x + (axis === 'x' ? delta : 0);
        const nz = this.pos.z + (axis === 'z' ? delta : 0);
        if (this._blockCollision(nx, this.pos.y, nz)) return;
        if (axis === 'x') this.pos.x = nx; else this.pos.z = nz;
      };
      tryAxis('x', dx);
      tryAxis('z', dz);

      const ground = this.world.heightAt(this.pos.x, this.pos.z);
      if (this.flying) {
        let vy = 0;
        if (k['Space']) vy += 1;
        if (k['ControlLeft'] || k['ControlRight']) vy -= 1;
        this.pos.y += vy * speed * dt;
        this.pos.y = Math.max(ground + 1.2, Math.min(300, this.pos.y));
        this.fallPeak = null;
      } else {
        if (k['Space'] && this.onGround && this.stamina > 8) {
          this.velY = 9.2;
          this.stamina -= 8;
          this.onGround = false;
          this.audio.play('jump');
        }
        this.velY -= 24 * dt;
        this.pos.y += this.velY * dt;
        if (this.pos.y <= ground) {
          const fallDist = this.fallPeak === null ? 0 : this.fallPeak - ground;
          if (!this.onGround && this.velY < -8) this.audio.play('step');
          this.pos.y = ground;
          this.velY = 0;
          this.onGround = true;
          if (fallDist > 8) this.damage((fallDist - 8) * 2.4, '坠落');
          this.fallPeak = null;
        } else {
          this.onGround = false;
          if (this.fallPeak === null || this.pos.y > this.fallPeak) this.fallPeak = this.pos.y;
        }
      }

      // 饱食度消耗、水下氧气与饥饿/溺水伤害
      if (this.mode === 'survival' && !this.dead) {
        this.hunger = Math.max(0, this.hunger - dt * 0.34);
        const underwater = (this.pos.y + this.eyeHeight) < this.world.WATER_LEVEL;
        this.underwater = underwater;
        this.oxygen = underwater
          ? Math.max(0, this.oxygen - dt * 7)
          : Math.min(100, this.oxygen + dt * 22);
        const danger = this.hunger <= 0 ? '饥饿'
          : (underwater && this.oxygen <= 0 ? '溺水' : null);
        this.envDanger = !!danger;
        if (danger) {
          this.hp = Math.max(0, this.hp - dt * 2.2);
          this._envTimer = (this._envTimer || 0) - dt;
          if (this._envTimer <= 0) {
            this._envTimer = 2.5;
            this.lastDamage = performance.now() / 1000;
            this.audio.play('hurt');
            this.onEvent('damage', 5, danger);
            if (this.hp <= 0) { this.dead = true; this.onEvent('death', danger); }
          }
        }
      } else { this.underwater = false; this.envDanger = false; }

      // 生存模式脱战 8 秒、饱食充足且无环境伤害时缓慢恢复生命
      if (this.mode === 'survival' && this.hp < this.maxHp && !this.dead &&
          !this.envDanger && this.hunger > 25 && performance.now() / 1000 - this.lastDamage > 8) {
        this.hp = Math.min(this.maxHp, this.hp + 2.2 * dt);
      }

      // 行走头部起伏
      if (len > 0 && this.onGround && !this.flying) {
        this.bob = Math.sin((this.bob += dt * (sprinting ? 13 : 9)) * 0.5) * 0.045;
        this.stepTimer -= dt;
        if (this.stepTimer <= 0) {
          this.stepTimer = sprinting ? 0.32 : 0.48;
          this.audio.play('step');
        }
      } else this.bob *= 0.85;

      if (this.pos.y < -20) {
        this.pos.set(0, this.world.heightAt(0, 0) + 2, 0);
        this.velY = 0;
      }
      this.attackCooldown = Math.max(0, this.attackCooldown - dt);
      this._updateViewModel(dt);
      this.applyCamera();
    }

    _blockCollision(x, y, z) {
      const minX = Math.floor((x - this.radius) / 2) * 2;
      const maxX = Math.floor((x + this.radius) / 2) * 2;
      const minZ = Math.floor((z - this.radius) / 2) * 2;
      const maxZ = Math.floor((z + this.radius) / 2) * 2;
      for (let bx = minX; bx <= maxX + 2; bx += 2) {
        for (let bz = minZ; bz <= maxZ + 2; bz += 2) {
          for (let by = Math.floor(y) - 1; by <= Math.floor(y) + 2; by += 2) {
            const b = this.world.blocks.get(this.world.blockKey(bx, by, bz));
            if (!b || b.userData.blockType === 'torch') continue;
            if (Math.abs(x - bx) < 1.05 && Math.abs(z - bz) < 1.05 && Math.abs(y - by) < 1.6) return true;
          }
        }
      }
      return false;
    }

    toggleFly() {
      if (this.mode === 'survival') {
        this.audio.play('error');
        this.onEvent('toast', '生存模式无法飞行，按 M 切换到创造模式');
        return false;
      }
      this.flying = !this.flying;
      this.velY = 0;
      this.onEvent('fly', this.flying);
      return this.flying;
    }

    setMode(mode) {
      this.mode = mode;
      if (mode === 'survival') this.flying = false;
      this.audio.play('mode');
      this.onEvent('mode', mode);
    }

    damage(amount, source) {
      if (this.mode === 'creative' || this.dead || amount <= 0) return false;
      this.hp = Math.max(0, this.hp - amount);
      this.lastDamage = performance.now() / 1000;
      this.audio.play('hurt');
      this.onEvent('damage', amount, source);
      if (this.hp <= 0) {
        this.dead = true;
        this.onEvent('death', source);
      }
      return true;
    }

    respawn(world) {
      this.dead = false;
      this.hp = this.maxHp;
      this.stamina = 100;
      this.hunger = 100;
      this.oxygen = 100;
      this.pos.set(0, world.heightAt(0, 0) + 1.5, 0);
      this.velY = 0;
      this.fallStart = null;
      this.fallPeak = null;
      this.lastDamage = performance.now() / 1000;
      this.applyCamera();
    }

    /* ---------------- 交互 ---------------- */
    updateTarget() {
      this.raycaster.setFromCamera(this.center, this.camera);
      const hits = this.raycaster.intersectObjects(this.world.nearbyInteractables(this.pos), true);
      let result = null;
      for (const h of hits) {
        if (!h.object.visible || h.distance > 8) continue;
        let obj = h.object;
        while (obj.parent && !obj.userData.kind) obj = obj.parent;
        const kind = obj.userData.kind;
        if (kind === 'grass') continue; // 草不作为交互目标
        if (kind === 'block') {
          result = { kind: 'block', object: obj, point: h.point, distance: h.distance, face: h.face, mesh: h.object };
        } else if (kind === 'creature') {
          result = { kind: 'creature', creature: obj, object: obj, point: h.point, distance: h.distance, face: h.face, mesh: h.object };
        } else if (kind === 'terrain') {
          result = { kind: 'terrain', object: obj, point: h.point, distance: h.distance, face: h.face, mesh: h.object };
        } else {
          const node = this.world.nodeMap.get(obj.uuid + ':' + h.instanceId);
          if (node && node.alive) {
            result = { kind: 'resource', node, object: obj, point: h.point, distance: h.distance, face: h.face, mesh: h.object };
          } else if (!result) {
            result = { kind: 'other', object: obj, point: h.point, distance: h.distance, face: h.face, mesh: h.object };
          }
        }
        break;
      }
      this.target = result;
      return result;
    }

    /** 左键：持弓射箭；否则破坏方块 / 采集资源 / 攻击生物 */
    attack() {
      const item = this.currentItem;
      const weapon = WEAPONS[item];
      const tool = TOOLS[item];
      if (weapon && weapon.kind === 'bow') return this.shootArrow();
      if (this.attackCooldown > 0) return false;
      this.attackCooldown = weapon ? 0.34 : (tool ? 0.38 : 0.26);
      if (weapon || tool) {
        this.swingT = 0.3;
        this.audio.play((weapon && weapon.tier === 'diamond') || (tool && tool.tier === 4) ? 'shine' : 'swing');
      }
      const t = this.target || this.updateTarget();
      if (!t) return !!(weapon || tool);
      if (t.kind === 'creature') {
        const dmg = weapon ? weapon.dmg : 2;
        const res = this.world.damageCreature(t.creature, dmg);
        if (!res) return false;
        for (const k in (res.drops || {})) this.addItem(k, res.drops[k]);
        this.audio.play(res.dead ? 'monsterDeath' : 'hit');
        this.onEvent('attack', res, t.creature);
        return true;
      }
      if (t.kind === 'block') {
        const type = this.world.removeBlock(t.object);
        if (type) {
          this.addItem(type, 1);
          this.audio.play('break');
          this.onEvent('break', type);
          return true;
        }
      } else if (t.kind === 'terrain') {
        const drops = this.world.digTerrain(t.point.x, t.point.z);
        for (const k in drops) this.addItem(k, drops[k]);
        this.audio.play('break');
        this.onEvent('break', 'stone');
        return true;
      } else if (t.kind === 'resource') {
        const tool = TOOLS[item];
        const res = this.world.harvest(t.node, tool ? tool.tier : 0);
        if (res && res.blocked) {
          this.audio.play('error');
          this.onEvent('toast', '需要' + res.need + '才能采集' + res.name);
          return false;
        }
        if (res) {
          for (const k in res.drops) this.addItem(k, res.drops[k]);
          this.audio.play(res.dead ? 'break' : 'pickup');
          this.onEvent('harvest', res.kind, res.drops, res.dead);
          return true;
        }
      }
      this.audio.play('error');
      return false;
    }

    /** 射出一支箭，命中生物时回调伤害结果 */
    shootArrow() {
      const weapon = WEAPONS[this.currentItem];
      if (!weapon || weapon.kind !== 'bow') return false;
      if (this.attackCooldown > 0) return false;
      if (!this.hasItem(this.currentItem, 1)) {
        this.audio.play('error');
        this.onEvent('toast', '需要一把' + ITEMS[this.currentItem].name);
        return false;
      }
      if (!this.hasItem('arrow', 1)) {
        this.audio.play('error');
        this.onEvent('toast', '箭矢不足 · 在制作台制作');
        return false;
      }
      this.attackCooldown = 0.42;
      this.shootT = 0.24;
      this.consume('arrow', 1);
      this.audio.play(weapon.tier === 'diamond' ? 'shine' : 'bow');
      const dir = new THREE.Vector3();
      this.camera.getWorldDirection(dir);
      const origin = this.camera.position.clone().addScaledVector(dir, 1.15);
      origin.y -= 0.16;
      this.world.fireArrow(origin, dir, weapon.dmg, (res, creature) => {
        for (const k in (res.drops || {})) this.addItem(k, res.drops[k]);
        this.audio.play(res.dead ? 'monsterDeath' : 'hit');
        this.onEvent('attack', res, creature);
        if (res.dead) this.onEvent('bowkill');
      });
      this.onEvent('shoot', 'arrow');
      return true;
    }

    /** 右键：与生物交互，否则放置当前方块 */
    interact() {
      const held = this.currentItem;
      if (FOOD[held]) {
        if (this.hunger >= 100) { this.onEvent('toast', '已经饱了'); return false; }
        if (!this.consume(held, 1)) return false;
        this.hunger = Math.min(100, this.hunger + FOOD[held]);
        this.audio.play('feed');
        this.onEvent('eat', held, FOOD[held]);
        return true;
      }
      if (this.currentItem === 'portal') {
        if (!this.hasItem('portal', 1)) { this.audio.play('error'); return false; }
        this.audio.play('shine');
        this.onEvent('portal');
        return true;
      }
      const t = this.target || this.updateTarget();
      if (t && t.kind === 'creature') {
        const res = this.world.interactCreature(t.creature, 'fiber');
        if (!res) return false;
        if (res.consume && !this.consume('fiber', 1)) {
          this.onEvent('toast', '材料不足');
          this.audio.play('error');
          return false;
        }
        this.audio.play(res.consume ? 'feed' : 'pickup');
        this.onEvent('toast', res.text);
        return true;
      }
      return this.place();
    }

    place() {
      const item = this.currentItem;
      if (!AE_BLOCK_DEFS[item]) {
        this.audio.play('error');
        if (WEAPONS[item]) this.onEvent('toast', WEAPONS[item].name + '不能放置 · 左键使用 / X 切换武器');
        else if (item === 'arrow') this.onEvent('toast', '箭矢用左键搭弓射出');
        else this.onEvent('toast', '该物品不能放置');
        return false;
      }
      const target = this.target || this.updateTarget();
      if (!target || !target.face) {
        // 没有瞄准方块时，向脚下前方靠地面处放置
        const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
        const x = Math.round((this.pos.x + fx * 2.5) / 2) * 2;
        const z = Math.round((this.pos.z + fz * 2.5) / 2) * 2;
        const y = Math.round((this.world.heightAt(x, z) + 1.5) / 2) * 2;
        return this._placeAt(item, x, y, z);
      }
      if (!this.hasItem(item, 1)) { this.audio.play('error'); this.onEvent('toast', '材料不足'); return false; }
      const n = this._tmp.copy(target.face.normal);
      if (target.mesh && target.mesh.matrixWorld) {
        const nm = new THREE.Matrix3().getNormalMatrix(target.mesh.matrixWorld);
        n.applyMatrix3(nm).normalize();
      }
      if (Math.abs(n.y) < 0.45) n.set(0, 1, 0);
      n.y = Math.abs(n.y);
      const p = target.point.clone().addScaledVector(n, 1.5);
      const x = Math.round(p.x / 2) * 2;
      const z = Math.round(p.z / 2) * 2;
      let y = Math.round(p.y / 2) * 2;
      const ground = this.world.heightAt(x, z);
      if (y < ground + 0.5) y = Math.round((ground + 1.5) / 2) * 2;
      return this._placeAt(item, x, y, z);
    }

    _placeAt(item, x, y, z) {
      if (!this.hasItem(item, 1)) { this.audio.play('error'); this.onEvent('toast', '材料不足'); return false; }
      const overlapX = Math.abs(x - this.pos.x) < 1.5;
      const overlapZ = Math.abs(z - this.pos.z) < 1.5;
      const overlapY = (y - 1 < this.pos.y + this.eyeHeight + 0.35) && (y + 1 > this.pos.y - 0.1);
      if (overlapX && overlapZ && overlapY) { this.audio.play('error'); return false; }
      if (this.world.blocks.has(this.world.blockKey(x, y, z))) return false;
      if (this.world.placeBlock(item, x, y, z)) {
        this.consume(item, 1);
        this.audio.play('place');
        this.onEvent('place', item);
        return true;
      }
      return false;
    }

    serialize() {
      return {
        pos: [this.pos.x, this.pos.y, this.pos.z], yaw: this.yaw, pitch: this.pitch,
        hp: this.hp, stamina: this.stamina, hunger: this.hunger, oxygen: this.oxygen,
        inv: Object.assign({}, this.inv),
        hotbar: this.hotbar.slice(), selected: this.selected, flying: this.flying, mode: this.mode
      };
    }

    load(d) {
      if (!d) return;
      this.pos.fromArray(d.pos || [0, 12, 0]);
      this.pos.y = Math.max(this.pos.y, this.world.heightAt(this.pos.x, this.pos.z));
      this.yaw = d.yaw || 0; this.pitch = d.pitch || 0;
      this.hp = d.hp === undefined ? 100 : d.hp;
      this.stamina = d.stamina === undefined ? 100 : d.stamina;
      this.hunger = d.hunger === undefined ? 100 : d.hunger;
      this.oxygen = d.oxygen === undefined ? 100 : d.oxygen;
      this.inv = {};
      for (const k in ITEMS) this.inv[k] = (d.inv && d.inv[k]) || 0;
      if (d.hotbar) {
        this.hotbar = d.hotbar.slice(0, 12).map(k => (ITEMS[k] ? k : null));
        while (this.hotbar.length < 12) this.hotbar.push(null);
      }
      this.selected = d.selected || 0;
      this.mode = d.mode === 'creative' ? 'creative' : 'survival';
      this.flying = this.mode === 'creative' && !!d.flying;
      this.lastDamage = performance.now() / 1000;
      this.dead = false;
      this.fallPeak = null;
      this.applyCamera();
      this.onEvent('inventory');
    }
  }

  global.AE_Player = Player;
  global.AE_ITEMS = ITEMS;
  global.AE_RECIPES = RECIPES;
  global.AE_WEAPONS = WEAPONS;
  global.AE_WEAPON_ORDER = WEAPON_ORDER;
  global.AE_TOOLS = TOOLS;
  global.AE_FOOD = FOOD;
  global.AE_HOTBAR_DEFAULT = HOTBAR_DEFAULT;
})(window);
