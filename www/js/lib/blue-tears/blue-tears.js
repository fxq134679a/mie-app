var BlueTearsLib = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // index.js
  var index_exports = {};
  __export(index_exports, {
    mount: () => mount
  });

  // stage.js
  var S = {
    w: 0,
    h: 0,
    dpr: 1,
    // 画面的宽高（CSS 像素）和画布密度
    night: false,
    // 夜潮
    keep: false,
    // 沙画留着不褪
    sandMs: 0,
    // 沙画的钟：只在画面动的时候走
    coastDirty: true,
    // 读数或尺寸变了，岸线要重算
    sandDirty: true,
    // 沙画要重画
    sandTexDirty: true
    // 沙画画过了，要重新交给着色器
  };
  var rows = [];

  // glsl.js
  var VERT = `attribute vec2 a_pos;
  varying vec2 v_uv;
  void main() {
    v_uv = vec2(a_pos.x * 0.5 + 0.5, 0.5 - a_pos.y * 0.5);
    gl_Position = vec4(a_pos, 0.0, 1.0);
  }
`;
  var DAY = `precision highp float;
  varying vec2 v_uv;
  uniform float u_time;
  uniform vec2 u_res;
  uniform sampler2D u_coastTex;
  uniform sampler2D u_sandTex;
  uniform sampler2D u_sandDrawTex;
  uniform float u_hasSandDraw;
  uniform vec3 u_gradColA;
  uniform vec3 u_gradColB;
  uniform float u_gradBlend;
  uniform float u_satScale;
  uniform float u_lightScale;
  uniform float u_hueShift;

  vec3 applyHueRotation(vec3 color, float angle) {
    const vec3 k = vec3(0.57735, 0.57735, 0.57735);
    float cosAngle = cos(angle);
    return color * cosAngle + cross(k, color) * sin(angle) + k * dot(k, color) * (1.0 - cosAngle);
  }

  vec2 hash22(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.xx + p3.yz) * p3.zy);
  }

  float hash21(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float noise2D(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm(vec2 p) {
    const mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
    float v = 0.5000 * noise2D(p);
    p = rot * p * 2.05 + vec2(17.1, 9.7);
    v += 0.2500 * noise2D(p);
    p = rot * p * 2.05 + vec2(17.1, 9.7);
    v += 0.1250 * noise2D(p);
    return v;
  }

  float circularSparkleLayer(vec2 uvCoord, float densityThreshold, float timeSpeed, float sharpness) {
    vec2 cell = floor(uvCoord);
    vec2 local = fract(uvCoord) - 0.5;
    vec2 rnd = hash22(cell);
    float activeMask = smoothstep(densityThreshold, densityThreshold + 0.012, rnd.x);
    if (activeMask <= 0.001) return 0.0;

    vec2 centerOffset = (rnd - 0.5) * 0.54;
    vec2 delta = local - centerOffset;
    float distSq = dot(delta, delta);

    float core = exp(-distSq * sharpness);
    float halo = exp(-distSq * (sharpness * 0.22)) * 0.36;
    float twinkle = 0.38 + 0.62 * sin(u_time * timeSpeed + rnd.y * 62.8318);
    return (core + halo) * activeMask * twinkle;
  }

  vec4 sampleCoastData(float yNorm) {
    return texture2D(u_coastTex, vec2(clamp(yNorm, 0.0, 1.0), 0.5));
  }

  void main() {
    vec2 uv = v_uv;
    vec3 bakedSand = texture2D(u_sandTex, vec2(uv.x, 1.0 - uv.y)).rgb;

    float persp = 0.18 + 0.97 * pow(uv.y, 0.68);
    vec4 cData = sampleCoastData(uv.y);
    float baseCoastX = cData.r + cData.g / 255.0;

    if (uv.x > baseCoastX + 0.165 * persp) {
      vec3 dryCol = bakedSand;
      // 干沙上零星的石英反光，慢慢地亮起又暗下
      float quartz = circularSparkleLayer(gl_FragCoord.xy * 0.105 + vec2(13.7, 5.3), 0.94, 1.5, 64.0);
      dryCol += vec3(1.0, 0.99, 1.0) * max(quartz, 0.0) * 0.2;
      if (u_hasSandDraw > 0.5) {
        vec4 sd = texture2D(u_sandDrawTex, uv);
        dryCol = mix(dryCol, sd.rgb, sd.a);
      }
      gl_FragColor = vec4(dryCol, 1.0);
      return;
    }

    float invPersp = 1.0 / max(0.18, persp);
    float swellCoastX = cData.b;
    float normalScale = max(0.42, cData.a);

    float refPerspCoastX = 0.535 + 0.08 * pow(uv.y, 0.7);
    float uvAnchorX = mix(refPerspCoastX, swellCoastX, 0.12);

    float yPersp = pow(uv.y, 0.58) * 5.6;
    vec2 waterUV = vec2((uv.x - uvAnchorX) * invPersp * 2.85, yPersp);

    vec2 warp1 = vec2(
      fbm(waterUV * 1.55 + vec2(-u_time * 0.17, u_time * 0.09)),
      fbm(waterUV * 1.55 + vec2(5.3, -u_time * 0.13))
    );
    float cloudFbm = fbm(waterUV * 2.40 + warp1 * 1.65 - vec2(u_time * 0.22, 0.0));
    float fineFbm = fbm(waterUV * 9.60 + warp1 * 2.80 - vec2(u_time * 0.36, u_time * 0.16));

    vec2 streakUV = vec2(waterUV.x * 1.50 - u_time * 0.30, waterUV.y * 13.5 + warp1.y * 3.2);
    float streakFbm = 0.60 * noise2D(streakUV) + 0.40 * noise2D(streakUV * 2.35 + vec2(7.3, 3.1));

    float scallop1 = 1.0 - abs(sin(yPersp * 2.50 + warp1.x * 1.85));
    float scallop2 = 1.0 - abs(sin(yPersp * 6.20 - warp1.y * 2.30 + 1.2));
    float scallop3 = 1.0 - abs(sin(yPersp * 14.5 + fineFbm * 3.4));
    float scallopAmp = (0.55 + 0.45 * normalScale) * persp;
    float scallopShape = (scallop1 * 0.52 + scallop2 * 0.32 + scallop3 * 0.16 - 0.52) * 0.052 * scallopAmp;
    float microFoamJagged = ((cloudFbm - 0.5) * 0.028 + (fineFbm - 0.5) * 0.022) * scallopAmp;

    float shoreX = baseCoastX + scallopShape + microFoamJagged;
    float shoreXLayer1 = mix(baseCoastX, swellCoastX, 0.38) + (scallopShape + microFoamJagged) * 0.85;
    float shoreXLayer2 = mix(baseCoastX, swellCoastX, 0.62) + (scallopShape + microFoamJagged) * 0.70;

    float waveSpan = 0.315 * persp;
    float relX = (uv.x - shoreX) / max(0.02, waveSpan);

    // ========================================================================
    // 白昼默认海水基底：降低饱和度，刻画深水矿石蓝、中海青玉色、波峰海玻璃翡翠色与近岸透沙暖碧的多层海浪色彩
    // ========================================================================
    float waterPockets = smoothstep(0.22, 0.76, cloudFbm) * smoothstep(0.20, 0.78, fineFbm * 0.55 + streakFbm * 0.45);
    float swellMod = 0.45 + 0.55 * sin(waterUV.x * 2.1 + u_time * 0.48 + cloudFbm * 3.6);
    float shallowZone = smoothstep(-0.88, -0.04, relX);

    // 白昼默认海水基底：保持色相不变，仅稍微提亮一点点明度以褪去微灰感
    vec3 seaDeepBase   = mix(vec3(0.205, 0.568, 0.795), vec3(0.305, 0.702, 0.858), clamp(uv.y * 0.62 + cloudFbm * 0.38, 0.0, 1.0));
    vec3 seaLightSwirl = mix(vec3(0.395, 0.812, 0.912), vec3(0.655, 0.932, 0.968), waterPockets * 0.72 + fineFbm * 0.28);
    vec3 seaBaseColor  = mix(seaDeepBase, seaLightSwirl, 0.36 + 0.64 * waterPockets * (0.50 + 0.50 * swellMod));
    seaBaseColor = mix(seaBaseColor, vec3(0.608, 0.862, 0.910), shallowZone * 0.20);

    // 6种情绪色卡对角渐变：不改动色板颜色与饱和度，仅微幅提升一点点明度（消除略微发灰感）
    if (u_gradBlend > 0.001) {
      float xNormInWave = clamp(uv.x / max(0.24, shoreX + 0.08), 0.0, 1.0);
      float gradT = clamp((uv.y + xNormInWave) * 0.5, 0.0, 1.0);
      vec3 rawTint = mix(u_gradColA, u_gradColB, gradT);
      if (abs(u_hueShift) > 0.001) {
        rawTint = applyHueRotation(rawTint, u_hueShift);
      }
      float midArch = 4.0 * gradT * (1.0 - gradT);
      rawTint = clamp(rawTint + vec3(0.05, 0.02, 0.09) * midArch, 0.0, 1.0);
      float tintLuma = dot(rawTint, vec3(0.2126, 0.7152, 0.0722));
      float balancedSat = mix(u_satScale * 0.84, 1.05, 0.45);
      vec3 pastelTint = mix(vec3(tintLuma), rawTint, balancedSat);
      pastelTint = mix(pastelTint, vec3(0.95, 0.975, 1.00), 0.26);

      float seaLuma = 0.45 + 0.38 * waterPockets * (0.52 + 0.48 * swellMod) + 0.10 * shallowZone;
      vec3 moodSea = pastelTint * (0.67 + 0.58 * seaLuma) + vec3(0.07, 0.13, 0.17);
      seaBaseColor = mix(seaBaseColor, clamp(moodSea, 0.0, 0.97), u_gradBlend);
    }

    vec3 beachColor = mix(vec3(0.862, 0.848, 0.888), bakedSand, smoothstep(0.02, 0.22, relX));

    float perspLag = pow(uv.y, 0.62) * 0.34;
    float rhythm0 = u_time * 0.142 + sin(u_time * 0.34) * 0.055;
    float lobeLag0 = sin(yPersp * 2.5 + sin(uv.y * 5.5 - u_time * 0.22) * 0.7) * 0.052;
    float p0 = fract(rhythm0 - perspLag - lobeLag0);

    float tongueArchA = 1.0 - abs(sin(yPersp * 2.65 + warp1.y * 1.8));
    float tongueArchB = 1.0 - abs(sin(yPersp * 5.80 - warp1.x * 2.1 + 0.9));
    float waveHead0 = (tongueArchA * 0.65 + tongueArchB * 0.35 - 0.42) * 0.14;

    float wPos0;
    float wBright0;
    float wSharp0;
    float wetSandTraceIntensity = 0.0;

    if (p0 < 0.46) {
      float t = p0 / 0.46;
      float ease = 1.0 - pow(1.0 - t, 2.35);
      wPos0 = -1.65 + ease * 1.81;
      wBright0 = 0.25 + 0.75 * smoothstep(0.18, 0.43, p0);
      wSharp0  = mix(0.30, 0.96, smoothstep(0.24, 0.44, p0));
      wetSandTraceIntensity = (1.0 - smoothstep(0.0, 0.40, p0)) * 0.62;
    } else {
      float t = (p0 - 0.46) / 0.54;
      float recede = smoothstep(0.0, 0.90, t);
      wPos0 = 0.16 - recede * 0.68;
      wBright0 = pow(1.0 - t, 1.50) * 0.90;
      wSharp0  = mix(0.90, 0.06, smoothstep(0.0, 0.50, t));
      wetSandTraceIntensity = sin(clamp(t * 1.08, 0.0, 1.0) * 3.1415926) * 1.0 + (1.0 - t) * 0.52;
    }

    float localPos0 = wPos0 + waveHead0;
    float d0 = relX - localPos0;

    float highWaterReach = 0.16 + waveHead0 + (scallop2 - 0.45) * 0.08;
    float exposedSwashZone = smoothstep(-0.02, 0.025, d0) * smoothstep(highWaterReach + 0.06, highWaterReach - 0.02, relX);
    float persistentSwash = smoothstep(-0.48, -0.15, relX) * smoothstep(highWaterReach + 0.04, highWaterReach - 0.03, relX) * smoothstep(-0.03, 0.02, d0);
    float wetSandMask = max(exposedSwashZone * wetSandTraceIntensity, persistentSwash * 0.68);

    // --- LAYER 1 ---
    float rhythm1 = u_time * 0.205 + cos(u_time * 0.48 + 1.4) * 0.062 + 0.35;
    float lobeLag1 = sin(yPersp * 3.2 + 2.4 + cos(uv.y * 6.4 + u_time * 0.29) * 0.6) * 0.060;
    float p1 = fract(rhythm1 - perspLag * 0.90 - lobeLag1);

    float headWave1 = sin(yPersp * 2.75 + 2.05 + warp1.x * 2.1) * 0.64 + cos(yPersp * 5.2 - 1.2 + warp1.y * 1.7) * 0.36;
    float prominentHead1 = smoothstep(0.16, 0.58, headWave1);
    float waveHeadOffset1 = headWave1 * 0.15;

    float wPos1;
    float wBright1;
    float wSharp1;
    if (p1 < 0.62) {
      float t = p1 / 0.62;
      float ease = 1.0 - pow(1.0 - t, 1.75);
      wPos1 = -2.15 + ease * 1.63;
      float emergeEnv = smoothstep(0.01, 0.09, p1);
      float midPeak = exp(-pow((p1 - 0.52) / 0.20, 2.0));
      wBright1 = emergeEnv * mix(midPeak * 0.22, 1.00, prominentHead1);
      wSharp1  = mix(0.18 + 0.28 * midPeak, 0.96, prominentHead1 * emergeEnv);
    } else {
      float t = (p1 - 0.62) / 0.38;
      wPos1 = -0.52 + smoothstep(0.0, 1.0, t) * 0.24;
      wBright1 = (0.25 + 0.72 * prominentHead1) * pow(1.0 - t, 1.65);
      wSharp1  = mix(0.85 * prominentHead1, 0.10, smoothstep(0.0, 0.68, t));
    }

    // --- LAYER 2 ---
    float rhythm2 = u_time * 0.112 + sin(u_time * 0.26 + 3.1) * 0.048 + 0.68;
    float lobeLag2 = sin(yPersp * 2.1 + 4.6 - sin(uv.y * 4.9 - u_time * 0.18) * 0.7) * 0.068;
    float p2 = fract(rhythm2 - perspLag * 1.08 - lobeLag2);

    float headWave2 = sin(yPersp * 2.15 + 4.75 - warp1.y * 2.0) * 0.65 + sin(yPersp * 4.6 + 2.8 + warp1.x * 1.6) * 0.35;
    float prominentHead2 = smoothstep(0.14, 0.54, headWave2);
    float waveHeadOffset2 = headWave2 * 0.17;

    float wPos2 = -3.15 + pow(p2, 0.85) * 2.07;
    float env2 = smoothstep(0.008, 0.07, p2) * smoothstep(0.98, 0.60, p2);
    float outerPeak2 = exp(-pow((p2 - 0.38) / 0.24, 2.0));
    float wBright2 = env2 * mix(outerPeak2 * 0.20, 1.00, prominentHead2);
    float wSharp2  = mix(0.16 + 0.25 * outerPeak2, 0.96, prominentHead2 * env2);

    float totalCrestCore = 0.0;
    float totalCrestGlow = 0.0;
    float totalFoamLace = 0.0;
    float totalWaterShadow = 0.0;
    float totalWaveSparkMask = 0.0;

    for (int i = 0; i < 3; i++) {
      float localPos = (i == 0) ? localPos0 : ((i == 1) ? (wPos1 + waveHeadOffset1) : (wPos2 + waveHeadOffset2));
      float wBright  = (i == 0) ? wBright0  : ((i == 1) ? wBright1  : wBright2);
      float wSharp   = (i == 0) ? wSharp0   : ((i == 1) ? wSharp1   : wSharp2);
      float headProm = (i == 0) ? smoothstep(0.25, 0.48, p0) : ((i == 1) ? prominentHead1 : prominentHead2);

      float layerShoreX = (i == 0) ? shoreX : ((i == 1) ? shoreXLayer1 : shoreXLayer2);
      float layerRelX = (uv.x - layerShoreX) / max(0.02, waveSpan);
      float layerNormScale = (i == 0) ? normalScale : mix(normalScale, 1.0, (i == 1) ? 0.35 : 0.60);

      float crinkle = (fineFbm - 0.5) * 0.055 + (streakFbm - 0.5) * 0.034 + sin(yPersp * 18.0 + fineFbm * 5.0) * 0.011;
      float d = (layerRelX - (localPos + crinkle)) * layerNormScale;

      float foamClumps = smoothstep(0.30, 0.66, fineFbm * 0.55 + streakFbm * 0.45);
      float edgeBreakup = mix(foamClumps * 0.55, 1.0, clamp(wSharp * 0.65 + headProm * 0.42, 0.0, 1.0)) * (0.52 + 0.48 * foamClumps);

      float lipShadow = exp(-pow((d - 0.020) / 0.034, 2.0)) * wBright * (0.35 + 0.65 * wSharp);
      totalWaterShadow += lipShadow;

      float frontW = mix(0.028, 0.009, wSharp);
      float backW  = mix(0.095, 0.038, wSharp);
      float asymD  = (d >= 0.0) ? (d / frontW) : (-d / backW);
      float crestCore = exp(-asymD * asymD) * wBright * edgeBreakup * (0.35 + 0.65 * wSharp);

      float ridge2 = exp(-pow((d + 0.035 + fineFbm * 0.038) / 0.016, 2.0)) * wBright * foamClumps * 0.58;
      float ridge3 = exp(-pow((d + 0.078 + streakFbm * 0.045) / 0.022, 2.0)) * wBright * smoothstep(0.42, 0.75, streakFbm) * 0.38;
      crestCore += ridge2 + ridge3;

      float glowW = (d >= 0.0) ? 0.052 : mix(0.26, 0.15, wSharp);
      float crestGlow = exp(-pow(d / glowW, 2.0)) * wBright * (0.48 + 0.52 * cloudFbm) * (0.55 + 0.45 * headProm);

      float trailLen = (i == 0) ? 0.62 : ((i == 1) ? 0.52 : 0.58);
      float trailEnv = smoothstep(0.015, -0.025, d) * exp(d / trailLen);
      float cellularWeb = smoothstep(0.30, 0.72, cloudFbm * 0.45 + fineFbm * 0.55) * (0.35 + 0.85 * streakFbm);
      float darkWaterVoids = smoothstep(0.24, 0.52, fineFbm);
      float foamBody = trailEnv * cellularWeb * darkWaterVoids * (0.35 + 0.65 * wBright) * 0.95;

      totalWaterShadow += trailEnv * (1.0 - darkWaterVoids * cellularWeb) * wBright * 0.32;

      float sparkTailEnv = smoothstep(0.012, -0.015, d) * exp(d / 0.15);
      totalWaveSparkMask += (exp(-pow(d / 0.052, 2.0)) * 1.18 + sparkTailEnv * 0.34) * (0.35 + 0.65 * wBright);

      totalCrestCore += crestCore;
      totalCrestGlow += crestGlow;
      totalFoamLace  += foamBody;
    }

    float totalMicroSparks = 0.0;
    if (totalWaveSparkMask > 0.025) {
      vec2 waveDrift = vec2(-u_time * 2.6, yPersp * 2.5);
      float wSpark1 = circularSparkleLayer(gl_FragCoord.xy * 0.14 + waveDrift, 0.78, 4.8, 34.0);
      float wSpark2 = circularSparkleLayer(gl_FragCoord.xy * 0.23 + waveDrift * 1.35 + vec2(23.1, 47.7), 0.83, 6.4, 42.0);
      totalMicroSparks = (wSpark1 * 1.02 + wSpark2 * 0.82) * min(totalWaveSparkMask, 1.35) * (0.42 + 0.58 * fineFbm);
    }

    // ========================================================================
    // 白昼版“湿透深色沙子底板”与二阶半透明海浪合成（对标夜间版红框处的第二阶通透层次）：
    // 1) 在浅水区与浪间波谷下方铺设湿透的深色沙子底板 (soakedSandBed)，带有真实细沙纹理与微弱水色浸润；
    // 2) 让近岸至第二道浪之间的水体 (relX ∈ [-0.68, +0.06]) 及波谷孔洞具有真实半透明度，
    //    使底层的湿透深色沙底在浪间空隙处自然透出，形成清晰的“第二阶层次感”，彻底消除整片纯色涂抹感！
    // ========================================================================
    float wetBedGrain = 0.90 + 0.10 * smoothstep(0.22, 0.78, fineFbm * 0.65 + cloudFbm * 0.35);
    // 湿透沙子底板（50% 半透明柔和度：将深色湿沙底板与海面/浅沙做 50% 混合，避免发黑突兀，同时保留二阶透底层次）
    vec3 rawSoakedSand = mix(
      bakedSand * vec3(0.62, 0.66, 0.70) * wetBedGrain,
      seaBaseColor * 0.70 + vec3(0.20, 0.23, 0.26),
      0.48
    );
    vec3 solidSeaOrBeach = mix(beachColor, seaBaseColor, smoothstep(0.06, -0.14, relX));
    // 底板整体透明度固定为 50% (0.50)
    vec3 soakedSandBed = mix(solidSeaOrBeach, rawSoakedSand, 0.50);

    float underlayerWetMask = smoothstep(0.08, -0.04, relX);
    vec3 baseSubstrate = mix(beachColor, soakedSandBed, underlayerWetMask);

    // 轻量级水面菲涅尔效应（复用已有 FBM 高度差与视角掠射梯度，零额外噪声采样开销）：
    // 1) 波面微倾角菲涅尔 (facetFresnel)：在涌浪迎光斜面与细波边缘产生清透天光反射
    // 2) 远景掠射角菲涅尔 (horizonFresnel)：随视线向远海/上方掠射，水面反射率自然升高呈现通透琉璃感
    float waveSlope = abs(fineFbm - cloudFbm * 0.90) * 1.75 + smoothstep(0.32, 0.86, swellMod) * 0.44;
    float facetFresnel = pow(clamp(waveSlope * 0.82, 0.0, 1.0), 2.15) * (0.42 + 0.58 * streakFbm);
    float horizonFresnel = pow(clamp(1.0 - uv.y * 0.68, 0.0, 1.0), 2.10) * smoothstep(0.0, -0.78, relX);
    float fresnelFactor = clamp(facetFresnel * 0.76 + horizonFresnel * 0.42, 0.0, 1.0) * smoothstep(0.05, -0.08, relX);

    float deepSeaMask = smoothstep(0.04, -0.58, relX);
    float waterBodyAlpha = deepSeaMask * (0.35 + 0.65 * pow(waterPockets, 0.85) * (0.52 + 0.48 * swellMod));
    float farSeaDepth = smoothstep(-0.42, -1.35, relX) * (0.62 + 0.26 * cloudFbm);
    // 菲涅尔高反射区略微提升水面不透明度，波谷低菲涅尔区保持清澈透底
    float finalWaterOpacity = clamp(max(waterBodyAlpha, farSeaDepth) + fresnelFactor * 0.14, 0.0, 0.96);

    vec3 col = mix(baseSubstrate, seaBaseColor, finalWaterOpacity);

    // 叠加菲涅尔天光琉璃反射色泽（晴空冰青白至柔光白，随情绪色卡自适应微调）
    vec3 fresnelSkyCol = mix(vec3(0.78, 0.95, 1.00), vec3(0.98, 0.995, 1.00), clamp(facetFresnel * 1.25, 0.0, 1.0));
    col = mix(col, fresnelSkyCol, fresnelFactor * 0.34);

    // 退潮湿沙滩痕迹与水丝残沫网（50% 柔和透底）
    if (wetSandMask > 0.002) {
      float wetPebble = smoothstep(0.24, 0.76, fineFbm * 0.65 + cloudFbm * 0.35);
      vec3 wetSandDark = mix(soakedSandBed, seaBaseColor * 0.68 + vec3(0.24, 0.27, 0.30), 0.42 * wetPebble);
      float swashDarken = wetSandMask * smoothstep(0.12, -0.05, relX) * 0.28;
      col = mix(col, wetSandDark, clamp(swashDarken, 0.0, 0.35));

      float foamWeb1 = exp(-abs(fineFbm - 0.48) * 26.0) * smoothstep(0.26, 0.78, streakFbm);
      float foamWeb2 = exp(-abs(cloudFbm - 0.52) * 22.0) * smoothstep(0.32, 0.76, fineFbm);
      float drainageStreaks = smoothstep(0.48, 0.84, streakFbm) * smoothstep(0.30, 0.74, fineFbm);
      float swashGrad = 0.45 + 0.55 * exp(-max(0.0, d0) * 2.2);
      vec3 webTint = mix(seaBaseColor * 0.65 + vec3(0.32, 0.34, 0.36), vec3(0.97, 0.99, 1.00), 0.65);
      col = mix(col, webTint, clamp((foamWeb1 * 0.72 + foamWeb2 * 0.50 + drainageStreaks * 0.58) * wetSandMask * swashGrad, 0.0, 0.82));

      float dRimOuter = (relX - highWaterReach) * normalScale;
      float dRimMid   = (relX - (highWaterReach - 0.13 - (scallop1 - 0.5) * 0.08)) * normalScale;
      float dRimInner = (relX - (highWaterReach - 0.27 + (scallop2 - 0.5) * 0.09)) * normalScale;
      float rimBreak  = smoothstep(0.22, 0.70, fineFbm * 0.65 + streakFbm * 0.35);
      float rimOuter  = exp(-pow(dRimOuter / 0.016, 2.0)) * rimBreak * 0.95;
      float rimMid    = exp(-pow(dRimMid   / 0.018, 2.0)) * smoothstep(0.28, 0.74, fineFbm) * 0.72;
      float rimInner  = exp(-pow(dRimInner / 0.020, 2.0)) * smoothstep(0.32, 0.76, streakFbm) * 0.55;
      float waterStainShadow = exp(-pow((dRimOuter - 0.012) / 0.022, 2.0)) * 0.16 * wetSandMask;
      col -= vec3(0.12, 0.11, 0.10) * waterStainShadow;
      col = mix(col, vec3(0.99, 0.995, 1.00), clamp((rimOuter + rimMid + rimInner) * wetSandMask * 0.85, 0.0, 0.90));

      vec2 sandSparkUV1 = gl_FragCoord.xy * 0.16 + vec2(0.0, yPersp * 3.0);
      vec2 sandSparkUV2 = gl_FragCoord.xy * 0.26 + vec2(41.3, 17.9 + yPersp * 5.0);
      float sSpark1 = circularSparkleLayer(sandSparkUV1, 0.72, 4.2, 36.0);
      float sSpark2 = circularSparkleLayer(sandSparkUV2, 0.77, 6.2, 44.0);
      col += vec3(1.00, 0.99, 0.96) * (sSpark1 * 0.85 + sSpark2 * 0.75) * wetSandMask;
    }

    // 浪前波谷与泡沫网孔洞处透出底层湿透深色沙底（强化红框区域的二阶通透感）
    col = mix(col, soakedSandBed * 0.95, clamp(totalWaterShadow * 0.19, 0.0, 0.24));

    // 蜂窝拉丝浪沫层（带真实半透明情绪海色与乳白高光，浮在深色湿沙底板之上）
    vec3 foamLaceCol  = mix(seaBaseColor * 0.88 + vec3(0.12, 0.16, 0.18), vec3(0.96, 0.99, 1.00), clamp(fineFbm * 0.68 + streakFbm * 0.42, 0.0, 1.0));
    vec3 crestGlowCol = mix(seaBaseColor, vec3(0.90, 0.98, 1.00), 0.68);
    vec3 crestCoreCol = vec3(1.00, 0.998, 0.992);

    col = mix(col, foamLaceCol,  clamp(totalFoamLace * 0.86, 0.0, 0.92));
    col = mix(col, crestGlowCol, clamp(totalCrestGlow * 0.58, 0.0, 0.78));
    col = mix(col, crestCoreCol, clamp(totalCrestCore * 0.95, 0.0, 0.99));
    col += vec3(1.00, 0.995, 0.98) * clamp(totalMicroSparks * 0.82, 0.0, 0.96);

    // 海浪区域微幅提亮一点点明度（~4.5%），不改变色调但消除微灰感
    float seaBrightMask = smoothstep(0.08, -0.06, relX);
    col = mix(col, col * 1.045 + vec3(0.014), seaBrightMask);

    if (u_hasSandDraw > 0.5) {
      vec4 sd = texture2D(u_sandDrawTex, uv);
      float waveCoverMask = clamp(max(smoothstep(0.06, -0.05, relX), max(wetSandMask * 0.92, totalCrestCore + totalCrestGlow * 0.80 + totalFoamLace)), 0.0, 1.0);
      col = mix(col, sd.rgb, sd.a * (1.0 - waveCoverMask));
    }

    gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  }
`;
  var NIGHT = `precision highp float;
  varying vec2 v_uv;
  uniform float u_time;
  uniform vec2 u_res;
  uniform sampler2D u_coastTex;
  uniform sampler2D u_sandDrawTex;
  uniform float u_hasSandDraw;
  uniform vec3 u_gradColA;
  uniform vec3 u_gradColB;
  uniform float u_gradBlend;
  uniform float u_satScale;
  uniform float u_lightScale;
  uniform float u_hueShift;
  uniform float u_glow;
  uniform float u_foam;
  uniform float u_spark;
  uniform float u_sea;
  uniform float u_beach;
  uniform float u_span;

  vec3 applyHueRotation(vec3 color, float angle) {
    const vec3 k = vec3(0.57735, 0.57735, 0.57735);
    float cosAngle = cos(angle);
    return color * cosAngle + cross(k, color) * sin(angle) + k * dot(k, color) * (1.0 - cosAngle);
  }

  vec2 hash22(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.xx + p3.yz) * p3.zy);
  }

  float hash21(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float noise2D(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm(vec2 p) {
    const mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
    float v = 0.5000 * noise2D(p);
    p = rot * p * 2.05 + vec2(17.1, 9.7);
    v += 0.2500 * noise2D(p);
    p = rot * p * 2.05 + vec2(17.1, 9.7);
    v += 0.1250 * noise2D(p);
    return v;
  }

  float circularSparkleLayer(vec2 uvCoord, float densityThreshold, float timeSpeed, float sharpness) {
    vec2 cell = floor(uvCoord);
    vec2 local = fract(uvCoord) - 0.5;
    vec2 rnd = hash22(cell);
    float activeMask = smoothstep(densityThreshold, densityThreshold + 0.012, rnd.x);
    if (activeMask <= 0.001) return 0.0;
    vec2 centerOffset = (rnd - 0.5) * 0.54;
    vec2 delta = local - centerOffset;
    float distSq = dot(delta, delta);
    float core = exp(-distSq * sharpness);
    float halo = exp(-distSq * (sharpness * 0.22)) * 0.36;
    float twinkle = 0.38 + 0.62 * sin(u_time * timeSpeed + rnd.y * 62.8318);
    return (core + halo) * activeMask * twinkle;
  }

  vec4 sampleCoastData(float yNorm) {
    return texture2D(u_coastTex, vec2(clamp(yNorm, 0.0, 1.0), 0.5));
  }

  void main() {
    vec2 uv = v_uv;
    float persp = 0.18 + 0.97 * pow(uv.y, 0.68);
    float invPersp = 1.0 / max(0.18, persp);
    vec4 cData = sampleCoastData(uv.y);
    float baseCoastX = cData.r + cData.g / 255.0;
    float swellCoastX = cData.b;
    float normalScale = max(0.42, cData.a);

    float refPerspCoastX = 0.535 + 0.08 * pow(uv.y, 0.7);
    float uvAnchorX = mix(refPerspCoastX, swellCoastX, 0.12);
    float yPersp = pow(uv.y, 0.58) * 5.6;
    vec2 waterUV = vec2((uv.x - uvAnchorX) * invPersp * 2.85, yPersp);

    vec2 warp1 = vec2(
      fbm(waterUV * 1.55 + vec2(-u_time * 0.17, u_time * 0.09)),
      fbm(waterUV * 1.55 + vec2(5.3, -u_time * 0.13))
    );
    float cloudFbm = fbm(waterUV * 2.40 + warp1 * 1.65 - vec2(u_time * 0.22, 0.0));
    float fineFbm = fbm(waterUV * 9.60 + warp1 * 2.80 - vec2(u_time * 0.36, u_time * 0.16));

    vec2 streakUV = vec2(waterUV.x * 1.50 - u_time * 0.30, waterUV.y * 13.5 + warp1.y * 3.2);
    float streakFbm = 0.60 * noise2D(streakUV) + 0.40 * noise2D(streakUV * 2.35 + vec2(7.3, 3.1));

    float scallop1 = 1.0 - abs(sin(yPersp * 2.50 + warp1.x * 1.85));
    float scallop2 = 1.0 - abs(sin(yPersp * 6.20 - warp1.y * 2.30 + 1.2));
    float scallop3 = 1.0 - abs(sin(yPersp * 14.5 + fineFbm * 3.4));
    float scallopAmp = (0.55 + 0.45 * normalScale) * persp;
    float scallopShape = (scallop1 * 0.52 + scallop2 * 0.32 + scallop3 * 0.16 - 0.52) * 0.052 * scallopAmp;
    float microFoamJagged = ((cloudFbm - 0.5) * 0.028 + (fineFbm - 0.5) * 0.022) * scallopAmp;

    float shoreX = baseCoastX + scallopShape + microFoamJagged;
    float shoreXLayer1 = mix(baseCoastX, swellCoastX, 0.38) + (scallopShape + microFoamJagged) * 0.85;
    float shoreXLayer2 = mix(baseCoastX, swellCoastX, 0.62) + (scallopShape + microFoamJagged) * 0.70;

    float waveSpan = 0.315 * persp * u_span;
    float relX = (uv.x - shoreX) / max(0.02, waveSpan);

    vec3 beachColor = vec3(0.008, 0.020, 0.048) * (1.0 - 0.45 * clamp(relX, 0.0, 1.0)) * u_beach;
    vec3 deepSeaColor = vec3(0.010, 0.044, 0.110) * u_sea;
    float seaMask = smoothstep(0.08, -0.50, relX);
    float waterPockets = smoothstep(0.30, 0.70, cloudFbm) * smoothstep(0.26, 0.74, fineFbm * 0.55 + streakFbm * 0.45);
    vec3 seaNebulaColor = mix(vec3(0.010, 0.10, 0.26), vec3(0.026, 0.40, 0.80), waterPockets)
                        * seaMask * (0.48 + 0.52 * sin(waterUV.x * 2.0 + u_time * 0.5 + cloudFbm * 3.4)) * u_sea;
    vec3 col = mix(beachColor, deepSeaColor + seaNebulaColor, smoothstep(0.05, -0.12, relX));

    float perspLag = pow(uv.y, 0.62) * 0.34;
    float rhythm0 = u_time * 0.142 + sin(u_time * 0.34) * 0.055;
    float lobeLag0 = sin(yPersp * 2.5 + sin(uv.y * 5.5 - u_time * 0.22) * 0.7) * 0.052;
    float p0 = fract(rhythm0 - perspLag - lobeLag0);
    float tongueArchA = 1.0 - abs(sin(yPersp * 2.65 + warp1.y * 1.8));
    float tongueArchB = 1.0 - abs(sin(yPersp * 5.80 - warp1.x * 2.1 + 0.9));
    float waveHead0 = (tongueArchA * 0.65 + tongueArchB * 0.35 - 0.42) * 0.14;

    float wPos0, wBright0, wSharp0, wetSandTraceIntensity = 0.0;
    if (p0 < 0.46) {
      float t = p0 / 0.46;
      wPos0 = -1.65 + (1.0 - pow(1.0 - t, 2.35)) * 1.81;
      wBright0 = 0.25 + 0.75 * smoothstep(0.18, 0.43, p0);
      wSharp0  = mix(0.30, 0.96, smoothstep(0.24, 0.44, p0));
      wetSandTraceIntensity = (1.0 - smoothstep(0.0, 0.40, p0)) * 0.62;
    } else {
      float t = (p0 - 0.46) / 0.54;
      wPos0 = 0.16 - smoothstep(0.0, 0.90, t) * 0.68;
      wBright0 = pow(1.0 - t, 1.50) * 0.90;
      wSharp0  = mix(0.90, 0.06, smoothstep(0.0, 0.50, t));
      wetSandTraceIntensity = sin(clamp(t * 1.08, 0.0, 1.0) * 3.1415926) * 1.0 + (1.0 - t) * 0.52;
    }

    float localPos0 = wPos0 + waveHead0;
    float d0 = relX - localPos0;
    float highWaterReach = 0.16 + waveHead0 + (scallop2 - 0.45) * 0.08;
    float exposedSwashZone = smoothstep(-0.02, 0.025, d0) * smoothstep(highWaterReach + 0.06, highWaterReach - 0.02, relX);
    float persistentSwash = smoothstep(-0.48, -0.15, relX) * smoothstep(highWaterReach + 0.04, highWaterReach - 0.03, relX) * smoothstep(-0.03, 0.02, d0);
    float wetSandMask = max(exposedSwashZone * wetSandTraceIntensity, persistentSwash * 0.68);

    if (wetSandMask > 0.002) {
      float wetPebble = smoothstep(0.24, 0.76, fineFbm * 0.65 + cloudFbm * 0.35);
      col = mix(col, mix(vec3(0.003, 0.014, 0.038), vec3(0.024, 0.19, 0.44), wetPebble), clamp(wetSandMask * 0.88, 0.0, 0.92));
      float foamWeb1 = exp(-abs(fineFbm - 0.48) * 26.0) * smoothstep(0.26, 0.78, streakFbm);
      float foamWeb2 = exp(-abs(cloudFbm - 0.52) * 22.0) * smoothstep(0.32, 0.76, fineFbm);
      float drainageStreaks = smoothstep(0.48, 0.84, streakFbm) * smoothstep(0.30, 0.74, fineFbm);
      float swashGrad = 0.45 + 0.55 * exp(-max(0.0, d0) * 2.2);
      col += vec3(0.045, 0.52, 0.96) * (foamWeb1 * 0.85 + foamWeb2 * 0.55 + drainageStreaks * 0.68) * wetSandMask * swashGrad;

      float dRimOuter = (relX - highWaterReach) * normalScale;
      float dRimMid   = (relX - (highWaterReach - 0.13 - (scallop1 - 0.5) * 0.08)) * normalScale;
      float dRimInner = (relX - (highWaterReach - 0.27 + (scallop2 - 0.5) * 0.09)) * normalScale;
      float rimOuter  = exp(-pow(dRimOuter / 0.016, 2.0)) * smoothstep(0.22, 0.70, fineFbm * 0.65 + streakFbm * 0.35) * 0.95;
      float rimMid    = exp(-pow(dRimMid   / 0.018, 2.0)) * smoothstep(0.28, 0.74, fineFbm) * 0.72;
      float rimInner  = exp(-pow(dRimInner / 0.020, 2.0)) * smoothstep(0.32, 0.76, streakFbm) * 0.55;
      col += vec3(0.26, 0.80, 1.00) * (rimOuter + rimMid + rimInner) * wetSandMask;

      float sSpark1 = circularSparkleLayer(gl_FragCoord.xy * 0.16 + vec2(0.0, yPersp * 3.0), 0.70, 4.2, 36.0);
      float sSpark2 = circularSparkleLayer(gl_FragCoord.xy * 0.26 + vec2(41.3, 17.9 + yPersp * 5.0), 0.75, 6.2, 44.0);
      col += mix(vec3(0.20, 0.80, 1.00), vec3(0.90, 0.99, 1.00), sSpark2) * (sSpark1 * 1.25 + sSpark2 * 1.05) * wetSandMask * (0.42 + 0.58 * wetPebble);
    }

    float rhythm1 = u_time * 0.205 + cos(u_time * 0.48 + 1.4) * 0.062 + 0.35;
    float lobeLag1 = sin(yPersp * 3.2 + 2.4 + cos(uv.y * 6.4 + u_time * 0.29) * 0.6) * 0.060;
    float p1 = fract(rhythm1 - perspLag * 0.90 - lobeLag1);
    float headWave1 = sin(yPersp * 2.75 + 2.05 + warp1.x * 2.1) * 0.64 + cos(yPersp * 5.2 - 1.2 + warp1.y * 1.7) * 0.36;
    float prominentHead1 = smoothstep(0.16, 0.58, headWave1);
    float waveHeadOffset1 = headWave1 * 0.15;

    float wPos1, wBright1, wSharp1;
    if (p1 < 0.62) {
      float t = p1 / 0.62;
      wPos1 = -2.15 + (1.0 - pow(1.0 - t, 1.75)) * 1.63;
      float emergeEnv = smoothstep(0.01, 0.09, p1);
      float midPeak = exp(-pow((p1 - 0.52) / 0.20, 2.0));
      wBright1 = emergeEnv * mix(midPeak * 0.22, 1.00, prominentHead1);
      wSharp1  = mix(0.18 + 0.28 * midPeak, 0.96, prominentHead1 * emergeEnv);
    } else {
      float t = (p1 - 0.62) / 0.38;
      wPos1 = -0.52 + smoothstep(0.0, 1.0, t) * 0.24;
      wBright1 = (0.25 + 0.72 * prominentHead1) * pow(1.0 - t, 1.65);
      wSharp1  = mix(0.85 * prominentHead1, 0.10, smoothstep(0.0, 0.68, t));
    }

    float rhythm2 = u_time * 0.112 + sin(u_time * 0.26 + 3.1) * 0.048 + 0.68;
    float lobeLag2 = sin(yPersp * 2.1 + 4.6 - sin(uv.y * 4.9 - u_time * 0.18) * 0.7) * 0.068;
    float p2 = fract(rhythm2 - perspLag * 1.08 - lobeLag2);
    float headWave2 = sin(yPersp * 2.15 + 4.75 - warp1.y * 2.0) * 0.65 + sin(yPersp * 4.6 + 2.8 + warp1.x * 1.6) * 0.35;
    float prominentHead2 = smoothstep(0.14, 0.54, headWave2);
    float waveHeadOffset2 = headWave2 * 0.17;

    float wPos2 = -3.15 + pow(p2, 0.85) * 2.07;
    float env2 = smoothstep(0.008, 0.07, p2) * smoothstep(0.98, 0.60, p2);
    float outerPeak2 = exp(-pow((p2 - 0.38) / 0.24, 2.0));
    float wBright2 = env2 * mix(outerPeak2 * 0.20, 1.00, prominentHead2);
    float wSharp2  = mix(0.16 + 0.25 * outerPeak2, 0.96, prominentHead2 * env2);

    float totalCrestCore = 0.0, totalCrestGlow = 0.0, totalFoamLace = 0.0, totalWaveSparkMask = 0.0;
    for (int i = 0; i < 3; i++) {
      float localPos = (i == 0) ? localPos0 : ((i == 1) ? (wPos1 + waveHeadOffset1) : (wPos2 + waveHeadOffset2));
      float wBright  = (i == 0) ? wBright0  : ((i == 1) ? wBright1  : wBright2);
      float wSharp   = (i == 0) ? wSharp0   : ((i == 1) ? wSharp1   : wSharp2);
      float headProm = (i == 0) ? smoothstep(0.25, 0.48, p0) : ((i == 1) ? prominentHead1 : prominentHead2);

      float layerShoreX = (i == 0) ? shoreX : ((i == 1) ? shoreXLayer1 : shoreXLayer2);
      float layerRelX = (uv.x - layerShoreX) / max(0.02, waveSpan);
      float layerNormScale = (i == 0) ? normalScale : mix(normalScale, 1.0, (i == 1) ? 0.35 : 0.60);

      float crinkle = (fineFbm - 0.5) * 0.055 + (streakFbm - 0.5) * 0.034 + sin(yPersp * 18.0 + fineFbm * 5.0) * 0.011;
      float d = (layerRelX - (localPos + crinkle)) * layerNormScale;

      float foamClumps = smoothstep(0.30, 0.66, fineFbm * 0.55 + streakFbm * 0.45);
      float edgeBreakup = mix(foamClumps * 0.55, 1.0, clamp(wSharp * 0.65 + headProm * 0.42, 0.0, 1.0)) * (0.52 + 0.48 * foamClumps);

      float frontW = mix(0.028, 0.009, wSharp);
      float backW  = mix(0.095, 0.038, wSharp);
      float asymD  = (d >= 0.0) ? (d / frontW) : (-d / backW);
      float crestCore = exp(-asymD * asymD) * wBright * edgeBreakup * (0.35 + 0.65 * wSharp);
      crestCore += exp(-pow((d + 0.035 + fineFbm * 0.038) / 0.016, 2.0)) * wBright * foamClumps * 0.58;
      crestCore += exp(-pow((d + 0.078 + streakFbm * 0.045) / 0.022, 2.0)) * wBright * smoothstep(0.42, 0.75, streakFbm) * 0.38;

      float glowW = (d >= 0.0) ? 0.052 : mix(0.26, 0.15, wSharp);
      float crestGlow = exp(-pow(d / glowW, 2.0)) * wBright * (0.48 + 0.52 * cloudFbm) * (0.55 + 0.45 * headProm);

      float trailLen = (i == 0) ? 0.62 : ((i == 1) ? 0.52 : 0.58);
      float trailEnv = smoothstep(0.015, -0.025, d) * exp(d / trailLen);
      float cellularWeb = smoothstep(0.30, 0.72, cloudFbm * 0.45 + fineFbm * 0.55) * (0.35 + 0.85 * streakFbm);
      float darkWaterVoids = smoothstep(0.24, 0.52, fineFbm);
      float foamBody = trailEnv * cellularWeb * darkWaterVoids * (0.35 + 0.65 * wBright) * 0.95;

      float sparkTailEnv = smoothstep(0.012, -0.015, d) * exp(d / 0.15);
      totalWaveSparkMask += (exp(-pow(d / 0.052, 2.0)) * 1.18 + sparkTailEnv * 0.34) * (0.35 + 0.65 * wBright);

      totalCrestCore += crestCore;
      totalCrestGlow += crestGlow;
      totalFoamLace  += foamBody;
    }

    float totalMicroSparks = 0.0;
    if (totalWaveSparkMask > 0.025) {
      vec2 waveDrift = vec2(-u_time * 2.6, yPersp * 2.5);
      float wSpark1 = circularSparkleLayer(gl_FragCoord.xy * 0.14 + waveDrift, 0.78, 4.8, 34.0);
      float wSpark2 = circularSparkleLayer(gl_FragCoord.xy * 0.23 + waveDrift * 1.35 + vec2(23.1, 47.7), 0.83, 6.4, 42.0);
      totalMicroSparks = (wSpark1 * 1.02 + wSpark2 * 0.82) * min(totalWaveSparkMask, 1.35) * (0.42 + 0.58 * fineFbm);
    }

    vec3 foamLaceCol = mix(vec3(0.008, 0.24, 0.62), vec3(0.032, 0.62, 0.98), clamp(fineFbm * 0.75 + streakFbm * 0.45, 0.0, 1.0));
    col += foamLaceCol * clamp(totalFoamLace, 0.0, 1.45) * u_foam;
    col += vec3(0.015, 0.66, 1.00) * clamp(totalCrestGlow, 0.0, 1.45) * 0.74 * u_foam;
    col += vec3(0.85, 0.98, 1.00) * clamp(totalCrestCore, 0.0, 1.35) * 0.96 * u_foam;
    col += vec3(0.70, 0.96, 1.00) * clamp(totalMicroSparks, 0.0, 1.35) * u_spark;
    col = 1.0 - exp(-col * 1.22 * u_glow);

    if (u_gradBlend > 0.001) {
      float xNormInWave = clamp(uv.x / max(0.24, shoreX + 0.08), 0.0, 1.0);
      float gradT = clamp((uv.y + xNormInWave) * 0.5, 0.0, 1.0);
      vec3 gradTint = mix(u_gradColA, u_gradColB, gradT);
      float recLuma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float oceanEnergy = mix(recLuma, max(col.g, col.b * 0.94), 0.72);
      float whiteSpec = pow(clamp(recLuma * 1.08, 0.0, 1.0), 1.55);
      vec3 tintedWave = mix(gradTint * (oceanEnergy * 1.48), vec3(1.0), whiteSpec * 0.68);
      col = mix(col, tintedWave, u_gradBlend);
    }
    if (abs(u_hueShift) > 0.001) col = applyHueRotation(col, u_hueShift);
    if (abs(u_satScale - 1.0) > 0.001 || abs(u_lightScale - 1.0) > 0.001) {
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = max(vec3(0.0), mix(vec3(luma), col, u_satScale));
      col = clamp(col * u_lightScale, 0.0, 1.0);
    }
    // 沙画位于沙滩底层，被海浪、拍岸浪花及退潮湿沙水痕自然覆盖（海浪层级高于沙画）；
    // 夜间触发情绪变色时，严格锁定常规夜间沙画原有的 3 层明暗峰值 (sPeak) 与中心高光锐度 (sWhiteness)，
    // 仅将色相/饱和度映射至对角渐变色板 (u_gradColA -> u_gradColB)，确保粗细、光效尺寸与三层结构 100% 一致
    if (u_hasSandDraw > 0.5) {
      vec4 sd = texture2D(u_sandDrawTex, uv);
      if (sd.a > 0.002) {
        float waveCoverMask = clamp(max(smoothstep(0.06, -0.05, relX), max(wetSandMask * 0.94, totalCrestCore + totalCrestGlow * 0.85 + totalFoamLace)), 0.0, 1.0);
        vec3 sandCol = sd.rgb;
        if (u_gradBlend > 0.001) {
          float xNormInBeach = clamp((uv.x - shoreX) / max(0.18, 0.94 - shoreX), 0.0, 1.0);
          float sandGradT = clamp(uv.y * 0.58 + xNormInBeach * 0.42, 0.0, 1.0);
          vec3 themeHue = mix(u_gradColA, u_gradColB, sandGradT);
          if (abs(u_hueShift) > 0.001) themeHue = applyHueRotation(themeHue, u_hueShift);
          float thLuma = dot(themeHue, vec3(0.2126, 0.7152, 0.0722));
          themeHue = max(vec3(0.01), mix(vec3(thLuma), themeHue, u_satScale));
          // 归一化主题色相包络（不乘 u_lightScale 1.90，避免将外圈暗部底晕拉亮糊成粗管）
          vec3 unitThemeCol = themeHue / max(0.05, max(themeHue.r, max(themeHue.g, themeHue.b)));

          // 提取常规夜间沙画原本的径向三层明暗高度 (sPeak) 与内芯霜白比例 (sWhiteness)
          float sPeak = max(sandCol.r, max(sandCol.g, sandCol.b));
          float sWhiteness = clamp((sandCol.r / max(0.001, sPeak) - 0.12) / 0.66, 0.0, 1.0);
          vec3 tintedSand = mix(unitThemeCol, vec3(0.92, 0.96, 1.00), pow(sWhiteness, 1.45) * 0.66) * sPeak;
          sandCol = mix(sandCol, tintedSand, u_gradBlend);
        }
        col = mix(col, sandCol, sd.a * (1.0 - waveCoverMask));
      }
    }
    gl_FragColor = vec4(col, 1.0);
  }
`;
  var SAND = `precision highp float;
  varying vec2 v_uv;
  uniform vec2 u_res;
  uniform float u_dpr;

  float hash21(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float noise2D(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  // 沙面的高低：细粒、中粒、小起伏叠在一起（p 是 CSS 像素，换屏幕密度颗粒大小不变）
  float sandHeight(vec2 p) {
    return noise2D(p * 2.9) * 0.5
         + noise2D(p * 1.45 + 19.3) * 0.3
         + noise2D(p * 0.5 + vec2(5.2, 8.7)) * 0.2;
  }

  // 稀疏的单颗沙粒：每格至多一颗，位置、大小各不相同
  float speck(vec2 p, float cellPx, float density, float seed, out float rnd) {
    vec2 g = p / cellPx;
    vec2 id = floor(g) + seed;
    vec2 f = fract(g);
    rnd = hash21(id + 17.0);
    vec2 c = 0.26 + 0.48 * vec2(hash21(id + 3.1), hash21(id + 9.7));
    float rad = 0.15 + 0.2 * rnd;
    return step(1.0 - density, hash21(id)) * smoothstep(rad, rad * 0.4, length(f - c));
  }

  void main() {
    vec2 uv = v_uv;
    vec2 px = gl_FragCoord.xy / u_dpr;

    float macroPatch = noise2D(uv * 6.5 + vec2(2.3, 4.1));
    float sandGrain = noise2D(px * 0.84) * 0.6 + noise2D(px * 2.25 + 19.3) * 0.4;
    float sandRelief = noise2D(px * 1.26 + vec2(5.2, 8.7));

    // 薰衣草灰白的沙：靠水一侧略深，往外略浅（跟页面的雾白是一个色温）
    float beachGrad = smoothstep(0.32, 0.92, uv.x);
    vec3 beachColor = mix(vec3(0.862, 0.848, 0.888), vec3(0.925, 0.914, 0.945), beachGrad);

    // 干湿不匀的大斑：有的地方沙还潮着，颜色沉一点
    float damp = noise2D(px * 0.011 + vec2(7.1, 3.3)) * 0.62 + noise2D(px * 0.034 + 11.0) * 0.38;
    beachColor *= 1.0 - 0.026 * smoothstep(0.42, 0.72, damp);

    // 极淡的风纹
    float ripple = sin(px.x * 0.33 + px.y * 0.12 + noise2D(px * 0.021) * 5.5);
    beachColor += ripple * 0.0065 * smoothstep(0.34, 0.9, uv.x);

    // 右下前景、右上角和外侧的颗粒更粗
    float cornerGranuleMask = clamp(
      smoothstep(0.42, 0.95, uv.y) * smoothstep(0.46, 0.86, uv.x) * 1.15 +
      smoothstep(0.38, 0.02, uv.y) * smoothstep(0.56, 0.90, uv.x) * 0.85 +
      smoothstep(0.66, 0.94, uv.x) * (0.45 + 0.55 * macroPatch) * 0.68,
      0.0, 1.0
    );

    // 左上来的光照在沙面的高低上：朝光的一面亮，背光的一面带一点紫灰的影
    float h0 = sandHeight(px);
    float lit = h0 - sandHeight(px + vec2(-0.55, 0.55));
    float reliefAmp = 0.12 + 0.30 * cornerGranuleMask;
    beachColor += vec3(1.0, 0.995, 1.0) * max(lit, 0.0) * reliefAmp
                - vec3(0.86, 0.90, 0.72) * max(-lit, 0.0) * reliefAmp;
    // 一粒一粒的明暗：细到一个屏幕像素
    beachColor += (noise2D(px * 3.3 + 41.7) - 0.5) * 0.022
                + (hash21(floor(gl_FragCoord.xy) + 3.7) - 0.5) * 0.020;

    float pebbleDimple = smoothstep(0.72, 0.86, sandGrain * (1.0 - sandRelief) * 2.4) * 0.062 * cornerGranuleMask;
    beachColor -= vec3(0.18, 0.19, 0.16) * pebbleDimple;

    // 单颗的沙粒：深色矿物粒、石英亮粒，外侧再多几颗大一点的
    float r1; float r2; float r3;
    float darkGrain = speck(px, 2.3, 0.085, 0.0, r1);
    float brightGrain = speck(px + 31.7, 2.0, 0.07, 53.0, r2);
    float coarseGrain = speck(px + 7.9, 4.6, 0.11 * cornerGranuleMask, 97.0, r3);
    beachColor -= vec3(0.15, 0.155, 0.115) * darkGrain * (0.45 + 0.55 * r1);
    beachColor += vec3(0.075, 0.075, 0.07) * brightGrain * (0.5 + 0.5 * r2);
    beachColor = mix(beachColor, mix(vec3(0.70, 0.67, 0.78), vec3(0.985, 0.98, 1.0), step(0.5, r3)), coarseGrain * 0.5);

    gl_FragColor = vec4(clamp(beachColor, 0.0, 1.0), 1.0);
  }
`;

  // sea.js
  var clamp01 = (v) => Math.max(0, Math.min(1, v));
  function smoothstep(a, b, x) {
    const t = clamp01((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  }
  var persp = (y) => 0.18 + 0.97 * Math.pow(clamp01(y), 0.68);
  var MIN_SEA = 0.135;
  var MARGIN = 12;
  var VANISH = 0.535;
  var N = 64;
  var coast = new Float32Array(N);
  var swell = new Float32Array(N);
  var norm = new Float32Array(N);
  var raw = new Float32Array(N);
  var slope = new Float32Array(N);
  function updateCoast() {
    if (!rows.length || !S.h) return;
    const { w, h } = S, vanishX = w * VANISH;
    const edge = (r) => Math.max(w * MIN_SEA, r.x + MARGIN);
    const anchors = [
      [0, vanishX],
      [rows[0].y * 0.45, vanishX * 0.6 + edge(rows[0]) * 0.4],
      ...rows.map((r) => [r.y, edge(r)]),
      [h, Math.min(w * 0.82, rows.at(-1).x + MARGIN + 12)]
    ];
    const tight = 2 * Math.max(19, h * 0.03) ** 2, loose = 2 * Math.max(46, h * 0.072) ** 2;
    for (let i = 0; i < N; i++) {
      const yn = i / (N - 1), y = yn * h;
      let wt = 0, xt = 0, ws = 0, xs = 0;
      for (const [ay, ax] of anchors) {
        const d = (y - ay) ** 2, a = Math.exp(-d / tight), b = Math.exp(-d / loose);
        wt += a;
        xt += ax * a;
        ws += b;
        xs += ax * b;
      }
      const rest = VANISH + 0.08 * Math.pow(yn, 0.7);
      const env = smoothstep(0.015, 0.2, yn);
      const t = Math.max(0.132, Math.min(0.815, rest + ((wt ? xt / wt : vanishX) / w - rest) * 1.1));
      raw[i] = rest * (1 - env) + t * env;
      swell[i] = rest * (1 - env) + Math.max(0.16, Math.min(0.8, (ws ? xs / ws : vanishX) / w)) * env;
    }
    const at = (a, i) => a[Math.max(0, Math.min(N - 1, i))];
    for (let i = 0; i < N; i++) coast[i] = at(raw, i - 2) * 0.08 + at(raw, i - 1) * 0.24 + raw[i] * 0.36 + at(raw, i + 1) * 0.24 + at(raw, i + 2) * 0.08;
    const aspect = w / Math.max(1, h);
    for (let i = 0; i < N; i++) {
      const a = Math.max(0, i - 2), b = Math.min(N - 1, i + 2);
      const s = (coast[b] - coast[a]) / Math.max(5e-3, (b - a) / (N - 1)) * aspect;
      slope[i] = Math.max(0.42, 1 / Math.sqrt(1 + s * s * 0.78));
    }
    for (let i = 0; i < N; i++) norm[i] = at(slope, i - 1) * 0.25 + slope[i] * 0.5 + at(slope, i + 1) * 0.25;
    coastStale = true;
  }
  function coastAt(yn) {
    const pos = clamp01(yn) * (N - 1), i = Math.floor(pos), f = pos - i;
    return coast[i] * (1 - f) + coast[Math.min(N - 1, i + 1)] * f;
  }
  function wavePhase(layer, yn, time) {
    const yp = Math.pow(Math.max(0, yn), 0.58) * 5.6, lag = Math.pow(Math.max(0, yn), 0.62) * 0.34;
    const wrap = (v) => (v % 1 + 1) % 1;
    if (layer === 0) return wrap(time * 0.142 + Math.sin(time * 0.34) * 0.055 - lag - Math.sin(yp * 2.5 + Math.sin(yn * 5.5 - time * 0.22) * 0.7) * 0.052);
    if (layer === 1) return wrap(time * 0.205 + Math.cos(time * 0.48 + 1.4) * 0.062 + 0.35 - lag * 0.9 - Math.sin(yp * 3.2 + 2.4 + Math.cos(yn * 6.4 + time * 0.29) * 0.6) * 0.06);
    return wrap(time * 0.112 + Math.sin(time * 0.26 + 3.1) * 0.048 + 0.68 - lag * 1.08 - Math.sin(yp * 2.1 + 4.6 - Math.sin(yn * 4.9 - time * 0.18) * 0.7) * 0.068);
  }
  function waveOffset(layer, p) {
    if (layer === 0) return p < 0.46 ? -1.65 + (1 - Math.pow(1 - p / 0.46, 2.35)) * 1.81 : 0.16 - smoothstep(0, 0.9, (p - 0.46) / 0.54) * 0.68;
    if (layer === 1) return p < 0.62 ? -2.15 + (1 - Math.pow(1 - p / 0.62, 1.75)) * 1.63 : -0.52 + smoothstep(0, 1, (p - 0.62) / 0.38) * 0.24;
    return -3.15 + Math.pow(p, 0.85) * 2.07;
  }
  var BLUE = [26 / 255, 198 / 255, 1];
  var tone = (r, g, b, colB = BLUE, sat = 0.59, light = 1.9, hue = 0) => ({ colA: [r / 255, g / 255, b / 255], colB, blend: 1, sat, light, hue });
  var TIDES = [
    [["libido"], tone(166, 71, 255)],
    [["favored"], tone(0, 200, 255, [168 / 255, 76 / 255, 1], 0.42, 1.8, 6)],
    [["possess", "monitor"], tone(255, 97, 196, [10 / 255, 220 / 255, 1])],
    [["duty", "curiosity"], tone(255, 136, 0)],
    [["anger"], tone(255, 61, 77)],
    [["grieve", "reflection"], tone(61, 62, 255)]
  ];
  var CALM = { colA: [0, 0.784, 1], colB: [0.102, 0.776, 1], blend: 0, sat: 1, light: 1, hue: 0 };
  var tide = structuredClone(CALM);
  var look = { glow: 1, foam: 1, spark: 1, sea: 1, beach: 1, span: 1 };
  function setLook(o = {}) {
    if (o.hue != null) tide.hue = o.hue;
    if (o.sat != null) tide.sat = o.sat;
    if (o.light != null) tide.light = o.light;
    if (o.glow != null) look.glow = Math.max(0.2, Math.min(3, +o.glow || 1));
    if (o.foam != null) look.foam = Math.max(0, Math.min(3, +o.foam));
    if (o.spark != null) look.spark = Math.max(0, Math.min(3, +o.spark));
    if (o.sea != null) look.sea = Math.max(0.05, Math.min(3, +o.sea));
    if (o.beach != null) look.beach = Math.max(0.05, Math.min(3, +o.beach));
    if (o.span != null) look.span = Math.max(0.3, Math.min(3, +o.span));
  }
  var gl = null;
  var canvas;
  var day;
  var night;
  var bake;
  var coastTex;
  var sandTex;
  var drawTex;
  var coastStale = true;
  var coastBytes = new Uint8Array(N * 4);
  function program(frag) {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, frag]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.bindAttribLocation(p, 0, "a_pos");
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const { name } = gl.getActiveUniform(p, i);
      u[name] = gl.getUniformLocation(p, name);
    }
    return { p, u };
  }
  function texture() {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }
  function initSea(el) {
    canvas = el;
    gl = el.getContext("webgl", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "high-performance" });
    if (!gl) return false;
    try {
      day = program(DAY);
      bake = program(SAND);
    } catch (err) {
      console.warn("潮水的着色器没编过：", err.message);
      gl = null;
      return false;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    coastTex = texture();
    sandTex = texture();
    drawTex = texture();
    return true;
  }
  function resizeSea() {
    canvas.width = Math.round(S.w * S.dpr);
    canvas.height = Math.round(S.h * S.dpr);
    if (!gl || !canvas.width || !canvas.height) return;
    gl.bindTexture(gl.TEXTURE_2D, sandTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, canvas.width, canvas.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sandTex, 0);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(bake.p);
    gl.uniform2f(bake.u.u_res, canvas.width, canvas.height);
    gl.uniform1f(bake.u.u_dpr, S.dpr);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fbo);
  }
  function drawSea(time, sand) {
    if (!gl) return;
    if (S.night && !night) {
      try {
        night = program(NIGHT);
      } catch (err) {
        console.warn("夜潮的着色器没编过：", err.message);
        S.night = false;
      }
    }
    const { p, u } = S.night ? night : day;
    gl.useProgram(p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, coastTex);
    if (coastStale) {
      for (let i = 0; i < N; i++) {
        const v = clamp01(coast[i]) * 255, hi = Math.floor(v);
        coastBytes.set([hi, Math.round((v - hi) * 255), Math.round(clamp01(swell[i]) * 255), Math.round(clamp01(norm[i]) * 255)], i * 4);
      }
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, N, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, coastBytes);
      coastStale = false;
    }
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, sandTex);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, drawTex);
    if (sand && S.sandTexDirty && sand.width && sand.height) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sand);
      S.sandTexDirty = false;
    }
    gl.uniform1i(u.u_coastTex, 0);
    if (u.u_sandTex) gl.uniform1i(u.u_sandTex, 1);
    gl.uniform1i(u.u_sandDrawTex, 2);
    gl.uniform1f(u.u_hasSandDraw, sand ? 1 : 0);
    gl.uniform1f(u.u_time, time);
    gl.uniform2f(u.u_res, canvas.width, canvas.height);
    gl.uniform3fv(u.u_gradColA, tide.colA);
    gl.uniform3fv(u.u_gradColB, tide.colB);
    gl.uniform1f(u.u_gradBlend, tide.blend);
    gl.uniform1f(u.u_satScale, tide.sat);
    gl.uniform1f(u.u_lightScale, tide.light);
    gl.uniform1f(u.u_hueShift, tide.hue * Math.PI / 180);
    if (u.u_glow) gl.uniform1f(u.u_glow, look.glow);
    if (u.u_foam) gl.uniform1f(u.u_foam, look.foam);
    if (u.u_spark) gl.uniform1f(u.u_spark, look.spark);
    if (u.u_sea) gl.uniform1f(u.u_sea, look.sea);
    if (u.u_beach) gl.uniform1f(u.u_beach, look.beach);
    if (u.u_span) gl.uniform1f(u.u_span, look.span);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  // particles.js
  var fx;
  var particles = [];
  var MAX = 1200;
  var density = 1;
  var pSize = 1;
  var pBright = 1;
  var TINTS = [[255, 255, 255, 0.42], [220, 248, 255, 0.24], [255, 248, 230, 0.16], [145, 238, 225, 0.08], [235, 205, 255, 0.05], [255, 232, 185, 0.05]];
  var SPRITES = TINTS.map(([r, g, b]) => {
    const c = document.createElement("canvas");
    c.width = c.height = 32;
    const x = c.getContext("2d"), halo = x.createRadialGradient(16, 16, 0, 16, 16, 16), core = x.createRadialGradient(16, 16, 0, 16, 16, 4.5);
    halo.addColorStop(0, `rgba(${r},${g},${b},.68)`);
    halo.addColorStop(0.32, `rgba(${r},${g},${b},.22)`);
    halo.addColorStop(0.7, `rgba(${r},${g},${b},.04)`);
    halo.addColorStop(1, `rgba(${r},${g},${b},0)`);
    core.addColorStop(0, `rgba(${Math.min(255, r + 100)},${Math.min(255, g + 85)},255,1)`);
    core.addColorStop(0.6, `rgba(${Math.min(255, r + 65)},${Math.min(255, g + 55)},255,.58)`);
    core.addColorStop(1, `rgba(${r},${g},${b},0)`);
    x.fillStyle = halo;
    x.fillRect(0, 0, 32, 32);
    x.fillStyle = core;
    x.fillRect(0, 0, 32, 32);
    return c;
  });
  var rnd = Math.random;
  function born(kind, midLife) {
    const y = Math.pow(rnd(), 0.76), p = persp(y), foam = kind === "foam", stranded = foam && rnd() < 0.45;
    const hero = !foam && rnd() < 0.16, life = foam ? 85 + rnd() * 145 : 100 + rnd() * 170;
    let tint = 0;
    if (foam) tint = rnd() < 0.58 ? 1 : rnd() < 0.82 ? 2 : 0;
    else for (let r = rnd(); tint < TINTS.length - 1 && r >= TINTS[tint][3]; tint++) r -= TINTS[tint][3];
    return {
      kind,
      stranded,
      y,
      tint,
      life,
      age: midLife ? rnd() * life : 0,
      layer: rnd() < 0.42 ? 0 : rnd() < 0.66 ? 1 : 2,
      off: foam ? stranded ? 0.2 - rnd() * 0.62 : -Math.pow(rnd(), 1.8) * 0.135 : 0.08 - Math.pow(rnd(), 0.85) * 2.75,
      vx: foam ? (rnd() - 0.5) * 55e-5 : (rnd() - 0.47) * 9e-4,
      vy: (rnd() - 0.5) * (foam ? 16e-5 : 22e-5) * p,
      r: foam ? (0.34 + rnd() * 0.58) * (0.35 + 0.65 * p) : (hero ? 0.98 + rnd() * 0.82 : 0.42 + rnd() * 0.52) * (0.32 + 0.68 * p),
      blink: foam ? 0.065 + rnd() * 0.12 : 0.045 + rnd() * 0.085,
      phase: rnd() * Math.PI * 2
    };
  }
  function initShore(canvas2, mult = 1) {
    fx = canvas2.getContext("2d");
    density = Math.max(0.2, Math.min(2, +mult || 1));
    particles.length = 0;
    for (let i = 0; i < MAX; i++) particles.push(born(i % 5 < 3 ? "foam" : "star", true));
  }
  function setDensity(v) {
    density = Math.max(0.2, Math.min(2, +v || 1));
  }
  function setParticleLook(o = {}) {
    if (o.size != null) pSize = Math.max(0.2, Math.min(3, +o.size || 1));
    if (o.brightness != null) pBright = Math.max(0, Math.min(3, +o.brightness));
  }
  function drawShore(time, flow = 1) {
    if (!fx || !S.w) return;
    fx.clearRect(0, 0, S.w, S.h);
    fx.globalCompositeOperation = "lighter";
    const count = Math.min(MAX, Math.round(600 * density));
    for (let i = 0; i < count; i++) {
      const p = particles[i];
      if (!p) continue;
      if ((p.age += flow) >= p.life || p.y < 0.01 || p.y > 0.995) {
        particles[i] = born(p.kind, false);
        continue;
      }
      const ps = persp(p.y), yp = Math.pow(p.y, 0.58) * 5.6;
      const scallop = ((1 - Math.abs(Math.sin(yp * 2.5))) * 0.58 + (1 - Math.abs(Math.sin(yp * 6.2 + 1.2))) * 0.42 - 0.52) * 0.056 * ps;
      let rel, fade = 1;
      if (p.stranded) {
        const ph = wavePhase(0, p.y, time);
        rel = p.off -= 18e-5 * flow;
        fade = (ph >= 0.48 ? Math.sin((ph - 0.48) / 0.52 * Math.PI) * 0.95 + 0.25 : (1 - smoothstep(0, 0.35, ph)) * 0.55) * (rel >= waveOffset(0, ph) - 0.04 ? 1 : 0.35);
      } else if (p.kind === "foam") {
        const ph = wavePhase(p.layer, p.y, time);
        p.off += p.vx * flow;
        p.y += p.vy * flow;
        rel = waveOffset(p.layer, ph) + p.off + (p.layer === 1 ? Math.sin(yp * 2.85 + 2.15) * 0.11 : p.layer === 2 ? Math.sin(yp * 2.25 + 4.65) * 0.13 : 0);
        fade = Math.sin(ph * Math.PI) * 0.94;
      } else {
        const speed = [1, 1.38, 0.78][p.layer];
        rel = p.off += (p.vx * speed + Math.sin(wavePhase(p.layer, p.y, time) * Math.PI * 2) * 68e-5 * speed) * flow;
        p.y += p.vy * flow;
      }
      const x = (coastAt(p.y) + scallop + rel * 0.315 * ps) * S.w;
      if (x < 1 || x > S.w - 1) continue;
      const alpha = Math.sin(p.age / p.life * Math.PI) * (0.45 + 0.55 * Math.sin(p.age * p.blink + p.phase)) * fade;
      if (alpha < 0.035) continue;
      const r = Math.max(0.55, p.r * (p.kind === "foam" ? 2.1 : 3.2) * pSize);
      fx.globalAlpha = Math.min(1, alpha * pBright);
      fx.drawImage(SPRITES[p.tint], x - r, p.y * S.h - r, r * 2, r * 2);
    }
    fx.globalAlpha = 1;
    fx.globalCompositeOperation = "source-over";
  }

  // index.js
  var DEFAULTS = {
    hue: 0,
    sat: 1,
    light: 1,
    glow: 1,
    foam: 1,
    spark: 1,
    sea: 1,
    beach: 1,
    span: 1,
    speed: 1,
    shore: 0,
    slant: 0.26,
    curve: 1,
    density: 1,
    size: 1,
    pBright: 1,
    pSpeed: 1
  };
  var num = (v, fb) => isFinite(+v) ? +v : fb;
  var clamp = (v, a, b, fb) => Math.max(a, Math.min(b, num(v, fb)));
  function makeCoast(w, h, cfg) {
    rows.length = 0;
    const n = 16, top = h * 0.16, bottom = h * 0.92, gap = (bottom - top) / (n - 1);
    for (let i = 0; i < n; i++) {
      const y = top + gap * i, yn = y / h;
      const xn = 0.3 + cfg.shore * 0.85 + cfg.slant * yn + cfg.curve * 0.032 * Math.sin(yn * 5.2 + 0.6) + cfg.curve * 0.014 * Math.sin(yn * 11.3 + 2.1);
      rows.push({
        key: "",
        target: 0,
        value: 0,
        y,
        x: w * Math.max(0.08, Math.min(0.82, xn)),
        place() {
        },
        measure() {
        }
      });
    }
    updateCoast();
  }
  function mount(container, opts = {}) {
    if (!container) return null;
    const stage = document.createElement("div");
    stage.className = "bt-stage";
    stage.innerHTML = '<canvas class="bt-sea" aria-hidden="true"></canvas><canvas class="bt-fx" aria-hidden="true"></canvas>';
    container.appendChild(stage);
    const seaCanvas = stage.querySelector(".bt-sea"), fxCanvas = stage.querySelector(".bt-fx");
    S.night = true;
    if (!initSea(seaCanvas)) {
      container.innerHTML = "";
      return { ok: false };
    }
    const state = Object.assign({}, DEFAULTS, opts);
    state.hue = clamp(state.hue, -180, 180, 0);
    state.sat = clamp(state.sat, 0.1, 3, 1);
    state.light = clamp(state.light, 0.1, 3, 1);
    state.glow = clamp(state.glow, 0.2, 3, 1);
    state.foam = clamp(state.foam, 0, 3, 1);
    state.spark = clamp(state.spark, 0, 3, 1);
    state.sea = clamp(state.sea, 0.05, 3, 1);
    state.beach = clamp(state.beach, 0.05, 3, 1);
    state.span = clamp(state.span, 0.3, 3, 1);
    state.speed = clamp(state.speed, 0.2, 3, 1);
    state.shore = clamp(state.shore, -0.3, 0.3, 0);
    state.slant = clamp(state.slant, 0.02, 0.5, 0.26);
    state.curve = clamp(state.curve, 0, 2.5, 1);
    state.density = clamp(state.density, 0.2, 2, 1);
    state.size = clamp(state.size, 0.2, 3, 1);
    state.pBright = clamp(state.pBright, 0, 3, 1);
    state.pSpeed = clamp(state.pSpeed, 0.1, 3, 1);
    initShore(fxCanvas, state.density);
    setParticleLook({ size: state.size, brightness: state.pBright });
    function setFxHue(h) {
      fxCanvas.style.filter = Math.abs(h) > 0.5 ? `hue-rotate(${h}deg)` : "";
    }
    setLook({
      hue: state.hue,
      sat: state.sat,
      light: state.light,
      glow: state.glow,
      foam: state.foam,
      spark: state.spark,
      sea: state.sea,
      beach: state.beach,
      span: state.span
    });
    setFxHue(state.hue);
    let pSpeed = state.pSpeed;
    let running = false, raf = 0, last = 0, time = 0;
    function fit() {
      const r = container.getBoundingClientRect();
      if (r.width < 8 || r.height < 8) return false;
      S.w = r.width;
      S.h = r.height;
      S.dpr = Math.min(window.devicePixelRatio || 1, 1.75);
      S.night = true;
      resizeSea();
      fxCanvas.width = Math.round(S.w * S.dpr);
      fxCanvas.height = Math.round(S.h * S.dpr);
      fxCanvas.getContext("2d").setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
      makeCoast(S.w, S.h, state);
      return true;
    }
    function frame(now) {
      if (!running) {
        raf = 0;
        return;
      }
      raf = requestAnimationFrame(frame);
      if (document.hidden) {
        last = now;
        return;
      }
      const r = container.getBoundingClientRect();
      if (r.width < 8 || r.height < 8) {
        last = now;
        return;
      }
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1e3));
      last = now;
      time += dt * state.speed;
      drawSea(time, null);
      drawShore(time, dt * 60 * pSpeed);
    }
    function start() {
      if (running) return;
      if (!S.w || !S.h) fit();
      running = true;
      last = performance.now();
      if (!raf) raf = requestAnimationFrame(frame);
    }
    function stop() {
      running = false;
      if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    }
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => {
      if (fit() && running) {
        drawSea(time, null);
        drawShore(time, 0);
      }
    }) : null;
    if (ro) ro.observe(container);
    fit();
    if (opts.active !== false) start();
    return {
      ok: true,
      setOptions(o = {}) {
        if (o.hue != null) {
          state.hue = clamp(o.hue, -180, 180, 0);
          setLook({ hue: state.hue });
          setFxHue(state.hue);
        }
        if (o.sat != null) {
          state.sat = clamp(o.sat, 0.1, 3, 1);
          setLook({ sat: state.sat });
        }
        if (o.light != null) {
          state.light = clamp(o.light, 0.1, 3, 1);
          setLook({ light: state.light });
        }
        if (o.glow != null) {
          state.glow = clamp(o.glow, 0.2, 3, 1);
          setLook({ glow: state.glow });
        }
        if (o.foam != null) {
          state.foam = clamp(o.foam, 0, 3, 1);
          setLook({ foam: state.foam });
        }
        if (o.spark != null) {
          state.spark = clamp(o.spark, 0, 3, 1);
          setLook({ spark: state.spark });
        }
        if (o.sea != null) {
          state.sea = clamp(o.sea, 0.05, 3, 1);
          setLook({ sea: state.sea });
        }
        if (o.beach != null) {
          state.beach = clamp(o.beach, 0.05, 3, 1);
          setLook({ beach: state.beach });
        }
        if (o.span != null) {
          state.span = clamp(o.span, 0.3, 3, 1);
          setLook({ span: state.span });
        }
        if (o.speed != null) state.speed = clamp(o.speed, 0.2, 3, 1);
        if (o.pSpeed != null) pSpeed = clamp(o.pSpeed, 0.1, 3, 1);
        if (o.density != null) {
          state.density = clamp(o.density, 0.2, 2, 1);
          setDensity(state.density);
        }
        if (o.size != null) {
          state.size = clamp(o.size, 0.2, 3, 1);
          setParticleLook({ size: state.size });
        }
        if (o.pBright != null) {
          state.pBright = clamp(o.pBright, 0, 3, 1);
          setParticleLook({ brightness: state.pBright });
        }
        let coastDirty = false;
        if (o.shore != null) {
          state.shore = clamp(o.shore, -0.3, 0.3, 0);
          coastDirty = true;
        }
        if (o.slant != null) {
          state.slant = clamp(o.slant, 0.02, 0.5, 0.26);
          coastDirty = true;
        }
        if (o.curve != null) {
          state.curve = clamp(o.curve, 0, 2.5, 1);
          coastDirty = true;
        }
        if (coastDirty && S.w && S.h) {
          makeCoast(S.w, S.h, state);
          if (running) {
            drawSea(time, null);
            drawShore(time, 0);
          }
        }
      },
      setActive(v) {
        v ? start() : stop();
      },
      resize() {
        if (fit()) {
          drawSea(time, null);
          drawShore(time, 0);
        }
      },
      destroy() {
        stop();
        if (ro) ro.disconnect();
        if (stage.parentNode) stage.parentNode.removeChild(stage);
      }
    };
  }
  return __toCommonJS(index_exports);
})();
