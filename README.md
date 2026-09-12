# EDUFLOW AI

> **Professional AI-powered education scheduling platform**
> *"Ma'lumotni bering. Jadvalni AI o'zi tuzadi."*

## Overview

EduFlow AI is a next-generation desktop application for educational institutions that combines professional timetable management with AI-powered automation. Built with Tauri 2, React, and Rust for maximum performance and reliability.

### Key Features

- 🤖 **AI-Native** — Natural language commands, automatic data import, intelligent optimization
- 📋 **Professional Scheduling** — Constraint-based scheduling with optimization engine
- 🖥️ **Modern Desktop** — Premium UI with drag-and-drop, dark/light themes
- 📴 **Offline-First** — Full functionality without internet (local AI with Ollama)
- 📊 **Smart Import** — Excel, CSV, PDF, images — AI understands any format

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Desktop | Tauri 2 |
| Frontend | React, TypeScript, Vite, Tailwind CSS, shadcn/ui |
| State | Zustand |
| Backend | Rust, Tokio, SQLx |
| Database | SQLite |
| AI | Ollama (local), Cloud AI adapters |

## Project Structure

```
eduflow/
├── apps/desktop/          # Tauri desktop application
│   ├── src/               # React frontend
│   └── src-tauri/         # Rust backend
├── crates/                # Shared Rust crates
│   ├── eduflow-common/    # Shared utilities
│   ├── eduflow-domain/    # Domain entities
│   ├── eduflow-database/  # Database layer
│   ├── eduflow-scheduler/ # Scheduling engine
│   ├── eduflow-optimizer/ # Optimization engine
│   ├── eduflow-constraints/ # Constraint system
│   ├── eduflow-conflict/  # Conflict detection
│   ├── eduflow-ai/        # AI integration
│   ├── eduflow-import/    # Data import
│   ├── eduflow-export/    # Data export
│   └── ...
├── migrations/            # SQL migrations
└── tests/                 # Integration tests
```

## Development

### Prerequisites

- [Rust](https://rustup.rs/) (1.77+)
- [Node.js](https://nodejs.org/) (20+)
- [Tauri CLI](https://v2.tauri.app/start/prerequisites/)

### Setup

```bash
# Install dependencies
cd apps/desktop
npm install

# Run development
npm run tauri dev

# Build production
npm run tauri build
```

## License

MIT
