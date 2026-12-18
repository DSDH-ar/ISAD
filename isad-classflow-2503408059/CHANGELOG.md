# CHANGELOG

所有改动都以课程仓库 `DSDH-ar/ISAD` 的 `main` 分支为基线（`05-实施成果/baseline/` 保存了改动前的原文件，可直接 diff 对照）。

---

## v1.1.0 · 2026-12-18

**两项优化**：A1 名单导入健壮性、A4 答题统计增强。
**改动范围**：只改前端两个文件，不动云端表结构、不动 `app.js`、不动任何线上数据。

| 文件 | 改动前 | 改动后 | 说明 |
|---|---|---|---|
| `classflow.js` | 1143 行 | 1463 行（+320） | 核心改动，新增 5 个纯函数、改造 4 个既有函数 |
| `style.css` | 520 行 | 549 行（+29） | 仅末尾追加新类，不覆盖原有类 |
| `classflow-cloud.js` | 208 行 | 208 行（0） | **未改动**。答案列不下发的机制必须保持原样 |

---

### 一、A1 名单导入健壮性

#### 1. 新增 `validateRoster(rows, opts)` —— 校验核心

**改动原因**：v1.0 的 `parseRosterText()` 只做“猜分隔符 + 判表头 + 补齐列宽”，没有任何数据校验；`confirmImport()` 里虽有 `if(sid && seen[sid]) return;`，但那是**静默丢弃**——用户看不到哪一行被扔了、为什么扔。对应痛点 P1、P2。

**改动内容**：

- 学号必须是 8—12 位纯数字（`/^\d{8,12}$/`），不合规的行给出行号与原因；
- 同一份名单内学号重复，指出与第几行冲突；追加模式下与已有名单冲突时，原因单列为“与已有名单学号重复”；
- 专业为空填 `"未填写"`（`MAJOR_FALLBACK`），并单独计数；
- 整行空白不计入跳过数（边界处理）；
- 学号为空从“生成 `—N` 占位”改为“跳过并提示”——这是**有意的行为变更**，理由是占位学号本身就是脏数据，会让考勤统计对不上。

函数做成**纯函数**（不碰 DOM、不读全局状态），因此可以在 node 里直接测。

#### 2. 新增 `paintPreview(parsed)` —— 把校验结果画进预览

**改动原因**：校验结果必须让学生/教师**当场看见**，否则等于没做。

**改动内容**：问题行整行红底、行尾给“校验”列写明原因、顶部常驻汇总条（成功 / 跳过 / 专业未填写）、无合法行时“确认导入”按钮置灰。

#### 3. 新增 `currentMapping()`

**改动原因**：v1.0 在 `confirmImport()` 里现读下拉框的映射，而 `renderPreview()` 用的是 `guessMapping()` 的猜测值。**两处可能不一致**——用户改了映射，预览显示的是新映射，但校验仍按旧映射跑。

**改动内容**：一个函数统一读取当前映射，预览与确认都调它；下拉框加 `change` 监听，一改就重算。

#### 4. 改造 `confirmImport(parsed)`

**改动原因**：原实现静默跳过重复学号，用户不知道少了人。对应 FR-05。

**改动内容**：走 `validateRoster`；存在被跳过的行时弹 `confirm`，列出最多 10 条明细，让用户在“只导入合法行”和“取消回改”之间明确选一次；状态列仍沿用 v1.0 的规范化规则（非标准值归“正常”）。

#### 5. 改造 `renderPreview(parsed)` / `showImportSuccess(res, json)`

- `renderPreview` 拆成“建表头 + 调 `paintPreview`”两步，表格仍只渲染前 8 行（保留原有限制，避免百人名单卡顿），但**校验跑全量**；
- `showImportSuccess` 入参从 `added: number` 改为 `res: object`，结果页显示“✓ 成功 N 行 / 跳过 M 行 / 专业未填写 K 人”，并列出被跳过的行明细。

---

### 二、A4 答题统计增强

#### 6. 新增 `buildStat(rows, correctIndex)` —— 统计计算

**改动原因**：v1.0 的 `showStats()` 在函数体里内联算人数与占比，无法测试、无法复用、算不出正确率。

**改动内容**：抽成纯函数，返回 `{counts, total, pct, correctIndex, correctRate}`。`correctIndex` 为 `null` 时 `correctRate` 也为 `null`（表示“答案未知”），由界面决定怎么显示，**不在这里猜**。

#### 7. 新增 `csvOf(stat, meta)` + `downloadText(text, filename, mime)`

**改动原因**：v1.0 统计只能截图，进不了学情表。对应 FR-07。

**改动内容**：CSV 固定 5 列（题干 / 选项 / 人数 / 占比 / 正确率），带 UTF-8 BOM（Excel 中文不乱码），字段加引号并转义内部引号。文件名格式 `统计_题目{id}_{yyyymmdd}.csv`。

#### 8. 新增 `answerPut(qid, idx)` / `answerGet(qid)` / `answersLoad()`

**改动原因**：这是本期**最需要解释的一处设计**。`classflow-cloud.js` 的 `fetchQuestions()` 的 `select` 列表刻意不含 `answer_index`，答案不对学生下发。所以前端拿不到正确答案，`showStats()` 算不出正确率。

**改动内容**：教师发布题目成功、拿到 `id` 的那一刻，把 `id → answer_index` 写进本机 `localStorage`（键 `isad_classflow_answers_v1`）；统计时按 `id` 取回。

**为什么不改 `fetchQuestions`**：加一列 `answer_index` 等于把答案发给全班，会破坏原有的答案隔离设计。宁可牺牲“换设备后能看正确率”，也不动这道防线。

