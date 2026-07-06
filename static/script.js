// ==========================================================
// GLOBAL VARIABLES
// ==========================================================

let map;
let patientMarker = null;
let ambulanceMarker = null;
let placingPatient = false;
let placingAmbulance = false;
let routeLines = [];
let hospitalMarkers = [];
let nearbyAmbulanceMarkers = [];
let calculateBtn;
let instructionBox;
let algorithmSelect;

const hospitals = [
    { name: "Hospital A", lat: 17.4474, lng: 78.3762, icu: true,  capacity: true,  road: true, traffic: 30, capacity_score: 90, trauma: true  },
    { name: "Hospital B", lat: 17.4120, lng: 78.4482, icu: true,  capacity: false, road: true, traffic: 60, capacity_score: 40, trauma: false },
    { name: "Hospital C", lat: 17.3700, lng: 78.4900, icu: true,  capacity: true,  road: true, traffic: 40, capacity_score: 80, trauma: true  },
    { name: "Hospital D", lat: 17.4300, lng: 78.5200, icu: false, capacity: true,  road: true, traffic: 20, capacity_score: 70, trauma: false }
];

const algorithmColors = {
    BFS: "blue", DFS: "green", UCS: "purple", "A*": "red", Greedy: "orange"
};

// Simple graph for AI algorithms (unchanged from original)
const GRAPH = {
    A: { B: 2, C: 5 },
    B: { D: 2, E: 4 },
    C: { F: 3 },
    D: { H: 3 },
    E: { H: 2 },
    F: { H: 5 },
    H: {}
};
const START = "A", GOAL = "H";

// ==========================================================
// INITIALIZE MAP
// ==========================================================

map = L.map("map").setView([17.405, 78.470], 12);
L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "© OpenStreetMap contributors"
}).addTo(map);

// Hospital markers (custom red cross icon)
const hospitalIcon = L.divIcon({
    html: '<div style="font-size:26px;line-height:1;">🏥</div>',
    className: '',
    iconSize: [30, 30],
    iconAnchor: [15, 15]
});

hospitals.forEach(hospital => {
    const marker = L.marker([hospital.lat, hospital.lng], { icon: hospitalIcon })
        .addTo(map)
        .bindPopup(`<b>🏥 ${hospital.name}</b><br>ICU: ${hospital.icu ? '✅' : '❌'} | Capacity: ${hospital.capacity ? '✅' : '❌'}<br>Traffic: ${hospital.traffic}% | Score: ${hospital.capacity_score}`);
    hospitalMarkers.push({ name: hospital.name, marker });
});

// ==========================================================
// NEARBY AMBULANCES (parked near each hospital)
// ==========================================================

const ambulanceOffsets = [
    { dlat:  0.004, dlng:  0.006 },
    { dlat: -0.003, dlng:  0.005 },
    { dlat:  0.005, dlng: -0.004 },
    { dlat: -0.004, dlng: -0.005 }
];

const ambulanceIcon = L.divIcon({
    html: '<div style="font-size:22px;line-height:1;filter:drop-shadow(0 2px 4px rgba(0,0,0,0.4));">🚑</div>',
    className: '',
    iconSize: [26, 26],
    iconAnchor: [13, 13]
});

hospitals.forEach((hospital, i) => {
    const off = ambulanceOffsets[i];
    const aLat = hospital.lat + off.dlat;
    const aLng = hospital.lng + off.dlng;
    const m = L.marker([aLat, aLng], { icon: ambulanceIcon })
        .addTo(map)
        .bindPopup(`🚑 Standby Ambulance<br>Stationed near ${hospital.name}`);
    nearbyAmbulanceMarkers.push(m);
});

// ==========================================================
// BUTTONS
// ==========================================================

calculateBtn  = document.getElementById("calculateBtn");
instructionBox = document.getElementById("instructions");
algorithmSelect = document.getElementById("algorithm");

document.getElementById("patientBtn").addEventListener("click", () => {
    placingPatient = true;
    placingAmbulance = false;
    updateInstruction("Click on the map to place the patient ❤️.");
});

document.getElementById("ambulanceBtn").addEventListener("click", () => {
    placingPatient = false;
    placingAmbulance = true;
    updateInstruction("Click on the map to place the ambulance 🚑.");
});

