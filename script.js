/**
 * PUENTE INTELIGENTE - SIMULADOR Y VISUALIZADOR 3D
 * Core Application Logic, Three.js Graphics, and Simulations
 */

// Application State
const state = {
    dayMode: true,          // true: Day, false: Night
    lightingMode: 'auto',   // 'auto' or 'manual'
    lightsOn: false,        // Current state of street lights
    seismicActive: false,   // Earthquake simulation state
    seismicMag: 4.5,        // Richter Magnitude
    seismicFreq: 5.0,       // Frequency of seismic waves (Hz)
    muteAlarm: false,       // Alarm audio enable
    activeVehicle: null,    // Reference to vehicle currently on bridge
    currentWeight: 0.0,     // Weight in tons on scale
    gateState: 'open',      // 'open' or 'closed' or 'closing' or 'opening'
    gateStateReturn: 'open',// Gate state for returning traffic
    bridgeCollapsed: false, // Bridge collapse state
    cameraView: 'iso',      // Preset camera view
    time: 0,                // Animation clock tick
    bridgeLength: 56,       // Physical length in meters (scaled to 56m)
    bridgeWidth: 2.4,       // Physical width in meters (scaled to 2.40m)
    scaleX: -10,            // Position of weigh scale on X axis
    gateX: -5,              // Position of gate on X axis
};

// DOM Elements
const elTime = document.getElementById('header-time');
const elValLoad = document.getElementById('val-load');
const elBarLoad = document.getElementById('bar-load');
const elValDeflection = document.getElementById('val-deflection');
const elBarDeflection = document.getElementById('bar-deflection');
const elValStress = document.getElementById('val-stress');
const elBarStress = document.getElementById('bar-stress');
const elValSafety = document.getElementById('val-safety');
const elBarSafety = document.getElementById('bar-safety');
const elLcdWeight = document.getElementById('lcd-weight');
const elGateBadge = document.getElementById('gate-badge');
const elGateIcon = document.getElementById('gate-icon');
const elGateText = document.getElementById('gate-text');
const elSeismicMagVal = document.getElementById('seismic-mag-val');
const elSeismicFreqVal = document.getElementById('seismic-freq-val');
const elBtnEarthquake = document.getElementById('btn-earthquake');
const elBtnFarosToggle = document.getElementById('btn-faros-toggle');
const elBtnDayNight = document.getElementById('btn-daynight');
const elAlarmBanner = document.getElementById('alarm-banner');
const elAlarmBannerMsg = document.getElementById('alarm-banner-message');
const elUploadModal = document.getElementById('upload-modal');
const elFilesList = document.getElementById('files-list');
const elBtnApplyModel = document.getElementById('btn-apply-model');

// Audio Context (Synthesized Sounds via Web Audio API)
let audioCtx = null;
let alarmOsc = null;
let alarmGain = null;
let alarmInterval = null;
let seismicSirenInterval = null;
let seismicOsc1 = null;
let seismicOsc2 = null;
let seismicGain = null;

// Three.js Globals
let scene, camera, renderer, controls;
let defaultBridgeGroup, customModelGroup, activeBridgeGroup;
let skyMesh, waterMesh, sunLight, ambientLight;
let gatePivot, gatePivotReturn; // To animate gate opening/closing
let streetlightLights = []; // To store spotlights on bridge
let vehicles = []; // Active vehicles in scene
let roadY = 1.0; // Level of the road surface
let pylonCables = []; // To shake/vibrate them during earthquake

// Minecraft Beacons and Smart Signs Globals
let beaconBeams = [];
let beaconLights = [];
let beacons = [];
let smartSignTexture, smartSignCanvas, smartSignCtx;
let smartSignGroup, billboardSignGroup;

// Charts Globals
let chartCanvas, chartCtx;

// Custom Model Files
let uploadedObjFile = null;
let uploadedTextures = {};

// Initialize Web Audio API
function initAudio() {
    if (audioCtx) return;
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    
    // Safety check: AudioContext suspended by browser policy
    if (audioCtx.state === 'suspended') {
        audioCtx.resume();
    }
}

// ----------------------------------------------------
// SOUND GENERATORS (Web Audio API Synthesizers)
// ----------------------------------------------------

// Overweight Alarm Beep
function startOverweightAlarm() {
    if (state.muteAlarm || !audioCtx) return;
    if (alarmInterval) return;

    alarmInterval = setInterval(() => {
        if (!audioCtx) return;
        
        // Oscillator for high beep
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        
        osc.type = 'sine';
        osc.frequency.setValueAtTime(880, audioCtx.currentTime); // A5 note
        
        gain.gain.setValueAtTime(0.15, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.25);
        
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        
        osc.start();
        osc.stop(audioCtx.currentTime + 0.3);
    }, 350);
}

function stopOverweightAlarm() {
    if (alarmInterval) {
        clearInterval(alarmInterval);
        alarmInterval = null;
    }
}

// Seismic Deep Alarm Siren (WOB-WOB sound)
function startSeismicAlarm() {
    if (state.muteAlarm || !audioCtx) return;
    if (seismicSirenInterval) return;

    seismicOsc1 = audioCtx.createOscillator();
    seismicOsc2 = audioCtx.createOscillator();
    seismicGain = audioCtx.createGain();

    seismicOsc1.type = 'sawtooth';
    seismicOsc1.frequency.setValueAtTime(90, audioCtx.currentTime); // Low bass

    seismicOsc2.type = 'sine';
    seismicOsc2.frequency.setValueAtTime(120, audioCtx.currentTime);

    seismicGain.gain.setValueAtTime(0.08, audioCtx.currentTime);

    seismicOsc1.connect(seismicGain);
    seismicOsc2.connect(seismicGain);
    seismicGain.connect(audioCtx.destination);

    seismicOsc1.start();
    seismicOsc2.start();

    // Pulse LFO effect manually to make it "wobble"
    let t = 0;
    seismicSirenInterval = setInterval(() => {
        if (!audioCtx || !seismicOsc1 || !seismicOsc2) return;
        t += 0.15;
        const speed = state.seismicFreq * 0.8;
        const modFreq = 90 + Math.sin(t * speed) * 30;
        const modFreq2 = 120 + Math.cos(t * speed) * 40;
        
        seismicOsc1.frequency.setValueAtTime(modFreq, audioCtx.currentTime);
        seismicOsc2.frequency.setValueAtTime(modFreq2, audioCtx.currentTime);
        
        // Modulate volume
        const vol = 0.05 + Math.sin(t * speed) * 0.03;
        seismicGain.gain.setValueAtTime(vol, audioCtx.currentTime);
    }, 50);
}

function stopSeismicAlarm() {
    if (seismicSirenInterval) {
        clearInterval(seismicSirenInterval);
        seismicSirenInterval = null;
    }
    if (seismicOsc1) {
        try { seismicOsc1.stop(); } catch(e){}
        seismicOsc1 = null;
    }
    if (seismicOsc2) {
        try { seismicOsc2.stop(); } catch(e){}
        seismicOsc2 = null;
    }
    if (seismicGain) {
        seismicGain.disconnect();
        seismicGain = null;
    }
}

// ----------------------------------------------------
// UI INTERACTION & TIMERS
// ----------------------------------------------------

// Digital clock in header
setInterval(() => {
    const d = new Date();
    elTime.innerText = d.toTimeString().split(' ')[0];
}, 1000);

// Initialize App audio context on first user click anywhere on the page (autoplay policy bypass)
window.addEventListener('click', () => {
    initAudio();
}, { once: true });

// Sound toggle checkbox
document.getElementById('alarm-sound-toggle').addEventListener('change', (e) => {
    state.muteAlarm = !e.target.checked;
    if (state.muteAlarm) {
        stopOverweightAlarm();
        stopSeismicAlarm();
    } else {
        if (state.seismicActive) startSeismicAlarm();
        if (state.currentWeight > 70) startOverweightAlarm();
    }
});

// Camera controls
document.querySelectorAll('.btn-camera').forEach(btn => {
    btn.addEventListener('click', (e) => {
        document.querySelectorAll('.btn-camera').forEach(b => b.classList.remove('active'));
        const activeBtn = e.currentTarget;
        activeBtn.classList.add('active');
        setCameraView(activeBtn.dataset.view);
    });
});

// Day/Night switch
elBtnDayNight.addEventListener('click', () => {
    state.dayMode = !state.dayMode;
    updateDayNightVisuals();
});

// Smart Lighting switches
document.getElementById('lighting-mode-group').addEventListener('click', (e) => {
    if (!e.target.classList.contains('btn-toggle')) return;
    
    document.querySelectorAll('#lighting-mode-group .btn-toggle').forEach(b => b.classList.remove('active'));
    e.target.classList.add('active');
    
    state.lightingMode = e.target.dataset.value;
    
    if (state.lightingMode === 'auto') {
        elBtnFarosToggle.classList.add('disabled');
        updateLightingState();
    } else {
        elBtnFarosToggle.classList.remove('disabled');
    }
});

elBtnFarosToggle.addEventListener('click', () => {
    if (state.lightingMode === 'auto') return;
    state.lightsOn = !state.lightsOn;
    updateLightingState();
});

