import React, { useEffect, useRef, useState } from "react";
import { useGame } from "../context/GameContext";
import ToastNotification from "./ToastNotification";

/**
 * Watches the inbox and shows each new mail as a top-of-screen banner.
 * Mails are tracked by id (the inbox is capped, so its length alone can't
 * tell us what's new). Mounted once at the app root so banners appear above
 * every screen, including Match Day.
 */
const ToastManager = ({ navigationRef }) => {
  const { state } = useGame();
  const [currentToast, setCurrentToast] = useState(null);
  const [queue, setQueue] = useState([]);
  const seen = useRef(null);
  const careerKey = useRef(null);

  useEffect(() => {
    const mailbox = state.mailbox || [];
    const key = `${state.playerTeam}|${state.leagueData?.leagueId ?? ""}`;
    // First load or a different career: everything already there is "old"
    if (seen.current === null || careerKey.current !== key) {
      seen.current = new Set(mailbox.map((m) => m.id));
      careerKey.current = key;
      setQueue([]);
      return;
    }
    const fresh = mailbox.filter((m) => !seen.current.has(m.id));
    fresh.forEach((m) => seen.current.add(m.id));
    if (fresh.length) {
      // Show the newest few; a flood (e.g. season rollover) shouldn't spam
      setQueue((prev) => [...prev, ...fresh.slice(0, 3).reverse()].slice(-4));
    }
  }, [state.mailbox, state.playerTeam, state.leagueData?.leagueId]);

  useEffect(() => {
    if (!currentToast && queue.length) {
      setCurrentToast(queue[0]);
      setQueue((prev) => prev.slice(1));
    }
  }, [queue, currentToast]);

  return (
    <ToastNotification
      mail={currentToast}
      onDismiss={() => setCurrentToast(null)}
      onPress={() => {
        if (navigationRef?.isReady?.()) navigationRef.navigate("Mailbox");
      }}
    />
  );
};

export default ToastManager;