document.getElementById("resetBtn").addEventListener("click", () => {
    if (patientMarker)   map.removeLayer(patientMarker);
    if (ambulanceMarker) map.removeLayer(ambulanceMarker);
    clearRoutes();
    patientMarker = null;
    ambulanceMarker = null;
    placingPatient = false;
    placingAmbulance = false;
    document.getElementById("patientStatus").innerText = "Waiting...";
    document.getElementById("ambulanceStatus").innerText = "Waiting...";
    document.getElementById("riskStatus").innerText = "Unknown";
    document.getElementById("selectedAlgorithm").innerText = algorithmSelect.value;
    document.getElementById("comparisonBody").innerHTML = "";
    document.getElementById("algorithmCards").innerHTML = "";
    document.getElementById("cspResults").innerHTML = "";
    document.getElementById("hospitalDetails").innerHTML = "";
    document.getElementById("decisionResults").innerHTML = "";
    document.getElementById("probabilityResults").innerHTML = "";
    document.getElementById("finalRecommendation").innerText = "Waiting for Calculation...";
    setCalculateButtonState();
    updateInstruction("Click Place Patient and tap the map, then Place Ambulance.");
});

document.getElementById("algorithm").addEventListener("change", () => {
    document.getElementById("selectedAlgorithm").innerText = algorithmSelect.value;
});

// ==========================================================
// MAP CLICK
// ==========================================================

const patientIcon = L.divIcon({
    html: '<div style="font-size:26px;line-height:1;">❤️</div>',
    className: '', iconSize: [28,28], iconAnchor: [14,14]
});
const activeAmbulanceIcon = L.divIcon({
    html: '<div style="font-size:26px;line-height:1;filter:drop-shadow(0 0 6px red);">🚑</div>',
    className: '', iconSize: [28,28], iconAnchor: [14,14]
});

map.on("click", function(e) {
    const { lat, lng } = e.latlng;

    if (placingPatient) {
        if (patientMarker) map.removeLayer(patientMarker);
        patientMarker = L.marker([lat, lng], { icon: patientIcon }).addTo(map).bindPopup("❤️ Patient").openPopup();
        document.getElementById("patientStatus").innerText = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
        placingPatient = false;
        updateInstruction("Patient placed. Now click <strong>Place Ambulance</strong> and tap the map.");
    } else if (placingAmbulance) {
        if (ambulanceMarker) map.removeLayer(ambulanceMarker);
        ambulanceMarker = L.marker([lat, lng], { icon: activeAmbulanceIcon }).addTo(map).bindPopup("🚑 Active Ambulance").openPopup();
        document.getElementById("ambulanceStatus").innerText = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
        placingAmbulance = false;
        updateInstruction("Ambulance placed. Click <strong>Calculate Route</strong> to see routing results.");
    }
    setCalculateButtonState();
});

// ==========================================================
// ROUTE DRAWING
// ==========================================================

function clearRoutes() {
    routeLines.forEach(line => map.removeLayer(line));
    routeLines = [];
}

function drawHospitalRoute(start, hospitalName, color) {
    const hospital = hospitals.find(h => h.name === hospitalName);
    if (!hospital) return;
    const line = L.polyline(
        [[start.lat, start.lng], [hospital.lat, hospital.lng]],
        { color, weight: 5, opacity: 1, lineCap: 'round' }
    ).addTo(map);
    routeLines.push(line);
}

function drawStraightLine(start, end, color, dashed = true) {
    const opts = { color, weight: 4, opacity: 1, lineCap: 'round' };
    if (dashed) opts.dashArray = "8,6";
    const line = L.polyline([start, end], opts).addTo(map);
    routeLines.push(line);
}

function updateInstruction(message) {
    if (instructionBox) instructionBox.innerHTML = message;
}

function setCalculateButtonState() {
    if (calculateBtn) {
        calculateBtn.disabled = !(patientMarker && ambulanceMarker);
    }
}

window.addEventListener("load", () => {
    if (algorithmSelect) document.getElementById("selectedAlgorithm").innerText = algorithmSelect.value;
    setCalculateButtonState();
    updateInstruction("Click <strong>Place Patient</strong> and tap the map, then <strong>Place Ambulance</strong>.");
});

// ==========================================================
// CLIENT-SIDE AI ALGORITHMS
// ==========================================================

function bfs() {
    const q = [[START, [START]]];
    const visited = new Set(); let nodes = 0;
    while (q.length) {
        const [node, path] = q.shift(); nodes++;
        if (node === GOAL) return [path, nodes];
        visited.add(node);
        for (const nxt of Object.keys(GRAPH[node] || {}))
            if (!visited.has(nxt)) q.push([nxt, [...path, nxt]]);
    }
    return [[], nodes];
}

