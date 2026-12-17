'use client';
import { createContext, useContext } from 'react';

const de = {
  start: 'Startseite', faelle: 'Fälle', vorlesungen: 'Vorlesungen', wissen: 'Wissensbibliothek', merksaetze: 'Merksätze',
  wiederholung: 'Wiederholung', einstellungen: 'Einstellungen', suche: 'Suche', hochladen: 'Hochladen',
  weiterlernen: 'Weiterlernen', zuletztHochgeladen: 'Zuletzt hochgeladen', faellig: 'Fällige Wiederholungen',
  neuerFall: 'Neuer Fall', folienHochladen: 'Folien hochladen', allesDurchsuchen: 'Alle Materialien durchsuchen',
  sachverhalt: 'Sachverhalt', gutachten: 'Gutachten', notizen: 'Notizen', exportieren: 'Exportieren',
  nurDeutsch: 'Nur Deutsch', bilingual: 'Deutsch + 中文', lernmodus: 'Lernmodus', vergleich: 'Vergleichsmodus',
  chineseAus: 'Chinesisch ausblenden', chineseAn: 'Chinesisch einblenden', wiederholen: 'Erneut versuchen',
  ordner: 'Ordner', alle: 'Alle', keineDaten: 'Noch nichts vorhanden.', zuPruefen: 'Zu prüfen', bibliothek: 'Bibliothek',
  demoBanner: 'Demo-Modus: Kein API-Key konfiguriert. Ergebnisse sind KEINE KI-Analyse.',
  loeschen: 'Löschen', umbenennen: 'Umbenennen', speichern: 'Speichern', abbrechen: 'Abbrechen',
  ueberblick: 'Überblick', vertiefung: 'Inhaltliche Vertiefung', klausurrelevanz: 'Klausurrelevanz', fallbezug: 'Fallbezug',
  favorit: 'Favorit', lesezeichen: 'Lesezeichen',
};
type Dict = typeof de;
const zh: Dict = {
  start: '首页', faelle: '案例', vorlesungen: '课件', wissen: '知识库', merksaetze: '背诵库', wiederholung: '复习', einstellungen: '设置',
  suche: '搜索', hochladen: '上传', weiterlernen: '继续学习', zuletztHochgeladen: '最近上传', faellig: '待复习', neuerFall: '新建案例',
  folienHochladen: '上传课件', allesDurchsuchen: '搜索全部资料', sachverhalt: 'Sachverhalt 案情', gutachten: 'Gutachten', notizen: '笔记',
  exportieren: '导出', nurDeutsch: '只看德语', bilingual: '德语 + 中文', lernmodus: '学习模式', vergleich: '对照模式',
  chineseAus: '隐藏中文', chineseAn: '显示中文', wiederholen: '重试', ordner: '文件夹', alle: '全部', keineDaten: '暂无内容。',
  zuPruefen: '待确认', bibliothek: '背诵库', demoBanner: '演示模式：未配置 API Key，结果不是 AI 分析。', loeschen: '删除', umbenennen: '重命名',
  speichern: '保存', abbrechen: '取消', ueberblick: 'Überblick 概览', vertiefung: 'Vertiefung 深入讲解', klausurrelevanz: 'Klausurrelevanz 考试相关',
  fallbezug: 'Fallbezug 案例关联', favorit: '收藏', lesezeichen: '书签',
};

export const dictionaries = { de, zh };
export type Lang = keyof typeof dictionaries;
export const LangContext = createContext<Lang>('de');
export function useT() {
  const lang = useContext(LangContext);
  return dictionaries[lang];
}
