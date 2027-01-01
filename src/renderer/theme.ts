import type { ReminderSoundId, ThemeId } from '../shared/types';

export interface Quote {
  id: string;
  original: string;
  text: string;
  author: string;
  source: string;
}

export const QUOTES: Record<ThemeId, Quote[]> = {
  chinese: [
    { id: 'cn-1', original: '如月之恒，如日之升。', text: '像月亮渐渐圆满，像太阳正在升起。', author: '《诗经》', source: '小雅 · 天保' },
    { id: 'cn-2', original: '尺之木，必有节目；寸之玉，必有瑕瓋。', text: '再小的东西也有它的纹理与欠缺，完整不在无瑕，而在真实。', author: '《吕氏春秋》', source: '离俗览' },
    { id: 'cn-3', original: '且将新火试新茶，诗酒趁年华。', text: '且点新火，煮一壶新茶，把诗与酒都趁在好年华里。', author: '苏轼', source: '望江南 · 超然台作' },
    { id: 'cn-4', original: '行到水穷处，坐看云起时。', text: '走到流水尽头，就坐下来，看云从山间升起。', author: '王维', source: '终南别业' },
    { id: 'cn-5', original: '盛年不重来，一日难再晨。及时当勉励，岁月不待人。', text: '好时光不会重来，一天没有第二个清晨；趁着此刻，认真生活。', author: '陶渊明', source: '杂诗' },
    { id: 'cn-6', original: '海内存知己，天涯若比邻。', text: '四海之内有知己，纵隔天涯，也像住在邻家。', author: '王勃', source: '送杜少府之任蜀州' },
    { id: 'cn-7', original: '草木有本心，何求美人折。', text: '草木自有它的本心，并不为了谁的攀折才芬芳。', author: '张九龄', source: '感遇' },
    { id: 'cn-8', original: '人生天地间，忽如远行客。', text: '人活在天地之间，匆匆如同远行的客人。', author: '《古诗十九首》', source: '青青陵上柏' },
    { id: 'cn-9', original: '知者不惑，仁者不忧，勇者不惧。', text: '明理的人不迷惑，怀仁的人不忧愁，勇敢的人不畏惧。', author: '《论语》', source: '子罕' },
    { id: 'cn-10', original: '博观而约取，厚积而薄发。', text: '广泛地看，精要地取；丰厚地积累，从容地表达。', author: '苏轼', source: '稼说送张琥' },
    { id: 'cn-11', original: '山光悦鸟性，潭影空人心。', text: '山色让飞鸟自在，潭水的清影使人心里空明。', author: '常建', source: '题破山寺后禅院' },
    { id: 'cn-12', original: '惟江上之清风，与山间之明月，耳得之而为声，目遇之而成色。', text: '江上的清风与山间的明月，不须占有，听见、看见，便已拥有。', author: '苏轼', source: '赤壁赋' },
    { id: 'cn-13', original: '日日是好日。', text: '把今天过好，就是好日子。', author: '云门文偃', source: '碧岩录' },
    { id: 'cn-14', original: '岂能尽如人意，但求无愧我心。', text: '世事未必样样合意，只愿每一次选择都对得起自己的心。', author: '刘伯温', source: '传世格言' },
    { id: 'cn-15', original: '水流心不竞，云在意俱迟。', text: '水自流，心不争；云在天，意也从容。', author: '杜甫', source: '江亭' },
    { id: 'cn-16', original: '读书之乐何处寻，数点梅花天地心。', text: '读书的快乐在哪里？就在几点梅花里，看见天地一颗澄明的心。', author: '翁森', source: '四时读书乐' },
    { id: 'cn-17', original: '四时行焉，百物生焉，天何言哉？', text: '四季运行，万物生长，天何曾多说什么呢？', author: '《论语》', source: '阳货' },
    { id: 'cn-18', original: '逝者如斯夫，不舍昼夜。', text: '流去的时间就像这条河，昼夜不曾停歇。', author: '《论语》', source: '子罕' },
    { id: 'cn-19', original: '知者乐水，仁者乐山；知者动，仁者静。', text: '明智的人从水中得到快乐，仁厚的人从山中得到快乐；一动一静，各有其所。', author: '《论语》', source: '雍也' },
    { id: 'cn-20', original: '吾日三省吾身：为人谋而不忠乎？与朋友交而不信乎？传不习乎？', text: '每天从三处省察自己：替别人做事有没有尽心？与朋友相交有没有守信？所学有没有温习实践？', author: '曾子', source: '《论语·学而》' },
    { id: 'cn-21', original: '见贤思齐焉，见不贤而内自省也。', text: '见到贤者，就想着向他看齐；见到不贤的人，就回头省察自己。', author: '《论语》', source: '里仁' },
    { id: 'cn-22', original: '君子和而不同，小人同而不和。', text: '君子相处融洽，却不必处处相同；小人表面一致，内心并不和洽。', author: '《论语》', source: '子路' },
    { id: 'cn-23', original: '三人行，必有我师焉。择其善者而从之，其不善者而改之。', text: '几个人同行，其中一定有可向我学习的人；好的学，不好的便照着自己改。', author: '《论语》', source: '述而' },
    { id: 'cn-24', original: '苟日新，日日新，又日新。', text: '若能在今天自新，便日复一日地自新，又在新的一天继续自新。', author: '《礼记》', source: '大学 · 汤之盘铭' },
    { id: 'cn-25', original: '知是行之始，行是知之成。', text: '知是行的开端，行是知的完成；明白与做到，本是一件事的两面。', author: '王阳明', source: '《传习录》' },
    { id: 'cn-26', original: '老吾老，以及人之老；幼吾幼，以及人之幼。', text: '敬爱自己的长辈，也把这份心推及他人的长辈；爱护自己的孩子，也推及他人的孩子。', author: '《孟子》', source: '梁惠王上' },
    { id: 'cn-27', original: '天行有常，不为尧存，不为桀亡。', text: '天道的运行有它恒常的规律，不因尧贤便存在，也不因桀暴便消失。', author: '《荀子》', source: '天论' },
    { id: 'cn-28', original: '天地有大美而不言，四时有明法而不议，万物有成理而不说。', text: '天地有大美而不言语，四季有明白的法则而不议论，万物有既成的道理而不解释。', author: '《庄子》', source: '知北游' },
    { id: 'cn-29', original: '一阴一阳之谓道。', text: '一阴一阳相反相成，这便是道。', author: '《周易》', source: '系辞上' },
    { id: 'cn-30', original: '穷则变，变则通，通则久。', text: '走到尽头就要变化，变化才能通达，通达方能长久。', author: '《周易》', source: '系辞下' },
    { id: 'cn-31', original: '其作始也简，其将毕也必巨。', text: '事情开头往往简朴，到将要成就时，必已积成其大。', author: '《庄子》', source: '人间世' },
    { id: 'cn-32', original: '不积跬步，无以至千里；不积小流，无以成江海。', text: '不一步步积累，就走不到千里；不汇聚细小水流，就成不了江海。', author: '《荀子》', source: '劝学' }
  ],
  greek: [
    { id: 'gr-1', original: 'Ὁ δὲ ἀνεξέταστος βίος οὐ βιωτὸς ἀνθρώπῳ.', text: '未经省察的人生，不值得人去过。', author: '苏格拉底', source: '柏拉图《申辩篇》' },
    { id: 'gr-2', original: 'Πάντες ἄνθρωποι τοῦ εἰδέναι ὀρέγονται φύσει.', text: '求知，是所有人天生的愿望。', author: '亚里士多德', source: '《形而上学》' },
    { id: 'gr-3', original: 'Πάντα ῥεῖ καὶ οὐδὲν μένει.', text: '万物都在流变，没有什么停驻不变。', author: '赫拉克利特', source: '残篇' },
    { id: 'gr-4', original: 'Οὐ δύνασαι δὶς εἰς τὸν αὐτὸν ποταμὸν ἐμβῆναι.', text: '你无法两次踏进同一条河流。', author: '赫拉克利特', source: '残篇' },
    { id: 'gr-5', original: 'Γνῶθι σεαυτόν.', text: '认识你自己。', author: '德尔斐神谕', source: '阿波罗神庙铭文' },
    { id: 'gr-6', original: 'Μηδὲν ἄγαν.', text: '凡事勿过度。', author: '德尔斐神谕', source: '阿波罗神庙铭文' },
    { id: 'gr-7', original: 'Φιλοσοφία ἐστὶ μελέτη θανάτου.', text: '哲学是练习死亡——学会把有限的生命看得清楚。', author: '柏拉图', source: '《斐多篇》' },
    { id: 'gr-8', original: 'ἓν οἶδα ὅτι οὐδὲν οἶδα.', text: '我唯一知道的，就是我一无所知。', author: '苏格拉底', source: '柏拉图《申辩篇》' },
    { id: 'gr-9', original: 'Ὁ βίος βραχύς, ἡ δὲ τέχνη μακρή.', text: '生命短暂，而技艺悠长。', author: '希波克拉底', source: '《箴言》' },
    { id: 'gr-10', original: 'Εὖ ζῆν μᾶλλον ἢ πολὺν χρόνον ζῆν.', text: '要紧的不是活得久，而是活得好。', author: '伊壁鸠鲁', source: '致美诺伊库斯的信' },
    { id: 'gr-11', original: 'τἀγαθὸν οὗ πάντ’ ἐφίεται.', text: '善，是万物所追求的那个目的。', author: '亚里士多德', source: '《尼各马可伦理学》A 1094a1–2' },
    { id: 'gr-12', original: 'ψυχῆς ἐνέργεια κατ’ ἀρετήν.', text: '幸福是灵魂合乎德性的活动。', author: '亚里士多德', source: '《尼各马可伦理学》A 1098a16–17' },
    { id: 'gr-13', original: 'Ἀλλ’ οὐκ οἶδ’ ὅττι θέλω· δύο μοι νόος ἔνδοθεν.', text: '我不知道自己究竟想要什么——心里有两个念头在拉扯。萨福写下的犹疑，也是人的真实。', author: '萨福', source: '残篇五十一' },
    { id: 'gr-14', original: 'Πολλαὶ μορφαὶ τῶν δαιμονίων, πολλὰ δ’ ἀέλπτως κραίνουσι θεοί.', text: '神圣之事有许多面貌；许多看似不可能的结局，也会悄然到来。', author: '欧里庇得斯', source: '《阿尔刻提斯》' },
    { id: 'gr-15', original: 'τῆς δ’ ἀρετῆς ἱδρῶτα θεοὶ προπάροιθεν ἔθηκαν.', text: '诸神先把汗水放在德性之前——值得的东西，总要用一点真实的努力去换。', author: '赫西俄德', source: '《工作与时日》289' },
    { id: 'gr-16', original: 'τὰ αὑτοῦ πράττειν.', text: '各做各分内的事——正义不是管好别人，而是先守好自己该守的位置。', author: '柏拉图', source: '《理想国》Δ 433a' },
    { id: 'gr-17', original: 'τέσσαρα γὰρ πάντων ῥιζώματα πρῶτον ἄκουε.', text: '首先请听：万物的根有四——火、气、水、土。', author: '恩培多克勒', source: '残篇 B6' },
    { id: 'gr-18', original: 'Ποταμοῖς τοῖς αὐτοῖς ἐμβαίνομέν τε καὶ οὐκ ἐμβαίνομεν, εἶμέν τε καὶ οὐκ εἶμεν.', text: '我们既踏进同一条河流，又并非同一条；我们既在，又不在。', author: '赫拉克利特', source: '残篇 B49a' },
    { id: 'gr-19', original: 'τὸ γὰρ αὐτὸ νοεῖν ἐστίν τε καὶ εἶναι.', text: '能被思想与存在，原来是同一回事。', author: '巴门尼德', source: '残篇 B3' },
    { id: 'gr-20', original: 'ἔστιν ἄρα ἡ ἀρετὴ ἕξις προαιρετική…', text: '德性是一种出于选择的品质……依理性而规定，并由明智者来界定。', author: '亚里士多德', source: '《尼各马可伦理学》B 1106b36–1107a1' },
    { id: 'gr-21', original: 'οὐκ ἐμοῦ, ἀλλὰ τοῦ λόγου ἀκούσαντας ὁμολογεῖν σοφόν ἐστιν ἓν πάντα εἶναι.', text: '听的不是我，而是那共同的道；智慧在于承认万物本是一。', author: '赫拉克利特', source: '残篇 B50' },
    { id: 'gr-22', original: 'ψυχῆς πείρατα ἰὼν οὐκ ἂν ἐξεύροιο πᾶσαν ἐπιπορευόμενος ὁδόν.', text: '即使走遍每一条路，你也到不了灵魂的边界——它有那么深的道理。', author: '赫拉克利特', source: '残篇 B45' },
    { id: 'gr-23', original: 'ἁρμονίη ἀφανὴς φανερῆς κρείττων.', text: '看不见的和谐，胜过看得见的。', author: '赫拉克利特', source: '残篇 B54' },
    { id: 'gr-24', original: 'ποταμοῖσι τοῖσιν αὐτοῖσιν ἐμβαίνουσιν ἕτερα καὶ ἕτερα ὕδατα ἐπιρρεῖ.', text: '踏进同一条河流的人，总有别而又别的水流涌来。', author: '赫拉克利特', source: '残篇 B12' },
    { id: 'gr-25', original: 'ἔστιν ἡ νόησις νοήσεως νόησις.', text: '思想，是思想对思想自身的思想。', author: '亚里士多德', source: '《形而上学》Λ 1074b34' },
    { id: 'gr-26', original: 'ὁ χρόνος ἀριθμός ἐστι κινήσεώς τινος.', text: '时间是运动的某种数——我们用数来量度前后。', author: '亚里士多德', source: '《物理学》Δ 219b1–2' }
  ]
};

