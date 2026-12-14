import * as d3 from 'd3';
import { useEffect, useMemo, useRef, useState } from 'react';

/**
 * 05. D3.js Düşünür İlişki ve Etki Ağı
 * Ortak Şehirler ve Etkileşim Bağları Üzerinden Düşünür Ağı
 *
 * Tek dosyalık taşınabilir React bileşeni (React + Tailwind CSS + d3).
 * Sıfırdan başka bir projede kullanmak için kurulum:
 *   1. `npm install d3` ve TypeScript için `npm install -D @types/d3`
 *   2. Projede Tailwind CSS'in etkin olduğundan emin olun.
 *   3. Bu dosyayı `src/components/DusunurIliskiVeEtkiAgi.tsx` olarak kopyalayıp kullanın:
 *
 * <DusunurIliskiVeEtkiAgi />
 *
 * veya kendi verilerinizle:
 *
 * <DusunurIliskiVeEtkiAgi
 *   records={myRecords}
 *   portraitMap={{ D07: '/images/konevi.jpg' }}
 *   onSelectThinker={(id, name) => console.log(id, name)}
 * />
 */

export type InteractionKind =
  | 'teacher_student'
  | 'same_era'
  | 'same_geography'
  | 'irfan_dialogue';

export interface NetworkAtlasRecord {
  Kayit_ID: string;
  Dusunur: string;
  Dusunur_ID: string;
  Yer: string;
  Yer_ID: string;
  Iliski_Turu?: string;
  Tarihsel_Aciklama?: string;
  Guven_Kodu?: number;
  Kaynak_URL?: string;
  Latitude?: number;
  Longitude?: number;
}

export interface ThinkerChronologyMeta {
  dusunurId: string;
  birthYear: number;
  deathYear: number;
  birthLabel: string;
  deathLabel: string;
  eraLabel?: string;
}

export interface DocumentedInteraction {
  source: string;
  target: string;
  kind: 'teacher_student' | 'irfan_dialogue';
  shortTag: string;
  label: string;
  note: string;
  directed?: boolean;
}

export interface InteractionStrand {
  kind: InteractionKind;
  label: string;
  shortTag: string;
  detail: string;
  directed?: boolean;
  fromId?: string;
  toId?: string;
}

export interface DusunurIliskiVeEtkiAgiProps {
  /** Düşünür-mekân kayıtları (verilmezse yerleşik 30 kayıtlık DEFAULT_NETWORK_RECORDS kullanılır) */
  records?: NetworkAtlasRecord[];
  /** Düşünür ID -> portre URL eşlemesi (opsiyonel; görsel yoksa ID monogramı gösterilir) */
  portraitMap?: Record<string, string>;
  /** Kronolojik doğum/vefat aralığı eşlemesi (verilmezse DEFAULT_CHRONOLOGY_META kullanılır) */
  chronologyMap?: Record<string, ThinkerChronologyMeta>;
  /** Öğrenci-hoca ve irfan etkileşimi bağları (verilmezse DEFAULT_DOCUMENTED_INTERACTIONS kullanılır) */
  documentedInteractions?: DocumentedInteraction[];
  /** Başlangıçta seçili düşünür ID'si (varsayılan: 'D07') */
  initialSelectedThinkerId?: string;
  /** Düşünür düğümüne tıklandığında tetiklenir */
  onSelectThinker?: (thinkerId: string, thinkerName: string) => void;
  /** İki düşünür arasındaki bağa tıklandığında tetiklenir */
  onSelectInteractionPair?: (
    sourceId: string,
    targetId: string,
    strands: InteractionStrand[]
  ) => void;
  loading?: boolean;
  className?: string;
}

interface NetworkNode extends d3.SimulationNodeDatum {
  id: string;
  name: string;
  era: string;
  cities: string[];
  regions: string[];
  recordCount: number;
  portraitSrc?: string;
}

interface PairInteraction {
  id: string;
  sourceId: string;
  targetId: string;
  sharedCities: string[];
  sharedRegions: string[];
  overlapYears: number;
  overlapRange: string | null;
  strands: InteractionStrand[];
  structuralWeight: number;
}

interface ForceLinkDatum extends d3.SimulationLinkDatum<NetworkNode> {
  id: string;
  sourceId: string;
  targetId: string;
  structural: boolean;
}

interface RenderedArcDatum {
  arcId: string;
  pairId: string;
  sourceId: string;
  targetId: string;
  strand: InteractionStrand;
  strandIndex: number;
  strandTotal: number;
}

export const INTERACTION_META: Record<
  InteractionKind,
  {
    title: string;
    shortTitle: string;
    color: string;
    dashArray: string | null;
    description: string;
  }
> = {
  teacher_student: {
    title: 'Öğrenci–Hoca / Şerh Silsilesi',
    shortTitle: 'Öğrenci–Hoca',
    color: '#1E3A8A',
    dashArray: null,
    description: 'Doğrudan halefiyet, icâzet veya metinsel şerh aktarım zinciri',
  },
  same_era: {
    title: 'Aynı Dönem (Çağdaşlık ≥ 20 yıl)',
    shortTitle: 'Aynı Dönem',
    color: '#14532D',
    dashArray: '2 4',
    description: 'Yaşam yıllarının aynı tarihsel dönemde en az 20 yıl kesişmesi',
  },
  same_geography: {
    title: 'Aynı Coğrafya (Ortak Merkez)',
    shortTitle: 'Aynı Coğrafya',
    color: '#B45309',
    dashArray: '6 4',
    description: 'Mekân kayıtlarında ortak Anadolu şehirlerinde buluşma',
  },
  irfan_dialogue: {
    title: 'İrfan ve Menkıbe Etkileşimi',
    shortTitle: 'İrfan / Çevre',
    color: '#9A3412',
    dashArray: '8 3 2 3',
    description: 'Aynı şehir muhiti, tekke/zâviye çevresi veya Vilâyetnâme aktarımı',
  },
};

const INTERACTION_KINDS_ORDER: InteractionKind[] = [
  'teacher_student',
  'same_era',
  'same_geography',
  'irfan_dialogue',
];

const PLACE_REGION_MAP: Record<string, string> = {
  Y01: 'İç Anadolu',
  Y02: 'İç Anadolu',
  Y03: 'Doğu Anadolu',
  Y04: 'İç Anadolu',
  Y05: 'Marmara',
  Y06: 'Marmara',
  Y07: 'İç Anadolu',
  Y08: 'İç Anadolu',
  Y09: 'İç Anadolu',
  Y10: 'Karadeniz',
  Y11: 'Ege',
  Y12: 'İç Anadolu',
  Y14: 'İç Anadolu',
};

export const DEFAULT_PORTRAIT_MAP: Record<string, string> = {
  D01: `${import.meta.env.BASE_URL}images/ahi_evran.svg`,
  D02: `${import.meta.env.BASE_URL}images/davud_kayseri.svg`,
  D03: `${import.meta.env.BASE_URL}images/haci_bayram.svg`,
  D04: `${import.meta.env.BASE_URL}images/haci_bektas.svg`,
  D05: `${import.meta.env.BASE_URL}images/mevlana.svg`,
  D06: `${import.meta.env.BASE_URL}images/molla_fenari.svg`,
  D07: `${import.meta.env.BASE_URL}images/sadreddin_konevi.svg`,
  D08: `${import.meta.env.BASE_URL}images/siraceddin_urmevi.svg`,
  D09: `${import.meta.env.BASE_URL}images/yunus_emre.svg`,
  D10: `${import.meta.env.BASE_URL}images/ibnul_arabi.svg`,
};