function dfs() {
    const stack = [[START, [START]]];
    const visited = new Set(); let nodes = 0;
    while (stack.length) {
        const [node, path] = stack.pop(); nodes++;
        if (node === GOAL) return [path, nodes];
        visited.add(node);
        for (const nxt of Object.keys(GRAPH[node] || {}))
            if (!visited.has(nxt)) stack.push([nxt, [...path, nxt]]);
    }
    return [[], nodes];
}

function ucs() {
    const pq = [[0, START, [START]]];
    const visited = new Set(); let nodes = 0;
    while (pq.length) {
        pq.sort((a,b) => a[0]-b[0]);
        const [cost, node, path] = pq.shift(); nodes++;
        if (node === GOAL) return [path, nodes];
        if (visited.has(node)) continue;
        visited.add(node);
        for (const [nxt, w] of Object.entries(GRAPH[node] || {}))
            pq.push([cost + w, nxt, [...path, nxt]]);
    }
    return [[], nodes];
}

function heuristic(n) {
    return { A:6,B:4,C:4,D:2,E:2,F:3,H:0 }[n] || 0;
}

function astar() {
    const pq = [[0, 0, START, [START]]];
    const visited = new Set(); let nodes = 0;
    while (pq.length) {
        pq.sort((a,b) => a[0]-b[0]);
        const [,g, node, path] = pq.shift(); nodes++;
        if (node === GOAL) return [path, nodes];
        if (visited.has(node)) continue;
        visited.add(node);
        for (const [nxt, w] of Object.entries(GRAPH[node] || {})) {
            const ng = g + w;
            pq.push([ng + heuristic(nxt), ng, nxt, [...path, nxt]]);
        }
    }
    return [[], nodes];
}

function greedy() {
    const pq = [[heuristic(START), START, [START]]];
    let nodes = 0;
    while (pq.length) {
        pq.sort((a,b) => a[0]-b[0]);
        const [, node, path] = pq.shift(); nodes++;
        if (node === GOAL) return [path, nodes];
        for (const nxt of Object.keys(GRAPH[node] || {}))
            pq.push([heuristic(nxt), nxt, [...path, nxt]]);
    }
    return [[], nodes];
}

function pathCost(path) {
    let d = 0;
    for (let i = 0; i < path.length - 1; i++)
        d += (GRAPH[path[i]] || {})[path[i+1]] || 0;
    return d;
}

function summarize(path, nodes) {
    const distance = pathCost(path);
    const time = +(distance * 1.7).toFixed(1);
    return { path, nodes, distance, time, cost: +(distance * 1.2 + nodes * 0.5).toFixed(1) };
}

// ==========================================================
// HAVERSINE DISTANCE
// ==========================================================

function haversineKm(a, b) {
    const R = 6371;
    const toRad = x => x * Math.PI / 180;
    const dLat = toRad(b.lat - a.lat);
    const dLon = toRad(b.lng - a.lng);
    const aa = Math.sin(dLat/2)**2 + Math.cos(toRad(a.lat))*Math.cos(toRad(b.lat))*Math.sin(dLon/2)**2;
    return R * 2 * Math.atan2(Math.sqrt(aa), Math.sqrt(1-aa));
}

// ==========================================================
// CSP WITH MULTIPLE CONSTRAINTS
// ==========================================================

function runCSP(hospitalsData, severity, patient, constraints) {
    const valid = [], invalid = [];
    const needIcu = constraints.icu && (severity === 'Critical' || severity === 'High');
    const needTrauma = constraints.specialty;

    hospitalsData.forEach(h => {
        const reasons = [];

        // Constraint 1: Available Capacity
        if (constraints.capacity && !h.capacity)
            reasons.push("No available capacity");

        // Constraint 2: ICU availability for critical/high
        if (needIcu && !h.icu)
            reasons.push("No ICU (required for " + severity + ")");

        // Constraint 3: Road access
        if (constraints.road && !h.road)
            reasons.push("No road access");

        // Constraint 4: Traffic congestion threshold
        if (constraints.traffic && h.traffic > 70)
            reasons.push(`Traffic too high (${h.traffic}% > 70%)`);

        // Constraint 5: Maximum distance from patient
        if (constraints.distance && h.distance_to_patient_km != null && h.distance_to_patient_km > 20)
            reasons.push(`Too far from patient (${h.distance_to_patient_km} km > 20 km)`);

        // Constraint 6: Trauma centre requirement
        if (needTrauma && !h.trauma)
            reasons.push("No Trauma Centre");

        const copy = Object.assign({}, h);
        if (reasons.length) {
            copy.invalid_reasons = reasons;
            invalid.push(copy);
        } else {
            copy.invalid_reasons = [];
            valid.push(copy);
        }
    });
    return { valid, invalid };
}

