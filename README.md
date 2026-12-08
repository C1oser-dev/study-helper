# Study Helper · 课程学习辅助工具

一个 Chrome 扩展，用于统一管理多平台网课的学习过程：
课程目录整理、学习进度记录、章节内容索引、测验题目归档与复习。

支持 **智慧树（翻转课 / 共享课 / AI 智课）**、**雨课堂**、**学习通**。

装好后目标站点右下角出现面板，选课程 → 扫描 → 开始。

把重复的机械操作（翻目录、记进度、抄题目）交给工具，把时间留给真正的学习。

## 功能对照

| 平台 | 模块 | 能力 | 状态 |
|---|---|---|---|
| 智慧树 | 翻转课（Hike） | 课程目录与进度同步 | 已支持 |
| 智慧树 | 共享课 | 学习进度记录 | 已支持 |
| 智慧树 | AI 智课 | 章节与进度同步 | 已支持 |
| 智慧树 | 章节测验 / 见面课测验 | 题目归档 + 答案整理（导出/导入） | 已支持 |
| 智慧树 | 知识点掌握度 | 知识点自测练习（可反复重做） | 已支持 |
| 智慧树 | 成绩分析 | 只读解析：各维度权重与当前得分 | 已支持 |
| 雨课堂 | — | 播放器时间轴接管 | 实验性 |
| 学习通 | — | 播放器加速 | beta |

> **进度同步**：调用平台自身的进度上报接口，避免长时间挂着播放器。
> **题目归档**：把测验题目和选项结构化导出，便于整理成个人复习资料。
> **知识点自测**：知识点题目可反复练习，取最近一次结果。

## 用途说明

本工具面向**个人学习管理**：

- 集中查看自己选了哪些课、每门课有哪些章节和任务
- 记录学习进度，避免漏看漏做
- 把测验题目整理成结构化的复习资料，方便考前回顾
- 查看课程成绩的构成方式，了解自己在哪些维度还有提升空间

请仅用于自己已注册的课程，并遵守所在学校与平台的使用规定。


## 安装

1. `chrome://extensions` → 打开右上角**开发者模式**
2. 点**加载已解压的扩展程序** → 选择本目录（里面能直接看到 `manifest.json`）
3. 打开目标站点，**刷新页面**

> ⚠️ 扩展目录里**不能有下划线开头的文件**（`_xxx`），Chrome 保留给系统用，会导致整个扩展加载失败。

---

## 使用位置（很重要）

| 平台 | 必须打开 |
|---|---|
| 智慧树 翻转课 | `www.zhihuishu.com` / `onlineweb.zhihuishu.com` |
| 智慧树 共享课 | `studyvideoh5.zhihuishu.com` 或 `studyh5.zhihuishu.com` |
| 智慧树 AI 智课 | `hike-teaching-center.polymas.com` 的**课程页**（地址栏要含 `agent-course-full/...`） |
| 智慧树 章节测验 | `onlineexamh5new.zhihuishu.com` 的**答题页**（地址栏要含 `dohomework/...`） |
| 智慧树 知识点掌握度 | `studywisdomh5.zhihuishu.com` 的**热力图页**（`/study/mastery?recruitAndCourseId=...`） |
| 智慧树 成绩分析 | `stuonline.zhihuishu.com` 的成绩报告页（`/stuLearnReportNew/index?...`） |
| 雨课堂 | `www.yuketang.cn` |
| 学习通 | `mooc2-ans.chaoxing.com` |

共享课必须在 `studyvideoh5` 域下操作——其它域 `SameSite=Lax` 不发送会话 cookie，接口会 401。

## 架构

```
core.js                 面板 UI + 适配器注册 + 任务调度
inject-main.js          MAIN world：改写 HTMLMediaElement 时间轴（虚拟时钟用）
inject-exam.js          MAIN world：抓 doHomework 响应（题干只能从这里拿）
inject-mastery.js       MAIN world：抓 queryMasteryNodeInfo（知识点树）
boot.js                 CDN 403 救活（雨课堂）
adapters/
  polymas.js            智慧树 AI 智课     进度同步
  zhihuishu-share.js    智慧树 共享课       进度同步
  zhihuishu-exam.js     智慧树 章节测验     题目归档
  zhihuishu-mastery.js  智慧树 知识点掌握度  知识点自测
  zhihuishu-grade.js    智慧树 成绩分析     只读解析
  zhihuishu.js          智慧树 翻转课       进度同步
  yuketang.js           雨课堂             虚拟时钟
  chaoxing.js           学习通             播放器加速
```

