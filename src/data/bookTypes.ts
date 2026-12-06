export type PartId =
  | 'muqaddima'
  | 'khutba'
  | 'mishkat_1'
  | 'mishkat_2_m1'
  | 'mishkat_2_m2'
  | 'mishkat_2_m3';

export interface BookFootnote {
  number: number;
  text: string;
}

export interface BookParagraph {
  type: 'prose' | 'quran' | 'hadith' | 'poetry' | 'persian' | 'heading';
  text: string;
  spokenText?: string;
}

export interface BookSection {
  id: string;
  partId: PartId;
  order: number;
  label: string;
  title: string;
  pageStart: number;
  pageEnd: number;
  paragraphs: BookParagraph[];
  footnotes?: BookFootnote[];
}

export interface BookPart {
  id: PartId;
  order: number;
  title: string;
  subtitle: string;
  pageRange: string;
}

export interface GlossaryEntry {
  term: string;
  vocalized: string;
  definition: string;
  category: 'الحضرات الإلهية' | 'الفيض والتجلي' | 'النبوة والولاية' | 'السلوك والأسفار';
}

export const BOOK_PARTS: BookPart[] = [
  {
    id: 'muqaddima',
    order: 1,
    title: 'المُقَدِّمَة',
    subtitle: 'بقلم السيّد أحمد الفهري — تمهيد في مكانة الكتاب ومنهج قراءته',
    pageRange: '٥ – ١١',
  },
  {
    id: 'khutba',
    order: 2,
    title: 'خُطْبَةُ الكِتَابِ وَوَجْهُ تَسْمِيَتِهِ',
    subtitle: 'مفتتح الرسالة الشريفة بقلم الإمام الخميني (قدّس سرّه)',
    pageRange: '١٣ – ١٤',
  },
  {
    id: 'mishkat_1',
    order: 3,
    title: 'المِشْكَاةُ الأُولَى',
    subtitle: 'في أسرار الخلافة المحمّدية والولاية العلوية في الحضرة العلمية ومقام النبوة',
    pageRange: '١٥ – ٧٨',
  },
  {
    id: 'mishkat_2_m1',
    order: 4,
    title: 'المِشْكَاةُ الثَّانِيَة — المِصْبَاحُ الأَوَّل',
    subtitle: 'في نفحات عالم الأمر من ناحية النَّفَس الرَّحماني والوجود المنبسط',
    pageRange: '٧٩ – ١١٠',
  },
  {
    id: 'mishkat_2_m2',
    order: 5,
    title: 'المِشْكَاةُ الثَّانِيَة — المِصْبَاحُ الثَّانِي',
    subtitle: 'في سرّ الخلافة والنبوة والولاية في النشأة الغيبية والأنوار العقلية',
    pageRange: '١١١ – ١٤٧',
  },
  {
    id: 'mishkat_2_m3',
    order: 6,
    title: 'المِشْكَاةُ الثَّانِيَة — المِصْبَاحُ الثَّالِثُ وَالخَاتِمَة',
    subtitle: 'في أسرار الخلافة والنبوة في النشأة الظاهرة والأسفار الأربعة ووصية المؤلف',
    pageRange: '١٤٨ – ١٦٤',
  },
];