// ==========================================================
// PROBABILISTIC REASONING (Module 5)
// ==========================================================

function computeRisk(severity, bestHospital) {
    // Bayesian-inspired risk assessment
    // P(HIGH_RISK | severity, hospital_quality)
    const severityScore = { Low: 0.1, Medium: 0.35, High: 0.65, Critical: 0.9 }[severity] || 0.5;
    const h = hospitals.find(x => x.name === bestHospital);
    const hospitalQuality = h ? (h.capacity_score / 100) * (h.icu ? 1.0 : 0.7) : 0.5;

    // Combined risk: high severity + low hospital quality = high risk
    const riskScore = severityScore * (1 - hospitalQuality * 0.6);
    const trafficRisk = h ? h.traffic / 100 * 0.3 : 0.15;
    const totalRisk = Math.min(1, riskScore + trafficRisk);

    let label, cls;
    if (totalRisk < 0.25)      { label = "LOW";      cls = "risk-low"; }
    else if (totalRisk < 0.50) { label = "MEDIUM";   cls = "risk-medium"; }
    else if (totalRisk < 0.75) { label = "HIGH";     cls = "risk-high"; }
    else                        { label = "CRITICAL"; cls = "risk-critical"; }

    return { label, cls, score: totalRisk, severityScore, hospitalQuality, trafficRisk };
}

// ==========================================================
// CALCULATE BUTTON
// ==========================================================

document.getElementById("calculateBtn").addEventListener("click", () => {
    if (!patientMarker || !ambulanceMarker) {
        alert("Please place patient and ambulance first.");
        return;
    }

    const severity = document.getElementById("severity").value;
    const selectedAlgorithm = algorithmSelect.value;
    document.getElementById("selectedAlgorithm").innerText = selectedAlgorithm;

    const patient = patientMarker.getLatLng();
    const ambulance = ambulanceMarker.getLatLng();

    // Read constraint toggles
    const constraints = {
        icu:       document.getElementById("cIcu").checked,
        capacity:  document.getElementById("cCapacity").checked,
        road:      document.getElementById("cRoad").checked,
        traffic:   document.getElementById("cTraffic").checked,
        distance:  document.getElementById("cDistance").checked,
        specialty: document.getElementById("cSpecialty").checked
    };

    clearRoutes();

    // Run algorithms client-side
    const [bfsPath, bfsNodes]     = bfs();
    const [dfsPath, dfsNodes]     = dfs();
    const [ucsPath, ucsNodes]     = ucs();
    const [aPath,   aNodes]       = astar();
    const [gPath,   gNodes]       = greedy();

    const algorithmResults = {
        "BFS":    summarize(bfsPath, bfsNodes),
        "DFS":    summarize(dfsPath, dfsNodes),
        "UCS":    summarize(ucsPath, ucsNodes),
        "A*":     summarize(aPath,   aNodes),
        "Greedy": summarize(gPath,   gNodes)
    };

    // Compute distances to hospitals
    const hospitalsWithDist = hospitals.map(h => {
        const copy = Object.assign({}, h);
        copy.distance_to_patient_km   = +haversineKm(patient, h).toFixed(2);
        copy.distance_ambulance_km    = +haversineKm(ambulance, h).toFixed(2);
        copy.ambulance_to_patient_km  = +haversineKm(ambulance, patient).toFixed(2);
        const traffic_factor = 1 + h.traffic / 100;
        const travel = copy.ambulance_to_patient_km + copy.distance_to_patient_km;
        copy.estimated_time_mins = +(travel / 40 * 60 * traffic_factor).toFixed(1);
        // Scoring for decision
        let score = h.capacity_score * 0.6 - copy.estimated_time_mins * 0.4;
        if (!h.capacity) score -= 20;
        if ((severity === "High" || severity === "Critical") && !h.icu) score -= 15;
        if (severity === "Critical" && !h.trauma) score -= 10;
        copy.score = +score.toFixed(2);
        return copy;
    });

    // CSP
    const cspResult = runCSP(hospitalsWithDist, severity, patient, constraints);

    // Decision: best valid hospital
    let bestHospital = null, bestScore = -Infinity;
    cspResult.valid.forEach(h => {
        if (h.score > bestScore) { bestScore = h.score; bestHospital = h.name; }
    });
    if (!bestHospital && hospitalsWithDist.length) {
        // fallback if all invalid
        bestHospital = hospitalsWithDist.reduce((a,b) => a.score > b.score ? a : b).name;
    }

    // Module 5 probabilistic risk
    const risk = computeRisk(severity, bestHospital);

    // Render
    renderAlgorithmCards(algorithmResults, selectedAlgorithm);
    renderComparisonTable(algorithmResults, selectedAlgorithm);
    renderCSP(cspResult, constraints);
    renderHospitalDiagnostics(hospitalsWithDist, cspResult);
    renderDecision(bestHospital, hospitalsWithDist);
    renderProbability(risk);
    renderFinalRecommendation(selectedAlgorithm, bestHospital, risk.label, risk);

    // Draw routes on map
    drawStraightLine([ambulance.lat, ambulance.lng], [patient.lat, patient.lng], "#475569", true);
    drawHospitalRoute(patient, bestHospital, algorithmColors[selectedAlgorithm] || "red");
});

