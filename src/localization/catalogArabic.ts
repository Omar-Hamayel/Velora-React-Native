// Presentation vocabulary only. Stable IDs, response data, eligibility, ranking and numeric quantities are untouched.
// Exact source descriptions retain their preparation qualifiers. Unknown text is preserved for an explicit audit.
const phrases: Record<string, string> = {
  "Balsam-pear (bitter gourd), pods, cooked, boiled, drained, without salt": "قرع مُرّ، مسلوق ومصفّى دون ملح",
  "Bamboo shoots, raw": "براعم الخيزران النيّئة",
  "Berries, NFS": "توت، النوع غير محدّد",
  "Boysenberries, frozen, unsweetened": "توت بويزن مجمّد دون تحلية",
  "Broccoflower, raw": "بروكوفلاور نيّئ (هجين البروكلي والقرنبيط)",
  "Burdock root, raw": "جذر الأرقطيون النيّئ",
  "Cactus, raw": "صبار نيّئ",
  "Chestnuts": "كستناء",
  "Chia seeds": "بذور الشيا",
  "Chicory greens, raw": "أوراق الهندباء النيّئة",
  "Chrysanthemum, garland, cooked, boiled, drained, without salt": "أوراق الأقحوان التاجي، مسلوقة ومصفّاة دون ملح",
  "Clams, canned": "محار معلب",
  "Coriander (cilantro) leaves, raw": "أوراق كزبرة نيّئة",
  "Cress, garden, cooked, boiled, drained, without salt": "رشاد الحديقة، مسلوق ومصفّى دون ملح",
  "Cucumber and vegetable namasu": "سلطة ناماسو بالخيار والخضروات",
  "Eggnog": "مشروب الحليب والبيض",
  "Endive, raw": "إنديف نيّئ",
  "English muffins, whole grain white": "خبز مافن إنجليزي من الحبوب الكاملة البيضاء",
  "Escarole, cooked, boiled, drained, no salt added": "إسكارول، مسلوق ومصفّى دون ملح مضاف",
  "Flax seeds": "بذور الكتّان",
  "Imitation crab meat": "لحم سلطعون مقلّد",
  "Loganberries, frozen": "توت لوغان مجمّد",
  "Mixed salad greens, raw": "خضروات سلطة ورقية مشكلة ونيّئة",
  "Nopales, raw": "ألواح صبار النوبال النيّئة",
  "Oat milk": "حليب الشوفان",
  "Oysters, steamed": "محار مطهو على البخار",
  "Pepper, banana, raw": "فلفل الموز النيّئ",
  "Plantain, raw": "موز الطبخ النيّئ",
  "Romaine lettuce, raw": "خس روماني نيّئ",
  "Sardine sandwich": "شطيرة سردين",
  "Shallots, raw": "بصل شالوت نيّئ",
  "Strawberries, frozen, unsweetened (Includes foods for USDA's Food Distribution Program)": "فراولة مجمّدة دون تحلية",
  "Strawberry milk, fat free  (skim)": "حليب بالفراولة خالٍ من الدسم",
  "Tortilla, corn": "خبز تورتيلا الذرة",
  "Vermicelli, made from soy": "شعيرية مصنوعة من الصويا",
  "Watercress, raw": "جرجير الماء النيّئ",
  "Winter squash, raw": "قرع شتوي نيّئ",
  "at least yearly (ADA)": "مرة سنويًا على الأقل (الجمعية الأمريكية للسكري)",
  "source: at least twice a year when goals are met, about every 3 months when therapy changes (ADA)": "مرتان سنويًا على الأقل عند تحقيق الأهداف، ونحو كل 3 أشهر عند تغيير العلاج (الجمعية الأمريكية للسكري)",
  "Bean salad, yellow and/or green string beans": "سلطة الفاصولياء الصفراء أو الخضراء",
  "Chayote, fruit, cooked, boiled, drained, without salt": "ثمرة التشايوت، مسلوقة ومصفّاة دون ملح",
  "Crayfish, cooked": "جراد البحر النهري المطبوخ",
  "Gourd, dishcloth (towelgourd), raw": "قرع الليف النيّئ",
  "Jerusalem-artichokes, raw": "خرشوف القدس النيّئ",
  "Jicama, raw": "جيكاما نيّئة",
  "Kohlrabi, raw": "كولرابي نيّئ",
  "150-300 min/week moderate or 75-150 min/week vigorous (WHO population target)": "150–300 دقيقة أسبوعيًا من النشاط متوسط الشدة أو 75–150 دقيقة من النشاط شديد الشدة (هدف عام لمنظمة الصحة العالمية)",
  "7 or more hours/night (AASM/SRS)": "7 ساعات أو أكثر ليلًا (توصية جمعيات طب النوم)",
  "2 or more days/week (WHO)": "يومان أو أكثر أسبوعيًا (منظمة الصحة العالمية)",
  "3 or more days/week (WHO, adults 65+)": "3 أيام أو أكثر أسبوعيًا للبالغين بعمر 65 عامًا فأكثر (منظمة الصحة العالمية)",
  "at least 3 days/week, no more than 2 consecutive inactive days (ADA)": "3 أيام أسبوعيًا على الأقل، وبحد أقصى يومين متتاليين دون نشاط (الجمعية الأمريكية للسكري)",
  "about every 30 minutes (ADA)": "كل 30 دقيقة تقريبًا (الجمعية الأمريكية للسكري)",
  "moderate: perceived exertion 12-13 (Borg 6-20), 3-4 (CR-10); you can speak in short sentences": "شدة متوسطة: إحساس بالجهد 12–13 على مقياس بورغ (6–20)، أو 3–4 على مقياس الجهد (0–10)؛ تستطيع التحدّث بجمل قصيرة",
  "light: perceived exertion 9-11 (start at 11) (Borg 6-20), 2 (CR-10); you can talk and sing": "شدة خفيفة: إحساس بالجهد 9–11 (ابدأ عند 11) على مقياس بورغ (6–20)، أو 2 على مقياس الجهد (0–10)؛ تستطيع الكلام والغناء",
  "vigorous: perceived exertion 14-16 (no higher than 16) (Borg 6-20), 5-6 (CR-10); you can say only a few words": "شدة شديدة: إحساس بالجهد 14–16 (دون تجاوز 16) على مقياس بورغ (6–20)، أو 5–6 على مقياس الجهد (0–10)؛ لا تستطيع قول أكثر من كلمات قليلة"
};
import sharedPhrases from "./locales/catalog.ar.json";
import catalog from "./locales/rec13f.catalog.ar.json";
const encodingRepairs = Object.entries(catalog.arabic_encoding_repairs ?? {}).sort((a,b)=>b[0].length-a[0].length);
const ordered = Object.entries({ ...phrases, ...sharedPhrases }).sort((a, b) => b[0].length - a[0].length);
const equipment: Record<string, string> = { "garden tools": "أدوات البستنة", "mat": "حصيرة تمرين", "chair": "كرسي",
  "resistance band": "شريط مقاومة", "resistance bands": "أشرطة مقاومة", "dumbbells": "أثقال يدوية",
  "bicycle": "دراجة", "stationary bike": "دراجة ثابتة", "pool": "مسبح", "stairs": "درج" };
export function arabicDisplayText(text: string): string {
  let out = text;
  for (const [broken, correct] of encodingRepairs)
    out = out.replaceAll(broken, correct);
  for (const [source, translated] of ordered) out = /^[A-Za-z]+$/.test(source)
    ? out.replace(new RegExp(`\\b${source}\\b`, 'g'), translated) : out.replaceAll(source, translated);
  out = out.replace(/\b(garden tools|mat|chair|resistance bands?|dumbbells|stationary bike|bicycle|pool|stairs)\b/g,
    word => equipment[word] ?? word);
  out = out.replace(/\(start at (\d+)\)/g, "(ابدأ عند $1)").replace(/\(no higher than (\d+)\)/g, "(دون تجاوز $1)");
  return out;
}
