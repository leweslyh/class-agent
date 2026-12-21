/* ============================================================
 * config.js — 班级小管家 · 预设数据与常量
 * 独立应用：详细班级档案、用户、预置记忆、策略默认值
 * ============================================================ */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else { root.CK = root.CK || {}; root.CK.Config = factory(); }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var DEFAULT_CLASS_INFO = {
    school: "阳光小学",
    className: "五年级（2）班",
    shortName: "五（2）班",
    slogan: "快乐学习，天天向上",
    motto: "今日事今日毕，每天进步一点点",
    classSize: "42 人（男生 22 人，女生 20 人）",
    classroom: "教学楼三楼 305 教室",
    established: "2024 年 9 月",
    teacher: "王老师（班主任，教语文）",
    teacherOffice: "教学楼三楼 302 办公室",
    teacherOfficeHours: "周二、周四午休 12:40—13:10",
    channel: "班级事务在教室后墙“班级公告栏”和班级群同步发布；成绩和个人评语只单独发给家长，不在群里公布。",
    theme: "本月班级主题是“专注与友善”，全班共读《草房子》，优秀读书卡贴在教室后墙“成长园地”。",
    routine: [
      { time: "07:50", event: "到校" },
      { time: "08:00—08:20", event: "早读" },
      { time: "08:30—09:10", event: "第一节课" },
      { time: "09:20—10:00", event: "第二节课" },
      { time: "10:00—10:30", event: "大课间（跑操、广播操）" },
      { time: "10:30—11:10", event: "第三节课" },
      { time: "11:20—12:00", event: "第四节课" },
      { time: "12:00—12:40", event: "午餐" },
      { time: "12:40—13:30", event: "午休" },
      { time: "13:40—14:20", event: "第五节课" },
      { time: "14:30—15:10", event: "第六节课" },
      { time: "15:20—16:00", event: "课后时光（周一阅读、周二答疑、周三社团、周四劳动、周五读书分享）" },
      { time: "16:00—16:30", event: "整理与值日" },
      { time: "16:30", event: "放学（周五 15:40 放学）" }
    ],
    timetable: {
      periodTimes: [
        { name: "第一节课", time: "08:30—09:10", part: "上午" },
        { name: "第二节课", time: "09:20—10:00", part: "上午" },
        { name: "第三节课", time: "10:30—11:10", part: "上午" },
        { name: "第四节课", time: "11:20—12:00", part: "上午" },
        { name: "第五节课", time: "13:40—14:20", part: "下午" },
        { name: "第六节课", time: "14:30—15:10", part: "下午" }
      ],
      days: [
        { day: "周一", subjects: ["语文", "数学", "英语", "体育", "音乐", "班会"] },
        { day: "周二", subjects: ["数学", "语文", "科学", "美术", "英语", "自习"] },
        { day: "周三", subjects: ["英语", "数学", "语文", "科学", "信息技术", "阅读"] },
        { day: "周四", subjects: ["语文", "数学", "科学", "体育", "美术", "劳动"] },
        { day: "周五", subjects: ["数学", "英语", "语文", "音乐", "劳动实践", "阅读"] }
      ]
    },
    duty: {
      days: [
        { day: "周一", students: ["小红", "小明"] },
        { day: "周二", students: ["小刚", "小丽"] },
        { day: "周三", students: ["小华", "小美"] },
        { day: "周四", students: ["小强", "小芳"] },
        { day: "周五", students: ["小杰", "小雨"] }
      ],
      rule: "按学号顺序轮流，每天 2 人，一周轮换一次。第一人擦黑板、整理讲台；第二人扫地、倒垃圾，并负责关灯、关窗、关投影。值日生 16:00 开始，16:30 前完成并请班主任检查。"
    },
    monitors: [
      { role: "班长", name: "小华", duty: "统领班务，早读领读，老师不在时维持纪律" },
      { role: "副班长", name: "小芳", duty: "协助班长，负责点名与请假登记" },
      { role: "学习委员", name: "小美", duty: "统计各科作业，组织“一帮一”学习互助" },
      { role: "劳动委员", name: "小强", duty: "安排值日检查，管理清洁工具" },
      { role: "体育委员", name: "小杰", duty: "整队、领操，管理体育器材" },
      { role: "生活委员", name: "小雨", duty: "管理班费与饮水，维持午餐秩序" },
      { role: "文艺委员", name: "小丽", duty: "组织班会节目，负责黑板报" },
      { role: "语文课代表", name: "小红", duty: "早读前收齐语文作业并登记" },
      { role: "数学课代表", name: "小明", duty: "早读前收齐数学作业并登记缺交名单" },
      { role: "英语课代表", name: "小刚", duty: "收齐英语作业，带领早读英语" },
      { role: "科学课代表", name: "小美", duty: "收发科学学具，协助实验课准备（兼）" },
      { role: "图书管理员", name: "小芳", duty: "图书角借阅登记与整理（兼）" }
    ],
    teachers: [
      { subject: "语文", name: "王老师", note: "班主任；三楼 302 办公室；周二、周四午休 12:40—13:10 答疑" },
      { subject: "数学", name: "李老师", note: "二楼 208 办公室；周三午休 12:40—13:10 答疑" },
      { subject: "英语", name: "张老师", note: "三楼 306 办公室；周一、周三午休答疑" },
      { subject: "科学", name: "赵老师", note: "实验楼二楼 205 办公室；周五午休答疑" },
      { subject: "音乐", name: "陈老师", note: "艺术楼一楼 101 音乐教室" },
      { subject: "美术", name: "刘老师", note: "艺术楼二楼 203 美术教室" },
      { subject: "信息技术", name: "周老师", note: "科技楼三楼计算机房" },
      { subject: "体育", name: "孙老师", note: "体育组办公室（操场东侧）" }
    ],
    rules: [
      "上课铃响前回到座位，课本和文具准备好。",
      "课间不追跑打闹，走廊靠右行，上下楼梯不推挤。",
      "作业当天完成，第二天早读前交给课代表。",
      "值日生放学前完成打扫，关灯、关窗、关投影。",
      "同学之间互相帮助，不说脏话，不取笑别人。",
      "手机、电话手表带到学校后交给班主任统一保管，放学时领回。"
    ],
    notices: [
      { id: "n1", tag: "家长会", title: "下周二 16:00 家长会", detail: "下周二下午 16:00 在本班教室召开家长会，请提醒家长准时参加，并带一支笔。" },
      { id: "n2", tag: "科学", title: "本周五前交科学小论文", detail: "本周五放学前把科学小论文交给科学课代表小美，每人一份，A4 纸手写或打印均可。" },
      { id: "n3", tag: "升旗", title: "下周一升旗仪式", detail: "下周一 7:40 在操场举行升旗仪式，穿校服、戴红领巾，7:35 前到班级队伍集合。" },
      { id: "n4", tag: "体育", title: "本周四跳绳测试", detail: "本周四体育课进行一分钟跳绳测试，请带好跳绳，穿运动鞋。" },
      { id: "n5", tag: "图书", title: "本周三前归还班级图书", detail: "本周三前把借阅的班级图书归还到图书角，由图书管理员小芳登记。" }
    ],
    events: [
      { id: "e1", title: "下周三秋游", when: "下周三 07:40 集合", detail: "学校南门集合，7:40 准时发车；自带午餐和温水，穿运动鞋；下午 15:30 返校。" },
      { id: "e2", title: "下周五读书分享会", when: "下周五第六节课 14:30—15:10", detail: "在教室举行《草房子》读书分享会，每人准备 3 分钟发言，带好读书卡。" },
      { id: "e3", title: "科学小论文评比", when: "本月截止", detail: "优秀科学小论文贴在教室后墙“科学角”，作者在班会课上分享选题思路。" },
      { id: "e4", title: "“一帮一”学习互助", when: "每周二、周四午休 12:40—13:10", detail: "在图书角进行：语文找小美，数学找小明，英语找小丽；有疑问提前把题目写在便利贴上。" }
    ],
    corners: {
      reading: "教室后墙左侧的图书角有 186 本书，分文学、科学、历史、绘本四类。凭“阅读存折”借阅，每次 1 本、两周内归还；每周三午休开放，由图书管理员小芳登记。",
      wishBox: "讲台旁设有“心语信箱”，可以匿名投递心里话，王老师每周五放学前开箱。需要当面聊，可以找王老师（三楼 302 办公室），或周三中午到行政楼二楼 206 心理咨询室找林老师。",
      buddy: "“一帮一”学习互助：每周二、周四午休 12:40—13:10 在图书角，语文找小美、数学找小明、英语找小丽。",
      classFund: "班费由生活委员小雨管理，每笔支出都在教室后墙“班务公开”栏每月公示。",
      honors: ["2026 年秋季运动会五年级组团体第二名", "2026 年 9 月“最美教室”评比一等奖", "2026 年 10 月五年级经典诵读比赛二等奖"]
    }
  };

  var DEFAULT_MANUAL = {
    know: "班级档案里的课表、作息、值日、班干部、任课老师、班级公约、通知和活动；以及你本人明确告知或允许自动整理的偏好、计划和提醒。",
    notKnow: "同学的家庭住址、电话号码、身份证号、账号密码、学号和成绩等隐私信息；其他同学的私人记忆。",
    speak: "用五年级同学听得懂的话回答：先给结论，再给依据，一般 2—4 句；不知道就直说“这个我不知道”，绝不编造。"
  };

  var DEFAULT_USERS = [
    { id: "u_xiaoming", name: "小明", role: "student", title: "数学课代表", color: "#0f766e", avatar: "明" },
    { id: "u_xiaomei", name: "小美", role: "student", title: "学习委员", color: "#a8557a", avatar: "美" },
    { id: "u_xiaohua", name: "小华", role: "student", title: "班长", color: "#3f6f9e", avatar: "华" },
    { id: "u_wang", name: "王老师", role: "teacher", title: "班主任 · 语文", color: "#b7742a", avatar: "王" }
  ];

  var DEFAULT_SETTINGS = {
    autoExtract: true,
    halfLifeDays: 30,
    capacityPerUser: 40,
    model: "deepseek-flash",
    fallbackModels: ["deepseek-v4-flash", "deepseek-chat"],
    apiUrl: "https://api.deepseek.com/chat/completions"
  };

  var MEMORY_TYPES = {
    preference: "偏好",
    study: "学习习惯",
    event: "日程提醒",
    health: "健康提醒",
    role: "班级职务",
    fact: "个人信息",
    note: "备忘录",
    notice: "班级通知",
    rule: "班级规则",
    other: "其他"
  };

  var PATH_LABELS = {
    explicit: "明确指令",
    auto: "自动整理",
    manual: "手动添加",
    seed: "预置示例",
    teacher: "班主任审核",
    system: "系统维护"
  };

  var SCOPE_LABELS = {
    personal: "我的记忆",
    class: "班级共享"
  };

  /* 预置长期记忆：用于首次打开即可演示（时间相对 seedAt 生成） */
  var SEED_MEMORIES = [
    {
      ownerId: "user:u_xiaoming", scope: "personal", slot: "favorite_color",
      type: "preference", title: "最喜欢的颜色", content: "我最喜欢的颜色是蓝色",
      importance: 3, ttlDays: null, path: "seed", sourceLabel: "预置示例 · 本人告知",
      createdDaysAgo: 3, updatedDaysAgo: 3, accessCount: 4, tags: ["颜色", "偏好"]
    },
    {
      ownerId: "user:u_xiaoming", scope: "personal", slot: "allergy:花生",
      type: "health", title: "过敏提醒", content: "我对花生过敏，不能接触或食用含花生的食物",
      importance: 5, ttlDays: null, path: "seed", sourceLabel: "预置示例 · 本人告知",
      createdDaysAgo: 20, updatedDaysAgo: 20, accessCount: 2, tags: ["过敏", "健康", "花生"]
    },
    {
      ownerId: "user:u_xiaoming", scope: "personal", slot: "explain_style",
      type: "study", title: "学习方式偏好", content: "讲数学题时，我喜欢先用画图或线段图帮助理解，再看算式",
      importance: 4, ttlDays: null, path: "seed", sourceLabel: "预置示例 · 本人告知",
      createdDaysAgo: 10, updatedDaysAgo: 10, accessCount: 3, tags: ["学习", "数学", "画图"]
    },
    {
      ownerId: "user:u_xiaoming", scope: "personal", slot: "role",
      type: "role", title: "班级职务", content: "我是数学课代表，负责每天早读前收齐数学作业并登记缺交名单",
      importance: 4, ttlDays: null, path: "seed", sourceLabel: "预置示例 · 班级档案",
      createdDaysAgo: 15, updatedDaysAgo: 15, accessCount: 2, tags: ["职务", "数学课代表"]
    },
    {
      ownerId: "user:u_xiaoming", scope: "personal", slot: "hobby:足球",
      type: "preference", title: "兴趣爱好", content: "我喜欢踢足球",
      importance: 3, ttlDays: null, path: "seed", sourceLabel: "预置示例 · 聊天整理",
      createdDaysAgo: 5, updatedDaysAgo: 5, accessCount: 1, tags: ["运动", "足球"]
    },
    {
      ownerId: "user:u_xiaoming", scope: "personal", slot: "event:机器人比赛",
      type: "event", title: "机器人比赛", content: "下周四下午我要参加校机器人社团展示活动，需要提前准备作品说明卡",
      importance: 4, ttlDays: 10, path: "seed", sourceLabel: "预置示例 · 本人告知",
      createdDaysAgo: 1, updatedDaysAgo: 1, accessCount: 0, tags: ["比赛", "机器人", "安排"]
    },
    {
      ownerId: "user:u_xiaomei", scope: "personal", slot: "favorite_color",
      type: "preference", title: "最喜欢的颜色", content: "我最喜欢的颜色是紫色",
      importance: 3, ttlDays: null, path: "seed", sourceLabel: "预置示例 · 本人告知",
      createdDaysAgo: 6, updatedDaysAgo: 6, accessCount: 2, tags: ["颜色", "偏好"]
    },
    {
      ownerId: "user:u_xiaomei", scope: "personal", slot: "allergy:芒果",
      type: "health", title: "过敏提醒", content: "我对芒果过敏，不能接触或食用含芒果的食物",
      importance: 5, ttlDays: null, path: "seed", sourceLabel: "预置示例 · 本人告知",
      createdDaysAgo: 18, updatedDaysAgo: 18, accessCount: 1, tags: ["过敏", "健康", "芒果"]
    },
    {
      ownerId: "user:u_xiaomei", scope: "personal", slot: "hobby:画画",
      type: "preference", title: "兴趣爱好", content: "我喜欢画画，尤其喜欢画水彩风景",
      importance: 3, ttlDays: null, path: "seed", sourceLabel: "预置示例 · 聊天整理",
      createdDaysAgo: 8, updatedDaysAgo: 8, accessCount: 1, tags: ["美术", "画画"]
    },
    {
      ownerId: "user:u_xiaohua", scope: "personal", slot: "hobby:篮球",
      type: "preference", title: "兴趣爱好", content: "我喜欢打篮球",
      importance: 3, ttlDays: null, path: "seed", sourceLabel: "预置示例 · 本人告知",
      createdDaysAgo: 12, updatedDaysAgo: 12, accessCount: 1, tags: ["运动", "篮球"]
    },
    {
      ownerId: "class", scope: "class", slot: "notice:秋游集合",
      type: "notice", title: "秋游集合调整", content: "下周三秋游改为在学校南门集合，7:40 准时发车，请穿运动鞋并自带午餐和温水",
      importance: 5, ttlDays: 12, path: "seed", sourceLabel: "班主任发布",
      createdDaysAgo: 1, updatedDaysAgo: 1, accessCount: 3, tags: ["秋游", "集合", "通知"], pinned: true
    },
    {
      ownerId: "class", scope: "class", slot: "notice:共读登记",
      type: "notice", title: "共读《草房子》登记", content: "本月班级共读《草房子》，每周三午休可以到图书角找小芳登记阅读进度",
      importance: 3, ttlDays: 30, path: "seed", sourceLabel: "班主任发布",
      createdDaysAgo: 4, updatedDaysAgo: 4, accessCount: 1, tags: ["阅读", "草房子", "图书角"]
    }
  ];

  return {
    DEFAULT_CLASS_INFO: DEFAULT_CLASS_INFO,
    DEFAULT_MANUAL: DEFAULT_MANUAL,
    DEFAULT_USERS: DEFAULT_USERS,
    DEFAULT_SETTINGS: DEFAULT_SETTINGS,
    MEMORY_TYPES: MEMORY_TYPES,
    PATH_LABELS: PATH_LABELS,
    SCOPE_LABELS: SCOPE_LABELS,
    SEED_MEMORIES: SEED_MEMORIES
  };
});