// Seismic inputs
const elSeismicMag = document.getElementById('seismic-magnitude');
elSeismicMag.addEventListener('input', (e) => {
    state.seismicMag = parseFloat(e.target.value);
    elSeismicMagVal.innerText = state.seismicMag.toFixed(1);
    if (state.seismicActive && state.muteAlarm === false) {
        // adjust frequency pitch slightly
        stopSeismicAlarm();
        startSeismicAlarm();
    }
});

const elSeismicFreq = document.getElementById('seismic-frequency');
elSeismicFreq.addEventListener('input', (e) => {
    state.seismicFreq = parseFloat(e.target.value);
    elSeismicFreqVal.innerText = state.seismicFreq.toFixed(1) + ' Hz';
});

elBtnEarthquake.addEventListener('click', () => {
    state.seismicActive = !state.seismicActive;
    if (state.seismicActive) {
        elBtnEarthquake.classList.add('active-seismic');
        elBtnEarthquake.innerHTML = '<i class="fa-solid fa-stop"></i> Detener Sismo';
        elAlarmBanner.classList.add('show');
        elAlarmBannerMsg.innerText = `¡ALERTA SÍSMICA! TERREMOTO M${state.seismicMag.toFixed(1)} EN CURSO`;
        startSeismicAlarm();
    } else {
        elBtnEarthquake.classList.remove('active-seismic');
        elBtnEarthquake.innerHTML = '<i class="fa-solid fa-burst"></i> Iniciar Terremoto';
        
        // Hide alarm banner only if weight scale isn't also alarm
        if (state.currentWeight <= 70) {
            elAlarmBanner.classList.remove('show');
        } else {
            elAlarmBannerMsg.innerText = `¡ALERTA! SOBREPESO DETECTADO EN BÁSCULA`;
        }
        stopSeismicAlarm();
    }
});

// Vehicle Spawn Click
document.querySelectorAll('.btn-vehicle').forEach(btn => {
    btn.addEventListener('click', (e) => {
        const type = e.currentTarget.dataset.vehicle;
        spawnVehicle(type);
    });
});

// Upload Modal Handlers
document.getElementById('btn-upload-trigger').addEventListener('click', () => {
    elUploadModal.classList.add('show');
});

document.getElementById('btn-upload-close').addEventListener('click', () => {
    elUploadModal.classList.remove('show');
});

// Close modal on escape
window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') elUploadModal.classList.remove('show');
});

// Drag and drop setup
const dropZone = document.getElementById('drop-zone');
const fileInputObj = document.getElementById('file-input-obj');
const fileInputTextures = document.getElementById('file-input-textures');

dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.classList.add('hover');
});

dropZone.addEventListener('dragleave', () => {
    dropZone.classList.remove('hover');
});

dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('hover');
    handleUploadedFiles(e.dataTransfer.files);
});

fileInputObj.addEventListener('change', (e) => {
    handleUploadedFiles(e.target.files);
});

fileInputTextures.addEventListener('change', (e) => {
    handleUploadedFiles(e.target.files);
});

function handleUploadedFiles(files) {
    for (let file of files) {
        if (file.name.endsWith('.obj')) {
            uploadedObjFile = file;
        } else if (file.type.startsWith('image/')) {
            uploadedTextures[file.name] = URL.createObjectURL(file);
        }
    }
    updateFilesListDisplay();
}

function updateFilesListDisplay() {
    elFilesList.innerHTML = '';
    
    if (!uploadedObjFile && Object.keys(uploadedTextures).length === 0) {
        elFilesList.innerHTML = '<div class="file-item empty">Ningún archivo cargado aún. Se está mostrando el puente por defecto.</div>';
        elBtnApplyModel.disabled = true;
        return;
    }

    if (uploadedObjFile) {
        addFileItemUI(uploadedObjFile.name, 'obj', () => {
            uploadedObjFile = null;
            updateFilesListDisplay();
        });
        elBtnApplyModel.disabled = false;
    }

    for (let name in uploadedTextures) {
        addFileItemUI(name, 'img', () => {
            delete uploadedTextures[name];
            updateFilesListDisplay();
        });
    }
}

function addFileItemUI(name, type, removeCallback) {
    const div = document.createElement('div');
    div.className = 'file-item';
    div.innerHTML = `
        <span class="file-name"><i class="fa-solid ${type === 'obj' ? 'fa-cube text-cyan' : 'fa-image text-green'}"></i> ${name}</span>
        <span class="file-remove"><i class="fa-solid fa-trash"></i></span>
    `;
    div.querySelector('.file-remove').addEventListener('click', removeCallback);
    elFilesList.appendChild(div);
}

document.getElementById('btn-restore-default').addEventListener('click', () => {
    uploadedObjFile = null;
    uploadedTextures = {};
    updateFilesListDisplay();
    restoreDefaultBridge();
    elUploadModal.classList.remove('show');
});

elBtnApplyModel.addEventListener('click', () => {
    if (!uploadedObjFile) return;
    loadCustomObjModel();
    elUploadModal.classList.remove('show');
});


// ----------------------------------------------------
// 3D GRAPHICS (Three.js Setup & Generation)
// ----------------------------------------------------

function initThree() {
    const container = document.getElementById('canvas-container');
    
    // Scene
    scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x0f172a, 0.007);
    
    // Camera
    camera = new THREE.PerspectiveCamera(45, container.clientWidth / container.clientHeight, 0.1, 1000);
    
    // Renderer
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    container.appendChild(renderer.domElement);
    
    // Controls
    controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.maxPolarAngle = Math.PI / 2 - 0.02; // Don't go below ground
    controls.minDistance = 15;
    controls.maxDistance = 180;
    
    // Lights
    ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
    scene.add(ambientLight);
    
    sunLight = new THREE.DirectionalLight(0xfffbf0, 1.2);
    sunLight.position.set(40, 60, 20);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = 2048;
    sunLight.shadow.mapSize.height = 2048;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.camera.near = 0.5;
    sunLight.shadow.camera.far = 250;
    const d = 80;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    scene.add(sunLight);

    // Environment & Base Scene elements (Water and skybox/background)
    createEnvironment();

    // Groups
    defaultBridgeGroup = new THREE.Group();
    customModelGroup = new THREE.Group();
    scene.add(defaultBridgeGroup);
    scene.add(customModelGroup);
    
    activeBridgeGroup = defaultBridgeGroup;

    // Create Default Bridge
    createDefaultBridge();
    
    // Create Smart Sign
    smartSignGroup = createSmartSign();
    scene.add(smartSignGroup);
    
    // Create Billboard Sign
    billboardSignGroup = createBillboardSign();
    scene.add(billboardSignGroup);
    
    // Create Minecraft Beacons dynamically based on length & width
    const bx = state.bridgeLength / 2;
    const bz = state.bridgeWidth / 2 + 1.2;
    createMinecraftBeacon(-bx, -bz);
    createMinecraftBeacon(-bx, bz);
    createMinecraftBeacon(bx, bz);
    createMinecraftBeacon(bx, -bz);

    // Load custom OBJ model by default
    loadDefaultObjModel();
    
    // Set initial Camera position
    setCameraView('iso');
    
    // Event listener resize
    window.addEventListener('resize', onWindowResize);
}

function createEnvironment() {
    // Large Water Plane
    const waterGeo = new THREE.PlaneGeometry(1000, 1000, 32, 32);
    const waterMat = new THREE.MeshStandardMaterial({
        color: 0x0a2240,
        roughness: 0.15,
        metalness: 0.8,
        transparent: true,
        opacity: 0.85
    });
    waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.rotation.x = -Math.PI / 2;
    waterMesh.position.y = -12; // Water is below bridge
    waterMesh.receiveShadow = true;
    scene.add(waterMesh);

    // River banks / distant terrain
    const shoreGeo = new THREE.BoxGeometry(1000, 12, 120);
    const shoreMat = new THREE.MeshStandardMaterial({ color: 0x0c1322, roughness: 0.9, metalness: 0.1 });
    
    // Shore West
    const shoreW = new THREE.Mesh(shoreGeo, shoreMat);
    shoreW.position.set(-110, -6, 0);
    shoreW.receiveShadow = true;
    scene.add(shoreW);
    
    // Shore East
    const shoreE = new THREE.Mesh(shoreGeo, shoreMat);
    shoreE.position.set(110, -6, 0);
    shoreE.receiveShadow = true;
    scene.add(shoreE);
}

// ----------------------------------------------------
// DEFAULT PROCEDURAL BRIDGE GENERATION
// ----------------------------------------------------

