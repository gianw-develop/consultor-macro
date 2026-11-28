import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

const COLORS = { green: "#42d7a1", red: "#fa6978", neutral: "#81aabc", mixed: "#e8b957" };
// Families: 0 Inflación, 1 Crecimiento, 2 Bonos y Fed, 3 Sectores, 4 Precio, 5 Amplitud, 6 Sentimiento, 7 (reserva)
const VISUAL = { body: "mixed", veins: ["red", "mixed", "red", "red", "red", "green", "neutral", "neutral"] };
const state = { channel: 0 };
const canvas = document.getElementById("brain"), stage = document.getElementById("brainstage"), status = document.getElementById("bstatus");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");

async function loadSurface() {
  const res = await fetch("brain-surface.wasm"); if (!res.ok) throw new Error("model");
  let buf = await res.arrayBuffer(); let head = new Uint8Array(buf, 0, 2);
  if (head[0] === 0x1f && head[1] === 0x8b) {
    const ds = new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"));
    buf = await new Response(ds).arrayBuffer();
  }
  return buf;
}

async function start() {
  try {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.08;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, .01, 50); camera.position.set(5.1, .8, 2.1);
    const group = new THREE.Group(); group.scale.set(1.05, 1.04, 1.3); scene.add(group);
    scene.add(new THREE.HemisphereLight(0xc5e6e2, 0x00101a, .85));
    const key = new THREE.DirectionalLight(0xc8e8e6, 2.2); key.position.set(2, 5, 4); scene.add(key);
    const rim = new THREE.DirectionalLight(0x1faee9, 3); rim.position.set(-4, 1, -3); scene.add(rim);
    const controls = new OrbitControls(camera, canvas);
    controls.enablePan = false; controls.enableDamping = true; controls.minDistance = 4.5; controls.maxDistance = 10; controls.autoRotateSpeed = .35;
    const composer = new EffectComposer(renderer); composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(800, 500), .72, .62, .64)); composer.addPass(new OutputPass());
    const resize = () => { const w = stage.clientWidth, h = stage.clientHeight; renderer.setSize(w, h, false); composer.setSize(w, h); camera.aspect = w / h; camera.zoom = Math.min(1, camera.aspect / 1.65); camera.updateProjectionMatrix(); };
    new ResizeObserver(resize).observe(stage); resize();

    const [data, network] = await Promise.all([loadSurface(), fetch("brain-paths.json").then(r => r.json())]);
    const dv = new DataView(data);
    if (new TextDecoder().decode(new Uint8Array(data, 0, 4)) !== "ANB1") throw new Error("format");
    const nv = dv.getUint32(4, true), ni = dv.getUint32(8, true);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(data, 16, nv * 3), 3));
    geometry.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(data, 16 + nv * 12, nv * 3), 3));
    geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(data, 16 + nv * 24, ni), 1));
    const surface = new THREE.MeshPhysicalMaterial({ roughness: .78, metalness: .16, clearcoat: .05, emissiveIntensity: .5 });
    group.add(new THREE.Mesh(geometry, surface));
    const fresnel = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { color: { value: new THREE.Color(0x268dc4) } },
      vertexShader: `varying vec3 vN; varying vec3 vEye; varying vec3 vPos; void main(){vec4 p=modelViewMatrix*vec4(position,1.);vN=normalize(normalMatrix*normal);vEye=normalize(-p.xyz);vPos=position;gl_Position=projectionMatrix*p;}`,
      fragmentShader: `uniform vec3 color; varying vec3 vN; varying vec3 vEye; varying vec3 vPos; void main(){float edge=pow(1.-abs(dot(normalize(vN),normalize(vEye))),2.6);float vein=pow(abs(sin(vPos.x*39.+sin(vPos.y*21.)*2.+sin(vPos.z*27.))),45.);float fine=pow(abs(sin(vPos.y*51.+sin(vPos.z*36.)*2.+sin(vPos.x*31.))),60.);gl_FragColor=vec4(color*(edge*2.4+vein*.23+fine*.13),edge*.82+vein*.2+fine*.12);}`,
    });
    group.add(new THREE.Mesh(geometry, fresnel));
    const veinColor = i => COLORS[VISUAL.veins[i] ?? "neutral"];
    const tubes = new Map(), flow = [];
    const pGeo = new THREE.SphereGeometry(.016, 8, 8), pMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, 1.65, 1.8), toneMapped: false });
    network.paths.forEach((path, i) => {
      const family = path.channel < 0 ? -1 : i % 5 === 0 ? 3 + (Math.floor(i / 5) % 5) : path.channel;
      const curve = new THREE.CatmullRomCurve3(path.points.map(p => new THREE.Vector3(...p)));
      const list = tubes.get(family) ?? []; list.push(new THREE.TubeGeometry(curve, path.major ? 70 : 40, path.major ? .0055 : .0022, 4, false)); tubes.set(family, list);
      if (path.major && i % 3 === 0) { const dot = new THREE.Mesh(pGeo, pMat); group.add(dot); flow.push({ curve, dot, channel: family, offset: i * .173 }); }
    });
    const vessels = [];
    for (const [ch, pieces] of tubes) {
      const geo = mergeGeometries(pieces); if (!geo) continue;
      const material = new THREE.MeshBasicMaterial({ color: ch < 0 ? 0x52727b : veinColor(ch), transparent: true, opacity: ch < 0 ? .24 : .8, toneMapped: false });
      vessels.push({ material, ch }); group.add(new THREE.Mesh(geo, material));
    }
    network.nodes.forEach((p, i) => {
      const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(veinColor(i)).multiplyScalar(1.45), toneMapped: false });
      const node = new THREE.Mesh(new THREE.SphereGeometry(.045, 16, 16), m); node.position.set(...p); group.add(node);
      const halo = new THREE.Mesh(new THREE.SphereGeometry(.08, 16, 16), new THREE.MeshBasicMaterial({ color: veinColor(i), transparent: true, opacity: .15, depthWrite: false, blending: THREE.AdditiveBlending }));
      halo.position.copy(node.position); group.add(halo);
    });
    const body = COLORS[VISUAL.body];
    surface.color.set(body).multiplyScalar(.13); surface.emissive.set(body).multiplyScalar(.08);
    fresnel.uniforms.color.value.set(body).multiplyScalar(.72); rim.color.set(body);
    const paint = () => vessels.forEach(v => { v.material.opacity = v.ch < 0 ? .22 : v.ch === state.channel ? 1 : .55; });
    paint();
    let last = performance.now(), time = 0, frame = 0;
    function render(now) {
      frame = 0; const motion = !reduced.matches;
      const dt = Math.max(0, Math.min((now - last) / 1000, .1)); last = now; if (motion) time += dt;
      flow.forEach(p => { p.dot.visible = p.channel === state.channel; p.dot.position.copy(p.curve.getPointAt((time * .075 + p.offset) % 1)); });
      controls.autoRotate = motion; controls.update(dt); composer.render();
      if (motion) frame = requestAnimationFrame(render);
    }
    controls.addEventListener("change", () => { if (!frame) frame = requestAnimationFrame(render); });
    document.querySelectorAll("#famlist .fb").forEach(b => b.addEventListener("click", () => {
      state.channel = +b.dataset.ch; paint();
      document.querySelectorAll("#famlist .fb").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
      if (!frame) frame = requestAnimationFrame(render);
    }));
    document.querySelector('#famlist .fb[data-ch="0"]').setAttribute("aria-pressed", "true");
    status.hidden = true; frame = requestAnimationFrame(render);
  } catch (e) { status.textContent = "No se pudo cargar el cerebro 3D en este dispositivo."; console.error(e); }
}
start();