### 适配器契约

```js
SH.register({
  id, name,
  priority,                       // 同域名多适配器时取高者
  hosts: [/regex$/],              // 匹配 location.hostname
  tip,                            // 面板底部说明
  async ready(),                  // 是否已登录 / 页面就绪
  async courses(),                // → [{ id, name, meta }]
  async tasks(courseId, keyword), // → [{ name, total, done, ... }]
  async run(task, onTick),        // → { ok, note }
  async finish()                  // 可选：队列跑完后收尾（考试提交用）→ { ok, note }
});
```

---

## 各平台技术要点

### 1. 智慧树 共享课（最复杂）

**加密**：AES-CBC，`iv = 1g3qqdh4jvbskb9x`

| 用途 | 密钥 |
|---|---|
| 课程列表 `queryShareCourseInfo` | `7q9oko0vqb3la20r` |
| 其它全部接口 | `azp53h0kft7qi78q` |

请求体 `secretStr = base64(AES(JSON))` + 明文 `dateFormate`（毫秒时间戳）。

**签名**：`ev`（字段名 `sdsew`）= 把参数数组用 `;` 连接，逐字符 XOR 循环密钥 `zzpttjd`，每字符输出 **2 位 hex**。

```js
// 注意：不是补零到 4 位。python 的 tmp[-4:] 对 2 位 hex 等于原样输出
let h = x.toString(16);
if (h.length < 2) h = '0' + h;
ev += h.slice(-4);
```

**坑 1：叶子课（`ishaveChildrenLesson = 0`）的 `lessonVideoId` 必须是 `0`**

```js
// 有子集的课
lessonVideoId = videoSmallLessons[i].id
// 叶子课
lessonVideoId = 0
```

签名数组第三位同理：

```js
[recruitId, lessonId, /* 叶子课填 0 */ lvId, videoId, chapterId,
 '0', delta, played, HMS, uuid + 'zhs']
```

传课节 id 会**验签失败**，服务端报 `421 该账号无权限`——很容易误判成真的没权限。

**坑 2：进度存在两个地方**

```js
// 有子集的课 → lv[smallLessonId]
// 叶子课     → lesson[lessonId]
done = Math.max(lv[lvId]?.studyTotalTime || 0, lesson[lessonId]?.studyTotalTime || 0)
```

只读 `lv` 会以为叶子课没刷上。

**坑 3：`queryStuyInfo` 的 `lessonVideoIds` 里不能出现 `0`**

一旦包含 0，整个查询返回 `null`，所有进度读成 0。

**坑 4：页面校验**

| 码 | 含义 | 处理 |
|---|---|---|
| `-12` | 需要滑块验证（**粘性**，只能人工过一次） | 页面上播放一次视频触发验证码，点对后立刻解锁 |
| `-10` | 疑是多窗口观看（同号在别处播放） | 降速 + 退避重试 |
| `-8` | 学习总时长下降了 | 从服务端实际进度继续，不要从 0 报 |

实测节奏：`-12` 解锁后一次能跑 38–47 集；间隔 2.5 秒 + 失败退避可基本避开 `-10`。

### 2. 智慧树 AI 智课（最简单）

**没有加密，没有签名**，普通 JSON：

```http
POST https://cloudapi.polymas.com/student-course/study/student/record/report
Content-Type: application/json

{
  "startWatchTime": 0,
  "endWatchTime": 796,
  "startDate": "2026-12-07 15:28:07",
  "endDate":   "2026-12-07 15:28:37",
  "studyTotalTime": 796,
  "clientType": "Windows",
  "courseId": "GnxX4BOMXyhgv3ypO3xq",
  "resourceId": "ixUCz16p2m"
}
```