function createDefaultBridge() {
    // Clear previous default bridge children
    while (defaultBridgeGroup.children.length > 0) {
        defaultBridgeGroup.remove(defaultBridgeGroup.children[0]);
    }
    pylonCables = [];
    streetlightLights = [];

    // 1. Asphalt Road Deck
    const deckGeo = new THREE.BoxGeometry(state.bridgeLength, 1.6, state.bridgeWidth);
    const deckMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85, metalness: 0.1 });
    const deck = new THREE.Mesh(deckGeo, deckMat);
    deck.position.y = roadY - 0.8;
    deck.receiveShadow = true;
    deck.castShadow = true;
    defaultBridgeGroup.add(deck);

    // 2. Concrete side barriers (Sidewalk/guardrails)
    const barrierGeo = new THREE.BoxGeometry(state.bridgeLength, 0.6, 0.4);
    const barrierMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.7, metalness: 0.2 });
    
    const barrierNorth = new THREE.Mesh(barrierGeo, barrierMat);
    barrierNorth.position.set(0, roadY + 0.2, state.bridgeWidth/2 - 0.2);
    barrierNorth.castShadow = true;
    barrierNorth.receiveShadow = true;
    defaultBridgeGroup.add(barrierNorth);

    const barrierSouth = new THREE.Mesh(barrierGeo, barrierMat);
    barrierSouth.position.set(0, roadY + 0.2, -state.bridgeWidth/2 + 0.2);
    barrierSouth.castShadow = true;
    barrierSouth.receiveShadow = true;
    defaultBridgeGroup.add(barrierSouth);

    // 3. Lane mark stripes (White lines)
    const lineGeo = new THREE.BoxGeometry(3, 0.02, 0.1);
    const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    for (let x = -state.bridgeLength/2 + 4; x < state.bridgeLength/2; x += 10) {
        // Skip scale area line
        if (x > state.scaleX - 5 && x < -state.scaleX + 5) continue;
        const line = new THREE.Mesh(lineGeo, lineMat);
        line.position.set(x, roadY + 0.01, 0);
        defaultBridgeGroup.add(line);
    }

    // 4. Weigh Scale Plate Graphic (Double scale plate for both directions)
    const scalePlateGeo = new THREE.BoxGeometry(6, 0.05, state.bridgeWidth - 0.4);
    const scalePlateMat = new THREE.MeshStandardMaterial({ 
        color: 0x334155, 
        roughness: 0.5, 
        metalness: 0.7,
        emissive: 0x00f0ff,
        emissiveIntensity: 0.05
    });
    
    // Scale 1 (Ida, Left side)
    const scalePlate1 = new THREE.Mesh(scalePlateGeo, scalePlateMat);
    scalePlate1.position.set(state.scaleX, roadY + 0.02, 0);
    scalePlate1.receiveShadow = true;
    defaultBridgeGroup.add(scalePlate1);

    // Scale 2 (Vuelta, Right side)
    const scalePlate2 = new THREE.Mesh(scalePlateGeo, scalePlateMat);
    scalePlate2.position.set(-state.scaleX, roadY + 0.02, 0);
    scalePlate2.receiveShadow = true;
    defaultBridgeGroup.add(scalePlate2);
    
    // Scale borders (yellow stripes)
    const borderGeo = new THREE.BoxGeometry(6.2, 0.06, 0.1);
    const borderMat = new THREE.MeshBasicMaterial({ color: 0xeab308 }); // bright yellow
    
    // Scale 1 borders
    const border1N = new THREE.Mesh(borderGeo, borderMat);
    border1N.position.set(state.scaleX, roadY + 0.03, state.bridgeWidth/2 - 0.2);
    defaultBridgeGroup.add(border1N);
    const border1S = new THREE.Mesh(borderGeo, borderMat);
    border1S.position.set(state.scaleX, roadY + 0.03, -state.bridgeWidth/2 + 0.2);
    defaultBridgeGroup.add(border1S);

    // Scale 2 borders
    const border2N = new THREE.Mesh(borderGeo, borderMat);
    border2N.position.set(-state.scaleX, roadY + 0.03, state.bridgeWidth/2 - 0.2);
    defaultBridgeGroup.add(border2N);
    const border2S = new THREE.Mesh(borderGeo, borderMat);
    border2S.position.set(-state.scaleX, roadY + 0.03, -state.bridgeWidth/2 + 0.2);
    defaultBridgeGroup.add(border2S);

    // 5. Toll Barriers (Gates) for two-way traffic
    const postGeo = new THREE.CylinderGeometry(0.15, 0.2, 1.8, 12);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.8, roughness: 0.3 });
    
    // Gate 1 (Ida, Left side, blocking Z > 0 lane)
    const post1 = new THREE.Mesh(postGeo, postMat);
    post1.position.set(state.gateX, roadY + 0.9, state.bridgeWidth/2 - 0.2);
    post1.castShadow = true;
    defaultBridgeGroup.add(post1);

    gatePivot = new THREE.Group();
    gatePivot.position.set(state.gateX, roadY + 1.5, state.bridgeWidth/2 - 0.2);
    defaultBridgeGroup.add(gatePivot);

    const armGeo = new THREE.BoxGeometry(state.bridgeWidth/2 + 0.2, 0.08, 0.12);
    const armMat = new THREE.MeshStandardMaterial({ color: 0xef4444, metalness: 0.2, roughness: 0.5 });
    const arm1 = new THREE.Mesh(armGeo, armMat);
    arm1.position.set(0, 0, -(state.bridgeWidth/2 + 0.2)/2);
    gatePivot.add(arm1);

    // Gate 2 (Vuelta, Right side, blocking Z < 0 lane)
    const post2 = new THREE.Mesh(postGeo, postMat);
    post2.position.set(-state.gateX, roadY + 0.9, -state.bridgeWidth/2 + 0.2);
    post2.castShadow = true;
    defaultBridgeGroup.add(post2);

    gatePivotReturn = new THREE.Group();
    gatePivotReturn.position.set(-state.gateX, roadY + 1.5, -state.bridgeWidth/2 + 0.2);
    defaultBridgeGroup.add(gatePivotReturn);

    const arm2 = new THREE.Mesh(armGeo, armMat);
    arm2.position.set(0, 0, (state.bridgeWidth/2 + 0.2)/2);
    gatePivotReturn.add(arm2);
    
    // Stripes for gate arms
    const stripeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const stripeGeo = new THREE.BoxGeometry(0.4, 0.09, 0.13);
    for (let offset = 0.5; offset < state.bridgeWidth/2; offset += 0.8) {
        // Gate 1 stripes
        const stripe1 = new THREE.Mesh(stripeGeo, stripeMat);
        stripe1.position.set(0, 0, -offset);
        gatePivot.add(stripe1);
        
        // Gate 2 stripes
        const stripe2 = new THREE.Mesh(stripeGeo, stripeMat);
        stripe2.position.set(0, 0, offset);
        gatePivotReturn.add(stripe2);
    }
    
    // 6. Cable-Stayed Pylons & Steel Suspension Cables (Truss height is 5 meters)
    const trussHeight = 5.0;
    const pylonGeo = new THREE.BoxGeometry(1.2, trussHeight + 2, 1.2);
    const pylonMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.7, metalness: 0.1 });
    const cableMat = new THREE.LineBasicMaterial({ color: 0x94a3b8 });
    
    const pylonPositions = [-state.bridgeLength * 0.3, state.bridgeLength * 0.3];
    pylonPositions.forEach(px => {
        // Pillar
        const pylon = new THREE.Mesh(pylonGeo, pylonMat);
        pylon.position.set(px, roadY + trussHeight/2, 0);
        pylon.castShadow = true;
        pylon.receiveShadow = true;
        defaultBridgeGroup.add(pylon);

        // Cross bar
        const crossGeo = new THREE.BoxGeometry(1.3, 0.5, state.bridgeWidth + 0.4);
        const cross = new THREE.Mesh(crossGeo, pylonMat);
        cross.position.set(px, roadY + trussHeight - 0.5, 0);
        cross.castShadow = true;
        defaultBridgeGroup.add(cross);

        // Cables from top of pylon
        const topPoint = new THREE.Vector3(px, roadY + trussHeight - 0.2, 0);
        const anchorOffsets = [-12, -6, 6, 12];
        anchorOffsets.forEach(ox => {
            const deckX = px + ox;
            if (Math.abs(deckX) > state.bridgeLength / 2) return;

            [state.bridgeWidth/2 - 0.2, -state.bridgeWidth/2 + 0.2].forEach(sideZ => {
                const points = [
                    topPoint,
                    new THREE.Vector3(deckX, roadY, sideZ)
                ];
                const cableGeo = new THREE.BufferGeometry().setFromPoints(points);
                const line = new THREE.Line(cableGeo, cableMat);
                defaultBridgeGroup.add(line);
                pylonCables.push(line);
            });
        });
    });

    // 7. Streetlights (Faros Inteligentes)
    const lightPositions = [-20, -5, 10, 25];
    const poleGeo = new THREE.CylinderGeometry(0.06, 0.1, 4, 8);
    const armGeo2 = new THREE.CylinderGeometry(0.04, 0.04, 1.2, 8);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.8, roughness: 0.2 });
    const bulbGeo = new THREE.SphereGeometry(0.15, 16, 16);
    
    lightPositions.forEach(lx => {
        // Place on North side
        const pole = new THREE.Mesh(poleGeo, poleMat);
        pole.position.set(lx, roadY + 2, state.bridgeWidth/2 - 0.2);
        pole.castShadow = true;
        defaultBridgeGroup.add(pole);
        
        const arm = new THREE.Mesh(armGeo2, poleMat);
        arm.rotation.x = Math.PI / 2;
        arm.position.set(lx, roadY + 4, state.bridgeWidth/2 - 0.7);
        defaultBridgeGroup.add(arm);

        // Bulb mesh
        const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
        const bulb = new THREE.Mesh(bulbGeo, bulbMat);
        bulb.position.set(lx, roadY + 4, state.bridgeWidth/2 - 1.2);
        defaultBridgeGroup.add(bulb);

        // Spotlight
        const spot = new THREE.SpotLight(0xfff0d0, 0, 18, Math.PI / 4, 0.5, 1);
        spot.position.set(lx, roadY + 3.9, state.bridgeWidth/2 - 1.2);
        
        const target = new THREE.Object3D();
        target.position.set(lx, roadY, state.bridgeWidth/2 - 1.2);
        defaultBridgeGroup.add(target);
        spot.target = target;
        spot.castShadow = true;
        spot.shadow.mapSize.width = 512;
        spot.shadow.mapSize.height = 512;
        
        defaultBridgeGroup.add(spot);
        
        // Track references for controls
        streetlightLights.push({
            light: spot,
            bulb: bulb,
            origIntensity: 2.5
        });
    });

    // Place warning signs
    createTrafficSign(-22, roadY, state.bridgeWidth/2 - 0.2);
}

