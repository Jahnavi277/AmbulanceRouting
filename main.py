from flask import Flask, render_template, request, jsonify
import heapq
import math
from collections import deque
from math import radians, sin, cos, sqrt, atan2

app = Flask(__name__)

# ==========================================================
# MODULE 1: PEAS + DATA STRUCTURES
# ==========================================================

PEAS = {
    "Performance": ["Minimize travel time", "Minimize distance", "Maximize patient safety", "Minimize cost"],
    "Environment": ["Road network", "Hospitals", "Traffic conditions", "Patient condition"],
    "Actuators":   ["Route selection", "Hospital selection", "Signal dispatch"],
    "Sensors":     ["GPS", "Traffic data", "Hospital status", "Patient vitals"]
}

# ==========================================================
# FIXED GRAPH (for AI search algorithms)
# ==========================================================

GRAPH = {
    "A": {"B": 2, "C": 5},
    "B": {"D": 2, "E": 4},
    "C": {"F": 3},
    "D": {"H": 3},
    "E": {"H": 2},
    "F": {"H": 5},
    "H": {}
}

START = "A"
GOAL  = "H"

# ==========================================================
# MODULE 2: SEARCH ALGORITHMS
# ==========================================================

def bfs():
    q = deque([(START, [START])])
    visited = set()
    nodes = 0
    while q:
        node, path = q.popleft()
        nodes += 1
        if node == GOAL:
            return path, nodes
        visited.add(node)
        for nxt in GRAPH.get(node, {}):
            if nxt not in visited:
                q.append((nxt, path + [nxt]))
    return [], nodes

def dfs():
    stack = [(START, [START])]
    visited = set()
    nodes = 0
    while stack:
        node, path = stack.pop()
        nodes += 1
        if node == GOAL:
            return path, nodes
        visited.add(node)
        for nxt in GRAPH.get(node, {}):
            if nxt not in visited:
                stack.append((nxt, path + [nxt]))
    return [], nodes

def ucs():
    pq = [(0, START, [START])]
    visited = set()
    nodes = 0
    while pq:
        cost, node, path = heapq.heappop(pq)
        nodes += 1
        if node == GOAL:
            return path, nodes
        if node in visited:
            continue
        visited.add(node)
        for nxt, w in GRAPH.get(node, {}).items():
            heapq.heappush(pq, (cost + w, nxt, path + [nxt]))
    return [], nodes

def heuristic(n):
    h = {"A": 6, "B": 4, "C": 4, "D": 2, "E": 2, "F": 3, "H": 0}
    return h.get(n, 0)

def astar():
    pq = [(0, 0, START, [START])]
    visited = set()
    nodes = 0
    while pq:
        f, g, node, path = heapq.heappop(pq)
        nodes += 1
        if node == GOAL:
            return path, nodes
        if node in visited:
            continue
        visited.add(node)
        for nxt, w in GRAPH.get(node, {}).items():
            new_g = g + w
            heapq.heappush(pq, (new_g + heuristic(nxt), new_g, nxt, path + [nxt]))
    return [], nodes

def greedy():
    pq = [(heuristic(START), START, [START])]
    nodes = 0
    while pq:
        _, node, path = heapq.heappop(pq)
        nodes += 1
        if node == GOAL:
            return path, nodes
        for nxt in GRAPH.get(node, {}):
            heapq.heappush(pq, (heuristic(nxt), nxt, path + [nxt]))
    return [], nodes

def path_cost(path):
    return sum(GRAPH[path[i]].get(path[i + 1], 0) for i in range(len(path) - 1))

def estimate_time(distance):
    return round(distance * 1.7, 1)

def summarize(path, nodes):
    distance = path_cost(path)
    return {
        "path":     path,
        "nodes":    nodes,
        "distance": distance,
        "time":     estimate_time(distance),
        "cost":     round(distance * 1.2 + nodes * 0.5, 1)
    }

