import { indexQuran } from ".";
import type { LayoutData, QuranData } from ".";
import layout from "../../assets/quran/layout.json";
import data from "../../assets/quran/quran.json";

/** The bundled Quran: 114 surahs, 6,236 āyāt, 604 Madani pages. */
export const quran = indexQuran(data as QuranData, layout as LayoutData);
