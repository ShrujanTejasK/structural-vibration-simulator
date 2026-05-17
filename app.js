// ===== DOM REFS =====
const $ = id => document.getElementById(id);
const landing = $('landing'), simulator = $('simulator');
const enterBtn = $('enterBtn'), backBtn = $('backBtn');
const startBtn = $('startBtn'), resetBtn = $('resetBtn');
const mode1Btn = $('mode1Btn'), mode2Btn = $('mode2Btn');
const bCanvas = $('buildingCanvas'), gCanvas = $('graphCanvas');
const bCtx = bCanvas.getContext('2d'), gCtx = gCanvas.getContext('2d');
const statusInd = $('statusIndicator'), resWarn = $('resonanceWarning');
const modeInd = $('modeIndicator');

// ===== STATE =====
const S = {
    mass: 5000, stiff: 100000, damp: 500, eqInt: 2, eqFreq: 1,
    running: false, time: 0, dt: 0.002,
    x: [0, 0, 0, 0], // x1, x2, v1, v2
    history: [], maxHist: 600,
    showMode: 0, modePhase: 0, resonance: false, lastFrame: 0
};

// ===== LANDING PAGE =====
function buildSkyline() {
    const sky = $('skyline');
    const count = Math.floor(window.innerWidth / 55);
    for (let i = 0; i < count; i++) {
        const b = document.createElement('div');
        b.className = 'sky-building';
        const h = 60 + Math.random() * 200, w = 30 + Math.random() * 35;
        Object.assign(b.style, {
            left: (i * (window.innerWidth / count)) + 'px',
            width: w + 'px', height: h + 'px'
        });
        const cols = Math.floor(w / 14), rows = Math.floor(h / 18);
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
            const win = document.createElement('div');
            win.className = 'sky-window' + (Math.random() > 0.6 ? ' lit' : '');
            win.style.cssText = `left:${6+c*14}px;top:${8+r*18}px;--dur:${2+Math.random()*4}s`;
            b.appendChild(win);
        }
        sky.appendChild(b);
    }
}

function buildStars() {
    const cont = $('stars');
    for (let i = 0; i < 120; i++) {
        const s = document.createElement('div');
        s.className = 'star';
        s.style.cssText = `left:${Math.random()*100}%;top:${Math.random()*60}%;--dur:${1.5+Math.random()*3}s;animation-delay:${Math.random()*3}s;width:${1+Math.random()*2}px;height:${1+Math.random()*2}px`;
        cont.appendChild(s);
    }
}

enterBtn.onclick = () => {
    landing.classList.add('fade-out');
    setTimeout(() => {
        landing.style.display = 'none';
        simulator.classList.remove('sim-hidden');
        setTimeout(() => { resizeCanvases(); drawBuilding(0, 0); drawGraph(); }, 50);
    }, 800);
};
backBtn.onclick = () => {
    S.running = false;
    resWarn.classList.remove('visible');
    simulator.classList.add('sim-hidden');
    landing.style.display = 'flex';
    landing.classList.remove('fade-out');
};

// ===== SLIDERS =====
const sliders = [
    { id:'massSlider', val:'massValue', key:'mass', mult:1, fmt:v=>v },
    { id:'stiffSlider', val:'stiffValue', key:'stiff', mult:1000, fmt:v=>v/1000 },
    { id:'dampSlider', val:'dampValue', key:'damp', mult:1, fmt:v=>v },
    { id:'eqIntSlider', val:'eqIntValue', key:'eqInt', mult:1, fmt:v=>parseFloat(v).toFixed(1) },
    { id:'eqFreqSlider', val:'eqFreqValue', key:'eqFreq', mult:1, fmt:v=>parseFloat(v).toFixed(2) }
];
sliders.forEach(s => {
    $(s.id).addEventListener('input', e => {
        const v = parseFloat(e.target.value);
        S[s.key] = v * s.mult;
        $(s.val).textContent = s.fmt(v);
        updateFreqs();
    });
});

