import { useEffect, useState } from "react";
import { Paperclip } from "lucide-react";
import { supabase } from "./supabase";

const MARK = /\[\[(gambar|file):([^\]]+)\]\]/g;

function StoredImage({ path }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    supabase.storage.from("chat-images").createSignedUrl(path, 3600)
      .then(({ data }) => setUrl(data?.signedUrl || ""));
  }, [path]);
  return url ? <a href={url} target="_blank" rel="noreferrer"><img className="chat-image" src={url} alt="Gambar di chat" /></a> : <p className="muted">Memuat gambar...</p>;
}

export default function MessageBody({ content }) {
  const marks = [...content.matchAll(MARK)];
  return <div className="message-text">
    {content.replace(MARK, "").trim()}
    {marks.map(([, type, value], i) => type === "gambar"
      ? <StoredImage key={i} path={value} />
      : <div className="file-chip" key={i}><Paperclip size={12} />{value}</div>)}
  </div>;
}