export function quoteForDay(theme: ThemeId, favorites: string[], shift = 0, date = new Date()): Quote {
  const pool = QUOTES[theme];
  const liked = pool.filter((item) => favorites.includes(item.id));
  if (shift === 0 && liked.length > 0) {
    const day = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000);
    return liked[day % liked.length];
  }
  const day = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000);
  return pool[(((day + shift) % pool.length) + pool.length) % pool.length];
}

export const REMINDER_SOUND_OPTIONS: { id: ReminderSoundId; name: string; hint: string }[] = [
  { id: 'chime', name: '檐下风铃', hint: '清亮一声，久久有回音' },
  { id: 'drop', name: '石上清泉', hint: '两三滴水，轻轻落下' },
  { id: 'wood', name: '木鱼轻叩', hint: '沉静的木声，不惊动旁人' },
  { id: 'lyre', name: '里拉琴', hint: '古希腊的拨弦，明亮而温和' }
];

function envelope(context: AudioContext, start: number, peak: number, attack: number, hold: number, release: number): GainNode {
  const gain = context.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), start + attack);
  gain.gain.setValueAtTime(Math.max(0.0002, peak), start + attack + hold);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + attack + hold + release);
  gain.connect(context.destination);
  return gain;
}

function tone(context: AudioContext, frequency: number, start: number, duration: number, volume: number, type: OscillatorType = 'sine'): void {
  const oscillator = context.createOscillator();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, start);
  const gain = envelope(context, start, volume, 0.018, duration * 0.12, duration);
  oscillator.connect(gain);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.08);
}