function createTrafficSign(x, y, z) {
    const signGroup = new THREE.Group();
    signGroup.position.set(x, y, z);
    
    // Pole
    const postGeo = new THREE.CylinderGeometry(0.04, 0.06, 2, 8);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x64748b });
    const post = new THREE.Mesh(postGeo, postMat);
    post.position.y = 1.0;
    post.castShadow = true;
    signGroup.add(post);
    
    // Plate
    const plateGeo = new THREE.BoxGeometry(1.0, 1.0, 0.05);
    const plateMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 });
    const plate = new THREE.Mesh(plateGeo, plateMat);
    plate.position.y = 2.0;
    plate.rotation.y = -Math.PI / 2;
    plate.castShadow = true;
    signGroup.add(plate);

    // Red ring inside plate
    const ringGeo = new THREE.RingGeometry(0.3, 0.4, 32);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.set(-0.03, 2.0, 0);
    ring.rotation.y = -Math.PI / 2;
    signGroup.add(ring);

    defaultBridgeGroup.add(signGroup);
}

function createTextSign(text, width, height, backgroundColor, textColor) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    
    // Background
    ctx.fillStyle = backgroundColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    
    // Border
    ctx.strokeStyle = textColor;
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);
    
    // Text
    ctx.fillStyle = textColor;
    ctx.font = 'bold 36px "Share Tech Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, canvas.width / 2, canvas.height / 2);
    
    const texture = new THREE.CanvasTexture(canvas);
    const geometry = new THREE.PlaneGeometry(width, height);
    const material = new THREE.MeshBasicMaterial({
        map: texture,
        side: THREE.DoubleSide,
        transparent: true
    });
    
    return new THREE.Mesh(geometry, material);
}

function createBillboardSign() {
    const billboard = new THREE.Group();
    
    // Sign plate
    const signMesh = createTextSign("BÁSCULA DE PESAJE", 5, 1.8, "#eab308", "#000000"); // Yellow background, black text
    signMesh.position.set(0, 3.0, 0);
    signMesh.rotation.y = Math.PI / 2; // face incoming vehicles
    billboard.add(signMesh);
    
    // Pole
    const poleGeo = new THREE.CylinderGeometry(0.08, 0.08, 4, 8);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.5 });
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.set(0, 1.2, 0);
    billboard.add(pole);
    
    const bz = state.bridgeWidth / 2 + 1.2;
    billboard.position.set(-14, roadY, -bz - 1.0);
    return billboard;
}

function createSmartSign() {
    smartSignCanvas = document.createElement('canvas');
    smartSignCanvas.width = 512;
    smartSignCanvas.height = 256;
    smartSignCtx = smartSignCanvas.getContext('2d');
    
    smartSignTexture = new THREE.CanvasTexture(smartSignCanvas);
    const geometry = new THREE.PlaneGeometry(5, 3.0);
    const material = new THREE.MeshBasicMaterial({
        map: smartSignTexture,
        side: THREE.DoubleSide
    });
    
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(0, 3.0, 0);
    mesh.rotation.y = Math.PI / 2; // face incoming vehicles
    
    // Add a pole for the sign
    const poleGeo = new THREE.CylinderGeometry(0.1, 0.1, 4, 8);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.8 });
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.set(0, 1.2, 0);
    
    const group = new THREE.Group();
    group.add(mesh);
    group.add(pole);
    
    const bz = state.bridgeWidth / 2 + 1.2;
    group.position.set(-22, roadY, -bz - 1.0);
    
    return group;
}

function updateSmartSign() {
    if (!smartSignCtx || !smartSignTexture) return;
    
    const ctx = smartSignCtx;
    const w = smartSignCanvas.width;
    const h = smartSignCanvas.height;
    
    // Dark slate background
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, w, h);
    
    // Neon border
    ctx.strokeStyle = '#f59e0b'; // Amber neon
    ctx.lineWidth = 12;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    
    // Heading
    ctx.fillStyle = '#f59e0b';
    ctx.font = 'bold 32px "Share Tech Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('TANGUCHE: 50 km', w / 2, 50);
    
    // Date
    const now = new Date();
    const dateStr = now.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' });
    ctx.fillStyle = '#10b981'; // Emerald green
    ctx.font = 'bold 28px "Share Tech Mono", monospace';
    ctx.fillText(dateStr, w / 2, 110);
    
    // Time
    const timeStr = now.toTimeString().split(' ')[0];
    ctx.fillStyle = '#00f0ff'; // Cyan neon
    ctx.font = 'bold 50px "Share Tech Mono", monospace';
    ctx.fillText(timeStr, w / 2, 185);
    
    // Footer status alert
    ctx.fillStyle = '#ef4444';
    ctx.font = 'bold 20px "Share Tech Mono", monospace';
    if (state.bridgeCollapsed) {
        ctx.fillText('¡PUENTE COLAPSADO!', w / 2, 235);
    } else if (state.seismicActive) {
        ctx.fillText('¡ALERTA SÍSMICA EN CURSO!', w / 2, 235);
    } else if (state.currentWeight > 70) {
        ctx.fillText('¡BÁSCULA: SOBREPESO!', w / 2, 235);
    } else {
        ctx.fillStyle = '#94a3b8';
        ctx.fillText('TRÁNSITO REGULADO', w / 2, 235);
    }
    
    smartSignTexture.needsUpdate = true;
}

function createMinecraftBeacon(x, z) {
    const beaconGroup = new THREE.Group();
    beaconGroup.position.set(x, roadY, z);
    
    // 1. Base (3x3 blocks, let's make it look like Minecraft iron blocks)
    const baseGeo = new THREE.BoxGeometry(1.5, 0.5, 1.5);
    const baseMat = new THREE.MeshStandardMaterial({
        color: 0xdddddd,
        roughness: 0.2,
        metalness: 0.8
    });
    const base = new THREE.Mesh(baseGeo, baseMat);
    base.position.y = -0.25;
    base.castShadow = true;
    base.receiveShadow = true;
    beaconGroup.add(base);
    
    // 2. Beacon Block Outer (Glass box)
    const glassGeo = new THREE.BoxGeometry(0.6, 0.6, 0.6);
    const glassMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.4,
        roughness: 0.1,
        metalness: 0.9
    });
    const glass = new THREE.Mesh(glassGeo, glassMat);
    glass.position.y = 0.3;
    beaconGroup.add(glass);
    
    // Beacon Block Core (cyan core)
    const coreGeo = new THREE.BoxGeometry(0.3, 0.3, 0.3);
    const coreMat = new THREE.MeshBasicMaterial({
        color: 0x00f0ff,
        transparent: true,
        opacity: 0.9
    });
    const core = new THREE.Mesh(coreGeo, coreMat);
    core.position.y = 0.3;
    beaconGroup.add(core);
    
    // 3. Beacon Beam (Vertical shooting cylinder)
    const beamGeo = new THREE.CylinderGeometry(0.2, 0.2, 300, 16, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
        color: 0x00f0ff,
        transparent: true,
        opacity: 0.6,
        side: THREE.DoubleSide
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.y = 150 + 0.6; // center of 300 units cylinder
    beam.visible = false; // starts off
    beaconGroup.add(beam);
    beaconBeams.push(beam);
    
    // 4. Powerful Point Light to illuminate the map
    const light = new THREE.PointLight(0x00ffff, 0, 80, 0.5); // Starts OFF
    light.position.set(0, 2, 0);
    light.castShadow = true;
    light.shadow.bias = -0.002;
    beaconGroup.add(light);
    beaconLights.push(light);
    
    scene.add(beaconGroup);
    beacons.push(beaconGroup);
}

function updateInfrastructureY() {
    const bx = state.bridgeLength / 2;
    const bz = state.bridgeWidth / 2 + 1.2;
    
    if (smartSignGroup) {
        smartSignGroup.position.set(-22, roadY, -bz - 1.0);
    }
    if (billboardSignGroup) {
        billboardSignGroup.position.set(-14, roadY, -bz - 1.0);
    }
    
    if (beacons.length === 4) {
        beacons[0].position.set(-bx, roadY, -bz);
        beacons[1].position.set(-bx, roadY, bz);
        beacons[2].position.set(bx, roadY, bz);
        beacons[3].position.set(bx, roadY, -bz);
    }
}

// ----------------------------------------------------
// CUSTOM OBJ LOADER SYSTEM
// ----------------------------------------------------