// ===== PHYSICS =====
function calcFreqs() {
    const { mass: m, stiff: k } = S;
    const w1sq = k * (3 - Math.sqrt(5)) / (2 * m);
    const w2sq = k * (3 + Math.sqrt(5)) / (2 * m);
    return { w1: Math.sqrt(Math.abs(w1sq)), w2: Math.sqrt(Math.abs(w2sq)),
             f1: Math.sqrt(Math.abs(w1sq)) / (2*Math.PI), f2: Math.sqrt(Math.abs(w2sq)) / (2*Math.PI) };
}

function modeShapes() {
    const { mass: m, stiff: k } = S;
    const f = calcFreqs();
    const r1 = (2*k - f.w1*f.w1*m) / k;
    const r2 = (2*k - f.w2*f.w2*m) / k;
    return { mode1: [1, r1], mode2: [1, r2] };
}

function updateFreqs() {
    const f = calcFreqs();
    $('omega1').textContent = f.w1.toFixed(2);
    $('omega2').textContent = f.w2.toFixed(2);
    $('freq1').textContent = f.f1.toFixed(2);
    $('freq2').textContent = f.f2.toFixed(2);
    checkResonance();
}

function deriv(st, t) {
    const [x1, x2, v1, v2] = st;
    const { mass: m, stiff: k, damp: c, eqInt: A, eqFreq: fe } = S;
    const ag = A * Math.sin(2 * Math.PI * fe * t);
    return [
        v1, v2,
        (-c*v1 - 2*k*x1 + k*x2 - m*ag) / m,
        (-c*v2 + k*x1 - k*x2 - m*ag) / m
    ];
}

function rk4(st, t, dt) {
    const k1 = deriv(st, t);
    const s2 = st.map((s,i) => s + dt/2*k1[i]);
    const k2 = deriv(s2, t+dt/2);
    const s3 = st.map((s,i) => s + dt/2*k2[i]);
    const k3 = deriv(s3, t+dt/2);
    const s4 = st.map((s,i) => s + dt*k3[i]);
    const k4 = deriv(s4, t+dt);
    return st.map((s,i) => s + dt/6*(k1[i]+2*k2[i]+2*k3[i]+k4[i]));
}

let histCounter = 0;
function stepSim(steps) {
    for (let i = 0; i < steps; i++) {
        S.x = rk4(S.x, S.time, S.dt);
        S.time += S.dt;
        S.x = S.x.map(v => Math.max(-5, Math.min(5, v)));
        histCounter++;
        if (histCounter >= 5) {
            histCounter = 0;
            S.history.push({ t: S.time, x1: S.x[0], x2: S.x[1] });
            if (S.history.length > S.maxHist) S.history.shift();
        }
    }
}

function checkResonance() {
    const f = calcFreqs();
    const fe = S.eqFreq;
    const thresh = 0.12;
    const isRes = S.eqInt > 0.3 && (Math.abs(fe - f.f1) < thresh * f.f1 || Math.abs(fe - f.f2) < thresh * f.f2);
    S.resonance = isRes;
    resWarn.classList.toggle('visible', isRes && S.running);
    statusInd.classList.toggle('resonance', isRes && S.running);
}

// ===== CONTROLS =====
startBtn.onclick = () => {
    S.running = !S.running;
    startBtn.innerHTML = S.running
        ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg> Pause'
        : '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><polygon points="5,3 19,12 5,21"/></svg> Start Simulation';
    startBtn.classList.toggle('active', S.running);
    statusInd.classList.toggle('running', S.running);
    $('statusIndicator').querySelector('.status-text').textContent = S.running ? 'Running' : 'Paused';
    if (S.running) { S.lastFrame = performance.now(); checkResonance(); }
    else { resWarn.classList.remove('visible'); }
};

