import React, { createContext, useContext, useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "../config/supabase";

// SportsHeart Pro subscription status (ad-free, custom themes, etc.).
const ProContext = createContext(null);

export const usePro = () => {
  const context = useContext(ProContext);
  if (!context) {
    throw new Error("usePro must be used within a ProProvider");
  }
  return context;
};

export const fetchProfileProStatus = async () => {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.id) return false;
  const { data: profile } = await supabase
    .from("profiles")
    .select("id,is_pro")
    .eq("id", user.id)
    .maybeSingle();
  return !!profile?.is_pro;
};

export const ProProvider = ({ children }) => {
  const [isPro, setIsPro] = useState(false);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const v = await AsyncStorage.getItem("@is_pro");
        if (v === "1") {
          if (mounted) setIsPro(true);
          return;
        }
      } catch (e) {}

      try {
        const pro = await fetchProfileProStatus();
        if (mounted) setIsPro(pro);
      } catch (e) {
        if (mounted) setIsPro(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  return (
    <ProContext.Provider value={{ isPro, setIsPro }}>
      {children}
    </ProContext.Provider>
  );
};

export default ProContext;
