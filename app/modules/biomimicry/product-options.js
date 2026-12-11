// The bilingual copy is the implementation draft from the pedagogical specification.
const option = (id, he, ar) => [id, he, ar];

export const INVENTION_AREAS = {
  kitchen: ['מטבח', 'المطبخ'],
  accessibility: ['אנשים עם מוגבלויות', 'الأشخاص ذوو الإعاقة'],
  transportation: ['תחבורה', 'المواصلات'],
  computers: ['מחשבים ואינטרנט', 'الحواسيب والإنترنت'],
  playground: ['רחוב וגן שעשועים', 'الشارع والملعب'],
  school: ['בית הספר', 'المدرسة'],
  home: ['הבית', 'المنزل'],
  hiking: ['טיולים', 'الرحلات'],
  hospital: ['בית חולים', 'المستشفى'],
  older: ['אוכלוסייה מבוגרת', 'كبار السن'],
  emergency: ['משטרה וכיבוי אש', 'الشرطة والإطفاء'],
  factories: ['מפעלים', 'المصانع'],
  other: ['אחר', 'مجال آخر'],
};

export const PRODUCT_OPTIONS = {
  problemCategory: [
    option('fall','נפילה','السقوط'), option('movement','תנועה קשה','صعوبة الحركة'),
    option('protection','חוסר הגנה','نقص الحماية'), option('carrying','סחיבה/מאמץ','الحمل أو المجهود'),
    option('comfort','חוסר נוחות','عدم الراحة'), option('orientation','התמצאות/ניווט','تحديد الاتجاه أو الملاحة'),
    option('energy','בזבוז אנרגיה','هدر الطاقة'),
  ],
  solutionType: [
    option('assists','עוזר','يساعد'), option('protects','מגן','يحمي'), option('improves','משפר פעולה','يحسّن عملية'),
    option('replaces','מחליף פעולה','يستبدل عملًا'), option('saves','חוסך מאמץ','يوفّر الجهد'),
  ],
  audience: [
    option('children','ילדים','الأطفال'), option('teens','בני נוער','المراهقون'), option('adults','מבוגרים','البالغون'),
    option('athletes','ספורטאים','الرياضيون'), option('hikers','מטיילים','المتنزهون'), option('workers','אנשי מקצוע','أصحاب المهن'),
    option('accessibility','אנשים עם מוגבלויות','الأشخاص ذوو الإعاقة'),
  ],
  where: [
    option('school','בית הספר','المدرسة'), option('home','בית','المنزل'), option('outside','חוץ','الخارج'), option('city','עיר','المدينة'),
    option('trip','טיול','الرحلة'), option('work','עבודה','العمل'),
  ],
  when: [
    option('daily','יום-יום','يوميًا'), option('sometimes','לפעמים','أحيانًا'),
    option('special','מצב מיוחד','حالة خاصة'), option('emergency','חירום','طوارئ'),
  ],
  function: [
    option('protects','מגן','يحمي'), option('movement','עוזר לזוז','يساعد على الحركة'), option('supports','תומך','يدعم'),
    option('prevents','מונע בעיה','يمنع مشكلة'), option('saves','חוסך מאמץ','يوفّر الجهد'), option('improves','משפר פעולה','يحسّن عملًا'),
  ],
  natureLink: [
    option('shape','בצורה','في الشكل'), option('structure','במבנה','في البنية'),
    option('action','בפעולה','في الوظيفة'), option('idea','ברעיון','في الفكرة'),
  ],
  howWorks: [
    option('push','לוחצים','نضغط'), option('pull','מושכים','نسحب'), option('assemble','מרכיבים','نركّب'),
    option('wear','לובשים','نرتدي'), option('place','מניחים','نضع'), option('move','מזיזים','نحرّك'),
    option('automatic','עובד לבד','يعمل تلقائيًا'),
  ],
  shape: [
    option('round','עגול','دائري'), option('long','מוארך','طويل'), option('square','מרובע','مربّع'),
    option('mixed','שילוב','مزيج'), option('organism','דומה לאורגניזם','يشبه الكائن الحي'),
    option('narrow','צר וארוך','ضيّق وطويل'), option('thick','קצר ועבה','قصير وسميك'), option('flat','רחב ושטוח','عريض ومسطح'), option('symmetric','סימטרי','متماثل'), option('asymmetric','לא סימטרי','غير متماثل'),
  ],
  texture: [
    option('smooth','חלק','أملس'), option('rough','מחוספס','خشن'), option('flexible','גמיש','مرن'),
    option('rigid','קשיח','صلب'), option('soft','רך','ناعم'),
  ],
  color: [
    option('one','צבע אחד','لون واحد'), option('multiple','כמה צבעים','عدة ألوان'),
    option('nature','צבעי טבע','ألوان طبيعية'), option('warning','צבעי אזהרה','ألوان تحذيرية'), option('bright','בולטים','ألوان بارزة'), option('quiet','צבעים שקטים','ألوان هادئة'),
  ],
  size: [
    option('tiny','קטן מאוד','صغير جدًا'), option('small','קטן','صغير'), option('medium','בינוני','متوسط'), option('large','גדול','كبير'),
  ],
};