resetBtn.onclick = () => {
    S.running = false; S.time = 0; S.x = [0,0,0,0]; S.history = []; S.showMode = 0;
    startBtn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><polygon points="5,3 19,12 5,21"/></svg> Start Simulation';
    startBtn.classList.remove('active');
    statusInd.className = 'status-indicator';
    statusInd.querySelector('.status-text').textContent = 'Idle';
    resWarn.classList.remove('visible');
    mode1Btn.classList.remove('active'); mode2Btn.classList.remove('active');
    modeInd.textContent = '';
    drawBuilding(0, 0); drawGraph();
};

mode1Btn.onclick = () => {
    S.showMode = S.showMode === 1 ? 0 : 1;
    S.modePhase = 0;
    mode1Btn.classList.toggle('active', S.showMode === 1);
    mode2Btn.classList.remove('active');
    modeInd.textContent = S.showMode === 1 ? 'Mode 1 Shape' : '';
};
mode2Btn.onclick = () => {
    S.showMode = S.showMode === 2 ? 0 : 2;
    S.modePhase = 0;
    mode2Btn.classList.toggle('active', S.showMode === 2);
    mode1Btn.classList.remove('active');
    modeInd.textContent = S.showMode === 2 ? 'Mode 2 Shape' : '';
};

// ===== CANVAS RESIZE =====
function resizeCanvases() {
    [bCanvas, gCanvas].forEach(c => {
        const r = c.parentElement.getBoundingClientRect();
        const hdr = c.parentElement.querySelector('.panel-header');
        const hh = hdr ? hdr.offsetHeight : 0;
        c.width = r.width * devicePixelRatio;
        c.height = (r.height - hh) * devicePixelRatio;
        c.style.width = r.width + 'px';
        c.style.height = (r.height - hh) + 'px';
    });
}
window.addEventListener('resize', resizeCanvases);

// ===== DRAWING: BUILDING =====
function drawSpring(ctx, x1, y1, x2, y2, coils) {
    const dx = x2-x1, dy = y2-y1, len = Math.sqrt(dx*dx+dy*dy);
    const ux = dx/len, uy = dy/len, px = -uy, py = ux;
    const amp = 8 * devicePixelRatio;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    const segLen = len / (coils * 2 + 2);
    let cx = x1 + ux * segLen, cy = y1 + uy * segLen;
    ctx.lineTo(cx, cy);
    for (let i = 0; i < coils * 2; i++) {
        const side = (i % 2 === 0) ? 1 : -1;
        cx += ux * segLen; cy += uy * segLen;
        ctx.lineTo(cx + px * amp * side, cy + py * amp * side);
    }
    cx += ux * segLen; cy += uy * segLen;
    ctx.lineTo(cx, cy);
    ctx.stroke();
}

function drawDamper(ctx, x1, y1, x2, y2) {
    const dx = x2-x1, dy = y2-y1, len = Math.sqrt(dx*dx+dy*dy);
    const ux = dx/len, uy = dy/len, px = -uy, py = ux;
    const w = 10 * devicePixelRatio, h = 18 * devicePixelRatio;
    const mid = 0.5;
    const mx = x1 + dx*mid, my = y1 + dy*mid;
    ctx.beginPath();
    ctx.moveTo(x1, y1); ctx.lineTo(mx - ux*h/2, my - uy*h/2);
    ctx.stroke();
    ctx.strokeRect(mx - ux*h/2 + px*(-w/2), my - uy*h/2 + py*(-w/2), -px*w + ux*h, -py*w + uy*h);
    ctx.beginPath();
    ctx.moveTo(mx + ux*h/2, my + uy*h/2); ctx.lineTo(x2, y2);
    ctx.stroke();
}

