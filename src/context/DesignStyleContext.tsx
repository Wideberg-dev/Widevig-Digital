import React, { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { DesignStyle, StyleId, SubPage } from "../types";
import { DESIGN_STYLES, SIGNATURE_STYLE } from "../data/mockData";

interface DesignStyleContextType {
  activeStyle: DesignStyle;
  setStyleById: (id: StyleId) => void;
  currentSubPage: SubPage;
  setCurrentSubPage: (page: SubPage) => void;
  quoteModalOpen: boolean;
  setQuoteModalOpen: (open: boolean) => void;
  allStyles: DesignStyle[];
}

const DesignStyleContext = createContext<DesignStyleContextType | undefined>(undefined);

// Each page has its own address, so links like widevigdigital.no/sjekk work and the back button behaves
const PAGE_PATHS: Record<SubPage, string> = {
  home: "/",
  about: "/om-oss",
  contact: "/kontakt",
  "design-showcase": "/design",
  check: "/sjekk",
};

const pageFromPath = (pathname: string): SubPage => {
  const clean = pathname.replace(/\/+$/, "").toLowerCase() || "/";
  const match = (Object.keys(PAGE_PATHS) as SubPage[]).find((page) => PAGE_PATHS[page] === clean);
  return match ?? "home";
};

const PAGE_TITLES: Record<SubPage, string> = {
  home: "Widevig Digital | Nettsider og IT for bedrifter, fra Lakselv",
  about: "Om oss | Widevig Digital",
  contact: "Kontakt | Widevig Digital",
  "design-showcase": "Design Showcase | Widevig Digital",
  check: "Gratis nettside-sjekk | Widevig Digital",
};

const loadShowcaseStyle = (): DesignStyle => {
  try {
    const saved = localStorage.getItem("ev_active_style");
    return DESIGN_STYLES.find((s) => s.id === saved) ?? DESIGN_STYLES[0];
  } catch {
    return DESIGN_STYLES[0];
  }
};

export const DesignStyleProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [showcaseStyle, setShowcaseStyle] = useState<DesignStyle>(loadShowcaseStyle);
  const [currentSubPage, setCurrentSubPage] = useState<SubPage>(() =>
    typeof window === "undefined" ? "home" : pageFromPath(window.location.pathname)
  );
  const [quoteModalOpen, setQuoteModalOpen] = useState<boolean>(false);

  // The switchable styles only apply inside the Design Showcase; every other page uses the brand style
  const activeStyle = currentSubPage === "design-showcase" ? showcaseStyle : SIGNATURE_STYLE;

  const setStyleById = (id: StyleId) => {
    const found = DESIGN_STYLES.find((s) => s.id === id);
    if (found) {
      setShowcaseStyle(found);
      try {
        localStorage.setItem("ev_active_style", id);
      } catch {
        // Storage can be unavailable (private mode); the in-memory style still applies
      }
    }
  };

  useEffect(() => {
    const onPopState = () => setCurrentSubPage(pageFromPath(window.location.pathname));
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    document.title = PAGE_TITLES[currentSubPage];
  }, [currentSubPage]);

  const handleSetSubPage = (page: SubPage) => {
    if (window.location.pathname !== PAGE_PATHS[page]) {
      window.history.pushState(null, "", PAGE_PATHS[page]);
    }
    setCurrentSubPage(page);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <DesignStyleContext.Provider
      value={{
        activeStyle,
        setStyleById,
        currentSubPage,
        setCurrentSubPage: handleSetSubPage,
        quoteModalOpen,
        setQuoteModalOpen,
        allStyles: DESIGN_STYLES,
      }}
    >
      {children}
    </DesignStyleContext.Provider>
  );
};

export const useDesignStyle = () => {
  const context = useContext(DesignStyleContext);
  if (!context) {
    throw new Error("useDesignStyle must be used within a DesignStyleProvider");
  }
  return context;
};