// ==========================================================
// RENDER FUNCTIONS
// ==========================================================

function renderAlgorithmCards(algorithms, selectedAlgorithm) {
    document.getElementById("algorithmCards").innerHTML = Object.entries(algorithms).map(([name, info]) => {
        const activeClass = name === selectedAlgorithm ? "active" : "inactive";
        const safeClass = name === "A*" ? "astar" : name.toLowerCase();
        return `
            <div class="algo-card ${safeClass} ${activeClass}">
                <strong>${name}</strong>
                Path: ${info.path.join(" → ")}<br>
                Distance: ${info.distance} | Cost: ${info.cost}
            </div>
        `;
    }).join("");
}

function renderComparisonTable(algorithms, selectedAlgorithm) {
    document.getElementById("comparisonBody").innerHTML = Object.entries(algorithms).map(([name, info]) => {
        const highlight = name === selectedAlgorithm ? "selected-row" : "";
        return `
            <tr class="${highlight}">
                <td>${name}</td>
                <td>${info.distance}</td>
                <td>${info.time}</td>
                <td>${info.cost}</td>
                <td>${info.nodes}</td>
            </tr>
        `;
    }).join("");
}

function renderCSP(csp, constraints) {
    const activeConstraints = [
        constraints.capacity  ? "✅ Capacity"  : null,
        constraints.icu       ? "✅ ICU"       : null,
        constraints.road      ? "✅ Road"      : null,
        constraints.traffic   ? "✅ Traffic≤70%" : null,
        constraints.distance  ? "✅ Dist≤20km" : null,
        constraints.specialty ? "✅ Trauma Ctr" : null
    ].filter(Boolean);

    const validList   = csp.valid.length   ? csp.valid.map(h => h.name).join(", ") : "None";
    const invalidList = csp.invalid.length ? csp.invalid.map(h =>
        `${h.name} <span style="color:#9b1234;font-size:0.85em">(${(h.invalid_reasons||[]).join("; ")})</span>`
    ).join("<br>") : "None";

    document.getElementById("cspResults").innerHTML = `
        <p style="margin-bottom:12px"><strong>Active Constraints:</strong> ${activeConstraints.join(" | ")}</p>
        <div class="valid"><strong>✅ Valid Hospitals:</strong> ${validList}</div>
        <div class="invalid"><strong>❌ Invalid Hospitals:</strong><br>${invalidList}</div>
    `;
}

function renderDecision(bestHospital, hospitalsData) {
    const h = hospitalsData.find(x => x.name === bestHospital);
    document.getElementById("decisionResults").innerHTML = `
        <div class="score-card">
            <p>🏆 Selected Hospital: <strong>${bestHospital}</strong></p>
            ${h ? `<p>Score: <strong>${h.score}</strong> | Est. Time: <strong>${h.estimated_time_mins} min</strong> | Traffic: <strong>${h.traffic}%</strong> | ICU: ${h.icu ? '✅' : '❌'}</p>` : ''}
        </div>
    `;
}

