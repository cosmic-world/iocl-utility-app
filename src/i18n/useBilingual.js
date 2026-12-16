import { useCallback } from "react";
import { useSelector } from "react-redux";
import { bilingual } from "./bilingual";

export default function useBilingual() {
  const language = useSelector((state) => state.myApp.localLanguageCode);
  return useCallback((text) => bilingual(text, language), [language]);
}
