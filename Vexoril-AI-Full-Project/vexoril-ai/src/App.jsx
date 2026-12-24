import { useEffect, useMemo, useRef, useState } from "react";
import {
  Bot, Plus, Send, Menu, X, LogOut, User, Sparkles, MessageSquare,
  Trash2, Copy, Crown, Settings, ShieldCheck, ChevronDown, PanelLeftClose
} from "lucide-react";
import { supabase, isSupabaseConfigured } from "./supabase";

const MODELS = [
  { id: "openrouter/auto", label: "Auto (Recommended)" },
  { id: "openai/gpt-4o-mini", label: "GPT-4o mini" },
  { id: "google/gemini-2.0-flash-001", label: "Gemini 2.0 Flash" },
  { id: "anthropic/claude-3.5-haiku", label: "Claude 3.5 Haiku" }
];

function Brand() {
  return <div className="brand"><div className="brand-mark"><Sparkles size={19}/></div><div><b>Vexoril AI</b><small>Intelligence Without Boundaries.</small></div></div>;
}

function AuthScreen() {
  const [mode, setMode] = useState("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(e) {
    e.preventDefault(); setBusy(true); setError("");
    try {
      if (mode === "register") {
        const { error: err } = await supabase.auth.signUp({
          email, password, options: { data: { display_name: name } }
        });
        if (err) throw err;
        setError("Pendaftaran berhasil. Periksa email jika konfirmasi email diaktifkan.");
      } else {
        const { error: err } = await supabase.auth.signInWithPassword({ email, password });
        if (err) throw err;
      }
    } catch (err) { setError(err.message || "Terjadi kesalahan."); }
    finally { setBusy(false); }
  }
  return <main className="auth-wrap"><div className="auth-card"><Brand/><div className="auth-heading"><h1>{mode === "login" ? "Selamat datang kembali" : "Buat akun baru"}</h1><p>Masuk untuk mulai menggunakan Vexoril AI.</p></div>
    <form onSubmit={submit} className="auth-form">
      {mode === "register" && <label>Nama tampilan<input value={name} onChange={e=>setName(e.target.value)} placeholder="Nama kamu" required /></label>}
      <label>Email<input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="nama@email.com" required /></label>
      <label>Password<input type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Minimal 6 karakter" minLength={6} required /></label>
      {error && <div className="notice">{error}</div>}
      <button className="primary full" disabled={busy}>{busy ? "Memproses..." : mode === "login" ? "Masuk" : "Daftar"}</button>
    </form>
    <p className="switch-auth">{mode === "login" ? "Belum punya akun?" : "Sudah punya akun?"} <button className="text-button" onClick={()=>{setMode(mode==="login"?"register":"login");setError("");}}>{mode === "login" ? "Daftar" : "Masuk"}</button></p>
  </div></main>;
}

function SetupScreen() {
  return <main className="auth-wrap"><div className="auth-card"><Brand/><h1>Konfigurasi Supabase</h1><p className="muted">Tambahkan dua variabel berikut di Vercel → Project Settings → Environment Variables, lalu deploy ulang.</p><div className="env-line">VITE_SUPABASE_URL</div><div className="env-line">VITE_SUPABASE_ANON_KEY</div><p className="muted tiny">Ambil URL dan anon/public key dari Supabase → Project Settings → API.</p></div></main>;
}

