# 班级小管家（纯前端智能体）

纯前端、零构建的「班级小管家」：以示例班级为场景，提供班级事务问答、长期记忆、记忆维护与遗忘、隐私脱敏、安全核验、用户隔离、本地密码登录、可选的在线模型与语音输入。无后端、无构建工具、无外部 CDN。

## 运行

直接双击 `index.html`，用 Chrome / Edge / Firefox 打开即可；也可以在当前目录启动本地静态服务器：

```bash
python -m http.server 8000
# 浏览器打开 http://localhost:8000/
```

数据只保存在当前浏览器的 `localStorage`。应用默认使用离线模式，不需要填写 API Key；在线增强和云端语音需在「设置」中自行填写密钥。

## 测试

```bash
npm test
# 等价于：node --test test/*.test.js
```

当前测试结果：5 项通过，0 项失败。测试覆盖哈希、PBKDF2、隐私脱敏与姓名/学号外发清洗。

## 预设演示账号

| 用户名 | 显示名 | 身份 | 初始密码 |
|---|---|---|---|
| `lujingxing` | 陆景行 | 学生，数学课代表 | `123456` |
| `sunianan` | 苏念安 | 学生，学习委员 | `123456` |
| `linxiaoman` | 林小满 | 学生，班长 | `123456` |
| `fangmingyuan` | 方明远老师 | 班主任（可信） | `123456` |

另有 `guest` 访客账号，无需密码。以上均为本地演示账号，首次使用后请在设置中修改密码。

## 目录结构

```text
index.html          应用外壳
styles.css          页面样式
js/utils.js         通用工具、哈希与 PBKDF2
js/preset.js        示例班级档案、账号与示例记忆
js/privacy.js       隐私脱敏
js/security.js      安全核验
js/store.js         本地存储与凭据
js/classinfo.js     班级档案查询与修改
js/memory.js        记忆引擎
js/engine.js        对话编排
js/online.js        可选在线模型
js/media.js         语音识别与媒体处理
js/ui.js            界面渲染
js/views.js         视图逻辑
js/app.js           应用入口
test/core.test.js   自动化测试
```

## 数据与脱敏说明

- 班级档案、学生与教师姓名、学号、示例账号均为合成数据，仅用于演示，不对应真实个人。
- 仓库不包含任何真实 API Key；在线增强和云端语音需要在设置页自行填写密钥。
- 测试中的手机号、身份证号与示例文本均为虚构测试数据。
