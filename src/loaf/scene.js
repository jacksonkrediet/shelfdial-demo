// The loaf on its stone, lit live. Adapted from visual-lab/web/js/scene.js, desktop settings only.
// Lengths in metres. Browser axes: x right, y up, z toward the camera (Blender's x, z, -y).
// The even surrounding light is prepared in Blender. The sun, its soft shadow and its bounce off the stone are live.
import * as THREE from './three/build/three.module.js';
import { GLTFLoader } from './three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from './three/addons/libs/meshopt_decoder.module.js';
import { oneAtATime } from './loading.js';

const toWeb = (v) => new THREE.Vector3(v[0], v[2], -v[1]);
const rad = THREE.MathUtils.degToRad;
// Lines toward the sun for stone and loaf, lines around the sun's rim, steps along each line, shadow map size.
const EFFORT = { stone: 64, loaf: 28, rim: 8, stoneSteps: 5, loafSteps: 8, map: 1024 };

const SUN = /* glsl */`
varying vec3 vWorld;
uniform highp sampler2D uSolid; uniform vec3 uCentre, uSunX, uSunY, uSunUp, uSunColor, uStoneColor; uniform vec4 uBounce;
uniform vec2 uAlong;                 // where the product starts and ends along the sun's direction, measured from uCentre
uniform float uTan, uSpan, uReach;   // sun disc radius, width of the shadow map, product radius
vec2 vogel( int i, float n, float a ) { float r = sqrt( ( float( i ) + 0.5 ) / n ); float t = float( i ) * 2.399963 + a; return r * vec2( cos( t ), sin( t ) ); }
// The sun is a disc 15 degrees wide. Follow RAYS lines from this point to different parts of the disc and count how many the product blocks.
// uSolid holds, for every line toward the middle of the sun, where the product starts and ends. Softness with distance follows from the geometry.
float softSun( vec3 w ) {
  vec3 q = w - uCentre; float sp = dot( q, uSunUp ); vec2 at = vec2( dot( q, uSunX ), dot( q, uSunY ) );
  #ifdef STONE
    float a = max( 0.0, uAlong.x - sp ), b = uAlong.y - sp;
    if ( b <= 0.0 || length( at ) > uReach + uTan * b ) return 1.0;                       // nothing in this direction
  #endif
  float spin = 6.2831853 * fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ); float lit = 0.0;
  // First try PROBES lines around the disc's rim. If they all agree, this point is fully lit or fully shaded, so stop there.
  for ( int j = 0; j < PROBES + RAYS; j ++ ) {
    if ( j == PROBES ) { if ( lit < 0.5 || lit > float( PROBES ) - 0.5 ) return lit / float( PROBES ); lit = 0.0; }
    float turnBy = spin + 6.2831853 * float( j ) / float( PROBES );
    vec2 o = ( j < PROBES ? vec2( cos( turnBy ), sin( turnBy ) ) : vogel( j - PROBES, float( RAYS ), spin ) ) * uTan; float blocked = 0.0;
    for ( int k = 0; k < STEPS; k ++ ) {
      #ifdef STONE
        float t0 = mix( a, b, float( k ) / float( STEPS ) ), t1 = mix( a, b, float( k + 1 ) / float( STEPS ) );
      #else
        float t0 = 0.0008 * pow( GROW, float( k ) ), t1 = t0 * GROW;                      // fine steps close by, for sharp nearby edges
      #endif
      vec2 p = ( at + o * 0.5 * ( t0 + t1 ) ) / uSpan + 0.5; if ( p.x < 0.0 || p.y < 0.0 || p.x > 1.0 || p.y > 1.0 ) continue;
      vec2 solid = textureLod( uSolid, p, 0.0 ).rg;
      if ( solid.x > -10.0 && max( t0, 0.0005 ) < solid.x - sp && t1 > - solid.y - sp ) { blocked = 1.0; break; }
    }
    lit += 1.0 - blocked;
  }
  return lit / float( RAYS );
}
vec3 gWorldN, gAlbedo, gSurround;
`;