export const MATERIAL_PROPERTIES = [
  ...PRODUCT_OPTIONS.texture,
  option('strong', 'חזק', 'متين'),
  option('lightweight', 'קל משקל', 'خفيف الوزن'),
  option('waterproof', 'עמיד למים', 'مقاوم للماء'),
  option('durable', 'עמיד לשחיקה', 'مقاوم للاهتراء'),
  option('other', 'אחר', 'أخرى'),
];

export function optionLabel(product, key, lang) {
  const saved = product.options?.[key];
  const ids = Array.isArray(saved) ? saved : [saved];
  return ids.map(id => id === 'other' ? product[key] : PRODUCT_OPTIONS[key]?.find(([value]) => value === id)?.[lang === 'ar' ? 2 : 1]).filter(Boolean).join(', ');
}

export function productValue(product, key, lang) {
  const saved = product.options?.[key];
  const labeled = optionLabel(product, key, lang);
  // For location and audience the explicit selections supersede old choice text.
  if (saved !== undefined && ['where','audience','texture'].includes(key)) {
    const ids = Array.isArray(saved) ? saved : [saved];
    return ids.includes('other') ? labeled : optionLabel(product, key, lang);
  }
  if (Array.isArray(saved)) return [...new Set([labeled, saved.includes('other') ? '' : product[key]].filter(Boolean))].join(' · ');
  return product[key] || labeled;
}

export function productIdea(product, research) {
  return product.ideaUpdate || productIdeas(product, research).find(idea => idea.id === (product.finalIdeaId ?? research.selectedIdea))?.idea;
}

export const productIdeas = (product, research) => product.ideas ?? research.ideas ?? [];

export const PALETTE = [['red','אדום','أحمر','#e44b48'],['orange','כתום','برتقالي','#ed9538'],['yellow','צהוב','أصفر','#f2d44f'],['green','ירוק','أخضر','#398054'],['turquoise','טורקיז','فيروزي','#37b5ae'],['blue','כחול','أزرق','#4488ca'],['purple','סגול','بنفسجي','#9362bc'],['pink','ורוד','وردي','#e792b6'],['brown','חום','بني','#926744'],['gray','אפור','رمادي','#9b9b9b'],['black','שחור','أسود','#232323'],['white','לבן','أبيض','#ffffff']];

// Only interpret an entire list of known color names, not arbitrary prose.
export function legacyPaletteIds(text) {
  const tokens = (text || '').trim().split(/[\s,،.]+/).filter(Boolean);
  const matches = tokens.map(word => PALETTE.find(([,he,ar]) => [he,ar,'ו'+he,'و'+ar].includes(word))?.[0]);
  return matches.every(Boolean) ? [...new Set(matches)] : [];
}
export function paletteIds(product) {
  return product.colorIds ?? legacyPaletteIds(product.color);
}
export function colorNotes(product) {
  const legacy = product.color || '';
  return [...new Set([legacyPaletteIds(legacy).length ? '' : legacy, product.colorDetails].filter(Boolean))].join(' · ');
}
export function productColors(product, language) {
  const index = language === 'ar' ? 2 : 1;
  const selected = PALETTE.filter(([id]) => paletteIds(product).includes(id)).map(option => option[index]);
  return [...new Set([...selected, colorNotes(product), product.colorHex].filter(Boolean))].join(' · ');
}