function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [conversations, setConversations] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [model, setModel] = useState(MODELS[0].id);
  const [sending, setSending] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [panel, setPanel] = useState("");
  const [toast, setToast] = useState("");
  const bottomRef = useRef(null);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) { setProfile(null); setConversations([]); setMessages([]); return; }
    loadProfile(); loadConversations();
  }, [session]);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages, sending]);

  async function loadProfile() {
    const { data } = await supabase.from("profiles").select("*").eq("id", session.user.id).maybeSingle();
    setProfile(data);
  }
  async function loadConversations() {
    const { data, error } = await supabase.from("conversations").select("*").order("updated_at", { ascending: false });
    if (error) showToast(error.message); else {
      setConversations(data || []);
      if (data?.length && !activeId) setActiveId(data[0].id);
      if (!data?.length) { setActiveId(null); setMessages([]); }
    }
  }
  useEffect(() => {
    if (!session || !activeId) { setMessages([]); return; }
    loadMessages(activeId);
  }, [activeId, session]);

  async function loadMessages(id) {
    const { data, error } = await supabase.from("messages").select("*").eq("conversation_id", id).order("created_at", { ascending: true });
    if (error) showToast(error.message); else setMessages(data || []);
  }
  function showToast(text) { setToast(text); window.setTimeout(() => setToast(""), 3500); }

  async function newChat() {
    const { data, error } = await supabase.from("conversations").insert({ user_id: session.user.id, title: "Percakapan baru" }).select().single();
    if (error) return showToast(error.message);
    setConversations(old => [data, ...old]); setActiveId(data.id); setMessages([]);
    setSidebarOpen(false);
  }
  async function deleteChat(id) {
    if (!window.confirm("Hapus percakapan ini?")) return;
    const { error } = await supabase.from("conversations").delete().eq("id", id);
    if (error) return showToast(error.message);
    const remaining = conversations.filter(c => c.id !== id);
    setConversations(remaining); setActiveId(remaining[0]?.id || null); setMessages([]);
  }
  async function sendMessage(e) {
    e?.preventDefault();
    const content = draft.trim();
    if (!content || sending) return;
    let conversationId = activeId;
    if (!conversationId) {
      const { data, error } = await supabase.from("conversations").insert({ user_id: session.user.id, title: content.slice(0, 48) }).select().single();
      if (error) return showToast(error.message);
      conversationId = data.id; setActiveId(data.id); setConversations(old => [data, ...old]);
    }
    setDraft(""); setSending(true);
    const userMsg = { id: crypto.randomUUID(), role: "user", content, conversation_id: conversationId };
    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    try {
      const { error: saveError } = await supabase.from("messages").insert({
        conversation_id: conversationId, user_id: session.user.id, role: "user", content
      });
      if (saveError) throw saveError;
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${session.access_token}`
        },
        body: JSON.stringify({ messages: nextMessages.map(m => ({ role: m.role, content: m.content })), model })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Gagal menghubungi AI.");
      const answer = result.choices?.[0]?.message?.content || "AI tidak memberikan jawaban.";
      const { error: aiSaveError } = await supabase.from("messages").insert({
        conversation_id: conversationId, user_id: session.user.id, role: "assistant", content: answer
      });
      if (aiSaveError) throw aiSaveError;
      setMessages(old => [...old, { id: crypto.randomUUID(), role: "assistant", content: answer }]);
      await supabase.from("conversations").update({ updated_at: new Date().toISOString() }).eq("id", conversationId);
      loadConversations();
    } catch (err) { showToast(err.message || "Terjadi kesalahan saat mengirim pesan."); }
    finally { setSending(false); }
  }

  async function signOut() { await supabase.auth.signOut(); setPanel(""); }
  const activeTitle = useMemo(() => conversations.find(c=>c.id===activeId)?.title || "Percakapan baru", [conversations, activeId]);

  if (!isSupabaseConfigured) return <SetupScreen/>;
  if (!session) return <AuthScreen/>;

  return <div className="app-shell">
    {sidebarOpen && <aside className="sidebar">
      <div className="side-top"><Brand/><button className="icon-btn mobile-only" onClick={()=>setSidebarOpen(false)}><X/></button></div>
      <button className="new-chat" onClick={newChat}><Plus size={17}/> Percakapan baru</button>
      <div className="history-label">RIWAYAT</div>
      <div className="history-list">{conversations.map(c=><div key={c.id} className={`history-item ${activeId===c.id?"selected":""}`}><button onClick={()=>{setActiveId(c.id);setSidebarOpen(false);}}><MessageSquare size={15}/><span>{c.title}</span></button><button className="delete-chat" title="Hapus" onClick={()=>deleteChat(c.id)}><Trash2 size={14}/></button></div>)}</div>
      <div className="side-bottom">
        <button className="side-action" onClick={()=>setPanel("premium")}><Crown size={17}/> Vexoril Premium</button>
        {profile?.role === "admin" && <button className="side-action" onClick={()=>setPanel("admin")}><ShieldCheck size={17}/> Admin Dashboard</button>}
        <div className="account"><div className="avatar"><User size={16}/></div><div className="account-info"><b>{profile?.display_name || session.user.user_metadata?.display_name || "Pengguna"}</b><small>{session.user.email}</small></div><button className="icon-btn" title="Keluar" onClick={signOut}><LogOut size={17}/></button></div>
      </div>
    </aside>}
    <main className="main-area">
      <header className="topbar"><div className="top-left"><button className="icon-btn" onClick={()=>setSidebarOpen(!sidebarOpen)}>{sidebarOpen?<PanelLeftClose size={19}/>:<Menu size={19}/>}</button><span className="current-title">{activeTitle}</span></div><div className="model-select"><Sparkles size={15}/><select value={model} onChange={e=>setModel(e.target.value)}>{MODELS.map(m=><option key={m.id} value={m.id}>{m.label}</option>)}</select><ChevronDown size={14}/></div></header>
      <section className="chat-area">
        {messages.length===0 ? <div className="welcome"><div className="welcome-icon"><Sparkles size={28}/></div><h1>Apa yang ingin kamu ketahui?</h1><p>Mulai percakapan dengan Vexoril AI.</p><div className="suggestions"><button onClick={()=>setDraft("Bantu aku membuat ide project website.")}>💡 Ide project website</button><button onClick={()=>setDraft("Jelaskan konsep pemrograman dengan sederhana.")}>⌨️ Belajar pemrograman</button><button onClick={()=>setDraft("Bantu aku menyusun rencana belajar.")}>📚 Rencana belajar</button></div></div> :
          <div className="messages">{messages.map((m,i)=><article key={m.id || i} className={`message ${m.role==="user"?"user-message":"ai-message"}`}><div className="message-avatar">{m.role==="user"?<User size={16}/>:<Bot size={17}/>}</div><div className="message-body"><div className="message-role">{m.role==="user"?"Kamu":"Vexoril AI"}</div><div className="message-content">{m.content}</div>{m.role==="assistant"&&<button className="copy-btn" onClick={()=>{navigator.clipboard.writeText(m.content);showToast("Jawaban disalin.");}}><Copy size={14}/> Salin</button>}</div></article>)}{sending&&<article className="message ai-message"><div className="message-avatar"><Bot size={17}/></div><div className="message-body"><div className="message-role">Vexoril AI</div><div className="typing"><i/><i/><i/></div></div></article>}<div ref={bottomRef}/></div>}
      </section>
      <form className="composer-wrap" onSubmit={sendMessage}><div className="composer"><textarea value={draft} onChange={e=>setDraft(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();sendMessage();}}} placeholder="Kirim pesan ke Vexoril AI..." rows={1}/><button className="send-btn" disabled={!draft.trim()||sending}><Send size={18}/></button></div><p className="disclaimer">Vexoril AI dapat membuat kesalahan. Periksa kembali informasi penting.</p></form>
    </main>
    {panel==="premium"&&<div className="modal-backdrop" onClick={()=>setPanel("")}><div className="modal" onClick={e=>e.stopPropagation()}><div className="modal-head"><div><Crown className="gold"/><h2>Vexoril Premium</h2></div><button className="icon-btn" onClick={()=>setPanel("")}><X/></button></div><p className="muted">Nikmati pengalaman Vexoril AI dengan fitur tambahan.</p><div className="plan-card"><b>Premium</b><h3>Fitur Premium</h3><ul><li>Akses fitur premium sesuai ketersediaan</li><li>Pengembangan fitur AI gambar</li><li>Dukungan akun premium</li></ul><span className="plan-note">Status akun: {profile?.plan && profile.plan!=="free" ? profile.plan : "Free"}</span></div><p className="muted tiny">Pembayaran belum diaktifkan pada project ini. Hubungi pengelola aplikasi untuk informasi resmi. Jangan mengunggah atau membagikan data pembayaran di halaman publik.</p><button className="primary full" onClick={()=>setPanel("")}>Mengerti</button></div></div>}
    {panel==="admin"&&profile?.role==="admin"&&<div className="modal-backdrop" onClick={()=>setPanel("")}><div className="modal admin-modal" onClick={e=>e.stopPropagation()}><div className="modal-head"><div><ShieldCheck/><h2>Admin Dashboard</h2></div><button className="icon-btn" onClick={()=>setPanel("")}><X/></button></div><div className="admin-stat"><span>Total percakapan akun ini</span><b>{conversations.length}</b></div><p className="muted">Panel dasar aktif. Untuk mengatur role admin dan status premium, gunakan SQL pengelolaan pada folder <code>supabase</code> sesuai panduan README.</p><button className="primary full" onClick={()=>setPanel("")}>Tutup</button></div></div>}
    {toast&&<div className="toast">{toast}</div>}
  </div>;
}

export default App;