# ==========================================================
# MODULE 3: CSP — CONSTRAINT SATISFACTION + BACKTRACKING
# ==========================================================

def check_constraints(h, severity, constraints):
    """
    Check all constraints for a hospital.
    Returns list of violated reasons (empty = all satisfied).
    """
    reasons = []
    need_icu    = constraints.get("icu", True) and severity in ("Critical", "High")
    need_trauma = constraints.get("specialty", False)

    if constraints.get("capacity", True) and not h.get("capacity", True):
        reasons.append("No available capacity")
    if need_icu and not h.get("icu", False):
        reasons.append(f"No ICU (required for {severity})")
    if constraints.get("road", True) and not h.get("road", True):
        reasons.append("No road access")
    if constraints.get("traffic", True) and h.get("traffic", 0) > 70:
        reasons.append(f"High traffic ({h['traffic']}% > 70%)")
    if constraints.get("distance", True) and h.get("distance_to_patient_km") is not None \
            and h["distance_to_patient_km"] > 20:
        reasons.append(f"Too far ({h['distance_to_patient_km']} km > 20 km)")
    if need_trauma and not h.get("trauma", False):
        reasons.append("No Trauma Centre")
    return reasons


def backtracking_csp(hospitals, severity, constraints, index=0, valid=None, invalid=None, steps=None):
    """
    Backtracking CSP search over hospitals.
    At each step, checks all constraints for a hospital.
    If violated → backtrack (reject). If satisfied → assign (accept).
    Recursively processes all hospitals and returns trace steps.
    """
    if valid  is None: valid  = []
    if invalid is None: invalid = []
    if steps  is None: steps  = []

    if index == len(hospitals):
        return valid, invalid, steps

    h = hospitals[index].copy()
    reasons = check_constraints(h, severity, constraints)

    if reasons:
        h["invalid_reasons"] = reasons
        invalid.append(h)
        steps.append({"hospital": h["name"], "action": "BACKTRACK", "reasons": reasons})
    else:
        h["invalid_reasons"] = []
        valid.append(h)
        steps.append({"hospital": h["name"], "action": "ASSIGN", "reasons": []})

    return backtracking_csp(hospitals, severity, constraints, index + 1, valid, invalid, steps)


def csp(hospitals, severity="Low", constraints=None):
    if constraints is None:
        constraints = {}
    valid, invalid, steps = backtracking_csp(hospitals, severity, constraints)
    return valid, invalid, steps

# ==========================================================
# MODULE 4: DECISION MAKING — MINIMAX + ALPHA-BETA PRUNING
# ==========================================================
#
# Models hospital selection as a two-player adversarial game:
#   MAX = Dispatcher  → wants BEST hospital (highest utility)
#   MIN = Adversary   → represents uncertainty/traffic/congestion
#                       applying a penalty to degrade utility
#
# The road network for adversarial search:
#   Dispatcher picks which hospital route to take (MAX)
#   Adversary picks traffic condition on that route (MIN)
# ==========================================================

ADV_GRAPH = {
    "Ambulance":  {"Junction_1": 3, "Junction_2": 5},
    "Junction_1": {"Junction_3": 4, "Junction_4": 2},
    "Junction_2": {"Junction_4": 3, "Junction_5": 6},
    "Junction_3": {"Hospital":   5},
    "Junction_4": {"Hospital":   3},
    "Junction_5": {"Hospital":   4},
    "Hospital":   {}
}

TRAFFIC_LEVELS = {"Clear": 1.0, "Moderate": 1.5, "Heavy": 2.2}

_mm_nodes = 0
_ab_nodes = 0
_ab_cuts  = 0


