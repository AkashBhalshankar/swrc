"use client";

import { createContext, useContext, useEffect, useState } from "react";

// Telugu strings should be reviewed by a native speaker before launch.
const TE: Record<string, string> = {
  "Log in": "లాగిన్",
  "Sign up": "సైన్ అప్",
  "New here? Sign up": "కొత్తవారా? సైన్ అప్ చేయండి",
  "Have an account? Log in": "ఖాతా ఉందా? లాగిన్ చేయండి",
  "Your name": "మీ పేరు",
  "Phone number": "ఫోన్ నంబర్",
  Password: "పాస్‌వర్డ్",
  Passcode: "పాస్‌కోడ్",
  Join: "చేరండి",
  "Joining…": "చేరుతోంది…",
  "Join main service": "ప్రధాన ఆరాధనలో చేరండి",
  Welcome: "స్వాగతం",
  "Log out": "లాగ్ అవుట్",
  "Next service": "తదుపరి ఆరాధన",
  "Live now": "ఇప్పుడు ప్రత్యక్షంగా",
  "Weekly schedule": "వారపు షెడ్యూల్",
  "Waiting for the host to let you in…": "హోస్ట్ మిమ్మల్ని అనుమతించే వరకు వేచి ఉండండి…",
  "Check before joining": "చేరే ముందు తనిఖీ చేయండి",
  "Camera on": "కెమెరా ఆన్",
  "Camera off": "కెమెరా ఆఫ్",
  "Mic on": "మైక్ ఆన్",
  "Mic off": "మైక్ ఆఫ్",
  "Mic level": "మైక్ స్థాయి",
  "Join now": "ఇప్పుడే చేరండి",
  Cancel: "రద్దు",
  "Raise ✋": "చేయి ఎత్తండి ✋",
  "Lower ✋": "చేయి దించండి ✋",
  Chat: "చాట్",
  People: "వ్యక్తులు",
  Invite: "ఆహ్వానం",
  "Low data": "తక్కువ డేటా",
  "Low data on": "తక్కువ డేటా ఆన్",
  online: "ఆన్‌లైన్",
  "Prayer request": "ప్రార్థన అభ్యర్థన",
  "Your name (optional)": "మీ పేరు (ఐచ్ఛికం)",
  "How can we pray for you?": "మేము మీ కోసం ఎలా ప్రార్థించాలి?",
  Send: "పంపండి",
  "Sent. We will pray for you.": "పంపబడింది. మేము మీ కోసం ప్రార్థిస్తాము.",
  "Give offering": "కానుక ఇవ్వండి",
  "Pay with UPI app": "UPI యాప్‌తో చెల్లించండి",
  "Scan with any UPI app": "ఏదైనా UPI యాప్‌తో స్కాన్ చేయండి",
  "Reconnecting…": "మళ్లీ కనెక్ట్ అవుతోంది…",
};

type Ctx = {
  lang: "en" | "te";
  setLang: (l: "en" | "te") => void;
  large: boolean;
  setLarge: (v: boolean) => void;
  dark: boolean;
  setDark: (v: boolean) => void;
};

const PrefsCtx = createContext<Ctx>({
  lang: "en",
  setLang: () => {},
  large: false,
  setLarge: () => {},
  dark: false,
  setDark: () => {},
});

export function PrefsProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLang] = useState<"en" | "te">("en");
  const [large, setLarge] = useState(false);
  const [dark, setDark] = useState(false);

  useEffect(() => {
    queueMicrotask(() => {
      setLang(localStorage.getItem("lang") === "te" ? "te" : "en");
      setLarge(localStorage.getItem("large") === "1");
      setDark(localStorage.getItem("dark") === "1");
    });
  }, []);

  useEffect(() => {
    localStorage.setItem("lang", lang);
    localStorage.setItem("large", large ? "1" : "0");
    localStorage.setItem("dark", dark ? "1" : "0");
    const el = document.documentElement;
    el.dataset.large = large ? "1" : "0";
    el.dataset.theme = dark ? "dark" : "light";
    el.lang = lang;
  }, [lang, large, dark]);

  return (
    <PrefsCtx.Provider value={{ lang, setLang, large, setLarge, dark, setDark }}>
      {children}
    </PrefsCtx.Provider>
  );
}

export const usePrefs = () => useContext(PrefsCtx);

export function useT() {
  const { lang } = useContext(PrefsCtx);
  return (s: string) => (lang === "te" ? (TE[s] ?? s) : s);
}
