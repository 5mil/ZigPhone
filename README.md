# Zigline — Multi-Environment Contact Center Platform

Zigline is a high-density omnichannel contact center console and real-time gateway paired with a cross-target **Zig** client codebase for **Windows (Raylib)**, **WebAssembly (Mach WebGPU / Emscripten)**, and **Android (NDK / JNI)**.

## Environments Included in This Repository

| Environment | Location | Stack |
| --- | --- | --- |
| **Web Console** | `src/` | React 19, TypeScript, Tailwind CSS v4, Vite |
| **Gateway & API Server** | `server.ts` | Express + WebSocket (`/ws`), atomic JSON persistence, REST API |
| **Shared Zig Core** | `zig/core/` | Zero-dependency agent FSM, ACD matcher, IVR evaluator, JSON wire protocol |
| **Windows Desktop** | `zig/clients/windows_raylib/` | `raylib-zig` immediate-mode UI + keyboard shortcuts + audio ring buffer |
| **WebAssembly** | `zig/clients/wasm_mach/` | Mach WebGPU freestanding WASM module + Emscripten bridge + JS `/ws` host |
| **Android Client** | `zig/clients/android_ndk/` | ARM64 Zig shared library + Gradle Kotlin DSL + foreground call service |
| **CI/CD & Container** | `.github/workflows/`, `Dockerfile` | GitHub Actions matrix builds + multi-stage production Docker image |

## Quick Start (Web + Gateway Server)

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. The Express server mounts Vite in development and exposes live WebSocket synchronization on `ws://localhost:3000/ws`.

### Production Docker

```bash
export ZIGLINE_API_TOKEN="your-strong-random-token" # optional for private deployments
docker compose up --build -d
```

### Server Endpoints

- `GET /api/health` — Unauthenticated liveness probe with queue depth and connected client count.
- `GET /api/state` — Returns full authoritative contact center state.
- `POST /api/action` — Applies a validated action envelope (same schema as `/ws`).
- `GET /api/config/export` / `POST /api/config/import` — Backup and restore JSON configuration.
- `WS /ws` — Real-time bidirectional state sync across web tabs and native Zig clients.

## Building Native Zig Targets

```bash
cd zig

# Run unit tests for core state machine, ACD router, IVR evaluator, wire encoder, and gateway backoff
zig build test

# Build Windows Desktop executable
zig build -Dtarget=x86_64-windows-gnu -Doptimize=ReleaseFast
# Pass -Denable-raylib=true after fetching raylib-zig into build.zig.zon

# Build WebAssembly (Mach WebGPU freestanding host)
zig build -Dtarget=wasm32-freestanding -Dwasm-backend=mach_webgpu -Doptimize=ReleaseSmall

# Build WebAssembly (raylib-zig Emscripten callback bridge)
zig build -Dtarget=wasm32-emscripten -Dwasm-backend=raylib_emscripten

# Build Android ARM64 shared library
zig build -Dtarget=aarch64-linux-android -Doptimize=ReleaseSafe
```

## Security Notes

- Keep `ZIGLINE_API_TOKEN` in server environment variables (never in browser `VITE_` vars or source code).
- When `ZIGLINE_API_TOKEN` is configured, all `/api/*` mutation/state routes and `/ws` upgrades enforce constant-time bearer token verification.
- Cross-origin browser WebSocket upgrades are restricted to same-host origins while allowing origin-less native desktop and mobile Zig clients.
