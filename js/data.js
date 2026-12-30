/* 预设模板内容：原样内置，不得编造、补全或改写班级信息。
   本文件只做结构化拆行，所有文字均来自预设班级信息（示例数据）。 */
(function (global) {
  'use strict';
  const CS = global.CS = global.CS || {};

  const students = [
    { no: 1, name: '林小满', role: '班长', pinyin: 'linxiaoman', initials: 'lxm' },
    { no: 2, name: '周子航', role: '副班长', pinyin: 'zhouzihang', initials: 'zzh' },
    { no: 3, name: '苏念安', role: '学习委员', pinyin: 'sunianan', initials: 'sna' },
    { no: 4, name: '陈星遥', role: '劳动委员', pinyin: 'chenxingyao', initials: 'cxy' },
    { no: 5, name: '许嘉言', role: '体育委员', pinyin: 'xujiayan', initials: 'xjy' },
    { no: 6, name: '唐若溪', role: '生活委员', pinyin: 'tangruoxi', initials: 'trx' },
    { no: 7, name: '宋语桐', role: '文艺委员', pinyin: 'songyutong', initials: 'syt', aliases: ['songyutong', 'songyutong', 'syt'] },
    { no: 8, name: '何书宁', role: '语文课代表', pinyin: 'heshuning', initials: 'hsn' },
    { no: 9, name: '陆景行', role: '数学课代表', pinyin: 'lujingxing', initials: 'ljx' },
    { no: 10, name: '江予辰', role: '英语课代表', pinyin: 'jiangyuchen', initials: 'jyc' },
    { no: 11, name: '沈知远', role: '科学课代表', pinyin: 'shenzhiyuan', initials: 'szy' },
    { no: 12, name: '顾清禾', role: '图书管理员', pinyin: 'guqinghe', initials: 'gqh' },
    { no: 13, name: '梁宇航', role: '值日生', pinyin: 'liangyuhang', initials: 'lyh' },
    { no: 14, name: '程一诺', role: '值日生', pinyin: 'chengyinuo', initials: 'cyn' },
    { no: 15, name: '白芷晴', role: '值日生', pinyin: 'baizhiqing', initials: 'bzq' },
    { no: 16, name: '夏沐阳', role: '值日生', pinyin: 'xiamuyang', initials: 'xmy' },
    { no: 17, name: '叶知秋', role: '值日生', pinyin: 'yezhiqiu', initials: 'yzq' },
    { no: 18, name: '温以宁', role: '值日生', pinyin: 'wenyining', initials: 'wyn' },
    { no: 19, name: '贺云舟', role: '值日生', pinyin: 'heyunzhou', initials: 'hyz' },
    { no: 20, name: '宁致远', role: '值日生', pinyin: 'ningzhiyuan', initials: 'nzy' },
    { no: 21, name: '乔安琪', role: '值日生', pinyin: 'qiaoanqi', initials: 'qaq' },
    { no: 22, name: '石清妍', role: '值日生', pinyin: 'shiqingyan', initials: 'sqy' },
    { no: 23, name: '方亦辰', role: '学生', pinyin: 'fangyichen', initials: 'fyc' },
    { no: 24, name: '余思齐', role: '学生', pinyin: 'yusiqi', initials: 'ysq' },
    { no: 25, name: '罗嘉树', role: '学生', pinyin: 'luojiashu', initials: 'ljs' },
    { no: 26, name: '崔明哲', role: '学生', pinyin: 'cuimingzhe', initials: 'cmz' },
    { no: 27, name: '范景铄', role: '学生', pinyin: 'fanjingshuo', initials: 'fjs' },
    { no: 28, name: '邵语晴', role: '学生', pinyin: 'shaoyuqing', initials: 'syq' },
    { no: 29, name: '段承宇', role: '学生', pinyin: 'duanchengyu', initials: 'dcy' },
    { no: 30, name: '苏晚晴', role: '学生', pinyin: 'suwanqing', initials: 'swq' },
    { no: 31, name: '秦朗', role: '学生', pinyin: 'qinlang', initials: 'ql' },
    { no: 32, name: '孟诗涵', role: '学生', pinyin: 'mengshihan', initials: 'msh' },
    { no: 33, name: '裴安然', role: '学生', pinyin: 'peianran', initials: 'par' },
    { no: 34, name: '邹逸凡', role: '学生', pinyin: 'zouyifan', initials: 'zyf' }
  ];

  const periods = [
    { index: 1, name: '第一节课', time: '08:30—09:10', period: '上午' },
    { index: 2, name: '第二节课', time: '09:20—10:00', period: '上午' },
    { index: 3, name: '第三节课', time: '10:30—11:10', period: '上午' },
    { index: 4, name: '第四节课', time: '11:20—12:00', period: '上午' },
    { index: 5, name: '第五节课', time: '13:40—14:20', period: '下午' },
    { index: 6, name: '第六节课', time: '14:30—15:10', period: '下午' }
  ];

  const timetable = {
    '周一': ['语文', '数学', '英语', '体育', '音乐', '班会'],
    '周二': ['数学', '语文', '科学', '美术', '英语', '自习'],
    '周三': ['英语', '数学', '语文', '科学', '信息技术', '阅读'],
    '周四': ['语文', '数学', '科学', '体育', '美术', '劳动'],
    '周五': ['数学', '英语', '语文', '音乐', '劳动实践', '阅读']
  };

  // 一日作息 14 段：[时间, 内容]
  const schedule = [
    { time: '07:50', text: '到校' },
    { time: '08:00—08:20', text: '早读' },
    { time: '08:30—09:10', text: '第一节课' },
    { time: '09:20—10:00', text: '第二节课' },
    { time: '10:00—10:30', text: '大课间（跑操、广播操）' },
    { time: '10:30—11:10', text: '第三节课' },
    { time: '11:20—12:00', text: '第四节课' },
    { time: '12:00—12:40', text: '午餐' },
    { time: '12:40—13:30', text: '午休' },
    { time: '13:40—14:20', text: '第五节课' },
    { time: '14:30—15:10', text: '第六节课' },
    { time: '15:20—16:00', text: '课后时光（周一阅读、周二答疑、周三社团、周四劳动、周五读书分享）' },
    { time: '16:00—16:30', text: '整理与值日' },
    { time: '16:30', text: '放学（周五 15:40 放学）' }
  ];

  const duty = {
    days: {
      '周一': ['梁宇航', '程一诺'],
      '周二': ['白芷晴', '夏沐阳'],
      '周三': ['叶知秋', '温以宁'],
      '周四': ['贺云舟', '宁致远'],
      '周五': ['乔安琪', '石清妍']
    },
    rule: '按学号顺序轮流，每天 2 人，一周轮换一次。第一人擦黑板、整理讲台；第二人扫地、倒垃圾，并负责关灯、关窗、关投影。值日生 16:00 开始，16:30 前完成并请班主任检查。'
  };

  const roles = [
    { role: '班长', name: '林小满', duty: '统领班务，早读领读，老师不在时维持纪律' },
    { role: '副班长', name: '周子航', duty: '协助班长，负责点名与请假登记' },
    { role: '学习委员', name: '苏念安', duty: '统计各科作业，组织“一帮一”学习互助' },
    { role: '劳动委员', name: '陈星遥', duty: '安排值日检查，管理清洁工具' },
    { role: '体育委员', name: '许嘉言', duty: '整队、领操，管理体育器材' },
    { role: '生活委员', name: '唐若溪', duty: '管理班费与饮水，维持午餐秩序' },
    { role: '文艺委员', name: '宋语桐', duty: '组织班会节目，负责黑板报' },
    { role: '语文课代表', name: '何书宁', duty: '早读前收齐语文作业并登记' },
    { role: '数学课代表', name: '陆景行', duty: '早读前收齐数学作业并登记缺交名单' },
    { role: '英语课代表', name: '江予辰', duty: '收齐英语作业，带领早读英语' },
    { role: '科学课代表', name: '沈知远', duty: '收发科学学具，协助实验课准备' },
    { role: '图书管理员', name: '顾清禾', duty: '图书角借阅登记与整理' }
  ];

  const teachers = [
    { subject: '语文', name: '方明远', info: '班主任；三楼 302 办公室；周二、周四午休 12:40—13:10 答疑' },
    { subject: '数学', name: '沈若溪', info: '二楼 208 办公室；周三午休 12:40—13:10 答疑' },
    { subject: '英语', name: '唐静怡', info: '三楼 306 办公室；周一、周三午休答疑' },
    { subject: '科学', name: '顾辰星', info: '实验楼二楼 205 办公室；周五午休答疑' },
    { subject: '音乐', name: '林知夏', info: '艺术楼一楼 101 音乐教室' },
    { subject: '美术', name: '叶清和', info: '艺术楼二楼 203 美术教室' },
    { subject: '信息技术', name: '陆文博', info: '科技楼三楼计算机房' },
    { subject: '体育', name: '赵一鸣', info: '体育组办公室（操场东侧）' }
  ];

  const rules = [
    '上课铃响前回到座位，课本和文具准备好。',
    '课间不追跑打闹，走廊靠右行，上下楼梯不推挤。',
    '作业当天完成，第二天早读前交给课代表。',
    '值日生放学前完成打扫，关灯、关窗、关投影。',
    '同学之间互相帮助，不说脏话，不取笑别人。',
    '手机、电话手表带到学校后交给班主任统一保管，放学时领回。'
  ];

  const notices = [
    { id: 'n1', tag: '家长会', title: '下周二 16:00 家长会', text: '下周二下午 16:00 在本班教室召开家长会，请提醒家长准时参加，并带一支笔。' },
    { id: 'n2', tag: '科学', title: '本周五前交科学小论文', text: '本周五放学前把科学小论文交给科学课代表沈知远，每人一份，A4 纸手写或打印均可。' },
    { id: 'n3', tag: '升旗', title: '下周一升旗仪式', text: '下周一 7:40 在操场举行升旗仪式，穿校服、戴红领巾，7:35 前到班级队伍集合。' },
    { id: 'n4', tag: '体育', title: '本周四跳绳测试', text: '本周四体育课进行一分钟跳绳测试，请带好跳绳，穿运动鞋。' },
    { id: 'n5', tag: '图书', title: '本周三前归还班级图书', text: '本周三前把借阅的班级图书归还到图书角，由图书管理员顾清禾登记。' }
  ];

  const events = [
    { id: 'e1', title: '下周三秋游', time: '下周三 07:40 集合', text: '学校南门集合，7:40 准时发车；自带午餐和温水，穿运动鞋；下午 15:30 返校。' },
    { id: 'e2', title: '下周五读书分享会', time: '下周五第六节课 14:30—15:10', text: '在教室举行《草房子》读书分享会，每人准备 3 分钟发言，带好读书卡。' },
    { id: 'e3', title: '科学小论文评比', time: '本月截止', text: '优秀科学小论文贴在教室后墙“科学角”，作者在班会课上分享选题思路。' },
    { id: 'e4', title: '“一帮一”学习互助', time: '每周二、周四午休 12:40—13:10', text: '在图书角进行：语文找何书宁，数学找陆景行，英语找江予辰；有疑问提前把题目写在便利贴上。' }
  ];

  // 班级文化与支持（键名、内容按模板原样）
  const culture = [
    { label: '图书角', text: '教室后墙左侧的图书角有 186 本书，分文学、科学、历史、绘本四类。凭“阅读存折”借阅，每次 1 本、两周内归还；每周三午休开放，由图书管理员顾清禾登记。' },
    { label: '心语信箱与心理支持', text: '讲台旁设有“心语信箱”，可以匿名投递心里话，方明远老师每周五放学前开箱。需要当面聊，可以找方明远老师（三楼 302 办公室），或周三中午到行政楼二楼 206 心理咨询室找心理老师。' },
    { label: '一帮一', text: '每周二、周四午休 12:40—13:10 在图书角，语文找何书宁、数学找陆景行、英语找江予辰。' },
    { label: '班费公开', text: '班费由生活委员唐若溪管理，每笔支出都在教室后墙“班务公开”栏每月公示。' },
    { label: '班级荣誉', text: '2026 年秋季运动会五年级组团体第二名；2026 年 9 月“最美教室”评比一等奖；2026 年 10 月五年级经典诵读比赛二等奖。' }
  ];

  const basic = {
    school: '五一小学',
    className: '五年级X班',
    shortName: '五X班',
    founded: '2024 年 9 月',
    slogan: '快乐学习，天天向上',
    motto: '今日事今日毕，每天进步一点点',
    studentCount: '34 人（示例教学班）',
    classroom: '教学楼三楼 X05 教室',
    headTeacher: '方明远（班主任，教语文）',
    headTeacherOffice: '教学楼三楼 302 办公室',
    headTeacherQa: '周二、周四午休 12:40—13:10',
    publishChannel: '班级事务在教室后墙“班级公告栏”和班级群同步发布；成绩和个人评语只单独发给家长，不在群里公布。',
    monthTheme: '本月班级主题是“专注与友善”，全班共读《草房子》，优秀读书卡贴在教室后墙“成长园地”。',
    roleDistribution: '12 人承担班干部 / 课代表 / 图书管理员岗位，10 人为值日生，其余 12 人为普通学生。'
  };

  const manual = {
    know: '班级档案里的课表、作息、值日、班干部、任课老师、班级公约、通知和活动；以及你本人明确告知或允许自动整理的偏好、计划和提醒。',
    unknown: '同学的姓名与学号（只用于本地展示班级档案，不发送给外部模型）、家庭住址、电话号码、身份证号、账号密码和成绩等隐私信息；其他同学的私人记忆。',
    speak: '用五年级同学听得懂的话回答：先给结论，再给依据，一般 2—4 句；不知道就直说“这个我不知道”，绝不编造。'
  };

  // 预设使用者与权限（初始密码只在首次初始化时用于 PBKDF2 派生，不保存明文）
  const presetUsers = [
    { id: 'u_lujingxing', username: 'u_lujingxing', displayName: '陆景行', identity: '学生', note: '数学课代表', password: '123456', preset: true, permission: 'student' },
    { id: 'u_sunianan', username: 'u_sunianan', displayName: '苏念安', identity: '学生', note: '学习委员', password: '123456', preset: true, permission: 'student' },
    { id: 'u_linxiaoman', username: 'u_linxiaoman', displayName: '林小满', identity: '学生', note: '班长', password: '123456', preset: true, permission: 'student' },
    { id: 'u_fangmingyuan', username: 'u_fangmingyuan', displayName: '方明远老师', identity: '教师', note: '班主任 · 语文', password: '123456', preset: true, permission: 'head_teacher' },
    { id: 'u_guest', username: 'u_guest', displayName: '访客', identity: '访客', note: '无密码 · 最小权限 · 仅体验', password: null, preset: true, permission: 'guest' }
  ];
  const HEAD_TEACHER_ID = 'u_fangmingyuan';
  const GUEST_ID = 'u_guest';

  // 预置示例长期记忆（12 条）
  const seedMemories = [
    { userId: 'u_lujingxing', scope: 'personal', slot: 'favorite_color', category: '偏好', title: '最喜欢的颜色', content: '我最喜欢的颜色是蓝色', importance: 3, ttlDays: null, pinned: false, source: '预置示例 · 本人告知', ageDays: 8 },
    { userId: 'u_lujingxing', scope: 'personal', slot: 'allergy:花生', category: '健康提醒', title: '过敏提醒', content: '我对花生过敏，不能接触或食用含花生的食物', importance: 5, ttlDays: null, pinned: false, source: '预置示例 · 本人告知', ageDays: 12 },
    { userId: 'u_lujingxing', scope: 'personal', slot: 'explain_style', category: '学习习惯', title: '学习方式偏好', content: '讲数学题时，我喜欢先用画图或线段图帮助理解，再看算式', importance: 4, ttlDays: null, pinned: false, source: '预置示例 · 本人告知', ageDays: 10 },
    { userId: 'u_lujingxing', scope: 'personal', slot: 'role', category: '班级职务', title: '班级职务', content: '我是数学课代表，负责每天早读前收齐数学作业并登记缺交名单', importance: 4, ttlDays: null, pinned: false, source: '预置示例 · 班级档案', ageDays: 40 },
    { userId: 'u_lujingxing', scope: 'personal', slot: 'hobby:足球', category: '偏好', title: '兴趣爱好', content: '我喜欢踢足球', importance: 3, ttlDays: null, pinned: false, source: '预置示例 · 聊天整理', ageDays: 16 },
    { userId: 'u_lujingxing', scope: 'personal', slot: 'event:机器人比赛', category: '日程提醒', title: '机器人比赛', content: '下周四下午我要参加校机器人社团展示活动，需要提前准备作品说明卡', importance: 4, ttlDays: 10, pinned: false, source: '预置示例 · 本人告知', ageDays: 0 },
    { userId: 'u_sunianan', scope: 'personal', slot: 'favorite_color', category: '偏好', title: '最喜欢的颜色', content: '我最喜欢的颜色是紫色', importance: 3, ttlDays: null, pinned: false, source: '预置示例 · 本人告知', ageDays: 9 },
    { userId: 'u_sunianan', scope: 'personal', slot: 'allergy:芒果', category: '健康提醒', title: '过敏提醒', content: '我对芒果过敏，不能接触或食用含芒果的食物', importance: 5, ttlDays: null, pinned: false, source: '预置示例 · 本人告知', ageDays: 14 },
    { userId: 'u_sunianan', scope: 'personal', slot: 'hobby:画画', category: '偏好', title: '兴趣爱好', content: '我喜欢画画，尤其喜欢画水彩风景', importance: 3, ttlDays: null, pinned: false, source: '预置示例 · 聊天整理', ageDays: 11 },
    { userId: 'u_linxiaoman', scope: 'personal', slot: 'hobby:篮球', category: '偏好', title: '兴趣爱好', content: '我喜欢打篮球', importance: 3, ttlDays: null, pinned: false, source: '预置示例 · 本人告知', ageDays: 7 },
    { userId: 'class', scope: 'class', slot: 'notice:秋游集合', category: '班级通知', title: '秋游集合调整', content: '下周三秋游改为在学校南门集合，7:40 准时发车，请穿运动鞋并自带午餐和温水', importance: 5, ttlDays: 12, pinned: true, source: '班主任发布', ageDays: 0 },
    { userId: 'class', scope: 'class', slot: 'notice:共读登记', category: '班级通知', title: '共读《草房子》登记', content: '本月班级共读《草房子》，每周三午休可以到图书角找顾清禾登记阅读进度', importance: 3, ttlDays: 30, pinned: false, source: '班主任发布', ageDays: 0 }
  ];

  const defaults = {
    autoOrganize: true,
    halfLifeDays: 30,
    capacity: 40,
    model: 'deepseek-flash',
    fallbackModels: ['deepseek-v4-flash', 'deepseek-chat'],
    apiBase: 'https://api.deepseek.com/chat/completions',
    apiBaseStrict: 'https://api.deepseek.com/beta/chat/completions',
    strictTools: true,
    stream: true,
    maxToolRounds: 4,
    voice: {
      model: 'FunAudioLLM/SenseVoiceSmall',
      maxSeconds: 30,
      timeoutMs: 60000,
      sampleRate: 16000
    }
  };

  CS.PRESET = {
    source: '预设班级信息（示例数据）',
    basic, students, periods, timetable, schedule, duty, roles, teachers, rules, notices, events, culture,
    manual, presetUsers, HEAD_TEACHER_ID, GUEST_ID, seedMemories, defaults
  };
  CS.DEFAULT_PROFILE = function () {
    return JSON.parse(JSON.stringify({ basic, students, periods, timetable, schedule, duty, roles, teachers, rules, notices, events, culture }));
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = CS.PRESET;
})(typeof window !== 'undefined' ? window : globalThis);