def minimax(node, path, cost, is_dispatcher):
    """
    Minimax over ambulance road network.
    Dispatcher (MAX) picks road → minimise travel time.
    Adversary  (MIN) picks traffic → maximise travel time.
    Returns (best_cost, best_path).
    """
    global _mm_nodes
    _mm_nodes += 1

    nbrs = ADV_GRAPH.get(node, {})
    if node == "Hospital" or not nbrs:
        return cost, path

    if is_dispatcher:
        best_cost, best_path = math.inf, path
        for nxt, base in nbrs.items():
            c, p = minimax(nxt, path + [nxt], cost + base, False)
            if c < best_cost:
                best_cost, best_path = c, p
        return best_cost, best_path
    else:
        best_cost, best_path = -math.inf, path
        for cond, mult in TRAFFIC_LEVELS.items():
            penalty = cost * (mult - 1.0)
            c, p = minimax(node, path, cost + penalty, True)
            if c > best_cost:
                best_cost, best_path = c, p
        return best_cost, best_path


def alpha_beta(node, path, cost, is_dispatcher, alpha, beta):
    """
    Minimax with Alpha-Beta Pruning.
    alpha = best cost Dispatcher can guarantee (starts -inf)
    beta  = best cost Adversary  can guarantee (starts +inf)
    Prunes branches that cannot change the final decision.
    """
    global _ab_nodes, _ab_cuts
    _ab_nodes += 1

    nbrs = ADV_GRAPH.get(node, {})
    if node == "Hospital" or not nbrs:
        return cost, path

    if is_dispatcher:
        best_cost, best_path = math.inf, path
        for nxt, base in nbrs.items():
            c, p = alpha_beta(nxt, path + [nxt], cost + base, False, alpha, beta)
            if c < best_cost:
                best_cost, best_path = c, p
            beta = min(beta, best_cost)
            if best_cost <= alpha:
                _ab_cuts += 1
                break  # Alpha cutoff — prune remaining branches
        return best_cost, best_path
    else:
        best_cost, best_path = -math.inf, path
        for cond, mult in TRAFFIC_LEVELS.items():
            penalty = cost * (mult - 1.0)
            c, p = alpha_beta(node, path, cost + penalty, True, alpha, beta)
            if c > best_cost:
                best_cost, best_path = c, p
            alpha = max(alpha, best_cost)
            if best_cost >= beta:
                _ab_cuts += 1
                break  # Beta cutoff — prune remaining branches
        return best_cost, best_path


def decision_adversarial(severity):
    """
    Run both Minimax and Alpha-Beta Pruning.
    Returns comparison dict for API.
    """
    global _mm_nodes, _ab_nodes, _ab_cuts

    sev_factor = {"Low": 1.0, "Medium": 1.2, "High": 1.5, "Critical": 2.0}.get(severity, 1.0)

    # Minimax
    _mm_nodes = 0
    mm_cost, mm_path = minimax("Ambulance", ["Ambulance"], 1, True)
    mm_n = _mm_nodes

    # Alpha-Beta
    _ab_nodes = _ab_cuts = 0
    ab_cost, ab_path = alpha_beta("Ambulance", ["Ambulance"], 1, True, -math.inf, math.inf)
    ab_n, cuts = _ab_nodes, _ab_cuts

    saved_pct = round((1 - ab_n / mm_n) * 100, 1) if mm_n else 0

    return {
        "minimax": {
            "path":          mm_path,
            "worst_case":    round(mm_cost, 1),
            "adjusted":      round(mm_cost * sev_factor, 1),
            "nodes":         mm_n
        },
        "alpha_beta": {
            "path":          ab_path,
            "worst_case":    round(ab_cost, 1),
            "adjusted":      round(ab_cost * sev_factor, 1),
            "nodes":         ab_n,
            "cuts":          cuts,
            "nodes_saved_pct": saved_pct
        },
        "same_result": round(mm_cost, 1) == round(ab_cost, 1)
    }


