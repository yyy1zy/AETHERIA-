/* ============================================================
 *  AETHERIA — 程序化世界：地形区块 / 生态 / 资源 / 建造
 * ============================================================ */
(function (global) {
  'use strict';
  const U = AE_Utils;
  const CHUNK = 128;
  const SEG = 64;
  const GRID = 2;
  const VIEW = 2; // 半径，5x5 区块
  const CELL = CHUNK / SEG; // 地形网格间距，也是最小挖掘单位
  const WATER_LEVEL = 1.2; // 海平面，低于此高度即水下
  const ISLAND_R = 132; // 生物只在出生岛屿活动
  const NODE_TIER = { rock: 1, iron: 2, gold: 3, diamond: 3 };
  const TIER_NAME = { 1: '木镐', 2: '石镐', 3: '铁镐', 4: '钻石镐' };
  const NODE_NAME = { rock: '岩石', iron: '铁矿', gold: '金矿', diamond: '钻石矿' };

  // 传送门可抵达的四个场景。spawn 坐标必须落在各自的 x 区间内。
  const DIMENSIONS = [
    { name: '翠绿原生界', tint: 0x3d6d2d, amount: 0,    fog: 0x8fb8d8,
      desc: '云雾缭绕的原生群岛，树木与裸露矿脉散布其间。',
      spawn: [300, 0],  quest: '击败 1 只暗影兽',      stat: 'kills',   goal: 1 },
    { name: '熔岩焦土',   tint: 0x8d341d, amount: 0.78, fog: 0x7d3a28,
      desc: '焦黑的地表泛着暗红，金属矿脉在岩层下闪光。',
      spawn: [2800, 0], quest: '采集 6 份铁矿',        stat: 'iron',    goal: 6 },
    { name: '霜寒高原',   tint: 0x9ccbe4, amount: 0.7,  fog: 0xa8c8dc,
      desc: '终年积雪的高原，钻石矿藏封存在冰层之下。',
      spawn: [5300, 0], quest: '发现 2 份钻石矿',      stat: 'diamond', goal: 2 },
    { name: '黄金沙海',   tint: 0xdbab55, amount: 0.74, fog: 0xd8b070,
      desc: '金色沙丘一望无际，沙海深处埋藏着富金矿脉。',
      spawn: [7800, 0], quest: '发现 4 份金矿',        stat: 'gold',    goal: 4 }
  ];

  const BLOCK_DEFS = {
    wood:     { name: '原木',   icon: '▤', color: 0x8a5a30, rough: 0.92 },
    plank:    { name: '木板',   icon: '▥', color: 0xc49258, rough: 0.82 },
    stone:    { name: '石块',   icon: '◆', color: 0x7c8288, rough: 0.95 },
    glass:    { name: '玻璃',   icon: '◇', color: 0x9fe4ff, rough: 0.08, transparent: true, opacity: 0.34 },
    torch:    { name: '火把',   icon: '✦', color: 0xffb455, emissive: 0xff8322, small: true },
    platform: { name: '平台',   icon: '▬', color: 0x9aa2a8, rough: 0.8, flat: true }
  };

  class World {
    constructor(scene, seed, quality) {
      this.scene = scene;
      this.seed = seed;
      this.quality = quality || 'medium';
      this.WATER_LEVEL = WATER_LEVEL;
      this.noise = new U.Simplex(U.hashString(seed));
      this.chunks = new Map();
      this.nodeMap = new Map();
      this.blocks = new Map();
      this.interactables = [];
      this.timeUniform = { value: 0 };
      this.center = { cx: 999, cz: 999 };
      this.pending = [];
      this.lastStream = 0;
      this.caves = new Map();
      this.digs = new Map();
      this.dimTints = DIMENSIONS.map(d => new THREE.Color(d.tint));

      this.detailTex = U.makeNoiseTexture(128, U.hashString(seed + 'detail'), [255, 255, 255]);
      this.detailTex.repeat.set(1, 1);

      this.terrainMat = new THREE.MeshStandardMaterial({
        vertexColors: true, map: this.detailTex, roughness: 0.97, metalness: 0.0
      });

      this._buildSharedGeometry();
      this._buildAnimals();
      this._buildFireflies();
      this._buildWater();
      this.update(0, new THREE.Vector3(0, 10, 0), 0, 1);
    }

    /* ---------------- 矿洞群系 ---------------- */
    _caveFor(cx, cz) {
      const key = cx + ',' + cz;
      if (!this.caves.has(key)) {
        if (cx === 0 && cz === 0) {
          // 出生岛屿内保证有一处矿洞，方便起步挖矿
          this.caves.set(key, { x: 58, z: 52, r: 36 });
        } else {
          const r = U.mulberry32(U.hashString('cave' + key + this.seed));
          this.caves.set(key, r() < 0.82
            ? { x: (cx + 0.32 + r() * 0.36) * CHUNK, z: (cz + 0.32 + r() * 0.36) * CHUNK, r: 27 + r() * 12 }
            : null);
        }
      }
      return this.caves.get(key);
    }

    /** 世界坐标是否位于矿洞内（同种子结果恒定） */
    isCave(x, z) {
      const c = this._caveFor(Math.floor(x / CHUNK), Math.floor(z / CHUNK));
      return !!c && Math.hypot(x - c.x, z - c.z) < c.r;
    }

    /** 当前坐标属于哪个场景 */
    dimensionAt(x, z) {
      if (x < 2500) return 0;
      if (x < 5000) return 1;
      if (x < 7500) return 2;
      return 3;
    }

    /** 将坐标限制在出生岛屿内 */
    clampIsland(x, z, r) {
      const d = Math.hypot(x, z);
      if (d <= r) return [x, z];
      const k = r / (d || 1);
      return [x * k, z * k];
    }

    /* ---------------- 地形高度 ---------------- */
    heightAt(x, z) {
      const n = this.noise;
      const contin = n.fbm2(x * 0.00048 + 500, z * 0.00048 - 320, 3);
      const broad = n.fbm2(x * 0.0019, z * 0.0019, 5);
      const detail = n.fbm2(x * 0.0082, z * 0.0082, 4);
      const ridge = n.ridged2(x * 0.0031 + 80, z * 0.0031 - 140, 4);
      let h = contin * 30 + broad * 24 + detail * 6 + Math.pow(ridge, 3) * 20 - 5;

      // 高海拔尖峰：低频掩膜 × 山脊噪声，形成零星可见的高山
      const peakMask = U.smoothstep(0.12, 0.48, n.fbm2(x * 0.0011 + 1234, z * 0.0011 - 567, 2));
      const peakShape = Math.pow(Math.max(0, n.ridged2(x * 0.0027 - 71, z * 0.0027 + 39, 3)), 2);
      h += peakMask * peakShape * 66;

      // 出生点附近整出一片宜人的河谷草原
      const dist = Math.sqrt(x * x + z * z);
      const spawnBlend = U.smoothstep(155, 35, dist);
      h = U.lerp(h, 8 + detail * 5 + broad * 3, spawnBlend * 0.92);

      // 每处矿洞都隆起成山丘，洞穴即山顶的暗色岩层
      const bx = Math.floor(x / CHUNK), bz = Math.floor(z / CHUNK);
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const c = this._caveFor(bx + dx, bz + dz);
          if (!c) continue;
          const ddx = x - c.x, ddz = z - c.z;
          const d2 = ddx * ddx + ddz * ddz;
          const reach = c.r * c.r * 2.7;
          if (d2 < reach) {
            const t = 1 - d2 / reach;
            h += t * t * 30;
          }
        }
      }

      // 玩家挖出的凹坑：与地形碰撞共用同一套高度计算
      if (this.digs.size) {
        for (const [key, depth] of this.digs) {
          const comma = key.indexOf(',');
          const gx = +key.slice(0, comma), gz = +key.slice(comma + 1);
          const ddx = x - gx * CELL, ddz = z - gz * CELL;
          if (Math.abs(ddx) > CELL * 2 || Math.abs(ddz) > CELL * 2) continue;
          const d2 = ddx * ddx + ddz * ddz;
          const r2 = CELL * CELL * 2.4;
          if (d2 < r2) h -= depth * (1 - d2 / r2);
        }
      }
      return h;
    }

    slopeAt(x, z) {
      const d = 2;
      const dx = this.heightAt(x + d, z) - this.heightAt(x - d, z);
      const dz = this.heightAt(x, z + d) - this.heightAt(x, z - d);
      return Math.sqrt(dx * dx + dz * dz) / (2 * d);
    }

    biomeAt(x, z) {
      if (this.isCave(x, z)) return '矿脉区';
      const h = this.heightAt(x, z);
      if (h < 1.6) return '海滩';
      if (h < 11) return '草原';
      if (h < 21) return '森林';
      if (h < 30) return '山地';
      return '雪原';
    }

    /** 只有温和群系才会出现生物；矿脉区、山地与雪原不刷新 */
    isCreatureBiome(x, z) {
      const b = this.biomeAt(x, z);
      return b === '海滩' || b === '草原' || b === '森林';
    }

    /** 在岛屿内寻找适合生物落脚的地点 */
    _findCreatureSpot(cx, cz, minR, maxR, tries) {
      for (let i = 0; i < tries; i++) {
        const a = Math.random() * Math.PI * 2;
        const d = minR + Math.random() * (maxR - minR);
        const p = this.clampIsland(cx + Math.cos(a) * d, cz + Math.sin(a) * d, ISLAND_R - 8);
        if (this.isCreatureBiome(p[0], p[1])) return p;
      }
      return null;
    }

    _terrainColor(h, slope, x, z) {
      const v = this.noise.fbm2(x * 0.035, z * 0.035, 3);
      const sand = new THREE.Color(0xc9ad7d).multiplyScalar(0.90 + v * 0.16);
      const grass = new THREE.Color(0x3d6d2d).multiplyScalar(0.82 + v * 0.34);
      const darkGrass = new THREE.Color(0x244a26);
      const rock = new THREE.Color(0x6b6a66).multiplyScalar(0.84 + v * 0.24);
      const snow = new THREE.Color(0xe9f2f6).multiplyScalar(0.9 + v * 0.14);
      const snowShade = new THREE.Color(0xa8c0d0);
      let c = sand.clone();
      c.lerp(grass, U.smoothstep(1.2, 4.5, h));
      const grassMix = darkGrass.clone().lerp(grass, U.clamp(0.5 + v, 0, 1));
      c.lerp(grassMix, U.smoothstep(4, 12, h));
      c.lerp(rock, U.smoothstep(0.48, 1.15, slope));
      c.lerp(rock, U.smoothstep(20, 29, h) * 0.75);
      const snowMix = U.smoothstep(25, 34, h);
      c.lerp(snow, snowMix);
      c.lerp(snowShade, snowMix * U.smoothstep(0.3, 0.9, slope) * 0.45);
      if (h < 0.4) c.lerp(new THREE.Color(0x8e9a86), U.smoothstep(0.4, -3, h) * 0.55);
      // 场景色调：熔岩 / 冰原 / 沙海各有鲜明地表色
      const dim = this.dimensionAt(x, z);
      if (dim > 0) c.lerp(this.dimTints[dim], DIMENSIONS[dim].amount);
      // 矿洞：暗岩地表，与周围群系明显区分
      if (this.isCave(x, z)) c.lerp(new THREE.Color(0x3b4048), 0.55);
      return c;
    }

    /* ---------------- 共享几何 ---------------- */
    _buildSharedGeometry() {
      this.geo = {
        trunk: new THREE.CylinderGeometry(0.28, 0.44, 5, 6, 1),
        pine: new THREE.ConeGeometry(2.05, 7.2, 7, 2),
        leaf: new THREE.IcosahedronGeometry(2.5, 0),
        grass: new THREE.ConeGeometry(0.19, 0.95, 3, 1),
        rock: new THREE.DodecahedronGeometry(1, 0),
        iron: new THREE.DodecahedronGeometry(0.62, 0),
        gold: new THREE.DodecahedronGeometry(0.6, 0),
        diamond: new THREE.OctahedronGeometry(0.66, 0),
        bush: new THREE.IcosahedronGeometry(1, 0)
      };
      this.mat = {
        trunk: new THREE.MeshStandardMaterial({ color: 0x55402b, roughness: 0.95, flatShading: true }),
        pine: new THREE.MeshStandardMaterial({ color: 0x173f29, roughness: 0.9, flatShading: true }),
        leaf: new THREE.MeshStandardMaterial({ color: 0x2c6232, roughness: 0.9, flatShading: true }),
        rock: new THREE.MeshStandardMaterial({ color: 0x74726d, roughness: 0.96, flatShading: true }),
        iron: new THREE.MeshStandardMaterial({
          color: 0xa8b6bf, emissive: 0x2c3a44, emissiveIntensity: 0.55,
          metalness: 0.62, roughness: 0.42, flatShading: true
        }),
        gold: new THREE.MeshStandardMaterial({
          color: 0xffc93c, emissive: 0x6b4400, emissiveIntensity: 0.85,
          metalness: 0.75, roughness: 0.24, flatShading: true
        }),
        diamond: new THREE.MeshStandardMaterial({
          color: 0x8ef0ff, emissive: 0x1d8fb8, emissiveIntensity: 1.1,
          metalness: 0.35, roughness: 0.1, flatShading: true
        }),
        bush: new THREE.MeshStandardMaterial({ color: 0x275a2e, roughness: 0.95, flatShading: true })
      };
      this.grassMat = new THREE.MeshStandardMaterial({
        color: 0xffffff, vertexColors: false, roughness: 1, side: THREE.DoubleSide, flatShading: true
      });
      const tu = this.timeUniform;
      this.grassMat.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = tu;
        shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader;
        shader.vertexShader = shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           #ifdef USE_INSTANCING
             float sw = sin(uTime*1.7 + instanceMatrix[3].x*0.31 + instanceMatrix[3].z*0.23);
             transformed.x += sw * 0.16 * max(position.y+0.48, 0.0);
             transformed.z += cos(uTime*1.3 + instanceMatrix[3].z*0.27) * 0.1 * max(position.y+0.48, 0.0);
           #endif`
        );
      };

      this.blockMats = {};
      for (const k in BLOCK_DEFS) {
        const d = BLOCK_DEFS[k];
        this.blockMats[k] = new THREE.MeshStandardMaterial({
          color: d.color, roughness: d.rough === undefined ? 0.8 : d.rough,
          metalness: k === 'glass' ? 0.15 : 0.0,
          transparent: !!d.transparent,
          opacity: d.opacity || 1,
          emissive: d.emissive || 0x000000,
          emissiveIntensity: d.emissive ? 1.6 : 0,
          flatShading: true
        });
      }
      this.blockGeo = new THREE.BoxGeometry(GRID, GRID, GRID);
      this.torchGeo = new THREE.CylinderGeometry(0.16, 0.22, 1.5, 6);
      this.platGeo = new THREE.BoxGeometry(GRID * 1.6, 0.35, GRID * 1.6);
    }

    /* ---------------- 区块生成 ---------------- */
    _createChunk(cx, cz) {
      const key = cx + ',' + cz;
      const group = new THREE.Group();
      const ox = cx * CHUNK, oz = cz * CHUNK;

      // 地形
      const geo = new THREE.PlaneGeometry(CHUNK, CHUNK, SEG, SEG);
      geo.rotateX(-Math.PI / 2);
      const pos = geo.attributes.position;
      const colors = new Float32Array(pos.count * 3);
      const uv = geo.attributes.uv;
      const heights = new Float32Array(pos.count);
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i) + ox, z = pos.getZ(i) + oz;
        const h = this.heightAt(x, z);
        heights[i] = h;
        pos.setY(i, h);
        uv.setXY(i, x / 7, z / 7);
      }
      const cell = CHUNK / SEG;
      for (let j = 0; j <= SEG; j++) {
        for (let i = 0; i <= SEG; i++) {
          const idx = j * (SEG + 1) + i;
          const l = heights[j * (SEG + 1) + Math.max(0, i - 1)];
          const r = heights[j * (SEG + 1) + Math.min(SEG, i + 1)];
          const u = heights[Math.max(0, j - 1) * (SEG + 1) + i];
          const d = heights[Math.min(SEG, j + 1) * (SEG + 1) + i];
          const slope = Math.hypot(r - l, d - u) / (2 * cell);
          const c = this._terrainColor(heights[idx], slope, pos.getX(idx) + ox, pos.getZ(idx) + oz);
          colors[idx * 3] = c.r; colors[idx * 3 + 1] = c.g; colors[idx * 3 + 2] = c.b;
        }
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      pos.needsUpdate = true;
      geo.computeVertexNormals();
      const terrain = new THREE.Mesh(geo, this.terrainMat);
      terrain.position.set(ox, 0, oz);
      terrain.receiveShadow = true;
      terrain.userData = { chunkKey: key, kind: 'terrain' };
      group.add(terrain);
      this.interactables.push(terrain);

      const chunk = { key, cx, cz, group, terrain, nodes: [], meshes: [] };

      // 用 instanced mesh 填充生态
      const rnd = U.mulberry32(U.hashString(key + this.seed + 'veg'));
      const trees = [], pines = [], leaves = [], rocks = [], irons = [], golds = [], diamonds = [], bushes = [], grasses = [];
      const tries = 11;
      for (let a = 0; a < tries; a++) {
        for (let b = 0; b < tries; b++) {
          const x = ox + (a + 0.15 + rnd() * 0.7) / tries * CHUNK;
          const z = oz + (b + 0.15 + rnd() * 0.7) / tries * CHUNK;
          const h = this.heightAt(x, z);
          const slope = this.slopeAt(x, z);
          const moist = this.noise.fbm2(x * 0.006 + 90, z * 0.006 - 40, 3);
          if (h < 1.9 || h > 46 || slope > 1.6) continue;

          // 所有矿物裸露在地表：矿脉区密集，普通地形也有零星矿点
          const mine = this.isCave(x, z);
          if (h > 4 && rnd() < (mine ? 0.3 : 0.038)) {
            const s = 0.65 + rnd() * 0.75, r = rnd() * 6.28, pick = rnd();
            if (pick < 0.42 || h < 20) irons.push({ x, y: h, z, s, r });
            else if (pick < 0.76) diamonds.push({ x, y: h, z, s, r });
            else golds.push({ x, y: h, z, s, r });
          }

          const treeChance = 0.24 + moist * 0.2 + (h > 11 ? 0.12 : 0);
          if (rnd() < treeChance) {
            const isPine = h > 14 || rnd() < 0.45;
            const s = 0.72 + rnd() * 0.85;
            trees.push({ x, y: h, z, s, r: rnd() * Math.PI * 2 });
            (isPine ? pines : leaves).push({ x, y: h, z, s, r: rnd() * Math.PI * 2 });
          } else if (rnd() < 0.2) {
            bushes.push({ x, y: h, z, s: 0.5 + rnd() * 0.7, r: rnd() * 6.28 });
          }
          if (rnd() < 0.22 && slope > 0.22) {
            rocks.push({ x, y: h, z, s: 0.5 + rnd() * 1.6, r: rnd() * 6.28 });
          }
        }
      }
      for (let i = 0; i < 130; i++) {
        const x = ox + rnd() * CHUNK, z = oz + rnd() * CHUNK;
        const h = this.heightAt(x, z);
        if (h > 2.2 && h < 27) grasses.push({ x, y: h, z, s: 0.5 + rnd() * 1.1, r: rnd() * 6.28 });
      }

      const dummy = new THREE.Object3D();
      const addInstanced = (geo, mat, list, kind, fn) => {
        if (!list.length) return null;
        const mesh = new THREE.InstancedMesh(geo, mat, list.length);
        mesh.userData = { chunkKey: key, kind };
        mesh.castShadow = kind === 'pine' || kind === 'leaf' || kind === 'trunk' || kind === 'rock';
        mesh.receiveShadow = false;
        for (let i = 0; i < list.length; i++) {
          const item = list[i];
          fn(dummy, item, i);
          dummy.updateMatrix();
          mesh.setMatrixAt(i, dummy.matrix);
          if (kind === 'grass') {
            const g = 0.55 + rnd() * 0.45;
            mesh.setColorAt ? mesh.setColorAt(i, new THREE.Color().setRGB(g * (0.65 + rnd()*0.35), g * (0.95 + rnd()*0.2), g * 0.55)) : null;
          }
          const node = {
            id: mesh.uuid + ':' + i, mesh, instanceId: i, chunk, kind,
            x: item.x, y: item.y, z: item.z,
            alive: true, scale: item.s,
            hp: kind === 'rock' || kind === 'iron' || kind === 'gold' || kind === 'diamond' ? 3 : 2
          };
          chunk.nodes.push(node);
          this.nodeMap.set(node.id, node);
        }
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        group.add(mesh);
        chunk.meshes.push(mesh);
        this.interactables.push(mesh);
        return mesh;
      };

      addInstanced(this.geo.trunk, this.mat.trunk, trees, 'trunk', (d, p) => {
        d.position.set(p.x, p.y + 2.4 * p.s, p.z);
        d.rotation.set(0, p.r, 0);
        d.scale.setScalar(p.s);
      });
      addInstanced(this.geo.pine, this.mat.pine, pines, 'pine', (d, p) => {
        d.position.set(p.x, p.y + 6.1 * p.s, p.z);
        d.rotation.set(0, p.r, 0);
        d.scale.setScalar(p.s);
      });
      addInstanced(this.geo.leaf, this.mat.leaf, leaves, 'leaf', (d, p) => {
        d.position.set(p.x, p.y + 5.0 * p.s, p.z);
        d.rotation.set(p.r, p.r, 0);
        d.scale.set(p.s * 1.15, p.s * 1.05, p.s * 1.15);
      });
      addInstanced(this.geo.rock, this.mat.rock, rocks, 'rock', (d, p) => {
        d.position.set(p.x, p.y + 0.3 * p.s, p.z);
        d.rotation.set(p.r, p.r * 0.7, p.r * 0.3);
        d.scale.set(p.s, p.s * 0.72, p.s);
      });
      addInstanced(this.geo.iron, this.mat.iron, irons, 'iron', (d, p) => {
        d.position.set(p.x, p.y + 0.42 * p.s, p.z);
        d.rotation.set(0.1, p.r, 0.2);
        d.scale.set(p.s, p.s * 0.78, p.s);
      });
      addInstanced(this.geo.gold, this.mat.gold, golds, 'gold', (d, p) => {
        d.position.set(p.x, p.y + 0.4 * p.s, p.z);
        d.rotation.set(0.15, p.r, 0.1);
        d.scale.set(p.s, p.s * 0.8, p.s);
      });
      addInstanced(this.geo.diamond, this.mat.diamond, diamonds, 'diamond', (d, p) => {
        d.position.set(p.x, p.y + 0.6 * p.s, p.z);
        d.rotation.set(0.2, p.r, 0.12);
        d.scale.setScalar(p.s);
      });
      addInstanced(this.geo.bush, this.mat.bush, bushes, 'bush', (d, p) => {
        d.position.set(p.x, p.y + 0.55 * p.s, p.z);
        d.rotation.set(0, p.r, 0);
        d.scale.set(p.s * 1.2, p.s * 0.75, p.s * 1.2);
      });
      addInstanced(this.geo.grass, this.grassMat, grasses, 'grass', (d, p) => {
        d.position.set(p.x, p.y + 0.42 * p.s, p.z);
        d.rotation.set(0, p.r, 0);
        d.scale.set(p.s, p.s, p.s);
      });

      this.scene.add(group);
      this.chunks.set(key, chunk);
      return chunk;
    }

    _removeChunk(key) {
      const c = this.chunks.get(key);
      if (!c) return;
      this.scene.remove(c.group);
      c.terrain.geometry.dispose();
      const ti = this.interactables.indexOf(c.terrain);
      if (ti >= 0) this.interactables.splice(ti, 1);
      c.meshes.forEach(m => {
        const idx = this.interactables.indexOf(m);
        if (idx >= 0) this.interactables.splice(idx, 1);
        if (m.dispose) m.dispose();
      });
      c.nodes.forEach(n => this.nodeMap.delete(n.id));
      this.chunks.delete(key);
    }

    /** 每帧调用，budget 控制单帧最多生成区块数 */
    stream(pos, budget, force) {
      const now = performance.now();
      if (!force && now - this.lastStream < 180) return 0;
      this.lastStream = now;
      const cx = Math.floor(pos.x / CHUNK), cz = Math.floor(pos.z / CHUNK);
      this.center = { cx, cz };
      const wanted = [];
      for (let dz = -VIEW; dz <= VIEW; dz++) {
        for (let dx = -VIEW; dx <= VIEW; dx++) {
          wanted.push((cx + dx) + ',' + (cz + dz));
        }
      }
      for (const key of Array.from(this.chunks.keys())) {
        if (wanted.indexOf(key) < 0) this._removeChunk(key);
      }
      let made = 0;
      for (const key of wanted) {
        if (!this.chunks.has(key)) {
          const [x, z] = key.split(',').map(Number);
          this._createChunk(x, z);
          made++;
          if (made >= budget) break;
        }
      }
      return made;
    }

    /* ---------------- 地形挖掘 ---------------- */
    digTerrain(x, z) {
      const gx = Math.floor(x / CELL), gz = Math.floor(z / CELL);
      const key = gx + ',' + gz;
      this.digs.set(key, Math.min(6, (this.digs.get(key) || 0) + 1.6));
      this._refreshTerrainNear(x, z);
      return { stone: 1 + Math.floor(Math.random() * 2) };
    }

    _refreshTerrainNear(x, z) {
      const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const c = this.chunks.get((cx + dx) + ',' + (cz + dz));
          if (!c) continue;
          const pos = c.terrain.geometry.attributes.position;
          for (let i = 0; i < pos.count; i++) {
            pos.setY(i, this.heightAt(pos.getX(i) + c.terrain.position.x, pos.getZ(i) + c.terrain.position.z));
          }
          pos.needsUpdate = true;
          c.terrain.geometry.computeVertexNormals();
        }
      }
    }

    serializeDigs() { return Array.from(this.digs, ([k, v]) => [k, v]); }
    loadDigs(arr) {
      this.digs = new Map(arr || []);
      this.chunks.forEach(c => this._refreshTerrainNear(
        c.terrain.position.x + CHUNK / 2, c.terrain.position.z + CHUNK / 2));
    }

    /* ---------------- 资源采集 ---------------- */
    harvest(node, toolTier) {
      if (!node || !node.alive) return null;
      const need = NODE_TIER[node.kind] || 0;
      const tier = toolTier === undefined ? 4 : toolTier;
      if (tier < need) return { blocked: true, need: TIER_NAME[need], name: NODE_NAME[node.kind] };
      const dummy = new THREE.Object3D();
      const kill = (n) => {
        n.alive = false;
        dummy.position.set(0, -9999, 0);
        dummy.scale.setScalar(0.0001);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        n.mesh.setMatrixAt(n.instanceId, dummy.matrix);
        n.mesh.instanceMatrix.needsUpdate = true;
        this.nodeMap.delete(n.id);
      };

      let group = [node];
      // 一棵树由树干 + 树冠组成，命中任意部分都整棵倒下
      if (node.kind === 'trunk' || node.kind === 'pine' || node.kind === 'leaf') {
        group = node.chunk.nodes.filter(n => n.alive &&
          (n.kind === 'trunk' || n.kind === 'pine' || n.kind === 'leaf') &&
          Math.abs(n.x - node.x) < 0.001 && Math.abs(n.z - node.z) < 0.001);
        if (!group.length) group = [node];
      }
      const firstHit = group[0];
      firstHit.hp--;
      if (firstHit.hp <= 0) group.forEach(kill);
      else {
        group.forEach(n => {
          const baseY = n.kind === 'pine' ? 6.1 : n.kind === 'leaf' ? 5 :
            n.kind === 'rock' ? 0.3 : n.kind === 'iron' ? 0.42 :
            n.kind === 'gold' ? 0.4 : n.kind === 'diamond' ? 0.6 : 0.65;
          dummy.position.set(n.x, n.y + baseY * n.scale, n.z);
          dummy.rotation.set((Math.random()-0.5)*0.12, Math.random()*6.28, (Math.random()-0.5)*0.12);
          dummy.scale.setScalar(n.scale * 0.92);
          dummy.updateMatrix();
          n.mesh.setMatrixAt(n.instanceId, dummy.matrix);
          n.mesh.instanceMatrix.needsUpdate = true;
        });
      }

      let drops = {};
      for (const n of group) {
        const d = {
          trunk: { wood: 3 }, pine: { wood: 2 }, leaf: { wood: 1, fiber: 2 },
          bush: { fiber: 3 }, rock: { stone: 3 },
          iron: { iron: 2 }, gold: { goldOre: 2 }, diamond: { diamondOre: 2 }
        }[n.kind] || {};
        for (const k in d) drops[k] = (drops[k] || 0) + d[k];
      }
      const dead = !node.alive;
      if (dead) for (const k in drops) drops[k] = Math.round(drops[k] * 1.2);
      return { drops, kind: node.kind, dead };
    }

    /* ---------------- 建造 ---------------- */
    blockKey(x, y, z) { return x + '|' + y + '|' + z; }

    placeBlock(type, x, y, z) {
      const key = this.blockKey(x, y, z);
      if (this.blocks.has(key)) return false;
      let mesh;
      if (type === 'torch') {
        mesh = new THREE.Group();
        const stick = new THREE.Mesh(this.torchGeo, this.mat.trunk);
        stick.position.y = 0;
        const flame = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 6), this.blockMats.torch);
        flame.position.y = 0.92;
        mesh.add(stick, flame);
        mesh.userData.flame = flame;
      } else {
        mesh = new THREE.Mesh(type === 'platform' ? this.platGeo : this.blockGeo, this.blockMats[type]);
      }
      mesh.position.set(x, y, z);
      mesh.castShadow = this.quality === 'high';
      mesh.receiveShadow = true;
      mesh.userData = Object.assign(mesh.userData || {}, { kind: 'block', blockKey: key, blockType: type });
      this.scene.add(mesh);
      this.blocks.set(key, mesh);
      this.interactables.push(mesh);
      return true;
    }

    removeBlock(mesh) {
      const key = mesh.userData.blockKey;
      if (!this.blocks.has(key)) return null;
      this.scene.remove(mesh);
      this.blocks.delete(key);
      const i = this.interactables.indexOf(mesh);
      if (i >= 0) this.interactables.splice(i, 1);
      return mesh.userData.blockType;
    }

    clearBlocks() {
      Array.from(this.blocks.values()).forEach(b => this.scene.remove(b));
      this.blocks.clear();
      this.interactables = this.interactables.filter(o => o.userData.kind !== 'block');
    }

    serializeBlocks() {
      return Array.from(this.blocks.entries()).map(([k, m]) => ({
        k, t: m.userData.blockType,
        p: [m.position.x, m.position.y, m.position.z]
      }));
    }

    loadBlocks(list) {
      this.clearBlocks();
      (list || []).forEach(b => {
        const [x, y, z] = b.p;
        this.placeBlock(b.t, x, y, z);
      });
    }

    /* ---------------- 生物 ---------------- */
    _initCreature(g, type, hp, name) {
      Object.assign(g.userData, {
        kind: 'creature', type, name, hp, maxHp: hp, alive: true,
        hurt: 0, deadTimer: 0, attackTimer: 0, friendly: false
      });
      return g;
    }

    _buildAnimals() {
      this.birds = [];
      this.deer = [];
      this.monsters = [];
      this.creatures = [];
      this.onPlayerDamage = null;
      this.onSound = null;
      this.spawnTimer = 0;
      this.active = true;

      // 箭矢（投射物）共享资源
      this.arrows = [];
      this.arrowGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.62, 5);
      this.arrowHeadGeo = new THREE.ConeGeometry(0.055, 0.16, 5);
      this.arrowTailGeo = new THREE.BoxGeometry(0.13, 0.008, 0.1);
      this.arrowMat = new THREE.MeshStandardMaterial({ color: 0xb98a52, roughness: 0.82 });
      this.arrowHeadMat = new THREE.MeshStandardMaterial({ color: 0xd9e6ee, metalness: 0.6, roughness: 0.35 });
      this.arrowTailMat = new THREE.MeshBasicMaterial({ color: 0xf2f0e4 });

      const birdMat = new THREE.MeshStandardMaterial({ color: 0x1b2833, roughness: 1, side: THREE.DoubleSide, flatShading: true });
      for (let i = 0; i < 22; i++) {
        const g = new THREE.Group();
        const body = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.75, 4), birdMat);
        body.rotation.x = Math.PI / 2;
        const wingGeo = new THREE.PlaneGeometry(0.95, 0.34);
        const wl = new THREE.Mesh(wingGeo, birdMat);
        const wr = new THREE.Mesh(wingGeo, birdMat);
        wl.position.x = -0.48; wr.position.x = 0.48;
        g.add(body, wl, wr);
        this._initCreature(g, 'bird', 6, '飞鸟');
        let bc = [0, 0];
        for (let k = 0; k < 20; k++) {
          const cand = this.clampIsland((Math.random() - 0.5) * 90, (Math.random() - 0.5) * 90, ISLAND_R - 45);
          if (this.isCreatureBiome(cand[0], cand[1])) { bc = cand; break; }
        }
        Object.assign(g.userData, {
          wl, wr,
          a: Math.random() * Math.PI * 2,
          r: 18 + Math.random() * 42,
          y: 26 + Math.random() * 32,
          sp: 0.16 + Math.random() * 0.22,
          flap: Math.random() * 6.28,
          cx: bc[0], cz: bc[1], _lgx: bc[0], _lgz: bc[1]
        });
        this.scene.add(g);
        this.birds.push(g);
        this.creatures.push(g);
      }

      const bodyMat = new THREE.MeshStandardMaterial({ color: 0x9a6a42, roughness: 1, flatShading: true });
      const darkMat = new THREE.MeshStandardMaterial({ color: 0x5f4028, roughness: 1, flatShading: true });
      for (let i = 0; i < 9; i++) {
        const g = new THREE.Group();
        const body = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.85, 2.1), bodyMat);
        body.position.y = 1.5;
        const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.34, 1.2, 5), bodyMat);
        neck.position.set(0, 2.15, 0.85); neck.rotation.x = -0.35;
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 0.8), darkMat);
        head.position.set(0, 2.7, 1.25);
        const tail = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.9, 5), darkMat);
        tail.position.set(0, 1.6, -1.25); tail.rotation.x = Math.PI / 2;
        g.add(body, neck, head, tail);
        const legs = [];
        for (let k = 0; k < 4; k++) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.2, 4), darkMat);
          leg.position.set(k < 2 ? -0.42 : 0.42, 0.6, k % 2 ? 0.7 : -0.7);
          g.add(leg); legs.push(leg);
        }
        this._initCreature(g, 'deer', 20, '鹿');
        let dp = [0, 0];
        for (let k = 0; k < 20; k++) {
          const cand = this.clampIsland((Math.random() - 0.5) * 190, (Math.random() - 0.5) * 190, ISLAND_R - 12);
          if (this.isCreatureBiome(cand[0], cand[1])) { dp = cand; break; }
        }
        Object.assign(g.userData, {
          legs,
          x: dp[0], z: dp[1],
          tx: 0, tz: 0, timer: 0, speed: 1.6 + Math.random() * 1.2, phase: Math.random() * 6.28
        });
        this.scene.add(g);
        this.deer.push(g);
        this.creatures.push(g);
      }

      // 暗影兽：夜晚出现的敌对生物
      const shadowMat = new THREE.MeshStandardMaterial({
        color: 0x241b30, roughness: 0.85, flatShading: true,
        emissive: 0x3a0710, emissiveIntensity: 0.65
      });
      const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
      for (let i = 0; i < 7; i++) {
        const g = new THREE.Group();
        const body = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.95, 2.1), shadowMat);
        body.position.y = 1.35;
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.7, 0.85), shadowMat);
        head.position.set(0, 1.85, 1.15);
        const tail = new THREE.Mesh(new THREE.ConeGeometry(0.3, 1.1, 5), shadowMat);
        tail.position.set(0, 1.4, -1.35); tail.rotation.x = -Math.PI / 2.4;
        g.add(body, head, tail);
        const legs = [];
        for (let k = 0; k < 4; k++) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.11, 1.35, 5), shadowMat);
          leg.position.set(k < 2 ? -0.5 : 0.5, 0.67, k % 2 ? 0.75 : -0.75);
          g.add(leg); legs.push(leg);
        }
        for (const sx of [-0.24, 0.24]) {
          const eye = new THREE.Mesh(new THREE.SphereGeometry(0.11, 6, 5), eyeMat);
          eye.position.set(sx, 2.0, 1.55);
          g.add(eye);
        }
        this._initCreature(g, 'monster', 40, '暗影兽');
        g.userData.alive = false;   // 夜间再唤醒
        g.userData.respawn = 0;
        Object.assign(g.userData, {
          legs, x: 0, z: 0, tx: 0, tz: 0, timer: 0,
          speed: 3.2 + Math.random() * 0.8, phase: Math.random() * 6.28,
          spawnCooldown: i * 2.5
        });
        g.visible = false;
        this.scene.add(g);
        this.monsters.push(g);
        this.creatures.push(g);
      }
    }

    _spawnMonster(m, playerPos) {
      const sp = this._findCreatureSpot(playerPos.x, playerPos.z, 38, 72, 14);
      if (!sp) return;
      const u = m.userData;
      u.x = sp[0]; u.z = sp[1];
      u.y = this.heightAt(u.x, u.z);
      u.hp = u.maxHp;
      u.alive = true;
      u.deadTimer = 0;
      u.hurt = 0;
      u.attackTimer = 1.5;
      u.respawn = 0;
      m.rotation.set(0, Math.random() * 6.28, 0);
      m.position.set(u.x, u.y, u.z);
      m.scale.setScalar(1);
      m.visible = true;
    }

    damageCreature(g, dmg) {
      const u = g && g.userData;
      if (!u || u.kind !== 'creature' || !u.alive) return null;
      u.hp -= dmg;
      u.hurt = 0.28;
      if (u.hp <= 0) {
        u.alive = false;
        u.deadTimer = 1.0;
        const drops = u.type === 'deer' ? { fiber: 4, hide: 2, meatDeer: 1 }
          : u.type === 'bird' ? { fiber: 1, meatBird: 1 }
          : { iron: 2, hide: 1, meatMonster: 1 };
        return { dead: true, name: u.name, type: u.type, drops };
      }
      if (u.type === 'monster' && this.onSound) this.onSound('growl');
      return { dead: false, name: u.name, type: u.type, hp: Math.max(0, u.hp) };
    }

    interactCreature(g, heldItem) {
      const u = g && g.userData;
      if (!u || u.kind !== 'creature' || !u.alive) return null;
      if (u.type === 'monster') return { text: '暗影兽充满敌意，用左键攻击它', consume: false };
      if (u.type === 'bird') return { text: '鸟儿扑棱着翅膀飞远了', consume: false };
      if (u.friendly) return { text: u.name + '已经是你的伙伴了', consume: false };
      if (heldItem !== 'fiber') return { text: '这只鹿想吃植物纤维（≋）', consume: false };
      u.friendly = true;
      u.hp = Math.min(u.maxHp, u.hp + 3);
      return { text: '你喂饱了这只鹿，它成为了你的伙伴', consume: true };
    }

    /** 发射一支箭。onHit(结果, 生物) 仅在命中生物时触发 */
    fireArrow(origin, dir, damage, onHit) {
      if (!this.arrows) return;
      const g = new THREE.Group();
      const shaft = new THREE.Mesh(this.arrowGeo, this.arrowMat);
      shaft.rotation.x = Math.PI / 2;
      const head = new THREE.Mesh(this.arrowHeadGeo, this.arrowHeadMat);
      head.rotation.x = -Math.PI / 2;
      head.position.z = -0.35;
      const tail = new THREE.Mesh(this.arrowTailGeo, this.arrowTailMat);
      tail.position.z = 0.22;
      g.add(shaft, head, tail);
      g.position.copy(origin);
      const d = dir.clone().normalize();
      g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), d);
      this.scene.add(g);
      this.arrows.push({
        mesh: g, vel: d.multiplyScalar(92), life: 2.6,
        damage: damage, onHit: onHit || null, stuck: false
      });
      if (this.arrows.length > 24) this._removeArrow(0);
    }

    _removeArrow(i) {
      const a = this.arrows[i];
      if (!a) return;
      this.scene.remove(a.mesh);
      this.arrows.splice(i, 1);
    }

    _updateArrows(dt) {
      if (!this.arrows) return;
      const segA = new THREE.Vector3();
      const segB = new THREE.Vector3();
      const tmp = new THREE.Vector3();
      const forward = new THREE.Vector3(0, 0, -1);
      for (let i = this.arrows.length - 1; i >= 0; i--) {
        const a = this.arrows[i];
        a.life -= dt;
        if (a.life <= 0) { this._removeArrow(i); continue; }
        if (a.stuck) continue;
        segA.copy(a.mesh.position);
        a.mesh.position.addScaledVector(a.vel, dt);
        a.vel.y -= 13 * dt;
        segB.copy(a.mesh.position);
        a.mesh.quaternion.setFromUnitVectors(forward, tmp.copy(a.vel).normalize());

        // 与生物碰撞：线段到生物中心的最短距离
        let hit = false;
        for (const c of this.creatures) {
          const u = c.userData;
          if (!u.alive || !c.visible) continue;
          const center = tmp.copy(c.position);
          center.y += u.type === 'bird' ? 0 : 1.25;
          const radius = u.type === 'bird' ? 0.95 : u.type === 'deer' ? 1.75 : 1.55;
          const ab = segB.clone().sub(segA);
          const len2 = ab.lengthSq();
          let t = len2 > 1e-6 ? center.clone().sub(segA).dot(ab) / len2 : 0;
          t = Math.max(0, Math.min(1, t));
          const closest = segA.clone().addScaledVector(ab, t);
          if (closest.distanceToSquared(center) < radius * radius) {
            const res = this.damageCreature(c, a.damage);
            if (res && a.onHit) a.onHit(res, c);
            hit = true;
            break;
          }
        }
        // 与地形 / 建造方块碰撞
        if (!hit) {
          const p = a.mesh.position;
          if (p.y <= this.heightAt(p.x, p.z)) hit = true;
          else {
            for (const b of this.blocks.values()) {
              if (b.position.distanceToSquared(p) < 0.95) { hit = true; break; }
            }
          }
        }
        if (hit) {
          a.stuck = true;
          a.life = 1.8;
          a.mesh.position.y -= 0.12;
          if (this.onSound) this.onSound('arrowHit');
        }
      }
    }

    _buildWater() {
      const geo = new THREE.PlaneGeometry(1800, 1800);
      geo.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshStandardMaterial({
        color: 0x2f86ad, transparent: true, opacity: 0.6,
        roughness: 0.22, metalness: 0.12, side: THREE.DoubleSide, depthWrite: false
      });
      this.water = new THREE.Mesh(geo, mat);
      this.water.position.y = WATER_LEVEL;
      this.water.renderOrder = 1;
      this.water.frustumCulled = false;
      this.scene.add(this.water);
    }

    _buildFireflies() {
      const n = 260;
      const pos = new Float32Array(n * 3);
      this.fireflyData = [];
      for (let i = 0; i < n; i++) {
        const p = {
          x: (Math.random() - 0.5) * 100,
          y: 1 + Math.random() * 12,
          z: (Math.random() - 0.5) * 100,
          ph: Math.random() * 6.28, sp: 0.3 + Math.random() * 0.9
        };
        this.fireflyData.push(p);
        pos[i*3] = p.x; pos[i*3+1] = p.y; pos[i*3+2] = p.z;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      // 圆形柔光贴图，避免点精灵渲染成方块
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const ctx = c.getContext('2d');
      const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.25, 'rgba(235,255,190,0.85)');
      g.addColorStop(0.65, 'rgba(180,240,120,0.25)');
      g.addColorStop(1, 'rgba(180,240,120,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
      const sprite = new THREE.CanvasTexture(c);
      const mat = new THREE.PointsMaterial({
        color: 0xd8ff9a, size: 0.42, map: sprite, transparent: true, opacity: 0,
        depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, alphaTest: 0.01
      });
      this.fireflies = new THREE.Points(geo, mat);
      this.fireflies.frustumCulled = false;
      this.scene.add(this.fireflies);
    }

    update(dt, playerPos, time, dayAmount) {
      this.timeUniform.value = time;
      this.water.position.x = playerPos.x;
      this.water.position.z = playerPos.z;
      this.stream(playerPos, 2);
      if (this.active !== false) this._updateArrows(dt);

      // 鸟
      for (const b of this.birds) {
        const u = b.userData;
        if (!u.alive) {
          u.deadTimer -= dt;
          b.rotation.z = Math.min(Math.PI / 2, b.rotation.z + dt * 5);
          b.position.y -= dt * 9;
          if (u.deadTimer <= 0) b.visible = false;
          continue;
        }
        u.hurt = Math.max(0, u.hurt - dt);
        u.a += u.sp * dt;
        u.flap += dt * 9;
        const bp = this.clampIsland(
          playerPos.x + u.cx + Math.cos(u.a) * u.r,
          playerPos.z + u.cz + Math.sin(u.a) * u.r, ISLAND_R);
        if (!this.isCreatureBiome(bp[0], bp[1]) && u._lgx !== undefined) {
          bp[0] = u._lgx; bp[1] = u._lgz;
        }
        u._lgx = bp[0]; u._lgz = bp[1];
        b.position.set(bp[0], u.y + Math.sin(u.a * 1.7) * 3, bp[1]);
        b.rotation.y = -u.a + Math.PI / 2;
        if (u.hurt > 0) b.rotation.z = Math.sin(u.hurt * 60) * 0.5; else b.rotation.z = 0;
        const flap = Math.sin(u.flap) * 0.7;
        u.wl.rotation.z = flap; u.wr.rotation.z = -flap;
        b.visible = dayAmount > 0.18;
      }

      // 鹿
      for (const d of this.deer) {
        const u = d.userData;
        if (!u.alive) {
          u.deadTimer -= dt;
          d.rotation.z = Math.min(Math.PI / 2, d.rotation.z + dt * 3);
          if (u.deadTimer <= 0) d.visible = false;
          continue;
        }
        u.hurt = Math.max(0, u.hurt - dt);
        u.timer -= dt;
        if (u.timer <= 0) {
          u.timer = 3 + Math.random() * 6;
          const dt2 = this._findCreatureSpot(playerPos.x, playerPos.z, 20, 95, 10);
          if (dt2) { u.tx = dt2[0]; u.tz = dt2[1]; }
        }
        let dx = u.tx - u.x, dz = u.tz - u.z;
        const dist = Math.hypot(dx, dz);
        const pdx = playerPos.x - u.x, pdz = playerPos.z - u.z;
        const pdist = Math.hypot(pdx, pdz);
        let speed = u.speed;
        if (!u.friendly && pdist < 16) { dx = -pdx; dz = -pdz; speed *= 3.4; u.timer = 1; }
        if (u.friendly && pdist > 4) { dx = pdx; dz = pdz; speed = 2.6; }
        if (dist > 0.5) {
          u.x += dx / dist * speed * dt;
          u.z += dz / dist * speed * dt;
          d.rotation.y = Math.atan2(dx, dz);
        }
        const dc = this.clampIsland(u.x, u.z, ISLAND_R);
        u.x = dc[0]; u.z = dc[1];
        if (!this.isCreatureBiome(u.x, u.z) && u._lgx !== undefined) { u.x = u._lgx; u.z = u._lgz; }
        u._lgx = u.x; u._lgz = u.z;
        d.position.set(u.x, this.heightAt(u.x, u.z), u.z);
        u.phase += dt * speed * 3;
        d.position.y += Math.abs(Math.sin(u.phase)) * 0.06;
        if (u.hurt > 0) d.rotation.z = Math.sin(u.hurt * 45) * 0.12; else d.rotation.z = 0;
      }

      // 暗影兽：夜间追击、白天消退
      this.spawnTimer -= dt;
      const aliveMonsters = this.monsters.filter(m => m.userData.alive).length;
      if (this.spawnTimer <= 0 && dayAmount < 0.35 && aliveMonsters < 6) {
        this.spawnTimer = 3.5;
        const inactive = this.monsters.find(m => !m.userData.alive && m.userData.deadTimer <= 0 &&
          (!m.userData.respawn || time >= m.userData.respawn));
        if (inactive) this._spawnMonster(inactive, playerPos);
      }
      for (const m of this.monsters) {
        const u = m.userData;
        if (!u.alive) {
          u.deadTimer -= dt;
          m.rotation.z = Math.min(Math.PI / 2, m.rotation.z + dt * 4);
          m.position.y -= dt * 0.6;
          if (u.deadTimer <= 0 && m.visible) {
            m.visible = false;
            u.respawn = time + 12;
          }
          continue;
        }
        // 白天被阳光灼烧
        if (dayAmount > 0.5) {
          u.hp -= dt * 6;
          if (u.hp <= 0) {
            u.alive = false; u.deadTimer = 0.4; u.respawn = time + 25;
            continue;
          }
        }
        u.hurt = Math.max(0, u.hurt - dt);
        u.attackTimer = Math.max(0, u.attackTimer - dt);
        const dx = playerPos.x - u.x, dz = playerPos.z - u.z;
        const dist = Math.hypot(dx, dz);
        u.timer -= dt;
        if (dist < 38) {
          const speed = u.speed * (dist < 2.6 ? 0.2 : 1);
          if (dist > 1.6) {
            u.x += dx / dist * speed * dt;
            u.z += dz / dist * speed * dt;
            m.rotation.y = Math.atan2(dx, dz);
          }
          if (dist < 2.5 && u.attackTimer <= 0 && this.onPlayerDamage && this.active !== false) {
            u.attackTimer = 1.5;
            this.onPlayerDamage(12, '暗影兽');
            if (this.onSound) this.onSound('growl');
          }
        } else if (u.timer <= 0) {
          u.timer = 4 + Math.random() * 5;
          const mt = this._findCreatureSpot(playerPos.x, playerPos.z, 18, 38, 10);
          if (mt) { u.tx = mt[0]; u.tz = mt[1]; }
        }
        const mc = this.clampIsland(u.x, u.z, ISLAND_R);
        u.x = mc[0]; u.z = mc[1];
        if (!this.isCreatureBiome(u.x, u.z) && u._lgx !== undefined) { u.x = u._lgx; u.z = u._lgz; }
        u._lgx = u.x; u._lgz = u.z;
        u.y = this.heightAt(u.x, u.z);
        m.position.set(u.x, u.y, u.z);
        u.phase += dt * (dist < 38 ? 9 : 3);
        m.position.y += Math.abs(Math.sin(u.phase)) * 0.07;
        m.scale.setScalar(u.hurt > 0 ? 1 + Math.sin(u.hurt * 70) * 0.07 : 1);
        m.visible = true;
      }

      // 萤火虫
      this.fireflies.visible = dayAmount < 0.35;
      if (this.fireflies.visible) {
        this.fireflies.material.opacity = U.clamp((0.35 - dayAmount) * 1.4, 0, 0.9);
        const arr = this.fireflies.geometry.attributes.position.array;
        for (let i = 0; i < this.fireflyData.length; i++) {
          const p = this.fireflyData[i];
          p.x += Math.sin(time * p.sp + p.ph) * dt * 0.5;
          p.z += Math.cos(time * p.sp * 0.7 + p.ph) * dt * 0.5;
          const hd = Math.hypot(p.x, p.z);
          if (hd < 2.8) { const k = hd < 0.01 ? 1 : 2.8 / hd; p.x *= k; p.z *= k; }
          arr[i*3] = playerPos.x + p.x;
          arr[i*3+1] = this.heightAt(playerPos.x + p.x, playerPos.z + p.z) + p.y + Math.sin(time*2+p.ph)*0.6;
          arr[i*3+2] = playerPos.z + p.z;
        }
        this.fireflies.geometry.attributes.position.needsUpdate = true;
      }
    }

    /** 仅返回玩家附近的交互物，减少射线检测开销 */
    nearbyInteractables(pos) {
      const list = [];
      for (const c of this.chunks.values()) {
        if (Math.abs(c.cx * CHUNK - pos.x) < 190 && Math.abs(c.cz * CHUNK - pos.z) < 190) {
          list.push(c.terrain);
          for (const m of c.meshes) list.push(m);
        }
      }
      this.blocks.forEach(b => {
        if (b.position.distanceToSquared(pos) < 144) list.push(b);
      });
      for (const c of this.creatures) {
        if (c.visible && c.userData.alive && c.position.distanceToSquared(pos) < 1600) list.push(c);
      }
      return list;
    }

    dispose() {
      while (this.arrows && this.arrows.length) this._removeArrow(0);
      if (this.arrowGeo) this.arrowGeo.dispose();
      if (this.arrowHeadGeo) this.arrowHeadGeo.dispose();
      if (this.arrowTailGeo) this.arrowTailGeo.dispose();
      if (this.arrowMat) this.arrowMat.dispose();
      if (this.arrowHeadMat) this.arrowHeadMat.dispose();
      if (this.arrowTailMat) this.arrowTailMat.dispose();
      Array.from(this.chunks.keys()).forEach(k => this._removeChunk(k));
      this.creatures.forEach(c => {
        this.scene.remove(c);
        c.traverse(o => {
          if (o.isMesh) {
            if (o.geometry) o.geometry.dispose();
            if (o.material && o.material.dispose) o.material.dispose();
          }
        });
      });
      this.scene.remove(this.water);
      this.water.geometry.dispose();
      this.water.material.dispose();
      this.scene.remove(this.fireflies);
      this.fireflies.geometry.dispose();
      this.fireflies.material.dispose();
      if (this.fireflies.material.map) this.fireflies.material.map.dispose();
      Object.values(this.geo || {}).forEach(g => g.dispose && g.dispose());
      Object.values(this.mat || {}).forEach(m => m.dispose && m.dispose());
      Object.values(this.blockMats || {}).forEach(m => m.dispose && m.dispose());
      if (this.blockGeo) this.blockGeo.dispose();
      if (this.torchGeo) this.torchGeo.dispose();
      if (this.platGeo) this.platGeo.dispose();
      this.terrainMat.dispose();
      this.grassMat.dispose();
      this.detailTex.dispose();
      this.clearBlocks();
    }

    /** 预估还需要生成的区块数（加载用） */
    preloadCount(pos) {
      let n = 0;
      const cx = Math.floor(pos.x / CHUNK), cz = Math.floor(pos.z / CHUNK);
      for (let dz = -VIEW; dz <= VIEW; dz++)
        for (let dx = -VIEW; dx <= VIEW; dx++)
          if (!this.chunks.has((cx+dx)+','+(cz+dz))) n++;
      return n;
    }
  }

  global.AE_World = World;
  global.AE_BLOCK_DEFS = BLOCK_DEFS;
  global.AE_DIMENSIONS = DIMENSIONS;
})(window);