const PRODUCT = /* glsl */`
uniform sampler2D uAO; uniform sampler2D uView;
vec3 surround( vec3 e ) {
  float down = 0.5 - 0.5 * gWorldN.y; vec3 base, seen = vec3( down ); float self = 0.0;
    vec3 a = texture2D( uAO, vMapUv ).rgb; base = e * a * a; vec3 b = texture2D( uView, vMapUv ).rgb; seen = b * b;
    self = clamp( 1.0 - dot( a * a, vec3( 0.3333 ) ) - 0.56 * dot( seen, vec3( 0.3333 ) ), 0.0, 1.0 );
  gSurround = base;
  // live: sunlight bouncing off the stone, weaker on the shaded side because that stone is in shadow
  vec2 h = normalize( uSunUp.xz ); float side = clamp( uBounce.x + uBounce.y * dot( gWorldN.xz, h ), 0.0, 2.0 );
  return base + seen * side * uStoneColor * uSunColor * uSunUp.y + uBounce.z * self * uSunColor * gAlbedo;   // and off the product's own sunlit creases
}`;

const f = (n, d = 6) => n.toFixed(d);
const stoneCode = (s) => /* glsl */`
uniform sampler2D uPatch, uBroad, uFine; uniform float uTurn, uPatchSize;
vec2 fineUv() { return vec2( vWorld.x, - vWorld.z ) / ${f(s.fine.size)} + 0.5; }
vec3 stoneColor() {
  vec2 p = vec2( vWorld.x - ${f(s.broad.center_xy[0])}, - vWorld.z - ${f(s.broad.center_xy[1])} ) / ${f(s.broad.size)} + 0.5;
  float v = ( texture2D( uBroad, p ).r - 0.5 ) * ${f(2 * s.broad.limit)} + ( texture2D( uFine, fineUv() ).r - 0.5 ) * ${f(2 * s.fine.limit * s.fine.color_gain)};
  return uStoneColor * ( 1.0 + v );
}
vec3 stoneNormal() {
  vec2 q = fineUv(); vec2 d = vec2( max( 1.0 / 2048.0, length( fwidth( q ) ) * 0.5 ), 0.0 );
  vec2 g = vec2( texture2D( uFine, q + d.xy ).r - texture2D( uFine, q - d.xy ).r, texture2D( uFine, q + d.yx ).r - texture2D( uFine, q - d.yx ).r ) * ${f(s.fine.limit * s.fine.bump_distance * s.fine.bump_strength / s.fine.size, 9)} / d.x;
  return normalize( vec3( - g.x, 1.0, g.y ) );
}
vec3 surround( vec3 e ) {
  float c = cos( uTurn ), s = sin( uTurn ); vec2 b = vec2( vWorld.x, - vWorld.z ); vec2 p = vec2( c * b.x + s * b.y, - s * b.x + c * b.y );   // the patch turns with the product
  vec2 q = p / uPatchSize + 0.5; vec2 edge = smoothstep( vec2( 0.0 ), vec2( 0.06 ), q ) * smoothstep( vec2( 0.0 ), vec2( 0.06 ), 1.0 - q );
  vec3 a = texture2D( uPatch, q ).rgb; gSurround = e * mix( vec3( 1.0 ), a * a, edge.x * edge.y );
  return gSurround;
}`;

// The page's last step: the same color match as the stills, then a blend into the page color at the edges.
const PAGE = /* glsl */`
uniform vec3 uMatch, uPageColor, uFrame;   // uFrame: canvas width and height, then the width of the blend, in pixels
vec3 onPage( vec3 c ) {
  vec2 d = min( gl_FragCoord.xy, uFrame.xy - gl_FragCoord.xy );
  vec2 e = uFrame.z > 0.0 ? smoothstep( vec2( 0.0 ), vec2( uFrame.z ), d ) : vec2( 1.0 );
  return mix( uPageColor, c, e.x * e.y );
}`;

const nextFrame = () => new Promise(requestAnimationFrame);