function drawBuilding(d1, d2) {
    const w = bCanvas.width, h = bCanvas.height;
    const dpr = devicePixelRatio;
    bCtx.clearRect(0, 0, w, h);

    // Grid
    bCtx.strokeStyle = 'rgba(0,180,255,0.04)';
    bCtx.lineWidth = 1;
    const gs = 40 * dpr;
    for (let x = 0; x < w; x += gs) { bCtx.beginPath(); bCtx.moveTo(x,0); bCtx.lineTo(x,h); bCtx.stroke(); }
    for (let y = 0; y < h; y += gs) { bCtx.beginPath(); bCtx.moveTo(0,y); bCtx.lineTo(w,y); bCtx.stroke(); }

    const scale = 150 * dpr;
    const groundY = h - 50 * dpr;
    const floorH = (h - 140 * dpr) / 3;
    const bw = 140 * dpr;
    const cx = w / 2;
    const f0y = groundY;
    const f1y = groundY - floorH;
    const f2y = groundY - floorH * 2;

    const sd1 = d1 * scale, sd2 = d2 * scale;

    // Ground
    bCtx.fillStyle = 'rgba(0,180,255,0.06)';
    bCtx.fillRect(0, groundY, w, h - groundY);
    bCtx.strokeStyle = 'rgba(0,180,255,0.4)';
    bCtx.lineWidth = 2 * dpr;
    bCtx.beginPath(); bCtx.moveTo(0, groundY); bCtx.lineTo(w, groundY); bCtx.stroke();
    // Hatching
    bCtx.strokeStyle = 'rgba(0,180,255,0.15)'; bCtx.lineWidth = 1;
    for (let x = 0; x < w; x += 12 * dpr) {
        bCtx.beginPath(); bCtx.moveTo(x, groundY); bCtx.lineTo(x - 10*dpr, groundY + 14*dpr); bCtx.stroke();
    }

    // Foundation
    bCtx.fillStyle = 'rgba(0,140,255,0.12)';
    bCtx.fillRect(cx - bw/2, groundY - 8*dpr, bw, 8*dpr);
    bCtx.strokeStyle = 'rgba(0,180,255,0.5)'; bCtx.lineWidth = 1.5*dpr;
    bCtx.strokeRect(cx - bw/2, groundY - 8*dpr, bw, 8*dpr);

    // Columns & floors
    const cols = [cx - bw/2, cx + bw/2];
    const floors = [
        { y: f1y, dx: sd1, label: 'Floor 1' },
        { y: f2y, dx: sd2, label: 'Floor 2' }
    ];
    const floorYs = [f0y - 8*dpr, f1y, f2y];
    const floorDx = [0, sd1, sd2];

    // Draw columns
    bCtx.strokeStyle = 'rgba(0,180,255,0.35)'; bCtx.lineWidth = 3*dpr;
    for (let i = 0; i < 2; i++) {
        for (let side of [-1, 1]) {
            const bx = cx + side * bw/2;
            const btmX = bx + floorDx[i], topX = bx + floorDx[i+1];
            bCtx.beginPath();
            bCtx.moveTo(btmX, floorYs[i]);
            bCtx.lineTo(topX, floorYs[i+1]);
            bCtx.stroke();
        }
    }

    // Draw springs (left side)
    bCtx.strokeStyle = 'rgba(0,200,255,0.5)'; bCtx.lineWidth = 1.5*dpr;
    const springX = cx - bw/2 - 30*dpr;
    drawSpring(bCtx, springX + floorDx[0], floorYs[0], springX + floorDx[1], floorYs[1], 5);
    drawSpring(bCtx, springX + floorDx[1], floorYs[1], springX + floorDx[2], floorYs[2], 5);

    // Draw floor slabs
    for (let i = 0; i < floors.length; i++) {
        const f = floors[i];
        const grd = bCtx.createLinearGradient(cx-bw/2+f.dx, f.y, cx+bw/2+f.dx, f.y);
        grd.addColorStop(0, 'rgba(0,180,255,0.2)'); grd.addColorStop(0.5, 'rgba(0,200,255,0.35)'); grd.addColorStop(1, 'rgba(0,180,255,0.2)');
        bCtx.fillStyle = grd;
        const slabH = 10*dpr;
        bCtx.fillRect(cx - bw/2 + f.dx, f.y - slabH/2, bw, slabH);
        bCtx.strokeStyle = 'rgba(0,220,255,0.6)'; bCtx.lineWidth = 1.5*dpr;
        bCtx.strokeRect(cx - bw/2 + f.dx, f.y - slabH/2, bw, slabH);

        // Label
        bCtx.font = `${11*dpr}px Inter`; bCtx.fillStyle = 'rgba(0,200,255,0.7)';
        bCtx.textAlign = 'left';
        bCtx.fillText(f.label, cx + bw/2 + f.dx + 14*dpr, f.y + 4*dpr);

        // Displacement arrow
        if (Math.abs(f.dx) > 2) {
            const arrowY = f.y - 20*dpr;
            const arrowStart = cx + f.dx;
            bCtx.strokeStyle = i === 0 ? '#00b4ff' : '#00e5c8';
            bCtx.lineWidth = 2*dpr;
            bCtx.beginPath(); bCtx.moveTo(cx, arrowY); bCtx.lineTo(arrowStart, arrowY); bCtx.stroke();
            const dir = f.dx > 0 ? 1 : -1;
            bCtx.beginPath();
            bCtx.moveTo(arrowStart, arrowY);
            bCtx.lineTo(arrowStart - dir*8*dpr, arrowY - 5*dpr);
            bCtx.moveTo(arrowStart, arrowY);
            bCtx.lineTo(arrowStart - dir*8*dpr, arrowY + 5*dpr);
            bCtx.stroke();
        }
    }

    // Mass labels
    bCtx.font = `bold ${10*dpr}px JetBrains Mono`; bCtx.fillStyle = 'rgba(255,255,255,0.4)';
    bCtx.textAlign = 'center';
    bCtx.fillText('m₁', cx + sd1, f1y + 22*dpr);
    bCtx.fillText('m₂', cx + sd2, f2y + 22*dpr);

    // Roof
    bCtx.strokeStyle = 'rgba(0,180,255,0.3)'; bCtx.lineWidth = 1.5*dpr;
    const roofY = f2y - 40*dpr;
    bCtx.beginPath();
    bCtx.moveTo(cx - bw/2 + sd2, f2y - 5*dpr);
    bCtx.lineTo(cx + sd2, roofY);
    bCtx.lineTo(cx + bw/2 + sd2, f2y - 5*dpr);
    bCtx.stroke();
}