function loadCustomObjModel() {
    if (!uploadedObjFile) return;

    // Show loading indicator in console / overlay
    const reader = new FileReader();
    reader.onload = function (e) {
        try {
            const contents = e.target.result;
            const objLoader = new THREE.OBJLoader();
            const loadedObject = objLoader.parse(contents);

            // Clear previous custom model
            while(customModelGroup.children.length > 0){
                customModelGroup.remove(customModelGroup.children[0]);
            }

            // Textures mapping
            const textureLoader = new THREE.TextureLoader();
            
            // Adjust materials
            loadedObject.traverse((child) => {
                if (child.isMesh) {
                    let hasAppliedTexture = false;
                    
                    // Match textures based on filename keywords or count
                    const texNames = Object.keys(uploadedTextures);
                    if (texNames.length > 0) {
                        // Apply first texture that matches the mesh name, or simply the first loaded texture
                        let bestTex = texNames[0];
                        for (let tname of texNames) {
                            if (child.name && tname.toLowerCase().includes(child.name.toLowerCase())) {
                                bestTex = tname;
                                break;
                            }
                        }
                        
                        const texture = textureLoader.load(uploadedTextures[bestTex]);
                        child.material = new THREE.MeshStandardMaterial({
                            map: texture,
                            roughness: 0.7,
                            metalness: 0.2
                        });
                        hasAppliedTexture = true;
                    }

                    if (!hasAppliedTexture) {
                        // Fallback sleek futuristic material
                        child.material = new THREE.MeshStandardMaterial({
                            color: 0x64748b,
                            roughness: 0.5,
                            metalness: 0.6
                        });
                    }

                    child.castShadow = true;
                    child.receiveShadow = true;
                }
            });

            // Reset collapse state
            state.bridgeCollapsed = false;
            customModelGroup.position.set(0, 0, 0);
            customModelGroup.rotation.set(0, 0, 0);
            customModelGroup.userData.deformed = false;

            // Scale and center the model to match our bridge scale (typically 56 units span, 5 units height, 2.4 units width)
            const box = new THREE.Box3().setFromObject(loadedObject);
            const size = box.getSize(new THREE.Vector3());
            const center = box.getCenter(new THREE.Vector3());

            const scaleFactorX = 56 / size.x;
            const scaleFactorY = 5 / size.y;
            const scaleFactorZ = 2.4 / size.z;
            loadedObject.scale.set(scaleFactorX, scaleFactorY, scaleFactorZ);
            
            // Center the model in scene coordinates
            loadedObject.position.x = -center.x * scaleFactorX;
            loadedObject.position.y = -box.min.y * scaleFactorY - 1.0; // Place bottom slightly below road level
            loadedObject.position.z = -center.z * scaleFactorZ;

            // Update roadY dynamically based on Minecraft model deck blocks (typically at Y=12.0)
            roadY = 12.0 * scaleFactorY - 1.0;
            updateInfrastructureY();

            customModelGroup.add(loadedObject);
            
            // Switch active display to custom model
            defaultBridgeGroup.visible = false;
            customModelGroup.visible = true;
            activeBridgeGroup = customModelGroup;

            // Re-configure specifications indicators
            document.getElementById('spec-length').innerText = "56 m";
            document.getElementById('spec-width').innerText = "2.4 m";

        } catch (error) {
            alert("Error al parsear el modelo .OBJ: " + error.message);
            restoreDefaultBridge();
        }
    };
    reader.readAsText(uploadedObjFile);
}

function loadDefaultObjModel() {
    const mtlLoader = new THREE.MTLLoader();
    mtlLoader.setPath('./');
    mtlLoader.load('Puente_Diseo.mtl', function (materials) {
        materials.preload();
        
        const objLoader = new THREE.OBJLoader();
        objLoader.setMaterials(materials);
        objLoader.setPath('./');
        objLoader.load('Puente Diseño.obj', function (loadedObject) {
            // Clear previous custom model
            while(customModelGroup.children.length > 0){
                customModelGroup.remove(customModelGroup.children[0]);
            }

            // Adjust materials and shadows
            loadedObject.traverse((child) => {
                if (child.isMesh) {
                    child.castShadow = true;
                    child.receiveShadow = true;
                    
                    if (child.material) {
                        const mats = Array.isArray(child.material) ? child.material : [child.material];
                        mats.forEach(m => {
                            m.roughness = 0.7;
                            m.metalness = 0.1;
                        });
                    }
                }
            });

            // Reset collapse state
            state.bridgeCollapsed = false;
            customModelGroup.position.set(0, 0, 0);
            customModelGroup.rotation.set(0, 0, 0);
            customModelGroup.userData.deformed = false;

            // Scale and center the model to match our bridge scale (typically 56 units span, 5 units height, 2.4 units width)
            const box = new THREE.Box3().setFromObject(loadedObject);
            const size = box.getSize(new THREE.Vector3());
            const center = box.getCenter(new THREE.Vector3());

            const scaleFactorX = 56 / size.x;
            const scaleFactorY = 5 / size.y;
            const scaleFactorZ = 2.4 / size.z;
            loadedObject.scale.set(scaleFactorX, scaleFactorY, scaleFactorZ);
            
            // Center the model in scene coordinates
            loadedObject.position.x = -center.x * scaleFactorX;
            loadedObject.position.y = -box.min.y * scaleFactorY - 1.0; // Place bottom slightly below road level
            loadedObject.position.z = -center.z * scaleFactorZ;

            // Update roadY dynamically based on Minecraft model deck blocks (typically at Y=12.0)
            roadY = 12.0 * scaleFactorY - 1.0;
            updateInfrastructureY();

            customModelGroup.add(loadedObject);
            
            // Switch active display to custom model
            defaultBridgeGroup.visible = false;
            customModelGroup.visible = true;
            activeBridgeGroup = customModelGroup;

            // Re-configure specifications indicators
            document.getElementById('spec-length').innerText = "56 m";
            document.getElementById('spec-width').innerText = "2.4 m";

        }, undefined, function (error) {
            console.warn("No se pudo cargar el archivo OBJ por defecto (posible restricción CORS o archivo faltante):", error);
        });
    }, undefined, function (error) {
        console.warn("No se pudo cargar el archivo MTL por defecto:", error);
    });
}

function restoreDefaultBridge() {
    // Reset collapse state
    state.bridgeCollapsed = false;
    
    // Reset positions and rotations of groups
    defaultBridgeGroup.position.set(0, 0, 0);
    defaultBridgeGroup.rotation.set(0, 0, 0);
    if (defaultBridgeGroup.userData) defaultBridgeGroup.userData.deformed = false;
    
    customModelGroup.position.set(0, 0, 0);
    customModelGroup.rotation.set(0, 0, 0);
    if (customModelGroup.userData) customModelGroup.userData.deformed = false;

    // Reset visibility of default bridge cables
    pylonCables.forEach(line => {
        line.visible = true;
    });

    // Re-create default bridge to restore original positions/rotations
    createDefaultBridge();

    // Hide custom model
    customModelGroup.visible = false;
    
    // Clear custom model children
    while(customModelGroup.children.length > 0){
        customModelGroup.remove(customModelGroup.children[0]);
    }
    
    // Show default
    defaultBridgeGroup.visible = true;
    activeBridgeGroup = defaultBridgeGroup;
    
    // Reset roadY and update infrastructure positions
    roadY = 1.0;
    updateInfrastructureY();
    
    // Reset spec display values
    document.getElementById('spec-length').innerText = "56 m";
    document.getElementById('spec-width').innerText = "2.4 m";

    // Clear vehicles
    vehicles.forEach(v => scene.remove(v.mesh));
    vehicles = [];
    state.activeVehicle = null;

    if (!state.seismicActive) {
        elAlarmBanner.classList.remove('show');
    }
}

// ----------------------------------------------------
// LIGHTING AND NIGHT MODE LOGIC
// ----------------------------------------------------

function updateDayNightVisuals() {
    const duration = 1.0; // animation speed
    
    if (state.dayMode) {
        // Switch to Day
        elBtnDayNight.innerHTML = '<i class="fa-solid fa-moon"></i> Cambiar a Noche';
        elBtnDayNight.className = "btn btn-primary w-100";
        
        // Animate scene fog and sun light
        scene.fog.color.setHex(0x0f172a); // dark slate/mist
        renderer.setClearColor(0x0a0f1d);
        
        // Sun lights
        sunLight.intensity = 1.2;
        sunLight.color.setHex(0xfffbf0);
        ambientLight.color.setHex(0xffffff);
        ambientLight.intensity = 0.6;
        
        // Auto trigger lighting rules
        if (state.lightingMode === 'auto') {
            state.lightsOn = false;
        }
    } else {
        // Switch to Night
        elBtnDayNight.innerHTML = '<i class="fa-solid fa-sun"></i> Cambiar a Día';
        elBtnDayNight.className = "btn btn-warning w-100";
        
        // Animate scene fog and sky colors for dark night
        scene.fog.color.setHex(0x020408);
        renderer.setClearColor(0x020408);
        
        // Dim sunlight to moonlight
        sunLight.intensity = 0.15;
        sunLight.color.setHex(0x90a0ff); // cool blue moon
        ambientLight.color.setHex(0x405080);
        ambientLight.intensity = 0.15;

        // Auto trigger lighting rules
        if (state.lightingMode === 'auto') {
            state.lightsOn = true;
        }
    }
    // Always apply current lighting state to synchronize intensities
    updateLightingState();
}