export function materialPropertyIds(part) {
  if (Array.isArray(part.properties)) return part.properties;
  const tokens = part.materialReason?.trim().split(/[\s,،.]+/).filter(Boolean) ?? [];
  const matched = tokens.map(word => MATERIAL_PROPERTIES.find(([id, he, ar]) =>
    id !== 'other' && [he, 'ו' + he, ar, 'و' + ar].includes(word))?.[0]);
  return matched.every(Boolean) ? [...new Set(matched)] : [];
}

export function describeMaterial(part, language) {
  const index = language === 'ar' ? 2 : 1;
  const properties = materialPropertyIds(part).map(id => id === 'other' ? part.propertyOther :
    MATERIAL_PROPERTIES.find(([key]) => key === id)?.[index]);
  return [part.material, ...properties, ...(properties.some(Boolean) ? [] : [part.materialReason])].filter(Boolean).join(' · ');
}

export function materialSummary(part, language) {
  const base = describeMaterial(part, language);
  const reason = part.materialReason?.trim();
  const legacyIds = materialPropertyIds({materialReason: reason});
  // Exact old property lists are not additional explanatory content.
  return [base, reason && !legacyIds.length && !base.includes(reason) ? reason : ''].filter(Boolean).join(' · ');
}

export function suggestResearchQuestion(idea, research, source, lang) {
  if (!idea?.problem?.trim() || !source.organism) return '';
  const ar = lang === 'ar';
  const mechanisms = {
    grip: ['אחיזה','الالتصاق'], movement: ['תנועה','الحركة'],
    stability: ['יציבות','الثبات'], defense: ['הגנה','الحماية'],
    breathing: ['נשימה','التنفس'], temperature: ['ויסות חום','تنظيم الحرارة'],
    camouflage: ['הסוואה','التمويه'], communication: ['תקשורת','التواصل'],
    structure: ['תמיכה','الدعم']
  };
  const mechanism = mechanisms[research.system]?.[ar?1:0] || source.system || '';
  const problem = idea.problem;
  const goals = ar ? [
    [/انزلاق|ينزلق|滑/, 'منع الانزلاق'], [/سقوط|يسقط/, 'منع السقوط'],
    [/تلتصق|التصاق|تثبيت|تثبيتها/, 'تحسين التثبيت']
  ] : [
    [/החלקה|מחליק|להחליק/, 'למנוע החלקה'], [/נופל|נפילה|ליפול/, 'למנוע נפילה'],
    [/להצמיד|הצמדה|נצמד|הדבקה|לתלות/, 'לשפר את האחיזה']
  ];
  const goal = goals.find(([re])=>re.test(problem))?.[1] || (ar?'حلّ المشكلة':'לפתור את הבעיה');
  const organism = source.organism.replace(/\s+/g,' ').trim();
  const question = ar
    ? `كيف نستفيد من آلية ${mechanism} لدى ${organism} من أجل ${goal}؟`
    : `כיצד נוכל להיעזר במנגנון ${mechanism === 'אחיזה' ? 'האחיזה' : mechanism} של ${organism} כדי ${goal}?`;
  if (question.length <= 75 && mechanism) return question;
  const shorter = ar ? `كيف نستفيد من ${organism} من أجل ${goal}؟` : `כיצד נוכל להיעזר ב${organism} כדי ${goal}?`;
  return shorter.length <= 75 ? shorter : (ar ? 'كيف نستفيد من الطبيعة لحلّ المشكلة؟' : 'כיצד נוכל להיעזר במנגנון מהטבע כדי לפתור את הבעיה?');
}
