# 📡 Project Aegis ATC

### **A Decoupled, Multi-Threaded Air Traffic Control & Airspace Simulation Platform**

[![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-B73BFE?style=flat-square&logo=vite&logoColor=FFD62E)](https://vitejs.dev/)
[![HTML5 Canvas](https://img.shields.io/badge/Canvas-60FPS-00f0ff?style=flat-square)](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API)
[![Web Workers](https://img.shields.io/badge/Web%20Workers-Off--Thread-orange?style=flat-square)](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API)
[![License-MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](https://opensource.org/licenses/MIT)

---

## 🚀 Overview

**Project Aegis ATC** is a high-fidelity, browser-based Air Traffic Control simulator designed with professional aviation standards. By offloading mathematical kinematics, conflict detection, weather progression, and emergency states to a dedicated background **Web Worker**, the platform guarantees smooth **60 FPS canvas rendering** even under heavy traffic congestion. 

![Radar Preview](./public/radar_preview.png)

---

## 🏗 System Architecture

The simulator decouples computation from presentation using a highly optimized, typed postMessage protocol:

```mermaid
graph TD
    subgraph Browser Main Thread [UI & Rendering]
        DOM["HTML5 UI / Controls / Flight Strips"]
        Canvas["Radar Canvas Renderer (60 FPS)"]
        Bridge["WorkerBridge Interface"]
    end

    subgraph Web Worker Thread [Simulation Loop @ 1Hz/60Hz]
        Engine["SimulationEngine (Core Loop)"]
        Physics["AircraftPhysics (Kinematics & Wind Drift)"]
        Scenario["ScenarioEngine (Events & Missions)"]
        Weather["WeatherEngine (Storm Cells & Turbulence)"]
        Emergency["EmergencyEngine (System Failures)"]
        Replay["ReplayRecorder (Circular Ring Buffer)"]
        Incidents["IncidentTracker (Audit Log)"]
    end

    DOM -- User Command --> Bridge
    Bridge -- postMessage --> Engine
    Engine -- state (60Hz) --> Bridge
    Bridge -- draw --> Canvas
```

---

## ⚡ Engineering & Performance Polish

Aegis ATC is optimized for modern web performance and memory efficiency:
- **Zero-Allocation Rendering**: Eliminates mid-run Garbage Collection (GC) stutters by utilizing key-based loops (`for...in`) and reusing vector coordinates instead of creating heap arrays at 60 FPS.
- **$O(N + C)$ Conflict Pre-indexing**: Pre-calculates active conflicts into a hash map lookup before the aircraft drawing loop, replacing standard $O(N \times C)$ nested array filters.
- **Lightweight Footprint**: Compiled production bundle size is just **50.5 kB** of JavaScript, with Three.js/React dependencies fully tree-shaken by Vite.
- **Clean Lifecycles**: A strict `destroy()` protocol cleanly stops active animation loops, disconnects `ResizeObserver` instances, and unbinds canvas listeners to prevent memory leaks during scenario loads.

---

## ✨ Features

*   **Real-time Wind & Weather**: Moving storm cells with turbulence zones. Aircraft experience wind drift, requiring vector corrections to align their ground track with true headings.
*   **Aviation Emergency Engine**: Simulates engine failures, medical emergencies (PAN-PAN), fuel starvation (MAYDAY), depressurization (triggering automated emergency descent), and radio communications failure (Squawk 7600).
*   **Circular Replay Buffer**: Configurable timeline playback using a fixed-size ring buffer for deterministic, memory-safe reviews of operational incidents.
*   **Scenario & Training Subsystem**: 10 prebuilt training missions ranging from beginner arrivals to high-stress, weather-impacted emergencies.
*   **State Serialization**: Complete export and import of active simulator states and custom scenarios to JSON files.

---

## 🕹 ATC Controls Guide

*   **Tactical Vectors**: Select any aircraft to open the control panel. Instruct flights to fly a specific heading, climb/descend to an altitude, or alter speeds.
*   **Runway Clearance**: Command flights to land, takeoff, or execute a go-around.
*   **Radar Navigation**: Use mouse wheel to **Zoom**, drag with left click to **Pan**, and double-click to **Reset View**.
*   **Replay Interface**: Dimmed normal controls lock commands during playback. Use the timeline slider to scrub frames, jump directly using the interactive incident audit log, or toggle playback speed.

---

## ⚙️ Installation & Setup

Ensure you have [Node.js](https://nodejs.org/) installed:

```bash
# 1. Clone the repository
git clone https://github.com/ashish7802/Levitas.git
cd Levitas

# 2. Install dependencies
npm install

# 3. Start development server
npm run dev

# 4. Compile optimized production build
npm run build
```

---

## 📋 Training Scenarios

| Mission | Difficulty | Focus |
| :--- | :--- | :--- |
| **1. Normal Traffic Rush** | Beginner | Standard terminal arrivals, departures, and spacing. |
| **2. Weather Disruption** | Intermediate | Vectoring around sudden wind shifts and visibility degradation. |
| **3. Emergency Medical** | Intermediate | Managing priority diversion handling (PAN-PAN). |
| **4. Low Fuel Priority** | Intermediate | Critical landing vectoring for a fuel-starved MAYDAY aircraft. |
| **5. Radio Failure** | Advanced | Handling a Squawk 7600 flight conforming to standard lost-comm rules. |
| **6. Runway Incursion** | Advanced | Instantly ordering a go-around on a blocked active runway. |
| **7. Blocked Runway Divert**| Advanced | Closing active runways, vectoring traffic to alternative airports. |
| **8. Cascading Conflicts** | Advanced | Resolving severe intersecting arrival routes. |
| **9. Storm Reroute Chaos** | Chaos 😈 | Extreme rerouting around active thunderstorms. |
| **10. Heavy Traffic Stress** | Chaos 😈 | Maximum airspace density testing limit. |