/** 所有提示音都在本机用 Web Audio 合成，不加载任何网络文件。 */
export async function playReminderSound(sound: ReminderSoundId, enabled: boolean, volume: number): Promise<void> {
  if (!enabled || volume <= 0) return;
  if (typeof window === 'undefined' || typeof AudioContext === 'undefined') return;
  const context = new AudioContext();
  try {
    await context.resume();
    const now = context.currentTime + 0.03;
    const v = Math.max(0, Math.min(1, volume)) * 0.22;
    if (sound === 'chime') {
      [880, 1174.66, 1567.98, 1318.51].forEach((frequency, index) => tone(context, frequency, now + index * 0.16, 0.95 - index * 0.08, v * (1 - index * 0.12)));
    } else if (sound === 'drop') {
      tone(context, 1320, now, 0.24, v * 0.8);
      tone(context, 990, now + 0.12, 0.3, v * 0.75);
      tone(context, 1480, now + 0.36, 0.24, v * 0.55);
      const ripple = context.createOscillator();
      ripple.type = 'sine';
      ripple.frequency.setValueAtTime(970, now + 0.11);
      ripple.frequency.exponentialRampToValueAtTime(620, now + 0.3);
      const g = envelope(context, now + 0.11, v * 0.45, 0.02, 0.02, 0.3);
      ripple.connect(g); ripple.start(now + 0.11); ripple.stop(now + 0.46);
    } else if (sound === 'wood') {
      [0, 0.36, 0.72].forEach((offset, index) => {
        tone(context, 340 - index * 14, now + offset, 0.16, v * (0.9 - index * 0.14), 'triangle');
        tone(context, 720, now + offset, 0.08, v * 0.24, 'sine');
      });
    } else {
      [440, 523.25, 659.25, 783.99, 659.25, 523.25].forEach((frequency, index) => {
        tone(context, frequency, now + index * 0.2, 0.62, v * (index === 3 ? 1 : 0.72), 'triangle');
        tone(context, frequency * 2, now + index * 0.2, 0.3, v * 0.12, 'sine');
      });
    }
    const last = sound === 'chime' ? 2.4 : sound === 'lyre' ? 2.4 : 1.4;
    window.setTimeout(() => { void context.close(); }, last * 1000);
  } catch {
    void context.close();
  }
}

export const THEME_COPY: Record<ThemeId, { name: string; subtitle: string; greet: string; mark: string }> = {
  chinese: { name: '听竹', subtitle: '四时行焉，百物生焉', greet: '四时行焉 · 念念不忘', mark: '岁' },
  greek: { name: '爱琴海', subtitle: '银蓝大理石、月桂与天光', greet: '认识你自己 · 成为你自己', mark: '岁' }
};