def decision(hospitals, severity="Low"):
    """Simple utility scoring for best hospital from valid list."""
    best, best_score = None, float("-inf")
    for h in hospitals:
        score = (
            h.get("capacity_score", 0) * 0.6
            - (h.get("estimated_time_mins") or 0) * 0.4
        )
        if not h.get("capacity", True):   score -= 20
        if severity in ("High", "Critical") and not h.get("icu", True): score -= 15
        if severity == "Critical" and not h.get("trauma", False):        score -= 10
        h["score"] = round(score, 2)
        if score > best_score:
            best_score = score
            best = h["name"]
    return best

# ==========================================================
# MODULE 5: PROBABILISTIC REASONING — BAYESIAN NETWORK
# ==========================================================
#
# Simple Bayesian Network for ambulance routing:
#
#   Severity ──┐
#              ├──► P(High Risk | Severity, Hospital Quality, Traffic)
#   Hospital ──┤
#   Quality    │
#              │
#   Traffic ───┘
#
# P(Risk = HIGH) estimated using conditional probability tables.
# ==========================================================

# Prior probabilities
P_SEVERITY = {"Low": 0.10, "Medium": 0.35, "High": 0.65, "Critical": 0.90}

# Conditional: P(delay | traffic level)
P_DELAY_GIVEN_TRAFFIC = {
    "low":    0.10,   # traffic <= 30%
    "medium": 0.40,   # traffic 31-60%
    "high":   0.80    # traffic > 60%
}

def bayesian_risk(severity, best_hospital_name, hospitals_data):
    """
    Bayesian Network risk estimation.

    Nodes:
      - Severity        (observed)
      - Hospital Quality (observed via capacity_score + icu)
      - Traffic          (observed)
      - Risk Outcome     (inferred)

    P(outcome = high_risk) computed using weighted conditional probs.
    """
    p_severity = P_SEVERITY.get(severity, 0.5)

    h = next((x for x in hospitals_data if x["name"] == best_hospital_name), None)

    # P(good hospital)
    if h:
        quality = (h.get("capacity_score", 50) / 100.0) * (1.0 if h.get("icu") else 0.7)
        traffic_pct = h.get("traffic", 50)
    else:
        quality = 0.5
        traffic_pct = 50

    # Traffic bucket
    if traffic_pct <= 30:
        traffic_bucket = "low"
    elif traffic_pct <= 60:
        traffic_bucket = "medium"
    else:
        traffic_bucket = "high"

    p_delay = P_DELAY_GIVEN_TRAFFIC[traffic_bucket]

    # Joint risk: P(risk) = P(severity) * (1 - quality*0.6) + P(delay)*0.3
    p_risk = min(1.0, p_severity * (1 - quality * 0.6) + p_delay * 0.3)

    if p_risk < 0.25:   label = "LOW"
    elif p_risk < 0.50: label = "MEDIUM"
    elif p_risk < 0.75: label = "HIGH"
    else:               label = "CRITICAL"

    return {
        "label":          label,
        "p_risk":         round(p_risk, 3),
        "p_severity":     round(p_severity, 3),
        "hospital_quality": round(quality, 3),
        "p_delay":        round(p_delay, 3),
        "traffic_bucket": traffic_bucket
    }

# ==========================================================
# HOSPITAL DATA
# ==========================================================

HOSPITALS = [
    {"name": "Hospital A", "capacity": True,  "icu": True,  "road": True, "trauma": True,
     "lat": 17.4474, "lng": 78.3762, "traffic": 30, "capacity_score": 90},
    {"name": "Hospital B", "capacity": False, "icu": True,  "road": True, "trauma": False,
     "lat": 17.4120, "lng": 78.4482, "traffic": 60, "capacity_score": 40},
    {"name": "Hospital C", "capacity": True,  "icu": True,  "road": True, "trauma": True,
     "lat": 17.3700, "lng": 78.4900, "traffic": 40, "capacity_score": 80},
    {"name": "Hospital D", "capacity": True,  "icu": False, "road": True, "trauma": False,
     "lat": 17.4300, "lng": 78.5200, "traffic": 20, "capacity_score": 70},
]