// ===== DRAWING: GRAPH =====
function drawGraph() {
    const w = gCanvas.width, h = gCanvas.height;
    const dpr = devicePixelRatio;
    gCtx.clearRect(0, 0, w, h);

    const pad = { l: 55*dpr, r: 20*dpr, t: 15*dpr, b: 35*dpr };
    const gw = w - pad.l - pad.r, gh = h - pad.t - pad.b;

    // Background grid
    gCtx.strokeStyle = 'rgba(0,180,255,0.06)'; gCtx.lineWidth = 1;
    const gsx = gw / 10, gsy = gh / 8;
    for (let i = 0; i <= 10; i++) { const x = pad.l + i*gsx; gCtx.beginPath(); gCtx.moveTo(x, pad.t); gCtx.lineTo(x, pad.t+gh); gCtx.stroke(); }
    for (let i = 0; i <= 8; i++) { const y = pad.t + i*gsy; gCtx.beginPath(); gCtx.moveTo(pad.l, y); gCtx.lineTo(pad.l+gw, y); gCtx.stroke(); }

    // Axes
    gCtx.strokeStyle = 'rgba(0,180,255,0.3)'; gCtx.lineWidth = 1.5*dpr;
    gCtx.beginPath(); gCtx.moveTo(pad.l, pad.t); gCtx.lineTo(pad.l, pad.t+gh); gCtx.lineTo(pad.l+gw, pad.t+gh); gCtx.stroke();

    // Zero line
    gCtx.strokeStyle = 'rgba(0,180,255,0.12)'; gCtx.lineWidth = 1;
    gCtx.setLineDash([4*dpr, 4*dpr]);
    gCtx.beginPath(); gCtx.moveTo(pad.l, pad.t + gh/2); gCtx.lineTo(pad.l+gw, pad.t + gh/2); gCtx.stroke();
    gCtx.setLineDash([]);

    // Labels
    gCtx.font = `${10*dpr}px Inter`; gCtx.fillStyle = 'rgba(0,180,255,0.5)';
    gCtx.textAlign = 'center';
    gCtx.fillText('Time (s)', pad.l + gw/2, h - 5*dpr);
    gCtx.save(); gCtx.translate(14*dpr, pad.t + gh/2); gCtx.rotate(-Math.PI/2);
    gCtx.fillText('Displacement (m)', 0, 0); gCtx.restore();

    if (S.history.length < 2) return;

    // Find scale
    let maxDisp = 0.01;
    S.history.forEach(p => { maxDisp = Math.max(maxDisp, Math.abs(p.x1), Math.abs(p.x2)); });
    maxDisp *= 1.2;

    const tStart = S.history[0].t, tEnd = S.history[S.history.length-1].t;
    const tRange = Math.max(tEnd - tStart, 0.1);

    // Y-axis labels
    gCtx.font = `${9*dpr}px JetBrains Mono`; gCtx.fillStyle = 'rgba(0,180,255,0.4)'; gCtx.textAlign = 'right';
    for (let i = 0; i <= 4; i++) {
        const v = maxDisp * (1 - i/2);
        const y = pad.t + (i/4) * gh;
        gCtx.fillText(v.toFixed(3), pad.l - 6*dpr, y + 3*dpr);
    }

    // Plot lines
    function plotLine(key, color) {
        gCtx.strokeStyle = color; gCtx.lineWidth = 2*dpr;
        gCtx.beginPath();
        S.history.forEach((p, i) => {
            const x = pad.l + ((p.t - tStart) / tRange) * gw;
            const y = pad.t + gh/2 - (p[key] / maxDisp) * (gh/2);
            i === 0 ? gCtx.moveTo(x, y) : gCtx.lineTo(x, y);
        });
        gCtx.stroke();
    }
    plotLine('x1', '#00b4ff');
    plotLine('x2', '#00e5c8');

    // Time labels
    gCtx.font = `${9*dpr}px JetBrains Mono`; gCtx.fillStyle = 'rgba(0,180,255,0.4)'; gCtx.textAlign = 'center';
    for (let i = 0; i <= 5; i++) {
        const t = tStart + (i/5)*tRange;
        const x = pad.l + (i/5)*gw;
        gCtx.fillText(t.toFixed(1), x, pad.t + gh + 18*dpr);
    }
}

// ===== ANIMATION LOOP =====
function animate(now) {
    requestAnimationFrame(animate);

    if (S.running) {
        const elapsed = Math.min((now - S.lastFrame) / 1000, 0.05);
        S.lastFrame = now;
        const steps = Math.floor(elapsed / S.dt);
        stepSim(steps || 1);
        checkResonance();
        drawBuilding(S.x[0], S.x[1]);
        drawGraph();
    } else if (S.showMode > 0) {
        S.modePhase += 0.03;
        const shapes = modeShapes();
        const mode = S.showMode === 1 ? shapes.mode1 : shapes.mode2;
        const amp = 0.15 * Math.sin(S.modePhase);
        drawBuilding(mode[0] * amp, mode[1] * amp);
    }
}

// ===== INIT =====
buildStars();
buildSkyline();
updateFreqs();
requestAnimationFrame(animate);