服务端**不校验真实播放时长**，报多少认多少，一次请求一集直接 100%。

课程页 URL 里带着全部需要的 id：

```
/agent-course-full/{courseId}/{libraryFolderId}/{resourceId}/{classId}/stu/study
```

`queryTree` 不强制要 `term`，课程名从 `basic-course/course/getCourseInfo` 取。

### 3. 智慧树 翻转课

`md5` 签名（`SALT = o6xpt3b#Qy$Z`），上报接口 `hike-teaching.zhihuishu.com/stuStudy/saveStuStudyRecord`，返回的 `rt` 就是服务端确认后的新进度，直接拿来迭代。

### 4. 智慧树 章节测验 / 见面课测验（坑最多）

独立站点 `onlineexamh5new.zhihuishu.com`，接口在 `studentexam-api.zhihuishu.com`，和课程学习完全两套系统。

#### 4.1 题干不在 DOM 里 —— 只能从页面请求获取

题干由 `dynamic-fonts` 组件**用 canvas 绘制**，DOM 里是空壳：

```html
<div class="subject_describe dynamic-fonts">
  <div><div></div><!----></div>
</div>
```

`innerText` / `textContent` / `innerHTML` 全是空。**截图能看见，程序读不到。**

唯一可靠来源是 `doHomework` 接口的响应体：

```http
POST https://studentexam-api.zhihuishu.com/studentExam/gateway/t/v1/student/doHomework
Content-Type: application/x-www-form-urlencoded

secretStr=<base64(AES(JSON))>
```

响应里 `rt.examBase.workExamParts[].questionDtos[]` 有明文：

```js
{
  name: '<p>这门课与传统学习方式有哪些不一样？</p>',   // 题干 HTML
  questionType: { name: '多选题' },
  questionOptions: [
    { id: 521435395, content: '<p>有很多理论</p>' },     // id 稳定，顺序随机
    ...
  ]
}
```

`secretStr` 用 AES 加密，**密钥未公开**，没法自己构造请求。所以只能在页面发请求时抓响应——
这就是 `inject-exam.js` 存在的原因：它必须在 `document_start` 注入 MAIN world，
抢在页面之前包好 `XMLHttpRequest.prototype.open/send` 和 `window.fetch`。

> 试过猜路径直接调接口：`answer/submit` 存在但需要加密 payload（报
> `NullPointerException`），`answer/submitStudentAnswer` 等 7 个候选全是 404。

#### 4.2 选项顺序随机 —— 按内容匹配，不能按下标

页面明示：

> 提示：选择题选项顺序为随机排列，若要核对答案，请以选项内容为准

同一个 optionId 在不同次打开时可能显示在 A/B/C/D 任意位置。所以：

- ✅ 题库按**选项内容文本**存，回填时按内容找
- ✅ 定位用 `input[value="<optionId>"]`（这个稳定）
- ❌ 绝不能按 A/B/C/D 或 `options[0]` 存答案

#### 4.3 一题一页，点「下一题」才保存

试卷 11~15 题**全部渲染在 DOM 里**（`.examPaper_subject`），但只显示一题。
点「下一题」时保存当前题，翻页；最后一题按钮变成「保存」。

```js
const blocks = document.querySelectorAll('.examPaper_subject');  // 全部题块
// 每题：在 blocks[i] 内找 input[value=optionId] 的祖先 .nodeLab 并点击
// 然后点「下一题」保存 → 自动翻页
```

**关键教训**：如果只填 DOM 不点「下一题」，答案一条都不会存。
曾有一整章出现这种情况：答案都填对了，但保存请求没有生效，最后只落库了第 1 题。

#### 4.4 提交要用真实鼠标事件

选答案、点「下一题」：`dispatchEvent(new MouseEvent(...))` 就够。

但**提交确认弹窗的「确定」按钮**只认真实输入事件。在扩展里拿不到 `isTrusted: true`，
所以：

- 扩展的 `finish()` 用 `realClick()`（mousedown + mouseup + click 完整序列）
- 自动化脚本（CDP）用 `Input.dispatchMouseEvent` 才能稳定点中