function updateLightingState() {
    if (state.lightsOn) {
        elBtnFarosToggle.innerHTML = '<i class="fa-solid fa-toggle-on text-success"></i> ENCENDIDO';
        elBtnFarosToggle.className = "btn btn-secondary w-100 active-light";
        
        // Turn spotlights on
        streetlightLights.forEach(item => {
            item.light.intensity = item.origIntensity;
            item.bulb.material.color.setHex(0xfff5d0); // Warm glowing bulb
        });

        // Turn Minecraft beacons on (Beams visible, lights cast intense cyan glow)
        beaconBeams.forEach(beam => {
            beam.visible = true;
        });
        beaconLights.forEach(light => {
            light.intensity = 15.0; // Very powerful light to illuminate the road and map
        });

        // If it's night, add a powerful ambient illumination to light up the whole map
        if (!state.dayMode) {
            ambientLight.intensity = 0.8;
            ambientLight.color.setHex(0xa0c0ff); // Cool night floodlight
            sunLight.intensity = 0.8;
            sunLight.color.setHex(0xa0b0ff);
        }
    } else {
        elBtnFarosToggle.innerHTML = '<i class="fa-solid fa-toggle-off"></i> APAGADO';
        elBtnFarosToggle.className = "btn btn-secondary w-100";
        
        // Turn spotlights off
        streetlightLights.forEach(item => {
            item.light.intensity = 0;
            item.bulb.material.color.setHex(0x334155); // Dark bulbs
        });

        // Turn Minecraft beacons off
        beaconBeams.forEach(beam => {
            beam.visible = false;
        });
        beaconLights.forEach(light => {
            light.intensity = 0;
        });

        // If it's night, restore dim moonlight
        if (!state.dayMode) {
            ambientLight.intensity = 0.15;
            ambientLight.color.setHex(0x405080);
            sunLight.intensity = 0.15;
            sunLight.color.setHex(0x90a0ff);
        }
    }
}

// ----------------------------------------------------
// CAMERA VIEW CONTROL
// ----------------------------------------------------

function setCameraView(view) {
    state.cameraView = view;
    controls.target.set(0, 0, 0);
    
    switch (view) {
        case 'iso':
            camera.position.set(35, 20, 30);
            controls.target.set(0, 2, 0);
            break;
        case 'side':
            camera.position.set(0, 5, 45);
            controls.target.set(0, 2, 0);
            break;
        case 'top':
            camera.position.set(0, 45, 0.1); // Slightly off center Z to avoid axis lock
            controls.target.set(0, 0, 0);
            break;
        case 'gate':
            camera.position.set(state.gateX - 8, 3, state.bridgeWidth/2 + 4);
            controls.target.set(state.gateX + 2, 1.5, 0);
            break;
        case 'driver':
            camera.position.set(-30, 3, 0);
            controls.target.set(-20, 1.8, 0);
            break;
    }
    controls.update();
}

// ----------------------------------------------------
// VEHICLES SIMULATION (Spawning, Scale, Gate Logic)
// ----------------------------------------------------

function spawnVehicle(type) {
    if (state.bridgeCollapsed) return;

    // Prevent multiple active vehicles overlapping easily on the same lane
    const dir = Math.random() > 0.5 ? 1 : -1;
    
    if (vehicles.length > 0) {
        const matchingVehicles = vehicles.filter(v => v.dir === dir);
        if (matchingVehicles.length > 0) {
            const lastVeh = matchingVehicles[matchingVehicles.length - 1];
            if (dir === 1 && lastVeh.mesh.position.x < -state.bridgeLength / 2 + 5) return;
            if (dir === -1 && lastVeh.mesh.position.x > state.bridgeLength / 2 - 5) return;
        }
    }

    let weight, color, size;
    
    switch (type) {
        case 'car':
            weight = 1.5 + Math.random() * 1.2;
            color = [0x3b82f6, 0x10b981, 0x8b5cf6, 0xec4899][Math.floor(Math.random() * 4)];
            size = { w: 0.8, h: 0.7, l: 2.2 }; // scaled down for 2.40m wide bridge
            break;
        case 'truck':
            weight = 25.0 + Math.random() * 18.0;
            color = [0xf59e0b, 0xef4444, 0x64748b][Math.floor(Math.random() * 3)];
            size = { w: 1.1, h: 1.4, l: 4.2 };
            break;
        case 'heavy':
            weight = 72.0 + Math.random() * 12.0;
            color = 0xd97706;
            size = { w: 1.3, h: 1.6, l: 6.0 };
            break;
    }

    // Create 3D Vehicle Group
    const vehicleGroup = new THREE.Group();
    const spawnX = dir === 1 ? -state.bridgeLength / 2 - 5 : state.bridgeLength / 2 + 5;
    
    // Z coordinate: Ida (dir === 1) goes right (positive Z), Vuelta (dir === -1) goes left (negative Z)
    const laneOffset = state.bridgeWidth * 0.22; // aligns vehicles centered in their lanes
    const zPos = laneOffset * dir;
    vehicleGroup.position.set(spawnX, roadY, zPos);
    
    if (dir === -1) {
        vehicleGroup.rotation.y = Math.PI; // Face the other direction
    }
    
    // Main Body Box
    const bodyGeo = new THREE.BoxGeometry(size.l, size.h - 0.2, size.w);
    const bodyMat = new THREE.MeshStandardMaterial({ color: color, roughness: 0.4, metalness: 0.5 });
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.position.y = (size.h - 0.2) / 2 + 0.15;
    body.castShadow = true;
    body.receiveShadow = true;
    vehicleGroup.add(body);
    
    // Cab cabin for trucks
    if (type !== 'car') {
        const cabGeo = new THREE.BoxGeometry(size.l * 0.25, size.h, size.w - 0.05);
        const cabMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.2 });
        const cab = new THREE.Mesh(cabGeo, cabMat);
        cab.position.set(size.l * 0.35, size.h / 2, 0);
        cab.castShadow = true;
        vehicleGroup.add(cab);
    } else {
        const roofGeo = new THREE.BoxGeometry(size.l * 0.5, size.h * 0.4, size.w - 0.1);
        const roofMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.2 });
        const roof = new THREE.Mesh(roofGeo, roofMat);
        roof.position.set(0, size.h - 0.15, 0);
        roof.castShadow = true;
        vehicleGroup.add(roof);
    }

    // Wheels
    const wheelGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.15, 12);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x090d16, roughness: 0.9 });
    
    const wheelPositions = [
        {x: -size.l*0.35, z: size.w/2},
        {x: -size.l*0.35, z: -size.w/2},
        {x: size.l*0.35, z: size.w/2},
        {x: size.l*0.35, z: -size.w/2}
    ];
    
    if (size.l > 5) {
        wheelPositions.push(
            {x: -size.l*0.1, z: size.w/2},
            {x: -size.l*0.1, z: -size.w/2},
            {x: 0.1, z: size.w/2},
            {x: 0.1, z: -size.w/2}
        );
    }
    
    wheelPositions.forEach(wp => {
        const wheel = new THREE.Mesh(wheelGeo, wheelMat);
        wheel.rotation.x = Math.PI / 2;
        wheel.position.set(wp.x, 0.2, wp.z);
        wheel.castShadow = true;
        vehicleGroup.add(wheel);
    });

    scene.add(vehicleGroup);
    
    const vehicle = {
        mesh: vehicleGroup,
        weight: weight,
        type: type,
        speed: 0.25,
        state: 'approaching',
        weighTime: 0,
        length: size.l,
        dir: dir
    };
    
    vehicles.push(vehicle);
    state.activeVehicle = vehicle;
}

