/* ============================================================
 *  AETHERIA — 大气 / 天空盒 / 昼夜 / 天气
 *  自定义 shader：瑞利渐变 + 米氏前向散射 + 程序云层 + 星空
 * ============================================================ */
(function (global) {
  'use strict';
  const U = AE_Utils;

  const SKY_VERT = `
    varying vec3 vWorldPos;
    void main(){
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorldPos = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `;

  const SKY_FRAG = `
    precision highp float;
    varying vec3 vWorldPos;
    uniform vec3 uSunDir;
    uniform vec3 uMoonDir;
    uniform float uTime;
    uniform float uDay;
    uniform float uTwilight;
    uniform float uCloud;
    uniform float uRain;
    uniform float uMoonPhase;

    float hash31(vec3 p){
      p = fract(p * 0.1031);
      p += dot(p, p.yzx + 33.33);
      return fract((p.x + p.y) * p.z);
    }
    float hash21(vec2 p){
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }
    float vnoise(vec2 p){
      vec2 i = floor(p), f = fract(p);
      f = f*f*(3.0-2.0*f);
      float a = hash21(i), b = hash21(i+vec2(1.0,0.0));
      float c = hash21(i+vec2(0.0,1.0)), d = hash21(i+vec2(1.0,1.0));
      return mix(mix(a,b,f.x), mix(c,d,f.x), f.y);
    }
    float fbm(vec2 p){
      float s = 0.0, a = 0.5;
      mat2 rot = mat2(0.8,0.6,-0.6,0.8);
      for(int i=0;i<5;i++){ s += a*vnoise(p); p = rot*p*2.02; a *= 0.5; }
      return s;
    }

    void main(){
      vec3 dir = normalize(vWorldPos - cameraPosition);
      float h = dir.y;
      float mu = max(dot(dir, uSunDir), 0.0);
      float muMoon = max(dot(dir, uMoonDir), 0.0);

      // ---- 天空基底 ----
      vec3 nightTop = vec3(0.006, 0.014, 0.043);
      vec3 nightHorizon = vec3(0.030, 0.055, 0.105);
      vec3 dayTop = vec3(0.028, 0.135, 0.420);
      vec3 dayHorizon = vec3(0.38, 0.62, 0.86);

      vec3 top = mix(nightTop, dayTop, uDay);
      vec3 horizon = mix(nightHorizon, dayHorizon, uDay);

      // 地平线附近的瑞利散射（蓝→浅青），下方转为地面雾
      float grad = pow(clamp(1.0 - max(h, 0.0), 0.0, 1.0), 2.6);
      vec3 col = mix(top, horizon, grad);
      float below = smoothstep(0.0, -0.22, h);
      col = mix(col, horizon * 0.62, below);

      // ---- 日出日落暖色散射 ----
      float warmBand = exp(-pow((h - 0.02) * 7.0, 2.0));
      vec3 sunsetCol = vec3(1.0, 0.38, 0.14);
      col += sunsetCol * uTwilight * (0.55 * warmBand + 0.22 * pow(mu, 3.0));

      // ---- 米氏前向散射 / 太阳光晕 ----
      float mie = pow(mu, 6.0) * (0.30 + 0.45 * warmBand);
      col += vec3(1.0, 0.82, 0.60) * mie * (0.35 + 0.65 * uDay);
      float sunDisc = smoothstep(0.99955, 0.99982, mu);
      col += vec3(1.0, 0.93, 0.78) * sunDisc * 9.0 * (0.35 + 0.65 * uDay);
      float sunHalo = pow(mu, 220.0) * 0.8;
      col += vec3(1.0, 0.85, 0.62) * sunHalo * uDay;

      // ---- 月亮 ----
      float moonDisc = smoothstep(0.99972, 0.99991, muMoon);
      vec3 moonCol = vec3(0.72, 0.82, 1.0) * moonDisc * 2.6 * (1.0 - uDay);
      float phaseCut = smoothstep(uMoonPhase - 0.03, uMoonPhase + 0.03, muMoon);
      moonCol *= mix(0.35, 1.0, phaseCut);
      col += moonCol + vec3(0.25,0.35,0.6) * pow(muMoon, 90.0) * 0.35 * (1.0 - uDay);

      // ---- 星空 ----
      float night = 1.0 - uDay;
      if (night > 0.01 && h > -0.03) {
        vec3 sp = dir * 260.0;
        vec3 cell = floor(sp);
        float r = hash31(cell);
        float star = step(0.9962, r);
        vec2 f = fract(sp.xy * 0.13 + sp.z * 0.07) - 0.5;
        float shape = pow(clamp(1.0 - length(f) * 2.2, 0.0, 1.0), 8.0);
        float twinkle = 0.65 + 0.35 * sin(uTime * (1.5 + r * 8.0) + r * 60.0);
        vec3 starTint = mix(vec3(0.75,0.85,1.0), vec3(1.0,0.85,0.65), hash31(cell+7.1));
        col += starTint * star * shape * twinkle * 2.4 * night * smoothstep(-0.03, 0.12, h);
        // 银河带
        float band = exp(-pow((dot(dir, normalize(vec3(0.35,0.75,-0.56))) ) * 4.0, 2.0));
        float dust = fbm(dir.xz * 8.0 + dir.y * 3.0);
        col += vec3(0.10,0.13,0.22) * band * dust * night * 1.4;
      }

      // ---- 体积感云层（投影到高空平面） ----
      if (h > 0.012) {
        vec2 p = dir.xz / max(h, 0.08);
        vec2 wind = vec2(uTime * 0.012, uTime * 0.004) * (0.6 + uCloud);
        float n1 = fbm(p * 0.62 + wind);
        float n2 = fbm(p * 1.55 - wind * 1.7 + 13.7);
        float density = n1 * 0.72 + n2 * 0.28;
        float cover = 0.56 - uCloud * 0.18 + uRain * 0.10;
        float cloud = smoothstep(cover, cover + 0.18, density);
        cloud *= smoothstep(0.012, 0.16, h);
        float sunLit = clamp(mu * 1.5, 0.0, 1.0);
        vec3 cloudLight = mix(vec3(0.13,0.18,0.26), vec3(1.0,0.97,0.92), uDay * (0.42 + sunLit * 0.58));
        cloudLight = mix(cloudLight, vec3(1.0,0.55,0.30), uTwilight * sunLit * 0.8);
        vec3 cloudDark = mix(vec3(0.02,0.035,0.07), vec3(0.42,0.52,0.63), uDay);
        vec3 cloudCol = mix(cloudDark, cloudLight, 0.35 + 0.65 * smoothstep(cover, cover+0.22, density));
        cloudCol += vec3(1.0,0.75,0.5) * pow(mu, 16.0) * uTwilight * 0.5;
        col = mix(col, cloudCol, cloud * (0.62 + uCloud * 0.3));
      }

      // 雨幕整体压暗
      col *= 1.0 - uRain * 0.32;
      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <encodings_fragment>
    }
  `;

  const WATER_VERT = `
    uniform float uTime;
    varying vec3 vWorldPos;
    varying vec3 vNormalW;
    void main(){
      vec3 p = position;
      float w1 = sin(p.x*0.055 + uTime*1.1) * 0.22;
      float w2 = sin(p.y*0.041 - uTime*0.8) * 0.18;
      float w3 = sin((p.x+p.y)*0.11 + uTime*1.9) * 0.07;
      p.z += w1 + w2 + w3;
      vec4 wp = modelMatrix * vec4(p,1.0);
      vWorldPos = wp.xyz;
      float dx = cos(p.x*0.055+uTime*1.1)*0.22*0.055 + cos((p.x+p.y)*0.11+uTime*1.9)*0.07*0.11;
      float dy = cos(p.y*0.041-uTime*0.8)*0.18*0.041 + cos((p.x+p.y)*0.11+uTime*1.9)*0.07*0.11;
      vNormalW = normalize(mat3(modelMatrix) * vec3(-dx,-dy,1.0));
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `;

  const WATER_FRAG = `
    precision highp float;
    uniform vec3 uSunDir;
    uniform vec3 uMoonDir;
    uniform vec3 uFogColor;
    uniform float uTime;
    uniform float uDay;
    uniform float uTwilight;
    varying vec3 vWorldPos;
    varying vec3 vNormalW;
    float hash21(vec2 p){ vec3 p3=fract(vec3(p.xyx)*0.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
    float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x),mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),f.x),f.y); }

    void main(){
      vec3 N = normalize(vNormalW);
      vec3 V = normalize(cameraPosition - vWorldPos);
      float fres = pow(1.0 - max(dot(N,V),0.0), 3.0);
      // 反射方向近似天空色
      vec3 R = reflect(-V, N);
      float rh = clamp(R.y, -0.2, 1.0);
      vec3 skyTop = mix(vec3(0.02,0.04,0.10), vec3(0.10,0.32,0.68), uDay);
      vec3 skyHor = mix(vec3(0.05,0.09,0.16), vec3(0.60,0.78,0.94), uDay);
      vec3 reflection = mix(skyHor, skyTop, pow(clamp(rh,0.0,1.0),0.7));
      reflection += vec3(1.0,0.55,0.28) * uTwilight * exp(-pow((rh-0.05)*5.0,2.0)) * 0.5;
      vec3 deep = mix(vec3(0.045,0.105,0.18), vec3(0.02,0.18,0.24), uDay);
      vec3 col = mix(deep, reflection, 0.32 + fres*0.64);

      // 细碎波纹高光
      vec2 p = vWorldPos.xz * 0.55;
      float ripple = vnoise(p + uTime*0.35) * vnoise(p*1.9 - uTime*0.5);
      col += vec3(0.35,0.55,0.65) * pow(ripple, 3.0) * 0.12 * uDay;
      vec3 H = normalize(uSunDir + V);
      float spec = pow(max(dot(N,H),0.0), 260.0);
      col += vec3(1.0,0.9,0.7) * spec * (0.6 + 0.4*uDay);
      vec3 Hm = normalize(uMoonDir + V);
      float moonSpec = pow(max(dot(N,Hm),0.0), 180.0);
      col += vec3(0.55,0.68,1.0) * moonSpec * 0.7 * (1.0-uDay);
      // 岸边浅水
      float shore = smoothstep(1.0, 0.0, vWorldPos.y + 0.5);
      col = mix(col, vec3(0.10,0.42,0.45), shore*0.12);
      // 远处融入大气，避免无限水面出现硬边
      float dist = length(cameraPosition - vWorldPos);
      col = mix(col, uFogColor, smoothstep(70.0, 270.0, dist) * 0.96);

      float alpha = 0.55 + fres * 0.32;
      gl_FragColor = vec4(col, alpha);
      #include <tonemapping_fragment>
      #include <encodings_fragment>
    }
  `;

  class SkySystem {
    constructor(scene, camera) {
      this.scene = scene;
      this.camera = camera;
      this.clock = 0;
      this.flash = 0;

      this.sunDir = new THREE.Vector3(0, 1, 0);
      this.moonDir = new THREE.Vector3(0, -1, 0);
      this.sunLight = new THREE.DirectionalLight(0xfff0d0, 1.6);
      this.sunLight.castShadow = false;
      scene.add(this.sunLight);
      scene.add(this.sunLight.target);

      this.moonLight = new THREE.DirectionalLight(0x89b4ff, 0.18);
      scene.add(this.moonLight);
      scene.add(this.moonLight.target);

      this.hemi = new THREE.HemisphereLight(0x9fd4ff, 0x40402e, 0.55);
      scene.add(this.hemi);
      this.ambient = new THREE.AmbientLight(0x8fa9c8, 0.22);
      scene.add(this.ambient);

      this.skyMat = new THREE.ShaderMaterial({
        vertexShader: SKY_VERT,
        fragmentShader: SKY_FRAG,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          uSunDir: { value: this.sunDir },
          uMoonDir: { value: this.moonDir },
          uTime: { value: 0 },
          uDay: { value: 1 },
          uTwilight: { value: 0 },
          uCloud: { value: 0.35 },
          uRain: { value: 0 },
          uMoonPhase: { value: 0.2 }
        }
      });
      this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(2600, 48, 32), this.skyMat);
      this.skyMesh.frustumCulled = false;
      this.skyMesh.renderOrder = -1000;
      scene.add(this.skyMesh);

      this.fog = new THREE.FogExp2(0x9fc7e8, 0.0018);
      scene.fog = this.fog;
      this.background = new THREE.Color(0x9fc7e8);
      scene.background = this.background;
      this.cloudTarget = 0.3;
      this.rainTarget = 0;

      this._buildRain();
      this._buildWater();

      this.fogDay = new THREE.Color(0x8fb8d8);
      this.fogNight = new THREE.Color(0x08111f);
      this.fogSunset = new THREE.Color(0xc0754f);
      this._tmpColor = new THREE.Color();
      this.rainFogColor = new THREE.Color(0x647483);

      this.dayAmount = 1;
      this.sunElevation = 1;
    }

    _buildWater() {
      const geo = new THREE.PlaneGeometry(5200, 5200, 200, 200);
      // 平面默认在 XY，旋转后法线朝上：在 shader 中 p.z 即世界 Y
      this.waterMat = new THREE.ShaderMaterial({
        vertexShader: WATER_VERT,
        fragmentShader: WATER_FRAG,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uSunDir: { value: this.sunDir },
          uMoonDir: { value: this.moonDir },
          uFogColor: { value: new THREE.Color(0x8fb8d8) },
          uDay: { value: 1 },
          uTwilight: { value: 0 }
        }
      });
      this.water = new THREE.Mesh(geo, this.waterMat);
      this.water.rotation.x = -Math.PI / 2;
      this.water.position.y = 1.1;
      this.water.renderOrder = 0;
      this.scene.add(this.water);
    }

    _buildRain() {
      const count = 1400;
      const pos = new Float32Array(count * 6);
      const dropData = [];
      for (let i = 0; i < count; i++) {
        dropData.push({
          x: (Math.random() - 0.5) * 180,
          y: Math.random() * 90,
          z: (Math.random() - 0.5) * 180,
          s: 0.7 + Math.random() * 1.6
        });
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const mat = new THREE.LineBasicMaterial({
        color: 0xa8d8ff, transparent: true, opacity: 0.34, depthWrite: false, fog: true
      });
      this.rain = new THREE.LineSegments(geo, mat);
      this.rain.frustumCulled = false;
      this.rain.visible = false;
      this.rainDropData = dropData;
      this.scene.add(this.rain);
    }

    setTime(t) {
      // t = 0..1，0 为午夜，0.25 日出，0.5 正午，0.75 日落
      const a = (t - 0.25) * Math.PI * 2;
      this.sunDir.set(Math.cos(a) * 0.82, Math.sin(a), 0.32 + Math.sin(a) * 0.18).normalize();
      this.moonDir.copy(this.sunDir).multiplyScalar(-1);
      this.sunElevation = this.sunDir.y;
      this.dayAmount = U.smoothstep(-0.14, 0.16, this.sunElevation);
      this.twilight = Math.exp(-Math.pow((this.sunElevation - 0.015) * 7.5, 2));
    }

    setWeather(weather) {
      this.weather = weather;
      this.cloudTarget = weather === 'rain' ? 1 : (weather === 'cloudy' ? 0.72 : 0.3);
      this.rainTarget = weather === 'rain' ? 1 : 0;
    }

    setQuality(q) {
      this.sunLight.castShadow = q === 'high';
      if (q === 'high') {
        const d = this.sunLight.shadow;
        d.mapSize.set(2048, 2048);
        d.camera.left = -170; d.camera.right = 170;
        d.camera.top = 170; d.camera.bottom = -170;
        d.camera.near = 1; d.camera.far = 600;
        d.bias = -0.0007;
        d.normalBias = 0.03;
      }
    }

    update(dt, cameraPos) {
      this.clock += dt;
      const u = this.skyMat.uniforms;
      u.uTime.value = this.clock;
      u.uDay.value += (this.dayAmount - u.uDay.value) * Math.min(1, dt * 2);
      u.uTwilight.value += (this.twilight - u.uTwilight.value) * Math.min(1, dt * 2);
      u.uCloud.value += (this.cloudTarget - u.uCloud.value) * Math.min(1, dt * 0.6);
      u.uRain.value += ((this.rainTarget || 0) - u.uRain.value) * Math.min(1, dt * 0.7);
      u.uMoonPhase.value = 0.15 + Math.sin(this.clock * 0.01) * 0.12;

      this.waterMat.uniforms.uTime.value = this.clock;
      this.waterMat.uniforms.uDay.value = u.uDay.value;
      this.waterMat.uniforms.uFogColor.value.copy(this._tmpColor || this.background);
      this.waterMat.uniforms.uTwilight.value = u.uTwilight.value;
      this.water.position.x = cameraPos.x;
      this.water.position.z = cameraPos.z;
      this.skyMesh.position.copy(cameraPos);

      // 光照
      const d = u.uDay.value, tw = u.uTwilight.value;
      this.sunLight.position.copy(cameraPos).addScaledVector(this.sunDir, 300);
      this.sunLight.target.position.copy(cameraPos);
      this.sunLight.target.updateMatrixWorld();
      this.sunLight.intensity = Math.max(0, this.sunElevation) * 2.5 * (1 - u.uRain.value * 0.6);
      this.sunLight.color.setRGB(1, 0.70 + d * 0.28, 0.46 + d * 0.50);
      this.moonLight.position.copy(cameraPos).addScaledVector(this.moonDir, 300);
      this.moonLight.target.position.copy(cameraPos);
      this.moonLight.target.updateMatrixWorld();
      this.moonLight.intensity = (1 - d) * 0.35;
      this.hemi.intensity = 0.07 + d * 0.42;
      this.hemi.color.setRGB(0.24 + d * 0.42, 0.38 + d * 0.48, 0.62 + d * 0.36);
      this.hemi.groundColor.setRGB(0.09 + d * 0.18, 0.10 + d * 0.17, 0.09 + d * 0.11);
      this.ambient.intensity = 0.06 + d * 0.12 + this.flash * 1.4;

      // 雾色随时间过渡
      this._tmpColor.copy(this.fogNight).lerp(this.fogDay, d);
      this._tmpColor.lerp(this.fogSunset, tw * 0.55);
      this._tmpColor.lerp(this.rainFogColor, u.uRain.value * 0.45);
      this.fog.color.copy(this._tmpColor);
      this.fog.density = 0.00085 + u.uCloud.value * 0.00025 + u.uRain.value * 0.0007;
      this.background.copy(this._tmpColor);

      // 闪电
      if (u.uRain.value > 0.7) {
        this.flashTimer = (this.flashTimer || 4) - dt;
        if (this.flashTimer <= 0) {
          this.flash = 0.7 + Math.random() * 0.5;
          this.flashTimer = 6 + Math.random() * 14;
        }
      }
      this.flash = Math.max(0, this.flash - dt * 3.5);

      // 雨滴跟随相机
      this.rain.visible = u.uRain.value > 0.05;
      if (this.rain.visible) {
        const arr = this.rain.geometry.attributes.position.array;
        const drops = this.rainDropData;
        this.rain.material.opacity = 0.34 * u.uRain.value;
        for (let i = 0; i < drops.length; i++) {
          const p = drops[i];
          p.y -= (32 + p.s * 16) * dt;
          p.x += 7 * dt;
          if (p.y < -8) { p.y = 88; p.x = (Math.random() - 0.5) * 180; p.z = (Math.random() - 0.5) * 180; }
          const j = i * 6;
          arr[j] = cameraPos.x + p.x; arr[j+1] = cameraPos.y + p.y; arr[j+2] = cameraPos.z + p.z;
          arr[j+3] = cameraPos.x + p.x - 1.1; arr[j+4] = cameraPos.y + p.y - 3.2 * p.s; arr[j+5] = cameraPos.z + p.z;
        }
        this.rain.geometry.attributes.position.needsUpdate = true;
      }
    }
  }

  global.AE_Sky = SkySystem;
})(window);
