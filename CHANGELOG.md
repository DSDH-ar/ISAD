# CHANGELOG · ClassFlow 增强版

> 版本规范：语义化版本 `MAJOR.MINOR.PATCH`；commit 前缀 `feat / fix / docs / test / refactor`。

## [1.1.0] - Week 15 — 任务A改进（D5）

### Added（新增）
- feat(roster)：新增 src/roster-hardening.js，实现名单健壮性校验与学号 SHA-256 脱敏（A1，对应 FR-01/FR-05、US-1）。
- feat(auth)：新增 src/auth-hardening.js，实现口令哈希 + 服务端校验 + 一次性课堂码（A3，对应 US-2、NFR-03、D4 §4.1）。
- test：新增 selftest.js（7 条）与 contract-test.js（6 条），node --check 与运行全部通过（退出码 0）。
- docs(D4)：新增 04-详细设计.md，含 ER 图、完整 DDL、两张时序图、状态图、安全与公平性设计。

### Changed（变更）
- refactor：采用叠加式模块，未改动 classflow.js / classflow-cloud.js 原函数与五类主线功能（成果不破坏现有功能）。

### Fixed（修复）
- fix(evidence)：D1 证据按真实源码回填行号，纠正 P2 为"前端弱口令、非安全鉴权、可绕过"。

### Security（安全）
- feat(auth)：教师凭据由明文比对改为摘要 + 服务端校验，前端源码凭据明文命中数 0（对应一票否决第 3 条）。

## [1.0.0] - Week 14 — 设计阶段（D1–D3）

- docs(D1)：规划与可行性（5 痛点、MoSCoW、四维可行性、风险与里程碑）。
- docs(D2)：需求分析（13 用例、6 用户故事、FR-01~12、7 条 NFR、追踪矩阵）。
- docs(D3)：总体设计（架构图、模块图、技术论证、接口清单，签名按真实源码核实）。
