/* 班级小管家 · 预设模板内容（可信底座，原样内置，不得编造或删改） */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ClassPreset = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var HEAD_TEACHER_ID = 'u_fangmingyuan';

  var rawTemplate = [
    '================================================================',
    '预设模板内容（必填：请原样内置到班级小管家智能体中，不得编造或删改）',
    '================================================================',
    '',
    '【一、班级基础信息】',
    '学校：五一小学',
    '班级：五年级X班（简称「五X班」）',
    '建班时间：2024 年 9 月',
    '口号：快乐学习，天天向上',
    '班训：今日事今日毕，每天进步一点点',
    '班级人数：34 人（示例教学班）',
    '教室：教学楼三楼 X05 教室',
    '班主任：方明远（班主任，教语文）',
    '班主任办公室：教学楼三楼 302 办公室',
    '班主任答疑时间：周二、周四午休 12:40—13:10',
    '发布渠道：班级事务在教室后墙“班级公告栏”和班级群同步发布；成绩和个人评语只单独发给家长，不在群里公布。',
    '本月主题：本月班级主题是“专注与友善”，全班共读《草房子》，优秀读书卡贴在教室后墙“成长园地”。',
    '',
    '【二、学生名单（34 人：学号 / 姓名 / 身份）】',
    '1 林小满 班长',
    '2 周子航 副班长',
    '3 苏念安 学习委员',
    '4 陈星遥 劳动委员',
    '5 许嘉言 体育委员',
    '6 唐若溪 生活委员',
    '7 宋语桐 文艺委员',
    '8 何书宁 语文课代表',
    '9 陆景行 数学课代表',
    '10 江予辰 英语课代表',
    '11 沈知远 科学课代表',
    '12 顾清禾 图书管理员',
    '13 梁宇航 值日生',
    '14 程一诺 值日生',
    '15 白芷晴 值日生',
    '16 夏沐阳 值日生',
    '17 叶知秋 值日生',
    '18 温以宁 值日生',
    '19 贺云舟 值日生',
    '20 宁致远 值日生',
    '21 乔安琪 值日生',
    '22 石清妍 值日生',
    '23 方亦辰 学生',
    '24 余思齐 学生',
    '25 罗嘉树 学生',
    '26 崔明哲 学生',
    '27 范景铄 学生',
    '28 邵语晴 学生',
    '29 段承宇 学生',
    '30 苏晚晴 学生',
    '31 秦朗 学生',
    '32 孟诗涵 学生',
    '33 裴安然 学生',
    '34 邹逸凡 学生',
    '身份分布：12 人承担班干部 / 课代表 / 图书管理员岗位，10 人为值日生，其余 12 人为普通学生。',
    '',
    '【三、课程表（周一至周五，每天 6 节）】',
    '节次与时间：第一节课 08:30—09:10（上午）；第二节课 09:20—10:00（上午）；第三节课 10:30—11:10（上午）；第四节课 11:20—12:00（上午）；第五节课 13:40—14:20（下午）；第六节课 14:30—15:10（下午）。',
    '周一：语文、数学、英语、体育、音乐、班会',
    '周二：数学、语文、科学、美术、英语、自习',
    '周三：英语、数学、语文、科学、信息技术、阅读',
    '周四：语文、数学、科学、体育、美术、劳动',
    '周五：数学、英语、语文、音乐、劳动实践、阅读',
    '',
    '【四、一日作息（14 段）】',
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
    '16:30 放学（周五 15:40 放学）',
    '',
    '【五、值日安排（周一至周五，每天 2 人）】',
    '周一：梁宇航、程一诺',
    '周二：白芷晴、夏沐阳',
    '周三：叶知秋、温以宁',
    '周四：贺云舟、宁致远',
    '周五：乔安琪、石清妍',
    '轮换规则：按学号顺序轮流，每天 2 人，一周轮换一次。第一人擦黑板、整理讲台；第二人扫地、倒垃圾，并负责关灯、关窗、关投影。值日生 16:00 开始，16:30 前完成并请班主任检查。',
    '',
    '【六、班干部与课代表（12 个岗位及职责）】',
    '班长 林小满：统领班务，早读领读，老师不在时维持纪律',
    '副班长 周子航：协助班长，负责点名与请假登记',
    '学习委员 苏念安：统计各科作业，组织“一帮一”学习互助',
    '劳动委员 陈星遥：安排值日检查，管理清洁工具',
    '体育委员 许嘉言：整队、领操，管理体育器材',
    '生活委员 唐若溪：管理班费与饮水，维持午餐秩序',
    '文艺委员 宋语桐：组织班会节目，负责黑板报',
    '语文课代表 何书宁：早读前收齐语文作业并登记',
    '数学课代表 陆景行：早读前收齐数学作业并登记缺交名单',
    '英语课代表 江予辰：收齐英语作业，带领早读英语',
    '科学课代表 沈知远：收发科学学具，协助实验课准备',
    '图书管理员 顾清禾：图书角借阅登记与整理',
    '',
    '【七、任课老师（8 位）】',
    '语文 方明远：班主任；三楼 302 办公室；周二、周四午休 12:40—13:10 答疑',
    '数学 沈若溪：二楼 208 办公室；周三午休 12:40—13:10 答疑',
    '英语 唐静怡：三楼 306 办公室；周一、周三午休答疑',
    '科学 顾辰星：实验楼二楼 205 办公室；周五午休答疑',
    '音乐 林知夏：艺术楼一楼 101 音乐教室',
    '美术 叶清和：艺术楼二楼 203 美术教室',
    '信息技术 陆文博：科技楼三楼计算机房',
    '体育 赵一鸣：体育组办公室（操场东侧）',
    '',
    '【八、班级公约（6 条）】',
    '1. 上课铃响前回到座位，课本和文具准备好。',
    '2. 课间不追跑打闹，走廊靠右行，上下楼梯不推挤。',
    '3. 作业当天完成，第二天早读前交给课代表。',
    '4. 值日生放学前完成打扫，关灯、关窗、关投影。',
    '5. 同学之间互相帮助，不说脏话，不取笑别人。',
    '6. 手机、电话手表带到学校后交给班主任统一保管，放学时领回。',
    '',
    '【九、班级通知（5 条）】',
    'n1 [家长会] 下周二 16:00 家长会：下周二下午 16:00 在本班教室召开家长会，请提醒家长准时参加，并带一支笔。',
    'n2 [科学] 本周五前交科学小论文：本周五放学前把科学小论文交给科学课代表沈知远，每人一份，A4 纸手写或打印均可。',
    'n3 [升旗] 下周一升旗仪式：下周一 7:40 在操场举行升旗仪式，穿校服、戴红领巾，7:35 前到班级队伍集合。',
    'n4 [体育] 本周四跳绳测试：本周四体育课进行一分钟跳绳测试，请带好跳绳，穿运动鞋。',
    'n5 [图书] 本周三前归还班级图书：本周三前把借阅的班级图书归还到图书角，由图书管理员顾清禾登记。',
    '',
    '【十、近期活动（4 项）】',
    'e1 下周三秋游｜下周三 07:40 集合：学校南门集合，7:40 准时发车；自带午餐和温水，穿运动鞋；下午 15:30 返校。',
    'e2 下周五读书分享会｜下周五第六节课 14:30—15:10：在教室举行《草房子》读书分享会，每人准备 3 分钟发言，带好读书卡。',
    'e3 科学小论文评比｜本月截止：优秀科学小论文贴在教室后墙“科学角”，作者在班会课上分享选题思路。',
    'e4 “一帮一”学习互助｜每周二、周四午休 12:40—13:10：在图书角进行：语文找何书宁，数学找陆景行，英语找江予辰；有疑问提前把题目写在便利贴上。',
    '',
    '【十一、班级文化与支持】',
    '图书角：教室后墙左侧的图书角有 186 本书，分文学、科学、历史、绘本四类。凭“阅读存折”借阅，每次 1 本、两周内归还；每周三午休开放，由图书管理员顾清禾登记。',
    '心语信箱与心理支持：讲台旁设有“心语信箱”，可以匿名投递心里话，方明远老师每周五放学前开箱。需要当面聊，可以找方明远老师（三楼 302 办公室），或周三中午到行政楼二楼 206 心理咨询室找心理老师。',
    '一帮一：每周二、周四午休 12:40—13:10 在图书角，语文找何书宁、数学找陆景行、英语找江予辰。',
    '班费公开：班费由生活委员唐若溪管理，每笔支出都在教室后墙“班务公开”栏每月公示。',
    '班级荣誉：2026 年秋季运动会五年级组团体第二名；2026 年 9 月“最美教室”评比一等奖；2026 年 10 月五年级经典诵读比赛二等奖。',
    '',
    '【十二、预设使用者与权限】',
    'u_lujingxing 陆景行（学生，数学课代表，初始密码 123456）',
    'u_sunianan 苏念安（学生，学习委员，初始密码 123456）',
    'u_linxiaoman 林小满（学生，班长，初始密码 123456）',
    'u_fangmingyuan 方明远老师（教师，班主任 · 语文，可信班主任账号 HEAD_TEACHER_ID = u_fangmingyuan，初始密码 123456）',
    'u_guest 访客（无密码、最小权限、独立会话，仅体验，不保存敏感信息）',
    '注册身份可选：学生 / 老师 / 其他 / 自定义；身份仅作显示，新注册用户一律学生权限。班级档案与班级共享记忆的维护权限、待确认项审批权限只绑定 u_fangmingyuan。',
    '',
    '【十三、《班级小管家说明书》三句话】',
    '知道：班级档案里的课表、作息、值日、班干部、任课老师、班级公约、通知和活动；以及你本人明确告知或允许自动整理的偏好、计划和提醒。',
    '不知道：同学的姓名与学号（只用于本地展示班级档案，不发送给外部模型）、家庭住址、电话号码、身份证号、账号密码和成绩等隐私信息；其他同学的私人记忆。',
    '该怎么说话：用五年级同学听得懂的话回答：先给结论，再给依据，一般 2—4 句；不知道就直说“这个我不知道”，绝不编造。',
    '',
    '【十四、预置示例长期记忆（12 条，首次打开即载入；时间相对首次启动生成）】',
    '1. u_lujingxing / personal / favorite_color / 偏好 / 最喜欢的颜色：我最喜欢的颜色是蓝色（重要度 3，无 TTL，来源：预置示例 · 本人告知）',
    '2. u_lujingxing / personal / allergy:花生 / 健康提醒 / 过敏提醒：我对花生过敏，不能接触或食用含花生的食物（重要度 5，无 TTL，来源：预置示例 · 本人告知）',
    '3. u_lujingxing / personal / explain_style / 学习习惯 / 学习方式偏好：讲数学题时，我喜欢先用画图或线段图帮助理解，再看算式（重要度 4，无 TTL，来源：预置示例 · 本人告知）',
    '4. u_lujingxing / personal / role / 班级职务 / 班级职务：我是数学课代表，负责每天早读前收齐数学作业并登记缺交名单（重要度 4，无 TTL，来源：预置示例 · 班级档案）',
    '5. u_lujingxing / personal / hobby:足球 / 偏好 / 兴趣爱好：我喜欢踢足球（重要度 3，无 TTL，来源：预置示例 · 聊天整理）',
    '6. u_lujingxing / personal / event:机器人比赛 / 日程提醒 / 机器人比赛：下周四下午我要参加校机器人社团展示活动，需要提前准备作品说明卡（重要度 4，TTL 10 天，来源：预置示例 · 本人告知）',
    '7. u_sunianan / personal / favorite_color / 偏好 / 最喜欢的颜色：我最喜欢的颜色是紫色（重要度 3，无 TTL，来源：预置示例 · 本人告知）',
    '8. u_sunianan / personal / allergy:芒果 / 健康提醒 / 过敏提醒：我对芒果过敏，不能接触或食用含芒果的食物（重要度 5，无 TTL，来源：预置示例 · 本人告知）',
    '9. u_sunianan / personal / hobby:画画 / 偏好 / 兴趣爱好：我喜欢画画，尤其喜欢画水彩风景（重要度 3，无 TTL，来源：预置示例 · 聊天整理）',
    '10. u_linxiaoman / personal / hobby:篮球 / 偏好 / 兴趣爱好：我喜欢打篮球（重要度 3，无 TTL，来源：预置示例 · 本人告知）',
    '11. class / class / notice:秋游集合 / 班级通知 / 秋游集合调整：下周三秋游改为在学校南门集合，7:40 准时发车，请穿运动鞋并自带午餐和温水（重要度 5，TTL 12 天，固定，来源：班主任发布）',
    '12. class / class / notice:共读登记 / 班级通知 / 共读《草房子》登记：本月班级共读《草房子》，每周三午休可以到图书角找顾清禾登记阅读进度（重要度 3，TTL 30 天，来源：班主任发布）',
    '分布：陆景行 6 条、苏念安 3 条、林小满 1 条、班级共享 2 条；其中 3 条带 TTL（10 天、12 天、30 天，秋游集合调整同时为固定项），便于演示到期遗忘。',
    '',
    '【十五、默认策略值】',
    '自动整理：开；记忆半衰期：30 天；每用户容量：40 条；默认模型：deepseek-flash（备选 deepseek-v4-flash / deepseek-chat）；API 地址：https://api.deepseek.com/chat/completions（strictTools 开启时改走 https://api.deepseek.com/beta/chat/completions）；strictTools：开；语音识别：本地 Web Speech API + 硅基流动 SenseVoice 双通道竞速（16kHz 单声道 WAV，最长 30 秒，超时 60000 ms）。'
  ].join('\n');

  var basicInfo = {
    '学校': '五一小学',
    '班级': '五年级X班（简称「五X班」）',
    '建班时间': '2024 年 9 月',
    '口号': '快乐学习，天天向上',
    '班训': '今日事今日毕，每天进步一点点',
    '班级人数': '34 人（示例教学班）',
    '教室': '教学楼三楼 X05 教室',
    '班主任': '方明远（班主任，教语文）',
    '班主任办公室': '教学楼三楼 302 办公室',
    '班主任答疑时间': '周二、周四午休 12:40—13:10',
    '发布渠道': '班级事务在教室后墙“班级公告栏”和班级群同步发布；成绩和个人评语只单独发给家长，不在群里公布。',
    '本月主题': '本月班级主题是“专注与友善”，全班共读《草房子》，优秀读书卡贴在教室后墙“成长园地”。'
  };

  var students = [
    { no: 1, name: '林小满', role: '班长', pinyin: 'linxiaoman', initials: 'lxm' },
    { no: 2, name: '周子航', role: '副班长', pinyin: 'zhouzihang', initials: 'zzh' },
    { no: 3, name: '苏念安', role: '学习委员', pinyin: 'sunianan', initials: 'sna' },
    { no: 4, name: '陈星遥', role: '劳动委员', pinyin: 'chenxingyao', initials: 'cxy' },
    { no: 5, name: '许嘉言', role: '体育委员', pinyin: 'xujiayan', initials: 'xjy' },
    { no: 6, name: '唐若溪', role: '生活委员', pinyin: 'tangruoxi', initials: 'trx' },
    { no: 7, name: '宋语桐', role: '文艺委员', pinyin: 'songyutong', initials: 'syt' },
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

  var periods = [
    { index: 1, name: '第一节课', time: '08:30—09:10', period: '上午' },
    { index: 2, name: '第二节课', time: '09:20—10:00', period: '上午' },
    { index: 3, name: '第三节课', time: '10:30—11:10', period: '上午' },
    { index: 4, name: '第四节课', time: '11:20—12:00', period: '上午' },
    { index: 5, name: '第五节课', time: '13:40—14:20', period: '下午' },
    { index: 6, name: '第六节课', time: '14:30—15:10', period: '下午' }
  ];

  var schedule = {
    '周一': ['语文', '数学', '英语', '体育', '音乐', '班会'],
    '周二': ['数学', '语文', '科学', '美术', '英语', '自习'],
    '周三': ['英语', '数学', '语文', '科学', '信息技术', '阅读'],
    '周四': ['语文', '数学', '科学', '体育', '美术', '劳动'],
    '周五': ['数学', '英语', '语文', '音乐', '劳动实践', '阅读']
  };

  var routine = [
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

  var duty = {
    '周一': ['梁宇航', '程一诺'],
    '周二': ['白芷晴', '夏沐阳'],
    '周三': ['叶知秋', '温以宁'],
    '周四': ['贺云舟', '宁致远'],
    '周五': ['乔安琪', '石清妍'],
    '轮换规则': '按学号顺序轮流，每天 2 人，一周轮换一次。第一人擦黑板、整理讲台；第二人扫地、倒垃圾，并负责关灯、关窗、关投影。值日生 16:00 开始，16:30 前完成并请班主任检查。'
  };

  var officers = [
    { post: '班长', name: '林小满', duty: '统领班务，早读领读，老师不在时维持纪律' },
    { post: '副班长', name: '周子航', duty: '协助班长，负责点名与请假登记' },
    { post: '学习委员', name: '苏念安', duty: '统计各科作业，组织“一帮一”学习互助' },
    { post: '劳动委员', name: '陈星遥', duty: '安排值日检查，管理清洁工具' },
    { post: '体育委员', name: '许嘉言', duty: '整队、领操，管理体育器材' },
    { post: '生活委员', name: '唐若溪', duty: '管理班费与饮水，维持午餐秩序' },
    { post: '文艺委员', name: '宋语桐', duty: '组织班会节目，负责黑板报' },
    { post: '语文课代表', name: '何书宁', duty: '早读前收齐语文作业并登记' },
    { post: '数学课代表', name: '陆景行', duty: '早读前收齐数学作业并登记缺交名单' },
    { post: '英语课代表', name: '江予辰', duty: '收齐英语作业，带领早读英语' },
    { post: '科学课代表', name: '沈知远', duty: '收发科学学具，协助实验课准备' },
    { post: '图书管理员', name: '顾清禾', duty: '图书角借阅登记与整理' }
  ];

  var teachers = [
    { subject: '语文', name: '方明远', detail: '班主任；三楼 302 办公室；周二、周四午休 12:40—13:10 答疑' },
    { subject: '数学', name: '沈若溪', detail: '二楼 208 办公室；周三午休 12:40—13:10 答疑' },
    { subject: '英语', name: '唐静怡', detail: '三楼 306 办公室；周一、周三午休答疑' },
    { subject: '科学', name: '顾辰星', detail: '实验楼二楼 205 办公室；周五午休答疑' },
    { subject: '音乐', name: '林知夏', detail: '艺术楼一楼 101 音乐教室' },
    { subject: '美术', name: '叶清和', detail: '艺术楼二楼 203 美术教室' },
    { subject: '信息技术', name: '陆文博', detail: '科技楼三楼计算机房' },
    { subject: '体育', name: '赵一鸣', detail: '体育组办公室（操场东侧）' }
  ];

  var rules = [
    '上课铃响前回到座位，课本和文具准备好。',
    '课间不追跑打闹，走廊靠右行，上下楼梯不推挤。',
    '作业当天完成，第二天早读前交给课代表。',
    '值日生放学前完成打扫，关灯、关窗、关投影。',
    '同学之间互相帮助，不说脏话，不取笑别人。',
    '手机、电话手表带到学校后交给班主任统一保管，放学时领回。'
  ];

  var notices = [
    { id: 'n1', tag: '家长会', title: '下周二 16:00 家长会', detail: '下周二下午 16:00 在本班教室召开家长会，请提醒家长准时参加，并带一支笔。' },
    { id: 'n2', tag: '科学', title: '本周五前交科学小论文', detail: '本周五放学前把科学小论文交给科学课代表沈知远，每人一份，A4 纸手写或打印均可。' },
    { id: 'n3', tag: '升旗', title: '下周一升旗仪式', detail: '下周一 7:40 在操场举行升旗仪式，穿校服、戴红领巾，7:35 前到班级队伍集合。' },
    { id: 'n4', tag: '体育', title: '本周四跳绳测试', detail: '本周四体育课进行一分钟跳绳测试，请带好跳绳，穿运动鞋。' },
    { id: 'n5', tag: '图书', title: '本周三前归还班级图书', detail: '本周三前把借阅的班级图书归还到图书角，由图书管理员顾清禾登记。' }
  ];

  var activities = [
    { id: 'e1', title: '下周三秋游', when: '下周三 07:40 集合', detail: '学校南门集合，7:40 准时发车；自带午餐和温水，穿运动鞋；下午 15:30 返校。' },
    { id: 'e2', title: '下周五读书分享会', when: '下周五第六节课 14:30—15:10', detail: '在教室举行《草房子》读书分享会，每人准备 3 分钟发言，带好读书卡。' },
    { id: 'e3', title: '科学小论文评比', when: '本月截止', detail: '优秀科学小论文贴在教室后墙“科学角”，作者在班会课上分享选题思路。' },
    { id: 'e4', title: '“一帮一”学习互助', when: '每周二、周四午休 12:40—13:10', detail: '在图书角进行：语文找何书宁，数学找陆景行，英语找江予辰；有疑问提前把题目写在便利贴上。' }
  ];

  var culture = [
    '图书角：教室后墙左侧的图书角有 186 本书，分文学、科学、历史、绘本四类。凭“阅读存折”借阅，每次 1 本、两周内归还；每周三午休开放，由图书管理员顾清禾登记。',
    '心语信箱与心理支持：讲台旁设有“心语信箱”，可以匿名投递心里话，方明远老师每周五放学前开箱。需要当面聊，可以找方明远老师（三楼 302 办公室），或周三中午到行政楼二楼 206 心理咨询室找心理老师。',
    '一帮一：每周二、周四午休 12:40—13:10 在图书角，语文找何书宁、数学找陆景行、英语找江予辰。',
    '班费公开：班费由生活委员唐若溪管理，每笔支出都在教室后墙“班务公开”栏每月公示。',
    '班级荣誉：2026 年秋季运动会五年级组团体第二名；2026 年 9 月“最美教室”评比一等奖；2026 年 10 月五年级经典诵读比赛二等奖。'
  ];

  var manual = {
    '知道': '班级档案里的课表、作息、值日、班干部、任课老师、班级公约、通知和活动；以及你本人明确告知或允许自动整理的偏好、计划和提醒。',
    '不知道': '同学的姓名与学号（只用于本地展示班级档案，不发送给外部模型）、家庭住址、电话号码、身份证号、账号密码和成绩等隐私信息；其他同学的私人记忆。',
    '该怎么说话': '用五年级同学听得懂的话回答：先给结论，再给依据，一般 2—4 句；不知道就直说“这个我不知道”，绝不编造。'
  };

  var defaultUsers = [
    { id: 'u_lujingxing', name: '陆景行', role: 'student', displayRole: '学生，数学课代表', initialPassword: '123456', studentNo: 9, preset: true },
    { id: 'u_sunianan', name: '苏念安', role: 'student', displayRole: '学生，学习委员', initialPassword: '123456', studentNo: 3, preset: true },
    { id: 'u_linxiaoman', name: '林小满', role: 'student', displayRole: '学生，班长', initialPassword: '123456', studentNo: 1, preset: true },
    { id: 'u_fangmingyuan', name: '方明远老师', role: 'teacher', displayRole: '教师，班主任 · 语文', initialPassword: '123456', preset: true },
    { id: 'u_guest', name: '访客', role: 'guest', displayRole: '访客（无密码、最小权限、独立会话，仅体验，不保存敏感信息）', preset: true }
  ];

  /* 12 条示例记忆：时间相对首次启动生成，由 store 初始化时填充 recordedAt / validFrom */
  var sampleMemories = [
    { ownerId: 'u_lujingxing', scope: 'personal', slot: 'favorite_color', category: '偏好', title: '最喜欢的颜色', content: '我最喜欢的颜色是蓝色', importance: 3, ttlDays: null, pinned: false, source: '预置示例 · 本人告知', confidence: 1, path: 'A' },
    { ownerId: 'u_lujingxing', scope: 'personal', slot: 'allergy:花生', category: '健康提醒', title: '过敏提醒', content: '我对花生过敏，不能接触或食用含花生的食物', importance: 5, ttlDays: null, pinned: false, source: '预置示例 · 本人告知', confidence: 1, path: 'A' },
    { ownerId: 'u_lujingxing', scope: 'personal', slot: 'explain_style', category: '学习习惯', title: '学习方式偏好', content: '讲数学题时，我喜欢先用画图或线段图帮助理解，再看算式', importance: 4, ttlDays: null, pinned: false, source: '预置示例 · 本人告知', confidence: 1, path: 'A' },
    { ownerId: 'u_lujingxing', scope: 'personal', slot: 'role', category: '班级职务', title: '班级职务', content: '我是数学课代表，负责每天早读前收齐数学作业并登记缺交名单', importance: 4, ttlDays: null, pinned: false, source: '预置示例 · 班级档案', confidence: 1, path: 'A' },
    { ownerId: 'u_lujingxing', scope: 'personal', slot: 'hobby:足球', category: '偏好', title: '兴趣爱好', content: '我喜欢踢足球', importance: 3, ttlDays: null, pinned: false, source: '预置示例 · 聊天整理', confidence: 0.9, path: 'B' },
    { ownerId: 'u_lujingxing', scope: 'personal', slot: 'event:机器人比赛', category: '日程提醒', title: '机器人比赛', content: '下周四下午我要参加校机器人社团展示活动，需要提前准备作品说明卡', importance: 4, ttlDays: 10, pinned: false, source: '预置示例 · 本人告知', confidence: 1, path: 'A' },
    { ownerId: 'u_sunianan', scope: 'personal', slot: 'favorite_color', category: '偏好', title: '最喜欢的颜色', content: '我最喜欢的颜色是紫色', importance: 3, ttlDays: null, pinned: false, source: '预置示例 · 本人告知', confidence: 1, path: 'A' },
    { ownerId: 'u_sunianan', scope: 'personal', slot: 'allergy:芒果', category: '健康提醒', title: '过敏提醒', content: '我对芒果过敏，不能接触或食用含芒果的食物', importance: 5, ttlDays: null, pinned: false, source: '预置示例 · 本人告知', confidence: 1, path: 'A' },
    { ownerId: 'u_sunianan', scope: 'personal', slot: 'hobby:画画', category: '偏好', title: '兴趣爱好', content: '我喜欢画画，尤其喜欢画水彩风景', importance: 3, ttlDays: null, pinned: false, source: '预置示例 · 聊天整理', confidence: 0.9, path: 'B' },
    { ownerId: 'u_linxiaoman', scope: 'personal', slot: 'hobby:篮球', category: '偏好', title: '兴趣爱好', content: '我喜欢打篮球', importance: 3, ttlDays: null, pinned: false, source: '预置示例 · 本人告知', confidence: 1, path: 'A' },
    { ownerId: 'class', scope: 'class', slot: 'notice:秋游集合', category: '班级通知', title: '秋游集合调整', content: '下周三秋游改为在学校南门集合，7:40 准时发车，请穿运动鞋并自带午餐和温水', importance: 5, ttlDays: 12, pinned: true, source: '班主任发布', confidence: 1, path: 'A', requireTeacher: true },
    { ownerId: 'class', scope: 'class', slot: 'notice:共读登记', category: '班级通知', title: '共读《草房子》登记', content: '本月班级共读《草房子》，每周三午休可以到图书角找顾清禾登记阅读进度', importance: 3, ttlDays: 30, pinned: false, source: '班主任发布', confidence: 1, path: 'A', requireTeacher: true }
  ];

  var defaults = {
    autoOrganize: true,
    halfLifeDays: 30,
    capacityPerUser: 40,
    model: 'deepseek-flash',
    modelFallbacks: ['deepseek-v4-flash', 'deepseek-chat'],
    apiBase: 'https://api.deepseek.com/chat/completions',
    strictApiBase: 'https://api.deepseek.com/beta/chat/completions',
    strictTools: true,
    senseVoiceEndpoint: 'https://api.siliconflow.cn/v1/audio/transcriptions',
    senseVoiceModel: 'FunAudioLLM/SenseVoiceSmall',
    voiceTimeoutMs: 60000,
    maxAudioSeconds: 30,
    maxImages: 4,
    maxImageMB: 8
  };

  function freshProfile() {
    return {
      basicInfo: JSON.parse(JSON.stringify(basicInfo)),
      students: JSON.parse(JSON.stringify(students)),
      periods: JSON.parse(JSON.stringify(periods)),
      schedule: JSON.parse(JSON.stringify(schedule)),
      routine: JSON.parse(JSON.stringify(routine)),
      duty: JSON.parse(JSON.stringify(duty)),
      officers: JSON.parse(JSON.stringify(officers)),
      teachers: JSON.parse(JSON.stringify(teachers)),
      rules: JSON.parse(JSON.stringify(rules)),
      notices: JSON.parse(JSON.stringify(notices)),
      activities: JSON.parse(JSON.stringify(activities)),
      culture: JSON.parse(JSON.stringify(culture))
    };
  }

  /* 8 个可由班主任编辑的分页 */
  var editablePages = ['basicInfo', 'schedule', 'routine', 'duty', 'officers', 'teachers', 'notices', 'activities'];

  var pageLabels = {
    basicInfo: '班级基础信息',
    students: '学生名单',
    schedule: '课程表',
    routine: '一日作息',
    duty: '值日安排',
    officers: '班干部与课代表',
    teachers: '任课老师',
    rules: '班级公约',
    notices: '班级通知',
    activities: '近期活动',
    culture: '班级文化与支持'
  };

  return {
    HEAD_TEACHER_ID: HEAD_TEACHER_ID,
    rawTemplate: rawTemplate,
    basicInfo: basicInfo,
    students: students,
    periods: periods,
    schedule: schedule,
    routine: routine,
    duty: duty,
    officers: officers,
    teachers: teachers,
    rules: rules,
    notices: notices,
    activities: activities,
    culture: culture,
    manual: manual,
    defaultUsers: defaultUsers,
    sampleMemories: sampleMemories,
    defaults: defaults,
    editablePages: editablePages,
    pageLabels: pageLabels,
    freshProfile: freshProfile
  };
});