**代价（明写）**：换设备、清缓存后旧题正确率显示“不可用”，占比照常。

#### 9. 改造 `showStats(qid)`

**改动原因**：缺正确率、缺空状态、不能导出。对应 FR-06 / FR-08。

**改动内容**：
- 正确率与正确答案高亮（正确项 `cf-stat-right` 绿底）；
- 正确答案未知时显示“正确率不可用”，不伪造；
- 零作答时显示“暂无作答”空状态，导出按钮置 `disabled`（原实现会渲染一片空白列表）；
- 新增“导出 CSV”按钮，绑定在弹窗底部。

#### 10. 改造 `livePublish` 分支（在 `wireFoot()` 内）

**改动原因**：发布成功后要立刻缓存正确答案。

**改动内容**：`publishQuestion().then(rows => ...)` 里取 `rows[0].id` 调 `answerPut`；缓存失败时 `toast` 明确告知“统计时正确率会显示不可用”，不假装成功。

#### 11. 改造 `refreshTeacherList()`

**改动内容**：拉取题目列表时顺带把题干与选项记进 `state.qMap`，统计导出时不必再发一次请求。

#### 12. 改造 `window.ClassFlow` 导出对象

**改动内容**：追加 `validateRoster`、`buildStat`、`csvOf`、`answerPut`、`answerGet` 五个字段，供 `tests/` 与课堂演示时在控制台核对。

---

### 三、样式

#### 13. `style.css` 末尾追加 29 行

新增类：`.cf-check-summary`、`.cf-check-list`、`.cf-row-bad`、`.cf-cell-reason`、`.cf-cell-ok`、`.cf-major-missing`、`.cf-skip-box`、`.cf-rate-row`、`.cf-rate`、`.cf-rate-unknown`、`.cf-stat-right`、`.cf-empty-stats`。
**只新增，不修改任何既有规则**，保证 v1.0 的视觉不回归。

---

### 四、验证

#### 命令 1：语法检查（对应 NFR-07）

```
node --check src/classflow.js       → 退出码 0，通过
node --check src/classflow-cloud.js → 退出码 0，通过
```

#### 命令 2：自动化测试（17 条）

```
cd 05-实施成果
node tests/test-suite.js
```

结果：**合计 17 条，通过 17 / 失败 0**（输出存于 `tests/latest-result.txt`）。

| 编号 | 覆盖需求 | 结果 |
|---|---|---|
| TC-01 ~ TC-08、TC-13 | FR-01 ~ FR-05（重复学号、格式校验、专业兜底、汇总、追加冲突、不误判、空学号、空白行） | 全 PASS |
| TC-09 ~ TC-12 | FR-06 ~ FR-08（正确率、CSV 五列、空状态、BOM） | 全 PASS |
| TC-R1 ~ TC-R4 | 回归（12 个入口函数仍在、无 console 残留、无令牌字面量、JSON 字段口径未变） | 全 PASS |

#### 命令 3：浏览器实测（截图见 `screenshots/`）

```
node sandbox/server.js
打开 http://localhost:8765/sandbox/test.html
```

| 场景 | 结果 | 截图 |
|---|---|---|
| 导入 8 行含 3 类错误的名单 | 成功 5 / 跳过 3 / 专业未填写 1，行号准确，红底高亮 | `01-名单校验预览.png` |
| 确认只导入合法行 | 结果页汇总正确，被跳过 3 行逐条列出 | `02-导入完成汇总.png` |
| 教师端查看 10 份作答 | 正确率 60%、正确答案 B 绿底、A2/B6/C1/D1 占比正确 | `03-答题统计正确率.png` |
| 零作答 | 显示“暂无作答”，导出按钮置灰 | `04-零作答空状态.png` |
| 导出 CSV | 文件名 `统计_题目1_20261218.csv`，BOM = `EF BB BF`，5 列 4 行 | `05-导出的统计CSV.csv` |

云端相关验证全部使用 `sandbox/mock-cloud.js` 本地 mock，**未对线上生产数据执行任何写入或删除**。

#### 命令 4：人工回归（v1.0 五类功能）

| 功能 | 操作 | 结果 |
|---|---|---|
| 名单导入 | 粘贴 → 解析 → 确认 | 正常，且新增校验生效 |
| 考勤标记 | 名单页改状态、填备注 | 正常，汇总数字随动 |
| 上传 | 打开上传面板 | 面板正常弹出（未实际提交，见下） |
| 弹幕 | 点“弹”开启/关闭 | 正常 |
| 练习 | 点“练” | 正常，九章入口齐全 |

**未做真机上传验证**：上传会写入真实仓库并要求 PAT，按题干 1.2 的红线，本期不执行。`03 §4.3` 中记录的 `GH_API` 指向 `DSDH-Python/ISAD`、与教材实际仓库 `DSDH-ar/ISAD` 不一致的问题，因此仍**待验证**，未作为“已确认缺陷”写入本表。

---

### 五、本期未实现的改动

见 `04-详细设计.md` §5。摘要：FR-09 ~ FR-14 全部未实现，其中 FR-09、FR-10 是 Should 级，FR-12、FR-14 是 Could 级；FR-13 属未选的 A2。

---

## 回滚方法

任一改动出问题，用基线文件覆盖即可，不需要动云端：

```
cp 05-实施成果/baseline/classflow.js     05-实施成果/src/classflow.js
cp 05-实施成果/baseline/style.css        05-实施成果/src/style.css
```

或直接把仓库两个文件 `git checkout` 回上一版 commit。改动只在两个文件内，回滚不需要数据迁移。