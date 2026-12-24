import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { X } from "lucide-react";

const plans = [
  { id:"weekly", name:"Mingguan", price:15000, days:7 },
  { id:"monthly", name:"Bulanan", price:35000, days:30, popular:true },
  { id:"yearly", name:"Tahunan", price:299000, days:365 }
];
const money = n => new Intl.NumberFormat("id-ID",{style:"currency",currency:"IDR",maximumFractionDigits:0}).format(n);

export function PremiumPanel({session,profile,onClose}) {
  const [settings,setSettings]=useState({});
  const [payments,setPayments]=useState([]);
  const [planId,setPlanId]=useState("monthly");
  const [proof,setProof]=useState(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  useEffect(()=>{load();},[]);
  async function load(){
    const [{data:s},{data:p}]=await Promise.all([
      supabase.from("app_settings").select("key,value").in("key",["qris_image_url","qris_instructions"]),
      supabase.from("payments").select("id,plan_name,amount,status,created_at").order("created_at",{ascending:false}).limit(10)
    ]);
    const obj={};(s||[]).forEach(x=>obj[x.key]=x.value);setSettings(obj);setPayments(p||[]);
  }
  async function submit(e){
    e.preventDefault();setError("");setMessage("");
    if(!proof){setError("Pilih bukti pembayaran terlebih dahulu.");return;}
    setBusy(true);
    try{
      const plan=plans.find(p=>p.id===planId);
      const ext=proof.name.split(".").pop().toLowerCase();
      if(!["jpg","jpeg","png","webp","pdf"].includes(ext))throw new Error("Format bukti tidak didukung.");
      if(proof.size>5*1024*1024)throw new Error("Ukuran file maksimal 5 MB.");
      const path=`${session.user.id}/${crypto.randomUUID()}.${ext}`;
      const {error:upErr}=await supabase.storage.from("payment-proofs").upload(path,proof);
      if(upErr)throw upErr;
      const {error:dbErr}=await supabase.from("payments").insert({user_id:session.user.id,plan_id:plan.id,plan_name:plan.name,amount:plan.price,proof_path:path,status:"pending"});
      if(dbErr)throw dbErr;
      setProof(null);setMessage("Bukti terkirim. Tunggu verifikasi admin.");await load();
    }catch(err){setError(err.message||"Gagal mengirim bukti.");}finally{setBusy(false);}
  }
  const active=profile?.premium_until && new Date(profile.premium_until)>new Date();
  return <div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}>
    <section className="modal-card premium-modal">
      <div className="modal-head"><div><p className="eyebrow">VEXORIL MEMBERSHIP</p><h2>Vexoril Premium</h2><p className="muted">Pilih paket keanggotaanmu.</p></div><button className="icon-btn" onClick={onClose}><X/></button></div>
      {active&&<div className="success-box">Premium aktif sampai {new Date(profile.premium_until).toLocaleDateString("id-ID")}.</div>}
      <div className="plan-grid">{plans.map(p=><button key={p.id} onClick={()=>setPlanId(p.id)} className={`plan-card ${planId===p.id?"chosen":""}`}><strong>{p.name}</strong><b>{money(p.price)}</b><small>{p.days} hari</small>{p.popular&&<span className="popular-tag">POPULER</span>}</button>)}</div>
      <div className="payment-area">
        <div className="payment-instructions"><h3>1. Bayar dengan QRIS GoPay</h3><p>{settings.qris_instructions||"Scan QRIS resmi merchant dan bayar sesuai nominal paket."}</p>{settings.qris_image_url?<img className="qris-image" src={settings.qris_image_url} alt="QRIS GoPay Merchant"/>:<div className="qris-placeholder">QRIS belum diunggah admin.</div>}<p className="tiny-note">Periksa nama merchant dan nominal sebelum membayar.</p></div>
        <form className="proof-form" onSubmit={submit}><h3>2. Kirim bukti pembayaran</h3><label className="file-picker">Pilih bukti pembayaran<input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" onChange={e=>setProof(e.target.files?.[0]||null)}/></label>{proof&&<p className="file-name">{proof.name}</p>}{error&&<p className="error-text">{error}</p>}{message&&<p className="success-text">{message}</p>}<button className="primary full" disabled={busy}>{busy?"Mengirim...":`Kirim bukti · ${money(plans.find(p=>p.id===planId).price)}`}</button></form>
      </div>
      <div className="payment-history"><h3>Riwayat pembayaran</h3>{payments.length?payments.map(p=><div className="payment-row" key={p.id}><span>{p.plan_name} · {money(p.amount)}</span><span className={`status status-${p.status}`}>{p.status==="approved"?"Disetujui":p.status==="rejected"?"Ditolak":"Menunggu"}</span></div>):<p className="muted">Belum ada transaksi.</p>}</div>
      <p className="tiny-note">Premium aktif setelah admin memverifikasi pembayaran secara manual.</p>
    </section>
  </div>;
}