#### 4.5 页面校验：滑块

保存答案时可能弹：

```
滑块验证未通过，不能答题
```

这是图片点选验证码（如「请点击蓝色小写 j」）。**一旦出现，后续所有保存请求全部失败**，
但界面不会阻止你继续答题——很容易答完一整套却只存上 1 题。

`zhihuishu-exam.js` 的处理是**检测到就立刻中止**，并检查 `.el-message` 文本：

```js
const blocked = () => Array.from(document.querySelectorAll('.el-message'))
  .some(e => /滑块|验证未通过|异常/.test(e.innerText));
```

**降低触发率的两个参数**（同一份答案、同一个测验的对照实验得出）：

| 参数 | 值 | 说明 |
|---|---|---|
| 每题间隔 | **≥ 2.2 秒** | 1.6 秒会触发滑块，2.2 秒全程无触发 |
| 选项点击后等待 | **200 毫秒** | 让页面状态同步完成再判定是否勾上 |

每存一题就调一次 `blocked()`，命中即停。宁可少答几题，也不要整卷作废。

#### 4.6 「检测到异常脚本」提示的含义

会弹这个警告：

> 检测到异常脚本，为保证您正常答题，请您关闭插件，刷新页面后重新答题！

实测结论：**这个警告本身不阻断提交**。弹出警告后提交依然生效，结果以「已提交」列表为准。
真正阻断的是滑块验证。

> 教训：当时看到警告以为被拦了，白折腾两轮才确认提交已经成功。
> **判断是否提交成功，看「作业考试 → 已提交」列表，不要看警告。**

#### 4.7 章测试可以重做

共享课章测试**每章 3 次重做机会，取最后一次成绩**，做完立即出分。
期末考试（`在线考试`）只有一次机会，规则不同——别混。

#### 4.8 使用流程

```
1. 打开测验页（地址栏含 dohomework/...），刷新
2. 面板「扫描」→ 解析出题数和题名
3. F12 控制台执行 __SH_EXAM__.export()
   → 打印题目 JSON 并复制到剪贴板
4. 把 JSON 交给 AI / 自己作答，得到 { "题干": ["选项内容", ...] }
5. 控制台执行 __SH_EXAM__.import(答案对象)
6. 面板点「开始」→ 逐题填写、翻页保存
7. 队列跑完自动提交，面板日志显示得分
```

题库存在 `localStorage.sh_exam_bank_v1`，同一门课重复的题会自动命中，做第二遍不用再答。

#### 4.9 归档与回填的注意事项

测验题目的**选项顺序每次打开都会重新排列**，所以回填时只能按选项文本匹配，
不能记「选 B」这种位置信息。题库按题干文本做键，同一道题第二次出现能直接命中。

**提交节奏对成功率影响很大**（同一个测验、同一套答案的两次对照）：

| 轮次 | 节奏 | 结果 |
|---|---|---|
| 第一次 | 每题间隔 1.6s，不检查页面提示 | 只有第 1 题落库 |
| 重做 | 每题间隔 **2.2s**，每存一题检查 `.el-message` | 全部落库 |

结论：**间隔 2.2 秒 + 每题后检查提示**是稳定配置。间隔太短时，
后续保存会被静默丢弃，页面看起来却一切正常。

差异全在页面校验上：第一次滑块弹出后，后续 9 题的保存请求静默失败，界面照常翻页，
看不出任何异常；等提交时才发现只有第 1 题算分。

**结论：慢一点 + 每题查页面提示，比一次冲完靠谱得多。**

重做入口在「作业考试 → 已提交 → 对应测验 → 申请重做」。共享课章测试每章 3 次机会，
取最后一次成绩。

### 5. 平时分构成 —— 先看权重，再安排复习

共享课的 `成绩分析` 页（`stuonline.zhihuishu.com/stuonline/stuLearnReportNew/index?recruitId=&courseId=`）
把总成绩拆得很清楚，但**每门课的权重完全不同**，不看清就白干。

#### 5.1 两种常见的权重配置