function renderHospitalDiagnostics(hosp, csp) {
    const rows = hosp.map(h => {
        const invalid = csp.invalid.find(x => x.name === h.name);
        const status = invalid ? 'Invalid' : 'Valid';
        const reasons = (invalid && invalid.invalid_reasons.length) ? invalid.invalid_reasons.join(', ') : '—';
        return `
            <tr>
                <td>${h.name}</td>
                <td style="color:${invalid ? '#9b1234' : '#166534'};font-weight:700">${status}</td>
                <td>${h.distance_to_patient_km} km</td>
                <td>${h.estimated_time_mins} min</td>
                <td>${h.traffic}%</td>
                <td>${h.capacity_score}</td>
                <td>${h.icu ? '✅' : '❌'}</td>
                <td>${h.trauma ? '✅' : '❌'}</td>
                <td>${h.score}</td>
                <td style="font-size:0.82rem;color:#7f1d1d">${reasons}</td>
            </tr>
        `;
    }).join('');

    document.getElementById('hospitalDetails').innerHTML = `
        <table class="hospital-table">
            <thead>
                <tr>
                    <th>Hospital</th><th>Status</th><th>Dist (Patient)</th>
                    <th>Est. Time</th><th>Traffic</th><th>Capacity Sc.</th>
                    <th>ICU</th><th>Trauma</th><th>Score</th><th>Fail Reasons</th>
                </tr>
            </thead>
            <tbody>${rows}</tbody>
        </table>
    `;

    // Update map popups
    hospitalMarkers.forEach(({ name, marker }) => {
        const h = hosp.find(x => x.name === name);
        const invalid = csp.invalid.find(x => x.name === name);
        if (!h) return;
        marker.bindPopup(`
            <b>🏥 ${h.name}</b><br>
            Status: <b>${invalid ? '❌ Invalid' : '✅ Valid'}</b><br>
            Score: ${h.score} | Time: ${h.estimated_time_mins} min<br>
            ICU: ${h.icu ? '✅' : '❌'} | Trauma: ${h.trauma ? '✅' : '❌'}<br>
            Traffic: ${h.traffic}%
        `);
    });
}

function renderProbability(risk) {
    const pct = Math.round(risk.score * 100);
    const barColor = { 'risk-low': '#22c55e', 'risk-medium': '#f59e0b', 'risk-high': '#ef4444', 'risk-critical': '#7f1d1d' }[risk.cls] || '#ef4444';
    document.getElementById("probabilityResults").innerHTML = `
        <div class="risk-card ${risk.cls}">
            <p><strong>Overall Risk Level: ${risk.label}</strong> (${pct}%)</p>
            <div class="prob-bar-wrap"><div class="prob-bar" style="width:${pct}%;background:${barColor}"></div></div>
            <p>Severity contribution: ${Math.round(risk.severityScore*100)}% &nbsp;|&nbsp;
               Hospital quality offset: ${Math.round(risk.hospitalQuality*100)}% &nbsp;|&nbsp;
               Traffic risk: ${Math.round(risk.trafficRisk*100)}%</p>
        </div>
    `;
    document.getElementById("riskStatus").innerText = risk.label;
}

function renderFinalRecommendation(algo, hospital, riskLabel, risk) {
    document.getElementById("finalRecommendation").innerHTML = `
        Use <strong>${algo}</strong> routing to reach <strong>${hospital}</strong>
        with <strong>${riskLabel}</strong> risk urgency.
        Estimated travel time accounts for current traffic conditions.
        ${risk.label === 'CRITICAL' || risk.label === 'HIGH'
            ? '<br><span style="color:#ef4444">⚠ High-risk case — activate lights and sirens, pre-alert hospital.</span>'
            : '<br><span style="color:#22c55e">✅ Manageable risk — standard transport protocol applies.</span>'
        }
    `;
}

// ==========================================================
// THEME TOGGLER
// ==========================================================

function applyTheme(theme) {
    if (theme === 'dark') document.documentElement.classList.add('dark-theme');
    else document.documentElement.classList.remove('dark-theme');
    try { localStorage.setItem('theme', theme); } catch(e) {}
}

function toggleTheme() {
    let current;
    try { current = localStorage.getItem('theme'); } catch(e) {}
    if (!current) current = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    const next = current === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    const btn = document.getElementById('themeToggle');
    if (btn) btn.textContent = next === 'dark' ? '🌙' : '🌓';
}

document.getElementById('themeToggle')?.addEventListener('click', toggleTheme);

window.addEventListener('load', () => {
    let saved;
    try { saved = localStorage.getItem('theme'); } catch(e) {}
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const theme = saved || (prefersDark ? 'dark' : 'light');
    applyTheme(theme);
    const btn = document.getElementById('themeToggle');
    if (btn) btn.textContent = theme === 'dark' ? '🌙' : '🌓';
});