export const DEFAULT_CHRONOLOGY_META: Record<string, ThinkerChronologyMeta> = {
  D10: { dusunurId: 'D10', birthYear: 1165, deathYear: 1240, birthLabel: '1165', deathLabel: '1240' },
  D01: { dusunurId: 'D01', birthYear: 1171, deathYear: 1261, birthLabel: '1171', deathLabel: '1261' },
  D08: { dusunurId: 'D08', birthYear: 1198, deathYear: 1283, birthLabel: '1198', deathLabel: '1283' },
  D05: { dusunurId: 'D05', birthYear: 1207, deathYear: 1273, birthLabel: '1207', deathLabel: '1273' },
  D07: { dusunurId: 'D07', birthYear: 1209, deathYear: 1274, birthLabel: '~1209', deathLabel: '1274' },
  D04: { dusunurId: 'D04', birthYear: 1209, deathYear: 1271, birthLabel: '~1209', deathLabel: '1271 [?]' },
  D09: { dusunurId: 'D09', birthYear: 1238, deathYear: 1320, birthLabel: '~1238', deathLabel: '~1320' },
  D02: { dusunurId: 'D02', birthYear: 1260, deathYear: 1350, birthLabel: '~1260', deathLabel: '1350' },
  D06: { dusunurId: 'D06', birthYear: 1350, deathYear: 1431, birthLabel: '1350', deathLabel: '1431' },
  D03: { dusunurId: 'D03', birthYear: 1352, deathYear: 1430, birthLabel: '1352', deathLabel: '1430' },
};

export const DEFAULT_DOCUMENTED_INTERACTIONS: DocumentedInteraction[] = [
  {
    source: 'D10',
    target: 'D07',
    kind: 'teacher_student',
    directed: true,
    shortTag: 'Hoca → Halef',
    label: 'Üvey Baba, Hoca ve Halefiyet',
    note: 'Ekberî düşünce aktarımı: İbnü’l-Arabî’nin üvey oğlu ve baş talebesi olan Sadreddin Konevî (R04–R05), Vahdet-i Vücûd geleneğini Konya üzerinden Anadolu’ya sistemleştirdi.',
  },
  {
    source: 'D10',
    target: 'D02',
    kind: 'teacher_student',
    directed: true,
    shortTag: 'Fusûs Şerhi',
    label: 'Metinsel Hoca–Şârih Zinciri',
    note: 'Metafizik şerh geleneği: Dâvûd-i Kayserî, İbnü’l-Arabî’nin Fusûsu’l-Hikem’ine yazdığı şerh ve Mukaddime ile Ekberî çizgiyi ilk Osmanlı medresesine taşıdı.',
  },
  {
    source: 'D07',
    target: 'D02',
    kind: 'teacher_student',
    directed: true,
    shortTag: 'Silsile Aktarımı',
    label: 'Konevî Çevresi ve Şerh Aktarımı',
    note: 'Sadreddin Konevî’nin şerh ve tasavvuf yorumu, Kâşânî üzerinden Dâvûd-i Kayserî’nin İznik Medresesi müfredatına doğrudan fikrî zemin hazırladı.',
  },
  {
    source: 'D07',
    target: 'D06',
    kind: 'teacher_student',
    directed: true,
    shortTag: 'Miftâh Şerhi',
    label: 'Eser Şerhi Üzerinden Hoca–Talebe',
    note: 'Miftâhu’l-Gayb şerhi: Molla Fenârî, Sadreddin Konevî’nin temel eserini Misbâhu’l-Üns adıyla şerh ederek Ekberî mirası Bursa ilmiye çevresinde sürdürdü.',
  },
  {
    source: 'D02',
    target: 'D06',
    kind: 'teacher_student',
    directed: true,
    shortTag: 'Medrese Silsilesi',
    label: 'Erken Osmanlı Medrese Halefiyeti',
    note: 'Dâvûd-i Kayserî’nin İznik’te başlattığı müderrislik ve Ekberî geleneği, Molla Fenârî tarafından İznik–Bursa hattında devam ettirildi.',
  },
  {
    source: 'D08',
    target: 'D02',
    kind: 'teacher_student',
    directed: true,
    shortTag: 'İlmiye Zemini',
    label: 'TDV Kaynaklı İlmiye Zemini',
    note: 'TDV kaynak atfı (R07): Dâvûd-i Kayserî maddesinde Sirâceddin el-Urmevî’nin 1273’te Kayseri’den Konya’ya başkadı atanması tarihsel zemin olarak aktarılır.',
  },
  {
    source: 'D07',
    target: 'D05',
    kind: 'irfan_dialogue',
    directed: false,
    shortTag: 'Konya Komşuluğu',
    label: 'Konya İlim ve İrfan Muhataplığı',
    note: 'Konya çağdaşlığı: XIII. yüzyıl Konya’sında Sadreddin Konevî ile Mevlânâ Celâleddîn-i Rûmî aynı dönemde komşu ve muhatap ilim-irfan çevrelerinde yer aldı.',
  },
  {
    source: 'D01',
    target: 'D04',
    kind: 'irfan_dialogue',
    directed: false,
    shortTag: 'Vilâyetnâme Bağı',
    label: 'Ahî–Bektâşî Çevresi (Vilâyetnâme)',
    note: 'Vilâyetnâme bağlantısı (R18): Kırşehir merkezli anlatılarda Ahi Evran ile Hacı Bektâş-ı Velî arasındaki menkıbevî/tarihsel münasebet vurgulanır.',
  },
  {
    source: 'D05',
    target: 'D09',
    kind: 'irfan_dialogue',
    directed: false,
    shortTag: 'İrfan Etkileşimi',
    label: 'Mevlevî–Yûnus İrfan Halkası',
    note: 'XIII. yüzyıl Anadolu Türkçe ve Farsça irfan çevresinde Mevlânâ ile Yûnus Emre arasındaki tasavvufî/menkıbevî etkileşim anlatılır.',
  },
  {
    source: 'D04',
    target: 'D09',
    kind: 'irfan_dialogue',
    directed: false,
    shortTag: 'Dergâh Geleneği',
    label: 'Sulucakarahöyük İrşad Aktarımı',
    note: 'Anadolu sözlü ve yazılı tasavvuf geleneğinde Yûnus Emre’nin Sulucakarahöyük (Hacıbektaş) ocağına uzanan irfan silsilesi aktarılır.',
  },
  {
    source: 'D06',
    target: 'D03',
    kind: 'irfan_dialogue',
    directed: false,
    shortTag: 'Bursa–Ankara Çevresi',
    label: 'Erken Osmanlı İlmiye ve Bayramî Muhiti',
    note: '1352–1430 arasında aynı dönemde yetişen Molla Fenârî (Bursa/Karaman) ile Hacı Bayrâm-ı Velî (Ankara/Bursa), erken Osmanlı medrese ve tasavvuf muhitinde paralel etki üretti.',
  },
];