function updateVehicles() {
    for (let i = vehicles.length - 1; i >= 0; i--) {
        const v = vehicles[i];
        if (v.state === 'crashed') continue; // handled by collapse physics
        const dir = v.dir;
        
        switch (v.state) {
            case 'approaching':
                // Move towards respective scale
                v.mesh.position.x += v.speed * dir;
                
                // Arrive at scale bounds
                const targetScaleX = dir === 1 ? state.scaleX : -state.scaleX;
                if ((dir === 1 && v.mesh.position.x >= targetScaleX) || 
                    (dir === -1 && v.mesh.position.x <= targetScaleX)) {
                    
                    v.state = 'weighing';
                    v.weighTime = 0;
                    state.currentWeight = v.weight;
                    triggerLCDWeightAnimation(v.weight);
                }
                break;
                
            case 'weighing':
                v.weighTime += 1;
                
                if (v.weighTime >= 50) { // weighing completed
                    if (v.weight > 70.0) {
                        v.state = 'denied';
                        if (dir === 1) state.gateState = 'closed';
                        else state.gateStateReturn = 'closed';
                        
                        elGateBadge.className = 'gate-status-badge closed';
                        elGateIcon.className = 'fa-solid fa-lock';
                        elGateText.innerText = 'ACCESO DENEGADO';
                        elAlarmBanner.classList.add('show');
                        elAlarmBannerMsg.innerText = '¡ALERTA! SOBREPESO EN BÁSCULA: ' + v.weight.toFixed(1) + ' T';
                        startOverweightAlarm();
                    } else {
                        v.state = 'crossing';
                        if (dir === 1) state.gateState = 'opening';
                        else state.gateStateReturn = 'opening';
                        
                        elGateBadge.className = 'gate-status-badge open';
                        elGateIcon.className = 'fa-solid fa-unlock-keyhole';
                        elGateText.innerText = 'COMPUERTA ABIERTA';
                        stopOverweightAlarm();
                    }
                }
                break;
                
            case 'crossing':
                // Accelerate and cross bridge
                v.mesh.position.x += v.speed * 1.25 * dir;
                
                // Close gate after vehicle tail passes it
                const targetGateX = dir === 1 ? state.gateX : -state.gateX;
                if (dir === 1) {
                    if (v.mesh.position.x - v.length/2 > targetGateX && state.gateState === 'open') {
                        state.gateState = 'closing';
                    }
                } else {
                    if (v.mesh.position.x + v.length/2 < targetGateX && state.gateStateReturn === 'open') {
                        state.gateStateReturn = 'closing';
                    }
                }
                
                // Clear scale active weight once vehicle fully leaves scale
                const scaleLeftBound = dir === 1 ? state.scaleX + 4 : -state.scaleX - 4;
                if ((dir === 1 && v.mesh.position.x - v.length/2 > scaleLeftBound) ||
                    (dir === -1 && v.mesh.position.x + v.length/2 < scaleLeftBound)) {
                    if (state.activeVehicle === v) {
                        state.currentWeight = 0.0;
                        elLcdWeight.innerText = "00.0";
                        elLcdWeight.classList.remove('alert');
                    }
                }
                
                if ((dir === 1 && v.mesh.position.x > state.bridgeLength / 2 + 10) ||
                    (dir === -1 && v.mesh.position.x < -state.bridgeLength / 2 - 10)) {
                    v.state = 'exiting';
                }
                break;
                
            case 'denied':
                // Reverses out of bridge area
                v.mesh.position.x -= v.speed * 0.6 * dir;
                
                // Remove alarm when truck is off scale
                const scaleRightBound = dir === 1 ? state.scaleX - 6 : -state.scaleX + 6;
                if ((dir === 1 && v.mesh.position.x < scaleRightBound) ||
                    (dir === -1 && v.mesh.position.x > scaleRightBound)) {
                    if (state.activeVehicle === v) {
                        state.currentWeight = 0.0;
                        elLcdWeight.innerText = "00.0";
                        elLcdWeight.classList.remove('alert');
                        if (!state.seismicActive) {
                            elAlarmBanner.classList.remove('show');
                        } else {
                            elAlarmBannerMsg.innerText = `¡ALERTA SÍSMICA! TERREMOTO M${state.seismicMag.toFixed(1)} EN CURSO`;
                        }
                        stopOverweightAlarm();
                        
                        if (dir === 1) state.gateState = 'opening';
                        else state.gateStateReturn = 'opening';
                    }
                }
                
                if ((dir === 1 && v.mesh.position.x < -state.bridgeLength / 2 - 15) ||
                    (dir === -1 && v.mesh.position.x > state.bridgeLength / 2 + 15)) {
                    scene.remove(v.mesh);
                    vehicles.splice(i, 1);
                    if (state.activeVehicle === v) state.activeVehicle = null;
                }
                break;
                
            case 'exiting':
                scene.remove(v.mesh);
                vehicles.splice(i, 1);
                if (state.activeVehicle === v) state.activeVehicle = null;
                break;
        }
    }
}

// LCD numeric rolling animation
function triggerLCDWeightAnimation(targetWeight) {
    let current = 0.0;
    const isOverweight = targetWeight > 70.0;
    
    if (isOverweight) {
        elLcdWeight.classList.add('alert');
    } else {
        elLcdWeight.classList.remove('alert');
    }
    
    const interval = setInterval(() => {
        current += targetWeight / 10;
        if (current >= targetWeight) {
            current = targetWeight;
            clearInterval(interval);
        }
        elLcdWeight.innerText = current.toFixed(1);
    }, 40);
}

// Smoothly animate gate arm rotations
function animateGateArm() {
    if (!gatePivot) return;
    
    const targetAngle = (state.gateState === 'closed' || state.gateState === 'closing') ? 0 : -Math.PI / 2; // 0 degrees flat or -90 deg vertical
    
    // Smooth interpolation (lerp)
    gatePivot.rotation.x += (targetAngle - gatePivot.rotation.x) * 0.1;
    
    // Settle gate state
    if (Math.abs(gatePivot.rotation.x - targetAngle) < 0.01) {
        if (state.gateState === 'opening') state.gateState = 'open';
        if (state.gateState === 'closing') state.gateState = 'closed';
    }
}

// ----------------------------------------------------
// STRUCTURAL CALCULATIONS & CHART DRAWING (2D Canvas)
// ----------------------------------------------------

function initCharts() {
    chartCanvas = document.getElementById('structural-chart');
    chartCtx = chartCanvas.getContext('2d');
}

function updateStructuralCalculationsAndCharts() {
    // 1. Calculations logic
    const baseDeflection = 1.2; // mm structural creep
    const liveLoad = state.currentWeight; // Tons
    
    // Calculate central deflection based on active vehicle location & seismic activity
    let vehicleLocationFactor = 0;
    if (state.activeVehicle && state.activeVehicle.state === 'crossing') {
        const xPos = state.activeVehicle.mesh.position.x;
        // parabolic factor: max deflection when vehicle is exactly at center (x = 0)
        vehicleLocationFactor = Math.max(0, 1 - Math.pow(xPos / (state.bridgeLength / 2), 2));
    } else if (state.activeVehicle && state.activeVehicle.state === 'weighing') {
        vehicleLocationFactor = 0.45; // scale is slightly to the left
    }
    
    const seismicDeflection = state.seismicActive ? (Math.pow(state.seismicMag, 2.2) * 0.45 * Math.sin(state.time * state.seismicFreq)) : 0;
    const finalDeflection = Math.max(0, baseDeflection + (liveLoad * 0.18 * vehicleLocationFactor) + Math.abs(seismicDeflection));
    
    // Cable Stress
    const baseStress = 5.0; // % base tension
    const liveStress = liveLoad * 0.65;
    const seismicStress = state.seismicActive ? (state.seismicMag * 8.5) : 0;
    const finalStress = Math.min(100.0, baseStress + liveStress + seismicStress);
    
    // Safety Factor
    let safetyFactor = 10.0;
    safetyFactor -= (liveLoad * 0.06);
    if (state.seismicActive) {
        safetyFactor -= (state.seismicMag * 0.85);
    }
    safetyFactor = Math.max(0.5, safetyFactor);

    // Update UI numerical values & progress bars
    elValLoad.innerText = liveLoad.toFixed(1) + " Ton";
    elBarLoad.style.width = Math.min(100, (liveLoad / 70.0) * 100) + "%";
    
    // Color load bar
    if (liveLoad > 70.0) {
        elBarLoad.className = "progress-bar-fill fill-danger";
    } else if (liveLoad > 40.0) {
        elBarLoad.className = "progress-bar-fill fill-warning";
    } else {
        elBarLoad.className = "progress-bar-fill fill-cyan";
    }

    elValDeflection.innerText = finalDeflection.toFixed(1) + " mm";
    elBarDeflection.style.width = Math.min(100, (finalDeflection / 25) * 100) + "%";
    if (finalDeflection > 15) {
        elBarDeflection.className = "progress-bar-fill fill-danger";
    } else if (finalDeflection > 8) {
        elBarDeflection.className = "progress-bar-fill fill-warning";
    } else {
        elBarDeflection.className = "progress-bar-fill fill-green";
    }

    elValStress.innerText = Math.round(finalStress) + "%";
    elBarStress.style.width = finalStress + "%";
    if (finalStress > 70) {
        elBarStress.className = "progress-bar-fill fill-danger";
    } else if (finalStress > 45) {
        elBarStress.className = "progress-bar-fill fill-warning";
    } else {
        elBarStress.className = "progress-bar-fill fill-blue";
    }

    elValSafety.innerText = safetyFactor.toFixed(1);
    elBarSafety.style.width = (safetyFactor / 10.0) * 100 + "%";
    
    // Style safety indicator text and bar color
    if (safetyFactor < 3.0) {
        elValSafety.className = "metric-value font-mono text-danger";
        elBarSafety.className = "progress-bar-fill fill-danger";
    } else if (safetyFactor < 6.0) {
        elValSafety.className = "metric-value font-mono text-warning";
        elBarSafety.className = "progress-bar-fill fill-warning";
    } else {
        elValSafety.className = "metric-value font-mono text-success";
        elBarSafety.className = "progress-bar-fill fill-green";
    }

    // 2. Draw calculations on Canvas chart
    drawStructuralChart(liveLoad, vehicleLocationFactor);
}

