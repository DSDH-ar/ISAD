# CHANGELOG

> 项目：`isad-classflow-2503408051`　分支：`dev/2503408051`  
> 基线：教师发放仓库 DSDH-ar/ISAD（ClassFlow v1.0 模糊原型）

## [1.1.0] - 2026-12-11 — 期末上机：ClassFlow 优化与完善

### 改动文件

| 文件                                     | 改动                                                                                                                                                               | 原因                     |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| `classflow.js`                         | 新增 `validateRosterRows()` 纯函数；重写 `confirmImport()`/`showImportSuccess()`/`renderPreview()`；增强 `startLiveSync()`、`showStats()`；新增 `exportStatsCsv()`；更新教师口令 UI 说明 | 实现 A1/A2/A4 与 A3 的前端部分 |
| `classflow-cloud.js`                   | 明文口令 `teacherCode` 改为 `teacherCodeHash`（SHA-256）；新增同步 `sha256Ascii()`；重写 `poll()`（串行调度/失败降级/可见补拉/防叠加）；导出新接口                                                      | 实现 A2/A3 的数据层部分        |
| `05-实施成果/modules/classflow-enhance.js` | 新增：课堂数据入仓 `archiveClassroomData()`、脱敏 `maskSid()`、可复现随机点名 `reproducibleRandomPick()`                                                                             | A5 自拟改进（方向 1、2）        |
| `05-实施成果/tests/run-tests.js`           | 新增自动化测试（15 项）                                                                                                                                                    | 加分项：自动化测试脚本            |

### 关键技术决策

- **教师凭据**：源码仅存 SHA-256 摘要，运行期摘要比对，控制台/源码不含明文；明确标注"非服务端鉴权"的安全边界。演示课堂码 `CF-TEACH-2026`（仅文档说明，不入源码）。
- **同步可靠性**：`setInterval` 改为递归 `setTimeout` 串行调度，加 `running` 守卫杜绝定时器叠加；连续失败 3 次降级并退避至 6s，恢复自动回调；`visibilitychange` 可见时补拉；本地 `seenDm` 按 id 去重。
- **数据边界**：所有云端相关验证均用纯函数 + 本地内存，未对线上云端生产数据执行任何写入/删除。

### 验证命令与结果

```
node --check classflow.js              → 通过
node --check classflow-cloud.js        → 通过
node --check 05-实施成果/modules/classflow-enhance.js → 通过
grep "isad-teacher-2026" 两个源码文件   → 无匹配（明文已移除）
node 05-实施成果/tests/run-tests.js    → 通过 15/15，失败 0
```

详见 `05-实施成果/tests/test-results.txt`。

### 选题 → 评分点对应

本组选题为「课堂数据入仓 + 公平考核增强 + 互动可靠性」，覆盖第二节重点方向 1、2。  
A1–A5 完成 5 项（基础 2 项计 16 分，其余 3 项计入加分，见 `02-需求分析.md` 选题对应说明）。
