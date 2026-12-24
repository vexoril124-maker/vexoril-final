import { useEffect, useRef, useState } from "react";
import { supabase, isSupabaseConfigured } from "./supabase";
import { PremiumPanel, AdminPanel } from "./Premium.jsx";
import {
  Sparkles, Plus, MessageSquare, Send, Menu, X, LogOut, User,
  Bot, ChevronDown, PanelLeftClose, AlertCircle, Trash2
} from "lucide-react";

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
  const bottomRef = useRef(null);
  const active = conversations.find(c => c.id === activeId);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session || !supabase) { setConversations([]); setActiveId(null); return; }
    loadConversations();
    loadProfile();
  }, [session?.user?.id]);

  async function loadProfile() {
    const { data } = await supabase.from("profiles").select("id,email,role,premium_until").eq("id", session.user.id).maybeSingle();
    setProfile(data || { id: session.user.id, email: session.user.email, role: "user", premium_until: null });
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

  async function signInOrUp(e) {
    e.preventDefault(); setAuthError(""); setAuthBusy(true);
    try {
      const result = authMode === "signup"
        ? await supabase.auth.signUp({ email, password })
        : await supabase.auth.signInWithPassword({ email, password });
      if (result.error) throw result.error;
      if (authMode === "signup" && !result.data.session) {
        setAuthError("Akun dibuat. Periksa email untuk konfirmasi, lalu masuk.");
      }
    } catch (err) { setAuthError(err.message || "Autentikasi gagal."); }
    finally { setAuthBusy(false); }
  }

  async function signOut() { await supabase.auth.signOut(); }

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
    e?.preventDefault();
    const text = input.trim();
    if (!text || busy || !session || !active) return;
    setInput(""); setError(""); setBusy(true);
    const conversationId = active.id;
    const nextMessages = [...active.messages, { role: "user", content: text }];
    const title = active.messages.length ? active.title : text.slice(0, 48);
    setConversations(prev => prev.map(c => c.id === conversationId
      ? { ...c, title, messages: nextMessages, updated_at: new Date().toISOString() } : c));
    try {
      const { error: saveError } = await supabase.from("messages").insert({
        conversation_id: conversationId, user_id: session.user.id, role: "user", content: text
      });
      if (saveError) throw saveError;
      await supabase.from("conversations").update({ title, updated_at: new Date().toISOString() }).eq("id", conversationId);

      const { data: { session: currentSession } } = await supabase.auth.getSession();
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${currentSession.access_token}`
        },
        body: JSON.stringify({ messages: nextMessages, model })
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Permintaan AI gagal.");
      const answer = payload.reply || "Maaf, AI tidak mengembalikan jawaban.";
      const { error: answerError } = await supabase.from("messages").insert({
        conversation_id: conversationId, user_id: session.user.id, role: "assistant", content: answer
      });
      if (answerError) throw answerError;
      setConversations(prev => prev.map(c => c.id === conversationId
        ? { ...c, messages: [...nextMessages, { role: "assistant", content: answer }], updated_at: new Date().toISOString() } : c));
    } catch (err) {
      setError(err.message || "Terjadi kesalahan.");
      setConversations(prev => prev.map(c => c.id === conversationId ? { ...c, messages: nextMessages } : c));
    } finally { setBusy(false); }
  }

  async function chooseConversation(c) {
    setActiveId(c.id); setError("");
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
            <button className="premium-top-btn" onClick={() => setPremiumOpen(true)}>✦ Premium</button>
            {isAdmin && <button className="admin-top-btn" onClick={() => setAdminOpen(true)}>Admin</button>}
          </div>
          <div className="model-select"><Sparkles size={15}/><select value={model} onChange={e => setModel(e.target.value)}><option value={DEFAULT_MODEL}>OpenRouter Auto</option><option value="openai/gpt-4o-mini">GPT-4o mini</option><option value="anthropic/claude-3.5-haiku">Claude 3.5 Haiku</option><option value="google/gemini-2.0-flash-001">Gemini 2.0 Flash</option></select><ChevronDown size={14}/></div>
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
                <div className="message-content"><div className="message-role">{m.role === "assistant" ? "Vexoril AI" : "Kamu"}</div><div className="message-text">{m.content}</div></div>
              </div>)}
              {busy && <div className="message assistant"><div className="message-avatar"><Sparkles size={16}/></div><div className="message-content"><div className="message-role">Vexoril AI</div><div className="typing"><i/><i/><i/></div></div></div>}
              <div ref={bottomRef}/>
            </div>
          )}
        </section>

        <div className="composer-wrap">
          {error && <div className="inline-error"><AlertCircle size={15}/>{error}</div>}
          <form className="composer" onSubmit={sendMessage}>
            <textarea value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); } }} placeholder="Kirim pesan ke Vexoril AI..." rows="1" />
            <button className="send-btn" disabled={!input.trim() || busy} aria-label="Kirim pesan"><Send size={18}/></button>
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