def haversine_km(a, b):
    R = 6371.0
    lat1, lon1 = radians(a['lat']), radians(a['lng'])
    lat2, lon2 = radians(b['lat']), radians(b['lng'])
    dlat = lat2 - lat1
    dlon = lon2 - lon1
    aa = sin(dlat/2)**2 + cos(lat1)*cos(lat2)*sin(dlon/2)**2
    return R * 2 * atan2(sqrt(aa), sqrt(1-aa))

# ==========================================================
# FLASK ROUTES
# ==========================================================

@app.route("/")
def home():
    return render_template("index.html")


@app.route("/calculate", methods=["POST"])
def calculate():
    data             = request.json
    severity         = data.get("severity", "Low")
    patient          = data.get("patient")
    ambulance        = data.get("ambulance")
    user_constraints = data.get("constraints", {})

    # Module 2 — Search algorithms
    bfs_path,    bfs_nodes    = bfs()
    dfs_path,    dfs_nodes    = dfs()
    ucs_path,    ucs_nodes    = ucs()
    astar_path,  astar_nodes  = astar()
    greedy_path, greedy_nodes = greedy()

    # Compute distances to hospitals
    hospitals_with_dist = []
    for h in HOSPITALS:
        hosp = h.copy()
        p = {'lat': patient['lat'],   'lng': patient['lng']}   if patient   else None
        a = {'lat': ambulance['lat'], 'lng': ambulance['lng']} if ambulance else None

        hosp['distance_to_patient_km']  = round(haversine_km(p, {'lat': hosp['lat'], 'lng': hosp['lng']}), 2) if p else None
        hosp['distance_ambulance_km']   = round(haversine_km(a, {'lat': hosp['lat'], 'lng': hosp['lng']}), 2) if a else None
        hosp['ambulance_to_patient_km'] = round(haversine_km(a, p), 2) if (a and p) else None

        travel = (hosp.get('ambulance_to_patient_km') or 0) + (hosp.get('distance_to_patient_km') or 0)
        traffic_factor = 1 + hosp['traffic'] / 100.0
        hosp['estimated_time_mins'] = round(travel / 40.0 * 60.0 * traffic_factor, 1) if travel else None

        score = hosp.get('capacity_score', 0) * 0.6 - (hosp.get('estimated_time_mins') or 0) * 0.4
        if not hosp.get('capacity'):  score -= 20
        if severity in ('High', 'Critical') and not hosp.get('icu'):    score -= 15
        if severity == 'Critical'           and not hosp.get('trauma'): score -= 10
        hosp['score'] = round(score, 2)

        hospitals_with_dist.append(hosp)

    # Module 3 — CSP with backtracking
    valid, invalid, backtrack_steps = csp(hospitals_with_dist, severity=severity, constraints=user_constraints)

    # Module 4 — Decision: best hospital + adversarial search
    best_hospital    = decision(valid, severity=severity) if valid else decision(hospitals_with_dist, severity=severity)
    adversarial_data = decision_adversarial(severity)

    # Module 5 — Bayesian risk
    risk_data = bayesian_risk(severity, best_hospital, hospitals_with_dist)

    return jsonify({
        "algorithms": {
            "BFS":    summarize(bfs_path,    bfs_nodes),
            "DFS":    summarize(dfs_path,    dfs_nodes),
            "UCS":    summarize(ucs_path,    ucs_nodes),
            "A*":     summarize(astar_path,  astar_nodes),
            "Greedy": summarize(greedy_path, greedy_nodes),
        },
        "csp": {
            "valid":             valid,
            "invalid":           invalid,
            "backtrack_steps":   backtrack_steps
        },
        "decision":    best_hospital,
        "adversarial": adversarial_data,
        "hospitals":   hospitals_with_dist,
        "risk":        risk_data["label"],
        "bayesian":    risk_data
    })


# ==========================================================
# RUN
# ==========================================================

if __name__ == "__main__":
    app.run(debug=True)