// base: the folder with loaf.json. rig: light-rig.json. loaf: loaf.json. ready: resolves when the page can spare the connection.
// ending: an AbortSignal that says the loaf has failed, here or elsewhere.
export async function createScene(canvas, { base, rig, loaf, ready, ending }) {
  const get = oneAtATime((path) => fetch(new URL(path, base), { priority: 'low', signal: ending }), ready);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true });
  // three.js only logs a shader that fails. Here it must stop the loaf.
  let shaderFailed = false;
  renderer.debug.onShaderError = () => { shaderFailed = true; };
  // Decoded pictures are large. They are let go as soon as the graphics chip has its own copy, or on any failure.
  // A picture that arrives after the failure is closed on arrival.
  const pictures = new Set();
  const keep = (picture) => {
    if (ending.aborted) picture.close();
    else pictures.add(picture);
  };
  const closePictures = () => {
    for (const picture of pictures) picture.close();
    pictures.clear();
  };
  ending.addEventListener('abort', closePictures);
  try {
    return await build();
  } catch (error) {
    renderer.dispose();
    renderer.forceContextLoss();
    throw error;
  }

  async function build() {
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 2 ** rig.view.exposure_stops;
    const gl = renderer.getContext(), aniso = renderer.capabilities.getMaxAnisotropy();
    // Pictures are decoded away from the page's main work.
    const texture = async (path, flip, options = {}) => {
      const blob = await get(path);
      const picture = await createImageBitmap(blob, { imageOrientation: flip ? 'flipY' : 'from-image', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      keep(picture);
      return Object.assign(new THREE.Texture(picture), { flipY: false, ...options });
    };
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    let parser;
    loader.register((p) => {
      parser = p;
      return { name: 'pictures' };
    });
    const model = async (path) => {
      const { scene } = await loader.parseAsync(await (await get(path)).arrayBuffer(), '');
      // three.js carries on without a picture that fails to decode. The loaf needs them all.
      const found = await Promise.allSettled(Object.values(parser.sourceCache));
      for (const { value } of found) if (value) keep(value.image);
      if (found.some(({ reason }) => reason)) throw new Error('picture failed');
      return scene;
    };

    const { files } = loaf, red = { format: THREE.RedFormat };
    const mirrored = { wrapS: THREE.MirroredRepeatWrapping, wrapT: THREE.MirroredRepeatWrapping };
    const repeated = { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping };
    const [object, surround, stoneView, contact, broad, fine] = await Promise.all([
      model(files.model), texture(files.surround, false), texture(files.stoneView, false), texture(files.contact, true),
      texture(files.stoneBroad, true, { ...red, ...mirrored }), texture(files.stoneFine, true, { ...red, ...repeated }),
    ]);

    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(15, 16 / 9, 0.05, 40);
    const sun = new THREE.DirectionalLight(0xffffff, 1), sky = new THREE.AmbientLight(0xffffff, 1);
    scene.add(sun, sky);
    const val = (value) => ({ value }), bounce = loaf.bounce_light, { outline } = loaf;
    const centre = new THREE.Vector3(...outline.centre), outer = outline.points.map((p) => new THREE.Vector3(...p));
    const u = {
      uSolid: val(null), uCentre: val(centre), uSunX: val(new THREE.Vector3()), uSunY: val(new THREE.Vector3()), uSunUp: val(new THREE.Vector3(0, 1, 0)), uAlong: val(new THREE.Vector2()),
      uTan: val(Math.tan(rad(rig.light_width_degrees / 2))), uSpan: val(2.04 * outline.reach), uReach: val(outline.reach),
      uSunColor: val(new THREE.Color()), uStoneColor: val(new THREE.Color(...loaf.stone.color)), uBounce: val(new THREE.Vector4(bounce.base, bounce.toward_sun, bounce.own_surface, 0)),
      uTurn: val(0), uPatchSize: val(loaf.contact_patch_metres), uAO: val(surround), uView: val(stoneView), uPatch: val(contact), uBroad: val(broad), uFine: val(fine),
      uMatch: val(new THREE.Vector3(1, 1, 1)), uPageColor: val(new THREE.Vector3(...loaf.page.color_srgb).divideScalar(255)), uFrame: val(new THREE.Vector3(1, 1, 0)),
    };

    // Adds the live sun, the prepared surrounding light and the page's color match to three.js's own material.
    function patch(mat, kind, code, defines) {
      mat.dithering = true;
      mat.defines = { ...mat.defines, [kind]: '', PROBES: EFFORT.rim, ...defines };
      mat.onBeforeCompile = (s) => {
        const add = (stage, find, code) => {
          if (!s[stage].includes(find)) throw new Error('three.js shader changed: ' + find);
          s[stage] = s[stage].replace(find, find + '\n' + code);
        };
        Object.assign(s.uniforms, u);
        add('vertexShader', '#include <common>', 'varying vec3 vWorld;');
        add('vertexShader', '#include <fog_vertex>', 'vWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
        let lights = THREE.ShaderChunk.lights_fragment_begin;
        for (const [find, code] of [
          ['getDirectionalLightInfo( directionalLight, directLight );', 'directLight.color *= sunVisible;'],
          ['vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );', 'irradiance = surround( irradiance );'],
        ]) {
          if (!lights.includes(find)) throw new Error('three.js light code changed');
          lights = lights.replace(find, find + '\n' + code);
        }
        add('fragmentShader', '#include <normalmap_pars_fragment>', SUN + code + PAGE);
        if (kind === 'STONE') {
          add('fragmentShader', '#include <map_fragment>', 'diffuseColor.rgb = stoneColor();');
          add('fragmentShader', '#include <normal_fragment_maps>', 'normal = normalize( ( viewMatrix * vec4( stoneNormal(), 0.0 ) ).xyz );');
        }
        // Even light also reflects off the surface, which a plain AmbientLight leaves out.
        add('fragmentShader', '#include <lights_fragment_maps>', '#if defined( RE_IndirectSpecular )\nradiance += gSurround * RECIPROCAL_PI;\n#endif');
        add('fragmentShader', '#include <colorspace_fragment>', 'gl_FragColor.rgb = min( gl_FragColor.rgb * uMatch, 1.0 );');
        add('fragmentShader', '#include <dithering_fragment>', 'gl_FragColor.rgb = onPage( gl_FragColor.rgb );');
        s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_begin>', `
          vec3 worldN = normalize( ( vec4( normal, 0.0 ) * viewMatrix ).xyz );
          float sunVisible = dot( worldN, uSunUp ) > 0.0 ? softSun( vWorld ) : 0.0;
          gWorldN = worldN; gAlbedo = diffuseColor.rgb;\n` + lights);
      };
      mat.customProgramCacheKey = () => kind;
      return mat;
    }

    const turner = new THREE.Group();
    turner.add(object);
    scene.add(turner);
    let item;
    object.traverse((o) => { if (o.isMesh) item ??= o; });
    const maps = ['map', 'normalMap', 'roughnessMap', 'specularIntensityMap'].map((k) => item.material[k]).filter(Boolean);
    item.material.side = THREE.FrontSide;
    patch(item.material, 'PRODUCT', PRODUCT, { RAYS: EFFORT.loaf, STEPS: EFFORT.loafSteps, GROW: (0.167 / 0.0008) ** (1 / EFFORT.loafSteps) });
    const stoneMaterial = new THREE.MeshPhysicalMaterial({ roughness: rig.surface.roughness, specularIntensity: rig.surface.specular_level * 2, metalness: 0 });
    patch(stoneMaterial, 'STONE', stoneCode(loaf.stone), { RAYS: EFFORT.stone, STEPS: EFFORT.stoneSteps });
    scene.add(new THREE.Mesh(new THREE.PlaneGeometry(30, 30).rotateX(-Math.PI / 2), stoneMaterial));

    // The shadow map: where the loaf starts and ends along the sun's direction. Keeping the largest of (height, minus height) gives both in one pass.
    const solidMap = new THREE.WebGLRenderTarget(EFFORT.map, EFFORT.map, { type: THREE.HalfFloatType, format: THREE.RGFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, generateMipmaps: false });
    u.uSolid.value = solidMap.texture;
    const solidMat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, depthTest: false, depthWrite: false, transparent: true,
      blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      uniforms: { uCentre: u.uCentre, uSunUp: u.uSunUp },
      vertexShader: 'varying vec3 p; uniform vec3 uCentre; void main(){ vec4 w = modelMatrix * vec4( position, 1.0 ); p = w.xyz - uCentre; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: 'varying vec3 p; uniform vec3 uSunUp; void main(){ float h = dot( p, uSunUp ); gl_FragColor = vec4( h, - h, 0.0, 1.0 ); }',
    });
    const casterScene = new THREE.Scene(), caster = new THREE.Mesh(item.geometry, solidMat);
    caster.matrixAutoUpdate = false;
    caster.frustumCulled = false;
    casterScene.add(caster);
    const r = 1.02 * outline.reach, shadowCam = new THREE.OrthographicCamera(-r, r, r, -r, 0, 4 * outline.reach), v = new THREE.Vector3();
    let shadowIsOld = true;

    function drawShadowMap() {
      const dir = u.uSunUp.value;
      let lo = 9, hi = -9;
      for (const p of outer) {
        const d = v.copy(p).applyEuler(turner.rotation).dot(dir);
        lo = Math.min(lo, d);
        hi = Math.max(hi, d);
      }
      u.uAlong.value.set(lo, hi);
      shadowCam.position.copy(centre).addScaledVector(dir, shadowCam.far / 2);
      shadowCam.up.set(0, 1, 0);
      shadowCam.lookAt(centre);
      shadowCam.updateMatrixWorld();
      u.uSunX.value.setFromMatrixColumn(shadowCam.matrixWorld, 0);
      u.uSunY.value.setFromMatrixColumn(shadowCam.matrixWorld, 1);
      turner.updateMatrixWorld(true);
      caster.matrix.copy(item.matrixWorld);
      caster.matrixWorld.copy(item.matrixWorld);
      renderer.setRenderTarget(solidMap);
      gl.clearBufferfv(gl.COLOR, 0, [-100, -100, 0, 1]);
      renderer.autoClear = false;
      renderer.render(casterScene, shadowCam);
      renderer.autoClear = true;
      renderer.setRenderTarget(null);
      shadowIsOld = false;
    }

    { // The camera never moves.
      const { framing } = loaf, { camera: lens } = rig;
      const distance = framing.width * lens.lens_mm / lens.sensor_width_mm, e = rad(lens.height_degrees);
      const aim = toWeb([framing.aim_x, 0, framing.aim_height]);
      camera.position.set(aim.x, aim.y + distance * Math.sin(e), aim.z + distance * Math.cos(e));
      camera.lookAt(aim);
    }

    function setLight(light) {   // from lightAt() in light.js
      const az = rad(light.direction), el = rad(light.height);
      const dir = toWeb([Math.sin(az) * Math.cos(el), -Math.cos(az) * Math.cos(el), Math.sin(el)]);
      sun.position.copy(dir);
      sun.color.setRGB(...light.color);
      sun.intensity = light.sun;
      sky.intensity = light.surround * Math.PI;
      u.uSunUp.value.copy(dir);
      u.uSunColor.value.setRGB(...light.color).multiplyScalar(light.sun);
      u.uMatch.value.set(...light.match);
      shadowIsOld = true;
    }
    function setTurn(degrees) {
      u.uTurn.value = turner.rotation.y = rad(degrees);
      shadowIsOld = true;
    }
    function resize(width, height) {   // in real pixels
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.fov = 2 * THREE.MathUtils.radToDeg(Math.atan(rig.camera.sensor_width_mm / 2 / rig.camera.lens_mm / camera.aspect));
      camera.updateProjectionMatrix();
      u.uFrame.value.set(width, height, loaf.page.edge_blend * width);
    }
    function draw() {
      if (shadowIsOld) drawShadowMap();
      renderer.render(scene, camera);
      if (shaderFailed) throw new Error('shader failed');
    }

    // Get the graphics chip ready a piece at a time, so the page never stalls.
    async function prepare() {
      for (const t of new Set([surround, stoneView, contact, broad, fine, ...maps])) {
        t.anisotropy = aniso;
        t.needsUpdate = true;
        await nextFrame();
        renderer.initTexture(t);
      }
      closePictures();
      renderer.setRenderTarget(solidMap);
      const shadowReady = renderer.compileAsync(casterScene, shadowCam);
      renderer.setRenderTarget(null);
      await Promise.all([shadowReady, renderer.compileAsync(scene, camera)]);
      await nextFrame();
    }
    // The first drawing is slow. Wait for the graphics chip without holding up the page.
    async function firstDraw() {
      draw();
      const done = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      while (!gl.isContextLost() && gl.clientWaitSync(done, 0, 0) === gl.TIMEOUT_EXPIRED) await nextFrame();
      gl.deleteSync(done);
      renderer.setRenderTarget(solidMap);
      const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      renderer.setRenderTarget(null);
      if (!complete || gl.getError() !== gl.NO_ERROR) throw new Error('graphics setup failed');
    }
    const pixel = new Uint8Array(4);
    // Milliseconds of drawing work for one frame, waiting for the graphics chip.
    function timeFrames(count) {
      const start = performance.now();
      for (let i = 0; i < count; i++) {
        shadowIsOld = true;
        draw();
      }
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      return (performance.now() - start) / count;
    }
    function dispose() {
      closePictures();
      solidMap.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    }
    return { setLight, setTurn, resize, draw, prepare, firstDraw, timeFrames, dispose, uniforms: u };
  }
}