**职业生涯规划——体验式学习**

```
总成绩(100) = 平时成绩(40) + 章测试成绩(20) + 期末考试成绩(40)

平时成绩(40) = 学习进度(20) + 学习习惯(5) + 我的互动(5) + 知识点掌握度(10)
章测试成绩   = 所有平时测试得分之和 ÷ 所有平时测试总分 × 20
期末成绩     = [期末分 ÷ 期末总分] × 100 × 40%
```

**大学与青年发展**

```
总得分(100) = 平时成绩(100) + 平时测试(0) + 见面课(0) + 期末(0)

平时测试成绩 = 所有平时测试得分之和 ÷ 所有平时测试总分 × 0   ← 乘数是 0
```

第二门课的章测试**做了也不计分**。如果按第一门课的经验去做，8 个单元测试（87 题）全白做。

`zhihuishu-grade.js` 就是干这个的：读规则卡，把 `×0` 这种坑标出来。

#### 5.2 各维度的可自动化程度

| 维度 | 分值 | 能否自动 | 说明 |
|---|---|---|---|
| 学习进度 | 20 | ✅ 进度同步 | 已实现 |
| 知识点掌握度 | 10 | ✅ **全自动** | 明文 DOM，可无限重做取最新 |
| 章测试 | 20 | ✅ 半自动 | 需外部提供答案 |
| 学习习惯 | 5 | ⚠️ 只能靠时间 | 连续 N 天 × 每天 ≥25 分钟 |
| 我的互动 | 5 | ⚠️ 不建议 | 有效性由系统判定，批量发有风险 |
| 见面课 | — | ❌ | 签到 + 现场，且常为 0/0 不计分 |
| 期末 | 40 | ❌ | 只能人工 |

#### 5.3 知识点掌握度：分值最高的一块

入口在成绩分析 → 知识点掌握度 → 「提升掌握度」，跳到独立站点：

```
热力图  studywisdomh5.zhihuishu.com/study/mastery?recruitAndCourseId=<secret>
答题页  studywisdomh5.zhihuishu.com/exam?name=<名称>&knowledgeId=<idHash>&idStr=<idStr>&recruitAndCourseId=<secret>
```

**关键：这里的题目是明文 DOM，不像章测试那样需要从页面请求获取。**

```html
<div class="exam-item">
  <ul class="question-item">
    <div class="quest-type">单选题</div>
    <div class="quest-title">
      <span class="option-index">1、</span>
      <p class="option-name">哪种心态可以帮助个体……？</p>
    </div>
    <label class="el-radio">
      <input type="radio" value="563570860">
      <span class="el-radio__label"><span>A. </span><span class="preStyle">开放的心态</span></span>
    </label>
  </ul>
</div>
```

5 道题全部渲染在 `.exam-item` 里，一次读完再统一提交。

`knowledgeId` / `idStr` 来自 `queryMasteryNodeInfo`（参数 `secretStr` 同样 AES 加密，
所以还是要 `inject-mastery.js` 抓响应）。节点树结构：

```js
data.nodeThemeRespVos[]          // 章
  .children[]                    // 知识点（children 为 null 的是叶子）
    { idHash, idStr, nodeName, freeExam, attrs }
```

`idHash` → URL 的 `knowledgeId`，`idStr` → URL 的 `idStr`。

规模参考：职业生涯规划 88 个知识点，每个 5 题（单选/多选/判断混合），约 440 题，值 10 分。

**三个必须知道的坑（都是实测踩出来的）**

**① 每次加载重新抽题**

每个知识点的题库大于 5 道，**每次进页面抽 5 题，题目和选项顺序都可能变**。

所以「先读一遍存起来 → 之后按选项下标批量提交」一定错位，会把答案填到别的题上。
必须**读题和作答在同一次页面会话里完成**（适配器就是这么写的）。

**② 提交没有确认弹窗**

点 `.submit` 直接返回 `提交成功` toast，不是 `.el-message-box`。等弹窗会白等。

