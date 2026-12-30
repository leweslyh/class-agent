/* =========================================================================
 * preset.js —— 《预设模板内容》原样内置（可信底座，不得编造或删改）
 * 内容依据预设班级信息（示例数据）
 * ========================================================================= */
(function (root) {
  'use strict';
  const CB = root.CB = root.CB || {};

  const HEAD_TEACHER_ID = 'u_fangmingyuan';

  // 说明书三句话（原文）
  const MANUAL = {
    know: '知道：班级档案里的课表、作息、值日、班干部、任课老师、班级公约、通知和活动；以及你本人明确告知或允许自动整理的偏好、计划和提醒。',
    unknown: '不知道：同学的姓名与学号（只用于本地展示班级档案，不发送给外部模型）、家庭住址、电话号码、身份证号、账号密码和成绩等隐私信息；其他同学的私人记忆。',
    howto: '该怎么说话：用五年级同学听得懂的话回答：先给结论，再给依据，一般 2—4 句；不知道就直说“这个我不知道”，绝不编造。'
  };

  // 一、班级基础信息（原文）
  const BASIC = {
    school: '五一小学',
    className: '五年级X班（简称「五X班」）',
    founded: '2024 年 9 月',
    slogan: '快乐学习，天天向上',
    classMotto: '今日事今日毕，每天进步一点点',
    size: '34 人（示例教学班）',
    classroom: '教学楼三楼 X05 教室',
    headTeacher: '方明远（班主任，教语文）',
    headTeacherOffice: '教学楼三楼 302 办公室',
    headTeacherOfficeHours: '周二、周四午休 12:40—13:10',
    publishChannel: '班级事务在教室后墙“班级公告栏”和班级群同步发布；成绩和个人评语只单独发给家长，不在群里公布。',
    monthTheme: '本月班级主题是“专注与友善”，全班共读《草房子》，优秀读书卡贴在教室后墙“成长园地”。'
  };

  // 二、学生名单（34 人：学号 / 姓名 / 身份 + 拼音索引，仅用于本地展示与实体解析）
  const STUDENTS = [
    [1, '林小满', '班长', 'linxiaoman', 'lxm'],
    [2, '周子航', '副班长', 'zhouzihang', 'zzh'],
    [3, '苏念安', '学习委员', 'sunianan', 'sna'],
    [4, '陈星遥', '劳动委员', 'chenxingyao', 'cxy'],
    [5, '许嘉言', '体育委员', 'xujiayan', 'xjy'],
    [6, '唐若溪', '生活委员', 'tangruoxi', 'trx'],
    [7, '宋语桐', '文艺委员', 'songyutong', 'syt'],
    [8, '何书宁', '语文课代表', 'heshuning', 'hsn'],
    [9, '陆景行', '数学课代表', 'lujingxing', 'ljx'],
    [10, '江予辰', '英语课代表', 'jiangyuchen', 'jyc'],
    [11, '沈知远', '科学课代表', 'shenzhiyuan', 'szy'],
    [12, '顾清禾', '图书管理员', 'guqinghe', 'gqh'],
    [13, '梁宇航', '值日生', 'liangyuhang', 'lyh'],
    [14, '程一诺', '值日生', 'chengyinuo', 'cyn'],
    [15, '白芷晴', '值日生', 'baizhiqing', 'bzq'],
    [16, '夏沐阳', '值日生', 'xiamuyang', 'xmy'],
    [17, '叶知秋', '值日生', 'yezhiqiu', 'yzq'],
    [18, '温以宁', '值日生', 'wenyining', 'wyn'],
    [19, '贺云舟', '值日生', 'heyunzhou', 'hyz'],
    [20, '宁致远', '值日生', 'ningzhiyuan', 'nzy'],
    [21, '乔安琪', '值日生', 'qiaoanqi', 'qaq'],
    [22, '石清妍', '值日生', 'shiqingyan', 'sqy'],
    [23, '方亦辰', '学生', 'fangyichen', 'fyc'],
    [24, '余思齐', '学生', 'yusiqi', 'ysq'],
    [25, '罗嘉树', '学生', 'luojiashu', 'ljs'],
    [26, '崔明哲', '学生', 'cuimingzhe', 'cmz'],
    [27, '范景铄', '学生', 'fanjingshuo', 'fjs'],
    [28, '邵语晴', '学生', 'shaoyuqing', 'syq'],
    [29, '段承宇', '学生', 'duanchengyu', 'dcy'],
    [30, '苏晚晴', '学生', 'suwanqing', 'swq'],
    [31, '秦朗', '学生', 'qinlang', 'ql'],
    [32, '孟诗涵', '学生', 'mengshihan', 'msh'],
    [33, '裴安然', '学生', 'peianran', 'par'],
    [34, '邹逸凡', '学生', 'zouyifan', 'zyf']
  ].map(function (r) {
    return { no: r[0], name: r[1], role: r[2], pinyin: r[3], initials: r[4] };
  });

  const ROLE_DISTRIBUTION = '身份分布：12 人承担班干部 / 课代表 / 图书管理员岗位，10 人为值日生，其余 12 人为普通学生。';

  // 三、课程表
  const PERIODS = [
    { name: '第一节课', time: '08:30—09:10', part: '上午' },
    { name: '第二节课', time: '09:20—10:00', part: '上午' },
    { name: '第三节课', time: '10:30—11:10', part: '上午' },
    { name: '第四节课', time: '11:20—12:00', part: '上午' },
    { name: '第五节课', time: '13:40—14:20', part: '下午' },
    { name: '第六节课', time: '14:30—15:10', part: '下午' }
  ];
  const TIMETABLE = {
    '周一': ['语文', '数学', '英语', '体育', '音乐', '班会'],
    '周二': ['数学', '语文', '科学', '美术', '英语', '自习'],
    '周三': ['英语', '数学', '语文', '科学', '信息技术', '阅读'],
    '周四': ['语文', '数学', '科学', '体育', '美术', '劳动'],
    '周五': ['数学', '英语', '语文', '音乐', '劳动实践', '阅读']
  };

  // 四、一日作息（14 段）
  const SCHEDULE = [
    '07:50 到校',
    '08:00—08:20 早读',
    '08:30—09:10 第一节课',
    '09:20—10:00 第二节课',
    '10:00—10:30 大课间（跑操、广播操）',
    '10:30—11:10 第三节课',
    '11:20—12:00 第四节课',
    '12:00—12:40 午餐',
    '12:40—13:30 午休',
    '13:40—14:20 第五节课',
    '14:30—15:10 第六节课',
    '15:20—16:00 课后时光（周一阅读、周二答疑、周三社团、周四劳动、周五读书分享）',
    '16:00—16:30 整理与值日',
    '16:30 放学（周五 15:40 放学）'
  ];

  // 五、值日安排
  const DUTY = {
    '周一': ['梁宇航', '程一诺'],
    '周二': ['白芷晴', '夏沐阳'],
    '周三': ['叶知秋', '温以宁'],
    '周四': ['贺云舟', '宁致远'],
    '周五': ['乔安琪', '石清妍'],
    rule: '轮换规则：按学号顺序轮流，每天 2 人，一周轮换一次。第一人擦黑板、整理讲台；第二人扫地、倒垃圾，并负责关灯、关窗、关投影。值日生 16:00 开始，16:30 前完成并请班主任检查。'
  };

  // 六、班干部与课代表（12 个岗位及职责）
  const OFFICERS = [
    ['班长', '林小满', '统领班务，早读领读，老师不在时维持纪律'],
    ['副班长', '周子航', '协助班长，负责点名与请假登记'],
    ['学习委员', '苏念安', '统计各科作业，组织“一帮一”学习互助'],
    ['劳动委员', '陈星遥', '安排值日检查，管理清洁工具'],
    ['体育委员', '许嘉言', '整队、领操，管理体育器材'],
    ['生活委员', '唐若溪', '管理班费与饮水，维持午餐秩序'],
    ['文艺委员', '宋语桐', '组织班会节目，负责黑板报'],
    ['语文课代表', '何书宁', '早读前收齐语文作业并登记'],
    ['数学课代表', '陆景行', '早读前收齐数学作业并登记缺交名单'],
    ['英语课代表', '江予辰', '收齐英语作业，带领早读英语'],
    ['科学课代表', '沈知远', '收发科学学具，协助实验课准备'],
    ['图书管理员', '顾清禾', '图书角借阅登记与整理']
  ].map(function (r) { return { post: r[0], name: r[1], duty: r[2] }; });

  // 七、任课老师（8 位）
  const TEACHERS = [
    ['语文', '方明远', '班主任；三楼 302 办公室；周二、周四午休 12:40—13:10 答疑'],
    ['数学', '沈若溪', '二楼 208 办公室；周三午休 12:40—13:10 答疑'],
    ['英语', '唐静怡', '三楼 306 办公室；周一、周三午休答疑'],
    ['科学', '顾辰星', '实验楼二楼 205 办公室；周五午休答疑'],
    ['音乐', '林知夏', '艺术楼一楼 101 音乐教室'],
    ['美术', '叶清和', '艺术楼二楼 203 美术教室'],
    ['信息技术', '陆文博', '科技楼三楼计算机房'],
    ['体育', '赵一鸣', '体育组办公室（操场东侧）']
  ].map(function (r) { return { subject: r[0], name: r[1], info: r[2] }; });

  // 八、班级公约（6 条）
  const RULES = [
    '1. 上课铃响前回到座位，课本和文具准备好。',
    '2. 课间不追跑打闹，走廊靠右行，上下楼梯不推挤。',
    '3. 作业当天完成，第二天早读前交给课代表。',
    '4. 值日生放学前完成打扫，关灯、关窗、关投影。',
    '5. 同学之间互相帮助，不说脏话，不取笑别人。',
    '6. 手机、电话手表带到学校后交给班主任统一保管，放学时领回。'
  ];

  // 九、班级通知（5 条，原文）
  const NOTICES = [
    { id: 'n1', tag: '家长会', title: '下周二 16:00 家长会', detail: '下周二下午 16:00 在本班教室召开家长会，请提醒家长准时参加，并带一支笔。' },
    { id: 'n2', tag: '科学', title: '本周五前交科学小论文', detail: '本周五放学前把科学小论文交给科学课代表沈知远，每人一份，A4 纸手写或打印均可。' },
    { id: 'n3', tag: '升旗', title: '下周一升旗仪式', detail: '下周一 7:40 在操场举行升旗仪式，穿校服、戴红领巾，7:35 前到班级队伍集合。' },
    { id: 'n4', tag: '体育', title: '本周四跳绳测试', detail: '本周四体育课进行一分钟跳绳测试，请带好跳绳，穿运动鞋。' },
    { id: 'n5', tag: '图书', title: '本周三前归还班级图书', detail: '本周三前把借阅的班级图书归还到图书角，由图书管理员顾清禾登记。' }
  ];

  // 十、近期活动（4 项，原文）
  const ACTIVITIES = [
    { id: 'e1', title: '下周三秋游', detail: '下周三 07:40 集合：学校南门集合，7:40 准时发车；自带午餐和温水，穿运动鞋；下午 15:30 返校。' },
    { id: 'e2', title: '下周五读书分享会', detail: '下周五第六节课 14:30—15:10：在教室举行《草房子》读书分享会，每人准备 3 分钟发言，带好读书卡。' },
    { id: 'e3', title: '科学小论文评比', detail: '本月截止：优秀科学小论文贴在教室后墙“科学角”，作者在班会课上分享选题思路。' },
    { id: 'e4', title: '“一帮一”学习互助', detail: '每周二、周四午休 12:40—13:10：在图书角进行：语文找何书宁，数学找陆景行，英语找江予辰；有疑问提前把题目写在便利贴上。' }
  ];

  // 十一、班级文化与支持
  const CULTURE = {
    library: '图书角：教室后墙左侧的图书角有 186 本书，分文学、科学、历史、绘本四类。凭“阅读存折”借阅，每次 1 本、两周内归还；每周三午休开放，由图书管理员顾清禾登记。',
    mailbox: '心语信箱与心理支持：讲台旁设有“心语信箱”，可以匿名投递心里话，方明远老师每周五放学前开箱。需要当面聊，可以找方明远老师（三楼 302 办公室），或周三中午到行政楼二楼 206 心理咨询室找心理老师。',
    pairHelp: '一帮一：每周二、周四午休 12:40—13:10 在图书角，语文找何书宁、数学找陆景行、英语找江予辰。',
    classFund: '班费公开：班费由生活委员唐若溪管理，每笔支出都在教室后墙“班务公开”栏每月公示。',
    honors: '班级荣誉：2026 年秋季运动会五年级组团体第二名；2026 年 9 月“最美教室”评比一等奖；2026 年 10 月五年级经典诵读比赛二等奖。'
  };

  // 十二、预设使用者与权限
  const PRESET_USERS = [
    { id: 'u_lujingxing', displayName: '陆景行', identity: '学生', detail: '数学课代表', role: 'student', initialPassword: '123456' },
    { id: 'u_sunianan', displayName: '苏念安', identity: '学生', detail: '学习委员', role: 'student', initialPassword: '123456' },
    { id: 'u_linxiaoman', displayName: '林小满', identity: '学生', detail: '班长', role: 'student', initialPassword: '123456' },
    { id: 'u_fangmingyuan', displayName: '方明远老师', identity: '教师', detail: '班主任 · 语文', role: 'head_teacher', initialPassword: '123456' }
  ];
  const GUEST_USER = { id: 'u_guest', displayName: '访客', identity: '访客', detail: '无密码、最小权限、独立会话，仅体验，不保存敏感信息', role: 'guest' };
  const REGISTRATION_NOTE = '注册身份可选：学生 / 老师 / 其他 / 自定义；身份仅作显示，新注册用户一律学生权限。班级档案与班级共享记忆的维护权限、待确认项审批权限只绑定 u_fangmingyuan。';

  // 十四、预置示例长期记忆（12 条，原文逐条对应）
  // 时间相对首次启动生成，见 memory.js seedPresetMemories()
  const PRESET_MEMORIES = [
    { ownerId: 'u_lujingxing', scope: 'personal', slot: 'favorite_color', category: '偏好', title: '最喜欢的颜色', content: '我最喜欢的颜色是蓝色', importance: 3, ttlDays: null, pinned: false, fixed: false, source: '预置示例 · 本人告知' },
    { ownerId: 'u_lujingxing', scope: 'personal', slot: 'allergy:花生', category: '健康提醒', title: '过敏提醒', content: '我对花生过敏，不能接触或食用含花生的食物', importance: 5, ttlDays: null, pinned: false, fixed: false, source: '预置示例 · 本人告知' },
    { ownerId: 'u_lujingxing', scope: 'personal', slot: 'explain_style', category: '学习习惯', title: '学习方式偏好', content: '讲数学题时，我喜欢先用画图或线段图帮助理解，再看算式', importance: 4, ttlDays: null, pinned: false, fixed: false, source: '预置示例 · 本人告知' },
    { ownerId: 'u_lujingxing', scope: 'personal', slot: 'role', category: '班级职务', title: '班级职务', content: '我是数学课代表，负责每天早读前收齐数学作业并登记缺交名单', importance: 4, ttlDays: null, pinned: false, fixed: false, source: '预置示例 · 班级档案' },
    { ownerId: 'u_lujingxing', scope: 'personal', slot: 'hobby:足球', category: '偏好', title: '兴趣爱好', content: '我喜欢踢足球', importance: 3, ttlDays: null, pinned: false, fixed: false, source: '预置示例 · 聊天整理' },
    { ownerId: 'u_lujingxing', scope: 'personal', slot: 'event:机器人比赛', category: '日程提醒', title: '机器人比赛', content: '下周四下午我要参加校机器人社团展示活动，需要提前准备作品说明卡', importance: 4, ttlDays: 10, pinned: false, fixed: false, source: '预置示例 · 本人告知' },
    { ownerId: 'u_sunianan', scope: 'personal', slot: 'favorite_color', category: '偏好', title: '最喜欢的颜色', content: '我最喜欢的颜色是紫色', importance: 3, ttlDays: null, pinned: false, fixed: false, source: '预置示例 · 本人告知' },
    { ownerId: 'u_sunianan', scope: 'personal', slot: 'allergy:芒果', category: '健康提醒', title: '过敏提醒', content: '我对芒果过敏，不能接触或食用含芒果的食物', importance: 5, ttlDays: null, pinned: false, fixed: false, source: '预置示例 · 本人告知' },
    { ownerId: 'u_sunianan', scope: 'personal', slot: 'hobby:画画', category: '偏好', title: '兴趣爱好', content: '我喜欢画画，尤其喜欢画水彩风景', importance: 3, ttlDays: null, pinned: false, fixed: false, source: '预置示例 · 聊天整理' },
    { ownerId: 'u_linxiaoman', scope: 'personal', slot: 'hobby:篮球', category: '偏好', title: '兴趣爱好', content: '我喜欢打篮球', importance: 3, ttlDays: null, pinned: false, fixed: false, source: '预置示例 · 本人告知' },
    { ownerId: 'class', scope: 'class', slot: 'notice:秋游集合', category: '班级通知', title: '秋游集合调整', content: '下周三秋游改为在学校南门集合，7:40 准时发车，请穿运动鞋并自带午餐和温水', importance: 5, ttlDays: 12, pinned: false, fixed: true, source: '班主任发布' },
    { ownerId: 'class', scope: 'class', slot: 'notice:共读登记', category: '班级通知', title: '共读《草房子》登记', content: '本月班级共读《草房子》，每周三午休可以到图书角找顾清禾登记阅读进度', importance: 3, ttlDays: 30, pinned: false, fixed: false, source: '班主任发布' }
  ];
  const PRESET_MEMORIES_DISTRIBUTION = '分布：陆景行 6 条、苏念安 3 条、林小满 1 条、班级共享 2 条；其中 3 条带 TTL（10 天、12 天、30 天，秋游集合调整同时为固定项），便于演示到期遗忘。';

  // 十五、默认策略值
  const DEFAULT_SETTINGS = {
    autoOrganize: true,
    halfLifeDays: 30,
    capacity: 40,
    model: 'deepseek-flash',
    modelFallbacks: ['deepseek-flash', 'deepseek-v4-flash', 'deepseek-chat'],
    apiBase: 'https://api.deepseek.com/chat/completions',
    apiBaseStrict: 'https://api.deepseek.com/beta/chat/completions',
    strictTools: true,
    onlineEnabled: false,
    apiKey: '',
    siliconFlowKey: '',
    voiceEnabled: true,
    voiceTimeoutMs: 60000
  };

  // 班级档案（8 个可编辑分页对应的结构化数据）
  const CLASS_PROFILE = {
    basic: BASIC,
    students: STUDENTS,
    roleDistribution: ROLE_DISTRIBUTION,
    periods: PERIODS,
    timetable: TIMETABLE,
    schedule: SCHEDULE,
    duty: DUTY,
    officers: OFFICERS,
    teachers: TEACHERS,
    rules: RULES,
    notices: NOTICES,
    activities: ACTIVITIES,
    culture: CULTURE,
    manual: MANUAL,
    registrationNote: REGISTRATION_NOTE
  };

  CB.Preset = {
    HEAD_TEACHER_ID,
    MANUAL,
    BASIC, STUDENTS, ROLE_DISTRIBUTION,
    PERIODS, TIMETABLE, SCHEDULE, DUTY, OFFICERS, TEACHERS,
    RULES, NOTICES, ACTIVITIES, CULTURE,
    PRESET_USERS, GUEST_USER, REGISTRATION_NOTE,
    PRESET_MEMORIES, PRESET_MEMORIES_DISTRIBUTION,
    DEFAULT_SETTINGS,
    CLASS_PROFILE,
    WEEKDAYS: ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = CB.Preset;
})(typeof window !== 'undefined' ? window : globalThis);