export const DEFAULT_NETWORK_RECORDS: NetworkAtlasRecord[] = [
  { Kayit_ID: 'R01', Dusunur: "İbnü'l-Arabî", Dusunur_ID: 'D10', Yer: 'Malatya', Yer_ID: 'Y03' },
  { Kayit_ID: 'R02', Dusunur: "İbnü'l-Arabî", Dusunur_ID: 'D10', Yer: 'Konya', Yer_ID: 'Y01' },
  { Kayit_ID: 'R03', Dusunur: "İbnü'l-Arabî", Dusunur_ID: 'D10', Yer: 'Sivas', Yer_ID: 'Y12' },
  { Kayit_ID: 'R04', Dusunur: 'Sadreddin Konevî', Dusunur_ID: 'D07', Yer: 'Malatya', Yer_ID: 'Y03' },
  { Kayit_ID: 'R05', Dusunur: 'Sadreddin Konevî', Dusunur_ID: 'D07', Yer: 'Konya', Yer_ID: 'Y01' },
  { Kayit_ID: 'R06', Dusunur: 'Sirâceddin el-Urmevî', Dusunur_ID: 'D08', Yer: 'Konya', Yer_ID: 'Y01' },
  { Kayit_ID: 'R07', Dusunur: 'Sirâceddin el-Urmevî', Dusunur_ID: 'D08', Yer: 'Kayseri', Yer_ID: 'Y02' },
  { Kayit_ID: 'R08', Dusunur: 'Sirâceddin el-Urmevî', Dusunur_ID: 'D08', Yer: 'Malatya', Yer_ID: 'Y03' },
  { Kayit_ID: 'R09', Dusunur: 'Dâvûd-i Kayserî', Dusunur_ID: 'D02', Yer: 'Kayseri', Yer_ID: 'Y02' },
  { Kayit_ID: 'R10', Dusunur: 'Dâvûd-i Kayserî', Dusunur_ID: 'D02', Yer: 'İznik', Yer_ID: 'Y05' },
  { Kayit_ID: 'R11', Dusunur: 'Dâvûd-i Kayserî', Dusunur_ID: 'D02', Yer: 'Karaman (Lârende)', Yer_ID: 'Y04' },
  { Kayit_ID: 'R12', Dusunur: 'Ahi Evran', Dusunur_ID: 'D01', Yer: 'Kırşehir', Yer_ID: 'Y08' },
  { Kayit_ID: 'R13', Dusunur: 'Ahi Evran', Dusunur_ID: 'D01', Yer: 'Kayseri', Yer_ID: 'Y02' },
  { Kayit_ID: 'R14', Dusunur: 'Ahi Evran', Dusunur_ID: 'D01', Yer: 'Konya', Yer_ID: 'Y01' },
  { Kayit_ID: 'R15', Dusunur: 'Ahi Evran', Dusunur_ID: 'D01', Yer: 'Denizli', Yer_ID: 'Y11' },
  { Kayit_ID: 'R16', Dusunur: 'Hacı Bektâş-ı Velî', Dusunur_ID: 'D04', Yer: 'Hacıbektaş (Sulucakarahöyük)', Yer_ID: 'Y09' },
  { Kayit_ID: 'R17', Dusunur: 'Hacı Bektâş-ı Velî', Dusunur_ID: 'D04', Yer: 'Amasya', Yer_ID: 'Y10' },
  { Kayit_ID: 'R18', Dusunur: 'Hacı Bektâş-ı Velî', Dusunur_ID: 'D04', Yer: 'Kırşehir', Yer_ID: 'Y08' },
  { Kayit_ID: 'R19', Dusunur: 'Hacı Bektâş-ı Velî', Dusunur_ID: 'D04', Yer: 'Kayseri', Yer_ID: 'Y02' },
  { Kayit_ID: 'R21', Dusunur: 'Yûnus Emre', Dusunur_ID: 'D09', Yer: 'Karaman (Lârende)', Yer_ID: 'Y04' },
  { Kayit_ID: 'R22', Dusunur: 'Hacı Bayrâm-ı Velî', Dusunur_ID: 'D03', Yer: 'Ankara', Yer_ID: 'Y07' },
  { Kayit_ID: 'R23', Dusunur: 'Hacı Bayrâm-ı Velî', Dusunur_ID: 'D03', Yer: 'Kayseri', Yer_ID: 'Y02' },
  { Kayit_ID: 'R24', Dusunur: 'Hacı Bayrâm-ı Velî', Dusunur_ID: 'D03', Yer: 'Bursa', Yer_ID: 'Y06' },
  { Kayit_ID: 'R25', Dusunur: 'Molla Fenârî', Dusunur_ID: 'D06', Yer: 'Bursa', Yer_ID: 'Y06' },
  { Kayit_ID: 'R26', Dusunur: 'Molla Fenârî', Dusunur_ID: 'D06', Yer: 'Karaman (Lârende)', Yer_ID: 'Y04' },
  { Kayit_ID: 'R27', Dusunur: 'Molla Fenârî', Dusunur_ID: 'D06', Yer: 'Konya', Yer_ID: 'Y01' },
  { Kayit_ID: 'R28', Dusunur: 'Mevlânâ Celâleddîn-i Rûmî', Dusunur_ID: 'D05', Yer: 'Konya', Yer_ID: 'Y01' },
  { Kayit_ID: 'R29', Dusunur: 'Mevlânâ Celâleddîn-i Rûmî', Dusunur_ID: 'D05', Yer: 'Karaman (Lârende)', Yer_ID: 'Y04' },
  { Kayit_ID: 'R30', Dusunur: 'Hacı Bayrâm-ı Velî', Dusunur_ID: 'D03', Yer: 'Solfasol (Ankara)', Yer_ID: 'Y14' },
  { Kayit_ID: 'R31', Dusunur: 'Molla Fenârî', Dusunur_ID: 'D06', Yer: 'İznik', Yer_ID: 'Y05' },
];

/* Haricî ikon paketi gerektirmeyen satır içi SVG ikon bileşenleri */
function IconRotateCcw({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
      <path d="M3 3v5h5" />
    </svg>
  );
}

function IconLayers({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z" />
      <path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65" />
      <path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65" />
    </svg>
  );
}

function IconGraduationCap({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z" />
      <path d="M22 10v6" />
      <path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5" />
    </svg>
  );
}

function IconCalendarRange({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <rect width="18" height="18" x="3" y="4" rx="2" />
      <path d="M16 2v4" />
      <path d="M8 2v4" />
      <path d="M3 10h18" />
      <path d="M17 14h-6" />
      <path d="M13 18H7" />
    </svg>
  );
}

function IconMapPin({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0" />
      <circle cx="12" cy="10" r="3" />
    </svg>
  );
}

function IconSparkles({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z" />
    </svg>
  );
}

function IconGitBranch({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <line x1="6" x2="6" y1="3" y2="15" />
      <circle cx="18" cy="6" r="3" />
      <circle cx="6" cy="18" r="3" />
      <path d="M18 9a9 9 0 0 1-9 9" />
    </svg>
  );
}

