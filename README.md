# 临床技能密室逃脱闯关游戏

将临床病例设计为密室逃脱式闯关游戏。医生抽牌获得检查结果，在限定时间内做出诊断和治疗决策，关卡间有剧情递进，事后自动评分和复盘输出技能弱点报告。

适用于医务科和培训科的临床技能培训场景。

## 核心功能

- **决策树闯关**：每个病例包含多个关卡节点，每关提供 2-4 个决策选项
- **抽牌机制**：模拟真实临床情境，通过抽牌获取检查结果（血常规、影像、心电图等）
- **计时挑战**：每个关卡设有时间限制，考验医生的快速决策能力
- **评分复盘**：游戏结束后自动生成分数和弱点分析报告
- **多难度梯度**：支持 Easy / Normal / Hard 三种难度
- **成就系统**：解锁各种成就（如「首次通关」「零超时」「全正确」等）
- **排行榜**：按分数/时间展示全球排名

## 技术栈

- **后端**：Node.js / TypeScript
- **数据库**：SQLite（better-sqlite3）
- **API**：Express.js + WebSocket
- **前端**：原生 HTML/CSS/JavaScript

## 快速开始

### 安装

```bash
npm install
npm run build
```

### CLI 模式

```bash
# 查看病例列表
npm start -- case list

# 查看病例详情
npm start -- case show acute-abdomen

# 开始游戏
npm start -- game start --player <玩家ID> --case <病例ID>

# 查看复盘
npm start -- game review --session <会话ID>
```

### Web 模式

```bash
npm start
```

然后访问 http://localhost:3000

## 项目结构

```
clinical-skill-escape-game/
├── src/
│   ├── cli/          # 命令行入口
│   ├── engine/       # 游戏引擎核心
│   ├── api/          # REST API + WebSocket
│   └── db/           # 数据库层
├── cases/            # 临床病例 JSON
├── data/             # SQLite 数据库
└── public/           # Web 前端资源
```

## 内置病例

- 急性腹痛（6 关卡）
- 发热待查（7 关卡）
- 胸痛（5 关卡）
- 头晕（6 关卡）
- 糖尿病酮症酸中毒（8 关卡）

## 许可证

MIT

---

## 支持作者

如果您觉得这个项目对您有帮助，欢迎打赏支持！
Wechat:gdgdmp
![Buy Me a Coffee](buymeacoffee.png)

**Buy me a coffee (crypto)**

| 币种 | 地址 |
|------|------|
| BTC | `bc1qc0f5tv577z7yt59tw8sqaq3tey98xehy32frzd` |
| ETH / USDT | `0x3b7b6c47491e4778157f0756102f134d05070704` |
| SOL | `6Xuk373zc6x6XWcAAuqvbWW92zabJdCmN3CSwpsVM6sd` |
