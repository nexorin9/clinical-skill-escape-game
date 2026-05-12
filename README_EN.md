# Clinical Skill Escape Room Challenge Game

Transform clinical cases into an escape room-style challenge game. Doctors draw cards to receive examination results, make diagnostic and treatment decisions within a time limit, with progressive story elements between levels, and automatically receive scoring and debrief skill weakness reports afterward.

Suitable for clinical skills training scenarios in medical affairs and training departments.

## Core Features

- **Decision Tree Challenges**: Each case contains multiple level nodes, with 2-4 decision options per level
- **Card Drawing Mechanism**: Simulates real clinical scenarios, obtaining examination results (blood tests, imaging, ECG, etc.) through card draws
- **Timed Challenges**: Each level has a time limit, testing doctors' rapid decision-making abilities
- **Scoring & Debrief**: Automatic generation of scores and weakness analysis reports after the game
- **Multiple Difficulty Levels**: Supports Easy / Normal / Hard three difficulty levels
- **Achievement System**: Unlock various achievements (such as "First Clear", "Zero Timeout", "All Correct", etc.)
- **Leaderboard**: Global ranking display by score/time

## Tech Stack

- **Backend**: Node.js / TypeScript
- **Database**: SQLite (better-sqlite3)
- **API**: Express.js + WebSocket
- **Frontend**: Vanilla HTML/CSS/JavaScript

## Quick Start

### Installation

```bash
npm install
npm run build
```

### CLI Mode

```bash
# View case list
npm start -- case list

# View case details
npm start -- case show acute-abdomen

# Start game
npm start -- game start --player <player_id> --case <case_id>

# View debrief
npm start -- game review --session <session_id>
```

### Web Mode

```bash
npm start
```

Then visit http://localhost:3000

## Project Structure

```
clinical-skill-escape-game/
├── src/
│   ├── cli/          # CLI entry point
│   ├── engine/       # Game engine core
│   ├── api/          # REST API + WebSocket
│   └── db/           # Database layer
├── cases/            # Clinical case JSON files
├── data/             # SQLite database
└── public/           # Web frontend resources
```

## Built-in Cases

- Acute Abdominal Pain (6 levels)
- Fever of Unknown Origin (7 levels)
- Chest Pain (5 levels)
- Dizziness (6 levels)
- Diabetic Ketoacidosis (8 levels)

## License

MIT

---

## Support the Author

If you find this project helpful, feel free to buy me a coffee! ☕

![Buy Me a Coffee](buymeacoffee.png)

**Buy me a coffee (crypto)**

| Chain | Address |
|-------|---------|
| BTC | `bc1qc0f5tv577z7yt59tw8sqaq3tey98xehy32frzd` |
| ETH / USDT | `0x3b7b6c47491e4778157f0756102f134d05070704` |
| SOL | `6Xuk373zc6x6XWcAAuqvbWW92zabJdCmN3CSwpsVM6sd` |