function drawStructuralChart(load, locationFactor) {
    if (!chartCtx) return;
    const w = chartCanvas.width;
    const h = chartCanvas.height;
    
    // Clear
    chartCtx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    chartCtx.fillRect(0, 0, w, h);
    
    // Draw Grid lines
    chartCtx.strokeStyle = 'rgba(255,255,255,0.05)';
    chartCtx.lineWidth = 1;
    for(let gx = 0; gx < w; gx += 40) {
        chartCtx.beginPath();
        chartCtx.moveTo(gx, 0);
        chartCtx.lineTo(gx, h);
        chartCtx.stroke();
    }
    
    // Axis line
    chartCtx.strokeStyle = 'rgba(255,255,255,0.15)';
    chartCtx.beginPath();
    chartCtx.moveTo(10, h/2);
    chartCtx.lineTo(w - 10, h/2);
    chartCtx.stroke();

    // Generate bending moment curve
    // For a simply supported beam with a point load: Max moment occurs at the load position.
    // M(x) = P*b*x/L (for x < a), M(x) = P*a*(L-x)/L (for x > a)
    // We add dynamic wave fluctuations during seismic action
    const L = w - 20;
    const startX = 10;
    
    // Load point projection
    let loadXIndex = L / 2; // Default load at center
    if (state.activeVehicle) {
        // Map 3D x-coordinate [-60, 60] to canvas scale [0, L]
        const normalizedPos = (state.activeVehicle.mesh.position.x + state.bridgeLength/2) / state.bridgeLength;
        loadXIndex = normalizedPos * L;
    }
    
    chartCtx.lineWidth = 2.5;
    
    // DRAW BENDING MOMENT DIAGRAM (M) - Blue curve below/above axis
    chartCtx.strokeStyle = 'rgba(0, 240, 255, 0.8)';
    chartCtx.beginPath();
    chartCtx.moveTo(startX, h/2);
    
    const scaleFactorM = 0.35 + (load * 0.4);
    
    for (let c = 0; c <= L; c++) {
        let val = 0;
        // Simple beam parabolic curve shape under uniform load + vehicle point load
        const uniformLoadCurve = 18 * Math.sin((c / L) * Math.PI);
        
        let pointLoadCurve = 0;
        if (c < loadXIndex) {
            pointLoadCurve = scaleFactorM * (L - loadXIndex) * c / L;
        } else {
            pointLoadCurve = scaleFactorM * loadXIndex * (L - c) / L;
        }
        
        val = uniformLoadCurve + pointLoadCurve;
        
        // Add seismic tremors to the chart
        if (state.seismicActive) {
            val += Math.sin(c * 0.2 + state.time * state.seismicFreq) * (state.seismicMag * 1.5);
        }
        
        chartCtx.lineTo(startX + c, h/2 + val);
    }
    chartCtx.stroke();

    // DRAW SHEAR FORCE DIAGRAM (V) - Red/pink stepped curve
    chartCtx.strokeStyle = 'rgba(239, 68, 68, 0.7)';
    chartCtx.beginPath();
    chartCtx.moveTo(startX, h/2);
    
    const V_base = 10;
    const V_load = load * 0.35;
    
    for (let c = 0; c <= L; c++) {
        let val = 0;
        // Shear is constant positive before the point load, and negative after it
        if (c < loadXIndex) {
            val = V_base + V_load * (1 - (loadXIndex / L));
        } else {
            val = -V_base - V_load * (loadXIndex / L);
        }
        
        // Add seismic dynamic shear waves
        if (state.seismicActive) {
            val += Math.cos(c * 0.15 + state.time * state.seismicFreq) * (state.seismicMag * 1.2);
        }
        
        // Clamp to fit inside box
        val = Math.max(-h/2 + 5, Math.min(h/2 - 5, val));
        
        chartCtx.lineTo(startX + c, h/2 - val);
    }
    chartCtx.stroke();

    // Draw little circle at active vehicle location indicator
    if (state.activeVehicle && load > 0) {
        chartCtx.fillStyle = '#ffaa00';
        chartCtx.beginPath();
        chartCtx.arc(startX + loadXIndex, h/2, 4, 0, Math.PI * 2);
        chartCtx.fill();
    }
}

// ----------------------------------------------------
// SIMULATION UPDATE LOOP
// ----------------------------------------------------

function animate() {
    requestAnimationFrame(animate);
    
    state.time += 0.05;
    
    // Controls update
    controls.update();

    // Trigger structural collapse if earthquake magnitude exceeds 7.0
    if (state.seismicActive && state.seismicMag >= 7.0 && !state.bridgeCollapsed) {
        state.bridgeCollapsed = true;
        elAlarmBanner.classList.add('show');
        elAlarmBannerMsg.innerText = `¡COLAPSO ESTRUCTURAL! SISMO M${state.seismicMag.toFixed(1)} SUPERÓ RESISTENCIA LÍMITE`;
    }

    // Animate structural gate barrier
    animateGateArm();
    
    // Update active vehicles physics and movement
    updateVehicles();
    
    // Update calculations UI & Canvas
    updateStructuralCalculationsAndCharts();
    
    // Earthquake physical vibration rendering
    applySeismicDisplacement();

    // Camera driver view follow logic
    if (state.cameraView === 'driver' && state.activeVehicle) {
        const v = state.activeVehicle;
        const vPos = v.mesh.position;
        const dir = v.dir || 1;
        // Place camera inside driver cabin looking forward in direction of travel
        camera.position.set(vPos.x + 1.5 * dir, roadY + 1.2, vPos.z);
        controls.target.set(vPos.x + 20 * dir, roadY + 1.0, vPos.z);
    }
    
    // Update dynamic smart sign canvas
    updateSmartSign();
    
    renderer.render(scene, camera);
}

function applySeismicDisplacement() {
    if (state.bridgeCollapsed) {
        // Collapse animation physics: fall fully below water level and tilt/deform
        const targetY = -22.0; // Sinks fully below the water level (-12.0)
        const targetRotZ = 0.5;
        const targetRotX = 0.3;
        
        activeBridgeGroup.position.y += (targetY - activeBridgeGroup.position.y) * 0.05;
        activeBridgeGroup.rotation.z += (targetRotZ - activeBridgeGroup.rotation.z) * 0.05;
        activeBridgeGroup.rotation.x += (targetRotX - activeBridgeGroup.rotation.x) * 0.05;
        
        // Deform individual components for structural fracture effect
        if (!activeBridgeGroup.userData.deformed) {
            activeBridgeGroup.userData.deformed = true;
            activeBridgeGroup.traverse(child => {
                if (child.isMesh && child !== waterMesh && child !== skyMesh) {
                    child.position.x += (Math.random() - 0.5) * 1.2;
                    child.position.y += (Math.random() - 0.5) * 0.8;
                    child.position.z += (Math.random() - 0.5) * 1.2;
                    
                    child.rotation.x += (Math.random() - 0.5) * 0.15;
                    child.rotation.y += (Math.random() - 0.5) * 0.15;
                    child.rotation.z += (Math.random() - 0.5) * 0.15;
                }
            });
            
            // Break pylon cables for default bridge
            if (activeBridgeGroup === defaultBridgeGroup && pylonCables.length > 0) {
                pylonCables.forEach((line, index) => {
                    if (index % 2 === 0) {
                        line.visible = false; // snaped!
                    }
                });
            }
        }
        
        // Crash active vehicles to the water level
        vehicles.forEach(v => {
            if (v.state === 'crossing' || v.state === 'weighing') {
                v.state = 'crashed';
                v.speed = 0;
            }
            if (v.state === 'crashed') {
                v.mesh.position.y += (-11.2 - v.mesh.position.y) * 0.05;
                v.mesh.rotation.z += (0.6 - v.mesh.rotation.z) * 0.05;
                v.mesh.rotation.x += (0.3 - v.mesh.rotation.x) * 0.05;
            }
        });
        
        // Sismic camera rumble if earthquake is still active
        if (state.seismicActive) {
            camera.position.x += (Math.random() - 0.5) * (state.seismicMag * 0.03);
            camera.position.y += (Math.random() - 0.5) * (state.seismicMag * 0.03);
            camera.position.z += (Math.random() - 0.5) * (state.seismicMag * 0.03);
        }
        return;
    }

    if (!state.seismicActive) {
        // Dampen vibration back to rest
        if (activeBridgeGroup.position.y !== 0) {
            activeBridgeGroup.position.set(0, 0, 0);
            camera.position.y += (0 - activeBridgeGroup.position.y) * 0.05;
        }
        return;
    }

    // Dynamic seismic force: scale factors
    const amplitude = state.seismicMag * 0.06;
    const speed = state.seismicFreq * 2.0;

    // Apply translation vibrations to the entire bridge model group
    const dx = Math.sin(state.time * speed * 1.1) * amplitude * 0.5;
    const dy = Math.cos(state.time * speed) * amplitude;
    const dz = Math.sin(state.time * speed * 0.9) * amplitude * 0.8;
    
    activeBridgeGroup.position.set(dx, dy, dz);

    // Apply high frequency shake to cables in default bridge for visual feedback
    if (pylonCables.length > 0 && activeBridgeGroup === defaultBridgeGroup) {
        pylonCables.forEach((line, index) => {
            const positions = line.geometry.attributes.position.array;
            // Wobble bottom attachment point (which is indices 3, 4, 5)
            positions[3] += Math.sin(state.time * speed + index) * 0.015;
            positions[4] += Math.cos(state.time * speed + index) * 0.015;
            line.geometry.attributes.position.needsUpdate = true;
        });
    }

    // Camera rumble effect
    camera.position.x += (Math.random() - 0.5) * (state.seismicMag * 0.03);
    camera.position.y += (Math.random() - 0.5) * (state.seismicMag * 0.03);
    camera.position.z += (Math.random() - 0.5) * (state.seismicMag * 0.03);
}

// Window resizing
function onWindowResize() {
    const container = document.getElementById('canvas-container');
    camera.aspect = container.clientWidth / container.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(container.clientWidth, container.clientHeight);
}

// Startup execution
window.addEventListener('DOMContentLoaded', () => {
    initThree();
    initCharts();
    animate();
    
    // Force first rendering update of day/night
    updateDayNightVisuals();
});
