import { useEffect, useRef, useState } from "react";
import { supabase, isSupabaseConfigured } from "./supabase";
import { PremiumPanel, AdminPanel } from "./Premium.jsx";
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  sendEmailVerification,
  onAuthStateChanged
} from "firebase/auth";

import { auth, googleProvider } from "./firebase";
import {

  Sparkles, Plus, MessageSquare, Send, Menu, X, LogOut, User,
  ChevronDown, AlertCircle, Trash2, Paperclip, Image as ImageIcon, Mic, Headphones, Sun, Moon
} from "lucide-react";

import MessageBody from "./MessageBody.jsx";
import Turnstile from "./Turnstile.jsx";
import { readAttachment, forEdit } from "./attachments";
import { canListen, listen, speak, stopSpeaking } from "./voice";

const DEFAULT_MODEL = "openrouter/auto";

function newConversation() {
  return { id: crypto.randomUUID(), title: "Percakapan baru", messages: [], updated_at: new Date().toISOString() };
}

export default function App() {
  const [session, setSession] = useState(null);
  const [authMode, setAuthMode] = useState("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState("");
  const [conversations, setConversations] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [profile, setProfile] = useState(null);
  const [premiumOpen, setPremiumOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const isAdmin = profile?.role === "admin";
  const [model, setModel] = useState(DEFAULT_MODEL);
  const [files, setFiles] = useState([]);
  const [imageMode, setImageMode] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceMode, setVoiceMode] = useState(false);
  const bottomRef = useRef(null);
  const fileRef = useRef(null);
  const recRef = useRef(null);
  const voiceRef = useRef(false);
  const sendRef = useRef(null);
  const lastFiles = useRef({});
  const captchaRef = useRef("");
const [captchaKey, setCaptchaKey] = useState(0);
  const [theme, setTheme] = useState(() => {
    try { return localStorage.getItem("vx-theme") || "dark"; } catch { return "dark"; }
  });
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem("vx-theme", theme); } catch {}
  }, [theme]);
  const active = conversations.find(c => c.id === activeId);

  useEffect(() => onAuthStateChanged(auth, async user => {
    if (!user || !user.emailVerified) {
      stopVoice();
      lastFiles.current = {};
      setFiles([]); setSession(null); setProfile(null);
      return;
    }
    setAuthBusy(true);
    try {
     const response = await fetch("/api/profile", {
  method: "POST",
  headers: { "Content-Type": "application/json", Authorization: `Bearer ${await user.getIdToken()}` },
  body: JSON.stringify({ captcha: captchaRef.current })
});
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Gagal menghubungkan akun.");
      if (payload.refreshToken) await user.getIdToken(true);
      if (auth.currentUser?.uid !== user.uid) return;
      setProfile(payload.profile);
      setSession({ user: { id: payload.profile.id, email: user.email } });
    } catch (err) {
      setAuthError(err.message);
      setCaptchaKey(k => k + 1);
      await firebaseSignOut(auth);
    } finally { setAuthBusy(false); }
  }), []);

  useEffect(() => {
    if (!session || !supabase) { setConversations([]); setActiveId(null); return; }
    loadConversations();
    loadProfile();
  }, [session?.user?.id]);

  async function loadProfile() {
    const { data } = await supabase.from("profiles").select("id,email,role,premium_until").eq("id", session.user.id).maybeSingle();
    if (data) setProfile(data);
  }

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [active?.messages, busy]);

  async function loadConversations() {
    const { data, error: loadError } = await supabase
      .from("conversations").select("id,title,updated_at")
      .order("updated_at", { ascending: false }).limit(50);
    if (loadError) { setError(loadError.message); return; }
    const rows = data || [];
    setConversations(rows.map(row => ({ ...row, messages: [] })));
    if (rows.length) {
      setActiveId(rows[0].id);
      await loadMessages(rows[0].id);
    } else {
      await startNew();
    }
  }

  async function loadMessages(conversationId) {
    const { data, error: messageError } = await supabase
      .from("messages").select("id,role,content,created_at")
      .eq("conversation_id", conversationId).order("created_at", { ascending: true });
    if (messageError) { setError(messageError.message); return; }
    setConversations(prev => prev.map(c => c.id === conversationId
      ? { ...c, messages: (data || []).map(m => ({ role: m.role, content: m.content })) } : c));
  }

  function authMessage(err) {
    const map = {
      "auth/invalid-credential": "Email atau password salah. Akun lama perlu Daftar ulang dengan email yang sama, atau masuk dengan Google.",
      "auth/email-already-in-use": "Email sudah terdaftar. Silakan masuk.",
      "auth/weak-password": "Password terlalu lemah.",
      "auth/popup-closed-by-user": "Login Google dibatalkan.",
      "auth/unauthorized-domain": "Domain ini belum diizinkan di Firebase.",
      "auth/too-many-requests": "Terlalu banyak percobaan. Coba lagi nanti."
    };
    return map[err.code] || err.message || "Autentikasi gagal.";
  }

  async function signInOrUp(e) {
    e.preventDefault(); setAuthError(""); setAuthBusy(true);
    try {
      const { user } = authMode === "signup"
        ? await createUserWithEmailAndPassword(auth, email, password)
        : await signInWithEmailAndPassword(auth, email, password);
      if (!user.emailVerified) {
        await sendEmailVerification(user);
        await firebaseSignOut(auth);
        setAuthMode("login");
        setAuthError("Link verifikasi sudah dikirim. Cek email (termasuk spam), klik link-nya, lalu masuk.");
      }
    } catch (err) { setAuthError(authMessage(err)); }
    finally { setAuthBusy(false); }
  }

  async function signInGoogle() {
    setAuthError("");
    try { await signInWithPopup(auth, googleProvider); }
    catch (err) { setAuthError(authMessage(err)); }
  }

  async function signOut() { await firebaseSignOut(auth); }

  async function addFiles(e) {
    const picked = [...e.target.files];
    e.target.value = "";
    setError("");
    try {
      const next = [...files, ...(await Promise.all(picked.map(readAttachment)))];
      if (next.length > 3) throw new Error("Maksimal 3 lampiran.");
      if (next.reduce((n, f) => n + f.data.length, 0) > 3500000) throw new Error("Total lampiran terlalu besar.");
      setFiles(next);
    } catch (err) { setError(err.message); }
  }

  async function callApi(path, body) {
    const response = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${await auth.currentUser.getIdToken()}` },
      body: JSON.stringify(body)
    });
    const payload = await response.json().catch(() => ({ error: "Server tidak merespons dengan benar." }));
    if (!response.ok) throw new Error(payload.error || "Permintaan AI gagal.");
    return payload;
  }

  function stopVoice() {
    voiceRef.current = false;
    recRef.current?.abort();
    stopSpeaking();
    setVoiceMode(false); setListening(false);
  }

  function voiceTurn() {
    if (!voiceRef.current) return;
    setListening(true);
    recRef.current = listen(() => {}, async (text, failed) => {
      setListening(false);
      if (!voiceRef.current) return;
      if (!text) { stopVoice(); if (failed === "not-allowed") setError("Izinkan akses mikrofon."); return; }
      const answer = await sendRef.current(text);
      if (!voiceRef.current) return;
      if (answer) speak(answer, voiceTurn); else stopVoice();
    });
  }

  function toggleVoice() {
    if (voiceRef.current) return stopVoice();
    recRef.current?.abort();
    speak(" "); // membuka izin audio di ponsel
    voiceRef.current = true; setVoiceMode(true); setImageMode(false);
    voiceTurn();
  }

  function dictate() {
    if (listening) return recRef.current?.stop();
    setListening(true);
    recRef.current = listen(text => setInput(v => `${v} ${text}`.trim()), () => setListening(false));
  }

  async function startNew() {
    const fresh = newConversation();
    setConversations(prev => [fresh, ...prev]);
    setActiveId(fresh.id); setError("");
    if (!supabase || !session) return;
    const { error: insertError } = await supabase.from("conversations").insert({
      id: fresh.id, user_id: session.user.id, title: fresh.title
    });
    if (insertError) setError(insertError.message);
  }

  async function sendMessage(e) {
    const spoken = typeof e === "string" ? e : null;
    if (spoken === null) e?.preventDefault();
    const text = (spoken ?? input).trim();
    const attached = spoken === null ? files : [];
    if ((!text && !attached.length) || busy || !session || !active) return;
    const drawing = spoken === null && imageMode;
    if (drawing && !text) return;
    setInput(""); setFiles([]); setError(""); setBusy(true);
    const conversationId = active.id;
    let nextMessages = active.messages;
    try {
      let content = text || "Tolong jelaskan lampiran ini.";
           for (const f of drawing ? [] : attached) {
        const label = `\n[[file:${f.name.replace(/[\[\]]/g, "")}]]`;
        if (f.kind === "image") {
          const path = `${session.user.id}/${crypto.randomUUID()}.jpg`;
          const { error: upError } = await supabase.storage.from("chat-images").upload(path, f.blob, { contentType: "image/jpeg" });
          if (upError) console.warn("Upload gambar gagal:", upError.message);
          content += upError ? label : `\n[[gambar:${path}]]`;
        } else content += label;
      }
      nextMessages = [...active.messages, { role: "user", content }];
      const title = active.messages.length ? active.title : (text || attached[0].name).slice(0, 48);
      setConversations(prev => prev.map(c => c.id === conversationId
        ? { ...c, title, messages: nextMessages, updated_at: new Date().toISOString() } : c));
      const { error: saveError } = await supabase.from("messages").insert({
        conversation_id: conversationId, user_id: session.user.id, role: "user", content
      });
      if (saveError) throw saveError;
      await supabase.from("conversations").update({ title, updated_at: new Date().toISOString() }).eq("id", conversationId);

      let answer;
      if (drawing) {
        const source = attached.find(f => f.kind === "image");
        const edit = source ? await forEdit(source.blob) : {};
        const { path } = await callApi("/api/image", { prompt: text, ...edit });
        answer = `Ini gambarnya.\n[[gambar:${path}]]`;
      } else {
        if (attached.length) lastFiles.current[conversationId] = attached;
        const payload = await callApi("/api/chat", {
          model,
          messages: nextMessages.map(m => ({ role: m.role, content: m.content.replace(/\[\[(gambar|file):[^\]]+\]\]/g, "[lampiran]") })).slice(-30),
          attachments: (lastFiles.current[conversationId] || []).map(({ kind, name, data }) => ({ kind, name, data }))
        });
        answer = payload.reply || "Maaf, AI tidak mengembalikan jawaban.";
      }
      const { error: answerError } = await supabase.from("messages").insert({
        conversation_id: conversationId, user_id: session.user.id, role: "assistant", content: answer
      });
      if (answerError) throw answerError;
      setConversations(prev => prev.map(c => c.id === conversationId
        ? { ...c, messages: [...nextMessages, { role: "assistant", content: answer }], updated_at: new Date().toISOString() } : c));
      return answer;
    } catch (err) {
      setError(err.message || "Terjadi kesalahan.");
      setConversations(prev => prev.map(c => c.id === conversationId ? { ...c, messages: nextMessages } : c));
    } finally { setBusy(false); }
  }
  sendRef.current = sendMessage;

  async function chooseConversation(c) {
    stopVoice(); setFiles([]); setActiveId(c.id); setError("");
    if (session && supabase) await loadMessages(c.id);
    setSidebarOpen(false);
  }

  async function deleteConversation(id) {
    if (!confirm("Hapus percakapan ini?")) return;
    const { error: deleteError } = await supabase.from("conversations").delete().eq("id", id);
    if (deleteError) { setError(deleteError.message); return; }
    const rest = conversations.filter(c => c.id !== id);
    setConversations(rest);
    if (activeId === id) {
      if (rest.length) { setActiveId(rest[0].id); await loadMessages(rest[0].id); }
      else await startNew();
    }
  }

  if (!isSupabaseConfigured) return <SetupScreen />;
  if (!session) return (
    <div className="auth-screen">
      <div className="auth-card">
        <Brand />
        <h1>{authMode === "login" ? "Selamat datang kembali" : "Buat akun Vexoril"}</h1>
        <p className="muted">Masuk untuk mulai menggunakan asisten AI Anda.</p>
        <form onSubmit={signInOrUp} className="auth-form">
          <label>Email<input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="nama@email.com" required /></label>
          <label>Password<input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Minimal 6 karakter" minLength="6" required /></label>
          {authError && <div className="error-box">{authError}</div>}
          <button className="primary full" disabled={authBusy}>{authBusy ? "Memproses..." : authMode === "login" ? "Masuk" : "Daftar"}</button>
        </form>
        <button type="button" className="google-btn" onClick={signInGoogle} disabled={authBusy}>Masuk dengan Google</button>
        <Turnstile key={captchaKey} onToken={t => { captchaRef.current = t; }} />
        <p className="switch-auth">{authMode === "login" ? "Belum punya akun?" : "Sudah punya akun?"} <button onClick={() => { setAuthMode(authMode === "login" ? "signup" : "login"); setAuthError(""); }}>{authMode === "login" ? "Daftar" : "Masuk"}</button></p>
      </div>
    </div>
  );

  return (
    <div className="app-shell">
      {sidebarOpen && <div className="mobile-shade" onClick={() => setSidebarOpen(false)} />}
      <aside className={`sidebar ${sidebarOpen ? "open" : "closed"}`}>
        <div className="side-top"><Brand compact /><button className="icon-btn side-close" onClick={() => setSidebarOpen(false)}><X size={18}/></button></div>
        <button className="new-chat" onClick={startNew}><Plus size={17}/> Percakapan baru</button>
        <div className="history-label">RIWAYAT</div>
        <div className="history-list">
          {conversations.map(c => <div className={`history-item ${c.id === activeId ? "selected" : ""}`} key={c.id}>
            <button className="history-open" onClick={() => chooseConversation(c)}><MessageSquare size={15}/><span>{c.title || "Percakapan baru"}</span></button>
            <button className="delete-chat" title="Hapus" onClick={() => deleteConversation(c.id)}><Trash2 size={14}/></button>
          </div>)}
        </div>
        <div className="profile">
          <div className="avatar"><User size={17}/></div>
          <div className="profile-email">{session.user.email}</div>
          <button className="icon-btn" title="Keluar" onClick={signOut}><LogOut size={17}/></button>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <button className="icon-btn menu-btn" onClick={() => setSidebarOpen(!sidebarOpen)}><Menu size={20}/></button>
          <div className="top-brand"><Brand compact /></div>
          <div className="top-actions">
            <button type="button" className="icon-btn" title={theme === "dark" ? "Tema terang" : "Tema gelap"} aria-label="Ganti tema" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>{theme === "dark" ? <Sun size={18}/> : <Moon size={18}/>}</button>
            <button className="premium-top-btn" onClick={() => setPremiumOpen(true)}>✦ Premium</button>
            {isAdmin && <button className="admin-top-btn" onClick={() => setAdminOpen(true)}>Admin</button>}
          </div>
          <div className="model-select"><Sparkles size={15}/><select value={model} onChange={e => setModel(e.target.value)}><option value={DEFAULT_MODEL}>OpenRouter Auto</option><option value="openai/gpt-4o-mini">GPT-4o mini</option><option value="anthropic/claude-haiku-4.5">Claude Haiku 4.5</option><option value="google/gemini-3.8-flash">Gemini 3.8 Flash</option></select><ChevronDown size={14}/></div>
        </header>

        <section className="chat-area">
          {!active?.messages?.length ? (
            <div className="welcome">
              <div className="welcome-icon"><Sparkles size={28}/></div>
              <p className="eyebrow">INTELLIGENCE WITHOUT BOUNDARIES</p>
              <h1>Apa yang ingin<br/><span>kamu ketahui?</span></h1>
              <p className="muted">Mulai percakapan dengan Vexoril AI. Tanyakan apa saja dan jelajahi berbagai kemungkinan.</p>
              <div className="suggestions">
                {["Jelaskan sesuatu yang menarik","Bantu aku menulis ide","Buat rencana belajar"].map(s => <button key={s} onClick={() => setInput(s)}>{s}<span>↗</span></button>)}
              </div>
            </div>
          ) : (
            <div className="messages">
              {active.messages.map((m, i) => <div className={`message ${m.role}`} key={i}>
                <div className="message-avatar">{m.role === "assistant" ? <Sparkles size={16}/> : <User size={16}/>}</div>
                <div className="message-content"><div className="message-role">{m.role === "assistant" ? "Vexoril AI" : "Kamu"}</div><MessageBody content={m.content} /></div>
              </div>)}
              {busy && <div className="message assistant"><div className="message-avatar"><Sparkles size={16}/></div><div className="message-content"><div className="message-role">Vexoril AI</div><div className="typing"><i/><i/><i/></div></div></div>}
              <div ref={bottomRef}/>
            </div>
          )}
        </section>

        <div className="composer-wrap">
          {error && <div className="inline-error"><AlertCircle size={15}/>{error}</div>}
          {files.length > 0 && <div className="attach-list">{files.map((f, i) => <button type="button" className="file-chip" key={i} title="Hapus lampiran" onClick={() => setFiles(files.filter((_, n) => n !== i))}>{f.name} <X size={12}/></button>)}</div>}
          <div className="composer-tools">
            <input ref={fileRef} type="file" multiple hidden onChange={addFiles} accept="image/png,image/jpeg,image/webp,application/pdf,.txt,.md,.csv,.json,.js,.jsx,.ts,.tsx,.py,.html,.css,.sql"/>
            <button type="button" onClick={() => fileRef.current.click()}><Paperclip size={14}/> File</button>
            <button type="button" className={imageMode ? "on" : ""} onClick={() => { setImageMode(!imageMode); stopVoice(); }}><ImageIcon size={14}/> Buat gambar</button>
            {canListen && <button type="button" className={listening && !voiceMode ? "on" : ""} onClick={dictate} disabled={voiceMode}><Mic size={14}/> Dikte</button>}
            {canListen && <button type="button" className={voiceMode ? "on" : ""} onClick={toggleVoice}><Headphones size={14}/> {voiceMode ? (listening ? "Mendengarkan" : "Stop suara") : "Voice chat"}</button>}
          </div>
          <form className="composer" onSubmit={sendMessage}>
            <textarea value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); } }} placeholder={imageMode ? "Deskripsikan gambar..." : "Kirim pesan ke Vexoril AI..."} rows="1" />
            <button className="send-btn" disabled={(!input.trim() && !files.length) || busy} aria-label="Kirim pesan"><Send size={18}/></button>
          </form>
          <p className="disclaimer">Vexoril AI dapat membuat kesalahan. Periksa kembali informasi penting.</p>
        </div>
        {premiumOpen && <PremiumPanel session={session} profile={profile} onClose={() => setPremiumOpen(false)} />}
        {adminOpen && isAdmin && <AdminPanel onClose={() => setAdminOpen(false)} />}
      </main>
    </div>
  );
}

function Brand({ compact = false }) {
  return <div className="brand"><div className="brand-mark"><Sparkles size={compact ? 17 : 21}/></div><div><strong>VEXORIL <span>AI</span></strong>{!compact && <small>Intelligence Without Boundaries.</small>}</div></div>;
}

function SetupScreen() {
  return <div className="auth-screen"><div className="auth-card setup-card"><Brand/><h1>Konfigurasi Supabase</h1><p className="muted">Tambahkan URL dan anon key Supabase ke Environment Variables Vercel, lalu deploy ulang.</p><div className="setup-code">VITE_SUPABASE_URL<br/>VITE_SUPABASE_ANON_KEY</div><p className="muted small">Lihat README.md di dalam project untuk panduan setup lengkap.</p></div></div>;
}
