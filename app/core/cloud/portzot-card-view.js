const labels = {
  product_name: ['שם המוצר','اسم المنتج'], problem: ['הבעיה','المشكلة'],
  audience: ['קהל יעד','الفئة المستهدفة'], solution: ['הפתרון','الحل'],
  product_type: ['סוג המוצר','نوع المنتج'], type_reason: ['התאמת סוג המוצר','سبب اختيار النوع'],
  essential_1: ['יכולת חיונית 1','قدرة أساسية ١'], essential_2: ['יכולת חיונית 2','قدرة أساسية ٢'],
  essential_3: ['יכולת חיונית 3','قدرة أساسية ٣'], future_feature: ['יכולת להמשך','قدرة لاحقة'],
  friction_type: ['סוג נקודת החיכוך','نوع الصعوبة'], friction_detail: ['נקודת החיכוך','موضع الصعوبة'],
  friction_fix: ['שיפור השימוש','تحسين الاستخدام'],
  input_data: ['קלט','المدخلات'], processing: ['עיבוד','المعالجة'], output_data: ['פלט','المخرجات'],
  tech_sensor: ['חיישנים','مستشعرات'], tech_camera: ['מצלמה או זיהוי תמונה','كاميرا أو التعرّف على الصور'],
  tech_gps: ['מיקום ו־GPS','الموقع وGPS'], tech_app: ['אפליקציה או אתר','تطبيق أو موقع'],
  tech_connect: ['אינטרנט או תקשורת אלחוטית','إنترنت أو اتصال لاسلكي'], tech_ai: ['בינה מלאכותית','ذكاء اصطناعي'],
  tech_components: ['רכיבים אלקטרוניים או מנגנון פיזי','مكوّنات إلكترونية أو آلية مادية'],
  tech_unsure: ['הטכנולוגיה טרם נבחרה','لم تُحدَّد التقنية بعد'], tech_other: ['טכנולוגיה נוספת','تقنية إضافية'],
  tech_to_check: ['מה עוד צריך לבדוק','ما الذي يحتاج إلى فحص'],
  unique_value: ['היתרון המרכזי','الميزة الأساسية'], topic_fit: ['הקשר לנושא הפעילות','صلة الحل بموضوع النشاط'],
  check_problem: ['הבעיה וקהל היעד ברורים','المشكلة والفئة المستهدفة واضحتان'],
  check_features: ['סוג המוצר והיכולות הוגדרו','تحدّد نوع المنتج وقدراته'],
  check_flow: ['מסלול השימוש תואר','تم وصف مسار الاستخدام'],
  check_tech: ['הוסבר אופן הפעולה','تم شرح طريقة العمل'],
};
const choices = {
  physical:['מוצר פיזי חכם','منتج مادي ذكي'], digital:['מוצר דיגיטלי','منتج رقمي'],
  hybrid:['מוצר משולב','منتج هجين'], unclear:['פעולה לא ברורה','الإجراء غير واضح'],
  many_steps:['יותר מדי שלבים','خطوات كثيرة'], repeat:['פעולה חוזרת','إجراء متكرر'],
  hard:['קשה להפעיל','صعب التشغيل'], feedback:['תגובת המוצר לא ברורה','استجابة المنتج غير واضحة'],
  other:['קושי אחר','صعوبة أخرى'],
};
const flow = Array.from({ length:6 }, (_, i) => ['flow_' + (i + 1), ['שלב שימוש ' + (i + 1), 'خطوة الاستخدام ' + (i + 1)]]);
const allLabels = { ...labels, ...Object.fromEntries(flow) };

export function renderPortzotCard(container, data, label) {
  const stages = [
    [['הרעיון שלנו','فكرتنا'],['product_name','problem','audience','solution']],
    [['סוג המוצר','نوع المنتج'],['product_type','type_reason']],
    [['יכולות המוצר','قدرات المنتج'],['essential_1','essential_2','essential_3','future_feature']],
    [['מסלול השימוש','مسار الاستخدام'],[...flow.map(([name])=>name),'friction_type','friction_detail','friction_fix']],
    [['טכנולוגיה','التقنية'],['input_data','processing','output_data', ...Object.keys(labels).filter(k=>k.startsWith('tech_'))]],
    [['בדיקה ושמירה','مراجعة وحفظ'],['unique_value','topic_fit','check_problem','check_features','check_flow','check_tech']],
  ];
  container.replaceChildren();
  for (const [title, keys] of stages) {
    const heading = document.createElement('h4');
    heading.textContent = label(...title);
    const list = document.createElement('dl');
    for (const key of keys) {
      const value = data.card?.[key];
      if (value === undefined || value === '') continue;
      const term = document.createElement('dt');
      term.textContent = label(...allLabels[key]);
      const description = document.createElement('dd');
      description.textContent = typeof value==='boolean' ? (value ? label('כן','نعم') : label('לא','لا'))
        : choices[value] && (key==='product_type' || key==='friction_type') ? label(...choices[value]) : value;
      list.append(term,description);
    }
    if (list.childElementCount) container.append(heading,list);
  }
  if (!container.childElementCount) container.textContent = label('האפיון טרם התחיל.','لم يبدأ التوصيف بعد.');
}