export function DusunurIliskiVeEtkiAgi({
  records = DEFAULT_NETWORK_RECORDS,
  portraitMap = DEFAULT_PORTRAIT_MAP,
  chronologyMap = DEFAULT_CHRONOLOGY_META,
  documentedInteractions = DEFAULT_DOCUMENTED_INTERACTIONS,
  initialSelectedThinkerId = 'D07',
  onSelectThinker,
  onSelectInteractionPair,
  loading = false,
  className = '',
}: DusunurIliskiVeEtkiAgiProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const positionCacheRef = useRef<Map<string, { x: number; y: number }>>(new Map());

  const [interactionLayerActive, setInteractionLayerActive] = useState<boolean>(true);
  const [activeKinds, setActiveKinds] = useState<Record<InteractionKind, boolean>>({
    teacher_student: true,
    same_era: true,
    same_geography: true,
    irfan_dialogue: true,
  });
  const [cityFilter, setCityFilter] = useState<string>('ALL');
  const [selectedNodeId, setSelectedNodeId] = useState<string>(initialSelectedThinkerId);
  const [selectedPairId, setSelectedPairId] = useState<string | null>(null);
  const [brokenPortraits, setBrokenPortraits] = useState<Record<string, boolean>>({});
  const [resetTick, setResetTick] = useState(0);

  // Build graph nodes and multi-dimensional interaction pairs
  const graphData = useMemo(() => {
    const byThinker = new Map<string, NetworkAtlasRecord[]>();
    for (const rec of records) {
      const list = byThinker.get(rec.Dusunur_ID) ?? [];
      list.push(rec);
      byThinker.set(rec.Dusunur_ID, list);
    }

    const nodes: NetworkNode[] = Array.from(byThinker.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([id, recs]) => {
        const cities = Array.from(
          new Set(recs.map((r) => (r.Yer_ID === 'Y04' ? 'Karaman (Lârende)' : r.Yer)))
        );
        const regions = Array.from(
          new Set(recs.map((r) => PLACE_REGION_MAP[r.Yer_ID] ?? 'Anadolu'))
        );
        const chrono = chronologyMap[id];
        const era = chrono
          ? chrono.eraLabel ?? `${chrono.birthLabel}–${chrono.deathLabel}`
          : '';
        return {
          id,
          name: recs[0].Dusunur,
          era,
          cities,
          regions,
          recordCount: recs.length,
          portraitSrc: portraitMap[id],
        };
      });

    const nodeMap = new Map(nodes.map((n) => [n.id, n]));
    const pairKey = (a: string, b: string) => (a < b ? `${a}__${b}` : `${b}__${a}`);
    const pairMap = new Map<string, PairInteraction>();

    const ensurePair = (idA: string, idB: string): PairInteraction => {
      const key = pairKey(idA, idB);
      const existing = pairMap.get(key);
      if (existing) {
        return existing;
      }
      const created: PairInteraction = {
        id: key,
        sourceId: idA < idB ? idA : idB,
        targetId: idA < idB ? idB : idA,
        sharedCities: [],
        sharedRegions: [],
        overlapYears: 0,
        overlapRange: null,
        strands: [],
        structuralWeight: 0,
      };
      pairMap.set(key, created);
      return created;
    };

    // 1. Dynamic Same Geography & Same Era strands across every thinker pair
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const n1 = nodes[i];
        const n2 = nodes[j];

        const sharedCities = n1.cities.filter((c) => n2.cities.includes(c));
        const sharedRegions = n1.regions.filter((r) => n2.regions.includes(r));

        if (sharedCities.length > 0) {
          const pair = ensurePair(n1.id, n2.id);
          pair.sharedCities = sharedCities;
          pair.sharedRegions = sharedRegions;
          pair.structuralWeight += sharedCities.length;
          pair.strands.push({
            kind: 'same_geography',
            label: `Ortak Anadolu Merkezi (${sharedCities.length})`,
            shortTag:
              sharedCities.length === 1
                ? sharedCities[0]
                : `${sharedCities[0]} +${sharedCities.length - 1}`,
            detail: `${n1.name} ve ${n2.name}, veri setinde aynı merkezde buluşuyor: ${sharedCities.join(', ')}.`,
          });
        }

        const c1 = chronologyMap[n1.id];
        const c2 = chronologyMap[n2.id];
        if (c1 && c2) {
          const start = Math.max(c1.birthYear, c2.birthYear);
          const end = Math.min(c1.deathYear, c2.deathYear);
          const overlapYears = end >= start ? end - start : 0;
          if (overlapYears >= 20) {
            const pair = ensurePair(n1.id, n2.id);
            pair.overlapYears = overlapYears;
            pair.overlapRange = `${start}–${end}`;
            pair.strands.push({
              kind: 'same_era',
              label: `Aynı Dönem / Çağdaşlık (${start}–${end})`,
              shortTag: `${overlapYears} yıl çağdaş`,
              detail: `${n1.name} (${c1.birthLabel}–${c1.deathLabel}) ile ${n2.name} (${c2.birthLabel}–${c2.deathLabel}) yaşam dönemleri ${start}–${end} arasında ~${overlapYears} yıl örtüşüyor.`,
            });
          }
        }
      }
    }

    // 2. Documented Student–Teacher & Irfan Dialogue strands
    for (const doc of documentedInteractions) {
      if (!nodeMap.has(doc.source) || !nodeMap.has(doc.target)) {
        continue;
      }
      const pair = ensurePair(doc.source, doc.target);
      pair.structuralWeight += doc.kind === 'teacher_student' ? 3 : 2;
      pair.strands.push({
        kind: doc.kind,
        label: doc.label,
        shortTag: doc.shortTag,
        detail: doc.note,
        directed: doc.directed,
        fromId: doc.source,
        toId: doc.target,
      });
    }

    const pairs = Array.from(pairMap.values());

    // Count distinct pairs per interaction kind
    const kindCounts: Record<InteractionKind, number> = {
      teacher_student: 0,
      same_era: 0,
      same_geography: 0,
      irfan_dialogue: 0,
    };
    for (const p of pairs) {
      const seen = new Set<InteractionKind>();
      for (const s of p.strands) {
        if (!seen.has(s.kind)) {
          seen.add(s.kind);
          kindCounts[s.kind] += 1;
        }
      }
    }

    const allCities = Array.from(new Set(nodes.flatMap((n) => n.cities))).sort((a, b) =>
      a.localeCompare(b, 'tr')
    );

    return {
      nodes,
      pairs,
      kindCounts,
      allCities,
    };
  }, [records, portraitMap, chronologyMap, documentedInteractions]);

  const toggleKind = (kind: InteractionKind) => {
    setActiveKinds((prev) => ({
      ...prev,
      [kind]: !prev[kind],
    }));
    setSelectedPairId(null);
  };

  const applyPresetMode = (mode: 'all' | 'intellectual' | 'geography' | 'era') => {
    setInteractionLayerActive(true);
    setSelectedPairId(null);
    if (mode === 'all') {
      setActiveKinds({
        teacher_student: true,
        same_era: true,
        same_geography: true,
        irfan_dialogue: true,
      });
    } else if (mode === 'intellectual') {
      setActiveKinds({
        teacher_student: true,
        same_era: false,
        same_geography: false,
        irfan_dialogue: true,
      });
    } else if (mode === 'geography') {
      setActiveKinds({
        teacher_student: false,
        same_era: false,
        same_geography: true,
        irfan_dialogue: false,
      });
    } else {
      setActiveKinds({
        teacher_student: false,
        same_era: true,
        same_geography: false,
        irfan_dialogue: false,
      });
    }
  };

  // Visible pairs and active strands after applying layer toggles & city filter
  const visiblePairs = useMemo(() => {
    return graphData.pairs
      .map((pair) => {
        if (cityFilter !== 'ALL') {
          const sNode = graphData.nodes.find((n) => n.id === pair.sourceId);
          const tNode = graphData.nodes.find((n) => n.id === pair.targetId);
          const bothInCity =
            sNode?.cities.includes(cityFilter) && tNode?.cities.includes(cityFilter);
          if (!bothInCity && !pair.sharedCities.includes(cityFilter)) {
            return null;
          }
        }

        const filteredStrands = interactionLayerActive
          ? pair.strands.filter((s) => activeKinds[s.kind])
          : pair.strands.filter(
              (s) => s.kind === 'teacher_student' || s.kind === 'same_geography'
            );

        if (filteredStrands.length === 0) {
          return null;
        }

        return {
          ...pair,
          visibleStrands: filteredStrands,
        };
      })
      .filter(
        (item): item is PairInteraction & { visibleStrands: InteractionStrand[] } =>
          item !== null
      );
  }, [graphData, cityFilter, interactionLayerActive, activeKinds]);

  const selectedNode = useMemo(
    () => graphData.nodes.find((n) => n.id === selectedNodeId) ?? graphData.nodes[0] ?? null,
    [graphData.nodes, selectedNodeId]
  );

  const selectedPair = useMemo(
    () => (selectedPairId ? visiblePairs.find((p) => p.id === selectedPairId) ?? null : null),
    [selectedPairId, visiblePairs]
  );

  const selectedNodeConnections = useMemo(() => {
    if (!selectedNode) {
      return [];
    }
    return visiblePairs
      .filter((p) => p.sourceId === selectedNode.id || p.targetId === selectedNode.id)
      .map((pair) => {
        const peerId = pair.sourceId === selectedNode.id ? pair.targetId : pair.sourceId;
        const peer = graphData.nodes.find((n) => n.id === peerId);
        return { pair, peer };
      })
      .filter(
        (
          item
        ): item is {
          pair: PairInteraction & { visibleStrands: InteractionStrand[] };
          peer: NetworkNode;
        } => Boolean(item.peer)
      )
      .sort((a, b) => b.pair.structuralWeight - a.pair.structuralWeight);
  }, [selectedNode, visiblePairs, graphData.nodes]);

  const selectedNodeStats = useMemo(() => {
    const counts: Record<InteractionKind, number> = {
      teacher_student: 0,
      same_era: 0,
      same_geography: 0,
      irfan_dialogue: 0,
    };
    for (const item of selectedNodeConnections) {
      const seen = new Set<InteractionKind>();
      for (const s of item.pair.visibleStrands) {
        if (!seen.has(s.kind)) {
          seen.add(s.kind);
          counts[s.kind] += 1;
        }
      }
    }
    return counts;
  }, [selectedNodeConnections]);

  const handleSelectPairInternal = (pairId: string) => {
    setSelectedPairId(pairId);
    if (onSelectInteractionPair) {
      const pair = visiblePairs.find((p) => p.id === pairId);
      if (pair) {
        onSelectInteractionPair(pair.sourceId, pair.targetId, pair.visibleStrands);
      }
    }
  };

  // Render D3 Force-Directed Graph with curved Etkileşim Bağları strands
  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl || graphData.nodes.length === 0) {
      return;
    }

    const width = 760;
    const height = 520;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();

    const simNodes: NetworkNode[] = graphData.nodes.map((n) => {
      const cached = positionCacheRef.current.get(n.id);
      return cached ? { ...n, x: cached.x, y: cached.y } : { ...n };
    });

    const structuralPairs = visiblePairs.filter((p) =>
      p.visibleStrands.some((s) => s.kind !== 'same_era')
    );
    const physicsSourcePairs = structuralPairs.length > 0 ? structuralPairs : visiblePairs;

    const simLinks: ForceLinkDatum[] = physicsSourcePairs.map((p) => ({
      id: p.id,
      source: p.sourceId,
      target: p.targetId,
      sourceId: p.sourceId,
      targetId: p.targetId,
      structural: p.structuralWeight > 0,
    }));

    const arcData: RenderedArcDatum[] = [];
    for (const pair of visiblePairs) {
      if (!interactionLayerActive) {
        const primary =
          pair.visibleStrands.find((s) => s.kind === 'teacher_student') ?? pair.visibleStrands[0];
        arcData.push({
          arcId: `${pair.id}__base`,
          pairId: pair.id,
          sourceId: primary.fromId ?? pair.sourceId,
          targetId: primary.toId ?? pair.targetId,
          strand: primary,
          strandIndex: 0,
          strandTotal: 1,
        });
      } else {
        const total = pair.visibleStrands.length;
        pair.visibleStrands.forEach((strand, idx) => {
          arcData.push({
            arcId: `${pair.id}__${strand.kind}__${idx}`,
            pairId: pair.id,
            sourceId: strand.fromId ?? pair.sourceId,
            targetId: strand.toId ?? pair.targetId,
            strand,
            strandIndex: idx,
            strandTotal: total,
          });
        });
      }
    }

    const nodeLookup = new Map(simNodes.map((n) => [n.id, n]));
    const defs = svg.append('defs');

    defs
      .append('marker')
      .attr('id', 'standalone-teacher-arrow')
      .attr('viewBox', '0 -5 10 10')
      .attr('refX', 33)
      .attr('refY', 0)
      .attr('markerWidth', 6)
      .attr('markerHeight', 6)
      .attr('orient', 'auto')
      .append('path')
      .attr('d', 'M0,-5L10,0L0,5')
      .attr('fill', '#1E3A8A');

    simNodes.forEach((n) => {
      const radius = 21 + Math.min(n.recordCount, 5) * 1.5;
      defs
        .append('clipPath')
        .attr('id', `standalone-clip-${n.id}`)
        .append('circle')
        .attr('r', radius - 2)
        .attr('cx', 0)
        .attr('cy', 0);
    });

    const zoomLayer = svg.append('g').attr('class', 'zoom-layer');

    const zoom = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.6, 2.2])
      .on('zoom', (event) => {
        zoomLayer.attr('transform', event.transform.toString());
      });

    svg.call(zoom);

    const simulation = d3
      .forceSimulation<NetworkNode>(simNodes)
      .force(
        'link',
        d3
          .forceLink<NetworkNode, ForceLinkDatum>(simLinks)
          .id((d) => d.id)
          .distance(165)
          .strength(0.38)
      )
      .force('charge', d3.forceManyBody().strength(-520))
      .force('center', d3.forceCenter(width / 2, height / 2))
      .force('collide', d3.forceCollide<NetworkNode>(52));

    const linkGroup = zoomLayer.append('g').attr('class', 'interaction-arcs');
    const edgeLabelGroup = zoomLayer.append('g').attr('class', 'interaction-labels');
    const nodeGroup = zoomLayer.append('g').attr('class', 'nodes');

    const isArcFocused = (d: RenderedArcDatum) => {
      if (selectedPairId) {
        return d.pairId === selectedPairId;
      }
      if (selectedNodeId) {
        return d.sourceId === selectedNodeId || d.targetId === selectedNodeId;
      }
      return false;
    };

    const arcSelection = linkGroup
      .selectAll<SVGPathElement, RenderedArcDatum>('path')
      .data(arcData)
      .join('path')
      .attr('fill', 'none')
      .attr('stroke', (d) =>
        interactionLayerActive
          ? INTERACTION_META[d.strand.kind].color
          : d.strand.kind === 'same_geography'
            ? '#B45309'
            : '#1E3A8A'
      )
      .attr('stroke-width', (d) => {
        if (selectedPairId && d.pairId === selectedPairId) return 3.2;
        if (interactionLayerActive && isArcFocused(d)) {
          return d.strand.kind === 'teacher_student' ? 2.6 : 2.1;
        }
        return d.strand.kind === 'teacher_student' ? 2 : 1.5;
      })
      .attr('stroke-dasharray', (d) =>
        interactionLayerActive
          ? INTERACTION_META[d.strand.kind].dashArray
          : d.strand.kind === 'same_geography'
            ? '5 4'
            : null
      )
      .attr('marker-end', (d) =>
        d.strand.directed && d.strand.kind === 'teacher_student'
          ? 'url(#standalone-teacher-arrow)'
          : null
      )
      .attr('stroke-opacity', (d) => {
        if (selectedPairId) {
          return d.pairId === selectedPairId ? 0.96 : 0.1;
        }
        if (selectedNodeId) {
          if (d.sourceId === selectedNodeId || d.targetId === selectedNodeId) {
            return 0.92;
          }
          return d.strand.kind === 'same_era' ? 0.08 : 0.16;
        }
        return d.strand.kind === 'same_era' ? 0.25 : 0.65;
      })
      .style('cursor', 'pointer')
      .on('click', (_event, d) => {
        handleSelectPairInternal(d.pairId);
      });

    const focusedLabelArcs = interactionLayerActive
      ? arcData.filter((d) => isArcFocused(d))
      : [];

    const edgeLabelSelection = edgeLabelGroup
      .selectAll<SVGTextElement, RenderedArcDatum>('text')
      .data(focusedLabelArcs)
      .join('text')
      .attr('text-anchor', 'middle')
      .attr('font-size', '9.5px')
      .attr('font-weight', '600')
      .attr('font-family', 'system-ui, -apple-system, sans-serif')
      .attr('fill', (d) => INTERACTION_META[d.strand.kind].color)
      .attr('stroke', '#FFFFFF')
      .attr('stroke-width', 3.2)
      .attr('paint-order', 'stroke')
      .style('pointer-events', 'none')
      .text((d) => d.strand.shortTag);

    const nodeSelection = nodeGroup
      .selectAll<SVGGElement, NetworkNode>('g')
      .data(simNodes)
      .join('g')
      .style('cursor', 'grab')
      .on('click', (_event, d) => {
        setSelectedPairId(null);
        setSelectedNodeId(d.id);
        onSelectThinker?.(d.id, d.name);
      });

    const connectedIds = new Set<string>();
    if (selectedPairId) {
      const sp = visiblePairs.find((p) => p.id === selectedPairId);
      if (sp) {
        connectedIds.add(sp.sourceId);
        connectedIds.add(sp.targetId);
      }
    } else if (selectedNodeId) {
      connectedIds.add(selectedNodeId);
      arcData.forEach((a) => {
        if (a.sourceId === selectedNodeId) connectedIds.add(a.targetId);
        if (a.targetId === selectedNodeId) connectedIds.add(a.sourceId);
      });
    }

    nodeSelection.attr('opacity', (d) => {
      if (cityFilter !== 'ALL' && !d.cities.includes(cityFilter)) {
        return 0.22;
      }
      if ((selectedNodeId || selectedPairId) && connectedIds.size > 0 && !connectedIds.has(d.id)) {
        return 0.3;
      }
      return 1;
    });

    nodeSelection
      .append('circle')
      .attr('r', (d) => 21 + Math.min(d.recordCount, 5) * 1.5)
      .attr('fill', '#FFFFFF')
      .attr('stroke', (d) => {
        if (d.id === selectedNodeId) return '#1E3A8A';
        if (selectedPairId && connectedIds.has(d.id)) return '#1E3A8A';
        return '#737373';
      })
      .attr('stroke-width', (d) =>
        d.id === selectedNodeId || (selectedPairId && connectedIds.has(d.id)) ? 3.5 : 1.75
      );

    // Fallback monogram always sits behind portrait image in case asset isn't present in external app
    nodeSelection.each(function (d) {
      const g = d3.select(this);
      const r = 21 + Math.min(d.recordCount, 5) * 1.5;

      g.append('text')
        .attr('text-anchor', 'middle')
        .attr('dy', '0.35em')
        .attr('font-size', '12px')
        .attr('font-weight', '700')
        .attr('fill', '#1E3A8A')
        .text(d.id);

      if (d.portraitSrc && !brokenPortraits[d.id]) {
        g.append('image')
          .attr('href', d.portraitSrc)
          .attr('x', -r)
          .attr('y', -r)
          .attr('width', r * 2)
          .attr('height', r * 2)
          .attr('preserveAspectRatio', 'xMidYMid slice')
          .attr('clip-path', `url(#standalone-clip-${d.id})`)
          .on('error', function () {
            d3.select(this).remove();
            setBrokenPortraits((prev) =>
              prev[d.id] ? prev : { ...prev, [d.id]: true }
            );
          });
      }
    });

    nodeSelection
      .append('text')
      .attr('y', (d) => 35 + Math.min(d.recordCount, 5) * 1.5)
      .attr('text-anchor', 'middle')
      .attr('font-size', '11px')
      .attr('font-weight', (d) => (d.id === selectedNodeId ? '700' : '600'))
      .attr('font-family', 'system-ui, -apple-system, sans-serif')
      .attr('fill', '#0A0A0A')
      .text((d) => (d.name.split(' ')[0] === 'Mevlânâ' ? 'Mevlânâ' : d.name));

    const drag = d3
      .drag<SVGGElement, NetworkNode>()
      .on('start', (event, d) => {
        if (!event.active) {
          simulation.alphaTarget(0.25).restart();
        }
        d.fx = d.x;
        d.fy = d.y;
      })
      .on('drag', (event, d) => {
        d.fx = event.x;
        d.fy = event.y;
      })
      .on('end', (event, d) => {
        if (!event.active) {
          simulation.alphaTarget(0);
        }
        d.fx = null;
        d.fy = null;
      });

    nodeSelection.call(drag);

    if (positionCacheRef.current.size === simNodes.length) {
      simulation.alpha(0.15);
    }

    const computeArcGeometry = (d: RenderedArcDatum) => {
      const s = nodeLookup.get(d.sourceId);
      const t = nodeLookup.get(d.targetId);
      const x1 = s?.x ?? 0;
      const y1 = s?.y ?? 0;
      const x2 = t?.x ?? 0;
      const y2 = t?.y ?? 0;
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2;

      if (d.strandTotal <= 1) {
        return {
          path: `M${x1},${y1} L${x2},${y2}`,
          labelX: mx,
          labelY: my - 6,
        };
      }

      const dx = x2 - x1;
      const dy = y2 - y1;
      const dist = Math.hypot(dx, dy) || 1;
      const nx = -dy / dist;
      const ny = dx / dist;
      const offsetStep = 26;
      const curveOffset = (d.strandIndex - (d.strandTotal - 1) / 2) * offsetStep;

      const cx = mx + nx * curveOffset;
      const cy = my + ny * curveOffset;
      const labelX = mx + nx * (curveOffset * 0.52);
      const labelY = my + ny * (curveOffset * 0.52);

      return {
        path: `M${x1},${y1} Q${cx},${cy} ${x2},${y2}`,
        labelX,
        labelY,
      };
    };

    simulation.on('tick', () => {
      simNodes.forEach((n) => {
        if (typeof n.x === 'number' && typeof n.y === 'number') {
          positionCacheRef.current.set(n.id, { x: n.x, y: n.y });
        }
      });

      arcSelection.attr('d', (d) => computeArcGeometry(d).path);

      edgeLabelSelection
        .attr('x', (d) => computeArcGeometry(d).labelX)
        .attr('y', (d) => computeArcGeometry(d).labelY);

      nodeSelection.attr('transform', (d) => `translate(${d.x ?? 0},${d.y ?? 0})`);
    });

    return () => {
      simulation.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    graphData,
    visiblePairs,
    selectedNodeId,
    selectedPairId,
    cityFilter,
    interactionLayerActive,
    brokenPortraits,
    resetTick,
  ]);

  const allKindsActive = INTERACTION_KINDS_ORDER.every((k) => activeKinds[k]);
  const onlyIntellectual =
    activeKinds.teacher_student &&
    activeKinds.irfan_dialogue &&
    !activeKinds.same_era &&
    !activeKinds.same_geography;
  const onlyGeography =
    activeKinds.same_geography &&
    !activeKinds.teacher_student &&
    !activeKinds.same_era &&
    !activeKinds.irfan_dialogue;
  const onlyEra =
    activeKinds.same_era &&
    !activeKinds.teacher_student &&
    !activeKinds.same_geography &&
    !activeKinds.irfan_dialogue;

  return (
    <section
      id="iliski-agi"
      className={`border-b border-neutral-200 bg-neutral-50/40 ${className}`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-20">
        {/* Heading */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-3xl">
            <p className="text-xs font-medium tracking-widest uppercase text-neutral-500">
              05. D3.js Düşünür İlişki ve Etki Ağı
            </p>
            <h2 className="mt-3 font-serif text-2xl sm:text-3xl font-semibold tracking-tight text-neutral-950">
              Ortak Şehirler ve Etkileşim Bağları Üzerinden Düşünür Ağı
            </h2>
            <p className="mt-3 text-base leading-relaxed text-neutral-600">
              D3.js kuvvet yönelimli ağ grafiği; düşünürler arasındaki{' '}
              <span className="font-medium text-neutral-900">öğrenci–hoca silsilesini</span>,{' '}
              <span className="font-medium text-neutral-900">aynı dönem çağdaşlıklarını</span>,{' '}
              <span className="font-medium text-neutral-900">ortak şehir merkezlerini</span> ve{' '}
              <span className="font-medium text-neutral-900">irfan etkileşimlerini</span> ayrı
              katmanlar hâlinde görselleştirir.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              positionCacheRef.current.clear();
              setSelectedPairId(null);
              setCityFilter('ALL');
              setInteractionLayerActive(true);
              setActiveKinds({
                teacher_student: true,
                same_era: true,
                same_geography: true,
                irfan_dialogue: true,
              });
              setResetTick((t) => t + 1);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-neutral-800 bg-white border border-neutral-300 rounded-md hover:border-blue-900 transition-colors self-start lg:self-auto whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-900"
          >
            <IconRotateCcw className="w-3.5 h-3.5" />
            <span>Ağ Düzenini Sıfırla</span>
          </button>
        </div>

        {/* Filter Toolbar + Etkileşim Bağları Layer Panel */}
        <div className="mt-8 border border-neutral-200 bg-white divide-y divide-neutral-200">
          {/* Top row: Quick View Presets + City Filter */}
          <div className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div
              role="group"
              aria-label="Hızlı ağ görünüm filtreleri"
              className="inline-flex flex-wrap items-center gap-1 p-1 bg-neutral-100 border border-neutral-200 rounded-lg self-start"
            >
              <button
                type="button"
                onClick={() => applyPresetMode('all')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-900 ${
                  interactionLayerActive && allKindsActive
                    ? 'bg-white text-neutral-950 shadow-sm'
                    : 'text-neutral-600 hover:text-neutral-950'
                }`}
              >
                Tüm Bağlantılar ({graphData.pairs.length})
              </button>
              <button
                type="button"
                onClick={() => applyPresetMode('intellectual')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-900 ${
                  interactionLayerActive && onlyIntellectual
                    ? 'bg-white text-neutral-950 shadow-sm'
                    : 'text-neutral-600 hover:text-neutral-950'
                }`}
              >
                Öğrenci–Hoca & İrfan
              </button>
              <button
                type="button"
                onClick={() => applyPresetMode('era')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-900 ${
                  interactionLayerActive && onlyEra
                    ? 'bg-white text-neutral-950 shadow-sm'
                    : 'text-neutral-600 hover:text-neutral-950'
                }`}
              >
                Aynı Dönem (Çağdaşlık)
              </button>
              <button
                type="button"
                onClick={() => applyPresetMode('geography')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-900 ${
                  interactionLayerActive && onlyGeography
                    ? 'bg-white text-neutral-950 shadow-sm'
                    : 'text-neutral-600 hover:text-neutral-950'
                }`}
              >
                Aynı Coğrafya
              </button>
            </div>

            <div className="flex items-center gap-2.5">
              <label
                htmlFor="standalone-network-city-filter"
                className="text-xs font-medium text-neutral-600 whitespace-nowrap"
              >
                Şehir Odaklaması:
              </label>
              <select
                id="standalone-network-city-filter"
                value={cityFilter}
                onChange={(e) => {
                  setCityFilter(e.target.value);
                  setSelectedPairId(null);
                }}
                className="px-3 py-1.5 text-xs font-medium text-neutral-900 bg-white border border-neutral-300 rounded-md focus:outline-none focus:border-blue-900"
              >
                <option value="ALL">Tüm Anadolu Şehirleri</option>
                {graphData.allCities.map((city) => (
                  <option key={city} value={city}>
                    {city}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Dedicated 'Etkileşim Bağları' Layer Controls */}
          <div className="p-4 sm:p-5 bg-neutral-50/60 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <IconLayers className="w-4 h-4 text-blue-900 shrink-0" />
                <span className="text-xs font-semibold uppercase tracking-wider text-neutral-800">
                  Etkileşim Bağları Katmanı
                </span>
                <span className="text-xs text-neutral-500">
                  · Düşünür çiftleri arasındaki çok katmanlı eğrisel bağları ve etiketleri vurgular
                </span>
              </div>

              <button
                type="button"
                onClick={() => {
                  setInteractionLayerActive((prev) => !prev);
                  setSelectedPairId(null);
                }}
                aria-pressed={interactionLayerActive}
                className={`px-3 py-1.5 text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-900 ${
                  interactionLayerActive
                    ? 'bg-blue-900 text-white border-blue-900'
                    : 'bg-white text-neutral-700 border-neutral-300 hover:border-blue-900'
                }`}
              >
                {interactionLayerActive
                  ? 'Katman Görünümü: Açık'
                  : 'Katman Görünümü: Sade Mod'}
              </button>
            </div>

            {interactionLayerActive && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {INTERACTION_KINDS_ORDER.map((kind) => {
                  const meta = INTERACTION_META[kind];
                  const enabled = activeKinds[kind];
                  const count = graphData.kindCounts[kind];

                  return (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => toggleKind(kind)}
                      aria-pressed={enabled}
                      className={`p-3 border text-left transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-900 ${
                        enabled
                          ? 'bg-white border-neutral-300 text-neutral-950'
                          : 'bg-neutral-100/80 border-neutral-200 text-neutral-400'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-2 text-xs font-semibold">
                          <svg
                            width="22"
                            height="8"
                            viewBox="0 0 22 8"
                            className="shrink-0"
                            aria-hidden="true"
                          >
                            <line
                              x1="0"
                              y1="4"
                              x2="22"
                              y2="4"
                              stroke={enabled ? meta.color : '#A3A3A3'}
                              strokeWidth="2.2"
                              strokeDasharray={meta.dashArray ?? undefined}
                            />
                          </svg>
                          <span className="truncate">{meta.shortTitle}</span>
                        </span>
                        <span className="font-mono text-xs tabular-nums font-medium shrink-0">
                          {count}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] leading-snug text-neutral-500">
                        {meta.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Network Graph + Right Detail Rail */}
        {loading ? (
          <div className="mt-8 border border-neutral-200 bg-white p-12 text-center text-sm text-neutral-500">
            Düşünür ilişki ağı hesaplanıyor...
          </div>
        ) : graphData.nodes.length === 0 ? (
          <div className="mt-8 border border-neutral-200 bg-white p-12 text-center text-sm text-neutral-500">
            Ağ oluşturulacak kayıt bulunamadı.
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left: D3 Interactive Canvas */}
            <div className="lg:col-span-7 border border-neutral-200 bg-white">
              <div className="px-5 py-3.5 border-b border-neutral-200 bg-neutral-50/70 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-neutral-600">
                  {interactionLayerActive ? (
                    INTERACTION_KINDS_ORDER.filter((k) => activeKinds[k]).map((kind) => {
                      const meta = INTERACTION_META[kind];
                      return (
                        <span key={kind} className="inline-flex items-center gap-1.5">
                          <svg
                            width="20"
                            height="8"
                            viewBox="0 0 20 8"
                            className="shrink-0"
                            aria-hidden="true"
                          >
                            <line
                              x1="0"
                              y1="4"
                              x2="20"
                              y2="4"
                              stroke={meta.color}
                              strokeWidth="2.2"
                              strokeDasharray={meta.dashArray ?? undefined}
                            />
                          </svg>
                          <span>{meta.shortTitle}</span>
                        </span>
                      );
                    })
                  ) : (
                    <>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-5 h-0.5 bg-blue-900 inline-block" aria-hidden="true" />
                        <span>Fikrî Etki / Şerh</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className="w-5 h-0 border-t-2 border-dashed border-amber-700 inline-block"
                          aria-hidden="true"
                        />
                        <span>Ortak Şehir</span>
                      </span>
                    </>
                  )}
                </div>
                <span className="font-mono text-[11px] tabular-nums text-neutral-500">
                  {graphData.nodes.length} düğüm · {visiblePairs.length} düşünür çifti
                </span>
              </div>

              <div className="bg-slate-50/40 overflow-hidden">
                <svg
                  ref={svgRef}
                  viewBox="0 0 760 520"
                  role="img"
                  aria-label="D3.js Anadolu düşünürleri etkileşim bağları ağı"
                  className="w-full h-[460px] sm:h-[520px] block select-none"
                />
              </div>
            </div>

            {/* Right: Inspector Panel */}
            <div className="lg:col-span-5 border border-neutral-200 bg-white p-6 space-y-5">
              {selectedPair ? (
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-2 pb-3 border-b border-neutral-200">
                    <div>
                      <p className="text-[11px] font-medium uppercase tracking-wider text-neutral-500">
                        Seçili Etkileşim Bağı · {selectedPair.visibleStrands.length} katman
                      </p>
                      <h3 className="mt-1 font-serif text-xl font-semibold text-neutral-950">
                        {graphData.nodes.find((n) => n.id === selectedPair.sourceId)?.name} ↔{' '}
                        {graphData.nodes.find((n) => n.id === selectedPair.targetId)?.name}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedPairId(null)}
                      className="text-xs font-medium text-blue-900 hover:underline cursor-pointer shrink-0"
                    >
                      Düşünüre Dön
                    </button>
                  </div>

                  <div className="space-y-3">
                    {selectedPair.visibleStrands.map((strand, idx) => {
                      const meta = INTERACTION_META[strand.kind];
                      const fromName = strand.fromId
                        ? graphData.nodes.find((n) => n.id === strand.fromId)?.name
                        : null;
                      const toName = strand.toId
                        ? graphData.nodes.find((n) => n.id === strand.toId)?.name
                        : null;

                      return (
                        <div
                          key={`${strand.kind}-${idx}`}
                          className="p-4 border border-neutral-200 bg-neutral-50/60 text-xs leading-relaxed text-neutral-800 space-y-1.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span
                              className="font-semibold flex items-center gap-1.5"
                              style={{ color: meta.color }}
                            >
                              {strand.kind === 'teacher_student' ? (
                                <IconGraduationCap className="w-3.5 h-3.5" />
                              ) : strand.kind === 'same_era' ? (
                                <IconCalendarRange className="w-3.5 h-3.5" />
                              ) : strand.kind === 'same_geography' ? (
                                <IconMapPin className="w-3.5 h-3.5" />
                              ) : (
                                <IconSparkles className="w-3.5 h-3.5" />
                              )}
                              <span>{strand.label}</span>
                            </span>
                            <span className="font-mono text-[11px] text-neutral-500">
                              {meta.shortTitle}
                            </span>
                          </div>

                          {strand.directed && fromName && toName && (
                            <p className="text-[11px] font-medium text-blue-950">
                              Yön: {fromName} → {toName}
                            </p>
                          )}

                          <p className="text-neutral-700">{strand.detail}</p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : selectedNode ? (
                <div className="space-y-5">
                  <div className="flex items-start gap-4 pb-4 border-b border-neutral-200">
                    {selectedNode.portraitSrc && !brokenPortraits[selectedNode.id] ? (
                      <img
                        src={selectedNode.portraitSrc}
                        alt={`${selectedNode.name} portresi`}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setBrokenPortraits((prev) => ({ ...prev, [selectedNode.id]: true }))
                        }
                        className="w-16 h-20 object-cover object-top border border-neutral-200 shrink-0"
                      />
                    ) : (
                      <div className="w-16 h-20 border border-neutral-200 bg-neutral-100 flex items-center justify-center font-mono text-sm font-bold text-blue-900 shrink-0">
                        {selectedNode.id}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="font-mono text-xs tabular-nums text-blue-900 font-semibold">
                        {selectedNode.id}
                        {selectedNode.era ? ` · ${selectedNode.era}` : ''}
                      </p>
                      <h3 className="mt-0.5 font-serif text-xl font-semibold text-neutral-950">
                        {selectedNode.name}
                      </h3>
                      <p className="mt-1 text-xs text-neutral-600">
                        {selectedNode.cities.join(' · ')}
                      </p>
                    </div>
                  </div>

                  {/* Interaction breakdown metrics for selected thinker */}
                  {interactionLayerActive && (
                    <dl className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-2 text-xs">
                      {INTERACTION_KINDS_ORDER.map((kind) => {
                        const meta = INTERACTION_META[kind];
                        return (
                          <div
                            key={kind}
                            className="p-2.5 border border-neutral-200 bg-neutral-50/70 flex items-center justify-between gap-2"
                          >
                            <dt className="text-neutral-600 truncate">{meta.shortTitle}</dt>
                            <dd
                              className="font-mono font-semibold tabular-nums"
                              style={{ color: meta.color }}
                            >
                              {selectedNodeStats[kind]}
                            </dd>
                          </div>
                        );
                      })}
                    </dl>
                  )}

                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <p className="text-xs font-medium tracking-widest uppercase text-neutral-500 flex items-center gap-1.5">
                        <IconGitBranch className="w-3.5 h-3.5 text-blue-900" />
                        <span>Etkileşim Bağları Listesi</span>
                      </p>
                      <span className="font-mono text-xs tabular-nums text-neutral-500">
                        {selectedNodeConnections.length} muhatap
                      </span>
                    </div>

                    {selectedNodeConnections.length === 0 ? (
                      <p className="text-xs text-neutral-500 py-4">
                        Seçili katman ve şehir filtresi altında bu düşünür için bağlantı bulunmuyor.
                      </p>
                    ) : (
                      <ul className="divide-y divide-neutral-200 border border-neutral-200 max-h-[340px] overflow-y-auto">
                        {selectedNodeConnections.map(({ pair, peer }) => (
                          <li key={pair.id}>
                            <button
                              type="button"
                              onClick={() => handleSelectPairInternal(pair.id)}
                              className="w-full p-3.5 text-left hover:bg-neutral-50 transition-colors cursor-pointer space-y-1.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-sm font-medium text-neutral-950">
                                  {peer.name}
                                </span>
                                <span className="font-mono text-[11px] tabular-nums text-neutral-500 shrink-0">
                                  {pair.visibleStrands.length} bağ
                                </span>
                              </div>

                              <p className="text-xs text-neutral-700 leading-relaxed">
                                {pair.visibleStrands
                                  .map((s) => `${INTERACTION_META[s.kind].shortTitle}: ${s.shortTag}`)
                                  .join(' · ')}
                              </p>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

export default DusunurIliskiVeEtkiAgi;