export function AdminPanel({onClose}) {
  const [payments,setPayments]=useState([]);
  const [file,setFile]=useState(null);
  const [instructions,setInstructions]=useState("Scan QRIS resmi Vexoril AI dan bayar sesuai nominal paket.");
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  const [error,setError]=useState("");
  useEffect(()=>{load();},[]);
  async function load(){
    const {data,error:e}=await supabase.from("payments").select("id,user_id,plan_name,amount,status,proof_path,created_at").order("created_at",{ascending:false}).limit(100);
    if(e)setError(e.message);else setPayments(data||[]);
    const {data:settings}=await supabase.from("app_settings").select("value").eq("key","qris_instructions").maybeSingle();
    if(settings?.value)setInstructions(settings.value);
  }
  async function save(e){
    e.preventDefault();setError("");setNotice("");setBusy(true);
    try{
      if(!file)throw new Error("Pilih gambar QRIS.");
      if(!["image/png","image/jpeg","image/webp"].includes(file.type))throw new Error("Format QRIS harus JPG, PNG, atau WEBP.");
      if(file.size>5*1024*1024)throw new Error("Ukuran maksimal 5 MB.");
      const path=`qris/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g,"_")}`;
      const {error:upErr}=await supabase.storage.from("payment-assets").upload(path,file);
      if(upErr)throw upErr;
      const {data:url}=supabase.storage.from("payment-assets").getPublicUrl(path);
      const {error:settingErr}=await supabase.from("app_settings").upsert([{key:"qris_image_url",value:url.publicUrl},{key:"qris_instructions",value:instructions}]);
      if(settingErr)throw settingErr;
      setNotice("QRIS berhasil disimpan.");setFile(null);
    }catch(err){setError(err.message||"Gagal menyimpan QRIS.");}finally{setBusy(false);}
  }
  async function review(p,status){
    setError("");setNotice("");
    const {error:e}=await supabase.from("payments").update({status,reviewed_at:new Date().toISOString()}).eq("id",p.id);
    if(e)setError(e.message);else{setNotice(status==="approved"?"Pembayaran disetujui dan masa Premium ditambahkan.":"Pembayaran ditolak.");await load();}
  }
  async function proofUrl(path){
    const {data,error:e}=await supabase.storage.from("payment-proofs").createSignedUrl(path,60);
    if(e)setError(e.message);else window.open(data.signedUrl,"_blank","noopener,noreferrer");
  }
  const money=n=>new Intl.NumberFormat("id-ID",{style:"currency",currency:"IDR",maximumFractionDigits:0}).format(n);
  return <div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}>
    <section className="modal-card admin-modal"><div className="modal-head"><div><p className="eyebrow">CONTROL CENTER</p><h2>Developer / Admin</h2><p className="muted">Kelola QRIS dan verifikasi Premium.</p></div><button className="icon-btn" onClick={onClose}><X/></button></div>
      {error&&<p className="error-text">{error}</p>}{notice&&<p className="success-text">{notice}</p>}
      <form className="admin-qris" onSubmit={save}><h3>QRIS GoPay Merchant</h3><label className="file-picker">Unggah gambar QRIS<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>setFile(e.target.files?.[0]||null)}/></label>{file&&<p className="file-name">{file.name}</p>}<label className="field-label">Instruksi pembayaran<textarea rows="2" value={instructions} onChange={e=>setInstructions(e.target.value)}/></label><button className="primary" disabled={busy}>{busy?"Menyimpan...":"Simpan QRIS"}</button></form>
      <div className="admin-payments"><h3>Transaksi masuk ({payments.length})</h3>{payments.length?payments.map(p=><div className="admin-payment" key={p.id}><div className="admin-payment-info"><b>{p.plan_name} · {money(p.amount)}</b><small>User {p.user_id.slice(0,8)}… · {new Date(p.created_at).toLocaleString("id-ID")}</small><span className={`status status-${p.status}`}>{p.status}</span></div><div className="admin-payment-actions"><button className="secondary-btn" onClick={()=>proofUrl(p.proof_path)}>Lihat bukti</button>{p.status==="pending"&&<><button className="approve-btn" onClick={()=>review(p,"approved")}>Setujui</button><button className="reject-btn" onClick={()=>review(p,"rejected")}>Tolak</button></>}</div></div>):<p className="muted">Belum ada pembayaran.</p>}</div>
    </section>
  </div>;
}
