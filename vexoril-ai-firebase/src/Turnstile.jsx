import { useEffect, useRef } from "react";

const SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

export default function Turnstile({ onToken }) {
  const box = useRef(null);
  useEffect(() => {
    let id, stopped = false;
    const draw = () => {
      if (stopped || id !== undefined || !window.turnstile) return;
      id = window.turnstile.render(box.current, {
        sitekey: import.meta.env.VITE_TURNSTILE_SITE_KEY,
        theme: "dark",
        callback: onToken,
        "expired-callback": () => onToken(""),
        "error-callback": () => onToken("")
      });
    };
    let script = document.querySelector(`script[src="${SRC}"]`);
    if (!script) {
      script = document.createElement("script");
      script.src = SRC;
      script.async = true;
      document.head.appendChild(script);
    }
    script.addEventListener("load", draw);
    draw();
    return () => {
      stopped = true;
      script.removeEventListener("load", draw);
      if (id !== undefined) window.turnstile.remove(id);
      onToken("");
    };
  }, []);
  return <div ref={box} style={{ display: "flex", justifyContent: "center", marginTop: 12 }} />;
}