```js
realClick(submit);
// 轮询 .el-message 找「提交成功」，同时兜住万一有弹窗的版本
for (let i = 0; i < 10; i++) {
  await sleep(600);
  const toasts = [...document.querySelectorAll('.el-message')].map(e => e.innerText.trim());
  if (toasts.some(t => /提交成功/.test(t))) break;
  const box = document.querySelector('.el-message-box, .el-dialog');
  if (box) { /* 点确定 */ break; }
}
```

**③ 分数向下取整，不是四舍五入**

| 平均掌握度 | 折算得分 |
|---|---|
| 93% | 9 分 |
| 95% | 9 分 |
| 96% 以上 | 10 分 |

所以只做一遍、平均值停在 93% 左右是拿不到这一档上限的。
想把这一维度做满，低分知识点需要重做，把平均值顶到 96% 以上。

**④ iframe 批量方案有上限**

想提速可以在同源页面里开 iframe 批量读题（实测可行，88 个知识点 2 分钟读完）。
但开太多会把渲染进程拖死，而且必须待在 `studywisdomh5.zhihuishu.com` 域下——
跨到 `stuonline` 就变跨域，`contentDocument` 直接读不到。

**要点**：单个知识点做到全对不难，难的是把全部知识点的平均值顶上去。低分知识点需要重做。

#### 5.4 学习习惯：无法加速，只能累积

页面显示「已规律学习 0 天 / 还需规律学习 16 天 / 建议学习时长 25 分钟」。

服务端按**真实日期 + 真实时长**判定，没有任何加速办法。只能设个定时任务每天挂 25 分钟，
连续熬到截止日。这是唯一一个「花钱买不到时间」的维度。

#### 5.5 使用顺序建议

```
1. 打开成绩分析页 → 面板「开始」→ 读规则，看各维度权重和当前分
2. 确认章测试乘数是不是 0（是的话别做章测试）
3. 同步学习进度（进度同步，最快拿满 20）
4. 练习知识点（明文题，值 10 分）
5. 章测试按需补分
6. 学习习惯从第一天就开始挂，别拖到最后
```

---

## 已知限制

- **共享课的虚拟时钟无效**：服务端按真实经过时间对账，虚拟 30 倍速跑 18 集只记了 90 秒。必须走进度同步。
- **随堂弹题**：共享课视频中间会弹题，进度同步可以绕开（不播视频就不会弹）。
- **AI 智课必须在课程页**：面板需要从 URL 解析 id。
- **课程总进度不等于 100%**：视频进度完成后，剩余百分比来自作业、考试、讨论、学习习惯分，这些无法自动完成。
- **章节测验是半自动的**：题干只能从接口抓，答案需要外部提供（AI 或人工）。扩展不内置答题能力，只负责抓题、填写、提交。
- **测验页的注入脚本会覆盖 `fetch`/`XHR`**：可能触发「检测到异常脚本」提示（实测不阻断提交），介意的话用完就刷新页面。
- **滑块验证无解**：出现后只能人工点一次，扩展会中止而不是硬闯。
- **学习习惯只能靠时间**：连续 N 天、每天 ≥25 分钟，服务端按真实日期判定，无加速手段。
- **掌握度需要题库**：题目能读，但答案要外部提供；题库与章测试共用 `sh_exam_bank_v1`。
- **成绩分析的规则卡不一定有**：老师没配的话只能从总分解里反推权重。

---

## 排错

面板不出现时，F12 Console 看日志：

```
[study-helper] content script loaded: <host> | frame: top
[study-helper] adapter registered: <id> | total: N
```

| 现象 | 原因 |
|---|---|
| 两行都没有 | 没刷新页面 / 扩展未启用 / 装错目录 |
| 只有第一行 | 适配器文件未加载 |
| 面板显示「不支持」 | 当前域名没有对应适配器 |

---

## 使用声明

本产品仅用于个人学习、安全研究与技术交流。本文内容严禁用于破坏、规避或绕过任何技术保护措施，严禁获取未授权数据、接口、密钥或内部信息，严禁对线上系统或第三方服务进行测试、攻击与干扰，严禁制作、传播、销售侵权或破解工具，一切法律责任与损失由使用者自行承担。

## License

MIT
