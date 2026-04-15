import * as THREE from 'three';

let scene, camera, renderer, planetGroup, planetParticles, ring1, ring2;
let targetZoom = 20, currentZoom = 20;
const ZOOM_STEP = 7, MIN_DIST = 5, MAX_DIST = 45;

let rotationVelocity = { x: 0, y: 0 }; 
const friction = 0.94; 
const targetQuaternion = new THREE.Quaternion();
const currentQuaternion = new THREE.Quaternion();
let lastFingerPos = null;

let lastHandState = 'neutral', lastActionTime = 0;
const cooldownPeriod = 1100;

document.getElementById('start-btn').addEventListener('click', () => {
    const screen = document.getElementById('start-screen');
    screen.style.opacity = '0';
    setTimeout(() => {
        screen.style.display = 'none';
        document.getElementById('loading').style.display = 'block';
    }, 800);
    init3D(); 
    setTimeout(startAISystem, 1000); 
});

function init3D() {
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(75, window.innerWidth/window.innerHeight, 0.1, 1000);
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    document.getElementById('container').appendChild(renderer.domElement);

    const textureLoader = new THREE.TextureLoader();
    const sprite = textureLoader.load('https://threejs.org/examples/textures/sprites/disc.png');

    planetGroup = new THREE.Group();
    scene.add(planetGroup);

    // 星球主体
    const geo = new THREE.BufferGeometry();
    const count = 30000;
    const pos = new Float32Array(count * 3), cols = new Float32Array(count * 3);
    const c1 = new THREE.Color(0xffc0cb), c2 = new THREE.Color(0xa2d2ff); 

    for (let i = 0; i < count; i++) {
        const phi = Math.acos(-1 + (2 * i) / count), theta = Math.sqrt(count * Math.PI) * phi;
        const r = 4;
        pos[i*3] = r * Math.cos(theta) * Math.sin(phi);
        pos[i*3+1] = r * Math.sin(theta) * Math.sin(phi);
        pos[i*3+2] = r * Math.cos(phi);
        const mix = (pos[i*3+1] + 4) / 8;
        const finalC = c1.clone().lerp(c2, mix + (Math.random()-0.5)*0.2);
        cols[i*3] = finalC.r; cols[i*3+1] = finalC.g; cols[i*3+2] = finalC.b;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));

    planetParticles = new THREE.Points(geo, new THREE.PointsMaterial({
        size: 0.025, vertexColors: true, map: sprite, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false
    }));
    planetGroup.add(planetParticles);

    // 星环
    const r1 = createRing(5.4, 0.02, 0.2, 10000, 0.1); 
    const r2 = createRing(6.2, 0.015, 0.1, 6000, 0.15); 
    planetGroup.add(r1, r2);

    targetQuaternion.setFromEuler(new THREE.Euler(Math.PI / 6, -Math.PI / 8, 0));
    currentQuaternion.copy(targetQuaternion);
// 找到 init3D 函数里的这一行：
planetGroup.add(r1, r2);

// 在它下面插入这段【星空背景代码】：
const starCount = 2000;
const starGeo = new THREE.BufferGeometry();
const starPos = new Float32Array(starCount * 3);
for (let i = 0; i < starCount; i++) {
    const r = 400 + Math.random() * 300; // 星星离球体的距离
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPos[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
    starPos[i * 3 + 2] = r * Math.cos(phi);
}
starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
const starMaterial = new THREE.PointsMaterial({
    color: 0xffffff,
    size: 0.5,
    transparent: true,
    opacity: 0.4,
    blending: THREE.AdditiveBlending
});
const stars = new THREE.Points(starGeo, starMaterial);
scene.add(stars); // 将星星加入场景，但不加入 planetGroup，这样星星就不会跟着手势乱转

// 这一行通常就在下面
animate();
    animate();
}

function createRing(r_base, p_size, op, count, thickness) {
    const g = new THREE.BufferGeometry(), p = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
        const a = (i/count)*Math.PI*2, r = r_base + (Math.random()-0.5)*1.0;
        p[i*3] = Math.cos(a)*r; p[i*3+1] = (Math.random()-0.5)*thickness; p[i*3+2] = Math.sin(a)*r;
    }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    return new THREE.Points(g, new THREE.PointsMaterial({ size: p_size, color: 0xffffff, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false }));
}

async function startAISystem() {
    if (typeof window.Hands === 'undefined') { setTimeout(startAISystem, 500); return; }
    const video = document.querySelector('.input_video');
    const hands = new window.Hands({ 
        locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
    });

    hands.setOptions({ maxNumHands: 1, modelComplexity: 0, minDetectionConfidence: 0.5, minTrackingConfidence: 0.5 });
    hands.onResults((res) => {
        if (res.multiHandLandmarks && res.multiHandLandmarks.length > 0) {
            document.getElementById('loading').style.display = 'none';
            const lm = res.multiHandLandmarks[0], now = Date.now();
            const isIndexUp = lm[8].y < lm[6].y, isMiddleDown = lm[12].y > lm[10].y;
            if (isIndexUp && isMiddleDown) {
                const curPos = { x: lm[8].x, y: lm[8].y };
                if (lastFingerPos) {
                    const dx = curPos.x - lastFingerPos.x, dy = curPos.y - lastFingerPos.y;
                    const qX = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), dy * 3);
                    const qY = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), dx * 3);
                    targetQuaternion.premultiply(qX).premultiply(qY);
                    if (Math.abs(dx) > Math.abs(dy) * 1.5) rotationVelocity.x = dx * 10;
                    else { rotationVelocity.x = dx * 3; rotationVelocity.y = dy * 3; }
                }
                lastFingerPos = curPos;
            } else { lastFingerPos = null; }

            const isFist = lm[8].y > lm[6].y && lm[12].y > lm[10].y && lm[16].y > lm[14].y;
            const isOpen = lm[8].y < lm[6].y && lm[12].y < lm[10].y && lm[16].y < lm[14].y;
            const pose = isFist ? 'fist' : (isOpen ? 'open' : 'neutral');
            if (now - lastActionTime > cooldownPeriod) {
                if (lastHandState === 'fist' && pose === 'open') { targetZoom -= ZOOM_STEP; lastActionTime = now; }
                else if (lastHandState === 'open' && pose === 'fist') { targetZoom += ZOOM_STEP; lastActionTime = now; }
            }
            if (pose !== 'neutral') lastHandState = pose;
        }
    });

    try {
        const cam = new window.Camera(video, { onFrame: async () => { await hands.send({ image: video }); }, width: 640, height: 480 });
        cam.start();
    } catch (e) { console.error(e); }
}

function animate() {
    requestAnimationFrame(animate);
    if (Math.abs(rotationVelocity.x) > 0.001 || Math.abs(rotationVelocity.y) > 0.001) {
        const qX = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), rotationVelocity.y * 0.15);
        const qY = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotationVelocity.x * 0.15);
        targetQuaternion.premultiply(qX).premultiply(qY);
        rotationVelocity.x *= friction; rotationVelocity.y *= friction;
    }
    currentQuaternion.slerp(targetQuaternion, 0.1); 
    planetGroup.quaternion.copy(currentQuaternion);
    targetZoom = THREE.MathUtils.clamp(targetZoom, MIN_DIST, MAX_DIST);
    currentZoom += (targetZoom - currentZoom) * 0.1;
    camera.position.z = currentZoom;
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
}